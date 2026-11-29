import { useMemo, useState } from 'react';
import { Plus, Download, Trash2, Receipt, Repeat, Pause, Play } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { useStore } from '../lib/store';
import { usePeriod, PeriodPicker } from '../components/Period';
import { Badge, Button, Card, DataTable, Kpi, Modal, PageHeader, Tabs, Empty, useUi, SectionTitle, Field, Input, NumInput, Select, Toggle } from '../components/ui';
import { ExpenseForm } from '../components/forms';
import { expenseCalc } from '../engine/core';
import { computePnL, monthlyPnL } from '../engine/finance';
import { EXPENSE_CATEGORIES, EXPENSE_GROUPS, categoryGroup, categoryLabel } from '../lib/defaults';
import type { Expense, RecurringExpense } from '../lib/types';
import { addMonths, fmtDate, fmtEur, inRange, monthLabel, monthStart, sum, todayISO, safeDiv } from '../lib/util';
import { downloadCsv } from '../lib/csv';
import { ChartCard, ChartTooltip, SERIES, axisProps, eurTick } from '../components/charts';

export default function Costs() {
  const { data, inv, update } = useStore();
  const { range } = usePeriod();
  const { confirm } = useUi();
  const s = data.settings;
  const [tab, setTab] = useState<'list' | 'recurring' | 'analysis'>('list');
  const [edit, setEdit] = useState<Expense | 'new' | null>(null);
  const [rec, setRec] = useState<RecurringExpense | null>(null);
  const pnl = useMemo(() => computePnL(data, inv, range), [data, inv, range]);
  const exps = data.expenses.filter((e) => inRange(e.date, range));

  // uitzonderlijk hoge kosten: > 2× gemiddelde van dezelfde categorie (laatste 12 maanden) en > €50
  const unusual = useMemo(() => {
    const from = addMonths(todayISO(), -12);
    const byCat: Record<string, number[]> = {};
    for (const e of data.expenses) if (e.date >= from) (byCat[e.category] ??= []).push(expenseCalc(e, s).cost);
    const set = new Set<string>();
    for (const e of data.expenses) {
      const arr = byCat[e.category] ?? [];
      const avg = arr.length > 2 ? sum(arr) / arr.length : Infinity;
      const c = expenseCalc(e, s).cost;
      if (c > 50 && c > avg * 2) set.add(e.id);
    }
    return set;
  }, [data.expenses, s]);

  const totalAll = pnl.cogsTotal + pnl.variableCosts + pnl.generalExpenses;
  const catRows = Object.entries(pnl.byCategory).filter(([, v]) => v > 0.005).map(([k, v]) => ({ k, v, g: categoryGroup(k) })).sort((a, b) => b.v - a.v);
  const months = useMemo(() => monthlyPnL(data, inv, { from: monthStart(addMonths(range.to, -11)), to: range.to }).map((m) => ({
    m: monthLabel(m.month),
    Product: m.pnl.directProductCosts + m.pnl.writeOffs,
    'Bol.com': m.pnl.commissions + m.pnl.logistics + m.pnl.returnCosts + m.pnl.otherOrderCosts + m.pnl.bolExpenses,
    Marketing: m.pnl.adSpend + m.pnl.marketingExpenses,
    Algemeen: m.pnl.generalExpenses,
  })), [data, inv, range.to]);
  const perProduct = Object.values(pnl.byProduct).filter((r) => r.units > 0 || r.directCosts > 0 || r.ads > 0).map((r) => ({ name: data.products.find((p) => p.id === r.productId)?.name ?? '?', units: r.units, fees: r.fees, ads: r.ads, direct: r.directCosts, cogs: r.cogs, total: r.fees + r.ads + r.directCosts + r.cogs }));

  return (
    <div>
      <PageHeader title="Kosten" subtitle="Alle bedrijfskosten met btw-opsplitsing. Aankopen, bol-orderkosten en advertenties worden in hun eigen module geregistreerd — zo telt niets dubbel." actions={<><PeriodPicker /><Button variant="primary" onClick={() => setEdit('new')}><Plus size={15} />Kost</Button></>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Kpi label="Totale kosten in resultaat" value={totalAll} sub="incl. kostprijs verkochte goederen" />
        <Kpi label="Kosten per verkoop" value={safeDiv(totalAll, pnl.orders)} sub={`${pnl.orders} orders`} />
        <Kpi label="Algemene bedrijfskosten" value={pnl.generalExpenses} />
        <Kpi label="Openstaand (onbetaald)" value={sum(data.expenses.filter((e) => !e.paid).map((e) => expenseCalc(e, s).incl))} sub="incl. btw" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'list', label: 'Kosten', count: exps.length }, { value: 'recurring', label: 'Terugkerend', count: data.recurring.length }, { value: 'analysis', label: 'Analyse' }]} />

      {tab === 'list' && (
        <Card>
          <DataTable rows={exps} rowKey={(e) => e.id} search={(e) => `${categoryLabel(e.category)} ${e.supplier} ${e.invoiceNo} ${e.notes}`} onRowClick={(e) => setEdit(e)} initialSort={{ key: 'date', dir: 'desc' }}
            toolbar={<Button size="sm" onClick={() => downloadCsv('kosten.csv', exps, [
              { header: 'Datum', value: (e) => e.date }, { header: 'Categorie', value: (e) => categoryLabel(e.category) }, { header: 'Groep', value: (e) => EXPENSE_GROUPS[categoryGroup(e.category)] }, { header: 'Leverancier', value: (e) => e.supplier },
              { header: 'Factuur', value: (e) => e.invoiceNo }, { header: 'Excl btw', value: (e) => e.amountExVat }, { header: 'Btw %', value: (e) => e.vatRate }, { header: 'Btw', value: (e) => expenseCalc(e, s).vat }, { header: 'Incl btw', value: (e) => expenseCalc(e, s).incl },
              { header: 'Btw aftrekbaar', value: (e) => e.vatDeductible }, { header: 'Kost in resultaat', value: (e) => expenseCalc(e, s).cost }, { header: 'Betaald', value: (e) => e.paid }, { header: 'Product', value: (e) => data.products.find((p) => p.id === e.productId)?.name ?? '' }, { header: 'Soort', value: (e) => e.status }, { header: 'Notities', value: (e) => e.notes },
            ], s.csvDelimiter)}><Download size={13} />CSV</Button>}
            empty={<Empty icon={<Receipt size={36} />} title="Geen kosten in deze periode" />}
            bulk={(sel, clear) => (
              <>
                <Button size="sm" onClick={() => { update((d) => { for (const e of d.expenses) if (sel.some((x) => x.id === e.id)) { e.paid = true; e.paidDate = e.paidDate ?? todayISO(); } }); clear(); }}>Betaald</Button>
                <Button size="sm" variant="danger" onClick={async () => { if (await confirm(`${sel.length} kost(en) verwijderen?${sel.some((x) => x.recurringId) ? '\nLet op: automatisch aangemaakte terugkerende boekingen worden opnieuw aangemaakt zolang de terugkerende kost actief is.' : ''}`, { danger: true, ok: 'Verwijderen' })) { update((d) => { d.expenses = d.expenses.filter((e) => !sel.some((x) => x.id === e.id)) as any; }); clear(); } }}><Trash2 size={13} /></Button>
              </>
            )}
            columns={[
              { key: 'date', header: 'Datum', sort: (e) => e.date, render: (e) => fmtDate(e.date) },
              { key: 'cat', header: 'Categorie', sort: (e) => categoryLabel(e.category), render: (e) => <div><div className="font-medium">{categoryLabel(e.category)}</div><div className="text-[11px] text-ink-500">{[e.supplier, e.invoiceNo].filter(Boolean).join(' · ') || EXPENSE_GROUPS[categoryGroup(e.category)]}</div></div> },
              { key: 'ex', header: 'Excl. btw', align: 'right', sort: (e) => e.amountExVat, render: (e) => fmtEur(e.amountExVat) },
              { key: 'vat', header: 'Btw', align: 'right', hideOnMobile: true, render: (e) => fmtEur(expenseCalc(e, s).vat) },
              { key: 'incl', header: 'Incl. btw', align: 'right', hideOnMobile: true, render: (e) => fmtEur(expenseCalc(e, s).incl) },
              { key: 'st', header: '', render: (e) => (
                <div className="flex flex-wrap gap-1">
                  {!e.paid && <Badge tone="warn">Open</Badge>}
                  {e.status === 'estimated' && <Badge>Geschat</Badge>}
                  {e.recurringId && <Badge tone="accent"><Repeat size={10} /></Badge>}
                  {unusual.has(e.id) && <Badge tone="neg">Uitzonderlijk hoog</Badge>}
                  {e.demo && <Badge tone="brand">Demo</Badge>}
                </div>
              ) },
            ]} />
        </Card>
      )}

      {tab === 'recurring' && (
        <Card>
          <SectionTitle title="Terugkerende kosten" subtitle="Worden automatisch geboekt op elke vervaldag t/m vandaag. Toekomstige boekingen tellen enkel mee in de cashflowprognose." right={<Button size="sm" variant="primary" onClick={() => setEdit('new')}><Plus size={13} />Nieuw</Button>} />
          <DataTable rows={data.recurring} rowKey={(r) => r.id} onRowClick={(r) => setRec(r)} empty={<Empty icon={<Repeat size={32} />} title="Geen terugkerende kosten" text="Maak een kost aan en vink 'Terugkerende kost' aan." />}
            columns={[
              { key: 'n', header: 'Naam', render: (r) => <div className="font-medium">{r.name}<div className="text-[11px] text-ink-500">{categoryLabel(r.category)}</div></div> },
              { key: 'f', header: 'Frequentie', render: (r) => ({ monthly: 'Maandelijks', quarterly: 'Per kwartaal', yearly: 'Jaarlijks' }[r.frequency]) },
              { key: 'a', header: 'Bedrag excl.', align: 'right', render: (r) => fmtEur(r.amountExVat) },
              { key: 's', header: 'Vanaf', render: (r) => fmtDate(r.startDate) },
              { key: 'e', header: 'Tot', render: (r) => fmtDate(r.endDate) },
              { key: 'st', header: 'Status', render: (r) => <Badge tone={r.active ? 'pos' : 'neutral'}>{r.active ? 'Actief' : 'Gepauzeerd'}</Badge> },
              { key: 'x', header: '', render: (r) => <button className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" onClick={(ev) => { ev.stopPropagation(); update((d) => { const x = d.recurring.find((y) => y.id === r.id)!; x.active = !x.active; }); }}>{r.active ? <Pause size={14} /> : <Play size={14} />}</button> },
            ]} />
        </Card>
      )}

      {tab === 'analysis' && (
        <div className="space-y-4">
          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <SectionTitle title="Kosten per categorie" subtitle="Inclusief bedragen uit Verkopen en Advertenties (alleen weergave)" />
              {catRows.length === 0 ? <Empty title="Geen kosten" /> : (
                <div className="space-y-2">
                  {catRows.map((c) => (
                    <div key={c.k}>
                      <div className="flex justify-between text-sm"><span>{categoryLabel(c.k)} <span className="text-[11px] text-ink-400">· {EXPENSE_GROUPS[c.g]}</span></span><span className="tabular-nums">{fmtEur(c.v)}</span></div>
                      <div className="h-1.5 rounded-full bg-ink-100 dark:bg-ink-800 mt-1"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (c.v / catRows[0].v) * 100)}%` }} /></div>
                    </div>
                  ))}
                  <div className="flex justify-between text-sm pt-2 border-t border-ink-200 dark:border-ink-700"><span>Kostprijs verkochte goederen</span><span className="tabular-nums">{fmtEur(pnl.cogs)}</span></div>
                </div>
              )}
            </Card>
            <ChartCard title="Kosten per maand" subtitle="Excl. kostprijs verkochte goederen" height={280}>
              <ResponsiveContainer>
                <BarChart data={months}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="m" {...axisProps} />
                  <YAxis {...axisProps} tickFormatter={eurTick} width={56} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,.04)' }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                  {['Product', 'Bol.com', 'Marketing', 'Algemeen'].map((k, i) => <Bar isAnimationActive={false} key={k} dataKey={k} stackId="a" fill={SERIES[i]} maxBarSize={36} />)}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
          <Card>
            <SectionTitle title="Kosten per product" subtitle="Kostprijs, bol-/orderkosten, advertenties en gekoppelde kosten" />
            <DataTable rows={perProduct} rowKey={(r) => r.name} initialSort={{ key: 't', dir: 'desc' }} columns={[
              { key: 'n', header: 'Product', render: (r) => r.name },
              { key: 'u', header: 'Verkocht', align: 'right', render: (r) => r.units },
              { key: 'c', header: 'Kostprijs', align: 'right', render: (r) => fmtEur(r.cogs) },
              { key: 'f', header: 'Bol + order', align: 'right', render: (r) => fmtEur(r.fees) },
              { key: 'a', header: 'Advertenties', align: 'right', render: (r) => fmtEur(r.ads) },
              { key: 'd', header: 'Gekoppeld', align: 'right', render: (r) => fmtEur(r.direct) },
              { key: 't', header: 'Totaal', align: 'right', sort: (r) => r.total, render: (r) => <b>{fmtEur(r.total)}</b> },
              { key: 'p', header: 'Per stuk', align: 'right', render: (r) => fmtEur(safeDiv(r.total, r.units)) },
            ]} />
          </Card>
          <Card>
            <SectionTitle title="Categorieën" subtitle="Welke kosten waar geregistreerd worden" />
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              {(Object.keys(EXPENSE_GROUPS) as (keyof typeof EXPENSE_GROUPS)[]).map((g) => (
                <div key={g}>
                  <div className="font-medium mb-1">{EXPENSE_GROUPS[g]}</div>
                  <ul className="text-xs text-ink-500 space-y-0.5">{EXPENSE_CATEGORIES.filter((c) => c.group === g).map((c) => <li key={c.key}>{c.label}{c.via && <span className="text-accent"> → {c.via.module}</span>}</li>)}</ul>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Kost registreren' : 'Kost bewerken'} wide>
        {edit && <ExpenseForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Modal>
      <Modal open={!!rec} onClose={() => setRec(null)} title="Terugkerende kost">
        {rec && <RecurringEditor initial={rec} onDone={() => setRec(null)} />}
      </Modal>
    </div>
  );
}

function RecurringEditor({ initial, onDone }: { initial: RecurringExpense; onDone: () => void }) {
  const { data, update } = useStore();
  const { confirm, toast } = useUi();
  const [r, setR] = useState(initial);
  return (
    <div className="space-y-3">
      <Field label="Naam"><Input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bedrag excl. btw"><NumInput value={r.amountExVat} onChange={(v) => setR({ ...r, amountExVat: v })} suffix="€" /></Field>
        <Field label="Btw %"><Select value={r.vatRate} onChange={(e) => setR({ ...r, vatRate: +e.target.value })}>{data.settings.vatRates.map((x) => <option key={x} value={x}>{x}%</option>)}</Select></Field>
        <Field label="Frequentie"><Select value={r.frequency} onChange={(e) => setR({ ...r, frequency: e.target.value as any })}><option value="monthly">Maandelijks</option><option value="quarterly">Per kwartaal</option><option value="yearly">Jaarlijks</option></Select></Field>
        <Field label="Categorie"><Select value={r.category} onChange={(e) => setR({ ...r, category: e.target.value })}>{EXPENSE_CATEGORIES.filter((c) => !c.via).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select></Field>
        <Field label="Einddatum (optioneel)"><Input type="date" value={r.endDate ?? ''} onChange={(e) => setR({ ...r, endDate: e.target.value || null })} /></Field>
        <div className="flex items-end pb-1"><Toggle checked={r.autoPaid} onChange={(v) => setR({ ...r, autoPaid: v })} label="Automatisch als betaald" /></div>
      </div>
      <p className="text-[11px] text-ink-500">Wijzigingen gelden voor nieuwe boekingen. Reeds geboekte kosten pas je aan in de kostenlijst.</p>
      <div className="flex justify-between">
        <Button variant="danger" onClick={async () => { if (await confirm('Terugkerende kost verwijderen? Reeds geboekte kosten blijven bestaan.', { danger: true })) { update((d) => { d.recurring = d.recurring.filter((x) => x.id !== r.id) as any; }); onDone(); } }}><Trash2 size={14} /></Button>
        <div className="flex gap-2"><Button onClick={onDone}>Annuleren</Button><Button variant="primary" onClick={() => { update((d) => { const i = d.recurring.findIndex((x) => x.id === r.id); d.recurring[i] = r as any; }); toast('Opgeslagen'); onDone(); }}>Opslaan</Button></div>
      </div>
    </div>
  );
}
