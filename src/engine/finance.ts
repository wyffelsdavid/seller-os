import type { AppData, DateRange, ISODate, Trace, DataStatus } from '../lib/types';
import { categoryGroup, categoryLabel, CASH_TX_LABELS } from '../lib/defaults';
import { addDays, inRange, monthsInRange, monthStart, monthEnd, sum, todayISO, safeDiv, fromISO, toISO } from '../lib/util';
import { adCalc, batchCalc, expenseCalc, lineCalc, vatOn } from './core';
import type { InventoryResult } from './inventory';

// ============================================================
// Winst & verlies (managementrapportering, transactiedatum-basis)
// ============================================================

export interface ProductResult {
  productId: string;
  units: number;
  unitsReturned: number;
  grossIncl: number;
  revenueEx: number;
  cogs: number;
  fees: number; // commissie + logistiek + retour + overige orderkosten
  ads: number;
  directCosts: number; // kosten gekoppeld aan product (kostenmodule)
  writeOffs: number;
  grossProfit: number;
  contribution: number; // na variabele kosten incl. advertenties
  estimated: boolean;
}

export interface PnL {
  range: DateRange;
  orders: number;
  units: number;
  unitsReturned: number;
  grossSalesIncl: number;
  discounts: number;
  refundsIncl: number;
  netSalesIncl: number;
  revenueEx: number;
  outputVat: number;
  // B
  cogs: number;
  cogsEstimatedUnits: number;
  writeOffs: number;
  directProductCosts: number;
  cogsTotal: number;
  // C
  commissions: number;
  logistics: number;
  returnCosts: number;
  otherOrderCosts: number;
  adSpend: number;
  bolExpenses: number;
  marketingExpenses: number;
  variableCosts: number;
  // D
  generalExpenses: number;
  // E
  grossProfit: number;
  contribution: number;
  operatingResult: number;
  grossMarginPct: number;
  contributionPct: number;
  netMarginPct: number;
  // btw
  inputVat: number;
  inputVatPurchases: number;
  inputVatExpenses: number;
  inputVatFees: number;
  inputVatAds: number;
  vatBalance: number;
  // detail
  byProduct: Record<string, ProductResult>;
  byCategory: Record<string, number>;
  feesEstimated: boolean;
  hasEstimatedExpenses: boolean;
  status: DataStatus | 'mixed';
}

