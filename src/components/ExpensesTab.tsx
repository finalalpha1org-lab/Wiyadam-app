import { Bell, Eye, Plus, Search, Trash2, Upload } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { COPY, EXPENSE_CATEGORIES, tr } from '../i18n';
import {
  ExpenseCategory,
  ExpenseEntry,
  FIELD_LIMITS,
  Language,
  ReceiptRecord,
} from '../types';
import { ReminderPreset } from './ReminderModal';
import { currentMonthKey, formatRs, todayIso } from '../utils/finance';
import {
  deleteReceiptRecord,
  getReceiptRecord,
  saveReceiptFile,
} from '../utils/receiptStorage';

interface Props {
  lang: Language;
  expenses: ExpenseEntry[];
  onAdd: (entry: ExpenseEntry) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onOpenReceipt: (receipt: ReceiptRecord) => void;
  onSetReminder: (preset: ReminderPreset) => void;
  createId: (prefix: string) => string;
}

export const ExpensesTab: React.FC<Props> = ({
  lang,
  expenses,
  onAdd,
  onDelete,
  onOpenReceipt,
  onSetReminder,
  createId,
}) => {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [filterCat, setFilterCat] = useState<'all' | ExpenseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const monthKey = currentMonthKey();

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => e.date.startsWith(monthKey))
      .filter((e) => (filterCat === 'all' ? true : e.category === filterCat))
      .filter((e) =>
        searchQuery.trim()
          ? e.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
            e.notes.toLowerCase().includes(searchQuery.trim().toLowerCase())
          : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, monthKey, filterCat, searchQuery]);

  const monthTotal = filteredExpenses.reduce((acc, item) => acc + item.amount, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    const trimmed = title.trim();
    if (!trimmed || !(numericAmount > 0)) return;

    setBusy(true);
    const id = createId('exp');
    try {
      let hasReceipt = false;
      let receiptName = '';
      if (receiptFile) {
        const saved = await saveReceiptFile(`expense_${id}`, receiptFile);
        hasReceipt = true;
        receiptName = saved.fileName;
      }

      await onAdd({
        id,
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        amount: Math.min(FIELD_LIMITS.AMOUNT_MAX, numericAmount),
        category,
        date: FIELD_LIMITS.DATE_REGEX.test(date) ? date : todayIso(),
        notes: notes.trim().slice(0, FIELD_LIMITS.NOTES_MAX),
        hasReceipt,
        receiptName: receiptName.slice(0, FIELD_LIMITS.RECEIPT_NAME_MAX),
      });

      setTitle('');
      setAmount('');
      setNotes('');
      setReceiptFile(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteReceiptRecord(`expense_${id}`);
    await onDelete(id);
  };

  const handleViewReceipt = async (id: string) => {
    const rec = await getReceiptRecord(`expense_${id}`);
    if (rec) {
      onOpenReceipt(rec);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.expenses.addTitle, lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(COPY.expenses.subtitle, lang)}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.expenses.nameLabel, lang)}
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'si' ? 'උදා: එළවළු හා සහල්' : 'e.g. Rice & Vegetables'}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.expenses.amountLabel, lang)}
              </label>
              <input
                type="number"
                required
                min={1}
                max={FIELD_LIMITS.AMOUNT_MAX}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="850"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.expenses.categoryLabel, lang)}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              >
                {Object.entries(EXPENSE_CATEGORIES).map(([k, labels]) => (
                  <option key={k} value={k}>
                    {labels[lang]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.expenses.dateLabel, lang)}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.expenses.notesLabel, lang)}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center justify-between gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111A] text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:border-[#0B7A75] transition-colors">
              <span className="truncate">
                {receiptFile ? receiptFile.name : tr(COPY.expenses.receiptLabel, lang)}
              </span>
              <Upload className="w-4 h-4 shrink-0 text-[#0B7A75] dark:text-[#2DD4BF]" />
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(COPY.expenses.addBtn, lang)}</span>
          </button>
        </form>
      </section>

      <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.expenses.title, lang)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{monthKey}</p>
          </div>
          <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatRs(monthTotal)}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
            <button
              type="button"
              onClick={() => setFilterCat('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filterCat === 'all'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tr(COPY.expenses.filterAll, lang)}
            </button>
            {(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  filterCat === cat
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {EXPENSE_CATEGORIES[cat][lang]}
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
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            />
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {tr(COPY.expenses.empty, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredExpenses.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {item.date} · {EXPENSE_CATEGORIES[item.category]?.[lang] || item.category}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 mr-1">
                    {formatRs(item.amount)}
                  </span>

                  {item.hasReceipt && (
                    <button
                      type="button"
                      onClick={() => handleViewReceipt(item.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#0B7A75] dark:text-[#2DD4BF] hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                      aria-label={tr(COPY.expenses.viewReceipt, lang)}
                      title={item.receiptName}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onSetReminder({
                        linkedType: 'expense',
                        linkedId: item.id,
                        title: item.title,
                        amount: item.amount,
                        suggestedDate: item.date,
                      })
                    }
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#0B7A75] dark:hover:text-[#2DD4BF] hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                    aria-label={tr(COPY.reminders.setBtn, lang)}
                    title={tr(COPY.reminders.setBtn, lang)}
                  >
                    <Bell className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    aria-label={tr(COPY.common.delete, lang)}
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
