import { useMemo, useState } from 'react';
import { Plus, Trash2, Info } from 'lucide-react';
import type { Batch, Expense, Order, OrderLine, PurchaseOrigin, Location, BatchStatus } from '../lib/types';
import { useStore } from '../lib/store';
import { EXPENSE_CATEGORIES, EXPENSE_GROUPS, newBatch, newExpense, newOrder, newOrderLine, newRecurring } from '../lib/defaults';
import { defaultLineFees, expenseCalc, lineCalc, vatOn, batchCalc } from '../engine/core';
import { fmtEur, sum, todayISO, uid } from '../lib/util';
import { Button, Callout, Field, Input, NumInput, Select, TextArea, Toggle, cx, useUi, Badge } from './ui';
import { navigate } from '../lib/router';

const grid = 'grid grid-cols-1 sm:grid-cols-2 gap-3';

function ProductSelect({ value, onChange, allowBundles = true, allowEmpty }: { value: string; onChange: (id: string) => void; allowBundles?: boolean; allowEmpty?: string }) {
  const { data } = useStore();
  const prods = data.products.filter((p) => (allowBundles || !p.isBundle) && p.status !== 'discontinued').sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allowEmpty ?? '— Kies product —'}</option>
      {prods.map((p) => (
        <option key={p.id} value={p.id}>{p.name}{p.isBundle ? ' (bundel)' : ''}{p.sku ? ` · ${p.sku}` : ''}</option>
      ))}
    </Select>
  );
}

