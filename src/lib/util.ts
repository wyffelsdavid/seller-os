import type { DateRange, ISODate } from './types';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
export const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(x) ? x : 0;
};
export const safeDiv = (a: number, b: number) => (b === 0 ? 0 : a / b);

// ---------- datums (altijd lokale kalenderdagen als yyyy-mm-dd) ----------
const pad = (x: number) => String(x).padStart(2, '0');
export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function todayISO(): ISODate {
  return toISO(new Date());
}
export function addDays(s: ISODate, days: number): ISODate {
  const d = fromISO(s);
  d.setDate(d.getDate() + days);
  return toISO(d);
}
export function addMonths(s: ISODate, months: number): ISODate {
  const d = fromISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toISO(d);
}
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);
}
export const monthKey = (s: ISODate) => s.slice(0, 7);
export function monthStart(s: ISODate): ISODate {
  return s.slice(0, 7) + '-01';
}
export function monthEnd(s: ISODate): ISODate {
  const d = fromISO(monthStart(s));
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
export function inRange(d: ISODate, r: DateRange) {
  return d >= r.from && d <= r.to;
}
export function monthsInRange(r: DateRange): string[] {
  const out: string[] = [];
  let cur = monthStart(r.from);
  while (cur <= r.to) {
    out.push(monthKey(cur));
    cur = addMonths(cur, 1);
  }
  return out;
}
const MONTHS_NL = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_NL[m - 1]} ${String(y).slice(2)}`;
}

// ---------- formattering ----------
const eur = new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 2 });
const z = (v: number) => (Number.isFinite(v) && Math.abs(v) >= 0.005 ? v : 0);
export const fmtEur = (v: number) => eur.format(z(v));
export const fmtEur0 = (v: number) => eur0.format(Math.abs(v) < 0.5 ? 0 : z(v));
export const fmtNum = (v: number, d = 2) =>
  new Intl.NumberFormat('nl-BE', { maximumFractionDigits: d }).format(Number.isFinite(v) ? v : 0);
export const fmtPct = (v: number, d = 1) => `${num.format(Number.isFinite(v) ? round(v, d) : 0)}%`;
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
export function fmtDate(s: ISODate | null | undefined) {
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

// ---------- parsing van gebruikersinvoer (Belgisch/NL formaat toegestaan) ----------
export function parseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim().replace(/[€\s]/g, '').replace(/EUR/i, '');
  if (!s) return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
}

export function parseDate(raw: unknown): ISODate | null {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/);
  if (m) return `20${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return null;
}

export function download(filename: string, content: string | Blob, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
