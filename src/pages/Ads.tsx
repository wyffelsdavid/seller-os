import { useMemo, useState } from 'react';
import { Plus, Trash2, Megaphone, AlertTriangle, Download } from 'lucide-react';
import { useStore } from '../lib/store';
import { usePeriod, PeriodPicker } from '../components/Period';
import { Badge, Button, Card, Callout, DataTable, Field, Input, Kpi, Modal, NumInput, PageHeader, Select, TextArea, Empty, useUi, SectionTitle, Stat } from '../components/ui';
import { campaignMetrics, totalAdStats, AD_RULES, type CampaignMetrics } from '../engine/ads';
import { newCampaign } from '../lib/defaults';
import type { Campaign, AdEntry, Trace } from '../lib/types';
import { fmtDate, fmtEur, fmtNum, fmtPct, todayISO, uid } from '../lib/util';
import { downloadCsv } from '../lib/csv';

const ADVICE_TONE: Record<string, 'pos' | 'neg' | 'warn' | 'accent' | 'neutral'> = {
  'Budget verhogen': 'pos',
  'Budget verlagen': 'warn',
  'Campagne pauzeren': 'neg',
  'Zoekwoorden en biedingen controleren': 'warn',
  'Productpagina verbeteren': 'warn',
  'Verder testen': 'neutral',
};

