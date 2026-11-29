import { useMemo, useState } from 'react';
import { Plus, Trash2, Download } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../lib/store';
import { usePeriod, PeriodPicker } from '../components/Period';
import { Badge, Button, Callout, Card, DataTable, Field, Input, Kpi, Modal, NumInput, PageHeader, Row, SectionTitle, Select, Tabs, Toggle, useUi, Empty, cx, StatusBadge } from '../components/ui';
import { computePnL, monthlyPnL, pnlTraces, cashLedger, payables, receivables, vatPosition, taxReserves, stockCapital, type PnL } from '../engine/finance';
import { cashForecast, cashPosition } from '../engine/advisor';
import { vatOn } from '../engine/core';
import { CASH_TX_LABELS, newCashTx } from '../lib/defaults';
import type { CashTx, Trace } from '../lib/types';
import { fmtDate, fmtEur, fmtPct, monthLabel, todayISO, sum } from '../lib/util';
import { downloadCsv } from '../lib/csv';
import { ChartCard, ChartTooltip, C, axisProps, eurTick } from '../components/charts';

export function PnLStatement({ p, compact }: { p: PnL; compact?: boolean }) {
  const { explain } = useUi();
  const t = pnlTraces(p);
  const vat = p.outputVat;
  return (
    <div className={cx('grid gap-x-10 gap-y-6', !compact && 'lg:grid-cols-2')}>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-ink-500 mb-1">A. Omzet</div>
        <Row label="Totale verkoopomzet incl. btw" value={p.grossSalesIncl} onClick={() => explain(t.grossSalesIncl)} />
        <Row label="Kortingen" value={-p.discounts} indent />
        <Row label="Terugbetalingen" value={-p.refundsIncl} indent />
        <Row label="Btw op verkopen (geen omzet)" value={-vat} indent />
        <Row label="Omzet excl. btw" value={p.revenueEx} strong onClick={() => explain(t.revenueEx)} />
        <div className="text-[11px] uppercase tracking-wide text-ink-500 mt-5 mb-1">B. Kosten van verkochte goederen</div>
        <Row label="Kostprijs verkochte producten (incl. toegewezen transport, invoer)" value={-p.cogs} indent onClick={() => explain(t.cogs)} />
        <Row label="Voorraadverliezen (beschadigd/verloren/correcties)" value={-p.writeOffs} indent />
        <Row label="Andere rechtstreeks toewijsbare productkosten" value={-p.directProductCosts} indent />
        <Row label={<>Brutomarge <span className="text-ink-400 font-normal">({fmtPct(p.grossMarginPct)})</span></>} value={p.grossProfit} strong tone="auto" onClick={() => explain(t.grossProfit)} />
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-ink-500 mb-1">C. Variabele verkoopkosten</div>
        <Row label="Bol.com-commissies" value={-p.commissions} indent onClick={() => explain(t.commissions)} />
        <Row label="Logistieke kosten" value={-p.logistics} indent />
        <Row label="Retourkosten" value={-p.returnCosts} indent />
        <Row label="Advertentiekosten" value={-p.adSpend} indent onClick={() => explain(t.adSpend)} />
        <Row label="Andere verkoopkosten (order, bol, marketing)" value={-(p.otherOrderCosts + p.bolExpenses + p.marketingExpenses)} indent />
        <Row label={<>Bijdrage na variabele kosten <span className="text-ink-400 font-normal">({fmtPct(p.contributionPct)})</span></>} value={p.contribution} strong tone="auto" />
        <div className="text-[11px] uppercase tracking-wide text-ink-500 mt-5 mb-1">D. Algemene bedrijfskosten</div>
        <Row label="Boekhouding, software, verzekering, administratie, overige" value={-p.generalExpenses} indent />
        <div className="text-[11px] uppercase tracking-wide text-ink-500 mt-5 mb-1 flex items-center gap-2">E. Resultaat <StatusBadge status={p.status} /></div>
        <Row label={<>Bedrijfsresultaat vóór belastingen <span className="text-ink-400 font-normal">({fmtPct(p.netMarginPct)})</span></>} value={p.operatingResult} strong tone="auto" onClick={() => explain(t.operatingResult)} />
      </div>
    </div>
  );
}

