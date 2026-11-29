import { useMemo, useState } from 'react';
import { Printer, Download, FileText, CheckCircle2, XCircle } from 'lucide-react';
import { useStore } from '../lib/store';
import { Button, Card, Input, PageHeader, SectionTitle, Select, Row, cx, Badge, Callout } from '../components/ui';
import { computePnL, cashLedger, cashAt, receivables, payables, vatPosition } from '../engine/finance';
import { campaignMetrics, totalAdStats } from '../engine/ads';
import { reorderAdvice, reinvestPlan, cashForecast } from '../engine/advisor';
import { previousRange } from '../engine/insights';
import { expenseCalc, batchCalc } from '../engine/core';
import { categoryLabel } from '../lib/defaults';
import { PnLStatement } from './Finance';
import { addDays, addMonths, fmtDate, fmtEur, fmtNum, fmtPct, fromISO, monthEnd, monthStart, todayISO, toISO, sum, safeDiv, inRange } from '../lib/util';
import { downloadCsv } from '../lib/csv';
import type { DateRange } from '../lib/types';

type RType = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'summary' | 'products' | 'ads' | 'inventory' | 'costs' | 'cash' | 'pnl';
const TYPES: { v: RType; l: string; group: string }[] = [
  { v: 'summary', l: 'Maandelijkse managementsamenvatting', group: 'Samenvatting' },
  { v: 'day', l: 'Dagrapport', group: 'Periode' },
  { v: 'week', l: 'Weekrapport', group: 'Periode' },
  { v: 'month', l: 'Maandrapport', group: 'Periode' },
  { v: 'quarter', l: 'Kwartaalrapport', group: 'Periode' },
  { v: 'year', l: 'Jaaroverzicht', group: 'Periode' },
  { v: 'pnl', l: 'Winst- en verliesrapport', group: 'Thema' },
  { v: 'products', l: 'Productprestaties', group: 'Thema' },
  { v: 'ads', l: 'Advertentieprestaties', group: 'Thema' },
  { v: 'inventory', l: 'Voorraadrapport', group: 'Thema' },
  { v: 'costs', l: 'Kostenrapport', group: 'Thema' },
  { v: 'cash', l: 'Cashflowrapport', group: 'Thema' },
];

function rangeFor(t: RType, anchor: string): DateRange {
  const d = fromISO(anchor);
  switch (t) {
    case 'day': return { from: anchor, to: anchor };
    case 'week': { const dow = (d.getDay() + 6) % 7; const f = addDays(anchor, -dow); return { from: f, to: addDays(f, 6) }; }
    case 'quarter': { const q = Math.floor(d.getMonth() / 3) * 3; const f = toISO(new Date(d.getFullYear(), q, 1)); return { from: f, to: monthEnd(addMonths(f, 2)) }; }
    case 'year': return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
    default: return { from: monthStart(anchor), to: monthEnd(anchor) };
  }
}

