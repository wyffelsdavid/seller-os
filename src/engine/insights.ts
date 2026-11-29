import type { AppData, DateRange, ISODate } from '../lib/types';
import { addDays, daysBetween, safeDiv, sum, todayISO, addMonths, monthStart } from '../lib/util';
import type { InventoryResult } from './inventory';
import { computePnL } from './finance';
import { cashPosition, reorderAdvice, velocities } from './advisor';
import { unitEconomics } from './products';
import { vatOn, expenseCalc } from './core';

export interface Insight {
  level: 'good' | 'warn' | 'bad' | 'info';
  title: string;
  detail: string;
}

export function previousRange(r: DateRange): DateRange {
  const len = daysBetween(r.from, r.to) + 1;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

/** Automatische inzichten — uitsluitend op basis van geregistreerde gegevens. */
export function insights(data: AppData, inv: InventoryResult, range: DateRange, today: ISODate = todayISO()): Insight[] {
  const out: Insight[] = [];
  const cur = computePnL(data, inv, range);
  const prev = computePnL(data, inv, previousRange(range));
  const fmt = (v: number) => new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(v);

  if (cur.orders === 0 && data.orders.length === 0) {
    out.push({ level: 'info', title: 'Nog geen verkopen geregistreerd', detail: 'Registreer verkopen of importeer een CSV om inzichten te krijgen.' });
  }

  if (prev.revenueEx > 0 && cur.revenueEx > 0) {
    const revGrowth = (cur.revenueEx / prev.revenueEx - 1) * 100;
    const marginDelta = cur.contributionPct - prev.contributionPct;
    if (revGrowth > 5 && marginDelta < -2) out.push({ level: 'warn', title: 'Je omzet stijgt, maar je winstmarge daalt', detail: `Omzet +${revGrowth.toFixed(0)}% t.o.v. vorige periode, bijdragemarge ${marginDelta.toFixed(1)} procentpunt.` });
    else if (revGrowth > 5 && marginDelta >= 0) out.push({ level: 'good', title: 'Omzet stijgt en de marge verbetert', detail: `Omzet +${revGrowth.toFixed(0)}%, bijdragemarge ${cur.contributionPct.toFixed(1)}%.` });
    else if (revGrowth < -15) out.push({ level: 'warn', title: 'Omzet daalt', detail: `Omzet ${revGrowth.toFixed(0)}% t.o.v. vorige periode.` });
    const adGrowth = prev.adSpend > 0 ? (cur.adSpend / prev.adSpend - 1) * 100 : 0;
    if (prev.adSpend > 0 && adGrowth > revGrowth + 10) out.push({ level: 'warn', title: 'Advertentiekosten stijgen sneller dan de omzet', detail: `Advertenties +${adGrowth.toFixed(0)}% vs omzet ${revGrowth >= 0 ? '+' : ''}${revGrowth.toFixed(0)}%.` });
  }

  if (cur.revenueEx > 0 && cur.adSpend > 0) {
    const adShare = (cur.adSpend / cur.revenueEx) * 100;
    const marginBeforeAds = cur.contributionPct + adShare;
    if (adShare > marginBeforeAds * 0.6) out.push({ level: 'bad', title: 'Je advertentiekosten zijn te hoog ten opzichte van je omzet', detail: `Advertenties = ${adShare.toFixed(1)}% van de omzet excl. btw en slorpen ${(safeDiv(adShare, marginBeforeAds) * 100).toFixed(0)}% van je marge vóór advertenties op.` });
  }

  if (cur.operatingResult < 0 && cur.revenueEx > 0) out.push({ level: 'bad', title: 'Verlies in deze periode', detail: `Bedrijfsresultaat ${fmt(cur.operatingResult)}. Bekijk de kostenverdeling en productmarges.` });

  // Productinzichten
  const prods = Object.values(cur.byProduct).filter((p) => p.revenueEx > 0);
  const totalRev = sum(prods.map((p) => p.revenueEx));
  const avgMargin = safeDiv(sum(prods.map((p) => p.contribution)), totalRev) * 100;
  const vel = velocities(data, today);
  const reorder = new Map(reorderAdvice(data, inv, today).map((r) => [r.product.id, r]));
  for (const pr of prods) {
    const p = data.products.find((x) => x.id === pr.productId);
    if (!p) continue;
    const m = safeDiv(pr.contribution, pr.revenueEx) * 100;
    const share = safeDiv(pr.revenueEx, totalRev) * 100;
    if (pr.contribution < 0) out.push({ level: 'bad', title: `${p.name} wordt met verlies verkocht`, detail: `Bijdrage ${fmt(pr.contribution)} op ${fmt(pr.revenueEx)} omzet.` });
    else if (share >= 25 && m < avgMargin * 0.6) out.push({ level: 'warn', title: `${p.name} verkoopt goed, maar levert weinig winst op`, detail: `${share.toFixed(0)}% van de omzet, maar bijdragemarge ${m.toFixed(1)}% (gemiddeld ${avgMargin.toFixed(1)}%).` });
    else if (m > avgMargin * 1.25 && m > 15) {
      const comps = p.isBundle ? p.components.map((c) => reorder.get(c.productId)).filter(Boolean) : [reorder.get(p.id)];
      const low = comps.some((r) => r && (r.urgency === 'critical' || r.urgency === 'soon'));
      out.push({ level: 'good', title: `${p.name} heeft een hoge marge${low ? ' en verdient meer voorraad' : ''}`, detail: `Bijdragemarge ${m.toFixed(1)}% (gemiddeld ${avgMargin.toFixed(1)}%)${low ? '; voorraad ligt onder het herbestelpunt.' : '.'}` });
    }
  }

  // Kapitaal in voorraad
  const stockValue = sum(Object.values(inv.stock).map((s) => s.value));
  const last30 = computePnL(data, inv, { from: addDays(today, -29), to: today });
  if (stockValue > 0 && last30.cogs > 0) {
    const daysCover = stockValue / (last30.cogs / 30);
    if (daysCover > 120) out.push({ level: 'warn', title: 'Je hebt momenteel te veel kapitaal vastzitten in voorraad', detail: `${fmt(stockValue)} voorraad = ±${Math.round(daysCover)} dagen verkoop aan huidig tempo.` });
  } else if (stockValue > 0 && last30.cogs === 0 && data.orders.length > 0) {
    out.push({ level: 'warn', title: 'Voorraad zonder recente verkoop', detail: `${fmt(stockValue)} aan voorraad en geen verkopen in de laatste 30 dagen.` });
  }

  // Cash voor herbestellingen
  const pos = cashPosition(data, inv, today);
  const needed = sum([...reorder.values()].filter((r) => r.urgency === 'critical' || r.urgency === 'soon').map((r) => r.investment));
  if (needed > 0 && pos.reinvestable < needed) out.push({ level: 'bad', title: 'Je hebt onvoldoende cashreserve om opnieuw in te kopen', detail: `Nodig voor herbestellingen: ${fmt(needed)}; veilig herinvesteerbaar: ${fmt(pos.reinvestable)}.` });
  if (pos.cash < 0) out.push({ level: 'bad', title: 'Negatieve cashpositie', detail: `Je geregistreerde cash staat op ${fmt(pos.cash)}. Controleer stortingen en betalingen.` });
  if (cur.operatingResult > 0 && pos.reinvestable <= 0 && pos.cash > 0) out.push({ level: 'warn', title: 'Winst, maar weinig vrije cash', detail: 'Je maakt winst, maar je cash zit vast in voorraad, openstaande uitbetalingen of reserves.' });

  for (const r of reorder.values()) if (r.urgency === 'critical') out.push({ level: 'bad', title: `${r.product.name} dreigt uit voorraad te raken`, detail: r.reason });
  void vel;
  if (!out.length) out.push({ level: 'info', title: 'Geen opvallende signalen', detail: 'Er zijn in deze periode geen afwijkingen gedetecteerd op basis van je gegevens.' });
  const order = { bad: 0, warn: 1, good: 2, info: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

// ============================================================
// Ontbrekende / aandachtspunten in de gegevens
// ============================================================

export interface MissingItem {
  area: string;
  text: string;
  route: string;
  level: 'warn' | 'info' | 'bad';
}

export function missingData(data: AppData, inv: InventoryResult, today: ISODate = todayISO()): MissingItem[] {
  const out: MissingItem[] = [];
  const s = data.settings;
  if (s.vatRegime === null) out.push({ area: 'Instellingen', text: 'Btw-regime is nog niet bevestigd.', route: '/instellingen', level: 'bad' });
  for (const p of data.products) {
    if (p.status === 'draft') continue;
    const miss: string[] = [];
    if (!p.isBundle && p.purchasePriceExVat <= 0) miss.push('inkoopprijs');
    if (p.salePriceInclVat <= 0) miss.push('verkoopprijs');
    if (p.commissionPct <= 0 && p.commissionFixed <= 0) miss.push('bol-commissie');
    if (s.fulfilment === 'lvb' && p.logisticsCost <= 0) miss.push('logistieke kost');
    if (!p.ean) miss.push('EAN');
    if (p.isBundle && !p.components.length) miss.push('bundelcomponenten');
    if (miss.length) out.push({ area: 'Producten', text: `${p.name || 'Naamloos'}: ${miss.join(', ')} ontbreekt.`, route: `/producten/${p.id}`, level: 'warn' });
    if (p.costsEstimated) out.push({ area: 'Producten', text: `${p.name}: kostprijs/tarieven zijn nog schattingen.`, route: `/producten/${p.id}`, level: 'info' });
    const st = inv.stock[p.id];
    if (st && st.soldWithoutStock > 0) out.push({ area: 'Voorraad', text: `${p.name}: ${st.soldWithoutStock} st. verkocht zonder geregistreerde voorraad (geschatte kostprijs gebruikt).`, route: '/voorraad', level: 'bad' });
    if (st && st.qtyAvailable < 0) out.push({ area: 'Voorraad', text: `${p.name}: negatieve voorraad (${st.qtyAvailable}).`, route: '/voorraad', level: 'bad' });
  }
  const estOrders = data.orders.filter((o) => o.lines.some((l) => l.feesEstimated)).length;
  if (estOrders) out.push({ area: 'Verkopen', text: `${estOrders} order(s) met geschatte bol-kosten — vervang door werkelijke bedragen uit je bol-factuur.`, route: '/verkopen', level: 'info' });
  const late = data.orders.filter((o) => o.payoutStatus !== 'paid' && daysBetween(o.date, today) > s.payoutDelayDays + 14).length;
  if (late) out.push({ area: 'Verkopen', text: `${late} order(s) nog niet als uitbetaald gemarkeerd (ouder dan ${s.payoutDelayDays + 14} dagen).`, route: '/verkopen', level: 'warn' });
  const unpaidBatches = data.batches.filter((b) => !b.paid && !b.isOpening).length;
  if (unpaidBatches) out.push({ area: 'Voorraad', text: `${unpaidBatches} aankoop/aankopen nog niet betaald.`, route: '/voorraad', level: 'info' });
  const estBatches = data.batches.filter((b) => b.costsEstimated).length;
  if (estBatches) out.push({ area: 'Voorraad', text: `${estBatches} aankoop/aankopen met geschatte kostprijs.`, route: '/voorraad', level: 'info' });
  const noCampProduct = data.campaigns.filter((c) => !c.productId).length;
  if (noCampProduct) out.push({ area: 'Advertenties', text: `${noCampProduct} campagne(s) zonder gekoppeld product (geen marge-analyse mogelijk).`, route: '/advertenties', level: 'info' });
  if (!data.cash.some((c) => c.type === 'capital')) out.push({ area: 'Cash', text: 'Geen startkapitaal geregistreerd.', route: '/financieel', level: 'warn' });
  if (!s.lastBackupAt || daysBetween(s.lastBackupAt.slice(0, 10), today) > s.backupReminderDays) out.push({ area: 'Back-up', text: s.lastBackupAt ? `Laatste back-up is ouder dan ${s.backupReminderDays} dagen.` : 'Nog nooit een back-up gemaakt.', route: '/instellingen', level: 'warn' });
  return out;
}

// ============================================================
// Terugkerende kosten materialiseren (t/m vandaag, zonder duplicaten)
// ============================================================

export function dueRecurring(data: AppData, today: ISODate = todayISO()) {
  const existing = new Set(data.expenses.map((e) => e.recurringKey).filter(Boolean) as string[]);
  const out: { recurringId: string; key: string; date: ISODate }[] = [];
  for (const r of data.recurring) {
    if (!r.active) continue;
    const step = r.frequency === 'monthly' ? 1 : r.frequency === 'quarterly' ? 3 : 12;
    let d = r.startDate;
    let guard = 0;
    while (d <= today && guard++ < 600) {
      if (!r.endDate || d <= r.endDate) {
        const key = `${r.id}:${d}`;
        if (!existing.has(key)) out.push({ recurringId: r.id, key, date: d });
      }
      d = addMonths(r.startDate, step * guard);
    }
  }
  return out;
}

// ============================================================
// Scenarioanalyse
// ============================================================

export interface ScenarioInput {
  extraStock: number; // € extra voorraad
  pricePct: number; // +5 = +5%
  adMultiplier: number; // 2 = verdubbelen
  volumePct: number;
  returnMultiplier: number;
  supplierPct: number;
}

export interface ScenarioResult {
  revenue: number;
  profit: number;
  contribution: number;
  monthlyCash: number;
  stockValue: number;
  stockDays: number | null;
  breakEvenRevenue: number | null;
  breakEvenUnits: number | null;
  units: number;
}

export function scenarioBaseline(data: AppData, inv: InventoryResult, today: ISODate = todayISO(), manualUnits: Record<string, number> = {}) {
  const s = data.settings;
  const lb = s.salesLookbackDays;
  const range = { from: addDays(today, -lb + 1), to: today };
  const pnl = computePnL(data, inv, range);
  const firstSale = data.orders.reduce<ISODate | null>((m, o) => (!m || o.date < m ? o.date : m), null);
  const effDays = firstSale && firstSale > range.from ? Math.max(7, daysBetween(firstSale, today) + 1) : lb;
  const k = 30 / effDays;
  const rows = data.products
    .filter((p) => p.status !== 'draft' && p.status !== 'discontinued')
    .map((p) => {
      const r = pnl.byProduct[p.id];
      const ue = unitEconomics(p, data, inv);
      const histUnits = r ? (r.units - r.unitsReturned) * k : 0;
      const units = manualUnits[p.id] ?? histUnits;
      const priceIncl = r && r.units > 0 ? r.grossIncl / r.units : p.salePriceInclVat;
      return { product: p, ue, units, histUnits, priceIncl, returnPct: r && r.units ? (r.unitsReturned / r.units) * 100 : p.expectedReturnPct, ads: (r?.ads ?? 0) * k };
    });
  const fixed = (pnl.generalExpenses + pnl.marketingExpenses + pnl.bolExpenses) * k;
  const unattributedAds = Math.max(0, pnl.adSpend - sum(Object.values(pnl.byProduct).map((x) => x.ads))) * k;
  const stockValue = sum(Object.values(inv.stock).map((x) => x.value));
  return { rows, fixed, unattributedAds, stockValue, effDays, vatOn: vatOn(s) };
}

export function runScenario(base: ReturnType<typeof scenarioBaseline>, sc: ScenarioInput, data: AppData): ScenarioResult {
  const s = data.settings;
  const on = base.vatOn;
  const fv = s.feeVatRate / 100;
  const feeFactor = on ? 1 : 1 + fv;
  let revenue = 0, contribution = 0, cogs = 0, units = 0, variablePerRev = 0;
  for (const r of base.rows) {
    const p = r.product;
    const u = r.units * (1 + sc.volumePct / 100);
    const priceIncl = r.priceIncl * (1 + sc.pricePct / 100);
    const v = on ? p.vatRate / 100 : 0;
    const priceEx = priceIncl / (1 + v);
    const retPct = Math.min(100, r.returnPct * sc.returnMultiplier) / 100;
    const landed = r.ue.landedCost * (1 + sc.supplierPct / 100);
    const commBase = s.commissionBase === 'incl' ? priceIncl : priceEx;
    const comm = (commBase * (p.commissionPct / 100) + p.commissionFixed) * feeFactor;
    const logi = p.logisticsCost * feeFactor;
    const netU = u * (1 - retPct);
    const retCost = u * retPct * (p.returnCostPerUnit * feeFactor);
    const rev = netU * priceEx;
    const unitCogs = netU * landed;
    const c = rev - unitCogs - u * comm - u * logi - retCost - r.ads * sc.adMultiplier;
    revenue += rev;
    cogs += unitCogs;
    contribution += c;
    units += netU;
    variablePerRev += rev - unitCogs - u * comm - u * logi - retCost;
  }
  const adsOther = base.unattributedAds * sc.adMultiplier;
  contribution -= adsOther;
  const profit = contribution - base.fixed;
  const stockValue = base.stockValue * (1 + sc.supplierPct / 100 * 0) + sc.extraStock;
  const dailyCogs = cogs / 30;
  const cmRatio = revenue > 0 ? (contribution + 0) / revenue : 0;
  return {
    revenue,
    profit,
    contribution,
    monthlyCash: profit - sc.extraStock,
    stockValue,
    stockDays: dailyCogs > 0 ? stockValue / dailyCogs : null,
    breakEvenRevenue: cmRatio > 0 ? base.fixed / cmRatio : null,
    breakEvenUnits: cmRatio > 0 && units > 0 ? base.fixed / (contribution / units) : null,
    units,
  };
}

export function monthStartsBack(today: ISODate, n: number) {
  return Array.from({ length: n }, (_, i) => monthStart(addMonths(today, -(n - 1 - i))));
}

export function expenseTotalsByMonth(data: AppData, months: string[]) {
  return months.map((m) => ({
    month: m,
    total: sum(data.expenses.filter((e) => e.date.slice(0, 7) === m).map((e) => expenseCalc(e, data.settings).cost)),
  }));
}
