import { useMemo, useState } from 'react';
import { Upload, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useStore } from '../lib/store';
import { parseCsvFile } from '../lib/csv';
import { parseDate, parseNumber, fmtEur, fmtDate } from '../lib/util';
import { newOrder, newOrderLine } from '../lib/defaults';
import { defaultLineFees } from '../engine/core';
import { Badge, Button, Callout, Field, Select, Toggle, useUi, cx } from './ui';
import type { Order } from '../lib/types';

type FieldKey = 'orderNumber' | 'date' | 'product' | 'qty' | 'unitPrice' | 'totalPrice' | 'commission' | 'logistics' | 'discount' | 'vatRate';
const FIELDS: { key: FieldKey; label: string; required?: boolean; guess: RegExp }[] = [
  { key: 'orderNumber', label: 'Ordernummer', required: true, guess: /^(bestel|order)[\s_-]*(nummer|nr|id|number)?$|bestelnummer|order ?id/i },
  { key: 'date', label: 'Verkoopdatum', required: true, guess: /datum|date|besteld/i },
  { key: 'product', label: 'Product (EAN, SKU of naam)', required: true, guess: /^ean$|ean|sku|referentie|product|titel|title/i },
  { key: 'qty', label: 'Aantal', guess: /aantal|qty|quantity|stuks/i },
  { key: 'unitPrice', label: 'Prijs per stuk incl. btw', guess: /stukprijs|prijs per|unit ?price|^prijs$|verkoopprijs/i },
  { key: 'totalPrice', label: 'Totaalprijs incl. btw', guess: /totaal|total|bedrag/i },
  { key: 'commission', label: 'Commissie (excl. btw)', guess: /commiss/i },
  { key: 'logistics', label: 'Logistieke kosten (excl. btw)', guess: /logist|verzend|fulfil|shipping/i },
  { key: 'discount', label: 'Korting incl. btw', guess: /korting|discount/i },
  { key: 'vatRate', label: 'Btw %', guess: /btw|vat/i },
];

interface PRow {
  idx: number;
  raw: Record<string, string>;
  orderNumber: string;
  date: string | null;
  productKey: string;
  productId: string | null;
  qty: number;
  unitPrice: number | null;
  commission: number | null;
  logistics: number | null;
  discount: number;
  vatRate: number | null;
  errors: string[];
  duplicate: boolean;
}

