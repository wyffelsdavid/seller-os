import { useMemo, useState } from 'react';
import { Plus, Upload, Download, Trash2, ShoppingCart, Banknote } from 'lucide-react';
import { useStore } from '../lib/store';
import { usePeriod, PeriodPicker } from '../components/Period';
import { Badge, Button, Card, DataTable, Kpi, Modal, PageHeader, Segmented, Empty, useUi, cx } from '../components/ui';
import { OrderForm } from '../components/forms';
import { CsvImport } from '../components/CsvImport';
import { lineCalc } from '../engine/core';
import { computePnL, pnlTraces } from '../engine/finance';
import { campaignMetrics } from '../engine/ads';
import type { Order } from '../lib/types';
import { fmtEur, fmtDate, inRange, sum, todayISO, safeDiv } from '../lib/util';
import { downloadCsv } from '../lib/csv';

export default function Sales() {
  const { data, inv, update } = useStore();
  const { range } = usePeriod();
  const { confirm, toast } = useUi();
  const [edit, setEdit] = useState<Order | null | 'new'>(null);
  const [imp, setImp] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'paid' | 'returns' | 'estimated'>('all');
  const s = data.settings;
  const pnl = useMemo(() => computePnL(data, inv, range), [data, inv, range]);
  const tr = pnlTraces(pnl);

  // Advertentiekost per verkochte eenheid per product (alleen ter analyse — niet in totalen)
  const adPerUnit = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of data.campaigns) {
      if (!c.productId) continue;
      const cm = campaignMetrics(c, data, inv, range);
      const units = pnl.byProduct[c.productId]?.units ?? 0;
      m[c.productId] = (m[c.productId] || 0) + safeDiv(cm.spend, units);
    }
    return m;
  }, [data, inv, range, pnl]);

  const rows = useMemo(
    () =>
      data.orders
        .filter((o) => inRange(o.date, range))
        .filter((o) => filter === 'all' || (filter === 'pending' && o.payoutStatus !== 'paid') || (filter === 'paid' && o.payoutStatus === 'paid') || (filter === 'returns' && o.lines.some((l) => l.returnedQty > 0)) || (filter === 'estimated' && o.lines.some((l) => l.feesEstimated)))
        .map((o) => {
          const cs = o.lines.map((l) => ({ l, c: lineCalc(l, s), cogs: inv.lineCogs[l.id]?.cost ?? 0 }));
          const revenue = sum(cs.map((x) => x.c.netRevenueEx));
          const vat = sum(cs.map((x) => x.c.outputVat));
          const cogs = sum(cs.map((x) => x.cogs));
          const fees = sum(cs.map((x) => x.c.commissionCost + x.c.logisticsCost + x.c.returnCost + x.c.otherCosts));
          const contribution = revenue - cogs - fees;
          const ads = sum(cs.map((x) => (adPerUnit[x.l.productId] ?? 0) * x.l.qty));
          return { o, revenue, vat, cogs, fees, contribution, ads, profit: contribution - ads, payout: sum(cs.map((x) => x.c.expectedPayout)), gross: sum(cs.map((x) => x.c.grossIncl)) };
        }),
    [data.orders, range, filter, s, inv, adPerUnit],
  );
  const pName = (id: string) => data.products.find((p) => p.id === id)?.name ?? '?';

  return (
    <div>
      <PageHeader title="Verkopen" subtitle="Elke order per product én als totaal — omzet, btw, kostprijs, bol-kosten en winst." actions={
        <>
          <PeriodPicker />
          <Button onClick={() => setImp(true)}><Upload size={15} />CSV-import</Button>
          <Button variant="primary" onClick={() => setEdit('new')}><Plus size={15} />Verkoop</Button>
        </>
      } />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <Kpi label="Omzet excl. btw" value={pnl.revenueEx} trace={tr.revenueEx} sub={`${pnl.orders} orders · ${pnl.units} st.`} />
        <Kpi label="Btw op verkopen" value={pnl.outputVat} sub="geen omzet" />
        <Kpi label="Kostprijs verkochte goederen" value={pnl.cogs} trace={tr.cogs} />
        <Kpi label="Bol-kosten" value={pnl.commissions + pnl.logistics + pnl.returnCosts} status={pnl.feesEstimated ? 'mixed' : 'actual'} trace={tr.commissions} />
        <Kpi label="Terugbetalingen" value={pnl.refundsIncl} sub={`${pnl.unitsReturned} st. retour`} />
      </div>
      <Card>
        <DataTable
          rows={rows}
          rowKey={(r) => r.o.id}
          search={(r) => `${r.o.orderNumber} ${r.o.lines.map((l) => pName(l.productId)).join(' ')} ${r.o.notes}`}
          onRowClick={(r) => setEdit(r.o)}
          initialSort={{ key: 'date', dir: 'desc' }}
          toolbar={
            <>
              <Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'Alle' }, { value: 'pending', label: 'Te ontvangen' }, { value: 'paid', label: 'Uitbetaald' }, { value: 'returns', label: 'Retouren' }, { value: 'estimated', label: 'Geschatte kosten' }]} />
              <Button size="sm" onClick={() => downloadCsv('verkopen.csv', rows.flatMap((r) => r.o.lines.map((l) => ({ o: r.o, l, c: lineCalc(l, s), cogs: inv.lineCogs[l.id]?.cost ?? 0 }))), [
                { header: 'Ordernummer', value: (x) => x.o.orderNumber }, { header: 'Datum', value: (x) => x.o.date }, { header: 'Product', value: (x) => pName(x.l.productId) }, { header: 'Aantal', value: (x) => x.l.qty },
                { header: 'Prijs/st incl', value: (x) => x.l.unitPriceInclVat }, { header: 'Korting', value: (x) => x.l.discountInclVat }, { header: 'Omzet excl', value: (x) => x.c.netRevenueEx }, { header: 'Btw', value: (x) => x.c.outputVat },
                { header: 'Kostprijs', value: (x) => x.cogs }, { header: 'Commissie', value: (x) => x.c.commissionCost }, { header: 'Logistiek', value: (x) => x.c.logisticsCost }, { header: 'Retour aantal', value: (x) => x.l.returnedQty },
                { header: 'Terugbetaald', value: (x) => x.l.refundAmount }, { header: 'Retourkost', value: (x) => x.c.returnCost }, { header: 'Bijdrage', value: (x) => x.c.netRevenueEx - x.cogs - x.c.commissionCost - x.c.logisticsCost - x.c.returnCost - x.c.otherCosts },
                { header: 'Kosten geschat', value: (x) => x.l.feesEstimated }, { header: 'Uitbetaling', value: (x) => x.o.payoutStatus }, { header: 'Ontvangen', value: (x) => x.o.receivedAmount },
              ], s.csvDelimiter)}><Download size={13} />CSV</Button>
            </>
          }
          empty={<Empty icon={<ShoppingCart size={36} />} title="Geen verkopen in deze periode" text="Registreer een verkoop of importeer een CSV." />}
          bulk={(sel, clear) => (
            <>
              <Button size="sm" onClick={() => { update((d) => { for (const o of d.orders) if (sel.some((x) => x.o.id === o.id) && o.payoutStatus !== 'paid') { o.payoutStatus = 'paid'; o.payoutDate = todayISO(); } }); toast(`${sel.length} order(s) als uitbetaald gemarkeerd (verwacht bedrag)`); clear(); }}><Banknote size={13} />Uitbetaald</Button>
              <Button size="sm" onClick={() => { update((d) => { for (const o of d.orders) if (sel.some((x) => x.o.id === o.id)) { o.payoutStatus = 'pending'; o.payoutDate = null; o.receivedAmount = null; } }); clear(); }}>Te ontvangen</Button>
              <Button size="sm" variant="danger" onClick={async () => { if (await confirm(`${sel.length} order(s) verwijderen? Voorraad en resultaten worden herberekend.`, { danger: true, ok: 'Verwijderen' })) { update((d) => { d.orders = d.orders.filter((o) => !sel.some((x) => x.o.id === o.id)) as any; }); clear(); } }}><Trash2 size={13} /></Button>
            </>
          )}
          columns={[
            { key: 'date', header: 'Datum', sort: (r) => r.o.date, render: (r) => fmtDate(r.o.date) },
            { key: 'nr', header: 'Order', sort: (r) => r.o.orderNumber, render: (r) => (
              <div>
                <div className="font-medium">{r.o.orderNumber}</div>
                <div className="text-[11px] text-ink-500 max-w-[220px] truncate">{r.o.lines.map((l) => `${l.qty}× ${pName(l.productId)}`).join(', ')}</div>
              </div>
            ) },
            { key: 'gross', header: 'Incl. btw', align: 'right', hideOnMobile: true, sort: (r) => r.gross, render: (r) => fmtEur(r.gross) },
            { key: 'rev', header: 'Omzet excl.', align: 'right', sort: (r) => r.revenue, render: (r) => fmtEur(r.revenue) },
            { key: 'cogs', header: 'Kostprijs', align: 'right', hideOnMobile: true, sort: (r) => r.cogs, render: (r) => fmtEur(r.cogs) },
            { key: 'fees', header: 'Bol + order', align: 'right', hideOnMobile: true, sort: (r) => r.fees, render: (r) => fmtEur(r.fees) },
            { key: 'contr', header: 'Bijdrage', align: 'right', sort: (r) => r.contribution, render: (r) => <span className={r.contribution >= 0 ? 'text-pos' : 'text-neg'}>{fmtEur(r.contribution)}</span> },
            { key: 'profit', header: 'Na adv.*', align: 'right', hideOnMobile: true, sort: (r) => r.profit, render: (r) => <span className={cx('text-xs', r.profit >= 0 ? 'text-pos' : 'text-neg')}>{fmtEur(r.profit)}</span> },
            { key: 'st', header: 'Status', render: (r) => (
              <div className="flex flex-wrap gap-1">
                <Badge tone={r.o.payoutStatus === 'paid' ? 'pos' : 'accent'}>{r.o.payoutStatus === 'paid' ? 'Uitbetaald' : 'Te ontvangen'}</Badge>
                {r.o.lines.some((l) => l.returnedQty > 0) && <Badge tone="warn">Retour</Badge>}
                {r.o.lines.some((l) => l.feesEstimated) && <Badge>Geschat</Badge>}
                {r.o.demo && <Badge tone="brand">Demo</Badge>}
              </div>
            ) },
          ]}
        />
        <p className="text-[11px] text-ink-400 mt-3">* "Na adv." = bijdrage min een toegewezen advertentiekost (advertentie-uitgaven van het product in deze periode ÷ verkochte stuks). Dit is enkel ter analyse; in alle totalen worden advertentiekosten exact één keer geteld, vanuit de advertentiemodule.</p>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Verkoop registreren' : 'Verkoop bewerken'} wide>
        {edit && <OrderForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Modal>
      <Modal open={imp} onClose={() => setImp(false)} title="Verkopen importeren (CSV)" wide>
        {imp && <CsvImport onDone={() => setImp(false)} />}
      </Modal>
    </div>
  );
}
