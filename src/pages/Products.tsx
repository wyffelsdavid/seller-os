import { useMemo, useState } from 'react';
import { Plus, Copy, Trash2, Download, ArrowLeft, Pencil, Package, Layers } from 'lucide-react';
import type { Product } from '../lib/types';
import { useStore } from '../lib/store';
import { newProduct } from '../lib/defaults';
import { Badge, Button, Card, Callout, DataTable, Field, Input, Modal, NumInput, PageHeader, Select, TextArea, Toggle, SectionTitle, Stat, useUi, cx, Empty } from '../components/ui';
import { unitEconomics, type UnitEconomics } from '../engine/products';
import { velocities } from '../engine/advisor';
import { computePnL } from '../engine/finance';
import { batchCalc, lineCalc, vatOn, estimatedUnitCost, productMap } from '../engine/core';
import { fmtEur, fmtPct, fmtNum, fmtDate, uid, todayISO } from '../lib/util';
import { downloadCsv } from '../lib/csv';
import { navigate } from '../lib/router';
import { PurchaseForm } from '../components/forms';

const STATUS: Record<string, { l: string; t: 'pos' | 'neutral' | 'warn' | 'neg' }> = {
  active: { l: 'Actief', t: 'pos' },
  draft: { l: 'Concept', t: 'neutral' },
  paused: { l: 'Gepauzeerd', t: 'warn' },
  discontinued: { l: 'Stopgezet', t: 'neg' },
};

export default function Products({ id }: { id?: string }) {
  if (id) return <ProductDetail id={id} />;
  return <ProductList />;
}