export function CsvImport({ onDone }: { onDone: () => void }) {
  const { data, update } = useStore();
  const { toast } = useUi();
  const s = data.settings;
  const [file, setFile] = useState<{ headers: string[]; rows: Record<string, string>[]; errors: string[]; name: string } | null>(null);
  const [map, setMap] = useState<Partial<Record<FieldKey, string>>>({});
  const [manual, setManual] = useState<Record<string, string>>({});
  const [markPaid, setMarkPaid] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const onFile = async (f: File) => {
    const res = await parseCsvFile(f);
    const m: Partial<Record<FieldKey, string>> = {};
    for (const fd of FIELDS) {
      const h = res.headers.find((h) => fd.guess.test(h) && !Object.values(m).includes(h));
      if (h) m[fd.key] = h;
    }
    setMap(m);
    setFile({ ...res, name: f.name });
    setStep(2);
  };

  const findProduct = (key: string) => {
    const k = key.trim().toLowerCase();
    if (!k) return null;
    const p = data.products.find((p) => p.ean && p.ean.toLowerCase() === k) || data.products.find((p) => p.sku && p.sku.toLowerCase() === k) || data.products.find((p) => p.name.toLowerCase() === k);
    return p?.id ?? null;
  };

  const rows: PRow[] = useMemo(() => {
    if (!file) return [];
    const existing = new Set(data.orders.map((o) => o.orderNumber.trim()));
    return file.rows.map((r, idx) => {
      const g = (k: FieldKey) => (map[k] ? r[map[k]!] ?? '' : '');
      const errors: string[] = [];
      const orderNumber = g('orderNumber').trim();
      const date = parseDate(g('date'));
      const productKey = g('product').trim();
      const productId = manual[productKey] || findProduct(productKey);
      const qty = map.qty ? parseNumber(g('qty')) ?? 0 : 1;
      let unitPrice = map.unitPrice ? parseNumber(g('unitPrice')) : null;
      if (unitPrice === null && map.totalPrice) {
        const t = parseNumber(g('totalPrice'));
        if (t !== null && qty > 0) unitPrice = t / qty;
      }
      if (!orderNumber) errors.push('ordernummer ontbreekt');
      if (!date) errors.push('ongeldige datum');
      if (!productKey) errors.push('product ontbreekt');
      else if (!productId) errors.push(`product "${productKey}" niet gevonden`);
      if (qty <= 0) errors.push('aantal ongeldig');
      if (unitPrice === null && productId) unitPrice = data.products.find((p) => p.id === productId)?.salePriceInclVat ?? null;
      if (unitPrice === null) errors.push('prijs ontbreekt');
      return {
        idx, raw: r, orderNumber, date, productKey, productId, qty, unitPrice,
        commission: map.commission ? parseNumber(g('commission')) : null,
        logistics: map.logistics ? parseNumber(g('logistics')) : null,
        discount: map.discount ? parseNumber(g('discount')) ?? 0 : 0,
        vatRate: map.vatRate ? parseNumber(g('vatRate')) : null,
        errors,
        duplicate: existing.has(orderNumber),
      };
    });
  }, [file, map, manual, data.orders, data.products]);

  const unmatched = [...new Set(rows.filter((r) => r.productKey && !r.productId).map((r) => r.productKey))];
  const valid = rows.filter((r) => !r.errors.length && !r.duplicate);
  const orderCount = new Set(valid.map((r) => r.orderNumber)).size;
  const missingRequired = FIELDS.filter((f) => f.required && !map[f.key]);
  const noPrice = !map.unitPrice && !map.totalPrice;

  const doImport = () => {
    const byOrder = new Map<string, PRow[]>();
    for (const r of valid) byOrder.set(r.orderNumber, [...(byOrder.get(r.orderNumber) || []), r]);
    const orders: Order[] = [];
    for (const [num, rs] of byOrder) {
      orders.push(
        newOrder({
          orderNumber: num, date: rs[0].date!, source: 'csv', payoutStatus: markPaid ? 'paid' : 'pending', payoutDate: markPaid ? rs[0].date : null,
          lines: rs.map((r) => {
            const p = data.products.find((x) => x.id === r.productId)!;
            const fees = defaultLineFees(p, r.qty, r.unitPrice!, s);
            const est = r.commission === null || (s.fulfilment === 'lvb' && r.logistics === null);
            return newOrderLine({
              productId: p.id, qty: r.qty, unitPriceInclVat: r.unitPrice!, discountInclVat: r.discount, vatRate: r.vatRate ?? p.vatRate,
              commission: r.commission ?? Math.round(fees.commission * 100) / 100, logistics: r.logistics ?? Math.round(fees.logistics * 100) / 100, feesEstimated: est,
            });
          }),
        }),
      );
    }
    update((d) => { d.orders.push(...(orders as any)); });
    toast(`${orders.length} order(s) geïmporteerd`);
    onDone();
  };

  return (
    <div className="space-y-5">
      <ol className="flex gap-2 text-xs">
        {['Bestand', 'Kolommen koppelen', 'Controle & bevestigen'].map((l, i) => (
          <li key={l} className={cx('rounded-full px-3 py-1', step === i + 1 ? 'bg-accent text-white' : 'bg-ink-100 dark:bg-ink-800 text-ink-500')}>{i + 1}. {l}</li>
        ))}
      </ol>

      {step === 1 && (
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 dark:border-ink-700 py-12 cursor-pointer hover:border-accent">
            <Upload className="text-ink-400" />
            <span className="text-sm font-medium">Kies een CSV-bestand</span>
            <span className="text-xs text-ink-500">bv. een verkoopexport uit je bol-verkopersaccount</span>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <Callout tone="info">Er is geen koppeling met de bol.com-API: je importeert hier zelf een CSV. Elke rij = één orderlijn; rijen met hetzelfde ordernummer worden één bestelling. Producten worden herkend op EAN, SKU of exacte naam.</Callout>
        </div>
      )}

      {step === 2 && file && (
        <div className="space-y-4">
          <div className="text-sm"><b>{file.name}</b> — {file.rows.length} rijen, {file.headers.length} kolommen</div>
          {file.errors.length > 0 && <Callout tone="warn" title="Leesfouten">{file.errors.join(' · ')}</Callout>}
          <div className="grid sm:grid-cols-2 gap-3">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label + (f.required ? ' *' : '')}>
                <Select value={map[f.key] ?? ''} onChange={(e) => setMap({ ...map, [f.key]: e.target.value || undefined })}>
                  <option value="">— niet gebruiken —</option>
                  {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </Field>
            ))}
          </div>
          {(missingRequired.length > 0 || noPrice) && <Callout tone="warn">Koppel minstens {missingRequired.map((f) => f.label).join(', ')}{noPrice ? `${missingRequired.length ? ' en ' : ''}een prijskolom (of de verkoopprijs uit de productfiche wordt gebruikt)` : ''}.</Callout>}
          <p className="text-[11px] text-ink-500">Ontbrekende commissie/logistiek wordt geschat op basis van de productfiche en zo gemarkeerd.</p>
          <div className="flex justify-between">
            <Button onClick={() => setStep(1)}>Ander bestand</Button>
            <Button variant="primary" disabled={missingRequired.length > 0} onClick={() => setStep(3)}>Preview</Button>
          </div>
        </div>
      )}

      {step === 3 && file && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone="pos"><CheckCircle2 size={12} />{valid.length} rijen OK ({orderCount} orders)</Badge>
            <Badge tone="warn"><AlertTriangle size={12} />{rows.filter((r) => r.duplicate).length} dubbel (overgeslagen)</Badge>
            <Badge tone="neg"><XCircle size={12} />{rows.filter((r) => r.errors.length && !r.duplicate).length} met fouten</Badge>
          </div>
          {unmatched.length > 0 && (
            <div className="rounded-2xl border border-warn/30 p-3 space-y-2">
              <div className="text-sm font-medium">Niet-herkende producten — koppel ze manueel</div>
              {unmatched.slice(0, 15).map((k) => (
                <div key={k} className="grid grid-cols-2 gap-2 items-center">
                  <span className="text-xs truncate">{k}</span>
                  <Select value={manual[k] ?? ''} onChange={(e) => setManual({ ...manual, [k]: e.target.value })}>
                    <option value="">— overslaan —</option>
                    {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </div>
              ))}
            </div>
          )}
          <div className="overflow-x-auto max-h-80 rounded-xl border border-ink-200 dark:border-ink-700">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-ink-50 dark:bg-ink-800">
                <tr className="text-left text-ink-500">
                  <th className="p-2">Rij</th><th className="p-2">Order</th><th className="p-2">Datum</th><th className="p-2">Product</th><th className="p-2 text-right">Aantal</th><th className="p-2 text-right">Prijs/st.</th><th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.idx} className={cx('border-t border-ink-100 dark:border-ink-800', r.errors.length ? 'bg-neg-100/50 dark:bg-neg/10' : r.duplicate ? 'bg-warn-100/50 dark:bg-warn/10' : '')}>
                    <td className="p-2 text-ink-400">{r.idx + 2}</td>
                    <td className="p-2">{r.orderNumber}</td>
                    <td className="p-2">{fmtDate(r.date)}</td>
                    <td className="p-2">{data.products.find((p) => p.id === r.productId)?.name ?? <span className="text-neg">{r.productKey}</span>}</td>
                    <td className="p-2 text-right">{r.qty}</td>
                    <td className="p-2 text-right">{r.unitPrice !== null ? fmtEur(r.unitPrice) : '—'}</td>
                    <td className="p-2">{r.errors.length ? <span className="text-neg">{r.errors.join(', ')}</span> : r.duplicate ? <span className="text-warn">ordernummer bestaat al</span> : <span className="text-pos">OK</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Toggle checked={markPaid} onChange={setMarkPaid} label="Markeer geïmporteerde orders als uitbetaald" hint="Alleen aanzetten als bol deze orders al heeft uitbetaald." />
          <div className="flex justify-between">
            <Button onClick={() => setStep(2)}>Terug</Button>
            <Button variant="primary" disabled={!valid.length} onClick={doImport}>Importeer {orderCount} order(s)</Button>
          </div>
        </div>
      )}
    </div>
  );
}
