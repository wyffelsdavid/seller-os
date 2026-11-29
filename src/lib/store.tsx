import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import { produce, type Draft } from 'immer';
import type { AppData } from './types';
import { emptyData, SCHEMA_VERSION, newExpense } from './defaults';
import { runInventory, type InventoryResult } from '../engine/inventory';
import { dueRecurring } from '../engine/insights';
import { todayISO } from './util';

const KEY = 'seller-os:data:v1';
const LS_FALLBACK = 'seller-os:fallback';

interface Store {
  data: AppData;
  inv: InventoryResult;
  loaded: boolean;
  saving: boolean;
  storageError: string | null;
  update: (fn: (d: Draft<AppData>) => void) => void;
  replaceAll: (d: AppData) => void;
}

const Ctx = createContext<Store | null>(null);

export function migrate(raw: any): AppData {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') return base;
  const d: AppData = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings || {}) },
  };
  for (const k of ['products', 'batches', 'adjustments', 'orders', 'expenses', 'recurring', 'campaigns', 'cash', 'reinvestments'] as const) {
    if (!Array.isArray((d as any)[k])) (d as any)[k] = [];
  }
  d.schemaVersion = SCHEMA_VERSION;
  return d;
}

export function validateBackup(raw: any): string | null {
  if (!raw || typeof raw !== 'object') return 'Bestand bevat geen geldig JSON-object.';
  if (!raw.settings || !Array.isArray(raw.products)) return 'Dit lijkt geen SELLER OS-back-up (settings/products ontbreken).';
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > SCHEMA_VERSION) return 'Deze back-up komt uit een nieuwere versie van de app.';
  return null;
}

/** Terugkerende kosten t/m vandaag aanmaken (idempotent via recurringKey). */
function applyRecurring(d: Draft<AppData>) {
  const due = dueRecurring(d as AppData, todayISO());
  for (const x of due) {
    const r = d.recurring.find((rr) => rr.id === x.recurringId);
    if (!r) continue;
    d.expenses.push(
      newExpense(d.settings as any, {
        date: x.date,
        amountExVat: r.amountExVat,
        vatRate: r.vatRate,
        vatDeductible: r.vatDeductible,
        category: r.category,
        supplier: r.supplier,
        paid: r.autoPaid,
        paidDate: r.autoPaid ? x.date : null,
        notes: `Automatisch: ${r.name}`,
        recurringId: r.id,
        recurringKey: x.key,
        demo: r.demo,
      }),
    );
  }
  return due.length;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(emptyData);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    (async () => {
      let raw: any = null;
      try {
        raw = await get(KEY);
      } catch (e) {
        setStorageError('IndexedDB is niet beschikbaar (privévenster?). Gegevens worden tijdelijk in localStorage bewaard.');
        try {
          raw = JSON.parse(localStorage.getItem(LS_FALLBACK) || 'null');
        } catch {
          /* niets */
        }
      }
      let d = migrate(raw);
      d = produce(d, (dr) => {
        applyRecurring(dr);
      });
      setData(d);
      setLoaded(true);
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* optioneel */
      }
    })();
  }, []);

  const persist = useCallback((d: AppData) => {
    pending.current = true;
    setSaving(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        await set(KEY, d);
        setStorageError(null);
      } catch {
        try {
          localStorage.setItem(LS_FALLBACK, JSON.stringify(d));
        } catch {
          setStorageError('Opslaan mislukt. Maak onmiddellijk een JSON-back-up via Instellingen.');
        }
      }
      pending.current = false;
      setSaving(false);
    }, 250);
  }, []);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  const update = useCallback(
    (fn: (d: Draft<AppData>) => void) => {
      setData((prev) => {
        const next = produce(prev, (dr) => {
          fn(dr);
          applyRecurring(dr);
          dr.updatedAt = new Date().toISOString();
        });
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const replaceAll = useCallback(
    (d: AppData) => {
      const next = produce(migrate(d), (dr) => {
        applyRecurring(dr);
      });
      setData(next);
      persist(next);
    },
    [persist],
  );

  const inv = useMemo(() => runInventory(data), [data]);
  const value = useMemo(() => ({ data, inv, loaded, saving, storageError, update, replaceAll }), [data, inv, loaded, saving, storageError, update, replaceAll]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider ontbreekt');
  return s;
}