export default function Reports() {
  const { data, inv } = useStore();
  const [t, setT] = useState<RType>('summary');
  const [anchor, setAnchor] = useState(todayISO());
  const [custom, setCustom] = useState(false);
  const [cr, setCr] = useState<DateRange>({ from: monthStart(todayISO()), to: todayISO() });
  const range = custom && !['day', 'week', 'month', 'quarter', 'year', 'summary'].includes(t) ? cr : rangeFor(t, anchor);
  const title = TYPES.find((x) => x.v === t)!.l;

  return (
    <div>
      <PageHeader title="Rapporten" subtitle="Automatische rapporten. Exporteer naar CSV of druk af / bewaar als PDF via het afdrukvenster van je browser." actions={<Button variant="primary" onClick={() => window.print()}><Printer size={15} />PDF / afdrukken</Button>} />
      <Card className="mb-4 no-print">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="block"><span className="block text-xs text-ink-500 mb-1">Rapport</span>
            <Select value={t} onChange={(e) => setT(e.target.value as RType)} className="!w-auto">
              {['Samenvatting', 'Periode', 'Thema'].map((g) => <optgroup key={g} label={g}>{TYPES.filter((x) => x.group === g).map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</optgroup>)}
            </Select>
          </label>
          {(['day', 'week', 'month', 'quarter', 'year', 'summary'].includes(t) || !custom) && (
            <label className="block"><span className="block text-xs text-ink-500 mb-1">{t === 'day' ? 'Dag' : 'Datum binnen periode'}</span><Input type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} className="!w-auto" /></label>
          )}
          {!['day', 'week', 'month', 'quarter', 'year', 'summary'].includes(t) && (
            <>
              <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="accent-accent" />Zelfgekozen periode</label>
              {custom && <><Input type="date" value={cr.from} onChange={(e) => setCr({ ...cr, from: e.target.value })} className="!w-auto" /><Input type="date" value={cr.to} onChange={(e) => setCr({ ...cr, to: e.target.value })} className="!w-auto" /></>}
            </>
          )}
          <div className="text-xs text-ink-500 pb-2">Periode: {fmtDate(range.from)} – {fmtDate(range.to)}</div>
        </div>
      </Card>

      <div className="space-y-4" id="report">
        <div className="hidden print:block mb-4">
          <div className="text-xl font-semibold">{data.settings.appName} — {title}</div>
          <div className="text-sm">{data.settings.businessName} · {fmtDate(range.from)} – {fmtDate(range.to)} · gegenereerd {fmtDate(todayISO())}</div>
        </div>
        {t === 'summary' && <Summary range={range} />}
        {['day', 'week', 'month', 'quarter', 'year', 'pnl'].includes(t) && <PeriodReport range={range} />}
        {t === 'products' && <ProductReport range={range} />}
        {t === 'ads' && <AdReport range={range} />}
        {t === 'inventory' && <InventoryReport />}
        {t === 'costs' && <CostReport range={range} />}
        {t === 'cash' && <CashReport range={range} />}
      </div>
      
    </div>
  );
}

