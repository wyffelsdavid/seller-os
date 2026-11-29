import type { AppData, ExpenseGroup, Settings, Product, Batch, Expense, Order, OrderLine, Campaign, RecurringExpense, StockAdjustment, CashTx } from './types';
import { todayISO, uid } from './util';

export const SCHEMA_VERSION = 1;

export function defaultSettings(): Settings {
  return {
    appName: 'SELLER OS',
    businessName: '',
    country: 'België',
    currency: 'EUR',
    enterpriseNumber: '',
    vatNumber: '',
    vatRegime: null,
    defaultVatRate: 21,
    vatRates: [21, 12, 6, 0],
    salesCountry: 'België',
    feeVatRate: 21,
    commissionBase: 'incl',
    valuationMethod: 'FIFO',
    salesChannel: 'bol.com',
    fulfilment: 'lvb',
    startDate: todayISO(),
    taxReservePct: 25,
    socialReservePct: 20.5,
    minCashReserve: 250,
    cashReserveMonths: 2,
    safetyDays: 14,
    coverDays: 45,
    salesLookbackDays: 60,
    defaultLeadTimeDays: 30,
    payoutDelayDays: 14,
    payablesDueDays: 14,
    ownerPayoutThreshold: 250,
    maxStockShare: 70,
    csvDelimiter: ';',
    theme: 'system',
    onboarded: false,
    lastBackupAt: null,
    backupReminderDays: 7,
  };
}

export function emptyData(): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: defaultSettings(),
    products: [],
    batches: [],
    adjustments: [],
    orders: [],
    expenses: [],
    recurring: [],
    campaigns: [],
    cash: [],
    reinvestments: [],
    updatedAt: new Date().toISOString(),
  };
}

/** Kostencategorieën. `via` = wordt geregistreerd in een andere module (voorkomt dubbeltelling). */
export interface ExpenseCategory {
  key: string;
  label: string;
  group: ExpenseGroup;
  via?: { module: string; route: string };
}

export const EXPENSE_GROUPS: Record<ExpenseGroup, string> = {
  product: 'Productgerelateerde kosten',
  bol: 'Bol.com-kosten',
  marketing: 'Marketing',
  general: 'Algemene bedrijfskosten',
};

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { key: 'product_purchase', label: 'Productaankopen', group: 'product', via: { module: 'Voorraad › Aankopen', route: '/voorraad' } },
  { key: 'supplier_transport', label: 'Transport leverancier (niet aan batch gekoppeld)', group: 'product' },
  { key: 'customs', label: 'Douanerechten (niet aan batch gekoppeld)', group: 'product' },
  { key: 'import_costs', label: 'Invoergerelateerde kosten', group: 'product' },
  { key: 'packaging', label: 'Verpakking', group: 'product' },
  { key: 'labels', label: 'Labels', group: 'product' },
  { key: 'product_testing', label: 'Producttesten', group: 'product' },
  { key: 'quality_control', label: 'Kwaliteitscontrole', group: 'product' },
  { key: 'bol_commission', label: 'Commissies', group: 'bol', via: { module: 'Verkopen (per orderlijn)', route: '/verkopen' } },
  { key: 'bol_logistics', label: 'Logistiek via bol', group: 'bol', via: { module: 'Verkopen (per orderlijn)', route: '/verkopen' } },
  { key: 'bol_storage', label: 'Opslagkosten', group: 'bol' },
  { key: 'bol_returns', label: 'Retourkosten (niet aan order gekoppeld)', group: 'bol' },
  { key: 'bol_other', label: 'Andere bol.com-kosten / correcties', group: 'bol' },
  { key: 'sponsored', label: 'Sponsored Products', group: 'marketing', via: { module: 'Advertenties', route: '/advertenties' } },
  { key: 'campaigns', label: 'Advertentiecampagnes', group: 'marketing', via: { module: 'Advertenties', route: '/advertenties' } },
  { key: 'photography', label: 'Fotografie', group: 'marketing' },
  { key: 'graphic_design', label: 'Grafisch ontwerp', group: 'marketing' },
  { key: 'promotion', label: 'Promotie', group: 'marketing' },
  { key: 'discounts', label: 'Kortingen (buiten orders)', group: 'marketing' },
  { key: 'accountant', label: 'Boekhouder', group: 'general' },
  { key: 'software', label: 'Software', group: 'general' },
  { key: 'website', label: 'Website', group: 'general' },
  { key: 'insurance', label: 'Verzekering', group: 'general' },
  { key: 'bank', label: 'Bankkosten', group: 'general' },
  { key: 'admin', label: 'Administratie', group: 'general' },
  { key: 'other_general', label: 'Andere bedrijfskosten', group: 'general' },
];

