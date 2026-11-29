import type { AppData, ISODate, Location } from '../lib/types';
import { batchCalc, bundleExtraCost, estimatedUnitCost, productMap } from './core';

/**
 * Voorraadmotor.
 * - Aankopen zijn een ACTIEF: ze verhogen de voorraadwaarde, niet de kosten.
 * - Pas bij verkoop wordt de kostprijs (FIFO of gewogen gemiddelde) als kost van verkochte goederen verwerkt.
 * - Bundels verbruiken voorraad van al hun componenten.
 * - Retouren die terug verkoopbaar zijn komen terug in voorraad tegen de oorspronkelijke kostprijs.
 */

interface Layer {
  qty: number;
  unitCost: number;
  batchId: string | null;
}

interface ProdState {
  layers: Layer[]; // FIFO
  wacQty: number;
  wacValue: number;
  own: number;
  bol: number;
}

export interface ProductStock {
  productId: string;
  qtyOwn: number;
  qtyBol: number;
  qtyAvailable: number;
  value: number;
  avgUnitCost: number;
  qtyOrdered: number; // bij leverancier
  qtyInTransit: number; // onderweg
  valueOrdered: number;
  valueInTransit: number;
  lastUnitCost: number | null;
  soldWithoutStock: number;
}

export interface LineCogs {
  cost: number; // netto kostprijs verkochte goederen (na terugname retour)
  grossCost: number;
  restockedCost: number;
  estimatedQty: number; // eenheden verkocht zonder geregistreerde voorraad (geschatte kost)
  lineQty: number;
  components: Record<string, { qty: number; cost: number }>;
}

export interface WriteOff {
  date: ISODate;
  productId: string;
  qty: number;
  value: number; // positief = verlies
  type: string;
}

export interface InventoryResult {
  stock: Record<string, ProductStock>;
  lineCogs: Record<string, LineCogs>;
  writeOffs: WriteOff[];
  /** cumulatieve voorraadwaarde (ontvangen voorraad) per datum met wijziging */
  valueSteps: { date: ISODate; value: number }[];
  valueAt: (d: ISODate) => number;
  method: 'FIFO' | 'WAC';
}

type Ev =
  | { kind: 'in'; date: ISODate; pri: number; productId: string; qty: number; unitCost: number; batchId: string; loc: Location }
  | { kind: 'sale'; date: ISODate; pri: number; lineId: string; productId: string; qty: number; bundleExtra: number }
  | { kind: 'restock'; date: ISODate; pri: number; lineId: string; productId: string; qty: number }
  | { kind: 'adj'; date: ISODate; pri: number; productId: string; type: string; qty: number; loc: Location };

