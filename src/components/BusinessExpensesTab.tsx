import { Plus, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { BUSINESS_EXPENSE_CATEGORIES, COPY, tr } from '../i18n';
import {
  BusinessExpense,
  BusinessExpenseCategory,
  FIELD_LIMITS,
  Language,
} from '../types';
import { currentMonthKey, formatRs, todayIso } from '../utils/finance';

interface Props {
  lang: Language;
  expenses: BusinessExpense[];
  onAdd: (entry: BusinessExpense) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  createId: (prefix: string) => string;
}

export const BusinessExpensesTab: React.FC<Props> = ({
  lang,
  expenses,
  onAdd,
  onDelete,
  createId,
}) => {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<BusinessExpenseCategory>('utilities');
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | BusinessExpenseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const monthKey = currentMonthKey();

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses
      .filter((e) => (filterCat === 'all' ? true : e.category === filterCat))
      .filter((e) =>
        q ? e.title.toLowerCase().includes(q) || e.notes.toLowerCase().includes(q) : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, filterCat, searchQuery]);

  const monthTotal = expenses
    .filter((e) => e.date.startsWith(monthKey))
    .reduce((acc, e) => acc + e.amount, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const num = Number(amount);
    if (!trimmed || !(num > 0)) return;

    setBusy(true);
    try {
      await onAdd({
        id: createId('bexp'),
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        amount: Math.min(FIELD_LIMITS.AMOUNT_MAX, Math.round(num * 100) / 100),
        category,
        date: FIELD_LIMITS.DATE_REGEX.test(date) ? date : todayIso(),
        notes: notes.trim().slice(0, FIELD_LIMITS.NOTES_MAX),
      });
      setTitle('');
      setAmount('');
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.biz.addBizExpTitle, lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'si'
              ? 'විදුලි බිල්, කඩ කුලී, ප්‍රවාහන සහ තොග ගැනීමේ වියදම් වෙනම සටහන් කරන්න.'
              : 'Track shop rent, electricity/gas, transport, wages, and stock purchases separately.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="biz-exp-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              {tr(COPY.biz.bizExpTitleLabel, lang)}
            </label>
            <input
              id="biz-exp-title"
              type="text"
              required
              maxLength={FIELD_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'si' ? 'උදා: කඩේ විදුලි බිල' : 'e.g. Shop Electricity Bill'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="biz-exp-amount"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.expenses.amountLabel, lang)}
              </label>
              <input
                id="biz-exp-amount"
                type="number"
                inputMode="decimal"
                required
                min={1}
                max={FIELD_LIMITS.AMOUNT_MAX}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="biz-exp-cat"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.expenses.categoryLabel, lang)}
              </label>
              <select
                id="biz-exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as BusinessExpenseCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {Object.entries(BUSINESS_EXPENSE_CATEGORIES).map(([k, labels]) => (
                  <option key={k} value={k}>
                    {labels[lang]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="biz-exp-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.expenses.dateLabel, lang)}
              </label>
              <input
                id="biz-exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="biz-exp-notes"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {tr(COPY.expenses.notesLabel, lang)}
              </label>
              <input
                id="biz-exp-notes"
                type="text"
                maxLength={FIELD_LIMITS.NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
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
              {tr(COPY.biz.bizExpListTitle, lang)}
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
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                filterCat === 'all'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tr(COPY.expenses.filterAll, lang)}
            </button>
            {(Object.keys(BUSINESS_EXPENSE_CATEGORIES) as BusinessExpenseCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                  filterCat === cat
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {BUSINESS_EXPENSE_CATEGORIES[cat][lang]}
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

        {filtered.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {tr(COPY.biz.noBizExpenses, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filtered.map((item) => (
              <div key={item.id} className="py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {item.date} · {BUSINESS_EXPENSE_CATEGORIES[item.category]?.[lang] || item.category}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 mr-1">
                    {formatRs(item.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void onDelete(item.id)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    aria-label={`${tr(COPY.common.delete, lang)} ${item.title}`}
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
