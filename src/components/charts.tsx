import type { ReactNode } from 'react';
import { fmtEur, fmtEur0 } from '../lib/util';

/** Kleurpalet grafieken — rustig, toegankelijk, werkt in licht en donker. */
export const C = {
  blue: '#0071e3',
  brand: '#3d5afe',
  green: '#1f9d55',
  red: '#d70015',
  orange: '#e08600',
  gray: '#8e8e93',
  teal: '#0f9aa8',
  purple: '#7d5bd6',
};
export const SERIES = [C.blue, C.green, C.orange, C.purple, C.teal, C.red, C.gray, C.brand];

export const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: '#86868b' } } as const;
export const eurTick = (v: number) => (Math.abs(v) >= 1000 ? `€${(v / 1000).toFixed(1).replace('.', ',')}k` : fmtEur0(v));

export function ChartTooltip({ active, payload, label, labelFmt }: { active?: boolean; payload?: any[]; label?: any; labelFmt?: (l: any) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-white/95 dark:bg-ink-800/95 backdrop-blur shadow-xl border border-ink-200 dark:border-ink-700 px-3 py-2 text-xs">
      {label !== undefined && <div className="font-medium mb-1">{labelFmt ? labelFmt(label) : label}</div>}
      {payload.map((p: any) => (
        <div key={p.dataKey ?? p.name} className="flex items-center gap-2 justify-between min-w-[140px]">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />{p.name}</span>
          <span className="tabular-nums font-medium">{typeof p.value === 'number' ? fmtEur(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartCard({ title, subtitle, children, right, height = 240 }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode; height?: number }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-ink-900 border border-ink-200/70 dark:border-ink-700/60 shadow-card p-5">
      <div className="flex justify-between items-start gap-2 mb-3">
        <div>
          <div className="text-[15px] font-semibold tracking-tight">{title}</div>
          {subtitle && <div className="text-xs text-ink-500">{subtitle}</div>}
        </div>
        {right}
      </div>
      <div style={{ height }}>{children}</div>
    </div>
  );
}

export function NoData({ text = 'Nog geen gegevens voor deze periode' }: { text?: string }) {
  return <div className="h-full flex items-center justify-center text-sm text-ink-400">{text}</div>;
}
