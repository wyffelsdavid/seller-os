import Papa from 'papaparse';
import { download } from './util';

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

/** CSV voor Excel (BE): standaard ';' als scheidingsteken en ',' als decimaalteken. */
export function toCsv<T>(rows: T[], cols: CsvColumn<T>[], delimiter: ';' | ',' = ';'): string {
  const dec = delimiter === ';' ? ',' : '.';
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    let s: string;
    if (typeof v === 'number') s = Number.isFinite(v) ? String(Math.round(v * 10000) / 10000).replace('.', dec) : '';
    else if (typeof v === 'boolean') s = v ? 'ja' : 'nee';
    else s = String(v);
    return /[";\n,\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => esc(c.header)).join(delimiter), ...rows.map((r) => cols.map((c) => esc(c.value(r))).join(delimiter))];
  return '﻿' + lines.join('\r\n');
}

export function downloadCsv<T>(filename: string, rows: T[], cols: CsvColumn<T>[], delimiter: ';' | ',' = ';') {
  download(filename, toCsv(rows, cols, delimiter), 'text/csv;charset=utf-8');
}

export function parseCsvFile(file: File): Promise<{ headers: string[]; rows: Record<string, string>[]; errors: string[] }> {
  return new Promise((resolve) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        resolve({
          headers: res.meta.fields ?? [],
          rows: res.data,
          errors: res.errors.slice(0, 20).map((e) => `Rij ${(e.row ?? 0) + 2}: ${e.message}`),
        });
      },
      error: (err) => resolve({ headers: [], rows: [], errors: [err.message] }),
    });
  });
}