export default function Ads() {
  const { data, inv } = useStore();
  const { range } = usePeriod();
  const [edit, setEdit] = useState<Campaign | null>(null);
  const tot = useMemo(() => totalAdStats(data, range), [data, range]);
  const rows = useMemo(() => data.campaigns.map((c) => campaignMetrics(c, data, inv, range)), [data, inv, range]);
  const warnCount = rows.reduce((a, r) => a + r.warnings.length, 0);
  const tTrace = (title: string, value: number, formula: string, parts: Trace['parts']): Trace => ({ title, value, formula, parts, status: 'actual' });

  return (
    <div>
      <PageHeader title="Advertenties" subtitle="Sponsored Products en andere campagnes per product. Advertentieomzet is een deel van je totale omzet — ze wordt nooit extra opgeteld." actions={<><PeriodPicker /><Button variant="primary" onClick={() => setEdit(newCampaign())}><Plus size={15} />Campagne</Button></>} />
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
        <Kpi label="Advertentiekosten" value={tot.spend} sub="excl. btw" />
        <Kpi label="Omzet via advertenties" value={tot.adRevenue} sub="zoals gerapporteerd (incl. btw)" />
        <Kpi label="Overige omzet" value={tot.organicRevenue} sub="totale omzet − advertentieomzet" />
        <Kpi label="ROAS" value={tot.roas} money={false} trace={tTrace('ROAS', tot.roas, 'advertentieomzet ÷ advertentiekosten', [{ label: 'Advertentieomzet', value: tot.adRevenue }, { label: 'Advertentiekosten', value: tot.spend }])} sub="omzet per € advertentie" />
        <Kpi label="ACoS %" value={tot.acos} money={false} trace={tTrace('ACoS', tot.acos, 'advertentiekosten ÷ advertentieomzet × 100', [{ label: 'Advertentiekosten', value: tot.spend }, { label: 'Advertentieomzet', value: tot.adRevenue }])} />
        <Kpi label="TACoS %" value={tot.tacos} money={false} trace={tTrace('TACoS', tot.tacos, 'totale advertentiekosten ÷ totale omzet × 100', [{ label: 'Advertentiekosten', value: tot.spend }, { label: 'Totale omzet (incl. btw)', value: tot.totalRevenue }])} />
      </div>
      {warnCount > 0 && (
        <div className="mb-4">
          <Callout tone="warn" title={`${warnCount} waarschuwing(en)`}>
            <ul className="list-disc ml-4">{rows.flatMap((r) => r.warnings.map((w, i) => <li key={r.campaign.id + i}><b>{r.campaign.name}:</b> {w}</li>))}</ul>
          </Callout>
        </div>
      )}
      <Card>
        <DataTable rows={rows} rowKey={(r) => r.campaign.id} onRowClick={(r) => setEdit(r.campaign)} search={(r) => r.campaign.name}
          toolbar={<Button size="sm" onClick={() => downloadCsv('advertenties.csv', rows, [
            { header: 'Campagne', value: (r) => r.campaign.name }, { header: 'Product', value: (r) => data.products.find((p) => p.id === r.campaign.productId)?.name ?? '' }, { header: 'Kosten', value: (r) => r.spend }, { header: 'Impressies', value: (r) => r.impressions },
            { header: 'Klikken', value: (r) => r.clicks }, { header: 'CPC', value: (r) => r.cpc }, { header: 'Bestellingen', value: (r) => r.orders }, { header: 'Omzet', value: (r) => r.revenue }, { header: 'Conversie %', value: (r) => r.conversion },
            { header: 'ROAS', value: (r) => r.roas }, { header: 'ACoS %', value: (r) => r.acos }, { header: 'TACoS %', value: (r) => r.tacos }, { header: 'Break-even ACoS %', value: (r) => r.breakEvenAcos }, { header: 'Advies', value: (r) => r.advice },
          ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>}
          empty={<Empty icon={<Megaphone size={36} />} title="Nog geen campagnes" text="Maak een campagne en registreer per periode kosten, klikken en bestellingen uit je bol-advertentierapport." />}
          columns={[
            { key: 'n', header: 'Campagne', sort: (r) => r.campaign.name, render: (r) => <div><div className="font-medium">{r.campaign.name}{r.campaign.demo && <Badge tone="brand" className="ml-1">Demo</Badge>}</div><div className="text-[11px] text-ink-500">{data.products.find((p) => p.id === r.campaign.productId)?.name ?? 'geen product'}</div></div> },
            { key: 's', header: 'Kosten', align: 'right', sort: (r) => r.spend, render: (r) => fmtEur(r.spend) },
            { key: 'c', header: 'Klikken', align: 'right', hideOnMobile: true, render: (r) => fmtNum(r.clicks, 0) },
            { key: 'cpc', header: 'CPC', align: 'right', hideOnMobile: true, render: (r) => fmtEur(r.cpc) },
            { key: 'o', header: 'Best.', align: 'right', render: (r) => r.orders },
            { key: 'cv', header: 'Conv.', align: 'right', hideOnMobile: true, render: (r) => fmtPct(r.conversion) },
            { key: 'r', header: 'ROAS', align: 'right', sort: (r) => r.roas, render: (r) => <span className={r.breakEvenRoas && r.roas < r.breakEvenRoas ? 'text-neg' : ''}>{fmtNum(r.roas, 2)}</span> },
            { key: 'a', header: 'ACoS', align: 'right', sort: (r) => r.acos, render: (r) => <span className={r.breakEvenAcos !== null && r.acos > r.breakEvenAcos ? 'text-neg font-medium' : ''}>{r.revenue ? fmtPct(r.acos) : '—'}</span> },
            { key: 'be', header: 'Break-even', align: 'right', hideOnMobile: true, render: (r) => (r.breakEvenAcos !== null ? fmtPct(r.breakEvenAcos) : '—') },
            { key: 't', header: 'TACoS', align: 'right', hideOnMobile: true, render: (r) => (r.tacos !== null ? fmtPct(r.tacos) : '—') },
            { key: 'adv', header: 'Advies', render: (r) => <div title={r.reason}><Badge tone={ADVICE_TONE[r.advice]}>{r.advice}</Badge>{r.warnings.length > 0 && <AlertTriangle size={13} className="inline ml-1 text-warn" />}</div> },
          ]} />
        <div className="mt-4 text-[11px] text-ink-500 space-y-1">
          <p><b>Formules:</b> ROAS = advertentieomzet ÷ advertentiekosten · ACoS = advertentiekosten ÷ advertentieomzet × 100 · TACoS = advertentiekosten ÷ totale omzet × 100 · Break-even ACoS = bijdrage vóór advertenties ÷ verkoopprijs incl. btw.</p>
          <p><b>Adviesregels:</b> minder dan {AD_RULES.minClicksForVerdict} klikken → verder testen · ≥{AD_RULES.minClicksForVerdict} klikken zonder bestelling → pauzeren · ACoS boven break-even → budget verlagen · conversie &lt; {AD_RULES.lowConversionPct}% → productpagina verbeteren · ACoS &lt; {AD_RULES.scaleUpAcosFactor * 100}% van break-even → budget verhogen · CTR &lt; {AD_RULES.lowCtrPct}% bij ≥{AD_RULES.minImpressionsForCtr} impressies → zoekwoorden en biedingen controleren.</p>
        </div>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && data.campaigns.some((c) => c.id === edit.id) ? 'Campagne' : 'Nieuwe campagne'} wide>
        {edit && <CampaignEditor initial={edit} metrics={rows.find((r) => r.campaign.id === edit.id)} onDone={() => setEdit(null)} />}
      </Modal>
    </div>
  );
}

function CampaignEditor({ initial, metrics, onDone }: { initial: Campaign; metrics?: CampaignMetrics; onDone: () => void }) {
  const { data, inv, update } = useStore();
  const { confirm, toast } = useUi();
  const [c, setC] = useState<Campaign>(() => structuredClone(initial));
  const exists = data.campaigns.some((x) => x.id === c.id);
  const all = campaignMetrics(c, data, inv);
  const setEntry = (id: string, patch: Partial<AdEntry>) => setC({ ...c, entries: c.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const save = () => {
    if (!c.name.trim()) return toast('Naam is verplicht', 'neg');
    update((d) => { const i = d.campaigns.findIndex((x) => x.id === c.id); if (i >= 0) d.campaigns[i] = c as any; else d.campaigns.push(c as any); });
    toast('Campagne opgeslagen');
    onDone();
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Campagnenaam" className="sm:col-span-2"><Input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus /></Field>
        <Field label="Product">
          <Select value={c.productId ?? ''} onChange={(e) => setC({ ...c, productId: e.target.value || null })}>
            <option value="">— geen —</option>
            {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Startdatum"><Input type="date" value={c.startDate} onChange={(e) => setC({ ...c, startDate: e.target.value })} /></Field>
        <Field label="Einddatum"><Input type="date" value={c.endDate ?? ''} onChange={(e) => setC({ ...c, endDate: e.target.value || null })} /></Field>
        <Field label="Status"><Select value={c.status} onChange={(e) => setC({ ...c, status: e.target.value as any })}><option value="active">Actief</option><option value="paused">Gepauzeerd</option><option value="ended">Beëindigd</option></Select></Field>
        <Field label="Dagbudget"><NumInput value={c.dailyBudget} onChange={(v) => setC({ ...c, dailyBudget: v })} suffix="€" /></Field>
        <Field label="Totaal budget"><NumInput value={c.totalBudget} onChange={(v) => setC({ ...c, totalBudget: v })} suffix="€" /></Field>
      </div>

      <div>
        <SectionTitle title="Resultaten per periode" subtitle="Neem de cijfers over uit je bol-advertentierapport (bv. per week). Kosten excl. btw, omzet zoals bol rapporteert." right={<Button size="sm" onClick={() => setC({ ...c, entries: [...c.entries, { id: uid(), date: todayISO(), spend: 0, impressions: 0, clicks: 0, orders: 0, revenue: 0 }] })}><Plus size={13} />Periode</Button>} />
        {c.entries.length === 0 ? <p className="text-sm text-ink-500">Nog geen resultaten.</p> : (
          <div className="space-y-2">
            <div className="hidden sm:grid grid-cols-7 gap-2 text-[11px] text-ink-500 px-1"><span>Datum</span><span>Kosten</span><span>Impressies</span><span>Klikken</span><span>Bestellingen</span><span>Omzet</span><span /></div>
            {[...c.entries].sort((a, b) => b.date.localeCompare(a.date)).map((e) => (
              <div key={e.id} className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                <Input type="date" value={e.date} onChange={(ev) => setEntry(e.id, { date: ev.target.value })} />
                <NumInput value={e.spend} onChange={(v) => setEntry(e.id, { spend: v })} suffix="€" />
                <NumInput value={e.impressions} onChange={(v) => setEntry(e.id, { impressions: Math.round(v) })} />
                <NumInput value={e.clicks} onChange={(v) => setEntry(e.id, { clicks: Math.round(v) })} />
                <NumInput value={e.orders} onChange={(v) => setEntry(e.id, { orders: Math.round(v) })} />
                <NumInput value={e.revenue} onChange={(v) => setEntry(e.id, { revenue: v })} suffix="€" />
                <button className="text-neg justify-self-start p-2" onClick={() => setC({ ...c, entries: c.entries.filter((x) => x.id !== e.id) })}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-ink-50 dark:bg-ink-800/60 p-4 grid grid-cols-3 sm:grid-cols-6 gap-3">
        <Stat label="Kosten" value={fmtEur(all.spend)} />
        <Stat label="CPC" value={fmtEur(all.cpc)} />
        <Stat label="Conversie" value={fmtPct(all.conversion)} />
        <Stat label="ROAS" value={fmtNum(all.roas, 2)} tone={all.breakEvenRoas && all.roas < all.breakEvenRoas ? 'neg' : undefined} />
        <Stat label="ACoS" value={fmtPct(all.acos)} sub={all.breakEvenAcos !== null ? `break-even ${fmtPct(all.breakEvenAcos)}` : undefined} tone={all.breakEvenAcos !== null && all.acos > all.breakEvenAcos ? 'neg' : undefined} />
        <Stat label="Budget gebruikt" value={all.budgetUsedPct !== null ? fmtPct(all.budgetUsedPct) : '—'} tone={(all.budgetUsedPct ?? 0) > 100 ? 'neg' : undefined} />
      </div>
      <Callout tone={all.advice === 'Budget verhogen' ? 'good' : all.advice === 'Campagne pauzeren' ? 'bad' : all.advice === 'Verder testen' ? 'info' : 'warn'} title={`Advies: ${all.advice}`}>{all.reason}{all.warnings.length > 0 && <ul className="list-disc ml-4 mt-1">{all.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}</Callout>
      
      <Field label="Notities"><TextArea rows={2} value={c.notes} onChange={(e) => setC({ ...c, notes: e.target.value })} /></Field>
      <div className="flex justify-between">
        {exists ? <Button variant="danger" onClick={async () => { if (await confirm('Campagne en alle resultaten verwijderen?', { danger: true })) { update((d) => { d.campaigns = d.campaigns.filter((x) => x.id !== c.id) as any; }); onDone(); } }}><Trash2 size={14} /></Button> : <span />}
        <div className="flex gap-2"><Button onClick={onDone}>Annuleren</Button><Button variant="primary" onClick={save}>Opslaan</Button></div>
      </div>
      
    </div>
  );
}