function ProductList() {
  const { data, inv, update } = useStore();
  const { confirm, toast } = useUi();
  const [edit, setEdit] = useState<Product | null>(null);
  const rows = useMemo(() => data.products.map((p) => ({ p, ue: unitEconomics(p, data, inv), st: inv.stock[p.id] })), [data, inv]);

  const duplicate = (p: Product) => {
    const c = { ...structuredClone(p), id: uid(), name: p.name + ' (kopie)', sku: p.sku ? p.sku + '-KOPIE' : '', ean: '', demo: undefined, createdAt: new Date().toISOString() };
    update((d) => { d.products.push(c as any); });
    toast('Product gedupliceerd');
  };
  const remove = async (ids: string[]) => {
    const used = ids.filter((id) => data.orders.some((o) => o.lines.some((l) => l.productId === id)) || data.batches.some((b) => b.productId === id) || data.products.some((p) => p.components.some((c) => c.productId === id)));
    if (used.length) {
      toast(`${used.length} product(en) hebben verkopen, aankopen of zitten in een bundel — zet ze op 'Stopgezet' i.p.v. te verwijderen`, 'warn');
      return;
    }
    if (!(await confirm(`${ids.length} product(en) definitief verwijderen?`, { danger: true, ok: 'Verwijderen' }))) return;
    update((d) => { d.products = d.products.filter((p) => !ids.includes(p.id)) as any; });
  };

  return (
    <div>
      <PageHeader
        title="Producten"
        subtitle="Productfiches met automatische marge-, break-even- en advertentieberekening."
        actions={
          <>
            <Button onClick={() => downloadCsv('producten.csv', data.products, [
              { header: 'Naam', value: (p) => p.name }, { header: 'SKU', value: (p) => p.sku }, { header: 'EAN', value: (p) => p.ean }, { header: 'Merk', value: (p) => p.brand }, { header: 'Categorie', value: (p) => p.category },
              { header: 'Leverancier', value: (p) => p.supplier }, { header: 'Inkoopprijs excl', value: (p) => p.purchasePriceExVat }, { header: 'Valuta', value: (p) => p.purchaseCurrency }, { header: 'Verkoopprijs incl', value: (p) => p.salePriceInclVat },
              { header: 'Btw %', value: (p) => p.vatRate }, { header: 'Commissie %', value: (p) => p.commissionPct }, { header: 'Commissie vast', value: (p) => p.commissionFixed }, { header: 'Logistiek', value: (p) => p.logisticsCost },
              { header: 'Kostprijs/st', value: (p) => unitEconomics(p, data, inv).landedCost }, { header: 'Bijdrage/st', value: (p) => unitEconomics(p, data, inv).contribution }, { header: 'Status', value: (p) => p.status },
            ], data.settings.csvDelimiter)}><Download size={15} />CSV</Button>
            <Button variant="primary" onClick={() => setEdit(newProduct(data.settings))}><Plus size={15} />Product</Button>
          </>
        }
      />
      <Card>
        <DataTable
          rows={rows}
          rowKey={(r) => r.p.id}
          search={(r) => `${r.p.name} ${r.p.sku} ${r.p.ean} ${r.p.brand} ${r.p.category}`}
          onRowClick={(r) => navigate('/producten/' + r.p.id)}
          initialSort={{ key: 'name', dir: 'asc' }}
          empty={<Empty icon={<Package size={36} />} title="Nog geen producten" text="Voeg je eerste product toe, of activeer de demomodus in Instellingen." action={<Button variant="primary" onClick={() => setEdit(newProduct(data.settings))}><Plus size={15} />Product toevoegen</Button>} />}
          bulk={(sel, clear) => (
            <>
              <Select className="!w-auto !py-1 !text-xs !rounded-full" value="" onChange={(e) => { const v = e.target.value; if (!v) return; update((d) => { for (const p of d.products) if (sel.some((s) => s.p.id === p.id)) p.status = v as any; }); clear(); }}>
                <option value="">Status wijzigen…</option>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}
              </Select>
              <Button size="sm" onClick={() => { sel.forEach((s) => duplicate(s.p)); clear(); }}><Copy size={13} />Dupliceren</Button>
              <Button size="sm" variant="danger" onClick={() => { remove(sel.map((s) => s.p.id)); clear(); }}><Trash2 size={13} /></Button>
            </>
          )}
          columns={[
            { key: 'name', header: 'Product', sort: (r) => r.p.name, render: (r) => (
              <div className="min-w-[160px]">
                <div className="font-medium flex items-center gap-1.5">{r.p.isBundle && <Layers size={13} className="text-accent" />}{r.p.name || <i className="text-ink-400">Naamloos</i>}</div>
                <div className="text-[11px] text-ink-500">{[r.p.sku, r.p.ean].filter(Boolean).join(' · ') || '—'}</div>
              </div>
            ) },
            { key: 'status', header: 'Status', hideOnMobile: true, sort: (r) => r.p.status, render: (r) => <div className="flex gap-1"><Badge tone={STATUS[r.p.status].t}>{STATUS[r.p.status].l}</Badge>{r.p.demo && <Badge tone="brand">Demo</Badge>}</div> },
            { key: 'price', header: 'Verkoopprijs', align: 'right', sort: (r) => r.p.salePriceInclVat, render: (r) => fmtEur(r.p.salePriceInclVat) },
            { key: 'cost', header: 'Kostprijs', align: 'right', hideOnMobile: true, sort: (r) => r.ue.landedCost, render: (r) => <span title={r.ue.landedCostSource === 'voorraad' ? 'Uit werkelijke voorraad' : 'Schatting productfiche'}>{fmtEur(r.ue.landedCost)}{r.ue.landedCostSource === 'productfiche' && <sup className="text-warn ml-0.5">*</sup>}</span> },
            { key: 'contrib', header: 'Bijdrage/st.', align: 'right', sort: (r) => r.ue.contribution, render: (r) => <span className={r.ue.contribution >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(r.ue.contribution)}</span> },
            { key: 'margin', header: 'Marge', align: 'right', sort: (r) => r.ue.contributionPct, render: (r) => fmtPct(r.ue.contributionPct) },
            { key: 'stock', header: 'Voorraad', align: 'right', sort: (r) => r.st?.qtyAvailable ?? 0, render: (r) => <span className={cx((r.st?.qtyAvailable ?? 0) <= r.p.minStock && !r.p.isBundle && 'text-warn font-medium')}>{fmtNum(r.st?.qtyAvailable ?? 0, 0)}</span> },
            { key: 'act', header: '', render: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}><button className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" title="Bewerken" onClick={() => setEdit(r.p)}><Pencil size={14} /></button><button className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" title="Dupliceren" onClick={() => duplicate(r.p)}><Copy size={14} /></button></div> },
          ]}
        />
        <p className="text-[11px] text-ink-400 mt-3">* Kostprijs uit productfiche (schatting) — nog geen voorraadbatch geregistreerd. Bijdrage = na commissie, logistiek, verwachte retourkost en gepland advertentiebudget, vóór vaste bedrijfskosten.</p>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && data.products.some((p) => p.id === edit.id) ? 'Product bewerken' : 'Nieuw product'} wide>
        {edit && <ProductEditor initial={edit} onDone={() => setEdit(null)} />}
      </Modal>
    </div>
  );
}

