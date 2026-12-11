import { Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { COPY, INCOME_CATEGORIES, INCOME_FREQUENCIES, tr } from '../i18n';
import {
  FIELD_LIMITS,
  IncomeCategory,
  IncomeEntry,
  IncomeFrequency,
  Language,
} from '../types';
import { currentMonthKey, formatRs, incomeMonthlyEquivalent } from '../utils/finance';

interface Props {
  lang: Language;
  incomes: IncomeEntry[];
  onAdd: (entry: Omit<IncomeEntry, 'id'>) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
}

export const IncomeTab: React.FC<Props> = ({ lang, incomes, onAdd, onDelete }) => {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<IncomeCategory>('salary');
  const [frequency, setFrequency] = useState<IncomeFrequency>('monthly');
  const [daysPerMonth, setDaysPerMonth] = useState('22');
  const [busy, setBusy] = useState(false);

  const monthKey = currentMonthKey();
  const activeIncomes = incomes.filter((i) => i.month === monthKey || i.frequency === 'monthly');
  const totalMonthly = activeIncomes.reduce((acc, item) => acc + incomeMonthlyEquivalent(item), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    const trimmed = title.trim();
    if (!trimmed || !(numericAmount > 0)) return;

    setBusy(true);
    try {
      await onAdd({
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        amount: Math.min(FIELD_LIMITS.AMOUNT_MAX, numericAmount),
        category,
        frequency,
        daysPerMonth:
          frequency === 'daily'
            ? Math.max(1, Math.min(31, Math.round(Number(daysPerMonth) || 22)))
            : 1,
        month: monthKey,
      });
      setTitle('');
      setAmount('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.income.addTitle, lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(COPY.income.subtitle, lang)}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.income.nameLabel, lang)}
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'si' ? 'උදා: මාසික පඩිය / අමතර වැඩ' : 'e.g. Monthly Salary'}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.income.amountLabel, lang)}
              </label>
              <input
                type="number"
                required
                min={1}
                max={FIELD_LIMITS.AMOUNT_MAX}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="30000"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.income.categoryLabel, lang)}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IncomeCategory)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              >
                {Object.entries(INCOME_CATEGORIES).map(([k, labels]) => (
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
                {tr(COPY.income.frequencyLabel, lang)}
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as IncomeFrequency)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              >
                {Object.entries(INCOME_FREQUENCIES).map(([k, labels]) => (
                  <option key={k} value={k}>
                    {labels[lang]}
                  </option>
                ))}
              </select>
            </div>

            {frequency === 'daily' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.income.daysLabel, lang)}
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={daysPerMonth}
                  onChange={(e) => setDaysPerMonth(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(COPY.income.addBtn, lang)}</span>
          </button>
        </form>
      </section>

      <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.income.title, lang)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {monthKey}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.income.monthlyEq, lang)}
            </div>
            <div className="text-xl font-bold font-mono-num text-[#0B7A75] dark:text-[#2DD4BF]">
              {formatRs(totalMonthly)}
            </div>
          </div>
        </div>

        {activeIncomes.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {tr(COPY.income.empty, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {activeIncomes.map((item) => {
              const monthlyEq = incomeMonthlyEquivalent(item);
              return (
                <div
                  key={item.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {INCOME_CATEGORIES[item.category]?.[lang] || item.category} ·{' '}
                      {INCOME_FREQUENCIES[item.frequency]?.[lang] || item.frequency}
                      {item.frequency === 'daily'
                        ? ` · ${formatRs(item.amount)} × ${item.daysPerMonth}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatRs(monthlyEq)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      aria-label={tr(COPY.common.delete, lang)}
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