// ============================================================
// VERKOOP / ORDER
// ============================================================
export function OrderForm({ initial, onDone }: { initial?: Order; onDone: () => void }) {
  const { data, inv, update } = useStore();
  const { toast } = useUi();
  const s = data.settings;
  const [o, setO] = useState<Order>(() => initial ? structuredClone(initial) : newOrder({ lines: [newOrderLine({ vatRate: s.defaultVatRate })] }));
  const [openReturns, setOpenReturns] = useState<Record<string, boolean>>({});
  const pm = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const dup = o.orderNumber && data.orders.some((x) => x.orderNumber.trim() === o.orderNumber.trim() && x.id !== o.id);

  const setLine = (id: string, patch: Partial<OrderLine>, recalcFees = false) => {
    setO((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => {
        if (l.id !== id) return l;
        let nl = { ...l, ...patch };
        const p = pm.get(nl.productId);
        if (patch.productId && p) {
          nl.unitPriceInclVat = p.salePriceInclVat;
          nl.vatRate = p.vatRate;
        }
        if (p && (recalcFees || patch.productId) && nl.feesEstimated) {
          const f = defaultLineFees(p, nl.qty, nl.unitPriceInclVat, s);
          nl.commission = Math.round(f.commission * 100) / 100;
          nl.logistics = Math.round(f.logistics * 100) / 100;
          if (nl.returnedQty > 0 && nl.returnCost === 0) nl.returnCost = nl.returnedQty * p.returnCostPerUnit;
        }
        return nl;
      }),
    }));
  };

  const totals = useMemo(() => {
    const calcs = o.lines.map((l) => {
      const c = lineCalc(l, s);
      const p = pm.get(l.productId);
      const est = p ? (p.isBundle ? p.components.reduce((a, cp) => a + cp.qty * (inv.stock[cp.productId]?.avgUnitCost ?? 0), 0) + p.packagingCost + p.otherPurchaseCost : inv.stock[p.id]?.avgUnitCost ?? 0) : 0;
      const cogs = est * (l.qty - (l.restock ? l.returnedQty : 0));
      return { c, cogs, contribution: c.netRevenueEx - cogs - c.commissionCost - c.logisticsCost - c.returnCost - c.otherCosts };
    });
    return {
      revenueEx: sum(calcs.map((x) => x.c.netRevenueEx)),
      vat: sum(calcs.map((x) => x.c.outputVat)),
      cogs: sum(calcs.map((x) => x.cogs)),
      fees: sum(calcs.map((x) => x.c.commissionCost + x.c.logisticsCost + x.c.returnCost + x.c.otherCosts)),
      contribution: sum(calcs.map((x) => x.contribution)),
      payout: sum(calcs.map((x) => x.c.expectedPayout)),
      calcs,
    };
  }, [o.lines, s, pm, inv]);

  const stockWarnings = o.lines
    .map((l) => {
      const p = pm.get(l.productId);
      if (!p) return null;
      const avail = inv.stock[p.id]?.qtyAvailable ?? 0;
      const already = initial?.lines.find((x) => x.id === l.id)?.qty ?? 0;
      return l.qty > avail + already ? `${p.name}: slechts ${avail} beschikbaar.` : null;
    })
    .filter(Boolean);

  const save = () => {
    if (!o.orderNumber.trim()) return toast('Ordernummer is verplicht', 'neg');
    if (dup) return toast('Dit ordernummer bestaat al', 'neg');
    if (!o.lines.length || o.lines.some((l) => !l.productId || l.qty <= 0)) return toast('Elke orderlijn heeft een product en aantal nodig', 'neg');
    if (o.lines.some((l) => l.returnedQty > l.qty)) return toast('Retouraantal kan niet hoger zijn dan het verkochte aantal', 'neg');
    update((d) => {
      const i = d.orders.findIndex((x) => x.id === o.id);
      if (i >= 0) d.orders[i] = o as any;
      else d.orders.push(o as any);
    });
    toast(initial ? 'Verkoop bijgewerkt' : 'Verkoop geregistreerd');
    onDone();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ordernummer" warn={dup ? 'Dit ordernummer bestaat al.' : undefined}>
          <Input value={o.orderNumber} onChange={(e) => setO({ ...o, orderNumber: e.target.value })} placeholder="bv. 1234567890" autoFocus />
        </Field>
        <Field label="Verkoopdatum">
          <Input type="date" value={o.date} onChange={(e) => setO({ ...o, date: e.target.value })} />
        </Field>
      </div>

      <div className="space-y-3">
        {o.lines.map((l, idx) => {
          const tc = totals.calcs[idx];
          return (
            <div key={l.id} className="rounded-2xl border border-ink-200 dark:border-ink-700 p-3 space-y-3">
              <div className="flex gap-2 items-end">
                <Field label={`Product ${o.lines.length > 1 ? idx + 1 : ''}`} className="flex-1">
                  <ProductSelect value={l.productId} onChange={(id) => setLine(l.id, { productId: id })} />
                </Field>
                {o.lines.length > 1 && (
                  <Button variant="danger" size="sm" className="!px-2 mb-1" onClick={() => setO({ ...o, lines: o.lines.filter((x) => x.id !== l.id) })}><Trash2 size={14} /></Button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="Aantal"><NumInput value={l.qty} onChange={(v) => setLine(l.id, { qty: Math.max(0, Math.round(v)) }, true)} /></Field>
                <Field label="Prijs/st. incl. btw"><NumInput value={l.unitPriceInclVat} onChange={(v) => setLine(l.id, { unitPriceInclVat: v }, true)} suffix="€" /></Field>
                <Field label="Korting (totaal incl.)"><NumInput value={l.discountInclVat} onChange={(v) => setLine(l.id, { discountInclVat: v })} suffix="€" /></Field>
                <Field label="Btw %">
                  <Select value={l.vatRate} onChange={(e) => setLine(l.id, { vatRate: +e.target.value })}>
                    {s.vatRates.map((r) => <option key={r} value={r}>{r}%</option>)}
                  </Select>
                </Field>
                <Field label="Bol-commissie (excl.)"><NumInput value={l.commission} onChange={(v) => setLine(l.id, { commission: v, feesEstimated: false })} suffix="€" /></Field>
                <Field label="Logistiek (excl.)"><NumInput value={l.logistics} onChange={(v) => setLine(l.id, { logistics: v, feesEstimated: false })} suffix="€" /></Field>
                <Field label="Andere orderkosten"><NumInput value={l.otherCosts} onChange={(v) => setLine(l.id, { otherCosts: v })} suffix="€" /></Field>
                <div className="flex items-end pb-2">
                  {l.feesEstimated ? <Badge tone="warn">Kosten geschat</Badge> : <Badge tone="pos">Werkelijke kosten</Badge>}
                </div>
              </div>
              <button className="text-xs text-accent" onClick={() => setOpenReturns((r) => ({ ...r, [l.id]: !r[l.id] }))}>
                {openReturns[l.id] || l.returnedQty > 0 ? '▾' : '▸'} Retour / terugbetaling {l.returnedQty > 0 && `(${l.returnedQty} st.)`}
              </button>
              {(openReturns[l.id] || l.returnedQty > 0) && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-ink-50 dark:bg-ink-800/50 p-3">
                  <Field label="Geretourneerd aantal"><NumInput value={l.returnedQty} onChange={(v) => setLine(l.id, { returnedQty: Math.max(0, Math.round(v)), refundAmount: l.refundAmount || Math.round(v) * l.unitPriceInclVat })} /></Field>
                  <Field label="Terugbetaald (incl.)"><NumInput value={l.refundAmount} onChange={(v) => setLine(l.id, { refundAmount: v })} suffix="€" /></Field>
                  <Field label="Retourkosten (excl.)"><NumInput value={l.returnCost} onChange={(v) => setLine(l.id, { returnCost: v })} suffix="€" /></Field>
                  <div className="flex items-end pb-1"><Toggle checked={l.restock} onChange={(v) => setLine(l.id, { restock: v })} label="Terug in voorraad" /></div>
                </div>
              )}
              {tc && l.productId && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-500">
                  <span>Omzet excl.: <b className="text-ink-800 dark:text-ink-200">{fmtEur(tc.c.netRevenueEx)}</b></span>
                  <span>Btw: {fmtEur(tc.c.outputVat)}</span>
                  <span>Kostprijs (raming): {fmtEur(tc.cogs)}</span>
                  <span>Bijdrage: <b className={tc.contribution >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(tc.contribution)}</b></span>
                </div>
              )}
            </div>
          );
        })}
        <Button size="sm" onClick={() => setO({ ...o, lines: [...o.lines, newOrderLine({ vatRate: s.defaultVatRate })] })}><Plus size={14} />Product toevoegen</Button>
      </div>

      {stockWarnings.length > 0 && <Callout tone="warn" title="Onvoldoende voorraad">{stockWarnings.join(' ')} De kostprijs wordt dan geschat; registreer eerst de aankoop voor correcte cijfers.</Callout>}

      <div className={grid}>
        <Toggle checked={o.viaAd} onChange={(v) => setO({ ...o, viaAd: v })} label="Verkocht via advertentie" hint="Alleen ter info — advertentiekosten komen uitsluitend uit de advertentiemodule." />
        {o.viaAd && (
          <Field label="Campagne">
            <Select value={o.campaignId ?? ''} onChange={(e) => setO({ ...o, campaignId: e.target.value || null })}>
              <option value="">—</option>
              {data.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Uitbetalingsstatus">
          <Select value={o.payoutStatus} onChange={(e) => setO({ ...o, payoutStatus: e.target.value as any, payoutDate: e.target.value === 'paid' ? o.payoutDate ?? todayISO() : null })}>
            <option value="pending">Nog te ontvangen</option>
            <option value="paid">Uitbetaald</option>
          </Select>
        </Field>
        {o.payoutStatus === 'paid' && (
          <>
            <Field label="Uitbetalingsdatum"><Input type="date" value={o.payoutDate ?? ''} onChange={(e) => setO({ ...o, payoutDate: e.target.value })} /></Field>
            <Field label="Werkelijk ontvangen" hint={`Verwacht: ${fmtEur(totals.payout)}`}>
              <NumInput value={o.receivedAmount ?? 0} onChange={(v) => setO({ ...o, receivedAmount: v || null })} suffix="€" placeholder={totals.payout.toFixed(2).replace('.', ',')} />
            </Field>
          </>
        )}
      </div>
      <Field label="Notities"><TextArea value={o.notes} onChange={(e) => setO({ ...o, notes: e.target.value })} rows={2} /></Field>

      <div className="rounded-2xl bg-ink-50 dark:bg-ink-800/60 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
        <div><div className="text-[11px] text-ink-500">Omzet excl. btw</div><div className="font-semibold tabular-nums">{fmtEur(totals.revenueEx)}</div></div>
        <div><div className="text-[11px] text-ink-500">Btw</div><div className="font-semibold tabular-nums">{fmtEur(totals.vat)}</div></div>
        <div><div className="text-[11px] text-ink-500">Kosten bol + order</div><div className="font-semibold tabular-nums">{fmtEur(totals.fees)}</div></div>
        <div><div className="text-[11px] text-ink-500">Winst (vóór adv.)</div><div className={cx('font-semibold tabular-nums', totals.contribution >= 0 ? 'text-pos' : 'text-neg')}>{fmtEur(totals.contribution)}</div></div>
        <div><div className="text-[11px] text-ink-500">Verwachte uitbetaling</div><div className="font-semibold tabular-nums">{fmtEur(totals.payout)}</div></div>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onDone}>Annuleren</Button>
        <Button variant="primary" onClick={save}>{initial ? 'Opslaan' : 'Verkoop registreren'}</Button>
      </div>
    </div>
  );
}

// ============================================================
// AANKOOP (één of meerdere batches)
// ============================================================
interface PLine { id: string; productId: string; qty: number; unitPrice: number; vat: number; vatTouched: boolean }

export function PurchaseForm({ initialRef, onDone, presetProductId, opening }: { initialRef?: string; onDone: () => void; presetProductId?: string; opening?: boolean }) {
  const { data, update } = useStore();
  const { toast } = useUi();
  const s = data.settings;
  const existing = initialRef ? data.batches.filter((b) => b.purchaseRef === initialRef) : [];
  const first = existing[0];
  const [h, setH] = useState(() => ({
    supplier: first?.supplier ?? '',
    date: first?.date ?? todayISO(),
    invoiceNo: first?.invoiceNo ?? '',
    origin: (first?.origin ?? 'BE') as PurchaseOrigin,
    currency: first?.currency ?? 'EUR',
    fxRate: first?.fxRate ?? 1,
    status: (first?.status ?? 'received') as BatchStatus,
    receivedDate: first?.receivedDate ?? todayISO(),
    location: (first?.location ?? (s.fulfilment === 'lvb' ? 'bol' : 'own')) as Location,
    paid: first?.paid ?? !opening,
    paidDate: first?.paidDate ?? todayISO(),
    transport: sum(existing.map((b) => b.transportCost)),
    customs: sum(existing.map((b) => b.customsDuties)),
    other: sum(existing.map((b) => b.otherCosts)),
    importVat: sum(existing.map((b) => b.importVat)),
    vatDeductible: first?.vatDeductible ?? s.vatRegime === 'normal',
    isOpening: first?.isOpening ?? !!opening,
    costsEstimated: first?.costsEstimated ?? false,
    notes: first?.notes ?? '',
  }));
  const [lines, setLines] = useState<PLine[]>(() =>
    existing.length
      ? existing.map((b) => ({ id: b.id, productId: b.productId, qty: b.qty, unitPrice: b.unitPriceExVat, vat: b.vatAmount, vatTouched: true }))
      : [{ id: uid(), productId: presetProductId ?? '', qty: 0, unitPrice: presetProductId ? data.products.find((p) => p.id === presetProductId)?.purchasePriceExVat ?? 0 : 0, vat: 0, vatTouched: false }],
  );
  const pm = new Map(data.products.map((p) => [p.id, p]));
  const autoVat = (l: PLine) => {
    if (h.origin !== 'BE') return 0;
    const p = pm.get(l.productId);
    return Math.round(l.qty * l.unitPrice * (h.fxRate || 1) * ((p?.purchaseVatRate ?? s.defaultVatRate) / 100) * 100) / 100;
  };
  const effLines = lines.map((l) => ({ ...l, vat: l.vatTouched ? l.vat : autoVat(l) }));
  const goods = effLines.map((l) => l.qty * l.unitPrice * (h.fxRate || 1));
  const goodsTotal = sum(goods);
  const alloc = (total: number, i: number) => (goodsTotal > 0 ? (total * goods[i]) / goodsTotal : total / Math.max(1, lines.length));

  const preview: Batch[] = effLines.map((l, i) =>
    newBatch(s, {
      id: l.id, purchaseRef: initialRef ?? '', productId: l.productId, qty: l.qty, unitPriceExVat: l.unitPrice, date: h.date, supplier: h.supplier,
      invoiceNo: h.invoiceNo, origin: h.origin, currency: h.currency, fxRate: h.fxRate || 1,
      transportCost: round(alloc(h.transport, i)), customsDuties: round(alloc(h.customs, i)), otherCosts: round(alloc(h.other, i)),
      importVat: round(alloc(h.importVat, i)), vatAmount: l.vat, vatDeductible: h.vatDeductible,
      status: h.status, receivedDate: h.status === 'received' ? h.receivedDate : null, location: h.location,
      paid: h.isOpening ? false : h.paid, paidDate: !h.isOpening && h.paid ? h.paidDate : null, isOpening: h.isOpening, costsEstimated: h.costsEstimated, notes: h.notes,
    }),
  );
  const calcs = preview.map(batchCalc);

  const save = () => {
    if (preview.some((b) => !b.productId || b.qty <= 0)) return toast('Elke lijn heeft een product en aantal nodig', 'neg');
    if (preview.some((b) => pm.get(b.productId)?.isBundle)) return toast('Bundels kan je niet inkopen — koop de componenten', 'neg');
    const ref = initialRef ?? uid();
    update((d) => {
      d.batches = d.batches.filter((b) => b.purchaseRef !== ref) as any;
      for (const b of preview) d.batches.push({ ...b, purchaseRef: ref } as any);
    });
    toast(h.isOpening ? 'Beginvoorraad geregistreerd' : 'Aankoop geregistreerd');
    onDone();
  };

  return (
    <div className="space-y-5">
      {h.isOpening && <Callout tone="info">Beginvoorraad = voorraad die je al had bij de start. Ze telt als voorraadwaarde maar niet als cashuitgave. Heb je ze met bedrijfsgeld gekocht? Registreer ze dan als gewone aankoop.</Callout>}
      <div className={grid}>
        <Field label="Leverancier"><Input value={h.supplier} onChange={(e) => setH({ ...h, supplier: e.target.value })} /></Field>
        <Field label="Aankoopdatum"><Input type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
        <Field label="Factuurnummer"><Input value={h.invoiceNo} onChange={(e) => setH({ ...h, invoiceNo: e.target.value })} /></Field>
        <Field label="Herkomst" hint={h.origin === 'EU' ? 'Intracommunautaire aankoop: meestal btw-verlegging. Controleer met je boekhouder.' : h.origin === 'NON_EU' ? 'Import: registreer douanerechten en invoer-btw apart.' : undefined}>
          <Select value={h.origin} onChange={(e) => setH({ ...h, origin: e.target.value as PurchaseOrigin })}>
            <option value="BE">België</option>
            <option value="EU">Binnen de EU</option>
            <option value="NON_EU">Import van buiten de EU</option>
          </Select>
        </Field>
        <Field label="Inkoopvaluta">
          <Select value={h.currency} onChange={(e) => setH({ ...h, currency: e.target.value, fxRate: e.target.value === 'EUR' ? 1 : h.fxRate })}>
            {['EUR', 'USD', 'GBP', 'CNY', 'PLN'].map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        {h.currency !== 'EUR' && <Field label={`Wisselkoers (EUR per 1 ${h.currency})`}><NumInput value={h.fxRate} onChange={(v) => setH({ ...h, fxRate: v })} /></Field>}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-ink-600 dark:text-ink-300">Producten</div>
        {effLines.map((l, i) => (
          <div key={l.id} className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-5"><ProductSelect value={l.productId} allowBundles={false} onChange={(id) => setLines(lines.map((x) => (x.id === l.id ? { ...x, productId: id, unitPrice: x.unitPrice || pm.get(id)?.purchasePriceExVat || 0 } : x)))} /></div>
            <div className="col-span-3 sm:col-span-2"><NumInput value={l.qty} onChange={(v) => setLines(lines.map((x) => (x.id === l.id ? { ...x, qty: Math.round(v) } : x)))} placeholder="Aantal" /></div>
            <div className="col-span-4 sm:col-span-2"><NumInput value={l.unitPrice} onChange={(v) => setLines(lines.map((x) => (x.id === l.id ? { ...x, unitPrice: v } : x)))} suffix={h.currency === 'EUR' ? '€' : h.currency} placeholder="Prijs/st." /></div>
            <div className="col-span-4 sm:col-span-2"><NumInput value={l.vat} onChange={(v) => setLines(lines.map((x) => (x.id === l.id ? { ...x, vat: v, vatTouched: true } : x)))} suffix="btw" /></div>
            <div className="col-span-1 flex justify-end">{lines.length > 1 && <button onClick={() => setLines(lines.filter((x) => x.id !== l.id))} className="p-2 text-neg"><Trash2 size={14} /></button>}</div>
            {l.productId && <div className="col-span-12 text-[11px] text-ink-500 -mt-1">Kostprijs/st. incl. toegewezen kosten: <b>{fmtEur(calcs[i].unitCost)}</b> · totaal {fmtEur(calcs[i].totalCost)}</div>}
          </div>
        ))}
        <Button size="sm" onClick={() => setLines([...lines, { id: uid(), productId: '', qty: 0, unitPrice: 0, vat: 0, vatTouched: false }])}><Plus size={14} />Lijn toevoegen</Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Transportkosten (totaal)"><NumInput value={h.transport} onChange={(v) => setH({ ...h, transport: v })} suffix="€" /></Field>
        <Field label="Douanerechten"><NumInput value={h.customs} onChange={(v) => setH({ ...h, customs: v })} suffix="€" /></Field>
        <Field label="Andere bijkomende kosten"><NumInput value={h.other} onChange={(v) => setH({ ...h, other: v })} suffix="€" /></Field>
        <Field label="Invoer-btw"><NumInput value={h.importVat} onChange={(v) => setH({ ...h, importVat: v })} suffix="€" /></Field>
      </div>
      <p className="text-[11px] text-ink-500 -mt-3">Gedeelde kosten worden naar rato van de goederenwaarde over de lijnen verdeeld en zitten in de kostprijs van de voorraad.</p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Status">
          <Select value={h.status} onChange={(e) => setH({ ...h, status: e.target.value as BatchStatus })}>
            <option value="ordered">Besteld (bij leverancier)</option>
            <option value="in_transit">Onderweg</option>
            <option value="received">Ontvangen</option>
          </Select>
        </Field>
        {h.status === 'received' && (
          <>
            <Field label="Ontvangen op"><Input type="date" value={h.receivedDate} onChange={(e) => setH({ ...h, receivedDate: e.target.value })} /></Field>
            <Field label="Locatie">
              <Select value={h.location} onChange={(e) => setH({ ...h, location: e.target.value as Location })}>
                <option value="bol">Bij bol.com (LVB)</option>
                <option value="own">Eigen voorraad</option>
              </Select>
            </Field>
          </>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Toggle checked={h.vatDeductible} onChange={(v) => setH({ ...h, vatDeductible: v })} label="Btw aftrekbaar" hint={vatOn(s) ? 'Niet-aftrekbare btw wordt deel van de kostprijs.' : 'Je bent niet btw-plichtig ingesteld: btw is meestal niet aftrekbaar.'} />
        <Toggle checked={h.costsEstimated} onChange={(v) => setH({ ...h, costsEstimated: v })} label="Bedragen zijn een schatting" />
        {!h.isOpening && <Toggle checked={h.paid} onChange={(v) => setH({ ...h, paid: v })} label="Betaald" />}
        {!h.isOpening && h.paid && <Field label="Betaaldatum"><Input type="date" value={h.paidDate} onChange={(e) => setH({ ...h, paidDate: e.target.value })} /></Field>}
        {!initialRef && <Toggle checked={h.isOpening} onChange={(v) => setH({ ...h, isOpening: v, paid: !v })} label="Dit is beginvoorraad (inbreng)" />}
      </div>
      <Field label="Notities"><TextArea rows={2} value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} /></Field>

      <div className="rounded-2xl bg-ink-50 dark:bg-ink-800/60 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div><div className="text-[11px] text-ink-500">Goederen (EUR)</div><div className="font-semibold tabular-nums">{fmtEur(goodsTotal)}</div></div>
        <div><div className="text-[11px] text-ink-500">Voorraadwaarde (actief)</div><div className="font-semibold tabular-nums">{fmtEur(sum(calcs.map((c) => c.totalCost)))}</div></div>
        <div><div className="text-[11px] text-ink-500">Aftrekbare btw</div><div className="font-semibold tabular-nums">{fmtEur(sum(calcs.map((c) => c.deductibleVat)))}</div></div>
        <div><div className="text-[11px] text-ink-500">Cash-uitgave</div><div className="font-semibold tabular-nums">{fmtEur(sum(calcs.map((c) => c.cashOut)))}</div></div>
      </div>
      <p className="text-[11px] text-ink-500 flex gap-1.5"><Info size={13} className="shrink-0" />Een aankoop verlaagt je winst niet: de voorraad blijft een actief tot ze verkocht wordt.</p>

      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Annuleren</Button>
        <Button variant="primary" onClick={save}>{initialRef ? 'Opslaan' : 'Aankoop registreren'}</Button>
      </div>
    </div>
  );
}

const round = (v: number) => Math.round(v * 100) / 100;

// ============================================================
// KOST
// ============================================================
export function ExpenseForm({ initial, onDone }: { initial?: Expense; onDone: () => void }) {
  const { data, update } = useStore();
  const { toast } = useUi();
  const s = data.settings;
  const [e, setE] = useState<Expense>(() => (initial ? { ...initial } : newExpense(s)));
  const [mode, setMode] = useState<'ex' | 'incl'>('ex');
  const [recurring, setRecurring] = useState(false);
  const [freq, setFreq] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [name, setName] = useState('');
  const calc = expenseCalc(e, s);
  const cat = EXPENSE_CATEGORIES.find((c) => c.key === e.category);

  const save = () => {
    if (cat?.via) return toast(`Registreer dit via ${cat.via.module}`, 'warn');
    if (e.amountExVat <= 0) return toast('Bedrag is verplicht', 'neg');
    if (recurring && !initial) {
      update((d) => {
        d.recurring.push(newRecurring(s, { name: name || cat?.label || 'Terugkerende kost', amountExVat: e.amountExVat, vatRate: e.vatRate, vatDeductible: e.vatDeductible, category: e.category, supplier: e.supplier, frequency: freq, startDate: e.date, autoPaid: e.paid }) as any);
      });
      toast('Terugkerende kost aangemaakt — boekingen t/m vandaag zijn toegevoegd');
      return onDone();
    }
    update((d) => {
      const i = d.expenses.findIndex((x) => x.id === e.id);
      if (i >= 0) d.expenses[i] = e as any;
      else d.expenses.push(e as any);
    });
    toast(initial ? 'Kost bijgewerkt' : 'Kost geregistreerd');
    onDone();
  };

  return (
    <div className="space-y-4">
      <div className={grid}>
        <Field label="Datum"><Input type="date" value={e.date} onChange={(ev) => setE({ ...e, date: ev.target.value })} /></Field>
        <Field label="Categorie">
          <Select value={e.category} onChange={(ev) => setE({ ...e, category: ev.target.value })}>
            {(Object.keys(EXPENSE_GROUPS) as (keyof typeof EXPENSE_GROUPS)[]).map((g) => (
              <optgroup key={g} label={EXPENSE_GROUPS[g]}>
                {EXPENSE_CATEGORIES.filter((c) => c.group === g).map((c) => (
                  <option key={c.key} value={c.key}>{c.label}{c.via ? ` → ${c.via.module}` : ''}</option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
      </div>
      {cat?.via && (
        <Callout tone="warn" title="Voorkom dubbele registratie">
          {cat.label} worden geregistreerd via <b>{cat.via.module}</b>, zodat ze niet dubbel geteld worden.{' '}
          <button className="text-accent underline" onClick={() => { onDone(); navigate(cat.via!.route); }}>Ga naar {cat.via.module}</button>
        </Callout>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Invoer">
          <Select value={mode} onChange={(ev) => setMode(ev.target.value as any)}><option value="ex">Excl. btw</option><option value="incl">Incl. btw</option></Select>
        </Field>
        <Field label={mode === 'ex' ? 'Bedrag excl. btw' : 'Bedrag incl. btw'}>
          <NumInput value={mode === 'ex' ? e.amountExVat : calc.incl} onChange={(v) => setE({ ...e, amountExVat: mode === 'ex' ? v : v / (1 + e.vatRate / 100) })} suffix="€" />
        </Field>
        <Field label="Btw %">
          <Select value={e.vatRate} onChange={(ev) => setE({ ...e, vatRate: +ev.target.value })}>{s.vatRates.map((r) => <option key={r} value={r}>{r}%</option>)}</Select>
        </Field>
        <div className="text-xs text-ink-500 self-end pb-2 leading-5">Btw: {fmtEur(calc.vat)}<br />Incl.: <b>{fmtEur(calc.incl)}</b></div>
      </div>
      <div className={grid}>
        <Field label="Leverancier"><Input value={e.supplier} onChange={(ev) => setE({ ...e, supplier: ev.target.value })} /></Field>
        <Field label="Factuurnummer"><Input value={e.invoiceNo} onChange={(ev) => setE({ ...e, invoiceNo: ev.target.value })} /></Field>
        <Field label="Gekoppeld product (optioneel)"><ProductSelect value={e.productId ?? ''} onChange={(id) => setE({ ...e, productId: id || null })} allowEmpty="— Geen —" /></Field>
        <Field label="Soort">
          <Select value={e.status} onChange={(ev) => setE({ ...e, status: ev.target.value as any })}><option value="actual">Werkelijke kost</option><option value="estimated">Geschatte kost</option></Select>
        </Field>
      </div>
      <div className={grid}>
        <Toggle checked={e.vatDeductible} onChange={(v) => setE({ ...e, vatDeductible: v })} label="Btw aftrekbaar" hint={!vatOn(s) ? 'Niet btw-plichtig: btw wordt als kost verwerkt.' : undefined} />
        <Toggle checked={e.paid} onChange={(v) => setE({ ...e, paid: v, paidDate: v ? e.paidDate ?? e.date : null })} label="Betaald" />
        {e.paid && <Field label="Betaaldatum"><Input type="date" value={e.paidDate ?? ''} onChange={(ev) => setE({ ...e, paidDate: ev.target.value })} /></Field>}
      </div>
      {!initial && (
        <div className="rounded-2xl border border-ink-200 dark:border-ink-700 p-3 space-y-3">
          <Toggle checked={recurring} onChange={setRecurring} label="Terugkerende kost" hint="Wordt automatisch geboekt op elke vervaldag (vanaf de datum hierboven)." />
          {recurring && (
            <div className={grid}>
              <Field label="Naam"><Input value={name} onChange={(ev) => setName(ev.target.value)} placeholder="bv. Boekhouder" /></Field>
              <Field label="Frequentie">
                <Select value={freq} onChange={(ev) => setFreq(ev.target.value as any)}><option value="monthly">Maandelijks</option><option value="quarterly">Per kwartaal</option><option value="yearly">Jaarlijks</option></Select>
              </Field>
            </div>
          )}
        </div>
      )}
      <Field label="Notities"><TextArea rows={2} value={e.notes} onChange={(ev) => setE({ ...e, notes: ev.target.value })} /></Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Annuleren</Button>
        <Button variant="primary" onClick={save} disabled={!!cat?.via}>{initial ? 'Opslaan' : 'Kost registreren'}</Button>
      </div>
    </div>
  );
}
