// ============================================================
// SELLER OS — datamodel
// Alle bedragen in EUR. "Ex" = exclusief btw, "Incl" = inclusief btw.
// ============================================================

export type ID = string;
export type ISODate = string; // yyyy-mm-dd

export type Valuation = 'FIFO' | 'WAC';
export type DataStatus = 'actual' | 'estimated' | 'projected';
export type VatRegime = 'normal' | 'small_business' | 'not_registered';
export type Theme = 'light' | 'dark' | 'system';
export type Location = 'own' | 'bol';

export interface Settings {
  appName: string;
  businessName: string;
  country: string;
  currency: 'EUR';
  enterpriseNumber: string;
  vatNumber: string;
  /** null = nog niet bevestigd door de gebruiker */
  vatRegime: VatRegime | null;
  defaultVatRate: number; // 21
  vatRates: number[];
  salesCountry: string;
  /** btw op bol-facturen (commissie, logistiek, advertenties) */
  feeVatRate: number;
  /** commissie berekend op prijs incl. of excl. btw (controleer je bol-contract) */
  commissionBase: 'incl' | 'ex';
  valuationMethod: Valuation;
  salesChannel: string;
  fulfilment: 'lvb' | 'own';
  startDate: ISODate;
  taxReservePct: number;
  socialReservePct: number;
  minCashReserve: number;
  cashReserveMonths: number;
  safetyDays: number;
  coverDays: number;
  salesLookbackDays: number;
  defaultLeadTimeDays: number;
  payoutDelayDays: number;
  payablesDueDays: number;
  ownerPayoutThreshold: number;
  maxStockShare: number; // max % van herinvesteerbaar bedrag naar voorraad
  csvDelimiter: ';' | ',';
  theme: Theme;
  onboarded: boolean;
  lastBackupAt: string | null;
  backupReminderDays: number;
}

export interface BundleComponent {
  productId: ID;
  qty: number;
}

export type ProductStatus = 'active' | 'draft' | 'paused' | 'discontinued';

export interface Product {
  id: ID;
  name: string;
  sku: string;
  ean: string;
  brand: string;
  category: string;
  description: string;
  supplier: string;
  purchasePriceExVat: number; // in inkoopvaluta
  purchaseVatRate: number;
  purchaseCurrency: string;
  fxRate: number; // EUR per 1 eenheid inkoopvaluta
  transportCost: number; // per eenheid, EUR
  customsCost: number;
  packagingCost: number;
  otherPurchaseCost: number;
  salePriceInclVat: number;
  vatRate: number;
  commissionPct: number;
  commissionFixed: number;
  logisticsCost: number;
  expectedReturnPct: number;
  returnCostPerUnit: number;
  adBudgetPerUnit: number;
  minStock: number;
  desiredStock: number;
  leadTimeDays: number;
  status: ProductStatus;
  isBundle: boolean;
  components: BundleComponent[];
  /** kostprijs-/tariefvelden zijn schattingen */
  costsEstimated: boolean;
  demo?: boolean;
  createdAt: string;
}

export type BatchStatus = 'ordered' | 'in_transit' | 'received';
export type PurchaseOrigin = 'BE' | 'EU' | 'NON_EU';

/** Eén inkoop (voorraadbatch) voor één product. */
export interface Batch {
  id: ID;
  purchaseRef: string; // groepeert lijnen van één aankoop
  productId: ID;
  date: ISODate; // aankoopdatum
  supplier: string;
  qty: number;
  unitPriceExVat: number; // in inkoopvaluta
  currency: string;
  fxRate: number;
  transportCost: number; // totaal voor deze batch, EUR
  customsDuties: number; // douanerechten (kapitaliseren in kostprijs)
  otherCosts: number;
  origin: PurchaseOrigin;
  vatAmount: number; // btw aangerekend door leverancier
  importVat: number; // invoer-btw bij douane
  vatDeductible: boolean;
  status: BatchStatus;
  receivedDate: ISODate | null;
  location: Location;
  paid: boolean;
  paidDate: ISODate | null;
  invoiceNo: string;
  isOpening: boolean; // beginvoorraad (inbreng, geen cashuitgave)
  costsEstimated: boolean;
  notes: string;
  demo?: boolean;
}

