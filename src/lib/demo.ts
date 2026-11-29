import type { AppData, Settings } from './types';
import { newBatch, newCampaign, newCashTx, newOrder, newOrderLine, newProduct, newRecurring, newExpense } from './defaults';
import { addDays, todayISO, uid } from './util';
import { defaultLineFees } from '../engine/core';

/**
 * Demomodus. ALLE bedragen hieronder zijn fictieve testwaarden: het zijn geen bevestigde
 * leveranciersprijzen, geen gegarandeerde verkoopprijzen en geen officiële bol.com-tarieven.
 */
export function buildDemo(base: AppData): AppData {
  const s: Settings = { ...base.settings };
  const today = todayISO();
  const start = addDays(today, -95);
  const demo = { demo: true as const };
  const note = 'Fictieve testwaarde — controleer leveranciersprijs en actuele bol-tarieven.';

  const vest = newProduct(s, { ...demo, name: 'Hydratatievest', sku: 'DEMO-VEST', ean: '0000000000017', brand: 'Demo', category: 'Running', supplier: 'Demo-leverancier', purchasePriceExVat: 12, salePriceInclVat: 39.95, commissionPct: 15, commissionFixed: 0.5, logisticsCost: 3.2, expectedReturnPct: 4, returnCostPerUnit: 2, minStock: 5, desiredStock: 20, leadTimeDays: 35, status: 'active', description: note });
  const flask = newProduct(s, { ...demo, name: 'Soft flask 500 ml', sku: 'DEMO-FLASK', ean: '0000000000024', brand: 'Demo', category: 'Running', supplier: 'Demo-leverancier', purchasePriceExVat: 3.5, salePriceInclVat: 12.95, commissionPct: 15, commissionFixed: 0.5, logisticsCost: 2.4, expectedReturnPct: 2, returnCostPerUnit: 1.5, minStock: 10, desiredStock: 40, leadTimeDays: 35, status: 'active', description: note });
  const harness = newProduct(s, { ...demo, name: 'LED-reflectieharnas', sku: 'DEMO-LED', ean: '0000000000031', brand: 'Demo', category: 'Veiligheid', supplier: 'Demo-leverancier', purchasePriceExVat: 9.5, salePriceInclVat: 29.95, commissionPct: 15, commissionFixed: 0.5, logisticsCost: 2.9, expectedReturnPct: 5, returnCostPerUnit: 2, adBudgetPerUnit: 2.5, minStock: 5, desiredStock: 20, leadTimeDays: 30, status: 'active', description: note });
  const holder = newProduct(s, { ...demo, name: 'Smartphonehouder', sku: 'DEMO-PHONE', ean: '0000000000048', brand: 'Demo', category: 'Accessoires', supplier: 'Demo-leverancier', purchasePriceExVat: 3, salePriceInclVat: 17.95, commissionPct: 15, commissionFixed: 0.5, logisticsCost: 2.4, expectedReturnPct: 3, returnCostPerUnit: 1.5, minStock: 5, desiredStock: 30, leadTimeDays: 30, status: 'active', description: note });
  const pack = newProduct(s, { ...demo, name: 'Hydratatiepakket (vest + 2 flasks)', sku: 'DEMO-PACK', ean: '0000000000055', brand: 'Demo', category: 'Running', isBundle: true, components: [{ productId: vest.id, qty: 1 }, { productId: flask.id, qty: 2 }], salePriceInclVat: 64.95, commissionPct: 15, commissionFixed: 0.5, logisticsCost: 3.5, expectedReturnPct: 4, returnCostPerUnit: 2.5, adBudgetPerUnit: 4, packagingCost: 0.4, status: 'active', description: note });
  const products = [vest, flask, harness, holder, pack];

  const ref = uid();
  const mk = (productId: string, qty: number, price: number) =>
    newBatch(s, { ...demo, purchaseRef: ref, productId, qty, unitPriceExVat: price, supplier: 'Demo-leverancier', date: addDays(start, 2), receivedDate: addDays(start, 10), paidDate: addDays(start, 2), status: 'received', location: 'bol', vatAmount: s.vatRegime === 'normal' ? qty * price * 0.21 : 0, origin: 'BE', vatDeductible: s.vatRegime === 'normal', costsEstimated: true, transportCost: Math.round(qty * price * 0.04 * 100) / 100, notes: 'Demobatch — fictieve inkoopprijs' });
  const batches = [mk(vest.id, 20, 12), mk(flask.id, 40, 3.5), mk(harness.id, 20, 9.5), mk(holder.id, 30, 3)];

  // Deterministische "random"
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const orders = [];
  const sellable = [
    { p: pack, w: 0.35 },
    { p: harness, w: 0.35 },
    { p: holder, w: 0.3 },
  ];
  let n = 1;
  for (let day = 14; day <= 94; day++) {
    const date = addDays(start, day);
    const chance = 0.3 + (day / 94) * 0.3;
    if (rnd() > chance) continue;
    const pick = () => {
      const r = rnd();
      let acc = 0;
      for (const x of sellable) if ((acc += x.w) >= r) return x.p;
      return holder;
    };
    const lines = [];
    const p1 = pick();
    lines.push(p1);
    if (rnd() < 0.12) {
      const p2 = pick();
      if (p2.id !== p1.id) lines.push(p2);
    }
    const old = day < 80;
    orders.push(
      newOrder({
        ...demo,
        orderNumber: `DEMO-${String(1000 + n++)}`,
        date,
        source: 'demo',
        viaAd: rnd() < 0.3,
        payoutStatus: old ? 'paid' : 'pending',
        payoutDate: old ? addDays(date, 14) : null,
        lines: lines.map((p) => {
          const fees = defaultLineFees(p, 1, p.salePriceInclVat, s);
          return newOrderLine({ productId: p.id, qty: 1, unitPriceInclVat: p.salePriceInclVat, vatRate: p.vatRate, commission: round(fees.commission), logistics: round(fees.logistics), feesEstimated: true });
        }),
      }),
    );
  }
  // één retour
  const ret = orders.find((o) => o.lines[0].productId === harness.id);
  if (ret) {
    ret.lines[0].returnedQty = 1;
    ret.lines[0].refundAmount = ret.lines[0].unitPriceInclVat;
    ret.lines[0].returnCost = 2;
    ret.lines[0].restock = true;
  }
  // receivedAmount = verwachte uitbetaling (null → app berekent)

  const camp = newCampaign({ ...demo, name: 'Demo — LED-harnas', productId: harness.id, startDate: addDays(start, 30), dailyBudget: 3, totalBudget: 150, status: 'active', notes: 'Fictieve advertentiedata' });
  const camp2 = newCampaign({ ...demo, name: 'Demo — Hydratatiepakket', productId: pack.id, startDate: addDays(start, 40), dailyBudget: 4, totalBudget: 200, status: 'active', notes: 'Fictieve advertentiedata' });
  for (let w = 0; w < 9; w++) {
    const d = addDays(start, 30 + w * 7);
    if (d > today) break;
    camp.entries.push({ id: uid(), date: d, spend: round(4 + rnd() * 3), impressions: Math.round(2500 + rnd() * 1500), clicks: Math.round(14 + rnd() * 12), orders: Math.round(rnd() * 1.2), revenue: 0 });
    camp.entries[camp.entries.length - 1].revenue = round(camp.entries[camp.entries.length - 1].orders * 29.95);
  }
  for (let w = 0; w < 8; w++) {
    const d = addDays(start, 40 + w * 7);
    if (d > today) break;
    const ords = Math.round(rnd() * 1.1);
    camp2.entries.push({ id: uid(), date: d, spend: round(6 + rnd() * 4), impressions: Math.round(3000 + rnd() * 2000), clicks: Math.round(30 + rnd() * 25), orders: ords, revenue: round(ords * 64.95) });
  }

  const rec1 = newRecurring(s, { ...demo, name: 'Boekhouder (demo)', amountExVat: 45, category: 'accountant', supplier: 'Demo-boekhouder', frequency: 'monthly', startDate: addDays(start, 5) });
  const rec2 = newRecurring(s, { ...demo, name: 'Software (demo)', amountExVat: 12, category: 'software', supplier: 'Demo-software', frequency: 'monthly', startDate: addDays(start, 5) });
  const exp = newExpense(s, { ...demo, date: addDays(start, 12), amountExVat: 60, category: 'photography', supplier: 'Demo-fotograaf', notes: 'Productfoto’s (demo)' });

  const cash = [newCashTx({ ...demo, type: 'capital', amount: 1000, date: start, note: 'Startkapitaal (demo)' })];

  return {
    ...base,
    settings: { ...s, startDate: start },
    products: [...base.products, ...products],
    batches: [...base.batches, ...batches],
    orders: [...base.orders, ...orders],
    campaigns: [...base.campaigns, camp, camp2],
    recurring: [...base.recurring, rec1, rec2],
    expenses: [...base.expenses, exp],
    cash: [...base.cash.filter((c) => c.type !== 'capital'), ...cash],
  };
}

export function removeDemo(d: AppData): AppData {
  return {
    ...d,
    products: d.products.filter((x) => !x.demo),
    batches: d.batches.filter((x) => !x.demo),
    adjustments: d.adjustments.filter((x) => !x.demo),
    orders: d.orders.filter((x) => !x.demo),
    expenses: d.expenses.filter((x) => !x.demo),
    recurring: d.recurring.filter((x) => !x.demo),
    campaigns: d.campaigns.filter((x) => !x.demo),
    cash: d.cash.filter((x) => !x.demo),
  };
}

export const hasDemo = (d: AppData) => d.products.some((p) => p.demo) || d.orders.some((o) => o.demo);
const round = (v: number) => Math.round(v * 100) / 100;
