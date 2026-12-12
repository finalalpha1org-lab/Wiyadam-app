import {
  BusinessExpense,
  BusinessProduct,
  BusinessSale,
  BusinessType,
  BusinessUnit,
  Language,
} from '../types';
import { currentMonthKey, todayIso } from './finance';

export const BUSINESS_UNITS: BusinessUnit[] = [
  'kg',
  'g',
  'l',
  'ml',
  'unit',
  'packet',
  'portion',
  'other',
];

export type StockStatus = 'in_stock' | 'low' | 'out';

export function getStockStatus(product: Pick<BusinessProduct, 'stockQty' | 'lowStockAlert'>): StockStatus {
  if (product.stockQty <= 0) return 'out';
  if (product.stockQty <= Math.max(0, product.lowStockAlert)) return 'low';
  return 'in_stock';
}

export function calculateUnitProfit(costPrice: number, sellingPrice: number): {
  unitProfit: number;
  marginPct: number;
} {
  const safeCost = Math.max(0, Number(costPrice) || 0);
  const safeSell = Math.max(0, Number(sellingPrice) || 0);
  const unitProfit = safeSell - safeCost;
  const marginPct = safeSell > 0 ? Math.round((unitProfit / safeSell) * 1000) / 10 : 0;
  return { unitProfit, marginPct };
}

export function computeSaleTotals(params: {
  quantitySold: number;
  costPricePerUnit: number;
  sellingPricePerUnit: number;
}): {
  quantitySold: number;
  totalAmount: number;
  costTotal: number;
  profit: number;
} {
  const qty = Math.max(0.001, Number(params.quantitySold) || 0);
  const costPerUnit = Math.max(0, Number(params.costPricePerUnit) || 0);
  const sellPerUnit = Math.max(0, Number(params.sellingPricePerUnit) || 0);
  const totalAmount = Math.round(qty * sellPerUnit * 100) / 100;
  const costTotal = Math.round(qty * costPerUnit * 100) / 100;
  const profit = Math.round((totalAmount - costTotal) * 100) / 100;
  return {
    quantitySold: qty,
    totalAmount,
    costTotal,
    profit,
  };
}

export function deductStockQuantity(currentStock: number, quantitySold: number): number {
  const next = (Number(currentStock) || 0) - Math.max(0, Number(quantitySold) || 0);
  return Math.max(0, Math.round(next * 1000) / 1000);
}

export function restoreStockQuantity(currentStock: number, quantityRestored: number): number {
  const next = (Number(currentStock) || 0) + Math.max(0, Number(quantityRestored) || 0);
  return Math.round(next * 1000) / 1000;
}

export type BusinessPeriod = 'today' | 'month' | 'all';

export interface BusinessPeriodMetrics {
  period: BusinessPeriod;
  salesCount: number;
  totalSales: number;
  cashCollected: number;
  creditPending: number;
  totalCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  stockRestockSpend: number;
  totalExpensesLogged: number;
  netProfit: number;
  netMarginPct: number;
  recordedCounterCash: number;
}

export interface InventorySummary {
  totalProducts: number;
  outOfStockCount: number;
  lowStockCount: number;
  totalStockCostValue: number;
  totalStockRetailValue: number;
  expectedStockProfit: number;
  catalogMarginPct: number;
}

export interface CounterCashBreakdown {
  counterAmount: number;
  estimatedNetProfit: number;
  estimatedRestockAndCosts: number;
  effectiveMarginPct: number;
  marginSource: 'sales' | 'catalog' | 'none';
}

export function filterSalesByPeriod(
  sales: BusinessSale[],
  period: BusinessPeriod,
  today = todayIso(),
  month = currentMonthKey(),
): BusinessSale[] {
  if (period === 'today') return sales.filter((s) => s.date === today);
  if (period === 'month') return sales.filter((s) => s.date.startsWith(month));
  return sales;
}

