export type Language = 'si' | 'en';
export type ThemeMode = 'light' | 'dark';
export type WorkspaceMode = 'personal' | 'business';
export type AppTab =
  | 'overview'
  | 'income'
  | 'expenses'
  | 'obligations'
  | 'settings'
  | 'biz_overview'
  | 'biz_sales'
  | 'biz_stock'
  | 'biz_expenses';

export type IncomeCategory = 'salary' | 'daily_wage' | 'business' | 'allowance' | 'other';
export type IncomeFrequency = 'monthly' | 'daily' | 'one_time';

export type ExpenseCategory = 'food' | 'transport' | 'household' | 'health' | 'education' | 'other';
export type BillCategory = 'electricity' | 'water' | 'phone' | 'internet' | 'rent' | 'other';

export type GroceryUnit = 'kg' | 'g' | 'mg' | 'l' | 'ml' | 'unit' | 'other';

export type BusinessType = 'grocery' | 'food_shop' | 'custom';
export type BusinessUnit = 'kg' | 'g' | 'l' | 'ml' | 'unit' | 'packet' | 'portion' | 'other';
export type BusinessPaymentStatus = 'paid' | 'credit';
export type BusinessExpenseCategory =
  | 'stock_purchase'
  | 'utilities'
  | 'rent'
  | 'transport'
  | 'salary'
  | 'other';

export interface BusinessProduct {
  id: string;
  name: string;
  category: string;
  unit: BusinessUnit;
  stockQty: number;
  lowStockAlert: number;
  costPrice: number; // Original buying / making cost per 1 unit
  sellingPrice: number; // Selling price per 1 unit
  updatedAt: string; // YYYY-MM-DD
}

export interface BusinessSale {
  id: string;
  productId: string; // product id or '' for custom quick counter sale
  productName: string;
  quantitySold: number;
  unit: BusinessUnit;
  costPricePerUnit: number;
  sellingPricePerUnit: number;
  totalAmount: number;
  costTotal: number;
  profit: number;
  customerName: string;
  paymentStatus: BusinessPaymentStatus;
  date: string; // YYYY-MM-DD
  notes: string;
}

export interface BusinessExpense {
  id: string;
  title: string;
  category: BusinessExpenseCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  notes: string;
}

export interface MarketPriceItem {
  id: string;
  si: string;
  en: string;
  quantity?: number; // Pack/measure amount (e.g. 1, 250, 500)
  unit?: GroceryUnit; // Measuring unit (kg, g, mg, l, ml, unit, other)
  unitPrice: number; // LKR for `quantity` `unit`
  dailyKgPerPerson: number; // Estimated daily usage per person in base unit (kg for mass, l for volume, 1 for unit/other)
}

export interface UserSettings {
  lang: Language;
  persons: number;
  splitBank: number;
  splitCash: number;
  splitFun: number;
  notificationsEnabled: boolean;
  marketPrices: MarketPriceItem[];
  workspaceMode?: WorkspaceMode;
  businessName?: string;
  businessType?: BusinessType;
  counterCashInput?: number;
}

export interface IncomeEntry {
  id: string;
  title: string;
  amount: number;
  category: IncomeCategory;
  frequency: IncomeFrequency;
  daysPerMonth: number;
  month: string; // YYYY-MM
}

export interface ExpenseEntry {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  notes: string;
  hasReceipt: boolean;
  receiptName: string;
}

export interface LoanEntry {
  id: string;
  title: string;
  balance: number;
  annualRate: number; // % per year
  monthlyPayment: number;
  dueDay: number; // 1..28
  lastPaidMonth: string; // YYYY-MM or ''
}

export interface BillEntry {
  id: string;
  title: string;
  category: BillCategory;
  amount: number;
  dueDay: number; // 1..28
  lastPaidMonth: string; // YYYY-MM or ''
  hasReceipt: boolean;
  receiptName: string;
}

export type ReminderLinkedType = 'bill' | 'loan' | 'expense' | 'custom';

export interface ReminderEntry {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  linkedType: ReminderLinkedType;
  linkedId: string;
  amount: number;
  completed: boolean;
}

export interface ReceiptRecord {
  id: string; // e.g., "expense_<id>" or "bill_<id>"
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  savedAt: string;
}

export const FIELD_LIMITS = {
  TITLE_MAX: 80,
  NOTES_MAX: 200,
  CATEGORY_MAX: 40,
  CUSTOMER_MAX: 60,
  BUSINESS_NAME_MAX: 60,
  RECEIPT_NAME_MAX: 100,
  MARKET_PRICES_MAX: 30,
  AMOUNT_MAX: 100000000,
  STOCK_MAX: 1000000,
  LOAN_BALANCE_MAX: 500000000,
  ANNUAL_RATE_MAX: 200,
  PERSONS_MAX: 20,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  MONTH_REGEX: /^\d{4}-\d{2}$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  TIME_REGEX: /^\d{2}:\d{2}$/,
} as const;

export const DEFAULT_MARKET_PRICES: MarketPriceItem[] = [
  { id: 'rice', si: 'සහල්', en: 'Rice', quantity: 1, unit: 'kg', unitPrice: 240, dailyKgPerPerson: 0.25 },
  { id: 'dhal', si: 'පරිප්පු', en: 'Red Dhal', quantity: 1, unit: 'kg', unitPrice: 380, dailyKgPerPerson: 0.06 },
  { id: 'veg', si: 'එළවළු', en: 'Vegetables', quantity: 1, unit: 'kg', unitPrice: 360, dailyKgPerPerson: 0.22 },
  { id: 'fish_egg', si: 'මාළු / බිත්තර', en: 'Fish / Eggs', quantity: 1, unit: 'kg', unitPrice: 1100, dailyKgPerPerson: 0.1 },
  { id: 'coconut_oil', si: 'පොල් / තෙල් / කුළුබඩු', en: 'Coconut / Oil / Spices', quantity: 1, unit: 'unit', unitPrice: 180, dailyKgPerPerson: 0.85 },
];

export const DEFAULT_SETTINGS: UserSettings = {
  lang: 'si',
  persons: 3,
  splitBank: 50,
  splitCash: 30,
  splitFun: 20,
  notificationsEnabled: false,
  marketPrices: DEFAULT_MARKET_PRICES,
  workspaceMode: 'personal',
  businessName: '',
  businessType: 'grocery',
  counterCashInput: 0,
};