export function computePnL(data: AppData, inv: InventoryResult, range: DateRange): PnL {
  const s = data.settings;
  const P: PnL = {
    range, orders: 0, units: 0, unitsReturned: 0, grossSalesIncl: 0, discounts: 0, refundsIncl: 0, netSalesIncl: 0,
    revenueEx: 0, outputVat: 0, cogs: 0, cogsEstimatedUnits: 0, writeOffs: 0, directProductCosts: 0, cogsTotal: 0,
    commissions: 0, logistics: 0, returnCosts: 0, otherOrderCosts: 0, adSpend: 0, bolExpenses: 0, marketingExpenses: 0,
    variableCosts: 0, generalExpenses: 0, grossProfit: 0, contribution: 0, operatingResult: 0, grossMarginPct: 0,
    contributionPct: 0, netMarginPct: 0, inputVat: 0, inputVatPurchases: 0, inputVatExpenses: 0, inputVatFees: 0,
    inputVatAds: 0, vatBalance: 0, byProduct: {}, byCategory: {}, feesEstimated: false, hasEstimatedExpenses: false,
    status: 'actual',
  };
  const prod = (id: string): ProductResult =>
    (P.byProduct[id] ??= { productId: id, units: 0, unitsReturned: 0, grossIncl: 0, revenueEx: 0, cogs: 0, fees: 0, ads: 0, directCosts: 0, writeOffs: 0, grossProfit: 0, contribution: 0, estimated: false });

  for (const o of data.orders) {
    if (!inRange(o.date, range)) continue;
    P.orders++;
    for (const l of o.lines) {
      const c = lineCalc(l, s);
      const lc = inv.lineCogs[l.id];
      const cogs = lc?.cost ?? 0;
      P.units += l.qty;
      P.unitsReturned += l.returnedQty;
      P.grossSalesIncl += c.grossIncl;
      P.discounts += c.discount;
      P.refundsIncl += c.refundIncl;
      P.netSalesIncl += c.netIncl - c.refundIncl;
      P.revenueEx += c.netRevenueEx;
      P.outputVat += c.outputVat;
      P.cogs += cogs;
      P.cogsEstimatedUnits += lc?.estimatedQty ?? 0;
      P.commissions += c.commissionCost;
      P.logistics += c.logisticsCost;
      P.returnCosts += c.returnCost;
      P.otherOrderCosts += c.otherCosts;
      P.inputVatFees += c.feeInputVat;
      if (l.feesEstimated) P.feesEstimated = true;
      const pr = prod(l.productId);
      pr.units += l.qty;
      pr.unitsReturned += l.returnedQty;
      pr.grossIncl += c.grossIncl;
      pr.revenueEx += c.netRevenueEx;
      pr.cogs += cogs;
      pr.fees += c.commissionCost + c.logisticsCost + c.returnCost + c.otherCosts;
      if (l.feesEstimated || (lc?.estimatedQty ?? 0) > 0) pr.estimated = true;
    }
  }

  for (const w of inv.writeOffs) {
    if (!inRange(w.date, range)) continue;
    P.writeOffs += w.value;
    prod(w.productId).writeOffs += w.value;
  }

  for (const e of data.expenses) {
    if (!inRange(e.date, range)) continue;
    const ec = expenseCalc(e, s);
    const g = categoryGroup(e.category);
    P.byCategory[e.category] = (P.byCategory[e.category] || 0) + ec.cost;
    P.inputVatExpenses += ec.deductibleVat;
    if (e.status === 'estimated') P.hasEstimatedExpenses = true;
    if (g === 'product') P.directProductCosts += ec.cost;
    else if (g === 'bol') P.bolExpenses += ec.cost;
    else if (g === 'marketing') P.marketingExpenses += ec.cost;
    else P.generalExpenses += ec.cost;
    if (e.productId) prod(e.productId).directCosts += ec.cost;
  }

  for (const c of data.campaigns) {
    for (const en of c.entries) {
      if (!inRange(en.date, range)) continue;
      const ac = adCalc(en.spend, s);
      P.adSpend += ac.cost;
      P.inputVatAds += ac.deductibleVat;
      if (c.productId) prod(c.productId).ads += ac.cost;
    }
  }

  for (const b of data.batches) {
    if (b.isOpening || !inRange(b.date, range)) continue;
    P.inputVatPurchases += batchCalc(b).deductibleVat;
  }

  // module-totalen ook per categorie tonen (alleen weergave, geen dubbeltelling)
  P.byCategory['bol_commission'] = (P.byCategory['bol_commission'] || 0) + P.commissions;
  P.byCategory['bol_logistics'] = (P.byCategory['bol_logistics'] || 0) + P.logistics;
  P.byCategory['sponsored'] = (P.byCategory['sponsored'] || 0) + P.adSpend;

  P.cogsTotal = P.cogs + P.writeOffs + P.directProductCosts;
  P.variableCosts = P.commissions + P.logistics + P.returnCosts + P.otherOrderCosts + P.adSpend + P.bolExpenses + P.marketingExpenses;
  P.grossProfit = P.revenueEx - P.cogsTotal;
  P.contribution = P.grossProfit - P.variableCosts;
  P.operatingResult = P.contribution - P.generalExpenses;
  P.grossMarginPct = safeDiv(P.grossProfit, P.revenueEx) * 100;
  P.contributionPct = safeDiv(P.contribution, P.revenueEx) * 100;
  P.netMarginPct = safeDiv(P.operatingResult, P.revenueEx) * 100;
  P.inputVat = P.inputVatPurchases + P.inputVatExpenses + P.inputVatFees + P.inputVatAds;
  P.vatBalance = P.outputVat - P.inputVat;

  for (const pr of Object.values(P.byProduct)) {
    pr.grossProfit = pr.revenueEx - pr.cogs - pr.writeOffs - pr.directCosts;
    pr.contribution = pr.grossProfit - pr.fees - pr.ads;
  }
  const est = P.feesEstimated || P.cogsEstimatedUnits > 0 || P.hasEstimatedExpenses;
  P.status = est ? 'mixed' : 'actual';
  return P;
}

export function monthlyPnL(data: AppData, inv: InventoryResult, range: DateRange) {
  return monthsInRange(range).map((m) => {
    const r = { from: m + '-01', to: monthEnd(m + '-01') };
    return { month: m, pnl: computePnL(data, inv, r) };
  });
}

// ============================================================
// Cash
// ============================================================

export interface CashEntry {
  date: ISODate;
  amount: number;
  label: string;
  kind: 'capital' | 'owner' | 'supplier' | 'payout' | 'expense' | 'ads' | 'vat' | 'tax' | 'other';
  ref?: string;
}

