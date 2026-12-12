import { Edit3, PackagePlus, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { BUSINESS_TYPE_LABELS, BUSINESS_UNIT_LABELS, COPY, tr } from '../i18n';
import {
  BusinessExpense,
  BusinessProduct,
  BusinessType,
  BusinessUnit,
  FIELD_LIMITS,
  Language,
} from '../types';
import {
  BUSINESS_UNITS,
  calculateInventorySummary,
  calculateUnitProfit,
  getStarterProductsForBusinessType,
  getStockStatus,
} from '../utils/business';
import { formatRs, todayIso } from '../utils/finance';

interface Props {
  lang: Language;
  businessType: BusinessType;
  products: BusinessProduct[];
  onSaveProduct: (product: BusinessProduct, isEdit: boolean) => Promise<void> | void;
  onRestockProduct: (
    product: BusinessProduct,
    addedQty: number,
    newCostPrice: number,
    newSellingPrice: number,
    logExpense?: Omit<BusinessExpense, 'id'>,
  ) => Promise<void> | void;
  onDeleteProduct: (id: string) => Promise<void> | void;
  onLoadStarterProducts: (items: BusinessProduct[]) => Promise<void> | void;
  createId: (prefix: string) => string;
}

export const BusinessStockTab: React.FC<Props> = ({
  lang,
  businessType,
  products,
  onSaveProduct,
  onRestockProduct,
  onDeleteProduct,
  onLoadStarterProducts,
  createId,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState<BusinessUnit>('kg');
  const [stockQty, setStockQty] = useState('');
  const [lowStockAlert, setLowStockAlert] = useState('2');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [busy, setBusy] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [starterMsg, setStarterMsg] = useState('');

  // Inline restock modal/drawer state
  const [restockTarget, setRestockTarget] = useState<BusinessProduct | null>(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockCost, setRestockCost] = useState('');
  const [restockSell, setRestockSell] = useState('');
  const [restockLogExp, setRestockLogExp] = useState(true);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => (filterCategory === 'all' ? true : p.category === filterCategory))
      .filter((p) =>
        q ? p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) : true,
      )
      .sort((a, b) => {
        const aStatus = getStockStatus(a);
        const bStatus = getStockStatus(b);
        const rank = { out: 0, low: 1, in_stock: 2 };
        if (rank[aStatus] !== rank[bStatus]) return rank[aStatus] - rank[bStatus];
        return a.name.localeCompare(b.name);
      });
  }, [products, filterCategory, searchQuery]);

  const summary = useMemo(() => calculateInventorySummary(products), [products]);

  const previewProfit = calculateUnitProfit(Number(costPrice) || 0, Number(sellingPrice) || 0);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('');
    setUnit('kg');
    setStockQty('');
    setLowStockAlert('2');
    setCostPrice('');
    setSellingPrice('');
  };

  const handleEditClick = (p: BusinessProduct) => {
    setEditingId(p.id);
    setName(p.name);
    setCategory(p.category);
    setUnit(p.unit);
    setStockQty(String(p.stockQty));
    setLowStockAlert(String(p.lowStockAlert));
    setCostPrice(String(p.costPrice));
    setSellingPrice(String(p.sellingPrice));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const qty = Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(stockQty) || 0));
    const low = Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(lowStockAlert) || 0));
    const cost = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(costPrice) || 0));
    const sell = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sellingPrice) || 0));
    if (!trimmedName || sell <= 0) return;

    setBusy(true);
    try {
      const product: BusinessProduct = {
        id: editingId || createId('prod'),
        name: trimmedName.slice(0, FIELD_LIMITS.TITLE_MAX),
        category:
          category.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX) ||
          (lang === 'si' ? 'සාමාන්‍ය' : 'General'),
        unit,
        stockQty: Math.round(qty * 1000) / 1000,
        lowStockAlert: Math.round(low * 1000) / 1000,
        costPrice: Math.round(cost * 100) / 100,
        sellingPrice: Math.round(sell * 100) / 100,
        updatedAt: todayIso(),
      };
      await onSaveProduct(product, Boolean(editingId));
      resetForm();
    } finally {
      setBusy(false);
    }
  };

  const openRestock = (p: BusinessProduct) => {
    setRestockTarget(p);
    setRestockQty('');
    setRestockCost(String(p.costPrice));
    setRestockSell(String(p.sellingPrice));
    setRestockLogExp(true);
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const add = Math.max(0.001, Math.min(FIELD_LIMITS.STOCK_MAX, Number(restockQty) || 0));
    if (!(add > 0)) return;
    const nextCost = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(restockCost) || 0));
    const nextSell = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(restockSell) || 0));

    const totalRestockCost = Math.round(add * nextCost * 100) / 100;
    const expensePayload: Omit<BusinessExpense, 'id'> | undefined =
      restockLogExp && totalRestockCost > 0
        ? {
            title: `${lang === 'si' ? 'තොග ගැනීම' : 'Restock'}: ${restockTarget.name} (${add} ${
              lang === 'si'
                ? BUSINESS_UNIT_LABELS[restockTarget.unit].shortSi
                : BUSINESS_UNIT_LABELS[restockTarget.unit].shortEn
            })`.slice(0, FIELD_LIMITS.TITLE_MAX),
            category: 'stock_purchase',
            amount: totalRestockCost,
            date: todayIso(),
            notes: '',
          }
        : undefined;

    await onRestockProduct(restockTarget, add, nextCost, nextSell, expensePayload);
    setRestockTarget(null);
  };

  const handleLoadStarter = async (presetType: BusinessType) => {
    const items = getStarterProductsForBusinessType(presetType, lang, createId);
    if (items.length === 0) return;
    await onLoadStarterProducts(items);
    setStarterMsg(tr(COPY.biz.starterLoaded, lang));
    setTimeout(() => setStarterMsg(''), 4000);
  };

  const unitShort = (u: BusinessUnit) =>
    lang === 'si' ? BUSINESS_UNIT_LABELS[u].shortSi : BUSINESS_UNIT_LABELS[u].shortEn;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Add / Edit Product + Starter Presets */}
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingId ? tr(COPY.biz.editProductTitle, lang) : tr(COPY.biz.addProductTitle, lang)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {lang === 'si'
                ? 'ගෙනා තොග ප්‍රමාණය, මුල් මිල සහ විකුණන මිල ඔබේ ව්‍යාපාරයට ගැළපෙන පරිදි සකසන්න.'
                : 'Customize item name, stock quantity, original cost, and selling price for your shop.'}
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              {tr(COPY.common.cancel, lang)}
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="prod-name"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              {tr(COPY.biz.productNameLabel, lang)}
            </label>
            <input
              id="prod-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.TITLE_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={lang === 'si' ? 'උදා: රතු කැකුළු සහල්' : 'e.g. Red Kekulu Rice'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="prod-category"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.productCategoryLabel, lang)}
              </label>
              <input
                id="prod-category"
                type="text"
                list="biz-category-suggestions"
                maxLength={FIELD_LIMITS.CATEGORY_MAX}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={lang === 'si' ? 'උදා: සහල් / කෑම / බීම' : 'e.g. Grains / Meals'}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
              <datalist id="biz-category-suggestions">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="prod-unit"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.unitLabel, lang)}
              </label>
              <select
                id="prod-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as BusinessUnit)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {BUSINESS_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {BUSINESS_UNIT_LABELS[u][lang]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="prod-stock"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.stockQtyLabel, lang)} ({unitShort(unit)})
              </label>
              <input
                id="prod-stock"
                type="number"
                inputMode="decimal"
                required
                min={0}
                max={FIELD_LIMITS.STOCK_MAX}
                step="any"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="25"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="prod-low-alert"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.lowAlertLabel, lang)}
              </label>
              <input
                id="prod-low-alert"
                type="number"
                inputMode="decimal"
                min={0}
                max={FIELD_LIMITS.STOCK_MAX}
                step="any"
                value={lowStockAlert}
                onChange={(e) => setLowStockAlert(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="prod-cost"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.costPriceLabel, lang)}
              </label>
              <input
                id="prod-cost"
                type="number"
                inputMode="decimal"
                required
                min={0}
                max={FIELD_LIMITS.AMOUNT_MAX}
                step="any"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="210"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="prod-sell"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.sellingPriceLabel, lang)}
              </label>
              <input
                id="prod-sell"
                type="number"
                inputMode="decimal"
                required
                min={1}
                max={FIELD_LIMITS.AMOUNT_MAX}
                step="any"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="240"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {(Number(sellingPrice) > 0 || Number(costPrice) > 0) && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                {tr(COPY.biz.unitProfitPreview, lang)}
              </span>
              <span
                className={`font-bold font-mono-num ${
                  previewProfit.unitProfit < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#0B7A75] dark:text-[#2DD4BF]'
                }`}
              >
                {previewProfit.unitProfit >= 0 ? '+' : ''}
                {formatRs(previewProfit.unitProfit)} ({previewProfit.marginPct}%)
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>
              {editingId ? tr(COPY.biz.updateProductBtn, lang) : tr(COPY.biz.addProductBtn, lang)}
            </span>
          </button>
        </form>

        {/* Quick Starter Templates */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-[#0B7A75] dark:text-[#2DD4BF]" />
            <span>{tr(COPY.biz.loadStarterBtn, lang)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void handleLoadStarter(businessType === 'food_shop' ? 'food_shop' : 'grocery')
              }
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0B7A75] transition-colors"
            >
              {BUSINESS_TYPE_LABELS[businessType === 'food_shop' ? 'food_shop' : 'grocery'][lang]}
            </button>
            <button
              type="button"
              onClick={() =>
                void handleLoadStarter(businessType === 'food_shop' ? 'grocery' : 'food_shop')
              }
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0B7A75] transition-colors"
            >
              {BUSINESS_TYPE_LABELS[businessType === 'food_shop' ? 'grocery' : 'food_shop'][lang]}
            </button>
          </div>
          {starterMsg && (
            <p className="text-xs text-[#0B7A75] dark:text-[#2DD4BF]">{starterMsg}</p>
          )}
        </div>
      </section>

      {/* Right: Inventory List + Restock */}
      <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.biz.inventoryTitle, lang)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
              {summary.totalProducts} {lang === 'si' ? 'වර්ග' : 'items'} ·{' '}
              {tr(COPY.biz.stockCostValue, lang)}: {formatRs(summary.totalStockCostValue)}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr(COPY.biz.stockRetailValue, lang)}
            </div>
            <div className="text-base font-bold font-mono-num text-[#0B7A75] dark:text-[#2DD4BF]">
              {formatRs(summary.totalStockRetailValue)}
            </div>
          </div>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                filterCategory === 'all'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tr(COPY.expenses.filterAll, lang)}
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                  filterCategory === cat
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative sm:w-52 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(COPY.common.searchPlaceholder, lang)}
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Inline Restock Panel */}
        {restockTarget && (
          <form
            onSubmit={handleConfirmRestock}
            className="rounded-xl bg-teal-50/70 dark:bg-teal-950/25 border border-[#0B7A75]/40 dark:border-[#2DD4BF]/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr(COPY.biz.restockBtn, lang)}: {restockTarget.name}
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {tr(COPY.common.close, lang)}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.biz.restockAddQty, lang)} ({unitShort(restockTarget.unit)})
                </label>
                <input
                  type="number"
                  required
                  min={0.001}
                  step="any"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  placeholder="10"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.biz.costPriceLabel, lang)}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={restockCost}
                  onChange={(e) => setRestockCost(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.biz.sellingPriceLabel, lang)}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={restockSell}
                  onChange={(e) => setRestockSell(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={restockLogExp}
                onChange={(e) => setRestockLogExp(e.target.checked)}
                className="rounded border-slate-300 text-[#0B7A75]"
              />
              <span>
                {tr(COPY.biz.restockLogExpense, lang)} (
                {formatRs((Number(restockQty) || 0) * (Number(restockCost) || 0))})
              </span>
            </label>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B7A75] text-white text-xs font-semibold hover:bg-[#096662]"
            >
              {tr(COPY.biz.restockSaveBtn, lang)}
            </button>
          </form>
        )}

        {filteredProducts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {tr(COPY.biz.noProducts, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredProducts.map((p) => {
              const status = getStockStatus(p);
              const { unitProfit, marginPct } = calculateUnitProfit(p.costPrice, p.sellingPrice);
              return (
                <div
                  key={p.id}
                  data-testid={`product-row-${p.id}`}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {p.name}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${
                          status === 'out'
                            ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                            : status === 'low'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {status === 'out'
                          ? tr(COPY.biz.outOfStockBadge, lang)
                          : status === 'low'
                            ? tr(COPY.biz.lowStockBadge, lang)
                            : tr(COPY.biz.inStockBadge, lang)}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1 font-mono-num">
                      <span>{p.category}</span>
                      <span>
                        {lang === 'si' ? 'තොගය' : 'Stock'}:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {p.stockQty} {unitShort(p.unit)}
                        </strong>
                      </span>
                      <span>
                        {lang === 'si' ? 'මුල් මිල' : 'Cost'}: {formatRs(p.costPrice)}
                      </span>
                      <span>
                        {lang === 'si' ? 'විකුණන මිල' : 'Sell'}: {formatRs(p.sellingPrice)}
                      </span>
                      <span className="text-[#0B7A75] dark:text-[#2DD4BF] font-semibold">
                        {lang === 'si' ? 'ලාභය' : 'Profit'}: +{formatRs(unitProfit)} ({marginPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openRestock(p)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#0B7A75] hover:text-white transition-colors"
                      aria-label={`${tr(COPY.biz.restockBtn, lang)} ${p.name}`}
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      <span>+</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditClick(p)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#0B7A75] dark:hover:text-[#2DD4BF] hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                      aria-label={`${tr(COPY.biz.editProductTitle, lang)} ${p.name}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteProduct(p.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      aria-label={`${tr(COPY.common.delete, lang)} ${p.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
