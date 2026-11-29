import { describe, it, expect } from 'vitest';
import type { AppData } from '../lib/types';
import { emptyData, newBatch, newProduct, newOrder, newOrderLine, newExpense, newCampaign, newCashTx } from '../lib/defaults';
import { runInventory } from '../engine/inventory';
import { computePnL, cashAt, cashLedger, vatPosition, receivables } from '../engine/finance';
import { campaignMetrics } from '../engine/ads';
import { cashPosition, reinvestPlan, reorderAdvice } from '../engine/advisor';
import { unitEconomics } from '../engine/products';
import { runScenario, scenarioBaseline, dueRecurring } from '../engine/insights';

const R = { from: '2026-01-01', to: '2026-12-31' };
const close = (a: number, b: number, d = 2) => expect(a).toBeCloseTo(b, d);

function base(regime: 'normal' | 'small_business' = 'normal', method: 'FIFO' | 'WAC' = 'FIFO'): AppData {
  const d = emptyData();
  d.settings.vatRegime = regime;
  d.settings.valuationMethod = method;
  d.settings.onboarded = true;
  d.cash.push(newCashTx({ type: 'capital', amount: 1000, date: '2026-01-01' }));
  const vest = newProduct(d.settings, { id: 'vest', name: 'Hydratatievest', purchasePriceExVat: 12, salePriceInclVat: 30.25, vatRate: 21, commissionPct: 10, logisticsCost: 3 });
  const flask = newProduct(d.settings, { id: 'flask', name: 'Soft flask', purchasePriceExVat: 3.5, salePriceInclVat: 12.1, vatRate: 21 });
  const pack = newProduct(d.settings, { id: 'pack', name: 'Hydratatiepakket', isBundle: true, components: [{ productId: 'vest', qty: 1 }, { productId: 'flask', qty: 2 }], salePriceInclVat: 64.95 });
  d.products.push(vest, flask, pack);
  return d;
}

function buy(d: AppData, productId: string, qty: number, price: number, date = '2026-02-01', extra: Partial<ReturnType<typeof newBatch>> = {}) {
  const b = newBatch(d.settings, { productId, qty, unitPriceExVat: price, date, receivedDate: date, paidDate: date, vatAmount: qty * price * 0.21, vatDeductible: d.settings.vatRegime === 'normal', ...extra });
  d.batches.push(b);
  return b;
}

function sell(d: AppData, lines: Partial<ReturnType<typeof newOrderLine>>[], date = '2026-03-01', extra: Partial<ReturnType<typeof newOrder>> = {}) {
  const o = newOrder({ orderNumber: 'O' + (d.orders.length + 1), date, lines: lines.map((l) => newOrderLine({ feesEstimated: false, ...l })), ...extra });
  d.orders.push(o);
  return o;
}

describe('1. Voorraad aankopen zonder verkopen', () => {
  it('aankoop verhoogt voorraadwaarde, niet de kosten; cash daalt incl. btw; btw is vordering', () => {
    const d = base();
    buy(d, 'vest', 20, 12, '2026-02-01', { transportCost: 20 });
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    expect(p.cogsTotal).toBe(0);
    expect(p.operatingResult).toBe(0);
    close(inv.stock.vest.value, 260); // 240 + 20 transport
    close(inv.stock.vest.avgUnitCost, 13);
    expect(inv.stock.vest.qtyAvailable).toBe(20);
    close(cashAt(cashLedger(d), '2026-12-31'), 1000 - (240 + 20 + 50.4));
    close(p.inputVatPurchases, 50.4);
    close(vatPosition(d, inv, '2026-12-31').due, -50.4); // terug te vorderen
  });
});

describe('2. Eén product verkopen', () => {
  it('omzet excl. btw, btw apart, kostprijs via FIFO, winst correct', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21, commission: 3, logistics: 3 }]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.revenueEx, 25);
    close(p.outputVat, 5.25);
    close(p.cogs, 12);
    close(p.grossProfit, 13);
    close(p.operatingResult, 13 - 6);
    expect(inv.stock.vest.qtyAvailable).toBe(9);
    close(inv.stock.vest.value, 108);
    // nog te ontvangen = 30.25 − (3+3)×1.21
    close(receivables(d).total, 30.25 - 6 * 1.21);
  });
});

