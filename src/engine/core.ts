import type { AppData, Batch, OrderLine, Product, Settings } from '../lib/types';

/** Btw-registratie bepaalt of btw op verkopen wordt aangerekend en of btw op aankopen aftrekbaar is. */
export function vatOn(s: Settings): boolean {
  // Bij een nog niet bevestigd regime rekenen we voorlopig met normale btw-plicht.
  // De UI toont dan een duidelijke waarschuwing tot de gebruiker bevestigt.
  return s.vatRegime === 'normal' || s.vatRegime === null;
}

export function productMap(data: AppData): Map<string, Product> {
  return new Map(data.products.map((p) => [p.id, p]));
}

/** Geschatte aankoopkost per eenheid volgens de productfiche (geen werkelijke batchkost). */
export function estimatedUnitCost(p: Product, products: Map<string, Product>, s: Settings, depth = 0): number {
  if (p.isBundle) {
    if (depth > 3) return 0;
    let c = 0;
    for (const comp of p.components) {
      const cp = products.get(comp.productId);
      if (cp) c += comp.qty * estimatedUnitCost(cp, products, s, depth + 1);
    }
    return c + p.packagingCost + p.otherPurchaseCost;
  }
  const goods = p.purchasePriceExVat * (p.fxRate || 1);
  const nonDeductibleVat = vatOn(s) ? 0 : goods * (p.purchaseVatRate / 100);
  return goods + nonDeductibleVat + p.transportCost + p.customsCost + p.packagingCost + p.otherPurchaseCost;
}

/** Bundel-eigen extra kosten per verkochte bundel (bv. bundeldoos), bovenop de componenten. */
export function bundleExtraCost(p: Product): number {
  return p.isBundle ? p.packagingCost + p.otherPurchaseCost : 0;
}

export interface BatchCalc {
  goods: number;
  capitalizedVat: number;
  deductibleVat: number;
  totalCost: number; // gekapitaliseerd in voorraad
  unitCost: number;
  cashOut: number; // werkelijke betaling
}

export function batchCalc(b: Batch): BatchCalc {
  const goods = b.qty * b.unitPriceExVat * (b.fxRate || 1);
  const vat = b.vatAmount + b.importVat;
  const capitalizedVat = b.vatDeductible ? 0 : vat;
  const deductibleVat = b.vatDeductible ? vat : 0;
  const totalCost = goods + b.transportCost + b.customsDuties + b.otherCosts + capitalizedVat;
  return {
    goods,
    capitalizedVat,
    deductibleVat,
    totalCost,
    unitCost: b.qty > 0 ? totalCost / b.qty : 0,
    cashOut: b.isOpening ? 0 : goods + b.transportCost + b.customsDuties + b.otherCosts + vat,
  };
}

export interface LineCalc {
  grossIncl: number;
  discount: number;
  netIncl: number;
  refundIncl: number;
  revenueEx: number; // na korting, vóór terugbetaling
  refundEx: number;
  netRevenueEx: number; // na korting én terugbetaling
  outputVat: number;
  commissionCost: number; // kost in resultaat (incl. niet-aftrekbare btw)
  logisticsCost: number;
  returnCost: number;
  otherCosts: number;
  feeInputVat: number; // aftrekbare btw op bol-kosten
  expectedPayout: number;
  netUnits: number;
}

export function lineCalc(l: OrderLine, s: Settings): LineCalc {
  const on = vatOn(s);
  const v = on ? l.vatRate / 100 : 0;
  const fv = s.feeVatRate / 100;
  const feeFactor = on ? 1 : 1 + fv;
  const grossIncl = l.qty * l.unitPriceInclVat;
  const netIncl = grossIncl - l.discountInclVat;
  const revenueEx = netIncl / (1 + v);
  const refundEx = l.refundAmount / (1 + v);
  const netRevenueEx = revenueEx - refundEx;
  const outputVat = netIncl - l.refundAmount - netRevenueEx;
  const fees = l.commission + l.logistics + l.returnCost;
  return {
    grossIncl,
    discount: l.discountInclVat,
    netIncl,
    refundIncl: l.refundAmount,
    revenueEx,
    refundEx,
    netRevenueEx,
    outputVat,
    commissionCost: l.commission * feeFactor,
    logisticsCost: l.logistics * feeFactor,
    returnCost: l.returnCost * feeFactor,
    otherCosts: l.otherCosts,
    feeInputVat: on ? fees * fv : 0,
    expectedPayout: netIncl - l.refundAmount - fees * (1 + fv) - l.otherCosts,
    netUnits: l.qty - l.returnedQty,
  };
}

/** Standaard bol-kosten voor een orderlijn op basis van de productfiche (= schatting). */
export function defaultLineFees(p: Product, qty: number, unitPriceIncl: number, s: Settings) {
  const vat = vatOn(s) ? p.vatRate : 0;
  const base = s.commissionBase === 'incl' ? unitPriceIncl : unitPriceIncl / (1 + vat / 100);
  return {
    commission: qty * (base * (p.commissionPct / 100) + p.commissionFixed),
    logistics: qty * p.logisticsCost,
  };
}

export function expenseCalc(e: { amountExVat: number; vatRate: number; vatDeductible: boolean }, s: Settings) {
  const vat = e.amountExVat * (e.vatRate / 100);
  const deductible = vatOn(s) && e.vatDeductible;
  return {
    ex: e.amountExVat,
    vat,
    incl: e.amountExVat + vat,
    cost: deductible ? e.amountExVat : e.amountExVat + vat,
    deductibleVat: deductible ? vat : 0,
  };
}

/** Advertentiekost (resultaat) en cash-uitgave voor een uitgavebedrag excl. btw. */
export function adCalc(spendEx: number, s: Settings) {
  const fv = s.feeVatRate / 100;
  const on = vatOn(s);
  return { cost: on ? spendEx : spendEx * (1 + fv), cash: spendEx * (1 + fv), deductibleVat: on ? spendEx * fv : 0 };
}