export function filterExpensesByPeriod(
  expenses: BusinessExpense[],
  period: BusinessPeriod,
  today = todayIso(),
  month = currentMonthKey(),
): BusinessExpense[] {
  if (period === 'today') return expenses.filter((e) => e.date === today);
  if (period === 'month') return expenses.filter((e) => e.date.startsWith(month));
  return expenses;
}

export function calculateBusinessMetrics(
  sales: BusinessSale[],
  expenses: BusinessExpense[],
  period: BusinessPeriod,
  today = todayIso(),
  month = currentMonthKey(),
): BusinessPeriodMetrics {
  const periodSales = filterSalesByPeriod(sales, period, today, month);
  const periodExpenses = filterExpensesByPeriod(expenses, period, today, month);

  const totalSales = periodSales.reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0);
  const cashCollected = periodSales
    .filter((s) => s.paymentStatus === 'paid')
    .reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0);
  const creditPending = periodSales
    .filter((s) => s.paymentStatus === 'credit')
    .reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0);

  const totalCogs = periodSales.reduce((acc, s) => acc + (Number(s.costTotal) || 0), 0);
  const grossProfit = totalSales - totalCogs;

  const operatingExpenses = periodExpenses
    .filter((e) => e.category !== 'stock_purchase')
    .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const stockRestockSpend = periodExpenses
    .filter((e) => e.category === 'stock_purchase')
    .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const totalExpensesLogged = operatingExpenses + stockRestockSpend;

  // True accrual Net Profit = Gross Profit (Sales - Original Cost of Sold Goods) - Shop Operating Expenses
  const netProfit = grossProfit - operatingExpenses;
  const netMarginPct = totalSales > 0 ? Math.round((netProfit / totalSales) * 1000) / 10 : 0;
  const recordedCounterCash = cashCollected - totalExpensesLogged;

  return {
    period,
    salesCount: periodSales.length,
    totalSales,
    cashCollected,
    creditPending,
    totalCogs,
    grossProfit,
    operatingExpenses,
    stockRestockSpend,
    totalExpensesLogged,
    netProfit,
    netMarginPct,
    recordedCounterCash,
  };
}

export function calculateInventorySummary(products: BusinessProduct[]): InventorySummary {
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let totalStockCostValue = 0;
  let totalStockRetailValue = 0;

  for (const p of products) {
    const status = getStockStatus(p);
    if (status === 'out') outOfStockCount += 1;
    else if (status === 'low') lowStockCount += 1;

    const qty = Math.max(0, Number(p.stockQty) || 0);
    totalStockCostValue += qty * Math.max(0, Number(p.costPrice) || 0);
    totalStockRetailValue += qty * Math.max(0, Number(p.sellingPrice) || 0);
  }

  const expectedStockProfit = totalStockRetailValue - totalStockCostValue;
  const catalogMarginPct =
    totalStockRetailValue > 0
      ? Math.round((expectedStockProfit / totalStockRetailValue) * 1000) / 10
      : products.length > 0
        ? Math.round(
            (products.reduce((acc, p) => {
              const { marginPct } = calculateUnitProfit(p.costPrice, p.sellingPrice);
              return acc + marginPct;
            }, 0) /
              products.length) *
              10,
          ) / 10
        : 0;

  return {
    totalProducts: products.length,
    outOfStockCount,
    lowStockCount,
    totalStockCostValue,
    totalStockRetailValue,
    expectedStockProfit,
    catalogMarginPct,
  };
}

