import { useMemo, useState } from 'react';
import { CheckCircle2, ShoppingBag, Save, Lightbulb, HelpCircle } from 'lucide-react';
import { useStore } from '../lib/store';
import { Badge, Button, Callout, Card, DataTable, Modal, NumInput, PageHeader, SectionTitle, Segmented, Tabs, useUi, Stat, cx, Field } from '../components/ui';
import { reinvestPlan, reorderAdvice, productRanking, type RankRow } from '../engine/advisor';
import { runScenario, scenarioBaseline, type ScenarioInput } from '../engine/insights';
import { PurchaseForm } from '../components/forms';
import { fmtEur, fmtNum, fmtPct, todayISO, uid, fmtDate } from '../lib/util';
import { C, SERIES } from '../components/charts';

const KIND_COLOR: Record<string, string> = { obligation: C.red, reserve: C.gray, stock: C.blue, ads: C.orange, free: C.green };

export default function Reinvest() {
  const { data, inv, update } = useStore();
  const { toast } = useUi();
  const [tab, setTab] = useState<'plan' | 'reorder' | 'ranking' | 'scenario'>('plan');
  const [buyFor, setBuyFor] = useState<string | null>(null);
  const today = todayISO();
  const plan = useMemo(() => reinvestPlan(data, inv, today), [data, inv, today]);
  const pos = plan.position;
  const barTotal = Math.max(1, plan.lines.reduce((a, l) => a + Math.max(0, l.amount), 0));

  const logPlan = () => {
    update((d) => {
      d.reinvestments.push({ id: uid(), date: today, availableCash: pos.cash, plan: plan.lines.map((l) => ({ label: l.label, amount: Math.round(l.amount * 100) / 100 })), note: '' });
    });
    toast('Plan vastgelegd. Voer het uit door de aankopen te registreren.');
  };

  return (
    <div>
      <PageHeader title="Herinvesteren" subtitle="Wat doe je veilig met je winst en cash? Alle adviezen zijn berekend uit je eigen gegevens, met zichtbare aannames." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'plan', label: 'Herinvesteringsplan' }, { value: 'reorder', label: 'Herbesteladvies' }, { value: 'ranking', label: 'Productranking' }, { value: 'scenario', label: 'Scenarioanalyse' }]} />

      {tab === 'plan' && (
        <div className="space-y-4">
          <div className="grid lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <div>
                  <div className="text-xs text-ink-500">Beschikbare cash</div>
                  <div className="text-3xl font-semibold tracking-tight tabular-nums">{fmtEur(pos.cash)}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-ink-500">Veilig herinvesteerbaar</div>
                  <div className={cx('text-3xl font-semibold tracking-tight tabular-nums', pos.reinvestable > 0 ? 'text-pos' : 'text-ink-400')}>{fmtEur(pos.reinvestable)}</div>
                </div>
              </div>
              <div className="flex h-4 rounded-full overflow-hidden bg-ink-100 dark:bg-ink-800 mb-4">
                {plan.lines.filter((l) => l.amount > 0).map((l) => <div key={l.label} title={`${l.label}: ${fmtEur(l.amount)}`} style={{ width: `${(l.amount / barTotal) * 100}%`, background: KIND_COLOR[l.kind] }} />)}
              </div>
              <SectionTitle title="Voorgesteld plan" />
              <div className="divide-y divide-ink-100 dark:divide-ink-800">
                {plan.lines.map((l) => (
                  <div key={l.label} className="py-2.5 flex items-start justify-between gap-4">
                    <div className="flex gap-2.5">
                      <span className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0" style={{ background: KIND_COLOR[l.kind] }} />
                      <div><div className="text-sm font-medium">{l.label}</div><div className="text-[11px] text-ink-500">{l.why}</div></div>
                    </div>
                    <div className="text-sm font-semibold tabular-nums whitespace-nowrap">{fmtEur(l.amount)}</div>
                  </div>
                ))}
              </div>
              {pos.cash < pos.reservedTotal && <div className="mt-3"><Callout tone="bad" title="Reserves niet gedekt">Je cash ({fmtEur(pos.cash)}) is lager dan wat je zou moeten reserveren ({fmtEur(pos.reservedTotal)}). Herinvesteer voorlopig niet en wacht op uitbetalingen ({fmtEur(pos.receivables)} te ontvangen).</Callout></div>}
              <div className="flex flex-wrap gap-2 mt-4">
                <Button variant="primary" onClick={logPlan}><Save size={15} />Plan vastleggen</Button>
              </div>
            </Card>
            <Card>
              <SectionTitle title="Mezelf uitbetalen?" />
              <div className={cx('rounded-2xl p-4', plan.ownerPayout.possible ? 'bg-pos-100 dark:bg-pos/10' : 'bg-ink-50 dark:bg-ink-800')}>
                <div className="text-2xl font-semibold tabular-nums">{plan.ownerPayout.possible ? fmtEur(plan.ownerPayout.amount) : 'Nog niet'}</div>
                <p className="text-xs text-ink-600 dark:text-ink-300 mt-1">{plan.ownerPayout.why}</p>
              </div>
              <p className="text-[11px] text-ink-500 mt-3">Een opname registreer je in Financieel › Cashflow als "Opname door eigenaar" — het is geen kost.</p>
              {data.reinvestments.length > 0 && (
                <>
                  <SectionTitle title="Vastgelegde plannen" />
                  {data.reinvestments.slice(-5).reverse().map((r) => (
                    <div key={r.id} className="text-xs py-1 border-b border-ink-100 dark:border-ink-800 last:border-0">
                      <b>{fmtDate(r.date)}</b> — cash {fmtEur(r.availableCash)}: {r.plan.filter((x) => x.amount > 0 && /voorraad|Advertentie|Vrij/.test(x.label)).map((x) => `${x.label.split(' ')[0]} ${fmtEur(x.amount)}`).join(', ')}
                    </div>
                  ))}
                </>
              )}
            </Card>
          </div>

          {plan.stockItems.length > 0 && (
            <Card>
              <SectionTitle title="Voorgestelde voorraadaankopen" subtitle="Gerangschikt op urgentie en rendement op geïnvesteerd kapitaal — niet op omzet" />
              <div className="divide-y divide-ink-100 dark:divide-ink-800">
                {plan.stockItems.map((i) => (
                  <div key={i.product.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-3 items-start">
                      <span className="h-6 w-6 rounded-full bg-accent text-white text-xs flex items-center justify-center shrink-0">{i.priority}</span>
                      <div><div className="text-sm font-medium">{i.product.name} — {i.qty} st.</div><div className="text-[11px] text-ink-500">{i.why}</div></div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{fmtEur(i.amount)}</span>
                      <Button size="sm" onClick={() => setBuyFor(i.product.id)}><ShoppingBag size={13} />Bestelling registreren</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <SectionTitle title="Antwoorden op je kernvragen" />
            <div className="grid md:grid-cols-2 gap-x-8 gap-y-4">
              {plan.answers.map((a) => (
                <div key={a.q} className="flex gap-3">
                  <HelpCircle size={18} className="text-accent shrink-0 mt-0.5" />
                  <div><div className="text-sm font-medium">{a.q}</div><div className="text-[13px] text-ink-600 dark:text-ink-300">{a.a}</div></div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <SectionTitle title="Aannames" subtitle="Pas ze aan in Instellingen" />
            <ul className="text-xs text-ink-500 space-y-1">{plan.assumptions.map((a) => <li key={a} className="flex gap-2"><Lightbulb size={13} className="shrink-0 mt-0.5" />{a}</li>)}</ul>
            <p className="text-[11px] text-ink-400 mt-3">Dit is een rekenhulp op basis van je registraties, geen financieel of fiscaal advies.</p>
          </Card>
        </div>
      )}

      {tab === 'reorder' && <ReorderTab onBuy={setBuyFor} />}
      {tab === 'ranking' && <RankingTab />}
      {tab === 'scenario' && <ScenarioTab />}

      <Modal open={!!buyFor} onClose={() => setBuyFor(null)} title="Bestelling registreren" wide>
        {buyFor && <PurchaseFormWrapper productId={buyFor} onDone={() => setBuyFor(null)} />}
      </Modal>
    </div>
  );
}

function PurchaseFormWrapper({ productId, onDone }: { productId: string; onDone: () => void }) {
  return (
    <div className="space-y-3">
      <Callout tone="info">Tip: zet de status op "Besteld" en "niet betaald" zolang de leverancier nog niet geleverd/gefactureerd heeft. Een herinvestering is een cashbeweging, geen kost.</Callout>
      <PurchaseForm presetProductId={productId} onDone={onDone} />
    </div>
  );
}

function ReorderTab({ onBuy }: { onBuy: (id: string) => void }) {
  const { data, inv } = useStore();
  const rows = useMemo(() => reorderAdvice(data, inv), [data, inv]);
  const s = data.settings;
  return (
    <Card>
      <Callout tone="info">Herbestelpunt = verkoop/dag × levertermijn + veiligheidsvoorraad ({s.safetyDays} d). Aanbevolen hoeveelheid dekt levertermijn + {s.coverDays} dagen. Verkoopsnelheid over de laatste {s.salesLookbackDays} dagen.</Callout>
      <div className="mt-4">
        <DataTable rows={rows} rowKey={(r) => r.product.id} columns={[
          { key: 'p', header: 'Product', render: (r) => <a className="font-medium hover:text-accent" href={'#/producten/' + r.product.id}>{r.product.name}</a> },
          { key: 'u', header: '', render: (r) => <Badge tone={r.urgency === 'critical' ? 'neg' : r.urgency === 'soon' ? 'warn' : r.urgency === 'overstock' ? 'accent' : r.urgency === 'ok' ? 'pos' : 'neutral'}>{{ critical: 'Dreigt uit voorraad', soon: 'Binnenkort', ok: 'OK', overstock: 'Overstock', no_data: 'Geen data' }[r.urgency]}</Badge> },
          { key: 'd', header: '/dag', align: 'right', render: (r) => fmtNum(r.perDay, 2) },
          { key: 'w', header: '/week', align: 'right', render: (r) => fmtNum(r.perWeek, 1) },
          { key: 's', header: 'Voorraad', align: 'right', render: (r) => <>{r.stock}{r.incoming > 0 && <span className="text-ink-400"> +{r.incoming}</span>}</> },
          { key: 'c', header: 'Voorraadduur', align: 'right', render: (r) => (r.daysOfCover === null ? '—' : `${Math.floor(r.daysOfCover)} d`) },
          { key: 'l', header: 'Levertermijn', align: 'right', hideOnMobile: true, render: (r) => `${r.leadTime} d` },
          { key: 'sf', header: 'Veiligheid', align: 'right', hideOnMobile: true, render: (r) => r.safetyStock },
          { key: 'rp', header: 'Herbestelpunt', align: 'right', hideOnMobile: true, render: (r) => r.reorderPoint },
          { key: 'q', header: 'Advies', align: 'right', render: (r) => (r.recommendedQty ? <b>{r.recommendedQty}</b> : '—') },
          { key: 'i', header: 'Investering', align: 'right', render: (r) => (r.investment ? fmtEur(r.investment) : '—') },
          { key: 'a', header: '', render: (r) => (r.recommendedQty > 0 ? <Button size="sm" onClick={() => onBuy(r.product.id)}>Bestel</Button> : null) },
        ]} />
      </div>
    </Card>
  );
}

type RankKey = 'totalProfit' | 'marginPct' | 'profitPerUnit' | 'velocityPerWeek' | 'returnOnStockPct' | 'adRoas' | 'returnRatePct' | 'score';
function RankingTab() {
  const { data, inv } = useStore();
  const [by, setBy] = useState<RankKey>('score');
  const rows = useMemo(() => productRanking(data, inv), [data, inv]);
  const sorted = [...rows].sort((a, b) => {
    const f = (r: RankRow) => (by === 'adRoas' ? r.adRoas ?? -1 : by === 'returnRatePct' ? -r.returnRatePct : (r[by] as number));
    return f(b) - f(a);
  });
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-500">Rangschik op:</span>
        <Segmented size="sm" value={by} onChange={setBy} options={[
          { value: 'score', label: 'Totaalscore' }, { value: 'totalProfit', label: 'Totale winst' }, { value: 'marginPct', label: 'Winstmarge' }, { value: 'profitPerUnit', label: 'Winst/eenheid' },
          { value: 'velocityPerWeek', label: 'Verkoopsnelheid' }, { value: 'returnOnStockPct', label: 'Rendement voorraad' }, { value: 'adRoas', label: 'Advertentierendement' }, { value: 'returnRatePct', label: 'Retour % (laag)' },
        ]} />
      </div>
      <DataTable rows={sorted} rowKey={(r) => r.product.id} columns={[
        { key: '#', header: '#', render: (r) => sorted.indexOf(r) + 1 },
        { key: 'p', header: 'Product', render: (r) => <a className="font-medium hover:text-accent" href={'#/producten/' + r.product.id}>{r.product.name}</a> },
        { key: 'tp', header: 'Totale winst', align: 'right', render: (r) => <span className={r.totalProfit >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(r.totalProfit)}</span> },
        { key: 'm', header: 'Marge', align: 'right', render: (r) => fmtPct(r.marginPct) },
        { key: 'pu', header: 'Winst/st.', align: 'right', render: (r) => fmtEur(r.profitPerUnit) },
        { key: 'v', header: 'Per week', align: 'right', render: (r) => fmtNum(r.velocityPerWeek, 1) },
        { key: 'ros', header: 'Rendement voorraad', align: 'right', render: (r) => fmtPct(r.returnOnStockPct, 0) },
        { key: 'roas', header: 'ROAS', align: 'right', hideOnMobile: true, render: (r) => (r.adRoas === null ? '—' : fmtNum(r.adRoas, 2)) },
        { key: 'rr', header: 'Retour', align: 'right', hideOnMobile: true, render: (r) => fmtPct(r.returnRatePct) },
        { key: 'rev', header: 'Omzet', align: 'right', hideOnMobile: true, render: (r) => <span className="text-ink-400">{fmtEur(r.revenueEx)}</span> },
      ]} />
      <p className="text-[11px] text-ink-500 mt-3">Laatste {data.settings.salesLookbackDays} dagen. Totaalscore = 35% rendement op voorraadkapitaal + 25% totale winst + 20% marge + 15% verkoopsnelheid − retourpercentage. Omzet telt bewust niet mee: meer geld gaat naar wat écht rendeert.</p>
    </Card>
  );
}

const DEFAULT_SC: ScenarioInput = { extraStock: 0, pricePct: 0, adMultiplier: 1, volumePct: 0, returnMultiplier: 1, supplierPct: 0 };
const PRESETS: { label: string; sc: Partial<ScenarioInput> }[] = [
  { label: '€500 extra voorraad', sc: { extraStock: 500 } },
  { label: 'Prijs +5%', sc: { pricePct: 5 } },
  { label: 'Advertenties ×2', sc: { adMultiplier: 2 } },
  { label: 'Volume +20%', sc: { volumePct: 20 } },
  { label: 'Retour ×2', sc: { returnMultiplier: 2 } },
  { label: 'Leverancier +10%', sc: { supplierPct: 10 } },
];

function ScenarioTab() {
  const { data, inv } = useStore();
  const [sc, setSc] = useState<ScenarioInput>(DEFAULT_SC);
  const [manual, setManual] = useState<Record<string, number>>({});
  const base = useMemo(() => scenarioBaseline(data, inv, todayISO(), manual), [data, inv, manual]);
  const b0 = runScenario(base, DEFAULT_SC, data);
  const b1 = runScenario(base, sc, data);
  const noSales = base.rows.every((r) => r.histUnits === 0);
  const rowsOut: { label: string; a: number | null; b: number | null; money?: boolean; inv?: boolean }[] = [
    { label: 'Omzet excl. btw / maand', a: b0.revenue, b: b1.revenue, money: true },
    { label: 'Bijdrage na variabele kosten / maand', a: b0.contribution, b: b1.contribution, money: true },
    { label: 'Winst / maand (na vaste kosten)', a: b0.profit, b: b1.profit, money: true },
    { label: 'Cashflow eerste maand', a: b0.monthlyCash, b: b1.monthlyCash, money: true },
    { label: 'Voorraadwaarde', a: b0.stockValue, b: b1.stockValue, money: true },
    { label: 'Voorraad in dagen verkoop', a: b0.stockDays, b: b1.stockDays },
    { label: 'Break-even omzet / maand', a: b0.breakEvenRevenue, b: b1.breakEvenRevenue, money: true, inv: true },
    { label: 'Break-even eenheden / maand', a: b0.breakEvenUnits, b: b1.breakEvenUnits, inv: true },
  ];
  const slider = (key: keyof ScenarioInput, label: string, min: number, max: number, step: number, fmt: (v: number) => string) => (
    <div>
      <div className="flex justify-between text-xs mb-1"><span className="text-ink-600 dark:text-ink-300">{label}</span><b className="tabular-nums">{fmt(sc[key])}</b></div>
      <input type="range" min={min} max={max} step={step} value={sc[key]} onChange={(e) => setSc({ ...sc, [key]: +e.target.value })} className="w-full accent-[#0071e3]" />
    </div>
  );
  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <Card className="lg:col-span-2 space-y-4">
        <SectionTitle title="Wat als…?" subtitle="Combineer vrij; alle waarden per maand" />
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => <Button key={p.label} size="sm" onClick={() => setSc({ ...DEFAULT_SC, ...p.sc })}>{p.label}</Button>)}
          <Button size="sm" variant="ghost" onClick={() => setSc(DEFAULT_SC)}>Reset</Button>
        </div>
        {slider('extraStock', 'Extra voorraad kopen', 0, 3000, 50, fmtEur)}
        {slider('pricePct', 'Verkoopprijs', -20, 20, 1, (v) => `${v > 0 ? '+' : ''}${v}%`)}
        {slider('adMultiplier', 'Advertentiebudget', 0, 3, 0.25, (v) => `×${fmtNum(v)}`)}
        {slider('volumePct', 'Verkoopvolume', -50, 100, 5, (v) => `${v > 0 ? '+' : ''}${v}%`)}
        {slider('returnMultiplier', 'Retourpercentage', 0, 3, 0.25, (v) => `×${fmtNum(v)}`)}
        {slider('supplierPct', 'Inkoopprijs leverancier', -20, 30, 1, (v) => `${v > 0 ? '+' : ''}${v}%`)}
        {noSales && (
          <div className="space-y-2">
            <Callout tone="warn">Nog geen verkoopdata: vul een verwacht volume per maand in om het scenario te berekenen.</Callout>
            {base.rows.map((r) => <Field key={r.product.id} label={`${r.product.name} — st./maand`}><NumInput value={manual[r.product.id] ?? 0} onChange={(v) => setManual({ ...manual, [r.product.id]: v })} /></Field>)}
          </div>
        )}
      </Card>
      <Card className="lg:col-span-3">
        <SectionTitle title="Effect" subtitle={`Basis: gemiddelde van de laatste ${base.effDays} dagen, omgerekend naar 30 dagen`} />
        <table className="w-full text-sm">
          <thead><tr className="text-[11px] uppercase text-ink-500 border-b border-ink-200 dark:border-ink-700"><th className="text-left py-2">Grootheid</th><th className="text-right py-2">Nu</th><th className="text-right py-2">Scenario</th><th className="text-right py-2">Verschil</th></tr></thead>
          <tbody>
            {rowsOut.map((r) => {
              const d = r.a !== null && r.b !== null ? r.b - r.a : null;
              const good = d === null ? null : r.inv ? d < 0 : d > 0;
              const f = (v: number | null) => (v === null ? '—' : r.money ? fmtEur(v) : fmtNum(v, 0));
              return (
                <tr key={r.label} className="border-b border-ink-100 dark:border-ink-800">
                  <td className="py-2.5">{r.label}</td>
                  <td className="py-2.5 text-right tabular-nums">{f(r.a)}</td>
                  <td className="py-2.5 text-right tabular-nums font-medium">{f(r.b)}</td>
                  <td className={cx('py-2.5 text-right tabular-nums', d !== null && Math.abs(d) > 0.005 && (good ? 'text-pos' : 'text-neg'))}>{d === null ? '—' : (d > 0 ? '+' : '') + (r.money ? fmtEur(d) : fmtNum(d, 0))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-4 text-[11px] text-ink-500 space-y-1">
          <p><b>Aannames:</b> prijswijzigingen veranderen het volume niet (geen elasticiteit), tenzij je het volume ook aanpast. Meer advertentiebudget levert niet automatisch meer verkopen op — combineer met een volumestijging om dat te simuleren. Extra voorraad is een cashuitgave, geen kost. Vaste kosten = gemiddelde algemene, marketing- en bol-kosten.</p>
          <p>Leverancierprijs beïnvloedt de kostprijs van toekomstige verkopen; bestaande voorraad wordt niet geherwaardeerd.</p>
        </div>
        
      </Card>
      
    </div>
  );
}
