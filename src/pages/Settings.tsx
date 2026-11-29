import { useEffect, useMemo, useState } from 'react';
import { Download, Upload, Trash2, Database, FlaskConical, ShieldAlert, FileJson, FileSpreadsheet } from 'lucide-react';
import { useStore, validateBackup, migrate } from '../lib/store';
import { Button, Callout, Card, Field, Input, NumInput, PageHeader, SectionTitle, Select, Toggle, useUi, Segmented, Badge, cx } from '../components/ui';
import type { Settings as S, VatRegime } from '../lib/types';
import { buildDemo, hasDemo, removeDemo } from '../lib/demo';
import { emptyData } from '../lib/defaults';
import { download, todayISO, fmtDate } from '../lib/util';
import { missingData } from '../engine/insights';
import { toCsv } from '../lib/csv';
import { lineCalc, expenseCalc, batchCalc } from '../engine/core';
import { categoryLabel } from '../lib/defaults';
import { cashLedger } from '../engine/finance';
import { InstallSteps, StorageExplainer, useInstallState } from '../components/Install';

export const VAT_REGIMES: { v: VatRegime; l: string; d: string }[] = [
  { v: 'normal', l: 'Btw-plichtig (normale regeling)', d: 'Je rekent btw aan op verkopen en mag btw op aankopen aftrekken.' },
  { v: 'small_business', l: 'Vrijstellingsregeling kleine ondernemingen', d: 'Geen btw op verkopen; btw op aankopen is niet aftrekbaar en dus een kost.' },
  { v: 'not_registered', l: 'Nog niet voor btw geregistreerd', d: 'Gelijk behandeld als vrijstelling: geen btw op verkopen, geen aftrek.' },
];

