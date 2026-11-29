import type { AppData, ISODate, Product } from '../lib/types';
import { addDays, daysBetween, safeDiv, sum, todayISO, fromISO } from '../lib/util';
import { expenseCalc, lineCalc, vatOn, adCalc } from './core';
import type { InventoryResult } from './inventory';
import { cashAt, cashLedger, computePnL, monthlyFixedCosts, payables, receivables, stockCapital, taxReserves, vatPosition } from './finance';
import { unitEconomics } from './products';
import { campaignMetrics, totalAdStats } from './ads';

// ============================================================
// Verkoopsnelheid & herbestellen
// ============================================================

export interface Velocity {
  productId: string;
  unitsSold: number; // netto (na retour), incl. via bundels voor componenten
  days: number;
  perDay: number;
  perWeek: number;
  returnRatePct: number;
}

/** Verkoopsnelheid per product. Componenten tellen ook verkopen via bundels mee. */
export function velocities(data: AppData, today: ISODate = todayISO()): Record<string, Velocity> {
  const s = data.settings;
  const from = addDays(today, -s.salesLookbackDays + 1);
  const firstSale = data.orders.reduce<ISODate | null>((m, o) => (!m || o.date < m ? o.date : m), null);
  const startFrom = firstSale && firstSale > from ? firstSale : from;
  const days = Math.max(1, daysBetween(startFrom, today) + 1);
  const pm = new Map(data.products.map((p) => [p.id, p]));
  const units: Record<string, number> = {};
  const sold: Record<string, number> = {};
  const returned: Record<string, number> = {};
  for (const o of data.orders) {
    if (o.date < startFrom || o.date > today) continue;
    for (const l of o.lines) {
      const p = pm.get(l.productId);
      if (!p) continue;
      const net = l.qty - l.returnedQty;
      units[p.id] = (units[p.id] || 0) + net;
      sold[p.id] = (sold[p.id] || 0) + l.qty;
      returned[p.id] = (returned[p.id] || 0) + l.returnedQty;
      if (p.isBundle) for (const c of p.components) units[c.productId] = (units[c.productId] || 0) + net * c.qty;
    }
  }
  const out: Record<string, Velocity> = {};
  for (const p of data.products) {
    const u = units[p.id] || 0;
    out[p.id] = { productId: p.id, unitsSold: u, days, perDay: u / days, perWeek: (u / days) * 7, returnRatePct: safeDiv(returned[p.id] || 0, sold[p.id] || 0) * 100 };
  }
  return out;
}

export interface ReorderAdvice {
  product: Product;
  perDay: number;
  perWeek: number;
  stock: number;
  incoming: number;
  daysOfCover: number | null;
  leadTime: number;
  safetyStock: number;
  reorderPoint: number;
  recommendedQty: number;
  investment: number;
  unitCost: number;
  urgency: 'critical' | 'soon' | 'ok' | 'no_data' | 'overstock';
  reason: string;
}