export function analyzeCounterCash(
  counterAmount: number,
  metrics: BusinessPeriodMetrics,
  inventory: InventorySummary,
): CounterCashBreakdown {
  const safeCounter = Math.max(0, Number(counterAmount) || 0);
  let effectiveMarginPct = 0;
  let marginSource: CounterCashBreakdown['marginSource'] = 'none';

  if (metrics.totalSales > 0) {
    effectiveMarginPct = metrics.netMarginPct;
    marginSource = 'sales';
  } else if (inventory.catalogMarginPct !== 0) {
    effectiveMarginPct = inventory.catalogMarginPct;
    marginSource = 'catalog';
  }

  const clampedRatio = Math.max(-1, Math.min(1, effectiveMarginPct / 100));
  const estimatedNetProfit = Math.round(safeCounter * clampedRatio);
  const estimatedRestockAndCosts = Math.max(0, Math.round(safeCounter - estimatedNetProfit));

  return {
    counterAmount: safeCounter,
    estimatedNetProfit,
    estimatedRestockAndCosts,
    effectiveMarginPct,
    marginSource,
  };
}

export function getStarterProductsForBusinessType(
  type: BusinessType,
  lang: Language,
  createId: (prefix: string) => string,
  today = todayIso(),
): BusinessProduct[] {
  if (type === 'grocery') {
    return [
      {
        id: createId('prod'),
        name: lang === 'si' ? 'සුදු කැකුළු සහල්' : 'White Kekulu Rice',
        category: lang === 'si' ? 'ධාන්‍ය / සහල්' : 'Grains & Rice',
        unit: 'kg',
        stockQty: 50,
        lowStockAlert: 5,
        costPrice: 205,
        sellingPrice: 230,
        updatedAt: today,
      },
      {
        id: createId('prod'),
        name: lang === 'si' ? 'රතු පරිප්පු' : 'Red Dhal',
        category: lang === 'si' ? 'ධාන්‍ය / සහල්' : 'Grains & Rice',
        unit: 'kg',
        stockQty: 25,
        lowStockAlert: 3,
        costPrice: 320,
        sellingPrice: 370,
        updatedAt: today,
      },
      {
        id: createId('prod'),
        name: lang === 'si' ? 'සීනි (සුදු)' : 'White Sugar',
        category: lang === 'si' ? 'වියළි ආහාර' : 'Dry Goods',
        unit: 'kg',
        stockQty: 30,
        lowStockAlert: 5,
        costPrice: 240,
        sellingPrice: 275,
        updatedAt: today,
      },
      {
        id: createId('prod'),
        name: lang === 'si' ? 'පොල් තෙල්' : 'Coconut Oil',
        category: lang === 'si' ? 'තෙල් හා කුළුබඩු' : 'Oil & Spices',
        unit: 'l',
        stockQty: 15,
        lowStockAlert: 3,
        costPrice: 680,
        sellingPrice: 780,
        updatedAt: today,
      },
    ];
  }

  if (type === 'food_shop') {
    return [
      {
        id: createId('prod'),
        name: lang === 'si' ? 'බත් පැකට් (කුකුල් මස්)' : 'Chicken Rice Packet',
        category: lang === 'si' ? 'ප්‍රධාන කෑම' : 'Main Meals',
        unit: 'packet',
        stockQty: 40,
        lowStockAlert: 5,
        costPrice: 360,
        sellingPrice: 550,
        updatedAt: today,
      },
      {
        id: createId('prod'),
        name: lang === 'si' ? 'මාළු රෝල්ස් / ෂෝටීස්' : 'Fish Rolls / Short Eats',
        category: lang === 'si' ? 'කෙටි කෑම' : 'Short Eats',
        unit: 'unit',
        stockQty: 60,
        lowStockAlert: 10,
        costPrice: 65,
        sellingPrice: 110,
        updatedAt: today,
      },
      {
        id: createId('prod'),
        name: lang === 'si' ? 'කිරි තේ / ප්ලේන් ටී' : 'Milk Tea / Plain Tea',
        category: lang === 'si' ? 'බීම' : 'Beverages',
        unit: 'portion',
        stockQty: 50,
        lowStockAlert: 8,
        costPrice: 40,
        sellingPrice: 90,
        updatedAt: today,
      },
    ];
  }

  return [];
}