export default function Finance() {
  const { data, inv, update } = useStore();
  const { range, label } = usePeriod();
  const { confirm, explain } = useUi();
  const [tab, setTab] = useState<'pnl' | 'cash' | 'vat' | 'position'>('pnl');
  const [tx, setTx] = useState<CashTx | null>(null);
  const [withReorders, setWithReorders] = useState(true);
  const today = todayISO();
  const s = data.settings;
  const p = useMemo(() => computePnL(data, inv, range), [data, inv, range]);
  const months = useMemo(() => monthlyPnL(data, inv, { from: range.from < '2001-01-01' ? (data.orders.map((o) => o.date).sort()[0] ?? today) : range.from, to: range.to }), [data, inv, range, today]);
  const ledger = useMemo(() => cashLedger(data), [data]);
  const pos = useMemo(() => cashPosition(data, inv, today), [data, inv, today]);
  const fc = useMemo(() => cashForecast(data, inv, 90, today, withReorders), [data, inv, today, withReorders]);
  const rec = receivables(data);
  const pay = payables(data);
  const vat = vatPosition(data, inv, today);
  const tr = taxReserves(data, inv, today);
  const sc = stockCapital(data, inv);

  const products = Object.values(p.byProduct).map((r) => ({ ...r, name: data.products.find((x) => x.id === r.productId)?.name ?? '?' })).sort((a, b) => b.contribution - a.contribution);
  const ledgerRows = ledger.map((e, i) => ({ ...e, i })).reverse();
  let run = 0;
  const balances = ledger.map((e) => (run += e.amount));

  return (
    <div>
      <PageHeader title="Financieel overzicht" subtitle="Managementrapportering: winst, cash, voorraad, openstaande posten en btw — strikt van elkaar gescheiden." actions={<PeriodPicker />} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pnl', label: 'Winst & verlies' }, { value: 'cash', label: 'Cashflow' }, { value: 'vat', label: 'Btw' }, { value: 'position', label: 'Winst ≠ cash' }]} />

      {tab === 'pnl' && (
        <div className="space-y-4">
          <Card>
            <SectionTitle title={`Resultatenrekening — ${label}`} subtitle="Klik op een lijn om de berekening te zien" />
            <PnLStatement p={p} />
          </Card>
          <Card>
            <SectionTitle title="Resultaat per maand" right={<Button size="sm" onClick={() => downloadCsv('resultaat-per-maand.csv', months, [
              { header: 'Maand', value: (m) => m.month }, { header: 'Omzet excl', value: (m) => m.pnl.revenueEx }, { header: 'Kostprijs', value: (m) => m.pnl.cogsTotal }, { header: 'Brutomarge', value: (m) => m.pnl.grossProfit },
              { header: 'Commissies', value: (m) => m.pnl.commissions }, { header: 'Logistiek', value: (m) => m.pnl.logistics }, { header: 'Retour', value: (m) => m.pnl.returnCosts }, { header: 'Advertenties', value: (m) => m.pnl.adSpend },
              { header: 'Andere verkoop', value: (m) => m.pnl.otherOrderCosts + m.pnl.bolExpenses + m.pnl.marketingExpenses }, { header: 'Bijdrage', value: (m) => m.pnl.contribution }, { header: 'Algemene kosten', value: (m) => m.pnl.generalExpenses }, { header: 'Resultaat', value: (m) => m.pnl.operatingResult }, { header: 'Btw verkopen', value: (m) => m.pnl.outputVat },
            ], s.csvDelimiter)}><Download size={13} />CSV</Button>} />
            <DataTable rows={months} rowKey={(m) => m.month} columns={[
              { key: 'm', header: 'Maand', render: (m) => monthLabel(m.month) },
              { key: 'r', header: 'Omzet excl.', align: 'right', render: (m) => fmtEur(m.pnl.revenueEx) },
              { key: 'c', header: 'Kostprijs', align: 'right', hideOnMobile: true, render: (m) => fmtEur(m.pnl.cogsTotal) },
              { key: 'g', header: 'Brutomarge', align: 'right', render: (m) => fmtEur(m.pnl.grossProfit) },
              { key: 'v', header: 'Variabel', align: 'right', hideOnMobile: true, render: (m) => fmtEur(m.pnl.variableCosts) },
              { key: 'a', header: 'Algemeen', align: 'right', hideOnMobile: true, render: (m) => fmtEur(m.pnl.generalExpenses) },
              { key: 'o', header: 'Resultaat', align: 'right', render: (m) => <span className={m.pnl.operatingResult >= 0 ? 'text-pos font-medium' : 'text-neg font-medium'}>{fmtEur(m.pnl.operatingResult)}</span> },
              { key: 'p', header: 'Marge', align: 'right', render: (m) => fmtPct(m.pnl.netMarginPct) },
            ]} />
          </Card>
          <Card>
            <SectionTitle title="Resultaat per product" subtitle="Advertenties per product = campagnes gekoppeld aan dat product" />
            <DataTable rows={products} rowKey={(r) => r.productId} initialSort={{ key: 'c', dir: 'desc' }} columns={[
              { key: 'n', header: 'Product', render: (r) => <a className="hover:text-accent" href={'#/producten/' + r.productId}>{r.name}</a> },
              { key: 'u', header: 'Netto st.', align: 'right', render: (r) => r.units - r.unitsReturned },
              { key: 'r', header: 'Omzet excl.', align: 'right', sort: (r) => r.revenueEx, render: (r) => fmtEur(r.revenueEx) },
              { key: 'g', header: 'Brutowinst', align: 'right', render: (r) => fmtEur(r.grossProfit) },
              { key: 'f', header: 'Bol + order', align: 'right', hideOnMobile: true, render: (r) => fmtEur(r.fees) },
              { key: 'a', header: 'Adv.', align: 'right', hideOnMobile: true, render: (r) => fmtEur(r.ads) },
              { key: 'c', header: 'Bijdrage', align: 'right', sort: (r) => r.contribution, render: (r) => <span className={r.contribution >= 0 ? 'text-pos font-medium' : 'text-neg font-medium'}>{fmtEur(r.contribution)}</span> },
              { key: 'm', header: 'Marge', align: 'right', render: (r) => fmtPct(r.revenueEx ? (r.contribution / r.revenueEx) * 100 : 0) },
              { key: 'e', header: '', render: (r) => (r.estimated ? <Badge tone="warn">Deels geschat</Badge> : null) },
            ]} />
          </Card>
        </div>
      )}

      {tab === 'cash' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Huidige cashpositie" value={pos.cash} status="actual" />
            <Kpi label="Verwachte cashpositie" value={pos.expectedCash} status="estimated" sub="cash + te ontvangen − te betalen" />
            <Kpi label="Verwachte bol-uitbetalingen" value={rec.total} status="estimated" sub={`${rec.items.length} orders`} />
            <Kpi label="Openstaande betalingen" value={pay.total} sub={`${pay.items.length} facturen`} />
            <Kpi label="Geld vast in voorraad" value={sc.total} />
            <Kpi label="Gereserveerd (btw, belasting, buffer)" value={pos.vatDue + pos.taxReserve + pos.socialReserve + pos.cashReserve} />
            <Kpi label="Beschikbaar herinvesteringskapitaal" value={pos.reinvestable} tone="auto" />
            <Kpi label="Prognose over 90 dagen" value={fc.d90} status="projected" tone="auto" />
          </div>
          <ChartCard title="Cashflowprognose" subtitle={`Vandaag ${fmtEur(fc.start)} → 30 d ${fmtEur(fc.d30)} · 60 d ${fmtEur(fc.d60)} · 90 d ${fmtEur(fc.d90)}`} height={280} right={<Toggle checked={withReorders} onChange={setWithReorders} label="Met herbestellingen" />}>
            <ResponsiveContainer>
              <AreaChart data={fc.points}>
                <defs><linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.blue} stopOpacity={0.25} /><stop offset="100%" stopColor={C.blue} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="date" {...axisProps} tickFormatter={(d: string) => fmtDate(d).slice(0, 5)} minTickGap={30} />
                <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                <Tooltip content={<ChartTooltip labelFmt={fmtDate} />} />
                <ReferenceLine y={0} stroke={C.red} strokeDasharray="4 4" />
                <ReferenceLine y={pos.cashReserve} stroke={C.orange} strokeDasharray="2 4" label={{ value: 'buffer', fontSize: 10, fill: C.orange, position: 'insideTopLeft' }} />
                <Area isAnimationActive={false} type="monotone" dataKey="cash" name="Geprojecteerde cash" stroke={C.blue} strokeWidth={2} fill="url(#gf)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
          <Card><div className="text-xs text-ink-500"><b>Aannames prognose:</b> {fc.assumptions.join(' · ')}</div></Card>
          <Card>
            <SectionTitle title="Cashbewegingen" subtitle="Automatisch uit aankopen, uitbetalingen, kosten en advertenties + je eigen boekingen" right={<Button size="sm" variant="primary" onClick={() => setTx(newCashTx())}><Plus size={13} />Boeking</Button>} />
            <DataTable rows={ledgerRows} rowKey={(r) => r.i + r.date + r.label} search={(r) => r.label}
              toolbar={<Button size="sm" onClick={() => downloadCsv('cashflow.csv', ledger.map((e, i) => ({ ...e, bal: balances[i] })), [{ header: 'Datum', value: (e) => e.date }, { header: 'Omschrijving', value: (e) => e.label }, { header: 'Soort', value: (e) => e.kind }, { header: 'Bedrag', value: (e) => e.amount }, { header: 'Saldo', value: (e) => e.bal }], s.csvDelimiter)}><Download size={13} />CSV</Button>}
              onRowClick={(r) => { const t = data.cash.find((c) => c.id === r.ref); if (t) setTx(t); }}
              columns={[
                { key: 'd', header: 'Datum', render: (r) => <span className={r.date > today ? 'text-ink-400' : ''}>{fmtDate(r.date)}</span> },
                { key: 'l', header: 'Omschrijving', render: (r) => <span>{r.label}{data.cash.some((c) => c.id === r.ref) && <Badge className="ml-1">manueel</Badge>}</span> },
                { key: 'a', header: 'Bedrag', align: 'right', render: (r) => <span className={r.amount >= 0 ? 'text-pos' : ''}>{fmtEur(r.amount)}</span> },
                { key: 'b', header: 'Saldo', align: 'right', hideOnMobile: true, render: (r) => fmtEur(balances[r.i]) },
              ]} empty={<Empty title="Nog geen cashbewegingen" />} />
          </Card>
          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <SectionTitle title="Nog te ontvangen (bol)" />
              {rec.items.length === 0 ? <p className="text-sm text-ink-500">Niets openstaand.</p> : rec.items.slice(0, 12).map((r) => <div key={r.order.id} className="flex justify-between text-sm py-1"><span>{r.order.orderNumber} <span className="text-ink-400 text-xs">verwacht {fmtDate(r.expectedDate)}</span></span><span className="tabular-nums">{fmtEur(r.amount)}</span></div>)}
            </Card>
            <Card>
              <SectionTitle title="Nog te betalen" />
              {pay.items.length === 0 ? <p className="text-sm text-ink-500">Niets openstaand.</p> : pay.items.map((r) => <div key={r.id} className="flex justify-between text-sm py-1"><span>{r.label} <span className="text-ink-400 text-xs">vervalt {fmtDate(r.due)}</span></span><span className="tabular-nums">{fmtEur(r.amount)}</span></div>)}
            </Card>
          </div>
        </div>
      )}

      {tab === 'vat' && (
        <div className="space-y-4">
          <Callout tone="warn" title="Geen fiscaal advies">Dit overzicht helpt je btw apart te houden van je winst. De juiste btw-behandeling (o.a. intracommunautaire aankopen, verkopen naar Nederland/OSS, vrijstellingsregeling) controleer je met je boekhouder.</Callout>
          {!vatOn(s) && <Callout tone="info">Je onderneming staat ingesteld als <b>niet btw-plichtig / vrijstellingsregeling</b>: er wordt geen btw op verkopen berekend en btw op aankopen wordt als kost verwerkt.</Callout>}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label={`Btw op verkopen — ${label}`} value={p.outputVat} />
            <Kpi label="Aftrekbare btw — periode" value={p.inputVat} />
            <Kpi label="Saldo periode" value={p.vatBalance} tone={p.vatBalance > 0 ? 'neg' : 'pos'} sub={p.vatBalance > 0 ? 'te betalen' : 'terug te vorderen'} />
            <Kpi label="Openstaand btw-saldo (alle tijd)" value={vat.due} sub={`na ${fmtEur(vat.paid)} betaald / ${fmtEur(vat.refunded)} terug`} trace={{ title: 'Openstaand btw-saldo', value: vat.due, formula: 'btw op verkopen − aftrekbare btw − btw-betalingen + teruggaven', status: 'actual', parts: [{ label: 'Btw op verkopen', value: vat.output, sign: '+' }, { label: 'Aftrekbare btw', value: vat.input, sign: '-' }, { label: 'Btw-betalingen', value: vat.paid, sign: '-' }, { label: 'Teruggaven', value: vat.refunded, sign: '+' }, { label: 'Saldo', value: vat.due, sign: '=' }] } as Trace} />
          </div>
          <Card>
            <SectionTitle title={`Opbouw aftrekbare btw — ${label}`} />
            <Row label="Op voorraadaankopen (incl. invoer-btw)" value={p.inputVatPurchases} />
            <Row label="Op kosten" value={p.inputVatExpenses} />
            <Row label="Op bol-kosten (commissie, logistiek, retour)" value={p.inputVatFees} />
            <Row label="Op advertenties" value={p.inputVatAds} />
            <Row label="Totaal aftrekbaar" value={p.inputVat} strong />
            <p className="text-[11px] text-ink-500 mt-3">Btw op bol-kosten en advertenties wordt berekend aan {s.feeVatRate}% (instelbaar). Douanerechten zitten in de kostprijs van de voorraad; invoer-btw wordt apart geregistreerd.</p>
          </Card>
          <Card>
            <SectionTitle title="Btw-betalingen en teruggaven" right={<Button size="sm" onClick={() => setTx(newCashTx({ type: 'vat_payment' }))}><Plus size={13} />Btw-betaling</Button>} />
            {data.cash.filter((c) => c.type.startsWith('vat')).map((c) => <div key={c.id} className="flex justify-between text-sm py-1 cursor-pointer hover:text-accent" onClick={() => setTx(c)}><span>{fmtDate(c.date)} — {CASH_TX_LABELS[c.type].label}</span><span className="tabular-nums">{fmtEur(c.amount)}</span></div>)}
            {!data.cash.some((c) => c.type.startsWith('vat')) && <p className="text-sm text-ink-500">Nog geen btw-betalingen geregistreerd.</p>}
          </Card>
        </div>
      )}

      {tab === 'position' && (
        <div className="space-y-4">
          <Callout tone="info" title="Een onderneming kan winst maken en toch onvoldoende cash hebben">Hieronder zie je de vijf grootheden naast elkaar. Ze worden nooit met elkaar vermengd.</Callout>
          <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-3">
            <Card><div className="text-xs text-ink-500">1. Winst of verlies (dit jaar)</div><div className={cx('text-2xl font-semibold tabular-nums mt-1', tr.ytdResult >= 0 ? 'text-pos' : 'text-neg')}>{fmtEur(tr.ytdResult)}</div><p className="text-[11px] text-ink-500 mt-2">Omzet excl. btw min kosten. Aankopen van voorraad tellen niet mee.</p></Card>
            <Card><div className="text-xs text-ink-500">2. Cash</div><div className="text-2xl font-semibold tabular-nums mt-1">{fmtEur(pos.cash)}</div><p className="text-[11px] text-ink-500 mt-2">Werkelijk geld op de rekening volgens je registraties.</p></Card>
            <Card><div className="text-xs text-ink-500">3. Voorraadwaarde</div><div className="text-2xl font-semibold tabular-nums mt-1">{fmtEur(sc.total)}</div><p className="text-[11px] text-ink-500 mt-2">Geld dat vastzit in producten (incl. betaald, nog niet ontvangen).</p></Card>
            <Card><div className="text-xs text-ink-500">4. Openstaande betalingen</div><div className="text-sm mt-1 space-y-0.5"><div className="flex justify-between"><span>Te ontvangen</span><b className="tabular-nums text-pos">{fmtEur(rec.total)}</b></div><div className="flex justify-between"><span>Te betalen</span><b className="tabular-nums text-neg">{fmtEur(pay.total)}</b></div></div></Card>
            <Card><div className="text-xs text-ink-500">5. Btw-verplichting</div><div className={cx('text-2xl font-semibold tabular-nums mt-1', vat.due > 0 ? 'text-neg' : '')}>{fmtEur(vat.due)}</div><p className="text-[11px] text-ink-500 mt-2">Geld van de staat — geen omzet en geen winst.</p></Card>
          </div>
          <Card>
            <SectionTitle title="Van winst naar cash (dit jaar)" subtitle="Indicatieve aansluiting" />
            {(() => {
              const ytd = computePnL(data, inv, { from: today.slice(0, 4) + '-01-01', to: today });
              const inflow = sum(ledger.filter((e) => e.date.slice(0, 4) === today.slice(0, 4) && e.kind === 'capital').map((e) => e.amount)) + sum(ledger.filter((e) => e.date.slice(0, 4) === today.slice(0, 4) && e.kind === 'owner').map((e) => e.amount));
              return (
                <div className="max-w-xl">
                  <Row label="Bedrijfsresultaat dit jaar" value={ytd.operatingResult} tone="auto" />
                  <Row label="Kapitaal en eigen stortingen/opnames dit jaar" value={inflow} indent />
                  <Row label="Voorraad (huidige waarde, gebonden kapitaal)" value={-sc.total} indent />
                  <Row label="Nog te ontvangen van bol" value={-rec.total} indent />
                  <Row label="Nog te betalen" value={pay.total} indent />
                  <Row label="Btw (ontvangen voor de staat)" value={vat.due} indent />
                  <p className="text-[11px] text-ink-500 mt-2">Verschillen met je werkelijke cash komen door tijdsverschillen (vorige jaren, betaaldata) en niet-geregistreerde bewegingen.</p>
                  <div className="mt-2 text-sm">Werkelijke cash: <b>{fmtEur(pos.cash)}</b></div>
                </div>
              );
            })()}
          </Card>
          <Card>
            <SectionTitle title="Reserves (schattingen, configureerbaar)" />
            <Row label={`Belastingreserve (${s.taxReservePct}% van ${fmtEur(tr.base)})`} value={tr.tax} onClick={() => explain({ title: 'Belastingreserve', value: tr.tax, formula: 'max(0, resultaat dit jaar) × belastingpercentage − betaalde voorafbetalingen', status: 'estimated', parts: [{ label: 'Resultaat dit jaar (≥0)', value: tr.base }, { label: 'Betaald dit jaar', value: tr.taxPaid, sign: '-' }, { label: 'Reserve', value: tr.tax, sign: '=' }], notes: ['Geen fiscaal advies — stem het percentage af met je boekhouder.'] })} />
            <Row label={`Sociale bijdragen (${s.socialReservePct}%)`} value={tr.social} />
            <Row label="Cashbuffer" value={pos.cashReserve} />
            <p className="text-[11px] text-ink-500 mt-2">Percentages pas je aan in Instellingen. Dit zijn reserveringen, geen berekening van je werkelijke belastingen.</p>
          </Card>
        </div>
      )}

      <Modal open={!!tx} onClose={() => setTx(null)} title="Cashboeking">
        {tx && (
          <CashTxForm initial={tx} onDone={() => setTx(null)} onDelete={async () => { if (await confirm('Boeking verwijderen?', { danger: true })) { update((d) => { d.cash = d.cash.filter((c) => c.id !== tx.id) as any; }); setTx(null); } }} />
        )}
      </Modal>
    </div>
  );
}