export function reorderAdvice(data: AppData, inv: InventoryResult, today: ISODate = todayISO()): ReorderAdvice[] {
  const s = data.settings;
  const vel = velocities(data, today);
  const out: ReorderAdvice[] = [];
  for (const p of data.products) {
    if (p.isBundle || p.status === 'discontinued' || p.status === 'draft') continue;
    const st = inv.stock[p.id];
    const v = vel[p.id];
    const stock = Math.max(0, st?.qtyAvailable ?? 0);
    const incoming = (st?.qtyOrdered ?? 0) + (st?.qtyInTransit ?? 0);
    const lead = p.leadTimeDays || s.defaultLeadTimeDays;
    const unitCost = st?.lastUnitCost ?? st?.avgUnitCost ?? 0;
    if (v.perDay <= 0) {
      const target = Math.max(p.minStock, p.desiredStock);
      const qty = Math.max(0, target - stock - incoming);
      out.push({
        product: p, perDay: 0, perWeek: 0, stock, incoming, daysOfCover: null, leadTime: lead, safetyStock: p.minStock, reorderPoint: p.minStock,
        recommendedQty: qty, investment: qty * unitCost, unitCost, urgency: qty > 0 ? 'soon' : 'no_data',
        reason: qty > 0 ? `Nog geen verkoopdata; aanvulling tot gewenste voorraad (${target}).` : 'Nog geen verkoopdata in de gekozen periode.',
      });
      continue;
    }
    const safety = Math.max(p.minStock, Math.ceil(v.perDay * s.safetyDays));
    const reorderPoint = Math.ceil(v.perDay * lead + safety);
    const daysOfCover = stock / v.perDay;
    const target = Math.ceil(v.perDay * (lead + s.coverDays) + safety);
    const qty = Math.max(0, target - stock - incoming);
    let urgency: ReorderAdvice['urgency'] = 'ok';
    let reason = `Voorraad dekt ±${Math.floor(daysOfCover)} dagen; levertermijn ${lead} d.`;
    if (stock + incoming <= reorderPoint) {
      urgency = daysOfCover < lead ? 'critical' : 'soon';
      reason = daysOfCover < lead
        ? `Dreigt uit voorraad te raken: dekking ${Math.floor(daysOfCover)} d < levertermijn ${lead} d.`
        : `Onder herbestelpunt (${reorderPoint} st.).`;
    } else if (daysOfCover > lead + s.coverDays * 2.5) {
      urgency = 'overstock';
      reason = `Ruime voorraad: ±${Math.floor(daysOfCover)} dagen dekking.`;
    }
    out.push({ product: p, perDay: v.perDay, perWeek: v.perWeek, stock, incoming, daysOfCover, leadTime: lead, safetyStock: safety, reorderPoint, recommendedQty: urgency === 'ok' || urgency === 'overstock' ? 0 : qty, investment: (urgency === 'ok' || urgency === 'overstock' ? 0 : qty) * unitCost, unitCost, urgency, reason });
  }
  const order = { critical: 0, soon: 1, ok: 2, overstock: 3, no_data: 4 };
  return out.sort((a, b) => order[a.urgency] - order[b.urgency]);
}

// ============================================================
// Productranking
// ============================================================

export interface RankRow {
  product: Product;
  totalProfit: number;
  marginPct: number;
  profitPerUnit: number;
  velocityPerWeek: number;
  stockValue: number;
  returnOnStockPct: number; // bijdrage (lookback) / gemiddeld gebonden voorraadkapitaal
  adRoas: number | null;
  returnRatePct: number;
  units: number;
  revenueEx: number;
  score: number;
}

export function productRanking(data: AppData, inv: InventoryResult, today: ISODate = todayISO()): RankRow[] {
  const s = data.settings;
  const from = addDays(today, -s.salesLookbackDays + 1);
  const pnl = computePnL(data, inv, { from, to: today });
  const vel = velocities(data, today);
  const rows: RankRow[] = [];
  for (const p of data.products) {
    if (p.status === 'draft') continue;
    const r = pnl.byProduct[p.id];
    const units = r ? r.units - r.unitsReturned : 0;
    let stockValue = inv.stock[p.id]?.value ?? 0;
    if (p.isBundle) stockValue = 0;
    const camps = data.campaigns.filter((c) => c.productId === p.id).map((c) => campaignMetrics(c, data, inv, { from, to: today }));
    const spend = sum(camps.map((c) => c.spend));
    const adRev = sum(camps.map((c) => c.revenue));
    const contribution = r?.contribution ?? 0;
    const capital = Math.max(stockValue, (r?.cogs ?? 0) / 2, 1);
    rows.push({
      product: p,
      totalProfit: contribution,
      marginPct: r && r.revenueEx ? (contribution / r.revenueEx) * 100 : 0,
      profitPerUnit: units > 0 ? contribution / units : 0,
      velocityPerWeek: vel[p.id]?.perWeek ?? 0,
      stockValue,
      returnOnStockPct: r ? (contribution / capital) * 100 : 0,
      adRoas: spend > 0 ? adRev / spend : null,
      returnRatePct: vel[p.id]?.returnRatePct ?? 0,
      units,
      revenueEx: r?.revenueEx ?? 0,
      score: 0,
    });
  }
  // samengestelde score: winst per geïnvesteerde euro weegt het zwaarst — NIET de omzet
  const maxBy = (f: (r: RankRow) => number) => Math.max(1e-9, ...rows.map((r) => Math.abs(f(r))));
  const mP = maxBy((r) => r.totalProfit), mR = maxBy((r) => r.returnOnStockPct), mM = maxBy((r) => r.marginPct), mV = maxBy((r) => r.velocityPerWeek);
  for (const r of rows) {
    r.score = 0.35 * (r.returnOnStockPct / mR) + 0.25 * (r.totalProfit / mP) + 0.2 * (r.marginPct / mM) + 0.15 * (r.velocityPerWeek / mV) - 0.05 * (r.returnRatePct / 100);
  }
  return rows.sort((a, b) => b.score - a.score);
}

