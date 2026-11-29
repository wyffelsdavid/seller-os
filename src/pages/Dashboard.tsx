import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart, Legend } from 'recharts';
import { AlertTriangle, CheckCircle2, Info, XCircle, Wallet, Boxes, Clock, ArrowRight } from 'lucide-react';
import { useStore } from '../lib/store';
import { usePeriod, PeriodPicker } from '../components/Period';
import { Card, Kpi, PageHeader, SectionTitle, cx, Badge, Button } from '../components/ui';
import { computePnL, monthlyPnL, pnlTraces, cashLedger, cashSeries, receivables } from '../engine/finance';
import { cashPosition } from '../engine/advisor';
import { insights, missingData } from '../engine/insights';
import { addDays, addMonths, daysBetween, fmtEur, fmtPct, monthLabel, monthStart, sum, todayISO, fmtDate } from '../lib/util';
import { ChartCard, ChartTooltip, C, SERIES, axisProps, eurTick, NoData } from '../components/charts';
import type { Trace } from '../lib/types';
import { navigate } from '../lib/router';

export default function Dashboard() {
  const { data, inv } = useStore();
  const { range, label } = usePeriod();
  const today = todayISO();

  const pnl = useMemo(() => computePnL(data, inv, range), [data, inv, range]);
  const traces = useMemo(() => pnlTraces(pnl), [pnl]);
  const pos = useMemo(() => cashPosition(data, inv, today), [data, inv, today]);
  const rec = useMemo(() => receivables(data), [data]);
  const stockValue = sum(Object.values(inv.stock).map((s) => s.value));

  const chartRange = useMemo(() => {
    const months = daysBetween(range.from, range.to) / 30;
    const firstData = [...data.orders.map((o) => o.date), ...data.batches.map((b) => b.date), ...data.cash.map((c) => c.date)].sort()[0];
    if (months >= 2 && range.from > '2001-01-01') return range;
    const from = monthStart(addMonths(range.to, -11));
    return { from: firstData && firstData > from ? monthStart(firstData) : from, to: range.to };
  }, [range, data]);
  const monthly = useMemo(() => monthlyPnL(data, inv, chartRange).map((m) => ({ m: monthLabel(m.month), omzet: m.pnl.revenueEx, winst: m.pnl.operatingResult, adv: m.pnl.adSpend, bijdrage: m.pnl.contribution })), [data, inv, chartRange]);
  const ledger = useMemo(() => cashLedger(data), [data]);
  const cashRange = useMemo(() => {
    const from = data.cash.length || ledger.length ? (ledger[0]?.date ?? chartRange.from) : chartRange.from;
    const f = from > chartRange.from ? from : chartRange.from;
    return { from: f, to: today };
  }, [ledger, chartRange, today, data.cash.length]);
  const cashData = useMemo(() => {
    const step = Math.max(1, Math.round(daysBetween(cashRange.from, cashRange.to) / 60));
    return cashSeries(ledger, cashRange, step).map((x) => ({ d: x.date, cash: x.cash, voorraad: inv.valueAt(x.date) }));
  }, [ledger, cashRange, inv]);

  const costPie = [
    { name: 'Kostprijs verkochte goederen', value: pnl.cogsTotal },
    { name: 'Bol-commissies', value: pnl.commissions },
    { name: 'Logistiek & retour', value: pnl.logistics + pnl.returnCosts },
    { name: 'Advertenties', value: pnl.adSpend },
    { name: 'Overige verkoopkosten', value: pnl.otherOrderCosts + pnl.bolExpenses + pnl.marketingExpenses },
    { name: 'Algemene kosten', value: pnl.generalExpenses },
  ].filter((x) => x.value > 0.005);
  const prodBars = Object.values(pnl.byProduct)
    .map((r) => ({ name: data.products.find((p) => p.id === r.productId)?.name ?? '?', omzet: r.revenueEx, winst: r.contribution }))
    .filter((x) => x.omzet > 0)
    .sort((a, b) => b.omzet - a.omzet)
    .slice(0, 8);

  const ins = useMemo(() => insights(data, inv, range, today), [data, inv, range, today]);
  const missing = useMemo(() => missingData(data, inv, today), [data, inv, today]);

  const cashTrace: Trace = {
    title: 'Beschikbare cash', value: pos.cash, formula: 'Σ alle geregistreerde cashbewegingen t/m vandaag', status: 'actual',
    parts: [
      { label: 'Huidige cash', value: pos.cash, sign: '=' },
      { label: 'Waarvan gereserveerd (btw, belasting, sociale bijdragen, buffer, openstaande facturen)', value: pos.reservedTotal, sign: '-' },
      { label: 'Veilig herinvesteerbaar', value: pos.reinvestable, sign: '=' },
    ],
    notes: ['Nog te ontvangen bol-uitbetalingen zitten hier niet in.', 'Zie Financieel overzicht › Cashflow voor alle bewegingen.'],
  };
  const stockTrace: Trace = {
    title: 'Waarde huidige voorraad', value: stockValue, formula: `Σ resterende voorraadlagen × kostprijs (${inv.method === 'FIFO' ? 'FIFO' : 'gewogen gemiddelde'})`, status: data.batches.some((b) => b.costsEstimated) ? 'mixed' : 'actual',
    parts: [...data.products.filter((p) => (inv.stock[p.id]?.value ?? 0) > 0).map((p) => ({ label: `${p.name} (${inv.stock[p.id].qtyAvailable} st.)`, value: inv.stock[p.id].value, sign: '+' as const })), { label: 'Totaal', value: stockValue, sign: '=' as const }] as Trace['parts'],
    notes: ['Voorraad is een actief: ze wordt pas kost bij verkoop.'],
  };
  const recTrace: Trace = {
    title: 'Nog te ontvangen betalingen', value: rec.total, formula: 'Σ (verkoop incl. btw − terugbetaling − bol-kosten incl. btw − overige) voor niet-uitbetaalde orders', status: 'estimated',
    parts: [{ label: `${rec.items.length} openstaande orders`, value: rec.total, sign: '=' }],
    notes: ['Geschat bedrag; markeer orders als uitbetaald met het werkelijk ontvangen bedrag.'],
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" subtitle={`Hoe staat je onderneming ervoor — ${label.toLowerCase()}`} actions={<PeriodPicker />} />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
        <Kpi label="Totale omzet (incl. btw)" value={pnl.grossSalesIncl} trace={traces.grossSalesIncl} sub={`${pnl.orders} orders · ${pnl.units} st.`} />
        <Kpi label="Omzet excl. btw" value={pnl.revenueEx} trace={traces.revenueEx} sub={`Btw apart: ${fmtEur(pnl.outputVat)}`} />
        <Kpi label="Kostprijs verkochte goederen" value={pnl.cogsTotal} trace={traces.cogs} status={pnl.cogsEstimatedUnits > 0 ? 'mixed' : undefined} />
        <Kpi label="Bol.com-commissies" value={pnl.commissions} trace={traces.commissions} status={pnl.feesEstimated ? 'mixed' : undefined} />
        <Kpi label="Logistieke kosten" value={pnl.logistics + pnl.returnCosts} trace={traces.logistics} status={pnl.feesEstimated ? 'mixed' : undefined} />
        <Kpi label="Advertentiekosten" value={pnl.adSpend} trace={traces.adSpend} sub={pnl.revenueEx ? `${fmtPct((pnl.adSpend / pnl.revenueEx) * 100)} van omzet` : undefined} />
        <Kpi label="Overige kosten" value={pnl.otherOrderCosts + pnl.bolExpenses + pnl.marketingExpenses + pnl.generalExpenses} trace={traces.otherCosts} />
        <Kpi label="Brutowinst" value={pnl.grossProfit} tone="auto" trace={traces.grossProfit} sub={`Marge ${fmtPct(pnl.grossMarginPct)}`} />
        <Kpi label="Netto resultaat vóór belastingen" value={pnl.operatingResult} tone="auto" trace={traces.operatingResult} status={pnl.status} sub={`Nettomarge ${fmtPct(pnl.netMarginPct)}`} />
        <Kpi label="Beschikbare cash" value={pos.cash} trace={cashTrace} icon={<Wallet size={13} />} sub={`Veilig herinvesteerbaar: ${fmtEur(pos.reinvestable)}`} />
        <Kpi label="Waarde huidige voorraad" value={stockValue} trace={stockTrace} icon={<Boxes size={13} />} />
        <Kpi label="Nog te ontvangen" value={rec.total} trace={recTrace} status="estimated" icon={<Clock size={13} />} sub={`${rec.items.length} orders`} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <SectionTitle title="Hoe staat mijn onderneming ervoor?" subtitle="Automatische inzichten, uitsluitend op basis van je geregistreerde gegevens" />
          <ul className="divide-y divide-ink-100 dark:divide-ink-800">
            {ins.slice(0, 8).map((i, k) => (
              <li key={k} className="py-2.5 flex gap-3">
                {i.level === 'bad' ? <XCircle size={18} className="text-neg shrink-0 mt-0.5" /> : i.level === 'warn' ? <AlertTriangle size={18} className="text-warn shrink-0 mt-0.5" /> : i.level === 'good' ? <CheckCircle2 size={18} className="text-pos shrink-0 mt-0.5" /> : <Info size={18} className="text-accent shrink-0 mt-0.5" />}
                <div>
                  <div className="text-sm font-medium">{i.title}</div>
                  <div className="text-xs text-ink-500">{i.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <SectionTitle title="Ontbrekende gegevens" subtitle="Vul aan voor betrouwbare cijfers" right={<Badge tone={missing.length ? 'warn' : 'pos'}>{missing.length}</Badge>} />
          {missing.length === 0 ? (
            <p className="text-sm text-ink-500">Alles lijkt volledig ingevuld.</p>
          ) : (
            <ul className="space-y-2">
              {missing.slice(0, 7).map((m, i) => (
                <li key={i}>
                  <a href={'#' + m.route} className="flex gap-2 text-xs hover:text-accent">
                    <span className={cx('mt-1 h-1.5 w-1.5 rounded-full shrink-0', m.level === 'bad' ? 'bg-neg' : m.level === 'warn' ? 'bg-warn' : 'bg-ink-300')} />
                    <span><b className="font-medium">{m.area}:</b> {m.text}</span>
                  </a>
                </li>
              ))}
              {missing.length > 7 && <li className="text-xs text-ink-400">+ {missing.length - 7} meer (zie Instellingen › Gegevenscontrole)</li>}
            </ul>
          )}
          <Button size="sm" variant="ghost" className="mt-3 -ml-3" onClick={() => navigate('/herinvesteren')}>Naar herinvesteringsadvies <ArrowRight size={13} /></Button>
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <ChartCard title="Omzet per maand" subtitle="Excl. btw">
          {monthly.some((m) => m.omzet) ? (
            <ResponsiveContainer>
              <BarChart data={monthly}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="m" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
                <Bar isAnimationActive={false} dataKey="omzet" name="Omzet excl. btw" fill={C.blue} radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
        <ChartCard title="Winst per maand" subtitle="Bedrijfsresultaat vóór belastingen">
          {monthly.some((m) => m.winst || m.omzet) ? (
            <ResponsiveContainer>
              <BarChart data={monthly}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="m" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
                <Bar isAnimationActive={false} dataKey="winst" name="Resultaat" radius={[6, 6, 0, 0]} maxBarSize={36}>
                  {monthly.map((m, i) => <Cell key={i} fill={m.winst >= 0 ? C.green : C.red} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
        <ChartCard title="Kostenverdeling" subtitle={label}>
          {costPie.length ? (
            <ResponsiveContainer>
              <PieChart>
                <Pie isAnimationActive={false} data={costPie} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none">
                  {costPie.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
                <Legend layout="vertical" align="right" verticalAlign="middle" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
        <ChartCard title="Verkoop per product" subtitle={`Omzet excl. btw en bijdrage — ${label.toLowerCase()}`}>
          {prodBars.length ? (
            <ResponsiveContainer>
              <BarChart data={prodBars} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} tickFormatter={eurTick} />
                <YAxis type="category" dataKey="name" {...axisProps} width={120} tickFormatter={(v: string) => (v.length > 18 ? v.slice(0, 17) + '…' : v)} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
                <Bar isAnimationActive={false} dataKey="omzet" name="Omzet" fill={C.blue} radius={[0, 6, 6, 0]} maxBarSize={18} />
                <Bar isAnimationActive={false} dataKey="winst" name="Bijdrage" fill={C.green} radius={[0, 6, 6, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
        <ChartCard title="Advertentiekosten versus omzet" subtitle="Per maand">
          {monthly.some((m) => m.adv || m.omzet) ? (
            <ResponsiveContainer>
              <ComposedChart data={monthly}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="m" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                <Tooltip content={<ChartTooltip />} />
                <Bar isAnimationActive={false} dataKey="omzet" name="Omzet excl. btw" fill={C.blue} fillOpacity={0.25} radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Line isAnimationActive={false} dataKey="adv" name="Advertenties" stroke={C.orange} strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
        <ChartCard title="Evolutie beschikbare cash en voorraadwaarde" subtitle={`${fmtDate(cashRange.from)} – ${fmtDate(cashRange.to)}`}>
          {cashData.length > 1 ? (
            <ResponsiveContainer>
              <AreaChart data={cashData}>
                <defs>
                  <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.blue} stopOpacity={0.25} /><stop offset="100%" stopColor={C.blue} stopOpacity={0} /></linearGradient>
                  <linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.orange} stopOpacity={0.2} /><stop offset="100%" stopColor={C.orange} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="d" {...axisProps} tickFormatter={(d: string) => fmtDate(d).slice(0, 5)} minTickGap={30} />
                <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                <Tooltip content={<ChartTooltip labelFmt={fmtDate} />} />
                <Area isAnimationActive={false} type="monotone" dataKey="cash" name="Cash" stroke={C.blue} strokeWidth={2} fill="url(#gc)" />
                <Area isAnimationActive={false} type="stepAfter" dataKey="voorraad" name="Voorraadwaarde" stroke={C.orange} strokeWidth={2} fill="url(#gv)" />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : <NoData />}
        </ChartCard>
      </div>
      <p className="text-[11px] text-ink-400">Klik op een cijfer om te zien hoe het berekend werd. Resultaten volgen de transactiedatum (verkoop-, kost- en advertentiedatum). Btw, eigen stortingen en voorraadaankopen tellen niet als winst of kost.</p>
      
    </div>
  );
}
