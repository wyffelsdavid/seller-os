import { useMemo, useState } from 'react';
import { Plus, Download, PackageOpen, Trash2, Pencil, Truck, CheckCircle2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { Badge, Button, Card, DataTable, Field, Input, Modal, NumInput, PageHeader, Select, Tabs, Kpi, Empty, useUi, Callout } from '../components/ui';
import { PurchaseForm } from '../components/forms';
import { batchCalc } from '../engine/core';
import { reorderAdvice } from '../engine/advisor';
import { newAdjustment } from '../lib/defaults';
import type { StockAdjustment, AdjustmentType, Batch } from '../lib/types';
import { fmtEur, fmtDate, fmtNum, sum, todayISO } from '../lib/util';
import { downloadCsv } from '../lib/csv';
import { stockCapital } from '../engine/finance';
import type { Trace } from '../lib/types';

const ADJ: Record<AdjustmentType, string> = {
  damaged: 'Beschadigd',
  lost: 'Verloren',
  correction: 'Correctie (+/−)',
  transfer_to_bol: 'Verplaatst naar bol (LVB)',
  transfer_to_own: 'Terug naar eigen voorraad',
};

export default function Inventory() {
  const { data, inv, update } = useStore();
  const { confirm, toast } = useUi();
  const [tab, setTab] = useState<'overview' | 'purchases' | 'moves' | 'reorder'>('overview');
  const [purchase, setPurchase] = useState<null | { ref?: string; opening?: boolean }>(null);
  const [adj, setAdj] = useState<StockAdjustment | null>(null);
  const sc = stockCapital(data, inv);
  const rows = data.products.filter((p) => !p.isBundle).map((p) => ({ p, s: inv.stock[p.id] }));
  const reorder = useMemo(() => reorderAdvice(data, inv), [data, inv]);
  const purchases = useMemo(() => {
    const g = new Map<string, Batch[]>();
    for (const b of data.batches) g.set(b.purchaseRef, [...(g.get(b.purchaseRef) || []), b]);
    return [...g.entries()].map(([ref, bs]) => ({ ref, bs, first: bs[0], total: sum(bs.map((b) => batchCalc(b).totalCost)), cash: sum(bs.map((b) => batchCalc(b).cashOut)), qty: sum(bs.map((b) => b.qty)) }));
  }, [data.batches]);

  const valueTrace: Trace = {
    title: 'Geld vast in voorraad', value: sc.total, formula: 'voorraad in huis/bij bol + reeds betaalde, nog niet ontvangen aankopen', status: 'actual',
    parts: [{ label: 'Ontvangen voorraad (bol + eigen)', value: sc.onHand, sign: '+' }, { label: 'Betaald maar nog niet ontvangen', value: sc.prepaid, sign: '+' }, { label: 'Totaal', value: sc.total, sign: '=' }],
    notes: [`Besteld (nog niet betaald/ontvangen): ${fmtEur(sc.ordered)}`, `Onderweg: ${fmtEur(sc.inTransit)}`],
  };

  const setStatus = (ref: string, status: Batch['status']) => {
    update((d) => {
      for (const b of d.batches) if (b.purchaseRef === ref) { b.status = status; if (status === 'received' && !b.receivedDate) b.receivedDate = todayISO(); }
    });
    toast(status === 'received' ? 'Ontvangen — voorraad bijgewerkt' : 'Status bijgewerkt');
  };

  return (
    <div>
      <PageHeader title="Voorraad" subtitle={`Waardering: ${inv.method === 'FIFO' ? 'FIFO (first in, first out)' : 'gewogen gemiddelde kostprijs'} — wijzig in Instellingen.`} actions={
        <>
          <Button onClick={() => setAdj(newAdjustment({ location: data.settings.fulfilment === 'lvb' ? 'bol' : 'own' }))}>Mutatie</Button>
          <Button onClick={() => setPurchase({ opening: true })}>Beginvoorraad</Button>
          <Button variant="primary" onClick={() => setPurchase({})}><Plus size={15} />Aankoop</Button>
        </>
      } />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Kpi label="Voorraadwaarde (ontvangen)" value={sc.onHand} trace={valueTrace} />
        <Kpi label="Geld vast in voorraad" value={sc.total} trace={valueTrace} />
        <Kpi label="Besteld bij leverancier" value={sc.ordered} />
        <Kpi label="Onderweg" value={sc.inTransit} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'overview', label: 'Overzicht', count: rows.length },
        { value: 'purchases', label: 'Aankopen & batches', count: purchases.length },
        { value: 'moves', label: 'Mutaties', count: data.adjustments.length },
        { value: 'reorder', label: 'Herbestellen', count: reorder.filter((r) => r.urgency === 'critical' || r.urgency === 'soon').length },
      ]} />

      {tab === 'overview' && (
        <Card>
          <DataTable rows={rows} rowKey={(r) => r.p.id} search={(r) => `${r.p.name} ${r.p.sku} ${r.p.ean}`} initialSort={{ key: 'value', dir: 'desc' }}
            toolbar={<Button size="sm" onClick={() => downloadCsv('voorraad.csv', rows, [
              { header: 'Product', value: (r) => r.p.name }, { header: 'SKU', value: (r) => r.p.sku }, { header: 'Bij leverancier', value: (r) => r.s.qtyOrdered }, { header: 'Onderweg', value: (r) => r.s.qtyInTransit },
              { header: 'Eigen', value: (r) => r.s.qtyOwn }, { header: 'Bij bol', value: (r) => r.s.qtyBol }, { header: 'Beschikbaar', value: (r) => r.s.qtyAvailable }, { header: 'Gem. kostprijs', value: (r) => r.s.avgUnitCost }, { header: 'Waarde', value: (r) => r.s.value },
            ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>}
            empty={<Empty icon={<PackageOpen size={36} />} title="Nog geen producten" />}
            columns={[
              { key: 'name', header: 'Product', sort: (r) => r.p.name, render: (r) => <a href={'#/producten/' + r.p.id} className="font-medium hover:text-accent">{r.p.name}</a> },
              { key: 'sup', header: 'Bij leverancier', align: 'right', hideOnMobile: true, sort: (r) => r.s.qtyOrdered, render: (r) => r.s.qtyOrdered || '—' },
              { key: 'tr', header: 'Onderweg', align: 'right', hideOnMobile: true, sort: (r) => r.s.qtyInTransit, render: (r) => r.s.qtyInTransit || '—' },
              { key: 'own', header: 'Eigen', align: 'right', sort: (r) => r.s.qtyOwn, render: (r) => fmtNum(r.s.qtyOwn, 0) },
              { key: 'bol', header: 'Bij bol', align: 'right', sort: (r) => r.s.qtyBol, render: (r) => fmtNum(r.s.qtyBol, 0) },
              { key: 'av', header: 'Beschikbaar', align: 'right', sort: (r) => r.s.qtyAvailable, render: (r) => <span className={r.s.qtyAvailable < 0 ? 'text-neg font-semibold' : r.s.qtyAvailable <= r.p.minStock ? 'text-warn font-semibold' : 'font-semibold'}>{fmtNum(r.s.qtyAvailable, 0)}</span> },
              { key: 'min', header: 'Min / gewenst', align: 'right', hideOnMobile: true, render: (r) => `${r.p.minStock} / ${r.p.desiredStock}` },
              { key: 'avg', header: 'Gem. kostprijs', align: 'right', hideOnMobile: true, sort: (r) => r.s.avgUnitCost, render: (r) => fmtEur(r.s.avgUnitCost) },
              { key: 'value', header: 'Waarde', align: 'right', sort: (r) => r.s.value, render: (r) => fmtEur(r.s.value) },
            ]} />
          {rows.some((r) => r.s.soldWithoutStock > 0) && <div className="mt-4"><Callout tone="bad" title="Verkocht zonder geregistreerde voorraad">Voor sommige producten werden meer stuks verkocht dan er voorraad geregistreerd is. Registreer de ontbrekende aankoop of beginvoorraad — tot dan wordt een geschatte kostprijs gebruikt.</Callout></div>}
          <p className="text-[11px] text-ink-400 mt-3">Bundels hebben geen eigen voorraad: hun beschikbaarheid volgt uit de onderdelen.</p>
        </Card>
      )}

      {tab === 'purchases' && (
        <Card>
          <DataTable rows={purchases} rowKey={(r) => r.ref} search={(r) => `${r.first.supplier} ${r.first.invoiceNo} ${r.bs.map((b) => data.products.find((p) => p.id === b.productId)?.name).join(' ')}`} initialSort={{ key: 'date', dir: 'desc' }}
            toolbar={<Button size="sm" onClick={() => downloadCsv('aankopen.csv', data.batches, [
              { header: 'Datum', value: (b) => b.date }, { header: 'Leverancier', value: (b) => b.supplier }, { header: 'Factuur', value: (b) => b.invoiceNo }, { header: 'Product', value: (b) => data.products.find((p) => p.id === b.productId)?.name },
              { header: 'Aantal', value: (b) => b.qty }, { header: 'Prijs/st', value: (b) => b.unitPriceExVat }, { header: 'Valuta', value: (b) => b.currency }, { header: 'Transport', value: (b) => b.transportCost }, { header: 'Douane', value: (b) => b.customsDuties },
              { header: 'Overige', value: (b) => b.otherCosts }, { header: 'Btw', value: (b) => b.vatAmount }, { header: 'Invoer-btw', value: (b) => b.importVat }, { header: 'Kostprijs totaal', value: (b) => batchCalc(b).totalCost }, { header: 'Status', value: (b) => b.status }, { header: 'Betaald', value: (b) => b.paid },
            ], data.settings.csvDelimiter)}><Download size={13} />CSV</Button>}
            empty={<Empty title="Nog geen aankopen" text="Registreer je eerste voorraadaankoop." />}
            bulk={(sel, clear) => (
              <>
                <Button size="sm" onClick={() => { sel.forEach((r) => setStatus(r.ref, 'received')); clear(); }}><CheckCircle2 size={13} />Ontvangen</Button>
                <Button size="sm" onClick={() => { update((d) => { for (const b of d.batches) if (sel.some((s) => s.ref === b.purchaseRef) && !b.isOpening) { b.paid = true; b.paidDate = b.paidDate ?? todayISO(); } }); clear(); }}>Betaald</Button>
                <Button size="sm" variant="danger" onClick={async () => { if (await confirm(`${sel.length} aankoop/aankopen verwijderen? De voorraad en kostprijzen worden herberekend.`, { danger: true, ok: 'Verwijderen' })) { update((d) => { d.batches = d.batches.filter((b) => !sel.some((s) => s.ref === b.purchaseRef)) as any; }); clear(); } }}><Trash2 size={13} /></Button>
              </>
            )}
            columns={[
              { key: 'date', header: 'Datum', sort: (r) => r.first.date, render: (r) => fmtDate(r.first.date) },
              { key: 'sup', header: 'Leverancier', render: (r) => <div><div className="font-medium">{r.first.supplier || '—'}{r.first.isOpening && <Badge className="ml-1">Beginvoorraad</Badge>}{r.first.demo && <Badge tone="brand" className="ml-1">Demo</Badge>}</div><div className="text-[11px] text-ink-500">{r.bs.map((b) => `${b.qty}× ${data.products.find((p) => p.id === b.productId)?.name ?? '?'}`).join(', ')}</div></div> },
              { key: 'total', header: 'Kostprijs (actief)', align: 'right', sort: (r) => r.total, render: (r) => fmtEur(r.total) },
              { key: 'cash', header: 'Cash', align: 'right', hideOnMobile: true, render: (r) => fmtEur(r.cash) },
              { key: 'st', header: 'Status', render: (r) => (
                <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                  <Badge tone={r.first.status === 'received' ? 'pos' : 'accent'}>{r.first.status === 'received' ? 'Ontvangen' : r.first.status === 'in_transit' ? 'Onderweg' : 'Besteld'}</Badge>
                  {!r.first.isOpening && <Badge tone={r.first.paid ? 'neutral' : 'warn'}>{r.first.paid ? 'Betaald' : 'Open'}</Badge>}
                  {r.first.costsEstimated && <Badge tone="warn">Geschat</Badge>}
                </div>
              ) },
              { key: 'a', header: '', render: (r) => (
                <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  {r.first.status !== 'received' && <button title="Markeer ontvangen" className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => setStatus(r.ref, r.first.status === 'ordered' ? 'in_transit' : 'received')}>{r.first.status === 'ordered' ? <Truck size={14} /> : <CheckCircle2 size={14} />}</button>}
                  <button title="Bewerken" className="p-1.5 rounded-full hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => setPurchase({ ref: r.ref })}><Pencil size={14} /></button>
                </div>
              ) },
            ]} />
        </Card>
      )}

      {tab === 'moves' && (
        <Card>
          <DataTable rows={data.adjustments} rowKey={(a) => a.id} initialSort={{ key: 'd', dir: 'desc' }}
            empty={<Empty title="Geen mutaties" text="Registreer beschadigde of verloren producten, correcties en verplaatsingen naar bol." />}
            bulk={(sel, clear) => <Button size="sm" variant="danger" onClick={async () => { if (await confirm(`${sel.length} mutatie(s) verwijderen?`, { danger: true })) { update((d) => { d.adjustments = d.adjustments.filter((a) => !sel.some((s) => s.id === a.id)) as any; }); clear(); } }}><Trash2 size={13} /></Button>}
            onRowClick={(a) => setAdj(a)}
            columns={[
              { key: 'd', header: 'Datum', sort: (a) => a.date, render: (a) => fmtDate(a.date) },
              { key: 'p', header: 'Product', render: (a) => data.products.find((p) => p.id === a.productId)?.name ?? '?' },
              { key: 't', header: 'Type', render: (a) => <Badge tone={a.type === 'damaged' || a.type === 'lost' ? 'neg' : 'neutral'}>{ADJ[a.type]}</Badge> },
              { key: 'q', header: 'Aantal', align: 'right', render: (a) => a.qty },
              { key: 'v', header: 'Waarde-impact', align: 'right', render: (a) => { const w = inv.writeOffs.find((x) => x.date === a.date && x.productId === a.productId && x.type === a.type); return w ? <span className={w.value > 0 ? 'text-neg' : 'text-pos'}>{fmtEur(-w.value)}</span> : '—'; } },
              { key: 'n', header: 'Notitie', hideOnMobile: true, render: (a) => <span className="text-ink-500">{a.note}</span> },
            ]} />
        </Card>
      )}

      {tab === 'reorder' && (
        <Card>
          <Callout tone="info">Gebaseerd op de verkopen van de laatste {data.settings.salesLookbackDays} dagen (bundelverkopen tellen mee voor de onderdelen), veiligheidsvoorraad van {data.settings.safetyDays} dagen en een bestelling die levertermijn + {data.settings.coverDays} dagen dekt.</Callout>
          <div className="mt-4">
            <DataTable rows={reorder} rowKey={(r) => r.product.id} columns={[
              { key: 'p', header: 'Product', render: (r) => <a className="font-medium hover:text-accent" href={'#/producten/' + r.product.id}>{r.product.name}</a> },
              { key: 'u', header: 'Status', render: (r) => <Badge tone={r.urgency === 'critical' ? 'neg' : r.urgency === 'soon' ? 'warn' : r.urgency === 'overstock' ? 'accent' : r.urgency === 'ok' ? 'pos' : 'neutral'}>{{ critical: 'Dringend', soon: 'Binnenkort', ok: 'OK', overstock: 'Overstock', no_data: 'Geen data' }[r.urgency]}</Badge> },
              { key: 'v', header: 'Per week', align: 'right', render: (r) => fmtNum(r.perWeek, 1) },
              { key: 's', header: 'Voorraad', align: 'right', render: (r) => <>{r.stock}{r.incoming > 0 && <span className="text-ink-400"> +{r.incoming}</span>}</> },
              { key: 'c', header: 'Dekking', align: 'right', render: (r) => (r.daysOfCover === null ? '—' : `${Math.floor(r.daysOfCover)} d`) },
              { key: 'l', header: 'Levertermijn', align: 'right', hideOnMobile: true, render: (r) => `${r.leadTime} d` },
              { key: 'sf', header: 'Veiligheid', align: 'right', hideOnMobile: true, render: (r) => r.safetyStock },
              { key: 'q', header: 'Advies', align: 'right', render: (r) => (r.recommendedQty ? <b>{r.recommendedQty} st.</b> : '—') },
              { key: 'i', header: 'Investering', align: 'right', render: (r) => (r.investment ? fmtEur(r.investment) : '—') },
              { key: 'r', header: 'Waarom', hideOnMobile: true, render: (r) => <span className="text-xs text-ink-500">{r.reason}</span> },
            ]} />
          </div>
        </Card>
      )}

      <Modal open={!!purchase} onClose={() => setPurchase(null)} title={purchase?.opening ? 'Beginvoorraad' : purchase?.ref ? 'Aankoop bewerken' : 'Aankoop voorraad'} wide>
        {purchase && <PurchaseForm initialRef={purchase.ref} opening={purchase.opening} onDone={() => setPurchase(null)} />}
      </Modal>
      <Modal open={!!adj} onClose={() => setAdj(null)} title="Voorraadmutatie">
        {adj && <AdjustmentForm initial={adj} onDone={() => setAdj(null)} />}
      </Modal>
    </div>
  );
}