export const CATEGORY_BY_KEY = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.key, c]));
export function categoryLabel(key: string) {
  return CATEGORY_BY_KEY[key]?.label ?? key;
}
export function categoryGroup(key: string): ExpenseGroup {
  return CATEGORY_BY_KEY[key]?.group ?? 'general';
}

export const CASH_TX_LABELS: Record<string, { label: string; dir: 1 | -1 }> = {
  capital: { label: 'Startkapitaal', dir: 1 },
  deposit: { label: 'Eigen storting', dir: 1 },
  withdrawal: { label: 'Opname door eigenaar', dir: -1 },
  vat_payment: { label: 'Btw-betaling', dir: -1 },
  vat_refund: { label: 'Btw-teruggave', dir: 1 },
  tax_payment: { label: 'Belastingbetaling (voorafbetaling)', dir: -1 },
  social_payment: { label: 'Sociale bijdragen', dir: -1 },
  other_in: { label: 'Andere ontvangst', dir: 1 },
  other_out: { label: 'Andere uitgave', dir: -1 },
};

export function newProduct(s: Settings, p: Partial<Product> = {}): Product {
  return {
    id: uid(), name: '', sku: '', ean: '', brand: '', category: '', description: '', supplier: '',
    purchasePriceExVat: 0, purchaseVatRate: s.defaultVatRate, purchaseCurrency: 'EUR', fxRate: 1,
    transportCost: 0, customsCost: 0, packagingCost: 0, otherPurchaseCost: 0,
    salePriceInclVat: 0, vatRate: s.defaultVatRate,
    commissionPct: 0, commissionFixed: 0, logisticsCost: 0,
    expectedReturnPct: 0, returnCostPerUnit: 0, adBudgetPerUnit: 0,
    minStock: 0, desiredStock: 0, leadTimeDays: s.defaultLeadTimeDays,
    status: 'active', isBundle: false, components: [], costsEstimated: true,
    createdAt: new Date().toISOString(),
    ...p,
  };
}

export function newBatch(s: Settings, p: Partial<Batch> = {}): Batch {
  return {
    id: uid(), purchaseRef: uid(), productId: '', date: todayISO(), supplier: '', qty: 0, unitPriceExVat: 0,
    currency: 'EUR', fxRate: 1, transportCost: 0, customsDuties: 0, otherCosts: 0, origin: 'BE',
    vatAmount: 0, importVat: 0, vatDeductible: s.vatRegime === 'normal',
    status: 'received', receivedDate: todayISO(), location: s.fulfilment === 'lvb' ? 'bol' : 'own',
    paid: true, paidDate: todayISO(), invoiceNo: '', isOpening: false, costsEstimated: false, notes: '',
    ...p,
  };
}

export function newOrderLine(p: Partial<OrderLine> = {}): OrderLine {
  return {
    id: uid(), productId: '', qty: 1, unitPriceInclVat: 0, discountInclVat: 0, vatRate: 21,
    commission: 0, logistics: 0, otherCosts: 0, returnedQty: 0, refundAmount: 0, returnCost: 0,
    restock: true, feesEstimated: true, ...p,
  };
}

export function newOrder(p: Partial<Order> = {}): Order {
  return {
    id: uid(), orderNumber: '', date: todayISO(), lines: [], viaAd: false, campaignId: null,
    payoutStatus: 'pending', payoutDate: null, receivedAmount: null, notes: '', source: 'manual', ...p,
  };
}

export function newExpense(s: Settings, p: Partial<Expense> = {}): Expense {
  return {
    id: uid(), date: todayISO(), amountExVat: 0, vatRate: s.defaultVatRate, vatDeductible: s.vatRegime === 'normal',
    category: 'other_general', supplier: '', invoiceNo: '', paid: true, paidDate: todayISO(), productId: null,
    notes: '', status: 'actual', recurringId: null, recurringKey: null, ...p,
  };
}

export function newRecurring(s: Settings, p: Partial<RecurringExpense> = {}): RecurringExpense {
  return {
    id: uid(), name: '', amountExVat: 0, vatRate: s.defaultVatRate, vatDeductible: s.vatRegime === 'normal',
    category: 'software', supplier: '', frequency: 'monthly', startDate: todayISO(), endDate: null,
    autoPaid: true, active: true, ...p,
  };
}

export function newCampaign(p: Partial<Campaign> = {}): Campaign {
  return {
    id: uid(), name: '', productId: null, startDate: todayISO(), endDate: null, dailyBudget: 0, totalBudget: 0,
    status: 'active', entries: [], notes: '', ...p,
  };
}

export function newAdjustment(p: Partial<StockAdjustment> = {}): StockAdjustment {
  return { id: uid(), productId: '', date: todayISO(), type: 'damaged', qty: 1, location: 'bol', note: '', ...p };
}

export function newCashTx(p: Partial<CashTx> = {}): CashTx {
  return { id: uid(), date: todayISO(), type: 'deposit', amount: 0, note: '', ...p };
}
