import type { AppData, Product, Settings } from '../lib/types';
import { estimatedUnitCost, productMap, vatOn, adCalc } from './core';
import type { InventoryResult } from './inventory';
import { safeDiv, sum } from '../lib/util';

export interface UnitEconomics {
  landedCost: number; // kostprijs per eenheid
  landedCostSource: 'voorraad' | 'productfiche';
  salePriceEx: number;
  saleVat: number;
  commission: number;
  logistics: number;
  expectedReturnCost: number;
  adPerUnit: number;
  grossMargin: number;
  grossMarginPct: number;
  contributionBeforeAds: number;
  contribution: number;
  contributionPct: number;
  breakEvenPriceIncl: number; // incl. geplande advertentiekost
  breakEvenPriceInclNoAds: number;
  maxAdCostPerSale: number;
  breakEvenAcos: number; // % van verkoopprijs incl. btw
  conversionRate: number | null;
  maxCpc: number | null;
  roiPct: number; // bijdrage per eenheid / kostprijs
}

/** Eenheidseconomie op basis van productfiche + (indien beschikbaar) werkelijke voorraadkost. */
export function unitEconomics(p: Product, data: AppData, inv: InventoryResult | null, priceOverride?: number): UnitEconomics {
  const s = data.settings;
  const products = productMap(data);
  const stock = inv?.stock[p.id];
  const useStock = !!stock && (stock.qtyAvailable > 0 || stock.lastUnitCost !== null) && !p.isBundle
    ? true
    : p.isBundle && !!stock && p.components.every((c) => (inv?.stock[c.productId]?.lastUnitCost ?? null) !== null);
  const landed = useStock && stock ? stock.avgUnitCost : estimatedUnitCost(p, products, s);
  const priceIncl = priceOverride ?? p.salePriceInclVat;
  const on = vatOn(s);
  const v = on ? p.vatRate / 100 : 0;
  const fv = s.feeVatRate / 100;
  const feeFactor = on ? 1 : 1 + fv;
  const salePriceEx = priceIncl / (1 + v);
  const commBase = s.commissionBase === 'incl' ? priceIncl : salePriceEx;
  const commission = (commBase * (p.commissionPct / 100) + p.commissionFixed) * feeFactor;
  const logistics = p.logisticsCost * feeFactor;
  const expectedReturnCost = (p.expectedReturnPct / 100) * p.returnCostPerUnit * feeFactor;
  const adPerUnit = adCalc(p.adBudgetPerUnit, s).cost;
  const grossMargin = salePriceEx - landed;
  const contributionBeforeAds = grossMargin - commission - logistics - expectedReturnCost;
  const contribution = contributionBeforeAds - adPerUnit;

  // Break-even prijs P (incl.): P/(1+v) − c%·base(P) − vast = 0
  const pctFactor = (1 / (1 + v)) - (p.commissionPct / 100) * feeFactor * (s.commissionBase === 'incl' ? 1 : 1 / (1 + v));
  const fixed = landed + p.commissionFixed * feeFactor + logistics + expectedReturnCost;
  const breakEvenPriceInclNoAds = pctFactor > 0 ? fixed / pctFactor : Infinity;
  const breakEvenPriceIncl = pctFactor > 0 ? (fixed + adPerUnit) / pctFactor : Infinity;

  // conversie uit advertentiedata (min. 50 klikken)
  const camps = data.campaigns.filter((c) => c.productId === p.id);
  const clicks = sum(camps.flatMap((c) => c.entries.map((e) => e.clicks)));
  const orders = sum(camps.flatMap((c) => c.entries.map((e) => e.orders)));
  const conversionRate = clicks >= 50 ? orders / clicks : null;
  const maxAdCostPerSale = Math.max(0, contributionBeforeAds);
  const maxAdSpendEx = on ? maxAdCostPerSale : maxAdCostPerSale / (1 + fv);
  const maxCpc = conversionRate !== null ? maxAdSpendEx * conversionRate : null;

  return {
    landedCost: landed,
    landedCostSource: useStock ? 'voorraad' : 'productfiche',
    salePriceEx,
    saleVat: priceIncl - salePriceEx,
    commission,
    logistics,
    expectedReturnCost,
    adPerUnit,
    grossMargin,
    grossMarginPct: safeDiv(grossMargin, salePriceEx) * 100,
    contributionBeforeAds,
    contribution,
    contributionPct: safeDiv(contribution, salePriceEx) * 100,
    breakEvenPriceIncl,
    breakEvenPriceInclNoAds,
    maxAdCostPerSale,
    breakEvenAcos: safeDiv(on ? maxAdCostPerSale : maxAdSpendEx, priceIncl) * 100,
    conversionRate,
    maxCpc,
    roiPct: safeDiv(contribution, landed) * 100,
  };
}

export function productLabel(p: Product | undefined) {
  if (!p) return 'Onbekend product';
  return p.name || p.sku || p.ean || 'Naamloos product';
}

export function settingsVatNote(s: Settings) {
  return vatOn(s) ? 'Btw-plichtig: btw op verkopen apart, btw op aankopen aftrekbaar.' : 'Niet btw-plichtig / vrijstelling: geen btw op verkopen, btw op aankopen is kost.';
}
