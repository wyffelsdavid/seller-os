import { useEffect, useState, type ReactNode } from 'react';
import { LayoutDashboard, Package, Boxes, ShoppingCart, Receipt, Megaphone, Landmark, TrendingUp, FileBarChart, Settings as SettingsIcon, Plus, Moon, Sun, MoreHorizontal, HardDrive, Loader2, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { Button, Modal, cx } from './ui';
import { OrderForm, PurchaseForm, ExpenseForm } from './forms';
import { daysBetween, todayISO } from '../lib/util';
import { BrowserModeBanner } from './Install';

export const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/producten', label: 'Producten', icon: Package },
  { to: '/voorraad', label: 'Voorraad', icon: Boxes },
  { to: '/verkopen', label: 'Verkopen', icon: ShoppingCart },
  { to: '/kosten', label: 'Kosten', icon: Receipt },
  { to: '/advertenties', label: 'Advertenties', icon: Megaphone },
  { to: '/financieel', label: 'Financieel overzicht', icon: Landmark },
  { to: '/herinvesteren', label: 'Herinvesteren', icon: TrendingUp },
  { to: '/rapporten', label: 'Rapporten', icon: FileBarChart },
  { to: '/instellingen', label: 'Instellingen', icon: SettingsIcon },
];

export function useTheme() {
  const { data, update } = useStore();
  const t = data.settings.theme;
  useEffect(() => {
    const apply = () => {
      const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b0c0e' : '#f5f5f7');
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [t]);
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return { toggle: () => update((d) => { d.settings.theme = isDark ? 'light' : 'dark'; }), isDark };
}

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const { data, saving, storageError } = useStore();
  const { toggle, isDark } = useTheme();
  const [quick, setQuick] = useState<null | 'sale' | 'purchase' | 'expense'>(null);
  const [menu, setMenu] = useState(false);
  const [more, setMore] = useState(false);
  const s = data.settings;
  const active = (to: string) => route === to || route.startsWith(to + '/');
  const backupDue = (data.orders.length + data.products.length > 0) && (!s.lastBackupAt || daysBetween(s.lastBackupAt.slice(0, 10), todayISO()) > s.backupReminderDays);
  const [hideBackup, setHideBackup] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.altKey && e.key.toLowerCase() === 'v') setQuick('sale');
      if (e.altKey && e.key.toLowerCase() === 'a') setQuick('purchase');
      if (e.altKey && e.key.toLowerCase() === 'k') setQuick('expense');
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  return (
    <div className="min-h-screen bg-[#f5f5f7] dark:bg-ink-950 text-ink-900 dark:text-ink-100">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col border-r border-ink-200/70 dark:border-ink-800 bg-white/70 dark:bg-ink-900/70 backdrop-blur-xl no-print">
        <div className="px-5 pt-6 pb-5">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-brand flex items-center justify-center text-white font-bold text-sm tracking-tight">OS</div>
            <div>
              <div className="font-semibold tracking-tight leading-tight">{s.appName || 'SELLER OS'}</div>
              <div className="text-[11px] text-ink-500 leading-tight">Bol Business Manager</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-0.5 overflow-y-auto">
          {NAV.map((n) => (
            <a key={n.to} href={'#' + n.to} className={cx('flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition', active(n.to) ? 'bg-brand text-white font-medium shadow-sm' : 'text-ink-600 dark:text-ink-300 hover:bg-ink-100 dark:hover:bg-ink-800')}>
              <n.icon size={17} strokeWidth={active(n.to) ? 2.2 : 1.8} />
              {n.label}
            </a>
          ))}
        </nav>
        <div className="p-4 border-t border-ink-200/70 dark:border-ink-800 text-[11px] text-ink-500 flex items-center justify-between">
          <span className="flex items-center gap-1.5">{saving ? <Loader2 size={13} className="animate-spin" /> : <HardDrive size={13} className="text-pos" />}{saving ? 'Opslaan…' : 'Lokaal opgeslagen'}</span>
          <button onClick={toggle} className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" aria-label="Thema">{isDark ? <Sun size={15} /> : <Moon size={15} />}</button>
        </div>
      </aside>

      <div className="lg:pl-64">
        {/* Topbar */}
        <header className="sticky top-0 z-30 bg-[#f5f5f7]/80 dark:bg-ink-950/80 backdrop-blur-xl border-b border-ink-200/60 dark:border-ink-800/60 no-print">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="h-8 w-8 rounded-lg bg-brand flex items-center justify-center text-white font-bold text-xs">OS</div>
              <span className="font-semibold tracking-tight">{s.appName || 'SELLER OS'}</span>
            </div>
            <div className="hidden lg:block text-sm text-ink-500">{s.businessName || 'Mijn bol-onderneming'}</div>
            <div className="flex items-center gap-2">
              <span className="lg:hidden">{saving ? <Loader2 size={15} className="animate-spin text-ink-400" /> : <HardDrive size={15} className="text-pos" />}</span>
              <button onClick={toggle} className="lg:hidden p-2 rounded-full hover:bg-ink-200/60" aria-label="Thema">{isDark ? <Sun size={16} /> : <Moon size={16} />}</button>
              <div className="relative">
                <Button variant="primary" size="sm" onClick={() => setMenu(!menu)}><Plus size={15} />Snel invoeren</Button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                    <div className="absolute right-0 mt-2 w-56 z-20 rounded-2xl bg-white dark:bg-ink-800 shadow-2xl border border-ink-200 dark:border-ink-700 p-1.5">
                      {[
                        { k: 'sale' as const, l: 'Verkoop', kb: 'Alt+V' },
                        { k: 'purchase' as const, l: 'Aankoop voorraad', kb: 'Alt+A' },
                        { k: 'expense' as const, l: 'Kost', kb: 'Alt+K' },
                      ].map((x) => (
                        <button key={x.k} onClick={() => { setQuick(x.k); setMenu(false); }} className="w-full flex justify-between items-center px-3 py-2 rounded-xl text-sm hover:bg-ink-100 dark:hover:bg-ink-700">
                          {x.l}<span className="text-[10px] text-ink-400">{x.kb}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-12">
          <BrowserModeBanner />
          {storageError && <div className="mb-4 rounded-2xl bg-neg-100 text-neg px-4 py-3 text-sm">{storageError}</div>}
          {s.vatRegime === null && s.onboarded && (
            <div className="mb-4 rounded-2xl bg-warn-100 dark:bg-warn/10 px-4 py-3 text-sm flex flex-wrap justify-between gap-2">
              <span><b>Btw-regime niet bevestigd.</b> Berekeningen gaan voorlopig uit van normale btw-plicht.</span>
              <a href="#/instellingen" className="text-accent font-medium">Bevestigen ›</a>
            </div>
          )}
          {backupDue && !hideBackup && (
            <div className="mb-4 rounded-2xl bg-white dark:bg-ink-900 border border-warn/30 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2 no-print">
              <span>Je gegevens staan enkel op dit toestel. {s.lastBackupAt ? `Laatste back-up: ${s.lastBackupAt.slice(0, 10)}.` : 'Je hebt nog geen back-up gemaakt.'}</span>
              <span className="flex gap-2 items-center">
                <a href="#/instellingen" className="text-accent font-medium">Back-up maken ›</a>
                <button onClick={() => setHideBackup(true)} className="p-1 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800"><X size={14} /></button>
              </span>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Bottom tab bar mobiel */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/85 dark:bg-ink-900/85 backdrop-blur-xl border-t border-ink-200 dark:border-ink-800 pb-[env(safe-area-inset-bottom)] no-print">
        <div className="grid grid-cols-5">
          {[NAV[0], NAV[3], NAV[2], NAV[7]].map((n) => (
            <a key={n.to} href={'#' + n.to} className={cx('flex flex-col items-center gap-0.5 py-2 text-[10px]', active(n.to) ? 'text-brand dark:text-accent-400 font-medium' : 'text-ink-500')}>
              <n.icon size={20} />
              {n.label.split(' ')[0]}
            </a>
          ))}
          <button onClick={() => setMore(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] text-ink-500"><MoreHorizontal size={20} />Meer</button>
        </div>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Menu">
        <div className="grid grid-cols-2 gap-2 pb-2">
          {NAV.map((n) => (
            <button key={n.to} onClick={() => { setMore(false); navigate(n.to); }} className={cx('flex items-center gap-2 rounded-2xl px-3 py-3 text-sm text-left', active(n.to) ? 'bg-brand text-white' : 'bg-ink-100 dark:bg-ink-800')}>
              <n.icon size={17} />{n.label}
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={quick === 'sale'} onClose={() => setQuick(null)} title="Verkoop registreren" wide>
        {quick === 'sale' && <OrderForm onDone={() => setQuick(null)} />}
      </Modal>
      <Modal open={quick === 'purchase'} onClose={() => setQuick(null)} title="Aankoop voorraad" wide>
        {quick === 'purchase' && <PurchaseForm onDone={() => setQuick(null)} />}
      </Modal>
      <Modal open={quick === 'expense'} onClose={() => setQuick(null)} title="Kost registreren" wide>
        {quick === 'expense' && <ExpenseForm onDone={() => setQuick(null)} />}
      </Modal>
    </div>
  );
}
