import type { AppData, Campaign, DateRange } from '../lib/types';
import { daysBetween, inRange, safeDiv, sum, todayISO } from '../lib/util';
import { lineCalc } from './core';
import type { InventoryResult } from './inventory';
import { unitEconomics } from './products';

export type AdAdvice = 'Budget verhogen' | 'Budget verlagen' | 'Campagne pauzeren' | 'Zoekwoorden en biedingen controleren' | 'Productpagina verbeteren' | 'Verder testen';

export interface CampaignMetrics {
  campaign: Campaign;
  spend: number;
  impressions: number;
  clicks: number;
  orders: number;
  revenue: number;
  cpc: number;
  ctr: number;
  conversion: number;
  roas: number;
  acos: number;
  tacos: number | null; // advertentiekost product / totale productomzet incl. btw
  breakEvenAcos: number | null;
  breakEvenRoas: number | null;
  budgetUsedPct: number | null;
  avgDailySpend: number;
  warnings: string[];
  advice: AdAdvice;
  reason: string;
}

/** Drempels die het advies sturen — bewust transparant gehouden. */
export const AD_RULES = {
  minClicksForVerdict: 30,
  lowCtrPct: 0.25,
  minImpressionsForCtr: 1000,
  lowConversionPct: 3,
  scaleUpAcosFactor: 0.7,
};

