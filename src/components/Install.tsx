import { useEffect, useState } from 'react';
import { Share, PlusSquare, Smartphone, MoreVertical, Download, AlertTriangle, X } from 'lucide-react';
import { Button, Callout, Modal, cx } from './ui';

export type Platform = 'ios' | 'android' | 'desktop';

export function detectPlatform(): Platform {
  const ua = navigator.userAgent || '';
  const iPadOS = navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || iPadOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/** true wanneer de app vanaf het beginscherm draait (eigen, afgeschermde opslag). */
export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

let deferredPrompt: any = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });
}

export function useInstallState() {
  const [standalone, setStandalone] = useState(isStandalone);
  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const h = () => setStandalone(isStandalone());
    mq.addEventListener?.('change', h);
    return () => mq.removeEventListener?.('change', h);
  }, []);
  return { standalone, platform: detectPlatform() };
}

function Step({ n, icon, children }: { n: number; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 items-start">
      <span className="h-7 w-7 shrink-0 rounded-full bg-brand text-white text-sm font-semibold flex items-center justify-center">{n}</span>
      <span className="text-sm pt-1 flex-1">{children}{icon && <span className="inline-flex align-middle ml-1.5 text-accent">{icon}</span>}</span>
    </li>
  );
}

export function InstallSteps({ platform }: { platform: Platform }) {
  const [canPrompt, setCanPrompt] = useState(!!deferredPrompt);
  useEffect(() => {
    const t = setInterval(() => setCanPrompt(!!deferredPrompt), 1000);
    return () => clearInterval(t);
  }, []);
  if (platform === 'ios')
    return (
      <ol className="space-y-3">
        <Step n={1}>Open deze pagina in <b>Safari</b>.</Step>
        <Step n={2} icon={<Share size={17} />}>Tik op het <b>deelicoon</b> (in nieuwere iOS-versies eerst op <b>•••</b>, dan <b>Deel</b>).</Step>
        <Step n={3} icon={<PlusSquare size={17} />}>Kies <b>Zet op beginscherm</b> en tik op <b>Voeg toe</b>.</Step>
        <Step n={4}>Open SELLER OS voortaan via het <b>icoon op je beginscherm</b>, niet via Safari.</Step>
      </ol>
    );
  if (platform === 'android')
    return (
      <div className="space-y-3">
        {canPrompt && (
          <Button variant="primary" onClick={async () => { deferredPrompt?.prompt(); await deferredPrompt?.userChoice; deferredPrompt = null; setCanPrompt(false); }}>
            <Download size={15} />App installeren
          </Button>
        )}
        <ol className="space-y-3">
          <Step n={1}>Open deze pagina in <b>Chrome</b>.</Step>
          <Step n={2} icon={<MoreVertical size={17} />}>Tik rechtsboven op het <b>menu</b>.</Step>
          <Step n={3}>Kies <b>App installeren</b> of <b>Toevoegen aan startscherm</b>.</Step>
          <Step n={4}>Open SELLER OS voortaan via het <b>icoon op je startscherm</b>.</Step>
        </ol>
      </div>
    );
  return (
    <ol className="space-y-3">
      <Step n={1} icon={<Smartphone size={17} />}>SELLER OS is gemaakt als <b>mobiele web-app</b>. Open dit adres op je <b>smartphone</b>.</Step>
      <Step n={2}>Zet de app op je beginscherm (iPhone: Safari › delen › <b>Zet op beginscherm</b>; Android: Chrome › menu › <b>App installeren</b>).</Step>
      <Step n={3}>Gebruik je toch een computer? Maak dan regelmatig een <b>JSON-back-up</b> (Instellingen) — je gegevens staan alleen in deze browser.</Step>
    </ol>
  );
}

