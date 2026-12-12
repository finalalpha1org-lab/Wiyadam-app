import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCounterCash,
  calculateBusinessMetrics,
  calculateInventorySummary,
  calculateUnitProfit,
  computeSaleTotals,
  deductStockQuantity,
  getStarterProductsForBusinessType,
  getStockStatus,
  restoreStockQuantity,
} from './business';
import { BusinessExpense, BusinessProduct, BusinessSale } from '../types';

test('unit profit and margin percentage calculate accurately', () => {
  const res = calculateUnitProfit(200, 250);
  assert.equal(res.unitProfit, 50);
  assert.equal(res.marginPct, 20);

  const zero = calculateUnitProfit(100, 0);
  assert.equal(zero.unitProfit, -100);
  assert.equal(zero.marginPct, 0);
});

test('stock deduction clamps at zero and status flags low and out of stock', () => {
  const afterPartial = deductStockQuantity(10, 8.5);
  assert.equal(afterPartial, 1.5);
  assert.equal(getStockStatus({ stockQty: afterPartial, lowStockAlert: 2 }), 'low');

  const afterFinish = deductStockQuantity(afterPartial, 2);
  assert.equal(afterFinish, 0);
  assert.equal(getStockStatus({ stockQty: afterFinish, lowStockAlert: 2 }), 'out');

  const restored = restoreStockQuantity(afterFinish, 1);
  assert.equal(restored, 1);
});

test('computeSaleTotals computes revenue, original COGS, and profit', () => {
  const totals = computeSaleTotals({
    quantitySold: 2.5,
    costPricePerUnit: 200,
    sellingPricePerUnit: 260,
  });
  assert.equal(totals.totalAmount, 650);
  assert.equal(totals.costTotal, 500);
  assert.equal(totals.profit, 150);
});

test('calculateBusinessMetrics separates COGS, operating expenses, stock purchases, and true Net Profit', () => {
  const sales: BusinessSale[] = [
    {
      id: 's1',
      productId: 'p1',
      productName: 'Rice',
      quantitySold: 10,
      unit: 'kg',
      costPricePerUnit: 200,
      sellingPricePerUnit: 250,
      totalAmount: 2500,
      costTotal: 2000,
      profit: 500,
      customerName: 'Nimal',
      paymentStatus: 'paid',
      date: '2026-12-12',
      notes: '',
    },
    {
      id: 's2',
      productId: 'p2',
      productName: 'Dhal',
      quantitySold: 2,
      unit: 'kg',
      costPricePerUnit: 300,
      sellingPricePerUnit: 400,
      totalAmount: 800,
      costTotal: 600,
      profit: 200,
      customerName: 'Kamal',
      paymentStatus: 'credit',
      date: '2026-12-12',
      notes: '',
    },
    {
      id: 's3',
      productId: '',
      productName: 'Old Month Sale',
      quantitySold: 1,
      unit: 'unit',
      costPricePerUnit: 1000,
      sellingPricePerUnit: 1500,
      totalAmount: 1500,
      costTotal: 1000,
      profit: 500,
      customerName: '',
      paymentStatus: 'paid',
      date: '2026-11-20',
      notes: '',
    },
  ];

  const expenses: BusinessExpense[] = [
    {
      id: 'e1',
      title: 'Electricity',
      category: 'utilities',
      amount: 150,
      date: '2026-12-12',
      notes: '',
    },
    {
      id: 'e2',
      title: 'Wholesale Rice Stock',
      category: 'stock_purchase',
      amount: 10000,
      date: '2026-12-12',
      notes: '',
    },
  ];

  const todayMetrics = calculateBusinessMetrics(sales, expenses, 'today', '2026-12-12', '2026-12');
  assert.equal(todayMetrics.totalSales, 3300);
  assert.equal(todayMetrics.cashCollected, 2500);
  assert.equal(todayMetrics.creditPending, 800);
  assert.equal(todayMetrics.totalCogs, 2600);
  assert.equal(todayMetrics.grossProfit, 700);
  assert.equal(todayMetrics.operatingExpenses, 150);
  assert.equal(todayMetrics.stockRestockSpend, 10000);
  // Net profit excludes unconsumed inventory restock spend and deducts operating expenses from gross profit
  assert.equal(todayMetrics.netProfit, 550);
});

test('analyzeCounterCash estimates true Net Profit share for Rs. 100,000 in counter', () => {
  const products: BusinessProduct[] = [
    {
      id: 'p1',
      name: 'Rice',
      category: 'Grains',
      unit: 'kg',
      stockQty: 100,
      lowStockAlert: 10,
      costPrice: 800,
      sellingPrice: 1000,
      updatedAt: '2026-12-12',
    },
  ];
  const inv = calculateInventorySummary(products);
  assert.equal(inv.totalStockCostValue, 80000);
  assert.equal(inv.totalStockRetailValue, 100000);
  assert.equal(inv.catalogMarginPct, 20);

  // When no sales logged yet, falls back to catalog margin (20%)
  const emptyMetrics = calculateBusinessMetrics([], [], 'month', '2026-12-12', '2026-12');
  const fromCatalog = analyzeCounterCash(100000, emptyMetrics, inv);
  assert.equal(fromCatalog.marginSource, 'catalog');
  assert.equal(fromCatalog.estimatedNetProfit, 20000);
  assert.equal(fromCatalog.estimatedRestockAndCosts, 80000);

  // When actual sales & shop expenses exist, uses true net margin %
  const sales: BusinessSale[] = [
    {
      id: 's1',
      productId: 'p1',
      productName: 'Rice',
      quantitySold: 10,
      unit: 'kg',
      costPricePerUnit: 800,
      sellingPricePerUnit: 1000,
      totalAmount: 10000,
      costTotal: 8000,
      profit: 2000,
      customerName: '',
      paymentStatus: 'paid',
      date: '2026-12-12',
      notes: '',
    },
  ];
  const expenses: BusinessExpense[] = [
    {
      id: 'e1',
      title: 'Shop Rent',
      category: 'rent',
      amount: 500,
      date: '2026-12-12',
      notes: '',
    },
  ];
  const activeMetrics = calculateBusinessMetrics(sales, expenses, 'month', '2026-12-12', '2026-12');
  assert.equal(activeMetrics.netProfit, 1500);
  assert.equal(activeMetrics.netMarginPct, 15);
  const fromSales = analyzeCounterCash(100000, activeMetrics, inv);
  assert.equal(fromSales.marginSource, 'sales');
  assert.equal(fromSales.estimatedNetProfit, 15000);
  assert.equal(fromSales.estimatedRestockAndCosts, 85000);
});

test('starter product presets generate valid items for grocery and food_shop', () => {
  let n = 0;
  const grocery = getStarterProductsForBusinessType('grocery', 'si', (p) => `${p}_${++n}`, '2026-12-12');
  const food = getStarterProductsForBusinessType('food_shop', 'en', (p) => `${p}_${++n}`, '2026-12-12');
  assert.ok(grocery.length >= 3);
  assert.ok(food.length >= 3);
  assert.ok(grocery.every((p) => p.sellingPrice > p.costPrice && p.stockQty > 0));
});
