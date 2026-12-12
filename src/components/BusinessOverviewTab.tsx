import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Package,
  Plus,
  Receipt,
  Settings2,
  Store,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { BUSINESS_TYPE_LABELS, BUSINESS_UNIT_LABELS, COPY, tr } from '../i18n';
import {
  AppTab,
  BusinessExpense,
  BusinessProduct,
  BusinessSale,
  BusinessType,
  FIELD_LIMITS,
  Language,
  UserSettings,
} from '../types';
import {
  BusinessPeriod,
  analyzeCounterCash,
  calculateBusinessMetrics,
  calculateInventorySummary,
  getStockStatus,
} from '../utils/business';
import { formatRs } from '../utils/finance';

interface Props {
  lang: Language;
  settings: UserSettings;
  products: BusinessProduct[];
  sales: BusinessSale[];
  expenses: BusinessExpense[];
  onNavigate: (tab: AppTab) => void;
  onUpdateSettings: (next: UserSettings) => Promise<void> | void;
}

export const BusinessOverviewTab: React.FC<Props> = ({
  lang,
  settings,
  products,
  sales,
  expenses,
  onNavigate,
  onUpdateSettings,
}) => {
  const [period, setPeriod] = useState<BusinessPeriod>('today');
  const [editingShop, setEditingShop] = useState(false);
  const [shopNameDraft, setShopNameDraft] = useState(settings.businessName || '');
  const [shopTypeDraft, setShopTypeDraft] = useState<BusinessType>(settings.businessType || 'grocery');
  const [counterInput, setCounterInput] = useState<string>(
    settings.counterCashInput && settings.counterCashInput > 0
      ? String(settings.counterCashInput)
      : '100000',
  );

  useEffect(() => {
    setShopNameDraft(settings.businessName || '');
    setShopTypeDraft(settings.businessType || 'grocery');
    if (typeof settings.counterCashInput === 'number' && settings.counterCashInput > 0) {
      setCounterInput(String(settings.counterCashInput));
    }
  }, [settings.businessName, settings.businessType, settings.counterCashInput]);

  const metrics = calculateBusinessMetrics(sales, expenses, period);
  const inventory = calculateInventorySummary(products);
  const numericCounter = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(counterInput) || 0));
  const counterAnalysis = analyzeCounterCash(numericCounter, metrics, inventory);

  const alertProducts = products
    .filter((p) => getStockStatus(p) !== 'in_stock')
    .sort((a, b) => a.stockQty - b.stockQty);

  const profitPctBar =
    counterAnalysis.counterAmount > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((counterAnalysis.estimatedNetProfit / counterAnalysis.counterAmount) * 100),
          ),
        )
      : 0;
  const costPctBar = Math.max(0, 100 - profitPctBar);

  const handleSaveShopProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({
      ...settings,
      businessName: shopNameDraft.trim().slice(0, FIELD_LIMITS.BUSINESS_NAME_MAX),
      businessType: shopTypeDraft,
    });
    setEditingShop(false);
  };

  const commitCounterCash = async (val: number) => {
    const clean = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Math.round(val)));
    setCounterInput(String(clean));
    if (clean !== (settings.counterCashInput || 0)) {
      await onUpdateSettings({ ...settings, counterCashInput: clean });
    }
  };

  const unitShort = (u: BusinessProduct['unit']) =>
    lang === 'si' ? BUSINESS_UNIT_LABELS[u].shortSi : BUSINESS_UNIT_LABELS[u].shortEn;

  const isLoss = metrics.netProfit < 0;

  return (
    <div className="space-y-6">
      {/* Shop Identity & Quick Actions */}
      <section className="rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B7A75]/10 dark:bg-[#2DD4BF]/10 flex items-center justify-center shrink-0 text-[#0B7A75] dark:text-[#2DD4BF]">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {settings.businessName?.trim() || tr(COPY.biz.defaultShopName, lang)}
                </h1>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {BUSINESS_TYPE_LABELS[settings.businessType || 'grocery'][lang]}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {inventory.totalProducts}{' '}
                {lang === 'si' ? 'භාණ්ඩ වර්ග' : 'items in catalog'} ·{' '}
                {tr(COPY.biz.stockCostValue, lang)}: {formatRs(inventory.totalStockCostValue)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('biz_sales')}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B7A75] text-white text-xs font-semibold hover:bg-[#096662] transition-colors text-center"
            >
              <span>{tr(COPY.biz.quickSaleBtn, lang)}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('biz_stock')}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-center"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(COPY.biz.quickStockBtn, lang)}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('biz_expenses')}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-center"
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(COPY.biz.quickExpenseBtn, lang)}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingShop((v) => !v)}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-center"
            >
              <Settings2 className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(COPY.biz.customizeBtn, lang)}</span>
            </button>
          </div>
        </div>

        {editingShop && (
          <form
            onSubmit={handleSaveShopProfile}
            className="pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.biz.shopNameLabel, lang)}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.BUSINESS_NAME_MAX}
                value={shopNameDraft}
                onChange={(e) => setShopNameDraft(e.target.value)}
                placeholder={tr(COPY.biz.defaultShopName, lang)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.biz.shopTypeLabel, lang)}
              </label>
              <select
                value={shopTypeDraft}
                onChange={(e) => setShopTypeDraft(e.target.value as BusinessType)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((t) => (
                  <option key={t} value={t}>
                    {BUSINESS_TYPE_LABELS[t][lang]}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#0B7A75] text-white text-xs font-semibold hover:bg-[#096662]"
              >
                {tr(COPY.common.save, lang)}
              </button>
              <button
                type="button"
                onClick={() => setEditingShop(false)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {tr(COPY.common.cancel, lang)}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Low Stock / Out of Stock Alert Strip */}
      {products.length > 0 && (
        <section
          className={`rounded-2xl border p-4 ${
            alertProducts.length > 0
              ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/80'
              : 'bg-white dark:bg-[#131C29] border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {alertProducts.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF] shrink-0" />
              )}
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr(COPY.biz.stockAlertsTitle, lang)}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('biz_stock')}
              className="text-xs font-semibold text-[#0B7A75] dark:text-[#2DD4BF] hover:underline"
            >
              {tr(COPY.bizNav.stock, lang)} →
            </button>
          </div>

          {alertProducts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              {tr(COPY.biz.allStockHealthy, lang)}
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {alertProducts.slice(0, 6).map((p) => {
                const isOut = p.stockQty <= 0;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl bg-white dark:bg-[#131C29] border border-amber-200/80 dark:border-amber-800/60 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                        {p.stockQty} {unitShort(p.unit)}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                        isOut
                          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isOut ? tr(COPY.biz.outOfStockBadge, lang) : tr(COPY.biz.lowStockBadge, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Main Analytics Grid: Profit Summary + Counter Cash vs Net Profit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Sales, COGS, Expenses & True Net Profit */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF]" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(COPY.biz.netProfitTitle, lang)}
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
              {(
                [
                  { id: 'today', label: tr(COPY.biz.periodToday, lang) },
                  { id: 'month', label: tr(COPY.biz.periodMonth, lang) },
                  { id: 'all', label: tr(COPY.biz.periodAll, lang) },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    period === opt.id
                      ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.biz.netProfitFormula, lang)}
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <span
                data-testid="biz-net-profit"
                className={`text-3xl sm:text-4xl font-bold font-mono-num tracking-tight ${
                  isLoss
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#0B7A75] dark:text-[#2DD4BF]'
                }`}
              >
                {formatRs(metrics.netProfit)}
              </span>
              {metrics.totalSales > 0 && (
                <span className="text-xs font-semibold font-mono-num text-slate-500 dark:text-slate-400">
                  ({metrics.netMarginPct}% {lang === 'si' ? 'ශුද්ද ලාභ ප්‍රතිශතය' : 'net margin'})
                </span>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  {tr(COPY.biz.totalSales, lang)} ({metrics.salesCount})
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  {tr(COPY.biz.cashSales, lang)}: {formatRs(metrics.cashCollected)} ·{' '}
                  {tr(COPY.biz.creditSales, lang)}: {formatRs(metrics.creditPending)}
                </div>
              </div>
              <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 shrink-0">
                + {formatRs(metrics.totalSales)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {tr(COPY.biz.cogsLabel, lang)}
              </span>
              <span className="text-sm font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                − {formatRs(metrics.totalCogs)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {tr(COPY.biz.grossProfitLabel, lang)}
              </span>
              <span className="text-sm font-bold font-mono-num text-[#0B7A75] dark:text-[#2DD4BF]">
                {formatRs(metrics.grossProfit)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  {tr(COPY.biz.operatingExpLabel, lang)}
                </div>
                {metrics.stockRestockSpend > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                    {tr(COPY.biz.restockExpLabel, lang)}: {formatRs(metrics.stockRestockSpend)}
                  </div>
                )}
              </div>
              <span className="text-sm font-semibold font-mono-num text-red-600 dark:text-red-400 shrink-0">
                − {formatRs(metrics.operatingExpenses)}
              </span>
            </div>
          </div>
        </section>

        {/* Right: Counter Cash vs True Net Profit Calculator */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start gap-2.5">
              <Banknote className="w-5 h-5 text-[#0B7A75] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(COPY.biz.counterTitle, lang)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {tr(COPY.biz.counterSub, lang)}
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="counter-cash-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.counterInputLabel, lang)}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="counter-cash-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={FIELD_LIMITS.AMOUNT_MAX}
                  value={counterInput}
                  onChange={(e) => setCounterInput(e.target.value)}
                  onBlur={() => void commitCounterCash(Number(counterInput) || 0)}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-base font-bold font-mono-num text-slate-900 dark:text-slate-100"
                />
                {metrics.recordedCounterCash > 0 && (
                  <button
                    type="button"
                    onClick={() => void commitCounterCash(metrics.recordedCounterCash)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                    title={tr(COPY.biz.useRecordedCash, lang)}
                  >
                    {formatRs(metrics.recordedCounterCash)}
                  </button>
                )}
              </div>
            </div>

            {counterAnalysis.marginSource === 'none' ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                {tr(COPY.biz.counterMarginEmpty, lang)}
              </p>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                  <div
                    style={{ width: `${profitPctBar}%` }}
                    className="bg-[#0B7A75] dark:bg-[#2DD4BF] transition-all"
                  />
                  <div
                    style={{ width: `${costPctBar}%` }}
                    className="bg-amber-500 transition-all"
                  />
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {tr(COPY.biz.counterProfitShare, lang)} ({counterAnalysis.effectiveMarginPct}%)
                    </span>
                    <span
                      data-testid="counter-net-profit-share"
                      className={`text-lg font-bold font-mono-num ${
                        counterAnalysis.estimatedNetProfit < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-[#0B7A75] dark:text-[#2DD4BF]'
                      }`}
                    >
                      {formatRs(counterAnalysis.estimatedNetProfit)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      {tr(COPY.biz.counterCostShare, lang)}
                    </span>
                    <span className="text-sm font-bold font-mono-num text-amber-700 dark:text-amber-400">
                      {formatRs(counterAnalysis.estimatedRestockAndCosts)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {counterAnalysis.marginSource === 'sales'
                    ? tr(COPY.biz.counterMarginFromSales, lang)
                    : tr(COPY.biz.counterMarginFromCatalog, lang)}
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2">
              <Package className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {tr(COPY.biz.stockCostValue, lang)}
                </div>
                <div className="font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatRs(inventory.totalStockCostValue)}
                </div>
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {tr(COPY.biz.stockRetailValue, lang)}
              </div>
              <div className="font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatRs(inventory.totalStockRetailValue)}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