// ============================================================
// Cashpositie, reserves en herinvesteringsplan
// ============================================================

export interface CashPosition {
  cash: number;
  receivables: number;
  payables: number;
  vatDue: number;
  taxReserve: number;
  socialReserve: number;
  cashReserve: number;
  monthlyFixed: number;
  stockOnHand: number;
  stockPrepaid: number;
  reservedTotal: number;
  reinvestable: number;
  expectedCash: number;
}

export function cashPosition(data: AppData, inv: InventoryResult, today: ISODate = todayISO()): CashPosition {
  const s = data.settings;
  const ledger = cashLedger(data);
  const cash = cashAt(ledger, today);
  const rec = receivables(data).total;
  const pay = payables(data).total;
  const vat = Math.max(0, vatPosition(data, inv, today).due);
  const tr = taxReserves(data, inv, today);
  const monthlyFixed = monthlyFixedCosts(data, inv, today);
  const cashReserve = Math.max(s.minCashReserve, monthlyFixed * s.cashReserveMonths);
  const sc = stockCapital(data, inv);
  const reservedTotal = pay + vat + tr.tax + tr.social + cashReserve;
  return {
    cash, receivables: rec, payables: pay, vatDue: vat, taxReserve: tr.tax, socialReserve: tr.social, cashReserve, monthlyFixed,
    stockOnHand: sc.onHand, stockPrepaid: sc.prepaid, reservedTotal,
    reinvestable: Math.max(0, cash - reservedTotal),
    expectedCash: cash + rec - pay,
  };
}

export interface PlanLine {
  label: string;
  amount: number;
  kind: 'reserve' | 'stock' | 'ads' | 'free' | 'obligation';
  why: string;
}

export interface ReinvestPlan {
  position: CashPosition;
  lines: PlanLine[];
  stockItems: { product: Product; qty: number; amount: number; priority: number; why: string }[];
  adBudget: number;
  adWhy: string;
  free: number;
  ownerPayout: { possible: boolean; amount: number; why: string };
  answers: { q: string; a: string }[];
  assumptions: string[];
}