describe('3. Meerdere producten in één bestelling', () => {
  it('per product én als totaal correct', () => {
    const d = base();
    buy(d, 'vest', 5, 12);
    buy(d, 'flask', 10, 3.5);
    sell(d, [
      { productId: 'vest', qty: 2, unitPriceInclVat: 30.25, vatRate: 21, commission: 6, logistics: 3 },
      { productId: 'flask', qty: 3, unitPriceInclVat: 12.1, vatRate: 21, commission: 3, logistics: 0 },
    ]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    expect(p.orders).toBe(1);
    close(p.byProduct.vest.revenueEx, 50);
    close(p.byProduct.flask.revenueEx, 30);
    close(p.revenueEx, 80);
    close(p.cogs, 24 + 10.5);
    close(p.byProduct.vest.contribution, 50 - 24 - 9);
    close(p.byProduct.flask.contribution, 30 - 10.5 - 3);
    close(p.contribution, 50 - 24 - 9 + 30 - 10.5 - 3);
  });
});

describe('4. Een product retourneren', () => {
  it('omzet, voorraad, terugbetaling en retourkost correct verwerkt', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    sell(d, [{ productId: 'vest', qty: 2, unitPriceInclVat: 30.25, vatRate: 21, commission: 6, logistics: 6, returnedQty: 1, refundAmount: 30.25, returnCost: 2, restock: true }]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.revenueEx, 25); // 50 − 25 terugbetaald
    close(p.outputVat, 5.25);
    close(p.cogs, 12); // 24 − 12 terug in voorraad
    expect(inv.stock.vest.qtyAvailable).toBe(9);
    close(inv.stock.vest.value, 108);
    close(p.returnCosts, 2);
    close(p.operatingResult, 25 - 12 - 6 - 6 - 2);
  });
  it('niet-verkoopbare retour komt niet terug in voorraad', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21, returnedQty: 1, refundAmount: 30.25, restock: false }]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.revenueEx, 0);
    close(p.cogs, 12);
    expect(inv.stock.vest.qtyAvailable).toBe(9);
  });
});

describe('5. Advertentiecampagne zonder verkopen', () => {
  it('kost wordt verwerkt, waarschuwing + advies pauzeren', () => {
    const d = base();
    const c = newCampaign({ name: 'Test', productId: 'vest', entries: [{ id: 'e1', date: '2026-03-01', spend: 40, impressions: 5000, clicks: 60, orders: 0, revenue: 0 }] });
    d.campaigns.push(c);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.adSpend, 40);
    close(p.operatingResult, -40);
    const m = campaignMetrics(c, d, inv);
    expect(m.warnings.some((w) => w.includes('zonder verkopen'))).toBe(true);
    expect(m.advice).toBe('Campagne pauzeren');
    // advertentieomzet wordt nooit bij totale omzet opgeteld
    expect(p.revenueEx).toBe(0);
  });
});

describe('6. Product met verlies verkopen', () => {
  it('negatief resultaat en negatieve bijdrage', () => {
    const d = base();
    buy(d, 'vest', 5, 12);
    sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 12.1, vatRate: 21, commission: 1.5, logistics: 3 }]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.revenueEx, 10);
    close(p.byProduct.vest.contribution, 10 - 12 - 4.5);
    expect(p.operatingResult).toBeLessThan(0);
  });
});

describe('7. Voorraad opnieuw aankopen (FIFO vs gewogen gemiddelde)', () => {
  it('FIFO gebruikt oudste kostprijs eerst', () => {
    const d = base('normal', 'FIFO');
    buy(d, 'vest', 2, 10, '2026-02-01');
    buy(d, 'vest', 2, 14, '2026-02-15');
    sell(d, [{ productId: 'vest', qty: 3, unitPriceInclVat: 30.25, vatRate: 21 }], '2026-03-01');
    const inv = runInventory(d);
    close(computePnL(d, inv, R).cogs, 10 + 10 + 14);
    close(inv.stock.vest.value, 14);
  });
  it('WAC gebruikt gewogen gemiddelde', () => {
    const d = base('normal', 'WAC');
    buy(d, 'vest', 2, 10, '2026-02-01');
    buy(d, 'vest', 2, 14, '2026-02-15');
    sell(d, [{ productId: 'vest', qty: 3, unitPriceInclVat: 30.25, vatRate: 21 }], '2026-03-01');
    const inv = runInventory(d);
    close(computePnL(d, inv, R).cogs, 36);
    close(inv.stock.vest.value, 12);
  });
});

