import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, Info, Search, X, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { DataStatus, Trace } from '../lib/types';
import { fmtEur, fmtNum, parseNumber } from '../lib/util';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------------- Layout-primitieven ----------------
export function Card({ children, className, pad = true, onClick }: { children: ReactNode; className?: string; pad?: boolean; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-2xl bg-white dark:bg-ink-900 border border-ink-200/70 dark:border-ink-700/60 shadow-card', pad && 'p-5', onClick && 'cursor-pointer hover:border-accent/40 transition', className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-3">
      <div>
        <h3 className="text-[15px] font-semibold tracking-tight text-ink-900 dark:text-white">{title}</h3>
        {subtitle && <p className="text-xs text-ink-500 mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-2xl sm:text-[32px] font-semibold tracking-tight text-ink-900 dark:text-white leading-tight">{title}</h1>
        {subtitle && <p className="text-sm text-ink-500 mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </div>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'brand';
export function Button({ children, variant = 'secondary', size = 'md', className, ...rest }: { children: ReactNode; variant?: BtnVariant; size?: 'sm' | 'md' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-accent text-white hover:bg-accent-600 disabled:bg-ink-300',
    brand: 'bg-brand text-white hover:bg-brand-500',
    secondary: 'bg-ink-100 text-ink-900 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-100 dark:hover:bg-ink-700',
    ghost: 'text-accent hover:bg-accent-100/60 dark:hover:bg-ink-800',
    danger: 'bg-neg-100 text-neg hover:bg-neg hover:text-white dark:bg-neg/20',
  };
  return (
    <button {...rest} className={cx('inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap', size === 'sm' ? 'text-xs px-3 py-1.5' : 'text-sm px-4 py-2', v[variant], className)}>
      {children}
    </button>
  );
}

// ---------------- Formulieren ----------------
export function Field({ label, hint, children, className, warn }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; warn?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-xs font-medium text-ink-600 dark:text-ink-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-ink-500 mt-1">{hint}</span>}
      {warn && <span className="block text-[11px] text-warn mt-1">{warn}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-800 px-3 py-2 text-sm text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent disabled:opacity-60';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cx(inputCls, props.className)} />;
}

/** Getalinvoer die ook "12,50" accepteert. */
export function NumInput({ value, onChange, step, min, suffix, className, disabled, placeholder }: { value: number; onChange: (v: number) => void; step?: number; min?: number; suffix?: string; className?: string; disabled?: boolean; placeholder?: string }) {
  const [txt, setTxt] = useState(() => (value === 0 ? '' : String(value).replace('.', ',')));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setTxt(value === 0 ? '' : String(Math.round(value * 10000) / 10000).replace('.', ','));
  }, [value]);
  return (
    <div className={cx('relative', className)}>
      <input
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder ?? '0'}
        className={cx(inputCls, suffix && 'pr-9', 'tabular-nums')}
        value={txt}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setTxt(value === 0 ? '' : String(Math.round(value * 10000) / 10000).replace('.', ','));
        }}
        onChange={(e) => {
          setTxt(e.target.value);
          const v = parseNumber(e.target.value);
          let out = v ?? 0;
          if (min !== undefined && out < min) out = min;
          onChange(out);
        }}
        step={step}
      />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400 pointer-events-none">{suffix}</span>}
    </div>
  );
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <select {...props} className={cx(inputCls, 'pr-8 appearance-none bg-[length:12px] bg-no-repeat bg-[right_12px_center]', props.className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5l3 3 3-3' fill='none' stroke='%2386868b' stroke-width='1.5'/%3E%3C/svg%3E\")" }}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer select-none">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cx('mt-0.5 relative inline-flex h-6 w-10 shrink-0 rounded-full transition', checked ? 'bg-pos' : 'bg-ink-300 dark:bg-ink-600')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      <span>
        <span className="block text-sm text-ink-900 dark:text-ink-100">{label}</span>
        {hint && <span className="block text-[11px] text-ink-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex rounded-full bg-ink-100 dark:bg-ink-800 p-0.5 overflow-x-auto max-w-full">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={cx('rounded-full whitespace-nowrap transition', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm', value === o.value ? 'bg-white dark:bg-ink-600 shadow text-ink-900 dark:text-white font-medium' : 'text-ink-500 hover:text-ink-900 dark:hover:text-white')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------- Badges ----------------
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'pos' | 'neg' | 'warn' | 'accent' | 'brand'; className?: string }) {
  const t = {
    neutral: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
    pos: 'bg-pos-100 text-pos dark:bg-pos/15',
    neg: 'bg-neg-100 text-neg dark:bg-neg/15',
    warn: 'bg-warn-100 text-warn dark:bg-warn/15',
    accent: 'bg-accent-100 text-accent dark:bg-accent/15',
    brand: 'bg-brand-100 text-brand dark:bg-brand/30 dark:text-brand-100',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', t, className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: DataStatus | 'mixed' }) {
  if (status === 'actual') return <Badge tone="pos">Werkelijk</Badge>;
  if (status === 'estimated') return <Badge tone="warn">Geschat</Badge>;
  if (status === 'projected') return <Badge tone="accent">Geprojecteerd</Badge>;
  return <Badge tone="warn">Deels geschat</Badge>;
}

export function Money({ v, className, sign = false, colored = false }: { v: number; className?: string; sign?: boolean; colored?: boolean }) {
  return <span className={cx('tabular-nums', colored && (v > 0.005 ? 'text-pos' : v < -0.005 ? 'text-neg' : ''), className)}>{sign && v > 0 ? '+' : ''}{fmtEur(v)}</span>;
}

// ---------------- Modal ----------------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', h);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 no-print">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className={cx('relative w-full bg-white dark:bg-ink-900 rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] flex flex-col', wide === 'xl' ? 'sm:max-w-6xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" aria-label="Sluiten">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 pb-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-6 py-4 border-t border-ink-100 dark:border-ink-800 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------- Bevestiging & toasts ----------------
interface UiCtx {
  confirm: (msg: string, opts?: { title?: string; danger?: boolean; ok?: string }) => Promise<boolean>;
  toast: (msg: string, tone?: 'pos' | 'neg' | 'warn') => void;
  explain: (t: Trace) => void;
}
const Ui = createContext<UiCtx | null>(null);
export const useUi = () => useContext(Ui)!;

export function UiProvider({ children }: { children: ReactNode }) {
  const [conf, setConf] = useState<{ msg: string; title?: string; danger?: boolean; ok?: string; resolve: (v: boolean) => void } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: string }[]>([]);
  const [trace, setTrace] = useState<Trace | null>(null);
  const api = useMemo<UiCtx>(
    () => ({
      confirm: (msg, opts) => new Promise((resolve) => setConf({ msg, ...opts, resolve })),
      toast: (msg, tone = 'pos') => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t, { id, msg, tone }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
      },
      explain: (t) => setTrace(t),
    }),
    [],
  );
  return (
    <Ui.Provider value={api}>
      {children}
      <Modal
        open={!!conf}
        onClose={() => {
          conf?.resolve(false);
          setConf(null);
        }}
        title={conf?.title ?? 'Bevestigen'}
        footer={
          <>
            <Button onClick={() => { conf?.resolve(false); setConf(null); }}>Annuleren</Button>
            <Button variant={conf?.danger ? 'danger' : 'primary'} onClick={() => { conf?.resolve(true); setConf(null); }}>{conf?.ok ?? 'Bevestigen'}</Button>
          </>
        }
      >
        <p className="text-sm text-ink-600 dark:text-ink-300 whitespace-pre-line">{conf?.msg}</p>
      </Modal>
      <ExplainModal trace={trace} onClose={() => setTrace(null)} />
      <div className="fixed bottom-20 lg:bottom-6 right-4 z-[60] space-y-2 no-print">
        {toasts.map((t) => (
          <div key={t.id} className="flex items-center gap-2 rounded-2xl bg-ink-900 text-white dark:bg-white dark:text-ink-900 px-4 py-3 text-sm shadow-xl">
            {t.tone === 'pos' ? <CheckCircle2 size={16} className="text-pos" /> : t.tone === 'neg' ? <XCircle size={16} className="text-neg" /> : <AlertTriangle size={16} className="text-warn" />}
            {t.msg}
          </div>
        ))}
      </div>
    </Ui.Provider>
  );
}

function ExplainModal({ trace, onClose }: { trace: Trace | null; onClose: () => void }) {
  return (
    <Modal open={!!trace} onClose={onClose} title={trace?.title ?? ''}>
      {trace && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-3xl font-semibold tabular-nums tracking-tight">{fmtEur(trace.value)}</div>
            <StatusBadge status={trace.status} />
          </div>
          <div className="rounded-xl bg-ink-50 dark:bg-ink-800 px-3 py-2 text-xs text-ink-600 dark:text-ink-300">
            <span className="font-medium">Formule:</span> {trace.formula}
          </div>
          <table className="w-full text-sm">
            <tbody>
              {trace.parts.map((p, i) => (
                <tr key={i} className={cx('border-b border-ink-100 dark:border-ink-800 last:border-0', p.sign === '=' && 'font-semibold')}>
                  <td className="py-2 w-6 text-ink-400">{p.sign === '=' ? '=' : p.sign === '-' ? '−' : p.sign === '+' ? '+' : ''}</td>
                  <td className="py-2">{p.label}{p.note && <span className="block text-[11px] text-ink-500">{p.note}</span>}</td>
                  <td className="py-2 text-right tabular-nums">{/eenheden|Orders/.test(p.label) ? fmtNum(p.value, 0) : fmtEur(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {trace.notes?.length ? (
            <ul className="space-y-1">
              {trace.notes.map((n, i) => (
                <li key={i} className="flex gap-2 text-xs text-ink-500"><Info size={14} className="shrink-0 mt-0.5" />{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

// ---------------- KPI ----------------
export function Kpi({ label, value, trace, status, sub, tone, icon, money = true }: { label: string; value: number; trace?: Trace; status?: DataStatus | 'mixed'; sub?: ReactNode; tone?: 'pos' | 'neg' | 'auto'; icon?: ReactNode; money?: boolean }) {
  const { explain } = useUi();
  const color = tone === 'auto' ? (value > 0.005 ? 'text-pos' : value < -0.005 ? 'text-neg' : '') : tone === 'pos' ? 'text-pos' : tone === 'neg' ? 'text-neg' : '';
  return (
    <Card className={cx('group relative', trace && 'cursor-pointer hover:border-accent/50 transition')} onClick={trace ? () => explain(trace) : undefined}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-ink-500 flex items-center gap-1.5">{icon}{label}</div>
        {status && <StatusBadge status={status} />}
      </div>
      <div className={cx('mt-2 text-[22px] sm:text-2xl font-semibold tracking-tight tabular-nums', color)}>{money ? fmtEur(value) : fmtNum(value)}</div>
      {sub && <div className="mt-1 text-[11px] text-ink-500">{sub}</div>}
      {trace && <div className="absolute bottom-2 right-3 text-[10px] text-accent opacity-0 group-hover:opacity-100 transition">Berekening ›</div>}
    </Card>
  );
}

// ---------------- Lege staat ----------------
export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-12 px-4">
      {icon && <div className="mb-3 text-ink-300">{icon}</div>}
      <div className="font-medium">{title}</div>
      {text && <p className="text-sm text-ink-500 mt-1 max-w-sm">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Callout({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'bad' | 'good'; children: ReactNode; title?: string }) {
  const t = {
    info: 'bg-accent-100/60 border-accent/20 text-ink-800 dark:bg-accent/10 dark:text-ink-200',
    warn: 'bg-warn-100 border-warn/25 text-ink-800 dark:bg-warn/10 dark:text-ink-200',
    bad: 'bg-neg-100 border-neg/25 text-ink-800 dark:bg-neg/10 dark:text-ink-200',
    good: 'bg-pos-100 border-pos/25 text-ink-800 dark:bg-pos/10 dark:text-ink-200',
  }[tone];
  const Icon = tone === 'bad' ? XCircle : tone === 'warn' ? AlertTriangle : tone === 'good' ? CheckCircle2 : Info;
  const ic = tone === 'bad' ? 'text-neg' : tone === 'warn' ? 'text-warn' : tone === 'good' ? 'text-pos' : 'text-accent';
  return (
    <div className={cx('rounded-2xl border px-4 py-3 text-sm flex gap-3', t)}>
      <Icon size={18} className={cx('shrink-0 mt-0.5', ic)} />
      <div>
        {title && <div className="font-medium mb-0.5">{title}</div>}
        <div className="text-[13px] leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

// ---------------- Datatabel (zoeken, sorteren, selectie, bulkacties) ----------------
export interface Column<T> {
  key: string;
  header: string;
  render: (r: T) => ReactNode;
  sort?: (r: T) => number | string;
  align?: 'right' | 'left' | 'center';
  className?: string;
  hideOnMobile?: boolean;
}

export function DataTable<T>({ rows, columns, rowKey, search, onRowClick, bulk, empty, initialSort, toolbar, pageSize = 50 }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string;
  search?: (r: T) => string;
  onRowClick?: (r: T) => void;
  bulk?: (selected: T[], clear: () => void) => ReactNode;
  empty?: ReactNode;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  toolbar?: ReactNode;
  pageSize?: number;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(initialSort ?? null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(pageSize);
  const filtered = useMemo(() => {
    let r = rows;
    if (q && search) {
      const qq = q.toLowerCase();
      r = r.filter((x) => search(x).toLowerCase().includes(qq));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sort) {
        const f = col.sort;
        r = [...r].sort((a, b) => {
          const va = f(a), vb = f(b);
          const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'nl');
          return sort.dir === 'asc' ? c : -c;
        });
      }
    }
    return r;
  }, [rows, q, sort, columns, search]);
  const selected = filtered.filter((r) => sel.has(rowKey(r)));
  const allSel = filtered.length > 0 && selected.length === filtered.length;
  return (
    <div>
      {(search || toolbar || (bulk && selected.length > 0)) && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {search && (
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoeken…" className={cx(inputCls, 'pl-9 rounded-full')} />
            </div>
          )}
          {toolbar}
          {bulk && selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-full bg-accent-100 dark:bg-accent/15 pl-3 pr-1 py-1">
              <span className="text-xs font-medium text-accent">{selected.length} geselecteerd</span>
              {bulk(selected, () => setSel(new Set()))}
            </div>
          )}
        </div>
      )}
      <div className="overflow-x-auto -mx-5 px-5">
        <table className="w-full text-sm min-w-[560px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-ink-500 border-b border-ink-200 dark:border-ink-700">
              {bulk && (
                <th className="py-2 pr-2 w-8">
                  <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(filtered.map(rowKey)))} className="accent-accent" />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} className={cx('py-2 px-2 font-medium select-none', c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.sort && 'cursor-pointer hover:text-ink-900 dark:hover:text-white', c.hideOnMobile && 'hidden md:table-cell')} onClick={() => c.sort && setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}>
                  <span className={cx('inline-flex items-center gap-1', c.align === 'right' && 'flex-row-reverse')}>
                    {c.header}
                    {c.sort && (sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} /> : <ChevronsUpDown size={11} className="opacity-30" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} className={cx('border-b border-ink-100 dark:border-ink-800 last:border-0', onRowClick && 'cursor-pointer hover:bg-ink-50 dark:hover:bg-ink-800/60', sel.has(k) && 'bg-accent-100/40 dark:bg-accent/10')} onClick={() => onRowClick?.(r)}>
                  {bulk && (
                    <td className="py-2.5 pr-2" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="accent-accent" checked={sel.has(k)} onChange={() => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className={cx('py-2.5 px-2 align-middle', c.align === 'right' && 'text-right tabular-nums', c.align === 'center' && 'text-center', c.hideOnMobile && 'hidden md:table-cell', c.className)}>
                      {c.render(r)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (empty ?? <Empty title={q ? 'Geen resultaten' : 'Nog geen gegevens'} />)}
      {filtered.length > limit && (
        <div className="text-center mt-3">
          <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + pageSize)}>Meer tonen ({filtered.length - limit} resterend)</Button>
        </div>
      )}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1 border-b border-ink-200 dark:border-ink-700 mb-5 overflow-x-auto no-print">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={cx('px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition', value === t.value ? 'border-accent text-ink-900 dark:text-white font-medium' : 'border-transparent text-ink-500 hover:text-ink-900 dark:hover:text-white')}>
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-[11px] text-ink-400">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' | 'warn' }) {
  return (
    <div>
      <div className="text-[11px] text-ink-500">{label}</div>
      <div className={cx('text-base font-semibold tabular-nums', tone === 'pos' && 'text-pos', tone === 'neg' && 'text-neg', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="text-[11px] text-ink-500">{sub}</div>}
    </div>
  );
}

export function Row({ label, value, strong, indent, tone, onClick }: { label: ReactNode; value: number; strong?: boolean; indent?: boolean; tone?: 'auto'; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('flex justify-between gap-4 py-1.5 text-sm', strong && 'font-semibold border-t border-ink-200 dark:border-ink-700 mt-1 pt-2', indent && 'pl-4 text-ink-600 dark:text-ink-300', onClick && 'cursor-pointer hover:text-accent')}>
      <span>{label}</span>
      <Money v={value} colored={tone === 'auto'} />
    </div>
  );
}