function CashTxForm({ initial, onDone, onDelete }: { initial: CashTx; onDone: () => void; onDelete: () => void }) {
  const { data, update } = useStore();
  const { toast } = useUi();
  const [t, setT] = useState(initial);
  const exists = data.cash.some((c) => c.id === t.id);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Soort" className="col-span-2">
          <Select value={t.type} onChange={(e) => setT({ ...t, type: e.target.value as any })}>{Object.entries(CASH_TX_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label} ({v.dir > 0 ? 'in' : 'uit'})</option>)}</Select>
        </Field>
        <Field label="Datum"><Input type="date" value={t.date} onChange={(e) => setT({ ...t, date: e.target.value })} /></Field>
        <Field label="Bedrag"><NumInput value={t.amount} onChange={(v) => setT({ ...t, amount: Math.abs(v) })} suffix="€" /></Field>
        <Field label="Omschrijving" className="col-span-2"><Input value={t.note} onChange={(e) => setT({ ...t, note: e.target.value })} /></Field>
      </div>
      <p className="text-[11px] text-ink-500">Aankopen, kosten, bol-uitbetalingen en advertenties worden automatisch als cashbeweging verwerkt — registreer ze hier niet opnieuw. Opnames door de eigenaar zijn geen kost.</p>
      <div className="flex justify-between">
        {exists ? <Button variant="danger" onClick={onDelete}><Trash2 size={14} /></Button> : <span />}
        <div className="flex gap-2"><Button onClick={onDone}>Annuleren</Button><Button variant="primary" onClick={() => { if (!t.amount) return toast('Bedrag is verplicht', 'neg'); update((d) => { const i = d.cash.findIndex((c) => c.id === t.id); if (i >= 0) d.cash[i] = t; else d.cash.push(t); }); toast('Boeking opgeslagen'); onDone(); }}>Opslaan</Button></div>
      </div>
    </div>
  );
}