export function cashLedger(data: AppData): CashEntry[] {
  const s = data.settings;
  const out: CashEntry[] = [];
  for (const t of data.cash) {
    const meta = CASH_TX_LABELS[t.type];
    const kind: CashEntry['kind'] =
      t.type === 'capital' ? 'capital' : t.type === 'deposit' || t.type === 'withdrawal' ? 'owner' : t.type.startsWith('vat') ? 'vat' : t.type === 'tax_payment' || t.type === 'social_payment' ? 'tax' : 'other';
    out.push({ date: t.date, amount: meta.dir * t.amount, label: meta.label + (t.note ? ` — ${t.note}` : ''), kind, ref: t.id });
  }
  for (const b of data.batches) {
    if (b.isOpening || !b.paid) continue;
    out.push({ date: b.paidDate || b.date, amount: -batchCalc(b).cashOut, label: `Betaling leverancier ${b.supplier || ''}`.trim(), kind: 'supplier', ref: b.id });
  }
  for (const o of data.orders) {
    if (o.payoutStatus !== 'paid') continue;
    const amt = o.receivedAmount ?? sum(o.lines.map((l) => lineCalc(l, s).expectedPayout));
    out.push({ date: o.payoutDate || o.date, amount: amt, label: `Uitbetaling bol ${o.orderNumber}`, kind: 'payout', ref: o.id });
  }
  for (const e of data.expenses) {
    if (!e.paid) continue;
    out.push({ date: e.paidDate || e.date, amount: -expenseCalc(e, s).incl, label: categoryLabel(e.category) + (e.supplier ? ` — ${e.supplier}` : ''), kind: 'expense', ref: e.id });
  }
  for (const c of data.campaigns) {
    for (const en of c.entries) {
      if (en.spend <= 0) continue;
      out.push({ date: en.date, amount: -adCalc(en.spend, s).cash, label: `Advertenties — ${c.name}`, kind: 'ads', ref: c.id });
    }
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

export function cashAt(ledger: CashEntry[], date: ISODate) {
  let v = 0;
  for (const e of ledger) {
    if (e.date > date) break;
    v += e.amount;
  }
  return v;
}

export function cashSeries(ledger: CashEntry[], range: DateRange, stepDays = 1) {
  const out: { date: ISODate; cash: number }[] = [];
  let i = 0;
  let v = 0;
  for (let d = range.from; d <= range.to; d = addDays(d, stepDays)) {
    while (i < ledger.length && ledger[i].date <= d) v += ledger[i++].amount;
    out.push({ date: d, cash: v });
  }
  return out;
}

// ============================================================
// Openstaande posten, btw, reserves
// ============================================================

export function receivables(data: AppData) {
  const s = data.settings;
  const items = data.orders
    .filter((o) => o.payoutStatus !== 'paid')
    .map((o) => ({
      order: o,
      amount: sum(o.lines.map((l) => lineCalc(l, s).expectedPayout)),
      expectedDate: addDays(o.date, s.payoutDelayDays),
    }));
  return { items, total: sum(items.map((i) => i.amount)) };
}

export function payables(data: AppData) {
  const s = data.settings;
  const items: { date: ISODate; due: ISODate; label: string; amount: number; kind: 'batch' | 'expense'; id: string }[] = [];
  for (const b of data.batches) {
    if (b.isOpening || b.paid) continue;
    items.push({ date: b.date, due: addDays(b.date, s.payablesDueDays), label: `Aankoop ${b.supplier || ''} ${b.invoiceNo || ''}`.trim(), amount: batchCalc(b).cashOut, kind: 'batch', id: b.id });
  }
  for (const e of data.expenses) {
    if (e.paid) continue;
    items.push({ date: e.date, due: addDays(e.date, s.payablesDueDays), label: `${categoryLabel(e.category)} ${e.supplier}`.trim(), amount: expenseCalc(e, s).incl, kind: 'expense', id: e.id });
  }
  return { items, total: sum(items.map((i) => i.amount)) };
}

export function vatPosition(data: AppData, inv: InventoryResult, upTo: ISODate = todayISO()) {
  if (!vatOn(data.settings)) return { output: 0, input: 0, paid: 0, refunded: 0, due: 0 };
  const all = computePnL(data, inv, { from: '1900-01-01', to: upTo });
  const paid = sum(data.cash.filter((t) => t.type === 'vat_payment' && t.date <= upTo).map((t) => t.amount));
  const refunded = sum(data.cash.filter((t) => t.type === 'vat_refund' && t.date <= upTo).map((t) => t.amount));
  return { output: all.outputVat, input: all.inputVat, paid, refunded, due: all.vatBalance - paid + refunded };
}

export function taxReserves(data: AppData, inv: InventoryResult, today: ISODate = todayISO()) {
  const s = data.settings;
  const ytd = computePnL(data, inv, { from: today.slice(0, 4) + '-01-01', to: today });
  const base = Math.max(0, ytd.operatingResult);
  const taxPaid = sum(data.cash.filter((t) => t.type === 'tax_payment' && t.date.slice(0, 4) === today.slice(0, 4)).map((t) => t.amount));
  const socialPaid = sum(data.cash.filter((t) => t.type === 'social_payment' && t.date.slice(0, 4) === today.slice(0, 4)).map((t) => t.amount));
  const tax = Math.max(0, base * (s.taxReservePct / 100) - taxPaid);
  const social = Math.max(0, base * (s.socialReservePct / 100) - socialPaid);
  return { ytdResult: ytd.operatingResult, base, tax, social, taxPaid, socialPaid };
}

export function stockCapital(data: AppData, inv: InventoryResult) {
  const onHand = sum(Object.values(inv.stock).map((x) => x.value));
  const ordered = sum(Object.values(inv.stock).map((x) => x.valueOrdered));
  const inTransit = sum(Object.values(inv.stock).map((x) => x.valueInTransit));
  // alleen reeds betaalde, niet-ontvangen batches zitten effectief als cash "vast"
  const prepaid = sum(data.batches.filter((b) => b.status !== 'received' && b.paid && !b.isOpening).map((b) => batchCalc(b).totalCost));
  return { onHand, ordered, inTransit, prepaid, total: onHand + prepaid };
}

/** Gemiddelde maandelijkse algemene (vaste) kosten over de laatste 3 volledige maanden, of de terugkerende kosten. */
export function monthlyFixedCosts(data: AppData, inv: InventoryResult, today: ISODate = todayISO()) {
  const from = monthStart(addDays(monthStart(today), -85));
  const to = addDays(monthStart(today), -1);
  const p = computePnL(data, inv, { from, to });
  const months = Math.max(1, Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / (30.4 * 86400000)));
  const hist = p.generalExpenses / months;
  const recurring = sum(
    data.recurring
      .filter((r) => r.active && (!r.endDate || r.endDate >= today))
      .map((r) => {
        const c = expenseCalc(r, data.settings).cost;
        return r.frequency === 'monthly' ? c : r.frequency === 'quarterly' ? c / 3 : c / 12;
      }),
  );
  return Math.max(hist, recurring);
}

// ============================================================
// Traces (klik op een cijfer → zie de berekening)
// ============================================================

export function pnlTraces(p: PnL): Record<string, Trace> {
  const st = p.status;
  return {
    grossSalesIncl: {
      title: 'Totale omzet (incl. btw)', value: p.grossSalesIncl, formula: 'Σ aantal × verkoopprijs incl. btw (vóór korting en terugbetaling)', status: 'actual',
      parts: [{ label: `Orders in periode`, value: p.orders }, { label: 'Verkochte eenheden', value: p.units }, { label: 'Bruto verkoop incl. btw', value: p.grossSalesIncl, sign: '=' }],
    },
    revenueEx: {
      title: 'Omzet exclusief btw', value: p.revenueEx, formula: '(bruto incl. − kortingen − terugbetalingen) ÷ (1 + btw%)', status: 'actual',
      parts: [
        { label: 'Bruto verkoop incl. btw', value: p.grossSalesIncl, sign: '+' },
        { label: 'Kortingen', value: p.discounts, sign: '-' },
        { label: 'Terugbetalingen', value: p.refundsIncl, sign: '-' },
        { label: 'Btw op verkopen (geen omzet)', value: p.outputVat, sign: '-' },
        { label: 'Omzet excl. btw', value: p.revenueEx, sign: '=' },
      ],
      notes: ['Btw is geen omzet: het btw-bedrag wordt apart gehouden als btw-verplichting.'],
    },
    cogs: {
      title: 'Kostprijs verkochte goederen', value: p.cogsTotal, formula: 'kostprijs uit voorraadbatches (FIFO/gewogen gemiddelde) + afschrijvingen + rechtstreekse productkosten', status: p.cogsEstimatedUnits > 0 ? 'mixed' : 'actual',
      parts: [
        { label: 'Kostprijs verkochte producten (na teruggenomen retouren)', value: p.cogs, sign: '+' },
        { label: 'Voorraadverliezen (beschadigd/verloren/correcties)', value: p.writeOffs, sign: '+' },
        { label: 'Andere rechtstreekse productkosten', value: p.directProductCosts, sign: '+' },
        { label: 'Totaal', value: p.cogsTotal, sign: '=' },
      ],
      notes: [
        'Aankopen van voorraad zijn géén kost: ze worden pas kost wanneer het product verkocht wordt.',
        ...(p.cogsEstimatedUnits > 0 ? [`${p.cogsEstimatedUnits} eenheden verkocht zonder geregistreerde voorraad → geschatte kostprijs.`] : []),
      ],
    },
    commissions: { title: 'Bol.com-commissies', value: p.commissions, formula: 'Σ commissie per orderlijn', status: p.feesEstimated ? 'mixed' : 'actual', parts: [{ label: 'Commissies', value: p.commissions, sign: '=' }], notes: p.feesEstimated ? ['Sommige orderlijnen gebruiken geschatte tarieven uit de productfiche.'] : [] },
    logistics: { title: 'Logistieke kosten', value: p.logistics + p.returnCosts, formula: 'Σ logistiek per orderlijn + retourkosten', status: p.feesEstimated ? 'mixed' : 'actual', parts: [{ label: 'Logistiek via bol', value: p.logistics, sign: '+' }, { label: 'Retourkosten', value: p.returnCosts, sign: '+' }, { label: 'Totaal', value: p.logistics + p.returnCosts, sign: '=' }] },
    adSpend: { title: 'Advertentiekosten', value: p.adSpend, formula: 'Σ werkelijke advertentie-uitgaven uit de advertentiemodule', status: 'actual', parts: [{ label: 'Advertentie-uitgaven', value: p.adSpend, sign: '=' }], notes: ['Advertentiekosten worden enkel via de advertentiemodule geteld (geen dubbeltelling via orders of kosten).'] },
    otherCosts: {
      title: 'Overige kosten', value: p.otherOrderCosts + p.bolExpenses + p.marketingExpenses + p.generalExpenses, formula: 'overige orderkosten + bol-kosten + marketing + algemene kosten', status: p.hasEstimatedExpenses ? 'mixed' : 'actual',
      parts: [
        { label: 'Overige orderkosten', value: p.otherOrderCosts, sign: '+' },
        { label: 'Andere bol.com-kosten', value: p.bolExpenses, sign: '+' },
        { label: 'Marketing (excl. advertenties)', value: p.marketingExpenses, sign: '+' },
        { label: 'Algemene bedrijfskosten', value: p.generalExpenses, sign: '+' },
      ],
    },
    grossProfit: {
      title: 'Brutowinst', value: p.grossProfit, formula: 'omzet excl. btw − kostprijs verkochte goederen', status: st,
      parts: [{ label: 'Omzet excl. btw', value: p.revenueEx, sign: '+' }, { label: 'Kostprijs verkochte goederen', value: p.cogsTotal, sign: '-' }, { label: 'Brutowinst', value: p.grossProfit, sign: '=' }],
    },
    operatingResult: {
      title: 'Bedrijfsresultaat vóór belastingen', value: p.operatingResult, formula: 'brutowinst − variabele verkoopkosten − algemene kosten', status: st,
      parts: [
        { label: 'Omzet excl. btw', value: p.revenueEx, sign: '+' },
        { label: 'Kostprijs verkochte goederen', value: p.cogsTotal, sign: '-' },
        { label: 'Brutowinst', value: p.grossProfit, sign: '=' },
        { label: 'Commissies', value: p.commissions, sign: '-' },
        { label: 'Logistiek', value: p.logistics, sign: '-' },
        { label: 'Retourkosten', value: p.returnCosts, sign: '-' },
        { label: 'Overige orderkosten', value: p.otherOrderCosts, sign: '-' },
        { label: 'Advertenties', value: p.adSpend, sign: '-' },
        { label: 'Andere bol-kosten', value: p.bolExpenses, sign: '-' },
        { label: 'Marketing', value: p.marketingExpenses, sign: '-' },
        { label: 'Bijdrage na variabele kosten', value: p.contribution, sign: '=' },
        { label: 'Algemene bedrijfskosten', value: p.generalExpenses, sign: '-' },
        { label: 'Bedrijfsresultaat', value: p.operatingResult, sign: '=' },
      ],
      notes: ['Btw, eigen stortingen/opnames en voorraadaankopen beïnvloeden het resultaat niet.'],
    },
  };
}

export function rangeLabel(r: DateRange) {
  return `${toISO(fromISO(r.from))} → ${r.to}`;
}
