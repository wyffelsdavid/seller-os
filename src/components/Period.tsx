import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { DateRange } from '../lib/types';
import { addDays, addMonths, fromISO, monthEnd, monthStart, todayISO, toISO, fmtDate } from '../lib/util';
import { Input, Select } from './ui';

export type Preset = 'today' | 'week' | 'month' | 'prev_month' | 'quarter' | 'year' | 'last90' | 'all' | 'custom';
export const PRESETS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Vandaag' },
  { value: 'week', label: 'Deze week' },
  { value: 'month', label: 'Deze maand' },
  { value: 'prev_month', label: 'Vorige maand' },
  { value: 'quarter', label: 'Dit kwartaal' },
  { value: 'year', label: 'Dit jaar' },
  { value: 'last90', label: 'Laatste 90 dagen' },
  { value: 'all', label: 'Alles' },
  { value: 'custom', label: 'Zelfgekozen periode' },
];

export function presetRange(p: Preset, custom: DateRange, today = todayISO()): DateRange {
  const d = fromISO(today);
  switch (p) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const dow = (d.getDay() + 6) % 7; // maandag = 0
      return { from: addDays(today, -dow), to: today };
    }
    case 'month':
      return { from: monthStart(today), to: today };
    case 'prev_month': {
      const pm = addMonths(monthStart(today), -1);
      return { from: pm, to: monthEnd(pm) };
    }
    case 'quarter': {
      const q = Math.floor(d.getMonth() / 3) * 3;
      return { from: toISO(new Date(d.getFullYear(), q, 1)), to: today };
    }
    case 'year':
      return { from: `${d.getFullYear()}-01-01`, to: today };
    case 'last90':
      return { from: addDays(today, -89), to: today };
    case 'all':
      return { from: '2000-01-01', to: today };
    case 'custom':
      return custom;
  }
}

interface PeriodCtx {
  preset: Preset;
  setPreset: (p: Preset) => void;
  custom: DateRange;
  setCustom: (r: DateRange) => void;
  range: DateRange;
  label: string;
}
const Ctx = createContext<PeriodCtx | null>(null);

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState<DateRange>({ from: addDays(todayISO(), -29), to: todayISO() });
  const range = useMemo(() => presetRange(preset, custom), [preset, custom]);
  const label = preset === 'custom' || preset === 'all' ? `${fmtDate(range.from === '2000-01-01' ? null : range.from)} – ${fmtDate(range.to)}` : PRESETS.find((x) => x.value === preset)!.label;
  return <Ctx.Provider value={{ preset, setPreset, custom, setCustom, range, label }}>{children}</Ctx.Provider>;
}
export const usePeriod = () => useContext(Ctx)!;

export function PeriodPicker() {
  const { preset, setPreset, custom, setCustom } = usePeriod();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={preset} onChange={(e) => setPreset(e.target.value as Preset)} className="!w-auto !rounded-full !py-1.5">
        {PRESETS.map((p) => (
          <option key={p.value} value={p.value}>{p.label}</option>
        ))}
      </Select>
      {preset === 'custom' && (
        <>
          <Input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="!w-auto !py-1.5" />
          <span className="text-ink-400">–</span>
          <Input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="!w-auto !py-1.5" />
        </>
      )}
    </div>
  );
}