function PeriodReport({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const p = computePnL(data, inv, range);
  const prev = computePnL(data, inv, previousRange(range));
  const delta = (a: number, b: number) => (b ? `${a >= b ? '+' : ''}${fmtPct(((a - b) / Math.abs(b)) * 100, 0)}` : '—');
  return (
    <>
      <Card>
        <SectionTitle title="Kerncijfers" subtitle="t.o.v. de vorige, even lange periode" right={<Button size="sm" className="no-print" onClick={() => downloadCsv(`resultaat_${range.from}_${range.to}.csv`, [
          ['Omzet incl btw', p.grossSalesIncl], ['Kortingen', p.discounts], ['Terugbetalingen', p.refundsIncl], ['Omzet excl btw', p.revenueEx], ['Btw verkopen', p.outputVat], ['Kostprijs verkochte producten', p.cogs], ['Voorraadverliezen', p.writeOffs],
          ['Rechtstreekse productkosten', p.directProductCosts], ['Brutomarge', p.grossProfit], ['Commissies', p.commissions], ['Logistiek', p.logistics], ['Retourkosten', p.returnCosts], ['Advertenties', p.adSpend],
          ['Andere verkoopkosten', p.otherOrderCosts + p.bolExpenses + p.marketingExpenses], ['Bijdrage', p.contribution], ['Algemene kosten', p.generalExpenses], ['Bedrijfsresultaat', p.operatingResult],
        ] as [string, number][], [{ header: 'Post', value: (r) => r[0] }, { header: 'Bedrag', value: (r) => r[1] }], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>} />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            ['Omzet excl. btw', p.revenueEx, prev.revenueEx],
            ['Brutomarge', p.grossProfit, prev.grossProfit],
            ['Advertenties', p.adSpend, prev.adSpend],
            ['Resultaat', p.operatingResult, prev.operatingResult],
            ['Orders', p.orders, prev.orders],
          ].map(([l, a, b]) => (
            <div key={l as string}><div className="text-[11px] text-ink-500">{l}</div><div className="text-lg font-semibold tabular-nums">{l === 'Orders' ? a : fmtEur(a as number)}</div><div className="text-[11px] text-ink-500">{delta(a as number, b as number)}</div></div>
          ))}
        </div>
      </Card>
      <Card><SectionTitle title="Winst- en verliesrekening" /><PnLStatement p={p} /></Card>
    </>
  );
}

function ProductReport({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const p = computePnL(data, inv, range);
  const rows = Object.values(p.byProduct).map((r) => ({ ...r, name: data.products.find((x) => x.id === r.productId)?.name ?? '?' })).sort((a, b) => b.contribution - a.contribution);
  return (
    <Card>
      <SectionTitle title="Productprestaties" right={<Button size="sm" className="no-print" onClick={() => downloadCsv('productprestaties.csv', rows, [
        { header: 'Product', value: (r) => r.name }, { header: 'Verkocht', value: (r) => r.units }, { header: 'Retour', value: (r) => r.unitsReturned }, { header: 'Omzet excl', value: (r) => r.revenueEx }, { header: 'Kostprijs', value: (r) => r.cogs },
        { header: 'Bol+order', value: (r) => r.fees }, { header: 'Advertenties', value: (r) => r.ads }, { header: 'Bijdrage', value: (r) => r.contribution }, { header: 'Marge %', value: (r) => safeDiv(r.contribution, r.revenueEx) * 100 },
      ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>} />
      <ReportTable head={['Product', 'Verkocht', 'Retour', 'Omzet excl.', 'Kostprijs', 'Bol + order', 'Adv.', 'Bijdrage', 'Marge']} rows={rows.map((r) => [r.name, r.units, r.unitsReturned, fmtEur(r.revenueEx), fmtEur(r.cogs), fmtEur(r.fees), fmtEur(r.ads), <b className={r.contribution >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(r.contribution)}</b>, fmtPct(safeDiv(r.contribution, r.revenueEx) * 100)])} />
    </Card>
  );
}

function AdReport({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const tot = totalAdStats(data, range);
  const rows = data.campaigns.map((c) => campaignMetrics(c, data, inv, range));
  return (
    <Card>
      <SectionTitle title="Advertentieprestaties" right={<Button size="sm" className="no-print" onClick={() => downloadCsv('advertentieprestaties.csv', rows, [
        { header: 'Campagne', value: (r) => r.campaign.name }, { header: 'Kosten', value: (r) => r.spend }, { header: 'Klikken', value: (r) => r.clicks }, { header: 'Bestellingen', value: (r) => r.orders }, { header: 'Omzet', value: (r) => r.revenue },
        { header: 'ROAS', value: (r) => r.roas }, { header: 'ACoS', value: (r) => r.acos }, { header: 'Advies', value: (r) => r.advice },
      ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>} />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
        <div><div className="text-[11px] text-ink-500">Kosten</div><div className="font-semibold">{fmtEur(tot.spend)}</div></div>
        <div><div className="text-[11px] text-ink-500">Advertentieomzet</div><div className="font-semibold">{fmtEur(tot.adRevenue)}</div></div>
        <div><div className="text-[11px] text-ink-500">ROAS</div><div className="font-semibold">{fmtNum(tot.roas, 2)}</div></div>
        <div><div className="text-[11px] text-ink-500">ACoS</div><div className="font-semibold">{fmtPct(tot.acos)}</div></div>
        <div><div className="text-[11px] text-ink-500">TACoS</div><div className="font-semibold">{fmtPct(tot.tacos)}</div></div>
      </div>
      <ReportTable head={['Campagne', 'Kosten', 'Klikken', 'CPC', 'Best.', 'Omzet', 'ROAS', 'ACoS', 'Advies']} rows={rows.map((r) => [r.campaign.name, fmtEur(r.spend), r.clicks, fmtEur(r.cpc), r.orders, fmtEur(r.revenue), fmtNum(r.roas, 2), r.revenue ? fmtPct(r.acos) : '—', r.advice])} />
    </Card>
  );
}

function InventoryReport() {
  const { data, inv } = useStore();
  const rows = data.products.filter((p) => !p.isBundle).map((p) => ({ p, s: inv.stock[p.id] }));
  const reorder = reorderAdvice(data, inv);
  return (
    <>
      <Card>
        <SectionTitle title={`Voorraadrapport per ${fmtDate(todayISO())}`} subtitle={`Waardering ${inv.method === 'FIFO' ? 'FIFO' : 'gewogen gemiddelde'}`} right={<Button size="sm" className="no-print" onClick={() => downloadCsv('voorraadrapport.csv', rows, [
          { header: 'Product', value: (r) => r.p.name }, { header: 'SKU', value: (r) => r.p.sku }, { header: 'Beschikbaar', value: (r) => r.s.qtyAvailable }, { header: 'Bij bol', value: (r) => r.s.qtyBol }, { header: 'Eigen', value: (r) => r.s.qtyOwn },
          { header: 'Onderweg', value: (r) => r.s.qtyInTransit }, { header: 'Besteld', value: (r) => r.s.qtyOrdered }, { header: 'Gem kostprijs', value: (r) => r.s.avgUnitCost }, { header: 'Waarde', value: (r) => r.s.value },
        ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>} />
        <ReportTable head={['Product', 'Beschikbaar', 'Bij bol', 'Eigen', 'Onderweg', 'Besteld', 'Gem. kostprijs', 'Waarde']} rows={rows.map((r) => [r.p.name, r.s.qtyAvailable, r.s.qtyBol, r.s.qtyOwn, r.s.qtyInTransit, r.s.qtyOrdered, fmtEur(r.s.avgUnitCost), fmtEur(r.s.value)])} foot={['Totaal', '', '', '', '', '', '', fmtEur(sum(rows.map((r) => r.s.value)))]} />
      </Card>
      <Card>
        <SectionTitle title="Aan te vullen" />
        <ReportTable head={['Product', 'Status', 'Dekking', 'Advies', 'Investering']} rows={reorder.filter((r) => r.recommendedQty > 0).map((r) => [r.product.name, r.urgency === 'critical' ? 'Dringend' : 'Binnenkort', r.daysOfCover === null ? '—' : `${Math.floor(r.daysOfCover)} d`, `${r.recommendedQty} st.`, fmtEur(r.investment)])} />
      </Card>
    </>
  );
}

function CostReport({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const p = computePnL(data, inv, range);
  const exps = data.expenses.filter((e) => inRange(e.date, range)).sort((a, b) => a.date.localeCompare(b.date));
  const s = data.settings;
  return (
    <>
      <Card>
        <SectionTitle title="Kosten per categorie" />
        {Object.entries(p.byCategory).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]).map(([k, v]) => <Row key={k} label={categoryLabel(k)} value={v} />)}
        <Row label="Kostprijs verkochte goederen" value={p.cogs} />
        <Row label="Totaal" value={sum(Object.values(p.byCategory)) + p.cogs} strong />
      </Card>
      <Card>
        <SectionTitle title="Detail kosten" right={<Button size="sm" className="no-print" onClick={() => downloadCsv('kostenrapport.csv', exps, [
          { header: 'Datum', value: (e) => e.date }, { header: 'Categorie', value: (e) => categoryLabel(e.category) }, { header: 'Leverancier', value: (e) => e.supplier }, { header: 'Factuur', value: (e) => e.invoiceNo },
          { header: 'Excl', value: (e) => e.amountExVat }, { header: 'Btw', value: (e) => expenseCalc(e, s).vat }, { header: 'Incl', value: (e) => expenseCalc(e, s).incl }, { header: 'Betaald', value: (e) => e.paid },
        ], s.csvDelimiter)}><Download size={13} />CSV</Button>} />
        <ReportTable head={['Datum', 'Categorie', 'Leverancier', 'Excl. btw', 'Btw', 'Incl. btw', 'Betaald']} rows={exps.map((e) => [fmtDate(e.date), categoryLabel(e.category), e.supplier, fmtEur(e.amountExVat), fmtEur(expenseCalc(e, s).vat), fmtEur(expenseCalc(e, s).incl), e.paid ? 'ja' : 'nee'])} />
      </Card>
    </>
  );
}

function CashReport({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const ledger = cashLedger(data);
  const start = cashAt(ledger, addDays(range.from, -1));
  const end = cashAt(ledger, range.to);
  const items = ledger.filter((e) => inRange(e.date, range));
  const byKind: Record<string, number> = {};
  for (const e of items) byKind[e.kind] = (byKind[e.kind] || 0) + e.amount;
  const labels: Record<string, string> = { capital: 'Startkapitaal', owner: 'Stortingen/opnames eigenaar', supplier: 'Betalingen leveranciers', payout: 'Bol-uitbetalingen', expense: 'Kosten', ads: 'Advertenties', vat: 'Btw', tax: 'Belastingen/sociale bijdragen', other: 'Overige' };
  const fc = cashForecast(data, inv, 90);
  return (
    <>
      <Card>
        <SectionTitle title="Cashflow in periode" right={<Button size="sm" className="no-print" onClick={() => downloadCsv('cashflowrapport.csv', items, [{ header: 'Datum', value: (e) => e.date }, { header: 'Omschrijving', value: (e) => e.label }, { header: 'Soort', value: (e) => labels[e.kind] }, { header: 'Bedrag', value: (e) => e.amount }], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>} />
        <div className="max-w-xl">
          <Row label="Beginsaldo" value={start} />
          {Object.entries(byKind).map(([k, v]) => <Row key={k} label={labels[k]} value={v} indent />)}
          <Row label="Eindsaldo" value={end} strong />
        </div>
      </Card>
      <Card>
        <SectionTitle title="Prognose" subtitle="Geprojecteerd" />
        <div className="grid grid-cols-3 gap-4 max-w-xl">
          <div><div className="text-[11px] text-ink-500">30 dagen</div><div className="font-semibold">{fmtEur(fc.d30)}</div></div>
          <div><div className="text-[11px] text-ink-500">60 dagen</div><div className="font-semibold">{fmtEur(fc.d60)}</div></div>
          <div><div className="text-[11px] text-ink-500">90 dagen</div><div className="font-semibold">{fmtEur(fc.d90)}</div></div>
        </div>
        <p className="text-[11px] text-ink-500 mt-2">{fc.assumptions.join(' · ')}</p>
      </Card>
      <Card>
        <SectionTitle title="Bewegingen" />
        <ReportTable head={['Datum', 'Omschrijving', 'Bedrag']} rows={items.map((e) => [fmtDate(e.date), e.label, fmtEur(e.amount)])} />
      </Card>
    </>
  );
}

function Summary({ range }: { range: DateRange }) {
  const { data, inv } = useStore();
  const p = computePnL(data, inv, range);
  const prevR = { from: monthStart(addMonths(range.from, -1)), to: monthEnd(addMonths(range.from, -1)) };
  const q = computePnL(data, inv, prevR);
  const camps = data.campaigns.map((c) => campaignMetrics(c, data, inv, range)).filter((c) => c.spend > 0);
  const reorder = reorderAdvice(data, inv).filter((r) => r.urgency === 'critical' || r.urgency === 'soon');
  const plan = reinvestPlan(data, inv);
  const name = (id: string) => data.products.find((x) => x.id === id)?.name ?? '?';
  const prods = Object.values(p.byProduct).filter((r) => r.units > 0);
  const good: string[] = [];
  const bad: string[] = [];
  const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null);
  const rg = pct(p.revenueEx, q.revenueEx);
  if (rg !== null) (rg >= 0 ? good : bad).push(`Omzet ${rg >= 0 ? 'steeg' : 'daalde'} met ${fmtPct(Math.abs(rg), 0)} tot ${fmtEur(p.revenueEx)} (excl. btw).`);
  else if (p.revenueEx > 0) good.push(`Eerste omzet geregistreerd: ${fmtEur(p.revenueEx)} (excl. btw).`);
  if (p.revenueEx > 0) (p.contributionPct >= q.contributionPct ? good : bad).push(`Bijdragemarge ${fmtPct(p.contributionPct)} (vorige maand ${fmtPct(q.contributionPct)}).`);
  if (p.operatingResult >= 0 && p.revenueEx > 0) good.push(`Positief bedrijfsresultaat van ${fmtEur(p.operatingResult)}.`);
  if (p.operatingResult < 0) bad.push(`Verlies van ${fmtEur(p.operatingResult)}.`);
  for (const c of camps) {
    if (c.advice === 'Budget verhogen') good.push(`Campagne "${c.campaign.name}" is winstgevend (ACoS ${fmtPct(c.acos)}).`);
    if (c.breakEvenAcos !== null && c.revenue > 0 && c.acos > c.breakEvenAcos) bad.push(`Campagne "${c.campaign.name}" kost meer dan de marge (ACoS ${fmtPct(c.acos)} > ${fmtPct(c.breakEvenAcos)}).`);
    if (c.orders === 0) bad.push(`Campagne "${c.campaign.name}" kostte ${fmtEur(c.spend)} zonder bestellingen.`);
  }
  if (p.unitsReturned > 0) bad.push(`${p.unitsReturned} stuks geretourneerd (${fmtPct(safeDiv(p.unitsReturned, p.units) * 100)}).`);
  const profitable = prods.filter((r) => r.contribution > 0).sort((a, b) => b.contribution - a.contribution);
  const losing = prods.filter((r) => r.contribution <= 0);
  const costUp = Object.keys({ ...p.byCategory, ...q.byCategory })
    .map((k) => ({ k, a: p.byCategory[k] || 0, b: q.byCategory[k] || 0 }))
    .filter((x) => x.a - x.b > 10 && (x.b === 0 || (x.a - x.b) / x.b > 0.1))
    .sort((x, y) => y.a - y.b - (x.a - x.b));

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <Card><SectionTitle title={title} />{children}</Card>
  );
  const List = ({ items, tone }: { items: string[]; tone: 'pos' | 'neg' }) => items.length ? (
    <ul className="space-y-1.5">{items.map((i) => <li key={i} className="flex gap-2 text-sm">{tone === 'pos' ? <CheckCircle2 size={16} className="text-pos shrink-0 mt-0.5" /> : <XCircle size={16} className="text-neg shrink-0 mt-0.5" />}{i}</li>)}</ul>
  ) : <p className="text-sm text-ink-500">Niets te melden.</p>;

  return (
    <>
      <Card>
        <div className="flex items-center gap-2 mb-1"><FileText size={18} className="text-accent" /><span className="text-lg font-semibold">Managementsamenvatting {new Intl.DateTimeFormat('nl-BE', { month: 'long', year: 'numeric' }).format(fromISO(range.from))}</span></div>
        <p className="text-sm text-ink-500">Omzet excl. btw {fmtEur(p.revenueEx)} · brutomarge {fmtEur(p.grossProfit)} · resultaat <b className={p.operatingResult >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(p.operatingResult)}</b> · {p.orders} orders</p>
        {(p.status !== 'actual') && <div className="mt-2"><Badge tone="warn">Bevat geschatte cijfers</Badge></div>}
      </Card>
      <div className="grid md:grid-cols-2 gap-4">
        <Section title="Wat ging goed?"><List items={good} tone="pos" /></Section>
        <Section title="Wat ging slecht?"><List items={bad} tone="neg" /></Section>
        <Section title="Welke producten waren winstgevend?">
          {profitable.length ? profitable.map((r) => <Row key={r.productId} label={`${name(r.productId)} (${r.units - r.unitsReturned} st.)`} value={r.contribution} tone="auto" />) : <p className="text-sm text-ink-500">Geen winstgevende productverkopen in deze maand.</p>}
          {losing.length > 0 && <p className="text-xs text-neg mt-2">Verlieslatend: {losing.map((r) => name(r.productId)).join(', ')}</p>}
        </Section>
        <Section title="Welke kosten zijn gestegen?">
          {costUp.length ? costUp.map((c) => <div key={c.k} className="flex justify-between text-sm py-1"><span>{categoryLabel(c.k)}</span><span className="tabular-nums">{fmtEur(c.b)} → <b>{fmtEur(c.a)}</b></span></div>) : <p className="text-sm text-ink-500">Geen noemenswaardige kostenstijgingen t.o.v. vorige maand.</p>}
        </Section>
        <Section title="Welke voorraad moet worden aangevuld?">
          {reorder.length ? reorder.map((r) => <div key={r.product.id} className="flex justify-between text-sm py-1"><span>{r.product.name} <span className="text-xs text-ink-500">— {r.reason}</span></span><span className="tabular-nums whitespace-nowrap">{r.recommendedQty} st. · {fmtEur(r.investment)}</span></div>) : <p className="text-sm text-ink-500">Geen dringende aanvullingen.</p>}
        </Section>
        <Section title="Welke advertentiecampagnes moeten worden aangepast?">
          {camps.filter((c) => c.advice !== 'Verder testen').length ? camps.filter((c) => c.advice !== 'Verder testen').map((c) => <div key={c.campaign.id} className="text-sm py-1"><b>{c.campaign.name}</b>: {c.advice} <span className="text-xs text-ink-500">— {c.reason}</span></div>) : <p className="text-sm text-ink-500">Geen aanpassingen nodig of onvoldoende data.</p>}
        </Section>
      </div>
      <Card>
        <SectionTitle title="Hoeveel kan opnieuw geïnvesteerd worden?" subtitle="Op basis van de huidige cashpositie" />
        <div className={cx('text-2xl font-semibold tabular-nums', plan.position.reinvestable > 0 ? 'text-pos' : '')}>{fmtEur(plan.position.reinvestable)}</div>
        <div className="mt-2 max-w-xl">{plan.lines.map((l) => <Row key={l.label} label={l.label} value={l.amount} indent />)}</div>
      </Card>
      {p.revenueEx === 0 && <Callout tone="info">Er zijn nog geen verkopen in deze maand. Kies een andere datum bovenaan.</Callout>}
      
    </>
  );
}

function ReportTable({ head, rows, foot }: { head: string[]; rows: React.ReactNode[][]; foot?: React.ReactNode[] }) {
  if (!rows.length) return <p className="text-sm text-ink-500">Geen gegevens.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-[11px] uppercase text-ink-500 border-b border-ink-200 dark:border-ink-700">{head.map((h, i) => <th key={h} className={cx('py-2 px-2 font-medium', i > 0 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-ink-100 dark:border-ink-800">{r.map((c, j) => <td key={j} className={cx('py-2 px-2', j > 0 && 'text-right tabular-nums')}>{c}</td>)}</tr>)}</tbody>
        {foot && <tfoot><tr className="font-semibold">{foot.map((c, j) => <td key={j} className={cx('py-2 px-2', j > 0 && 'text-right tabular-nums')}>{c}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