export function runInventory(data: AppData): InventoryResult {
  const s = data.settings;
  const method = s.valuationMethod;
  const products = productMap(data);
  const preferred: Location = s.fulfilment === 'lvb' ? 'bol' : 'own';
  const evs: Ev[] = [];

  for (const b of data.batches) {
    if (b.status !== 'received' || b.qty <= 0) continue;
    const bc = batchCalc(b);
    evs.push({ kind: 'in', date: b.receivedDate || b.date, pri: 0, productId: b.productId, qty: b.qty, unitCost: bc.unitCost, batchId: b.id, loc: b.location });
  }
  for (const o of data.orders) {
    for (const l of o.lines) {
      const p = products.get(l.productId);
      if (!p || l.qty <= 0) continue;
      evs.push({ kind: 'sale', date: o.date, pri: 1, lineId: l.id, productId: p.id, qty: l.qty, bundleExtra: bundleExtraCost(p) });
      if (l.returnedQty > 0 && l.restock) {
        evs.push({ kind: 'restock', date: o.date, pri: 2, lineId: l.id, productId: p.id, qty: Math.min(l.returnedQty, l.qty) });
      }
    }
  }
  for (const a of data.adjustments) {
    evs.push({ kind: 'adj', date: a.date, pri: 3, productId: a.productId, type: a.type, qty: a.qty, loc: a.location });
  }
  evs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.pri - b.pri));

  const st = new Map<string, ProdState>();
  const get = (id: string) => {
    let x = st.get(id);
    if (!x) {
      x = { layers: [], wacQty: 0, wacValue: 0, own: 0, bol: 0 };
      st.set(id, x);
    }
    return x;
  };
  const lineCogs: Record<string, LineCogs> = {};
  const writeOffs: WriteOff[] = [];
  const soldWithoutStock: Record<string, number> = {};
  const lastUnitCost: Record<string, number> = {};
  const deltas: { date: ISODate; delta: number }[] = [];

  const qtyOf = (x: ProdState) => (method === 'FIFO' ? x.layers.reduce((a, l) => a + l.qty, 0) : x.wacQty);
  const avgOf = (x: ProdState) => {
    if (method === 'FIFO') {
      const q = qtyOf(x);
      return q > 0 ? x.layers.reduce((a, l) => a + l.qty * l.unitCost, 0) / q : 0;
    }
    return x.wacQty > 0 ? x.wacValue / x.wacQty : 0;
  };

  function addStock(pid: string, qty: number, unitCost: number, batchId: string | null) {
    const x = get(pid);
    if (method === 'FIFO') x.layers.push({ qty, unitCost, batchId });
    else {
      x.wacQty += qty;
      x.wacValue += qty * unitCost;
    }
  }

  /** verbruikt voorraad; geeft [kost, aantal zonder voorraad] */
  function consume(pid: string, qty: number, date: ISODate): [number, number] {
    const x = get(pid);
    let remaining = qty;
    let cost = 0;
    if (method === 'FIFO') {
      while (remaining > 1e-9 && x.layers.length) {
        const l = x.layers[0];
        const take = Math.min(l.qty, remaining);
        cost += take * l.unitCost;
        l.qty -= take;
        remaining -= take;
        if (l.qty <= 1e-9) x.layers.shift();
      }
    } else if (x.wacQty > 0) {
      const take = Math.min(x.wacQty, remaining);
      const avg = x.wacValue / x.wacQty;
      cost += take * avg;
      x.wacQty -= take;
      x.wacValue -= take * avg;
      if (x.wacQty <= 1e-9) {
        x.wacQty = 0;
        x.wacValue = 0;
      }
      remaining -= take;
    }
    // alleen werkelijk aanwezige voorraad verlaagt de voorraadwaarde
    deltas.push({ date, delta: -cost });
    let missing = 0;
    if (remaining > 1e-9) {
      // Verkocht zonder geregistreerde voorraad → geschatte kostprijs (laatste batch of productfiche).
      const p = products.get(pid);
      const est = lastUnitCost[pid] ?? (p ? estimatedUnitCost(p, products, s) : 0);
      cost += remaining * est;
      missing = remaining;
      soldWithoutStock[pid] = (soldWithoutStock[pid] || 0) + remaining;
    }
    return [cost, missing];
  }

  function moveLoc(pid: string, qty: number, from: Location | 'auto') {
    const x = get(pid);
    let rem = qty;
    const order: Location[] = from === 'auto' ? [preferred, preferred === 'bol' ? 'own' : 'bol'] : [from, from === 'bol' ? 'own' : 'bol'];
    for (const loc of order) {
      const avail = Math.max(0, x[loc]);
      const take = Math.min(avail, rem);
      x[loc] -= take;
      rem -= take;
    }
    if (rem > 0) x[order[0]] -= rem; // negatief tonen i.p.v. verbergen
  }

  for (const e of evs) {
    if (e.kind === 'in') {
      addStock(e.productId, e.qty, e.unitCost, e.batchId);
      get(e.productId)[e.loc] += e.qty;
      lastUnitCost[e.productId] = e.unitCost;
      deltas.push({ date: e.date, delta: e.qty * e.unitCost });
    } else if (e.kind === 'sale') {
      const p = products.get(e.productId)!;
      const lc: LineCogs = (lineCogs[e.lineId] = { cost: 0, grossCost: 0, restockedCost: 0, estimatedQty: 0, lineQty: e.qty, components: {} });
      const comps = p.isBundle ? p.components.map((c) => ({ pid: c.productId, qty: c.qty * e.qty })) : [{ pid: p.id, qty: e.qty }];
      for (const c of comps) {
        const [cost, missing] = consume(c.pid, c.qty, e.date);
        moveLoc(c.pid, c.qty, 'auto');
        lc.components[c.pid] = { qty: (lc.components[c.pid]?.qty || 0) + c.qty, cost: (lc.components[c.pid]?.cost || 0) + cost };
        lc.grossCost += cost;
        lc.estimatedQty += missing;
      }
      lc.grossCost += e.bundleExtra * e.qty;
      lc.cost = lc.grossCost;
    } else if (e.kind === 'restock') {
      const lc = lineCogs[e.lineId];
      if (!lc) continue;
      const share = e.qty / Math.max(1, lc.lineQty);
      for (const [pid, comp] of Object.entries(lc.components)) {
        const rq = comp.qty * share;
        const unitCost = comp.qty > 0 ? comp.cost / comp.qty : 0;
        addStock(pid, rq, unitCost, null);
        get(pid)[preferred] += rq;
        lc.restockedCost += rq * unitCost;
        deltas.push({ date: e.date, delta: rq * unitCost });
      }
      lc.cost = lc.grossCost - lc.restockedCost;
    } else if (e.kind === 'adj') {
      const x = get(e.productId);
      if (e.type === 'transfer_to_bol') {
        x.own -= e.qty;
        x.bol += e.qty;
      } else if (e.type === 'transfer_to_own') {
        x.bol -= e.qty;
        x.own += e.qty;
      } else if (e.type === 'damaged' || e.type === 'lost' || (e.type === 'correction' && e.qty < 0)) {
        const q = Math.abs(e.qty);
        const [cost] = consume(e.productId, q, e.date);
        moveLoc(e.productId, q, e.loc);
        writeOffs.push({ date: e.date, productId: e.productId, qty: q, value: cost, type: e.type });
      } else if (e.type === 'correction' && e.qty > 0) {
        const p = products.get(e.productId);
        const uc = avgOf(x) || lastUnitCost[e.productId] || (p ? estimatedUnitCost(p, products, s) : 0);
        addStock(e.productId, e.qty, uc, null);
        x[e.loc] += e.qty;
        writeOffs.push({ date: e.date, productId: e.productId, qty: -e.qty, value: -e.qty * uc, type: e.type });
        deltas.push({ date: e.date, delta: e.qty * uc });
      }
    }
  }

  // Huidige voorraad per product
  const stock: Record<string, ProductStock> = {};
  for (const p of data.products) {
    const x = get(p.id);
    const q = qtyOf(x);
    const value = method === 'FIFO' ? x.layers.reduce((a, l) => a + l.qty * l.unitCost, 0) : x.wacValue;
    stock[p.id] = {
      productId: p.id,
      qtyOwn: round6(x.own),
      qtyBol: round6(x.bol),
      qtyAvailable: round6(x.own + x.bol),
      value,
      avgUnitCost: q > 0 ? value / q : lastUnitCost[p.id] ?? estimatedUnitCost(p, products, s),
      qtyOrdered: 0,
      qtyInTransit: 0,
      valueOrdered: 0,
      valueInTransit: 0,
      lastUnitCost: lastUnitCost[p.id] ?? null,
      soldWithoutStock: soldWithoutStock[p.id] || 0,
    };
  }
  for (const b of data.batches) {
    const ps = stock[b.productId];
    if (!ps || b.status === 'received') continue;
    const bc = batchCalc(b);
    if (b.status === 'ordered') {
      ps.qtyOrdered += b.qty;
      ps.valueOrdered += bc.totalCost;
    } else {
      ps.qtyInTransit += b.qty;
      ps.valueInTransit += bc.totalCost;
    }
  }
  // Bundels: beschikbaar = min(component / aantal)
  for (const p of data.products) {
    if (!p.isBundle || !p.components.length) continue;
    const avail = Math.min(...p.components.map((c) => Math.floor((stock[c.productId]?.qtyAvailable ?? 0) / c.qty)));
    const ps = stock[p.id];
    ps.qtyAvailable = Math.max(0, avail);
    ps.qtyBol = Math.max(0, Math.min(...p.components.map((c) => Math.floor((stock[c.productId]?.qtyBol ?? 0) / c.qty))));
    ps.qtyOwn = ps.qtyAvailable - ps.qtyBol;
    ps.value = 0; // waarde zit bij de componenten
    ps.avgUnitCost = p.components.reduce((a, c) => a + c.qty * (stock[c.productId]?.avgUnitCost ?? 0), 0) + bundleExtraCost(p);
  }

  // Tijdreeks voorraadwaarde
  deltas.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const valueSteps: { date: ISODate; value: number }[] = [];
  let run = 0;
  for (const d of deltas) {
    run += d.delta;
    const last = valueSteps[valueSteps.length - 1];
    if (last && last.date === d.date) last.value = run;
    else valueSteps.push({ date: d.date, value: run });
  }
  const valueAt = (date: ISODate) => {
    let v = 0;
    for (const s2 of valueSteps) {
      if (s2.date > date) break;
      v = s2.value;
    }
    return Math.max(0, v);
  };

  return { stock, lineCogs, writeOffs, valueSteps, valueAt, method };
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
