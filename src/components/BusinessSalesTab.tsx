import { Check, Plus, Search, ShoppingBag, Trash2, UserCheck } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { BUSINESS_UNIT_LABELS, COPY, tr } from '../i18n';
import {
  BusinessPaymentStatus,
  BusinessProduct,
  BusinessSale,
  FIELD_LIMITS,
  Language,
} from '../types';
import { computeSaleTotals, deductStockQuantity } from '../utils/business';
import { formatRs, todayIso } from '../utils/finance';

interface Props {
  lang: Language;
  products: BusinessProduct[];
  sales: BusinessSale[];
  onRecordSale: (sale: BusinessSale, linkedProduct?: BusinessProduct) => Promise<void> | void;
  onMarkCreditPaid: (saleId: string) => Promise<void> | void;
  onDeleteSale: (sale: BusinessSale) => Promise<void> | void;
  createId: (prefix: string) => string;
}

export const BusinessSalesTab: React.FC<Props> = ({
  lang,
  products,
  sales,
  onRecordSale,
  onMarkCreditPaid,
  onDeleteSale,
  createId,
}) => {
  const [saleMode, setSaleMode] = useState<'product' | 'custom'>(
    products.length > 0 ? 'product' : 'custom',
  );
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [qtySold, setQtySold] = useState('1');
  const [unitSellPrice, setUnitSellPrice] = useState(
    products[0] ? String(products[0].sellingPrice) : '',
  );

  // Custom sale fields
  const [customTitle, setCustomTitle] = useState('');
  const [customTotal, setCustomTotal] = useState('');
  const [customCost, setCustomCost] = useState('');

  // Shared sale fields
  const [customerName, setCustomerName] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<BusinessPaymentStatus>('paid');
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // History filter
  const [filterMode, setFilterMode] = useState<'all' | 'credit'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === selectedProductId)) {
      setSelectedProductId(products[0].id);
      setUnitSellPrice(String(products[0].sellingPrice));
    }
  }, [products, selectedProductId]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  const handleProductChange = (nextId: string) => {
    setSelectedProductId(nextId);
    const prod = products.find((p) => p.id === nextId);
    if (prod) {
      setUnitSellPrice(String(prod.sellingPrice));
    }
  };

  const unitShort = (u: BusinessProduct['unit']) =>
    lang === 'si' ? BUSINESS_UNIT_LABELS[u].shortSi : BUSINESS_UNIT_LABELS[u].shortEn;

  const preview = useMemo(() => {
    if (saleMode === 'product' && selectedProduct) {
      const qty = Math.max(0, Number(qtySold) || 0);
      const sellPrice = Math.max(0, Number(unitSellPrice) || 0);
      const totals = computeSaleTotals({
        quantitySold: qty || 0,
        costPricePerUnit: selectedProduct.costPrice,
        sellingPricePerUnit: sellPrice,
      });
      const remainingStock = deductStockQuantity(selectedProduct.stockQty, qty);
      return {
        totalAmount: qty > 0 ? totals.totalAmount : 0,
        profit: qty > 0 ? totals.profit : 0,
        remainingStock,
      };
    }
    const tot = Math.max(0, Number(customTotal) || 0);
    const cost = Math.max(0, Number(customCost) || 0);
    return {
      totalAmount: tot,
      profit: tot - cost,
      remainingStock: null as number | null,
    };
  }, [saleMode, selectedProduct, qtySold, unitSellPrice, customTotal, customCost]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sales
      .filter((s) => (filterMode === 'credit' ? s.paymentStatus === 'credit' : true))
      .filter((s) =>
        q
          ? s.productName.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.notes.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [sales, filterMode, searchQuery]);

  const totalShownSales = filteredSales.reduce((acc, s) => acc + s.totalAmount, 0);
  const totalCreditOwed = sales
    .filter((s) => s.paymentStatus === 'credit')
    .reduce((acc, s) => acc + s.totalAmount, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeDate = FIELD_LIMITS.DATE_REGEX.test(date) ? date : todayIso();
    const safeCustomer = customerName.trim().slice(0, FIELD_LIMITS.CUSTOMER_MAX);
    const safeNotes = notes.trim().slice(0, FIELD_LIMITS.NOTES_MAX);

    if (saleMode === 'product' && selectedProduct) {
      const qty = Math.max(0.001, Math.min(FIELD_LIMITS.STOCK_MAX, Number(qtySold) || 0));
      const sellUnit = Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(unitSellPrice) || 0));
      if (!(qty > 0) || !(sellUnit > 0)) return;

      const totals = computeSaleTotals({
        quantitySold: qty,
        costPricePerUnit: selectedProduct.costPrice,
        sellingPricePerUnit: sellUnit,
      });

      setBusy(true);
      try {
        await onRecordSale(
          {
            id: createId('sale'),
            productId: selectedProduct.id,
            productName: selectedProduct.name.slice(0, FIELD_LIMITS.TITLE_MAX),
            quantitySold: Math.round(qty * 1000) / 1000,
            unit: selectedProduct.unit,
            costPricePerUnit: selectedProduct.costPrice,
            sellingPricePerUnit: sellUnit,
            totalAmount: totals.totalAmount,
            costTotal: totals.costTotal,
            profit: totals.profit,
            customerName: safeCustomer,
            paymentStatus,
            date: safeDate,
            notes: safeNotes,
          },
          selectedProduct,
        );
        setQtySold('1');
        setCustomerName('');
        setNotes('');
        setPaymentStatus('paid');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Custom / quick sale
    const titleTrimmed = customTitle.trim();
    const tot = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(customTotal) || 0));
    const cost = Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(customCost) || 0));
    if (!titleTrimmed || !(tot > 0)) return;

    setBusy(true);
    try {
      await onRecordSale({
        id: createId('sale'),
        productId: '',
        productName: titleTrimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        quantitySold: 1,
        unit: 'unit',
        costPricePerUnit: cost,
        sellingPricePerUnit: tot,
        totalAmount: Math.round(tot * 100) / 100,
        costTotal: Math.round(cost * 100) / 100,
        profit: Math.round((tot - cost) * 100) / 100,
        customerName: safeCustomer,
        paymentStatus,
        date: safeDate,
        notes: safeNotes,
      });
      setCustomTitle('');
      setCustomTotal('');
      setCustomCost('');
      setCustomerName('');
      setNotes('');
      setPaymentStatus('paid');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Record Sale Form */}
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <ShoppingBag className="w-5 h-5 text-[#0B7A75] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.biz.recordSaleTitle, lang)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'si'
                ? 'තොගයෙන් විකුණූ විට ඉතිරි ප්‍රමාණය ස්වයංක්‍රීයව අඩු වේ.'
                : 'Stock quantities deduct automatically when selling from inventory.'}
            </p>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => setSaleMode('product')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${
              saleMode === 'product'
                ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tr(COPY.biz.saleModeProduct, lang)}
          </button>
          <button
            type="button"
            onClick={() => setSaleMode('custom')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
              saleMode === 'custom'
                ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tr(COPY.biz.saleModeCustom, lang)}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {saleMode === 'product' && selectedProduct ? (
            <>
              <div>
                <label
                  htmlFor="sale-product-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  {tr(COPY.biz.selectProductLabel, lang)}
                </label>
                <select
                  id="sale-product-select"
                  value={selectedProductId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stockQty} {unitShort(p.unit)} · {formatRs(p.sellingPrice)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label
                    htmlFor="sale-qty"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {tr(COPY.biz.qtySoldLabel, lang)} ({unitShort(selectedProduct.unit)})
                  </label>
                  <input
                    id="sale-qty"
                    type="number"
                    inputMode="decimal"
                    required
                    min={0.001}
                    max={FIELD_LIMITS.STOCK_MAX}
                    step="any"
                    value={qtySold}
                    onChange={(e) => setQtySold(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sale-unit-price"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {tr(COPY.biz.saleUnitPriceLabel, lang)}
                  </label>
                  <input
                    id="sale-unit-price"
                    type="number"
                    inputMode="decimal"
                    required
                    min={1}
                    max={FIELD_LIMITS.AMOUNT_MAX}
                    step="any"
                    value={unitSellPrice}
                    onChange={(e) => setUnitSellPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {preview.remainingStock !== null && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2 flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {tr(COPY.biz.remainingAfterSale, lang)}
                  </span>
                  <span
                    className={`font-bold font-mono-num ${
                      preview.remainingStock <= 0
                        ? 'text-red-600 dark:text-red-400'
                        : preview.remainingStock <= selectedProduct.lowStockAlert
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {preview.remainingStock} {unitShort(selectedProduct.unit)}
                    {preview.remainingStock <= 0 ? ` (${tr(COPY.biz.outOfStockBadge, lang)})` : ''}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label
                  htmlFor="custom-sale-title"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  {tr(COPY.biz.customItemLabel, lang)}
                </label>
                <input
                  id="custom-sale-title"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.TITLE_MAX}
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={lang === 'si' ? 'උදා: දවසේ කෑම විකුණුම්' : 'e.g. Daily Lunch Packets'}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label
                    htmlFor="custom-sale-total"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {tr(COPY.biz.customTotalSaleLabel, lang)}
                  </label>
                  <input
                    id="custom-sale-total"
                    type="number"
                    inputMode="decimal"
                    required
                    min={1}
                    max={FIELD_LIMITS.AMOUNT_MAX}
                    step="any"
                    value={customTotal}
                    onChange={(e) => setCustomTotal(e.target.value)}
                    placeholder="1000"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-sale-cost"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {tr(COPY.biz.customTotalCostLabel, lang)}
                  </label>
                  <input
                    id="custom-sale-cost"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={FIELD_LIMITS.AMOUNT_MAX}
                    step="any"
                    value={customCost}
                    onChange={(e) => setCustomCost(e.target.value)}
                    placeholder="750"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="sale-customer"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.biz.customerLabel, lang)}
              </label>
              <input
                id="sale-customer"
                type="text"
                maxLength={FIELD_LIMITS.CUSTOMER_MAX}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={tr(COPY.biz.customerPlaceholder, lang)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="sale-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.expenses.dateLabel, lang)}
              </label>
              <input
                id="sale-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.biz.paymentStatusLabel, lang)}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentStatus('paid')}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                  paymentStatus === 'paid'
                    ? 'border-[#0B7A75] bg-[#0B7A75]/10 text-[#0B7A75] dark:border-[#2DD4BF] dark:text-[#2DD4BF]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr(COPY.biz.paymentPaid, lang)}
              </button>
              <button
                type="button"
                onClick={() => setPaymentStatus('credit')}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                  paymentStatus === 'credit'
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr(COPY.biz.paymentCredit, lang)}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="sale-notes"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              {tr(COPY.expenses.notesLabel, lang)}
            </label>
            <input
              id="sale-notes"
              type="text"
              maxLength={FIELD_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Live Total & Profit Preview */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(COPY.biz.saleTotalPreview, lang)}
              </div>
              <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatRs(preview.totalAmount)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(COPY.biz.saleProfitPreview, lang)}
              </div>
              <div
                className={`text-sm font-bold font-mono-num ${
                  preview.profit < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#0B7A75] dark:text-[#2DD4BF]'
                }`}
              >
                {preview.profit >= 0 ? '+' : ''}
                {formatRs(preview.profit)}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(COPY.biz.saveSaleBtn, lang)}</span>
          </button>
        </form>
      </section>

      {/* Right: Sales & Customer History */}
      <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.biz.salesHistoryTitle, lang)}
            </h2>
            {totalCreditOwed > 0 && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400 font-mono-num mt-0.5">
                {tr(COPY.biz.creditSales, lang)}: {formatRs(totalCreditOwed)}
              </p>
            )}
          </div>
          <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatRs(totalShownSales)}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tr(COPY.biz.filterAllSales, lang)}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('credit')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold ${
                filterMode === 'credit'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tr(COPY.biz.filterCreditOnly, lang)}
            </button>
          </div>

          <div className="relative sm:w-56 shrink-0">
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

        {filteredSales.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {tr(COPY.biz.noSales, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredSales.map((s) => (
              <div
                key={s.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {s.productName}
                    </span>
                    <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      × {s.quantitySold} {unitShort(s.unit)}
                    </span>
                    {s.customerName && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        <UserCheck className="w-3 h-3 text-[#0B7A75] dark:text-[#2DD4BF]" />
                        {s.customerName}
                      </span>
                    )}
                    {s.paymentStatus === 'credit' && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                        {tr(COPY.biz.paymentCredit, lang)}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                    {s.date}
                    {' · '}
                    <span className="text-[#0B7A75] dark:text-[#2DD4BF]">
                      {lang === 'si' ? 'ලාභය' : 'Profit'}: {s.profit >= 0 ? '+' : ''}
                      {formatRs(s.profit)}
                    </span>
                    {s.notes ? ` · ${s.notes}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 mr-1">
                    {formatRs(s.totalAmount)}
                  </span>

                  {s.paymentStatus === 'credit' && (
                    <button
                      type="button"
                      onClick={() => void onMarkCreditPaid(s.id)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{tr(COPY.biz.markCreditPaid, lang)}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void onDeleteSale(s)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    aria-label={`${tr(COPY.common.delete, lang)} ${s.productName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