export default function SettingsPage() {
  const { data, inv, update, replaceAll } = useStore();
  const { confirm, toast } = useUi();
  const s = data.settings;
  const set = (patch: Partial<S>) => update((d) => { Object.assign(d.settings, patch); });
  const [est, setEst] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  useEffect(() => {
    (async () => {
      try {
        const e = await navigator.storage?.estimate?.();
        const persisted = await navigator.storage?.persisted?.();
        setEst({ usage: e?.usage, quota: e?.quota, persisted });
      } catch { /* optioneel */ }
    })();
  }, [data.updatedAt]);
  const missing = useMemo(() => missingData(data, inv), [data, inv]);

  const backup = () => {
    const stamp = new Date().toISOString();
    const out = { ...data, settings: { ...s, lastBackupAt: stamp } };
    download(`seller-os-backup-${todayISO()}.json`, JSON.stringify(out, null, 2), 'application/json');
    set({ lastBackupAt: stamp });
    toast('Back-up gedownload');
  };
  const restore = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text());
      const err = validateBackup(raw);
      if (err) return toast(err, 'neg');
      const m = migrate(raw);
      if (!(await confirm(`Back-up terugzetten?\n\nBestand: ${f.name}\nProducten: ${m.products.length} · Orders: ${m.orders.length} · Aankopen: ${m.batches.length} · Kosten: ${m.expenses.length}\n\nAlle huidige gegevens in deze browser worden vervangen. Maak eerst een back-up als je twijfelt.`, { title: 'Back-up terugzetten', danger: true, ok: 'Vervangen' }))) return;
      replaceAll(m);
      toast('Back-up teruggezet');
    } catch {
      toast('Ongeldig JSON-bestand', 'neg');
    }
  };
  const exportAllCsv = () => {
    const d = s.csvDelimiter;
    const pName = (id: string) => data.products.find((p) => p.id === id)?.name ?? '';
    const parts: [string, string][] = [
      ['verkopen.csv', toCsv(data.orders.flatMap((o) => o.lines.map((l) => ({ o, l, c: lineCalc(l, s) }))), [{ header: 'Order', value: (x) => x.o.orderNumber }, { header: 'Datum', value: (x) => x.o.date }, { header: 'Product', value: (x) => pName(x.l.productId) }, { header: 'Aantal', value: (x) => x.l.qty }, { header: 'Prijs incl', value: (x) => x.l.unitPriceInclVat }, { header: 'Omzet excl', value: (x) => x.c.netRevenueEx }, { header: 'Btw', value: (x) => x.c.outputVat }, { header: 'Kostprijs', value: (x) => inv.lineCogs[x.l.id]?.cost ?? 0 }, { header: 'Commissie', value: (x) => x.c.commissionCost }, { header: 'Logistiek', value: (x) => x.c.logisticsCost }, { header: 'Uitbetaald', value: (x) => x.o.payoutStatus === 'paid' }], d)],
      ['kosten.csv', toCsv(data.expenses, [{ header: 'Datum', value: (e) => e.date }, { header: 'Categorie', value: (e) => categoryLabel(e.category) }, { header: 'Leverancier', value: (e) => e.supplier }, { header: 'Factuur', value: (e) => e.invoiceNo }, { header: 'Excl', value: (e) => e.amountExVat }, { header: 'Btw', value: (e) => expenseCalc(e, s).vat }, { header: 'Incl', value: (e) => expenseCalc(e, s).incl }], d)],
      ['aankopen.csv', toCsv(data.batches, [{ header: 'Datum', value: (b) => b.date }, { header: 'Leverancier', value: (b) => b.supplier }, { header: 'Product', value: (b) => pName(b.productId) }, { header: 'Aantal', value: (b) => b.qty }, { header: 'Kostprijs', value: (b) => batchCalc(b).totalCost }, { header: 'Btw', value: (b) => b.vatAmount + b.importVat }, { header: 'Status', value: (b) => b.status }], d)],
      ['cashflow.csv', toCsv(cashLedger(data), [{ header: 'Datum', value: (e) => e.date }, { header: 'Omschrijving', value: (e) => e.label }, { header: 'Bedrag', value: (e) => e.amount }], d)],
    ];
    parts.forEach(([n, c], i) => setTimeout(() => download(n, c, 'text/csv;charset=utf-8'), i * 300));
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Instellingen" subtitle="Onderneming, btw, boekhoudmethode, adviesparameters en gegevensbeheer." />

      <Card>
        <SectionTitle title="Onderneming" />
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Naam onderneming"><Input value={s.businessName} onChange={(e) => set({ businessName: e.target.value })} /></Field>
          <Field label="Naam van de app" hint="Branding is aanpasbaar"><Input value={s.appName} onChange={(e) => set({ appName: e.target.value })} /></Field>
          <Field label="Ondernemingsnummer"><Input value={s.enterpriseNumber} onChange={(e) => set({ enterpriseNumber: e.target.value })} placeholder="0123.456.789" /></Field>
          <Field label="Land van vestiging"><Input value={s.country} onChange={(e) => set({ country: e.target.value })} /></Field>
          <Field label="Land van verkoop"><Input value={s.salesCountry} onChange={(e) => set({ salesCountry: e.target.value })} /></Field>
          <Field label="Valuta"><Input value="EUR" disabled /></Field>
          <Field label="Verkoopkanaal"><Input value={s.salesChannel} onChange={(e) => set({ salesChannel: e.target.value })} /></Field>
          <Field label="Fulfilment">
            <Select value={s.fulfilment} onChange={(e) => set({ fulfilment: e.target.value as any })}><option value="lvb">Logistiek via bol (LVB)</option><option value="own">Eigen verzending</option></Select>
          </Field>
          <Field label="Startdatum"><Input type="date" value={s.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Btw en fiscale instellingen" subtitle="De app past nooit zelf een regime toe — jij bevestigt." />
        <Callout tone="warn" title="Fiscale gevolgen">Deze instellingen bepalen hoe btw in alle berekeningen verwerkt wordt. De app geeft geen juridisch of fiscaal advies: controleer je btw-regime, verkopen naar het buitenland (o.a. OSS) en intracommunautaire aankopen met je boekhouder.</Callout>
        <div className="grid md:grid-cols-3 gap-3 mt-4">
          {VAT_REGIMES.map((r) => (
            <button key={r.v} onClick={async () => { if (r.v === s.vatRegime) return; if (await confirm(`Btw-regime wijzigen naar "${r.l}"?\n\nAlle omzet-, kost- en btw-berekeningen (ook historische) worden herberekend. Controleer dit met je boekhouder.`, { title: 'Btw-regime bevestigen', ok: 'Bevestigen' })) set({ vatRegime: r.v }); }} className={cx('text-left rounded-2xl border p-4 transition', s.vatRegime === r.v ? 'border-accent ring-2 ring-accent/30 bg-accent-100/40 dark:bg-accent/10' : 'border-ink-200 dark:border-ink-700 hover:border-ink-300')}>
              <div className="text-sm font-medium">{r.l}</div>
              <div className="text-xs text-ink-500 mt-1">{r.d}</div>
            </button>
          ))}
        </div>
        {s.vatRegime === null && <p className="text-xs text-neg mt-2">Nog niet bevestigd.</p>}
        <div className="grid sm:grid-cols-4 gap-3 mt-4">
          <Field label="Btw-nummer"><Input value={s.vatNumber} onChange={(e) => set({ vatNumber: e.target.value })} placeholder="BE0123456789" /></Field>
          <Field label="Standaardtarief"><NumInput value={s.defaultVatRate} onChange={(v) => set({ defaultVatRate: v })} suffix="%" /></Field>
          <Field label="Beschikbare tarieven" hint="Gescheiden door komma"><Input defaultValue={s.vatRates.join(', ')} onBlur={(e) => { const r = e.target.value.split(/[,;\s]+/).map(Number).filter((x) => Number.isFinite(x) && x >= 0); if (r.length) set({ vatRates: [...new Set(r)] }); }} /></Field>
          <Field label="Btw op bol-facturen" hint="commissie, logistiek, advertenties"><NumInput value={s.feeVatRate} onChange={(v) => set({ feeVatRate: v })} suffix="%" /></Field>
          <Field label="Commissie berekend op" hint="Controleer je bol-tarievenoverzicht">
            <Select value={s.commissionBase} onChange={(e) => set({ commissionBase: e.target.value as any })}><option value="incl">Verkoopprijs incl. btw</option><option value="ex">Verkoopprijs excl. btw</option></Select>
          </Field>
        </div>
        <p className="text-[11px] text-ink-500 mt-3">Aankopen binnen België, binnen de EU en import van buiten de EU registreer je per aankoop (herkomst, btw, invoer-btw, douanerechten en aftrekbaarheid).</p>
      </Card>

      <Card>
        <SectionTitle title="Boekhoudkundige methode" />
        <div className="flex flex-wrap items-center gap-3">
          <Segmented value={s.valuationMethod} onChange={async (v) => { if (await confirm(`Voorraadwaardering wijzigen naar ${v === 'FIFO' ? 'FIFO' : 'gewogen gemiddelde kostprijs'}?\n\nDe methode wordt consequent op alle (ook historische) verkopen toegepast — kostprijs en resultaten worden herberekend.`, { ok: 'Wijzigen' })) set({ valuationMethod: v }); }} options={[{ value: 'FIFO', label: 'FIFO' }, { value: 'WAC', label: 'Gewogen gemiddelde' }]} />
          <span className="text-xs text-ink-500">Resultaten op transactiebasis: omzet op verkoopdatum, kosten op factuurdatum, voorraad pas kost bij verkoop.</span>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Advies- en reserveparameters" subtitle="Worden gebruikt door de herinvesteringsadviseur en prognoses" />
        <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <Field label="Belastingreserve" hint="% van positief resultaat"><NumInput value={s.taxReservePct} onChange={(v) => set({ taxReservePct: v })} suffix="%" /></Field>
          <Field label="Sociale bijdragen" hint="configureerbare reservering"><NumInput value={s.socialReservePct} onChange={(v) => set({ socialReservePct: v })} suffix="%" /></Field>
          <Field label="Minimale cashreserve"><NumInput value={s.minCashReserve} onChange={(v) => set({ minCashReserve: v })} suffix="€" /></Field>
          <Field label="Buffer in maanden vaste kosten"><NumInput value={s.cashReserveMonths} onChange={(v) => set({ cashReserveMonths: v })} /></Field>
          <Field label="Veiligheidsvoorraad"><NumInput value={s.safetyDays} onChange={(v) => set({ safetyDays: Math.round(v) })} suffix="dagen" /></Field>
          <Field label="Bestelling dekt (na levertermijn)"><NumInput value={s.coverDays} onChange={(v) => set({ coverDays: Math.round(v) })} suffix="dagen" /></Field>
          <Field label="Verkoopsnelheid over"><NumInput value={s.salesLookbackDays} onChange={(v) => set({ salesLookbackDays: Math.max(7, Math.round(v)) })} suffix="dagen" /></Field>
          <Field label="Standaard levertermijn"><NumInput value={s.defaultLeadTimeDays} onChange={(v) => set({ defaultLeadTimeDays: Math.round(v) })} suffix="dagen" /></Field>
          <Field label="Bol-uitbetaling na"><NumInput value={s.payoutDelayDays} onChange={(v) => set({ payoutDelayDays: Math.round(v) })} suffix="dagen" /></Field>
          <Field label="Facturen betaald binnen"><NumInput value={s.payablesDueDays} onChange={(v) => set({ payablesDueDays: Math.round(v) })} suffix="dagen" /></Field>
          <Field label="Drempel uitbetaling eigenaar"><NumInput value={s.ownerPayoutThreshold} onChange={(v) => set({ ownerPayoutThreshold: v })} suffix="€" /></Field>
          <Field label="Max. aandeel naar voorraad"><NumInput value={s.maxStockShare} onChange={(v) => set({ maxStockShare: Math.min(100, v) })} suffix="%" /></Field>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Weergave" />
        <div className="flex flex-wrap gap-6 items-center">
          <Segmented value={s.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'system', label: 'Systeem' }, { value: 'light', label: 'Licht' }, { value: 'dark', label: 'Donker' }]} />
          <Field label="CSV-scheidingsteken" className="w-56">
            <Select value={s.csvDelimiter} onChange={(e) => set({ csvDelimiter: e.target.value as any })}><option value=";">; en decimale komma (Excel BE/NL)</option><option value=",">, en decimale punt</option></Select>
          </Field>
          <Field label="Back-upherinnering na" className="w-40"><NumInput value={s.backupReminderDays} onChange={(v) => set({ backupReminderDays: Math.max(1, Math.round(v)) })} suffix="dagen" /></Field>
        </div>
      </Card>

      <InstallCard />

      <Card>
        <SectionTitle title="Gegevens & back-ups" subtitle="Alles wordt enkel lokaal op dit toestel bewaard (IndexedDB). Er is geen server." />
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={backup}><FileJson size={15} />Volledige back-up (JSON)</Button>
              <label className="inline-flex items-center gap-1.5 rounded-full text-sm px-4 py-2 bg-ink-100 dark:bg-ink-800 cursor-pointer hover:bg-ink-200 dark:hover:bg-ink-700"><Upload size={15} />Back-up terugzetten<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ''; }} /></label>
              <Button onClick={exportAllCsv}><FileSpreadsheet size={15} />Financiële gegevens (CSV)</Button>
            </div>
            <div className="text-xs text-ink-500 space-y-1">
              <div>Laatste back-up: <b>{s.lastBackupAt ? fmtDate(s.lastBackupAt.slice(0, 10)) : 'nog nooit'}</b></div>
              <div>Laatst gewijzigd: {new Date(data.updatedAt).toLocaleString('nl-BE')}</div>
              {est.usage !== undefined && <div>Gebruikte opslag: {(est.usage / 1024).toFixed(0)} kB {est.persisted ? <Badge tone="pos">blijvende opslag</Badge> : <Badge tone="warn">browser kan opslag wissen bij plaatsgebrek</Badge>}</div>}
            </div>
            <Callout tone="warn">Browsergegevens wissen, een privévenster of een andere browser/computer = andere (lege) opslag. Maak regelmatig een JSON-back-up en bewaar die bv. in iCloud/OneDrive.</Callout>
          </div>
          <div className="space-y-3">
            <div className="rounded-2xl border border-ink-200 dark:border-ink-700 p-4">
              <div className="flex items-center gap-2 font-medium text-sm"><FlaskConical size={16} />Demomodus</div>
              <p className="text-xs text-ink-500 mt-1">Fictieve testproducten, aankopen, verkopen en campagnes. Geen bevestigde leveranciersprijzen of bol-tarieven.</p>
              <div className="flex gap-2 mt-3">
                {hasDemo(data) ? (
                  <Button variant="danger" onClick={async () => { if (await confirm('Alle demogegevens verwijderen? Je eigen gegevens blijven behouden.', { danger: true, ok: 'Verwijderen' })) { replaceAll(removeDemo(data)); toast('Demogegevens verwijderd'); } }}><Trash2 size={14} />Demogegevens verwijderen</Button>
                ) : (
                  <Button onClick={async () => { if (await confirm('Demogegevens toevoegen aan je bestaande gegevens?', { ok: 'Toevoegen' })) { replaceAll(buildDemo(data)); toast('Demogegevens toegevoegd'); } }}><Database size={14} />Demogegevens laden</Button>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-neg/30 p-4">
              <div className="flex items-center gap-2 font-medium text-sm text-neg"><ShieldAlert size={16} />Gevarenzone</div>
              <div className="flex flex-wrap gap-2 mt-3">
                <Button variant="danger" onClick={async () => {
                  if (!(await confirm('ALLE gegevens in deze browser definitief verwijderen?\n\nDit kan niet ongedaan gemaakt worden. Maak eerst een back-up.', { danger: true, ok: 'Alles verwijderen', title: 'Alles verwijderen' }))) return;
                  replaceAll(emptyData());
                  toast('Alle gegevens verwijderd', 'warn');
                }}><Trash2 size={14} />Alle gegevens verwijderen</Button>
                <Button size="sm" onClick={backup}><Download size={13} />Eerst back-up</Button>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Gegevenscontrole" subtitle="Ontbrekende of geschatte gegevens" right={<Badge tone={missing.length ? 'warn' : 'pos'}>{missing.length}</Badge>} />
        {missing.length === 0 ? <p className="text-sm text-ink-500">Alles volledig.</p> : (
          <ul className="divide-y divide-ink-100 dark:divide-ink-800">
            {missing.map((m, i) => (
              <li key={i} className="py-2 flex justify-between gap-3 text-sm">
                <span><Badge tone={m.level === 'bad' ? 'neg' : m.level === 'warn' ? 'warn' : 'neutral'}>{m.area}</Badge> <span className="ml-1">{m.text}</span></span>
                <a href={'#' + m.route} className="text-accent text-xs whitespace-nowrap">Openen ›</a>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-[11px] text-ink-400 text-center pb-4">SELLER OS · lokale web-app · geen bol.com-API-koppeling · geen fiscaal of financieel advies</p>
    </div>
  );
}

function InstallCard() {
  const { standalone, platform } = useInstallState();
  return (
    <Card>
      <SectionTitle title="Installatie & opslag" subtitle="SELLER OS is een mobiele web-app" right={standalone ? <Badge tone="pos">Geïnstalleerd op beginscherm</Badge> : <Badge tone="warn">Draait in de browser</Badge>} />
      <div className="grid md:grid-cols-2 gap-6">
        <StorageExplainer />
        {!standalone && <div><div className="text-sm font-medium mb-3">Installeren</div><InstallSteps platform={platform} /></div>}
      </div>
    </Card>
  );
}