export type AdjustmentType = 'damaged' | 'lost' | 'correction' | 'transfer_to_bol' | 'transfer_to_own';

export interface StockAdjustment {
  id: ID;
  productId: ID;
  date: ISODate;
  type: AdjustmentType;
  /** damaged/lost/transfer: positief aantal; correction: + of - */
  qty: number;
  location: Location;
  note: string;
  demo?: boolean;
}

export type ReturnStatus = 'none' | 'partial' | 'full';
export type PayoutStatus = 'pending' | 'paid';

export interface OrderLine {
  id: ID;
  productId: ID;
  qty: number;
  unitPriceInclVat: number;
  discountInclVat: number; // totaal voor de lijn
  vatRate: number;
  commission: number; // totaal excl. btw
  logistics: number; // totaal excl. btw
  otherCosts: number; // totaal
  returnedQty: number;
  refundAmount: number; // incl. btw
  returnCost: number; // excl. btw
  restock: boolean; // geretourneerd product terug verkoopbaar
  feesEstimated: boolean;
}

export interface Order {
  id: ID;
  orderNumber: string;
  date: ISODate;
  lines: OrderLine[];
  viaAd: boolean;
  campaignId: ID | null;
  payoutStatus: PayoutStatus;
  payoutDate: ISODate | null;
  receivedAmount: number | null;
  notes: string;
  source: 'manual' | 'csv' | 'demo';
  demo?: boolean;
}

export type ExpenseGroup = 'product' | 'bol' | 'marketing' | 'general';

export interface Expense {
  id: ID;
  date: ISODate;
  amountExVat: number;
  vatRate: number;
  vatDeductible: boolean;
  category: string; // key uit EXPENSE_CATEGORIES
  supplier: string;
  invoiceNo: string;
  paid: boolean;
  paidDate: ISODate | null;
  productId: ID | null;
  notes: string;
  status: 'actual' | 'estimated';
  recurringId: ID | null;
  recurringKey: string | null;
  demo?: boolean;
}

export interface RecurringExpense {
  id: ID;
  name: string;
  amountExVat: number;
  vatRate: number;
  vatDeductible: boolean;
  category: string;
  supplier: string;
  frequency: 'monthly' | 'quarterly' | 'yearly';
  startDate: ISODate;
  endDate: ISODate | null;
  autoPaid: boolean;
  active: boolean;
  demo?: boolean;
}

export interface AdEntry {
  id: ID;
  date: ISODate;
  spend: number; // excl. btw
  impressions: number;
  clicks: number;
  orders: number;
  revenue: number; // advertentieomzet zoals bol rapporteert (incl. btw)
}

export interface Campaign {
  id: ID;
  name: string;
  productId: ID | null;
  startDate: ISODate;
  endDate: ISODate | null;
  dailyBudget: number;
  totalBudget: number;
  status: 'active' | 'paused' | 'ended';
  entries: AdEntry[];
  notes: string;
  demo?: boolean;
}

export type CashTxType =
  | 'capital'
  | 'deposit'
  | 'withdrawal'
  | 'vat_payment'
  | 'vat_refund'
  | 'tax_payment'
  | 'social_payment'
  | 'other_in'
  | 'other_out';

export interface CashTx {
  id: ID;
  date: ISODate;
  type: CashTxType;
  amount: number; // altijd positief; richting volgt uit type
  note: string;
  demo?: boolean;
}

export interface ReinvestmentLog {
  id: ID;
  date: ISODate;
  availableCash: number;
  plan: { label: string; amount: number }[];
  note: string;
}

export interface AppData {
  schemaVersion: number;
  settings: Settings;
  products: Product[];
  batches: Batch[];
  adjustments: StockAdjustment[];
  orders: Order[];
  expenses: Expense[];
  recurring: RecurringExpense[];
  campaigns: Campaign[];
  cash: CashTx[];
  reinvestments: ReinvestmentLog[];
  updatedAt: string;
}

export interface DateRange {
  from: ISODate;
  to: ISODate;
}

/** Controleerbare berekening: wordt getoond wanneer je op een cijfer klikt. */
export interface Trace {
  title: string;
  value: number;
  formula: string;
  status: DataStatus | 'mixed';
  parts: { label: string; value: number; sign?: '+' | '-' | '='; note?: string }[];
  notes?: string[];
}