export function reinvestPlan(data: AppData, inv: InventoryResult, today: ISODate = todayISO()): ReinvestPlan {
  const s = data.settings;
  const pos = cashPosition(data, inv, today);
  const reorder = reorderAdvice(data, inv, today);
  const ranking = productRanking(data, inv, today);
  const rankIdx = new Map(ranking.map((r, i) => [r.product.id, i]));
  const assumptions: string[] = [
    `Verkoopsnelheid op basis van de laatste ${s.salesLookbackDays} dagen.`,
    `Veiligheidsvoorraad = ${s.safetyDays} dagen verkoop; bestelling dekt levertermijn + ${s.coverDays} dagen.`,
    `Cashreserve = max(€${s.minCashReserve}, ${s.cashReserveMonths} × gemiddelde maandelijkse vaste kosten).`,
    `Belastingreserve ${s.taxReservePct}% en sociale bijdragen ${s.socialReservePct}% van het positieve resultaat dit jaar (configureerbare schatting, geen fiscaal advies).`,
    `Maximaal ${s.maxStockShare}% van het herinvesteerbare bedrag gaat naar voorraad.`,
    'Nog te ontvangen bol-uitbetalingen worden NIET als beschikbare cash meegerekend.',
  ];

  let available = pos.reinvestable;
  const lines: PlanLine[] = [
    { label: 'Openstaande betalingen (leveranciers/kosten)', amount: pos.payables, kind: 'obligation', why: 'Facturen die nog betaald moeten worden.' },
    { label: 'Btw-reserve', amount: pos.vatDue, kind: 'reserve', why: vatOn(s) ? 'Saldo btw op verkopen − aftrekbare btw, min reeds betaalde btw.' : 'Niet btw-plichtig ingesteld.' },
    { label: 'Belastingreserve (schatting)', amount: pos.taxReserve, kind: 'reserve', why: `${s.taxReservePct}% van positief resultaat dit jaar.` },
    { label: 'Sociale bijdragen (schatting)', amount: pos.socialReserve, kind: 'reserve', why: `${s.socialReservePct}% van positief resultaat dit jaar.` },
    { label: 'Cashreserve', amount: pos.cashReserve, kind: 'reserve', why: `Buffer voor ±${s.cashReserveMonths} maanden vaste kosten.` },
  ];

  // Voorraad — prioriteit: urgentie, daarna rendement op voorraadkapitaal (niet omzet)
  const stockBudget = available * (s.maxStockShare / 100);
  const candidates = reorder
    .filter((r) => r.recommendedQty > 0 && r.unitCost > 0)
    .map((r) => {
      const ue = unitEconomics(r.product, data, inv);
      const rank = rankIdx.get(r.product.id) ?? 99;
      const loses = ue.contribution <= 0;
      return { r, ue, rank, loses, prio: (r.urgency === 'critical' ? 0 : 1) * 100 + rank };
    })
    .filter((c) => !c.loses)
    .sort((a, b) => a.prio - b.prio);
  let stockLeft = stockBudget;
  const stockItems: ReinvestPlan['stockItems'] = [];
  for (const c of candidates) {
    if (stockLeft < c.r.unitCost) break;
    const qty = Math.min(c.r.recommendedQty, Math.floor(stockLeft / c.r.unitCost));
    if (qty <= 0) continue;
    const amount = qty * c.r.unitCost;
    stockLeft -= amount;
    stockItems.push({
      product: c.r.product, qty, amount, priority: stockItems.length + 1,
      why: `${c.r.reason} Bijdrage ±€${c.ue.contribution.toFixed(2)}/st (${c.ue.roiPct.toFixed(0)}% op kostprijs).${qty < c.r.recommendedQty ? ` Beperkt door budget (advies ${c.r.recommendedQty} st.).` : ''}`,
    });
  }
  const skippedLoss = reorder.filter((r) => r.recommendedQty > 0 && unitEconomics(r.product, data, inv).contribution <= 0);
  const stockTotal = sum(stockItems.map((i) => i.amount));
  available -= stockTotal;

  // Advertenties: alleen als campagnes aantoonbaar winstgevend zijn
  const range = { from: addDays(today, -29), to: today };
  const camps = data.campaigns.map((c) => campaignMetrics(c, data, inv, range)).filter((m) => m.spend > 0);
  const profitable = camps.filter((m) => m.breakEvenAcos !== null && m.orders > 0 && m.acos < m.breakEvenAcos * 0.8);
  const losing = camps.filter((m) => m.breakEvenAcos !== null && m.revenue > 0 && m.acos > m.breakEvenAcos);
  let adBudget = 0;
  let adWhy = 'Geen campagnes met bewezen winstgevendheid in de laatste 30 dagen → geen extra advertentiebudget.';
  if (profitable.length) {
    const current = sum(profitable.map((m) => m.spend));
    adBudget = Math.min(available * 0.25, Math.max(current * 0.5, 0));
    adWhy = `${profitable.length} campagne(s) met ACoS ruim onder break-even. Voorstel: +50% van hun huidige 30-dagenuitgave (max. 25% van het resterende bedrag).`;
  }
  available -= adBudget;
  const free = Math.max(0, available);

  lines.push({ label: 'Nieuwe voorraad', amount: stockTotal, kind: 'stock', why: stockItems.length ? `${stockItems.length} product(en) volgens herbesteladvies en rendement.` : 'Geen dringende herbestelling of onvoldoende budget.' });
  lines.push({ label: 'Advertentiebudget (extra)', amount: adBudget, kind: 'ads', why: adWhy });
  lines.push({ label: 'Vrij beschikbaar', amount: free, kind: 'free', why: 'Na reserves, voorraad en advertenties.' });

  const ownerPossible = free >= s.ownerPayoutThreshold && pos.cash > pos.reservedTotal * 1.2;
  const ownerPayout = {
    possible: ownerPossible,
    amount: ownerPossible ? Math.floor(free * 0.5) : 0,
    why: ownerPossible
      ? `Vrij bedrag (${fmt(free)}) is hoger dan je drempel (${fmt(s.ownerPayoutThreshold)}). Voorstel: maximaal de helft uitkeren, de rest als groeibuffer.`
      : `Nog niet: vrij beschikbaar (${fmt(free)}) ligt onder je drempel van ${fmt(s.ownerPayoutThreshold)} of de reserves zijn nog niet ruim gedekt.`,
  };

  // Antwoorden op kernvragen
  const vel = velocities(data, today);
  const slow = ranking.filter((r) => r.stockValue > 0 && (r.velocityPerWeek < 0.5 || r.totalProfit < 0));
  const best = ranking.filter((r) => r.units > 0).slice(0, 3);
  const avgMargin = (() => {
    const p = computePnL(data, inv, { from: addDays(today, -s.salesLookbackDays + 1), to: today });
    return p.revenueEx > 0 ? p.contributionPct : null;
  })();
  const answers = [
    { q: 'Hoeveel kan ik veilig opnieuw investeren?', a: `${fmt(pos.reinvestable)} — dat is je cash (${fmt(pos.cash)}) min openstaande betalingen, btw-, belasting-, sociale en cashreserves (${fmt(pos.reservedTotal)}).` },
    { q: 'Hoeveel cash moet ik achterhouden?', a: `${fmt(pos.reservedTotal)} in totaal (zie verdeling hieronder).` },
    { q: 'Welk product moet ik opnieuw bestellen?', a: stockItems.length ? stockItems.map((i) => `${i.product.name} (${i.qty} st., ${fmt(i.amount)})`).join('; ') : reorder.some((r) => r.urgency === 'critical' || r.urgency === 'soon') ? 'Er is herbestelbehoefte, maar onvoldoende vrij budget of het product is verlieslatend.' : 'Momenteel geen dringende herbestelling.' },
    { q: 'Welke producten verkopen onvoldoende?', a: slow.length ? slow.map((r) => `${r.product.name} (${r.velocityPerWeek.toFixed(1)}/week, voorraad ${fmt(r.stockValue)})`).join('; ') : 'Geen trage producten met gebonden voorraad gedetecteerd.' },
    { q: 'Welke producten hebben de beste winst per geïnvesteerde euro?', a: best.length ? best.map((r) => `${r.product.name} (${r.returnOnStockPct.toFixed(0)}% rendement op voorraadkapitaal)`).join('; ') : 'Nog onvoldoende verkoopdata.' },
    {
      q: 'Is het verstandig om mijn assortiment uit te breiden?',
      a: avgMargin === null
        ? 'Nog onvoldoende verkoopdata om dit te beoordelen.'
        : free > 300 && avgMargin > 15 && !reorder.some((r) => r.urgency === 'critical')
          ? `Mogelijk: je bijdragemarge is ${avgMargin.toFixed(1)}%, er zijn geen kritieke voorraadtekorten en er blijft ${fmt(free)} vrij. Start klein (testbatch).`
          : `Nog niet: ${reorder.some((r) => r.urgency === 'critical') ? 'eerst bestaande toppers aanvullen' : avgMargin <= 15 ? `bijdragemarge (${avgMargin.toFixed(1)}%) is nog te laag` : 'onvoldoende vrije cash'}.`,
    },
    { q: 'Kan ik mijn advertentiebudget verhogen?', a: profitable.length ? adWhy : losing.length ? `Nee: ${losing.length} campagne(s) hebben een ACoS boven de break-even marge.` : adWhy },
    { q: 'Wanneer kan ik mezelf geld uitbetalen?', a: ownerPayout.why },
  ];
  if (skippedLoss.length) assumptions.push(`Niet opgenomen wegens negatieve bijdrage: ${skippedLoss.map((r) => r.product.name).join(', ')}.`);
  void vel;
  return { position: pos, lines, stockItems, adBudget, adWhy, free, ownerPayout, answers, assumptions };
}