export function campaignMetrics(c: Campaign, data: AppData, inv: InventoryResult | null, range?: DateRange): CampaignMetrics {
  const s = data.settings;
  const entries = range ? c.entries.filter((e) => inRange(e.date, range)) : c.entries;
  const spend = sum(entries.map((e) => e.spend));
  const impressions = sum(entries.map((e) => e.impressions));
  const clicks = sum(entries.map((e) => e.clicks));
  const orders = sum(entries.map((e) => e.orders));
  const revenue = sum(entries.map((e) => e.revenue));
  const cpc = safeDiv(spend, clicks);
  const ctr = safeDiv(clicks, impressions) * 100;
  const conversion = safeDiv(orders, clicks) * 100;
  const roas = safeDiv(revenue, spend);
  const acos = safeDiv(spend, revenue) * 100;

  const p = c.productId ? data.products.find((x) => x.id === c.productId) : undefined;
  const ue = p ? unitEconomics(p, data, inv) : null;
  const breakEvenAcos = ue ? ue.breakEvenAcos : null;
  const breakEvenRoas = breakEvenAcos && breakEvenAcos > 0 ? 100 / breakEvenAcos : null;

  // TACoS: advertentiekost van dit product / totale productomzet incl. btw (zelfde basis als ACoS)
  let tacos: number | null = null;
  if (p) {
    const from = range?.from && range.from > '2001-01-01' ? range.from : c.startDate;
    const to = range?.to ?? todayISO();
    const totalRev = sum(
      data.orders.filter((o) => o.date >= from && o.date <= to).flatMap((o) => o.lines.filter((l) => l.productId === p.id).map((l) => lineCalc(l, s).netIncl - l.refundAmount)),
    );
    tacos = totalRev > 0 ? (spend / totalRev) * 100 : null;
  }

  const days = Math.max(1, new Set(entries.map((e) => e.date)).size > 1 ? daysBetween(entries.reduce((m, e) => (e.date < m ? e.date : m), entries[0]?.date ?? c.startDate), entries.reduce((m, e) => (e.date > m ? e.date : m), entries[0]?.date ?? c.startDate)) + 1 : 1);
  const avgDailySpend = entries.length ? spend / days : 0;
  const budgetUsedPct = c.totalBudget > 0 ? (spend / c.totalBudget) * 100 : null;

  const warnings: string[] = [];
  if (spend > 0 && orders === 0) warnings.push('Advertenties kosten geld zonder verkopen op te leveren.');
  if (breakEvenAcos !== null && revenue > 0 && acos > breakEvenAcos) warnings.push(`ACoS (${acos.toFixed(1)}%) ligt hoger dan de beschikbare productmarge (${breakEvenAcos.toFixed(1)}%).`);
  if (breakEvenRoas !== null && spend > 0 && roas < breakEvenRoas) warnings.push(`ROAS (${roas.toFixed(2)}) is onvoldoende om winstgevend te zijn (minimum ${breakEvenRoas.toFixed(2)}).`);
  if (c.totalBudget > 0 && spend > c.totalBudget) warnings.push('De campagne overschrijdt haar totale budget.');
  if (c.dailyBudget > 0 && avgDailySpend > c.dailyBudget * 1.05) warnings.push('Gemiddelde dagelijkse uitgave ligt boven het dagbudget.');

  let advice: AdAdvice = 'Verder testen';
  let reason = `Nog onvoldoende data (minder dan ${AD_RULES.minClicksForVerdict} klikken).`;
  if (clicks >= AD_RULES.minClicksForVerdict) {
    if (orders === 0) {
      advice = 'Campagne pauzeren';
      reason = `${clicks} klikken zonder bestelling.`;
    } else if (breakEvenAcos !== null && acos > breakEvenAcos) {
      advice = 'Budget verlagen';
      reason = `ACoS ${acos.toFixed(1)}% > break-even ACoS ${breakEvenAcos.toFixed(1)}%: elke advertentieverkoop kost marge.`;
    } else if (conversion < AD_RULES.lowConversionPct) {
      advice = 'Productpagina verbeteren';
      reason = `Conversie ${conversion.toFixed(1)}% ligt onder ${AD_RULES.lowConversionPct}%: bezoekers klikken maar kopen weinig.`;
    } else if (breakEvenAcos !== null && acos < breakEvenAcos * AD_RULES.scaleUpAcosFactor) {
      advice = 'Budget verhogen';
      reason = `ACoS ${acos.toFixed(1)}% ligt ruim onder break-even (${breakEvenAcos.toFixed(1)}%).`;
    } else {
      advice = 'Verder testen';
      reason = 'Campagne is ongeveer kostendekkend; test biedingen en zoekwoorden verder.';
    }
  } else if (impressions >= AD_RULES.minImpressionsForCtr && ctr < AD_RULES.lowCtrPct) {
    advice = 'Zoekwoorden en biedingen controleren';
    reason = `CTR ${ctr.toFixed(2)}% is laag bij ${impressions} impressies.`;
  }
  if (breakEvenAcos === null && clicks >= AD_RULES.minClicksForVerdict && orders > 0) {
    reason += ' (koppel een product aan de campagne voor een marge-oordeel)';
  }
  return { campaign: c, spend, impressions, clicks, orders, revenue, cpc, ctr, conversion, roas, acos, tacos, breakEvenAcos, breakEvenRoas, budgetUsedPct, avgDailySpend, warnings, advice, reason };
}

/** Totale TACoS in een periode: totale advertentiekost / totale omzet incl. btw. Advertentieomzet wordt NIET bij de totale omzet opgeteld. */
export function totalAdStats(data: AppData, range: DateRange) {
  const s = data.settings;
  const spend = sum(data.campaigns.flatMap((c) => c.entries.filter((e) => inRange(e.date, range)).map((e) => e.spend)));
  const adRevenue = sum(data.campaigns.flatMap((c) => c.entries.filter((e) => inRange(e.date, range)).map((e) => e.revenue)));
  const totalRevenue = sum(data.orders.filter((o) => inRange(o.date, range)).flatMap((o) => o.lines.map((l) => lineCalc(l, s).netIncl - l.refundAmount)));
  return {
    spend,
    adRevenue,
    totalRevenue,
    organicRevenue: Math.max(0, totalRevenue - adRevenue),
    roas: safeDiv(adRevenue, spend),
    acos: safeDiv(spend, adRevenue) * 100,
    tacos: safeDiv(spend, totalRevenue) * 100,
  };
}