describe('8. Een bundel verkopen', () => {
  it('voorraad van alle componenten daalt, kostprijs = som componenten', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    buy(d, 'flask', 20, 3.5);
    sell(d, [{ productId: 'pack', qty: 2, unitPriceInclVat: 64.95, vatRate: 21, commission: 13, logistics: 7 }]);
    const inv = runInventory(d);
    expect(inv.stock.vest.qtyAvailable).toBe(8);
    expect(inv.stock.flask.qtyAvailable).toBe(16);
    expect(inv.stock.pack.qtyAvailable).toBe(8); // min(8/1, 16/2)
    const p = computePnL(d, inv, R);
    close(p.cogs, 2 * (12 + 2 * 3.5));
    close(p.byProduct.pack.revenueEx, (2 * 64.95) / 1.21);
  });
  it('bundelretour zet componenten terug', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    buy(d, 'flask', 20, 3.5);
    sell(d, [{ productId: 'pack', qty: 2, unitPriceInclVat: 64.95, vatRate: 21, returnedQty: 1, refundAmount: 64.95, restock: true }]);
    const inv = runInventory(d);
    expect(inv.stock.vest.qtyAvailable).toBe(9);
    expect(inv.stock.flask.qtyAvailable).toBe(18);
    close(computePnL(d, inv, R).cogs, 19);
  });
});

describe('9. Btw op een aankoop: wel of niet aftrekbaar', () => {
  it('aftrekbaar → btw-vordering, kostprijs excl. btw', () => {
    const d = base('normal');
    buy(d, 'vest', 10, 10, '2026-02-01', { vatAmount: 21, vatDeductible: true });
    const inv = runInventory(d);
    close(inv.stock.vest.avgUnitCost, 10);
    close(computePnL(d, inv, R).inputVatPurchases, 21);
  });
  it('niet aftrekbaar → btw zit in de kostprijs van de voorraad', () => {
    const d = base('normal');
    buy(d, 'vest', 10, 10, '2026-02-01', { vatAmount: 21, vatDeductible: false });
    const inv = runInventory(d);
    close(inv.stock.vest.avgUnitCost, 12.1);
    close(computePnL(d, inv, R).inputVatPurchases, 0);
  });
  it('vrijstellingsregeling: geen btw op verkoop, kosten incl. btw', () => {
    const d = base('small_business');
    buy(d, 'vest', 10, 10, '2026-02-01', { vatAmount: 21, vatDeductible: false });
    d.expenses.push(newExpense(d.settings, { date: '2026-02-02', amountExVat: 100, vatRate: 21, vatDeductible: true, category: 'software' }));
    sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21 }]);
    const inv = runInventory(d);
    const p = computePnL(d, inv, R);
    close(p.revenueEx, 30.25);
    close(p.outputVat, 0);
    close(p.generalExpenses, 121); // niet aftrekbaar onder vrijstelling
    close(p.cogs, 12.1);
  });
});

describe('10. Een herinvestering uitvoeren', () => {
  it('herinvestering in voorraad = cashbeweging, geen kost', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    sell(d, [{ productId: 'vest', qty: 5, unitPriceInclVat: 30.25, vatRate: 21, commission: 10, logistics: 10 }], '2026-03-01', { payoutStatus: 'paid', payoutDate: '2026-03-10' });
    const inv1 = runInventory(d);
    const before = computePnL(d, inv1, R).operatingResult;
    const cashBefore = cashAt(cashLedger(d), '2026-12-31');
    const plan = reinvestPlan(d, inv1, '2026-03-20');
    expect(plan.position.cash).toBeCloseTo(cashBefore, 2);
    // voer herinvestering uit: nieuwe batch
    buy(d, 'vest', 10, 12, '2026-03-21');
    const inv2 = runInventory(d);
    const after = computePnL(d, inv2, R).operatingResult;
    close(after, before); // resultaat ongewijzigd
    close(cashAt(cashLedger(d), '2026-12-31'), cashBefore - 120 * 1.21);
    close(inv2.stock.vest.value, inv1.stock.vest.value + 120);
  });
  it('herinvesteerbaar bedrag houdt rekening met reserves', () => {
    const d = base();
    d.settings.minCashReserve = 300;
    const inv = runInventory(d);
    const pos = cashPosition(d, inv, '2026-03-01');
    close(pos.reinvestable, 700);
  });
});