const fmt = (v: number) => new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(v);

// ============================================================
// Cashflowprognose 30/60/90 dagen
// ============================================================

export interface ForecastPoint {
  day: number;
  date: ISODate;
  cash: number;
}

export function cashForecast(data: AppData, inv: InventoryResult, horizon = 90, today: ISODate = todayISO(), includeReorders = true) {
  const s = data.settings;
  const ledger = cashLedger(data);
  const start = cashAt(ledger, today);
  const flows: { date: ISODate; amount: number; label: string }[] = [];

  for (const r of receivables(data).items) flows.push({ date: r.expectedDate < today ? addDays(today, 3) : r.expectedDate, amount: r.amount, label: 'Verwachte bol-uitbetaling' });
  for (const p of payables(data).items) flows.push({ date: p.due < today ? addDays(today, 1) : p.due, amount: -p.amount, label: 'Openstaande betaling' });
  // reeds geregistreerde cashbewegingen in de toekomst
  for (const e of ledger) if (e.date > today) flows.push({ date: e.date, amount: e.amount, label: e.label });

  // terugkerende kosten
  for (const r of data.recurring) {
    if (!r.active) continue;
    const step = r.frequency === 'monthly' ? 1 : r.frequency === 'quarterly' ? 3 : 12;
    let d = r.startDate;
    let guard = 0;
    while (d <= addDays(today, horizon) && guard++ < 500) {
      if (d > today && (!r.endDate || d <= r.endDate)) flows.push({ date: d, amount: -expenseCalc(r, s).incl, label: `Terugkerend: ${r.name}` });
      const dt = fromISO(d);
      dt.setMonth(dt.getMonth() + step);
      d = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }

  // geprojecteerde verkopen (netto uitbetaling) en advertenties o.b.v. lookback
  const lb = Math.min(s.salesLookbackDays, 90);
  const from = addDays(today, -lb + 1);
  const recentOrders = data.orders.filter((o) => o.date >= from && o.date <= today);
  const firstSale = data.orders.reduce<ISODate | null>((m, o) => (!m || o.date < m ? o.date : m), null);
  const effDays = firstSale && firstSale > from ? Math.max(7, daysBetween(firstSale, today) + 1) : lb;
  const dailyPayout = sum(recentOrders.flatMap((o) => o.lines.map((l) => lineCalc(l, s).expectedPayout))) / effDays;
  const dailyAds = sum(data.campaigns.flatMap((c) => c.entries.filter((e) => e.date >= from && e.date <= today).map((e) => adCalc(e.spend, s).cash))) / effDays;

  const reorders = includeReorders ? reorderAdvice(data, inv, today).filter((r) => r.recommendedQty > 0 && r.unitCost > 0) : [];
  for (const r of reorders) {
    const days = r.daysOfCover === null ? 7 : Math.max(1, Math.floor(r.daysOfCover - r.leadTime));
    flows.push({ date: addDays(today, Math.min(horizon, Math.max(1, days))), amount: -r.investment, label: `Herbestelling ${r.product.name}` });
  }

  const points: ForecastPoint[] = [];
  let cash = start;
  const byDate = new Map<string, number>();
  for (const f of flows) byDate.set(f.date, (byDate.get(f.date) || 0) + f.amount);
  for (let i = 0; i <= horizon; i++) {
    const d = addDays(today, i);
    if (i > 0) cash += (byDate.get(d) || 0) + (i > s.payoutDelayDays ? dailyPayout : 0) - dailyAds;
    points.push({ day: i, date: d, cash });
  }
  const at = (n: number) => points[Math.min(n, points.length - 1)].cash;
  return {
    start,
    points,
    d30: at(30),
    d60: at(60),
    d90: at(90),
    dailyPayout,
    dailyAds,
    flows,
    assumptions: [
      `Verwachte uitbetalingen voor openstaande orders na ${s.payoutDelayDays} dagen.`,
      `Openstaande facturen betaald binnen ${s.payablesDueDays} dagen.`,
      `Nieuwe verkopen: gemiddeld ${fmt(dailyPayout)} netto uitbetaling per dag (laatste ${effDays} d), eerste uitbetaling na ${s.payoutDelayDays} d.`,
      `Advertenties: gemiddeld ${fmt(dailyAds)} per dag.`,
      includeReorders ? 'Aanbevolen herbestellingen inbegrepen.' : 'Zonder herbestellingen.',
      'Prognose = projectie, geen werkelijke cijfers.',
    ],
  };
}

export { totalAdStats };