function AdjustmentForm({ initial, onDone }: { initial: StockAdjustment; onDone: () => void }) {
  const { data, update } = useStore();
  const { toast, confirm } = useUi();
  const [a, setA] = useState(initial);
  const exists = data.adjustments.some((x) => x.id === a.id);
  const save = () => {
    if (!a.productId || !a.qty) return toast('Product en aantal zijn verplicht', 'neg');
    update((d) => {
      const i = d.adjustments.findIndex((x) => x.id === a.id);
      if (i >= 0) d.adjustments[i] = a; else d.adjustments.push(a);
    });
    toast('Mutatie geregistreerd');
    onDone();
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Product" className="col-span-2">
          <Select value={a.productId} onChange={(e) => setA({ ...a, productId: e.target.value })}>
            <option value="">— Kies —</option>
            {data.products.filter((p) => !p.isBundle).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Type">
          <Select value={a.type} onChange={(e) => setA({ ...a, type: e.target.value as AdjustmentType })}>{Object.entries(ADJ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </Field>
        <Field label="Datum"><Input type="date" value={a.date} onChange={(e) => setA({ ...a, date: e.target.value })} /></Field>
        <Field label={a.type === 'correction' ? 'Aantal (+ of −)' : 'Aantal'}><NumInput value={a.qty} onChange={(v) => setA({ ...a, qty: Math.round(v) })} /></Field>
        {!a.type.startsWith('transfer') && (
          <Field label="Locatie">
            <Select value={a.location} onChange={(e) => setA({ ...a, location: e.target.value as any })}><option value="bol">Bij bol</option><option value="own">Eigen voorraad</option></Select>
          </Field>
        )}
        <Field label="Notitie" className="col-span-2"><Input value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></Field>
      </div>
      {(a.type === 'damaged' || a.type === 'lost') && <Callout tone="warn">De kostprijs van deze stuks wordt als voorraadverlies in het resultaat verwerkt.</Callout>}
      <div className="flex justify-between">
        {exists ? <Button variant="danger" onClick={async () => { if (await confirm('Mutatie verwijderen?', { danger: true })) { update((d) => { d.adjustments = d.adjustments.filter((x) => x.id !== a.id) as any; }); onDone(); } }}><Trash2 size={14} /></Button> : <span />}
        <div className="flex gap-2"><Button onClick={onDone}>Annuleren</Button><Button variant="primary" onClick={save}>Opslaan</Button></div>
      </div>
    </div>
  );
}