export function StorageExplainer() {
  return (
    <div className="space-y-2 text-[13px] text-ink-600 dark:text-ink-300">
      <p><b>Waar staan mijn gegevens?</b> Alleen lokaal op dit toestel — er is geen server en geen account.</p>
      <ul className="list-disc ml-5 space-y-1">
        <li><b>Via het beginscherm (aanbevolen):</b> de app heeft een eigen, afgeschermde opslag. Browsergeschiedenis wissen in Safari raakt deze gegevens normaal niet.</li>
        <li><b>In de browser:</b> "Wis geschiedenis en websitedata", "Verwijder alle websitedata", een privévenster of opruim-apps wissen al je gegevens. Safari kan websitedata ook automatisch verwijderen als je de site 7 dagen niet gebruikt.</li>
        <li><b>Let op:</b> het app-icoon van je beginscherm verwijderen = de gegevens van de app verwijderen. Gegevens gaan ook niet automatisch mee naar een nieuwe telefoon.</li>
        <li>Gegevens in Safari en in de beginscherm-app zijn <b>gescheiden</b>. Ben je in Safari begonnen? Maak daar een back-up en zet ze terug in de app.</li>
      </ul>
      <p>Maak daarom regelmatig een <b>JSON-back-up</b> (Instellingen) en bewaar die in iCloud Drive of Bestanden.</p>
    </div>
  );
}

export function InstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { platform } = useInstallState();
  return (
    <Modal open={open} onClose={onClose} title="SELLER OS installeren">
      <div className="space-y-5 pb-2">
        <InstallSteps platform={platform} />
        <div className="rounded-2xl bg-ink-50 dark:bg-ink-800 p-4"><StorageExplainer /></div>
      </div>
    </Modal>
  );
}

/** Balk bovenaan wanneer de app in een gewone browser draait. */
export function BrowserModeBanner() {
  const { standalone, platform } = useInstallState();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(() => sessionStorageGet('seller-os:hide-install') === '1');
  if (standalone || hidden) return null;
  return (
    <>
      <div className={cx('mb-4 rounded-2xl border px-4 py-3 text-sm flex gap-3 items-start no-print', 'bg-warn-100 border-warn/25 dark:bg-warn/10')}>
        <AlertTriangle size={18} className="text-warn shrink-0 mt-0.5" />
        <div className="flex-1">
          <div className="font-medium">{platform === 'desktop' ? 'SELLER OS is een mobiele web-app' : 'Je gebruikt SELLER OS in de browser'}</div>
          <div className="text-[13px] text-ink-600 dark:text-ink-300">
            Je gegevens staan alleen in deze browser en verdwijnen als je je browsergegevens wist.{' '}
            {platform === 'desktop' ? 'Gebruik de app bij voorkeur op je smartphone, via het beginscherm.' : 'Zet de app op je beginscherm voor een eigen, veilige opslag.'}
          </div>
          <button className="text-accent font-medium text-[13px] mt-1" onClick={() => setOpen(true)}>Hoe installeren? ›</button>
        </div>
        <button className="p-1 rounded-full hover:bg-black/5" aria-label="Verbergen" onClick={() => { sessionStorageSet('seller-os:hide-install', '1'); setHidden(true); }}><X size={14} /></button>
      </div>
      <InstallModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Blok voor de onboarding: eerst installeren, dan pas gegevens invoeren. */
export function OnboardingInstallNotice() {
  const { standalone, platform } = useInstallState();
  if (standalone) return null;
  return (
    <Callout tone="warn" title={platform === 'desktop' ? 'Gebruik SELLER OS op je smartphone' : 'Installeer eerst op je beginscherm'}>
      <div className="space-y-3 mt-2">
        <p>SELLER OS is een mobiele web-app. Je gegevens worden lokaal bewaard. Start je in de browser, dan staan ze in de browser — en verdwijnen ze als je je browsergegevens wist. Gegevens in de browser en in de beginscherm-app zijn bovendien gescheiden.</p>
        <InstallSteps platform={platform} />
      </div>
    </Callout>
  );
}

// sessionStorage kan in sommige contexten fouten geven
function sessionStorageGet(k: string) {
  try { return sessionStorage.getItem(k); } catch { return null; }
}
function sessionStorageSet(k: string, v: string) {
  try { sessionStorage.setItem(k, v); } catch { /* negeren */ }
}