describe('Extra controles', () => {
  it('verkoop zonder voorraad gebruikt geschatte kost en wordt gemarkeerd', () => {
    const d = base();
    sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21 }]);
    const inv = runInventory(d);
    expect(inv.stock.vest.soldWithoutStock).toBe(1);
    close(computePnL(d, inv, R).cogs, 12);
  });
  it('afschrijving beschadigd product = voorraadverlies', () => {
    const d = base();
    buy(d, 'vest', 10, 12);
    d.adjustments.push({ id: 'a', productId: 'vest', date: '2026-02-10', type: 'damaged', qty: 2, location: 'bol', note: '' });
    const inv = runInventory(d);
    close(computePnL(d, inv, R).writeOffs, 24);
    expect(inv.stock.vest.qtyAvailable).toBe(8);
  });
  it('eenheidseconomie: break-even prijs geeft nul bijdrage', () => {
    const d = base();
    const ue = unitEconomics(d.products[0], d, null);
    const ue2 = unitEconomics(d.products[0], d, null, ue.breakEvenPriceIncl);
    close(ue2.contribution, 0);
  });
  it('herbesteladvies waarschuwt bij dreigend tekort', () => {
    const d = base();
    buy(d, 'vest', 3, 12, '2026-01-01');
    for (let i = 0; i < 10; i++) sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21 }], `2026-01-${String(10 + i).padStart(2, '0')}`);
    buy(d, 'vest', 10, 12, '2026-01-05');
    const inv = runInventory(d);
    const r = reorderAdvice(d, inv, '2026-01-20').find((x) => x.product.id === 'vest')!;
    expect(r.perDay).toBeGreaterThan(0);
    expect(['critical', 'soon']).toContain(r.urgency);
    expect(r.recommendedQty).toBeGreaterThan(0);
  });
  it('scenario: +5% prijs verhoogt winst', () => {
    const d = base();
    buy(d, 'vest', 50, 12, '2026-01-01');
    for (let i = 0; i < 10; i++) sell(d, [{ productId: 'vest', qty: 1, unitPriceInclVat: 30.25, vatRate: 21, commission: 3, logistics: 3 }], `2026-02-${String(10 + i).padStart(2, '0')}`);
    const inv = runInventory(d);
    const b = scenarioBaseline(d, inv, '2026-02-28');
    const s0 = runScenario(b, { extraStock: 0, pricePct: 0, adMultiplier: 1, volumePct: 0, returnMultiplier: 1, supplierPct: 0 }, d);
    const s1 = runScenario(b, { extraStock: 0, pricePct: 5, adMultiplier: 1, volumePct: 0, returnMultiplier: 1, supplierPct: 0 }, d);
    expect(s1.profit).toBeGreaterThan(s0.profit);
    const s2 = runScenario(b, { extraStock: 500, pricePct: 0, adMultiplier: 1, volumePct: 0, returnMultiplier: 1, supplierPct: 0 }, d);
    close(s2.profit, s0.profit); // extra voorraad is geen kost
    close(s2.stockValue, s0.stockValue + 500);
  });
  it('terugkerende kosten worden zonder duplicaten aangemaakt', () => {
    const d = base();
    d.recurring.push({ id: 'r1', name: 'Boekhouder', amountExVat: 50, vatRate: 21, vatDeductible: true, category: 'accountant', supplier: '', frequency: 'monthly', startDate: '2026-01-15', endDate: null, autoPaid: true, active: true });
    const due = dueRecurring(d, '2026-04-20');
    expect(due.map((x) => x.date)).toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15']);
  });
});