export function ProductEditor({ initial, onDone }: { initial: Product; onDone: () => void }) {
  const { data, inv, update } = useStore();
  const { toast } = useUi();
  const s = data.settings;
  const [p, setP] = useState<Product>(() => structuredClone(initial));
  const set = (patch: Partial<Product>) => setP((x) => ({ ...x, ...patch }));
  const ue = unitEconomics(p, { ...data, products: data.products.some((x) => x.id === p.id) ? data.products.map((x) => (x.id === p.id ? p : x)) : [...data.products, p] }, inv);
  const vEff = vatOn(s) ? p.vatRate : 0;
  const dupSku = p.sku && data.products.some((x) => x.sku === p.sku && x.id !== p.id);
  const dupEan = p.ean && data.products.some((x) => x.ean === p.ean && x.id !== p.id);
  const candidates = data.products.filter((x) => !x.isBundle && x.id !== p.id);

  const save = () => {
    if (!p.name.trim()) return toast('Productnaam is verplicht', 'neg');
    if (p.isBundle && !p.components.length) return toast('Voeg minstens één component toe aan de bundel', 'neg');
    update((d) => {
      const i = d.products.findIndex((x) => x.id === p.id);
      if (i >= 0) d.products[i] = p as any;
      else d.products.push(p as any);
    });
    toast('Product opgeslagen');
    onDone();
  };

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle title="Basisgegevens" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Productnaam" className="sm:col-span-2"><Input value={p.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></Field>
          <Field label="Status">
            <Select value={p.status} onChange={(e) => set({ status: e.target.value as any })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</Select>
          </Field>
          <Field label="SKU" warn={dupSku ? 'SKU bestaat al' : undefined}><Input value={p.sku} onChange={(e) => set({ sku: e.target.value })} /></Field>
          <Field label="EAN" warn={dupEan ? 'EAN bestaat al' : p.ean && !/^\d{8,14}$/.test(p.ean) ? 'EAN bevat normaal 8–14 cijfers' : undefined}><Input value={p.ean} onChange={(e) => set({ ean: e.target.value.trim() })} inputMode="numeric" /></Field>
          <Field label="Merk"><Input value={p.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
          <Field label="Productcategorie"><Input value={p.category} onChange={(e) => set({ category: e.target.value })} list="cats" /></Field>
          <datalist id="cats">{[...new Set(data.products.map((x) => x.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
          <Field label="Leverancier"><Input value={p.supplier} onChange={(e) => set({ supplier: e.target.value })} /></Field>
          <div className="flex items-end pb-1"><Toggle checked={p.isBundle} onChange={(v) => set({ isBundle: v })} label="Dit is een bundel" /></div>
          <Field label="Productomschrijving" className="sm:col-span-3"><TextArea rows={2} value={p.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        </div>
      </section>

      {p.isBundle && (
        <section>
          <SectionTitle title="Bundelcomponenten" subtitle="Bij verkoop van de bundel daalt de voorraad van elk onderdeel." />
          <div className="space-y-2">
            {p.components.map((c, i) => (
              <div key={i} className="flex gap-2 items-center">
                <Select value={c.productId} onChange={(e) => set({ components: p.components.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)) })} className="flex-1">
                  <option value="">— Kies onderdeel —</option>
                  {candidates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
                <NumInput value={c.qty} onChange={(v) => set({ components: p.components.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.round(v)) } : x)) })} className="w-24" suffix="st." />
                <span className="text-xs text-ink-500 w-24 text-right tabular-nums">{fmtEur((inv.stock[c.productId]?.avgUnitCost ?? 0) * c.qty)}</span>
                <button className="p-2 text-neg" onClick={() => set({ components: p.components.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
              </div>
            ))}
            <Button size="sm" onClick={() => set({ components: [...p.components, { productId: '', qty: 1 }] })}><Plus size={14} />Onderdeel</Button>
          </div>
        </section>
      )}

      <section>
        <SectionTitle title="Aankoop" subtitle={p.isBundle ? 'Bij een bundel: enkel extra bundelkosten (bv. bundelverpakking) per stuk.' : 'Schattingen per eenheid — werkelijke kostprijs komt uit je voorraadbatches.'} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {!p.isBundle && (
            <>
              <Field label="Inkoopprijs excl. btw"><NumInput value={p.purchasePriceExVat} onChange={(v) => set({ purchasePriceExVat: v })} suffix={p.purchaseCurrency === 'EUR' ? '€' : p.purchaseCurrency} /></Field>
              <Field label="Inkoopprijs incl. btw"><NumInput value={p.purchasePriceExVat * (1 + p.purchaseVatRate / 100)} onChange={(v) => set({ purchasePriceExVat: v / (1 + p.purchaseVatRate / 100) })} suffix={p.purchaseCurrency === 'EUR' ? '€' : p.purchaseCurrency} /></Field>
              <Field label="Btw op inkoop">
                <Select value={p.purchaseVatRate} onChange={(e) => set({ purchaseVatRate: +e.target.value })}>{s.vatRates.map((r) => <option key={r} value={r}>{r}%</option>)}</Select>
              </Field>
              <Field label="Inkoopvaluta">
                <Select value={p.purchaseCurrency} onChange={(e) => set({ purchaseCurrency: e.target.value, fxRate: e.target.value === 'EUR' ? 1 : p.fxRate })}>{['EUR', 'USD', 'GBP', 'CNY', 'PLN'].map((c) => <option key={c}>{c}</option>)}</Select>
              </Field>
              {p.purchaseCurrency !== 'EUR' && <Field label={`Wisselkoers (EUR per ${p.purchaseCurrency})`}><NumInput value={p.fxRate} onChange={(v) => set({ fxRate: v })} /></Field>}
              <Field label="Transport/st."><NumInput value={p.transportCost} onChange={(v) => set({ transportCost: v })} suffix="€" /></Field>
              <Field label="Douane/st."><NumInput value={p.customsCost} onChange={(v) => set({ customsCost: v })} suffix="€" /></Field>
            </>
          )}
          <Field label="Verpakking/st."><NumInput value={p.packagingCost} onChange={(v) => set({ packagingCost: v })} suffix="€" /></Field>
          <Field label="Andere aankoopkosten/st."><NumInput value={p.otherPurchaseCost} onChange={(v) => set({ otherPurchaseCost: v })} suffix="€" /></Field>
          <Field label="Levertermijn"><NumInput value={p.leadTimeDays} onChange={(v) => set({ leadTimeDays: Math.round(v) })} suffix="dagen" /></Field>
        </div>
        <div className="mt-3"><Toggle checked={p.costsEstimated} onChange={(v) => set({ costsEstimated: v })} label="Kostprijs en tarieven zijn nog schattingen" /></div>
      </section>

      <section>
        <SectionTitle title="Verkoop & bol.com" subtitle="Vul de tarieven in volgens je eigen bol-contract/tarievenoverzicht. De app gebruikt geen officiële bol-tarieven." />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Verkoopprijs incl. btw"><NumInput value={p.salePriceInclVat} onChange={(v) => set({ salePriceInclVat: v })} suffix="€" /></Field>
          <Field label="Verkoopprijs excl. btw"><NumInput value={p.salePriceInclVat / (1 + vEff / 100)} onChange={(v) => set({ salePriceInclVat: v * (1 + vEff / 100) })} suffix="€" /></Field>
          <Field label="Btw-percentage">
            <Select value={p.vatRate} onChange={(e) => set({ vatRate: +e.target.value })}>{s.vatRates.map((r) => <option key={r} value={r}>{r}%</option>)}</Select>
          </Field>
          <Field label={`Commissie % (op prijs ${s.commissionBase === 'incl' ? 'incl.' : 'excl.'} btw)`}><NumInput value={p.commissionPct} onChange={(v) => set({ commissionPct: v })} suffix="%" /></Field>
          <Field label="Vaste commissie/st."><NumInput value={p.commissionFixed} onChange={(v) => set({ commissionFixed: v })} suffix="€" /></Field>
          <Field label="Logistiek via bol/st."><NumInput value={p.logisticsCost} onChange={(v) => set({ logisticsCost: v })} suffix="€" /></Field>
          <Field label="Verwacht retour %"><NumInput value={p.expectedReturnPct} onChange={(v) => set({ expectedReturnPct: v })} suffix="%" /></Field>
          <Field label="Retourkost/retour"><NumInput value={p.returnCostPerUnit} onChange={(v) => set({ returnCostPerUnit: v })} suffix="€" /></Field>
          <Field label="Advertentiebudget/verkoop"><NumInput value={p.adBudgetPerUnit} onChange={(v) => set({ adBudgetPerUnit: v })} suffix="€" /></Field>
          {!p.isBundle && (
            <>
              <Field label="Minimumvoorraad"><NumInput value={p.minStock} onChange={(v) => set({ minStock: Math.round(v) })} suffix="st." /></Field>
              <Field label="Gewenste voorraad"><NumInput value={p.desiredStock} onChange={(v) => set({ desiredStock: Math.round(v) })} suffix="st." /></Field>
            </>
          )}
        </div>
      </section>

      <UnitEconomicsPanel ue={ue} />

      <div className="flex justify-end gap-2 sticky bottom-0 bg-white dark:bg-ink-900 py-3">
        <Button onClick={onDone}>Annuleren</Button>
        <Button variant="primary" onClick={save}>Opslaan</Button>
      </div>
    </div>
  );
}

function UnitEconomicsPanel({ ue }: { ue: UnitEconomics }) {
  return (
    <div className="rounded-2xl bg-ink-50 dark:bg-ink-800/60 p-4">
      <div className="text-xs font-medium text-ink-500 mb-3">Automatische berekening per verkochte eenheid {ue.landedCostSource === 'productfiche' && <Badge tone="warn">kostprijs geschat</Badge>}</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Stat label="Totale kostprijs/eenheid" value={fmtEur(ue.landedCost)} sub={ue.landedCostSource === 'voorraad' ? 'uit voorraad' : 'uit productfiche'} />
        <Stat label="Verkoopprijs excl. btw" value={fmtEur(ue.salePriceEx)} />
        <Stat label="Brutomarge" value={fmtEur(ue.grossMargin)} sub={fmtPct(ue.grossMarginPct)} tone={ue.grossMargin >= 0 ? 'pos' : 'neg'} />
        <Stat label="Bijdrage/verkoop" value={fmtEur(ue.contribution)} sub={`${fmtPct(ue.contributionPct)} · vóór vaste kosten`} tone={ue.contribution >= 0 ? 'pos' : 'neg'} />
        <Stat label="Break-even prijs (incl. btw)" value={Number.isFinite(ue.breakEvenPriceIncl) ? fmtEur(ue.breakEvenPriceIncl) : '—'} sub={`zonder adv.: ${Number.isFinite(ue.breakEvenPriceInclNoAds) ? fmtEur(ue.breakEvenPriceInclNoAds) : '—'}`} />
        <Stat label="Max. advertentiekost/verkoop" value={fmtEur(ue.maxAdCostPerSale)} sub={`break-even ACoS ${fmtPct(ue.breakEvenAcos)}`} />
        <Stat label="Max. CPC" value={ue.maxCpc !== null ? fmtEur(ue.maxCpc) : '—'} sub={ue.conversionRate !== null ? `conversie ${fmtPct(ue.conversionRate * 100)}` : 'min. 50 klikken nodig'} />
        <Stat label="Rendement op productkapitaal" value={fmtPct(ue.roiPct)} sub="bijdrage / kostprijs" tone={ue.roiPct >= 0 ? 'pos' : 'neg'} />
      </div>
      <div className="mt-3 text-[11px] text-ink-500">Kosten per stuk: commissie {fmtEur(ue.commission)} · logistiek {fmtEur(ue.logistics)} · verwachte retourkost {fmtEur(ue.expectedReturnCost)} · advertentie {fmtEur(ue.adPerUnit)}</div>
    </div>
  );
}

function ProductDetail({ id }: { id: string }) {
  const { data, inv } = useStore();
  const [edit, setEdit] = useState(false);
  const [buy, setBuy] = useState(false);
  const p = data.products.find((x) => x.id === id);
  if (!p) return <Empty title="Product niet gevonden" action={<Button onClick={() => navigate('/producten')}>Terug</Button>} />;
  const ue = unitEconomics(p, data, inv);
  const st = inv.stock[p.id];
  const vel = velocities(data)[p.id];
  const all = computePnL(data, inv, { from: '2000-01-01', to: todayISO() }).byProduct[p.id];
  const batches = data.batches.filter((b) => b.productId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const sales = data.orders.flatMap((o) => o.lines.filter((l) => l.productId === p.id).map((l) => ({ o, l, c: lineCalc(l, data.settings), cogs: inv.lineCogs[l.id]?.cost ?? 0 }))).sort((a, b) => b.o.date.localeCompare(a.o.date));
  const bundles = data.products.filter((b) => b.components.some((c) => c.productId === p.id));
  const est = estimatedUnitCost(p, productMap(data), data.settings);

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/producten')} className="text-sm text-accent flex items-center gap-1 no-print"><ArrowLeft size={15} />Producten</button>
      <PageHeader
        title={p.name}
        subtitle={[p.brand, p.category, p.sku && `SKU ${p.sku}`, p.ean && `EAN ${p.ean}`].filter(Boolean).join(' · ')}
        actions={<>{!p.isBundle && <Button onClick={() => setBuy(true)}><Plus size={15} />Aankoop</Button>}<Button variant="primary" onClick={() => setEdit(true)}><Pencil size={15} />Bewerken</Button></>}
      />
      {p.costsEstimated && <Callout tone="warn">De kostprijs en/of bol-tarieven van dit product zijn gemarkeerd als <b>schatting</b>.</Callout>}
      <UnitEconomicsPanel ue={ue} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card><Stat label="Beschikbare voorraad" value={fmtNum(st?.qtyAvailable ?? 0, 0) + ' st.'} sub={`bol ${st?.qtyBol ?? 0} · eigen ${st?.qtyOwn ?? 0}`} /></Card>
        <Card><Stat label="Voorraadwaarde" value={fmtEur(st?.value ?? 0)} sub={`gem. ${fmtEur(st?.avgUnitCost ?? 0)}/st. (fiche: ${fmtEur(est)})`} /></Card>
        <Card><Stat label="Verkoopsnelheid" value={`${fmtNum(vel?.perWeek ?? 0, 1)}/week`} sub={`retour ${fmtPct(vel?.returnRatePct ?? 0)}`} /></Card>
        <Card><Stat label="Totale bijdrage (alle tijd)" value={fmtEur(all?.contribution ?? 0)} tone={(all?.contribution ?? 0) >= 0 ? 'pos' : 'neg'} sub={`omzet excl. ${fmtEur(all?.revenueEx ?? 0)}`} /></Card>
      </div>
      {p.isBundle && (
        <Card>
          <SectionTitle title="Bundelcomponenten" />
          {p.components.map((c) => {
            const cp = data.products.find((x) => x.id === c.productId);
            return <div key={c.productId} className="flex justify-between text-sm py-1"><a className="text-accent" href={'#/producten/' + c.productId}>{c.qty} × {cp?.name}</a><span className="tabular-nums">{fmtEur((inv.stock[c.productId]?.avgUnitCost ?? 0) * c.qty)} · voorraad {inv.stock[c.productId]?.qtyAvailable ?? 0}</span></div>;
          })}
        </Card>
      )}
      {bundles.length > 0 && <Callout tone="info">Onderdeel van bundel(s): {bundles.map((b) => b.name).join(', ')}. Bundelverkopen verlagen ook deze voorraad.</Callout>}
      {!p.isBundle && (
        <Card>
          <SectionTitle title="Voorraadbatches" subtitle={`Waardering: ${inv.method === 'FIFO' ? 'FIFO' : 'gewogen gemiddelde'}`} />
          <DataTable rows={batches} rowKey={(b) => b.id} columns={[
            { key: 'd', header: 'Datum', render: (b) => fmtDate(b.date), sort: (b) => b.date },
            { key: 's', header: 'Leverancier', render: (b) => b.supplier || '—', hideOnMobile: true },
            { key: 'q', header: 'Aantal', align: 'right', render: (b) => b.qty },
            { key: 'u', header: 'Kostprijs/st.', align: 'right', render: (b) => fmtEur(batchCalc(b).unitCost) },
            { key: 't', header: 'Totaal', align: 'right', render: (b) => fmtEur(batchCalc(b).totalCost) },
            { key: 'st', header: 'Status', render: (b) => <Badge tone={b.status === 'received' ? 'pos' : 'accent'}>{b.status === 'received' ? 'Ontvangen' : b.status === 'in_transit' ? 'Onderweg' : 'Besteld'}</Badge> },
          ]} empty={<Empty title="Nog geen aankopen" />} />
        </Card>
      )}
      <Card>
        <SectionTitle title="Verkopen" />
        <DataTable rows={sales} rowKey={(r) => r.l.id} columns={[
          { key: 'd', header: 'Datum', render: (r) => fmtDate(r.o.date), sort: (r) => r.o.date },
          { key: 'n', header: 'Order', render: (r) => r.o.orderNumber },
          { key: 'q', header: 'Aantal', align: 'right', render: (r) => <>{r.l.qty}{r.l.returnedQty > 0 && <span className="text-warn"> (−{r.l.returnedQty})</span>}</> },
          { key: 'r', header: 'Omzet excl.', align: 'right', render: (r) => fmtEur(r.c.netRevenueEx) },
          { key: 'p', header: 'Winst', align: 'right', render: (r) => { const w = r.c.netRevenueEx - r.cogs - r.c.commissionCost - r.c.logisticsCost - r.c.returnCost - r.c.otherCosts; return <span className={w >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(w)}</span>; } },
        ]} empty={<Empty title="Nog geen verkopen" />} />
      </Card>
      <Modal open={edit} onClose={() => setEdit(false)} title="Product bewerken" wide>{edit && <ProductEditor initial={p} onDone={() => setEdit(false)} />}</Modal>
      <Modal open={buy} onClose={() => setBuy(false)} title={`Aankoop — ${p.name}`} wide>{buy && <PurchaseForm presetProductId={p.id} onDone={() => setBuy(false)} />}</Modal>
    </div>
  );
}
