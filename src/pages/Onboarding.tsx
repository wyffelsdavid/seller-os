import { useState } from 'react';
import { ArrowRight, ArrowLeft, Check, Upload } from 'lucide-react';
import { useStore, validateBackup, migrate } from '../lib/store';
import { Button, Callout, Field, Input, NumInput, Select, cx, useUi } from '../components/ui';
import { VAT_REGIMES } from './Settings';
import type { Settings, VatRegime, Valuation } from '../lib/types';
import { newCashTx } from '../lib/defaults';
import { buildDemo } from '../lib/demo';
import { todayISO } from '../lib/util';
import { OnboardingInstallNotice } from '../components/Install';

export default function Onboarding() {
  const { data, replaceAll } = useStore();
  const { toast } = useUi();
  const [step, setStep] = useState(0);
  const [s, setS] = useState<Settings>({ ...data.settings });
  const [capital, setCapital] = useState(1000);
  const [demo, setDemo] = useState<boolean | null>(null);
  const set = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }));

  const finish = () => {
    let d = { ...data, settings: { ...s, onboarded: true } };
    if (capital > 0) d = { ...d, cash: [...d.cash, newCashTx({ type: 'capital', amount: capital, date: s.startDate, note: 'Startkapitaal' })] };
    if (demo) d = buildDemo({ ...d, cash: d.cash.filter((c) => c.type !== 'capital') });
    replaceAll(d);
  };
  const restore = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text());
      const err = validateBackup(raw);
      if (err) return toast(err, 'neg');
      const m = migrate(raw);
      m.settings.onboarded = true;
      replaceAll(m);
    } catch {
      toast('Ongeldig bestand', 'neg');
    }
  };

  const steps = ['Welkom', 'Onderneming', 'Btw', 'Methode', 'Start'];
  const canNext = step !== 2 || s.vatRegime !== null;

  return (
    <div className="min-h-screen bg-[#f5f5f7] dark:bg-ink-950 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <div className="flex items-center gap-2.5 mb-6 justify-center">
          <div className="h-10 w-10 rounded-xl bg-brand flex items-center justify-center text-white font-bold">OS</div>
          <div><div className="font-semibold tracking-tight text-lg leading-tight">SELLER OS</div><div className="text-xs text-ink-500">Bol Business Manager</div></div>
        </div>
        <div className="flex justify-center gap-1.5 mb-6">{steps.map((l, i) => <div key={l} className={cx('h-1.5 rounded-full transition-all', i === step ? 'w-8 bg-accent' : i < step ? 'w-4 bg-accent/50' : 'w-4 bg-ink-200 dark:bg-ink-700')} />)}</div>
        <div className="rounded-3xl bg-white dark:bg-ink-900 shadow-card border border-ink-200/70 dark:border-ink-800 p-6 sm:p-8">
          {step === 0 && (
            <div className="space-y-4">
              <h1 className="text-3xl font-semibold tracking-tight">Je financiële cockpit voor bol.com.</h1>
              <p className="text-ink-500">Voorraad, verkopen, kosten, advertenties, cash en herinvesteringsadvies — op basis van correcte cijfers. Een mobiele web-app: alles wordt lokaal op je toestel bewaard, zonder server, account of abonnement.</p>
              <ul className="text-sm space-y-1.5">
                {['Omzet ≠ winst, btw ≠ omzet, voorraad ≠ kost', 'Elke berekening is klikbaar en controleerbaar', 'Werkelijke, geschatte en geprojecteerde cijfers apart aangeduid'].map((t) => <li key={t} className="flex gap-2"><Check size={16} className="text-pos mt-0.5" />{t}</li>)}
              </ul>
              <OnboardingInstallNotice />
              <label className="inline-flex items-center gap-1.5 text-sm text-accent cursor-pointer"><Upload size={14} />Of zet een bestaande back-up terug<input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} /></label>
            </div>
          )}
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Je onderneming</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Naam onderneming"><Input value={s.businessName} onChange={(e) => set({ businessName: e.target.value })} autoFocus /></Field>
                <Field label="Ondernemingsnummer (optioneel)"><Input value={s.enterpriseNumber} onChange={(e) => set({ enterpriseNumber: e.target.value })} /></Field>
                <Field label="Land"><Input value={s.country} onChange={(e) => set({ country: e.target.value })} /></Field>
                <Field label="Valuta"><Input value="EUR" disabled /></Field>
                <Field label="Verkoopkanaal"><Input value={s.salesChannel} onChange={(e) => set({ salesChannel: e.target.value })} /></Field>
                <Field label="Fulfilment"><Select value={s.fulfilment} onChange={(e) => set({ fulfilment: e.target.value as any })}><option value="lvb">Logistiek via bol (LVB)</option><option value="own">Eigen verzending</option></Select></Field>
                <Field label="Startkapitaal"><NumInput value={capital} onChange={setCapital} suffix="€" /></Field>
                <Field label="Startdatum"><Input type="date" value={s.startDate} onChange={(e) => set({ startDate: e.target.value || todayISO() })} /></Field>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Btw-status</h2>
              <p className="text-sm text-ink-500">Kies zelf je regime. De app past niets automatisch toe.</p>
              <div className="space-y-2">
                {VAT_REGIMES.map((r) => (
                  <button key={r.v} onClick={() => set({ vatRegime: r.v as VatRegime })} className={cx('w-full text-left rounded-2xl border p-4 transition', s.vatRegime === r.v ? 'border-accent ring-2 ring-accent/30' : 'border-ink-200 dark:border-ink-700')}>
                    <div className="text-sm font-medium">{r.l}</div>
                    <div className="text-xs text-ink-500">{r.d}</div>
                  </button>
                ))}
              </div>
              <Callout tone="warn">Dit heeft fiscale gevolgen voor al je berekeningen. Controleer je situatie met je boekhouder. Je kan dit later wijzigen in Instellingen.</Callout>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Voorraadwaardering</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {([['FIFO', 'FIFO', 'Eerst ingekocht = eerst verkocht. Kostprijs volgt de oudste batch.'], ['WAC', 'Gewogen gemiddelde', 'Elke verkoop krijgt de gemiddelde kostprijs van de voorraad.']] as [Valuation, string, string][]).map(([v, l, d]) => (
                  <button key={v} onClick={() => set({ valuationMethod: v })} className={cx('text-left rounded-2xl border p-4', s.valuationMethod === v ? 'border-accent ring-2 ring-accent/30' : 'border-ink-200 dark:border-ink-700')}>
                    <div className="text-sm font-medium">{l}</div><div className="text-xs text-ink-500">{d}</div>
                  </button>
                ))}
              </div>
              <p className="text-xs text-ink-500">De gekozen methode wordt consequent toegepast. Aangekochte voorraad blijft een actief tot ze verkocht wordt.</p>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Hoe wil je starten?</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <button onClick={() => setDemo(false)} className={cx('text-left rounded-2xl border p-4', demo === false ? 'border-accent ring-2 ring-accent/30' : 'border-ink-200 dark:border-ink-700')}>
                  <div className="text-sm font-medium">Leeg beginnen</div><div className="text-xs text-ink-500">Ik voer mijn eigen producten en aankopen in.</div>
                </button>
                <button onClick={() => setDemo(true)} className={cx('text-left rounded-2xl border p-4', demo === true ? 'border-accent ring-2 ring-accent/30' : 'border-ink-200 dark:border-ink-700')}>
                  <div className="text-sm font-medium">Demomodus</div><div className="text-xs text-ink-500">Hydratatievest, soft flasks, LED-harnas, smartphonehouder + voorbeeldverkopen. Later met één klik te verwijderen.</div>
                </button>
              </div>
              {demo && <Callout tone="info">Alle demobedragen zijn fictieve testwaarden — geen bevestigde leveranciersprijzen, verkoopprijzen of bol-tarieven.</Callout>}
            </div>
          )}
          <div className="flex justify-between mt-8">
            {step > 0 ? <Button onClick={() => setStep(step - 1)}><ArrowLeft size={15} />Terug</Button> : <span />}
            {step < 4 ? <Button variant="primary" disabled={!canNext} onClick={() => setStep(step + 1)}>{step === 0 ? 'Beginnen' : 'Volgende'}<ArrowRight size={15} /></Button> : <Button variant="primary" disabled={demo === null} onClick={finish}>Naar mijn dashboard<ArrowRight size={15} /></Button>}
          </div>
        </div>
      </div>
    </div>
  );
}
