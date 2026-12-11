import { AlertTriangle, ArrowRight, Bell, Check, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import React from 'react';
import { COPY, tr } from '../i18n';
import {
  AppTab,
  BillEntry,
  Language,
  LoanEntry,
  ReminderEntry,
  UserSettings,
} from '../types';
import {
  MonthlyDashboardMetrics,
  daysUntilDue,
  formatRs,
} from '../utils/finance';
import { ReminderPreset } from './ReminderModal';

interface Props {
  lang: Language;
  metrics: MonthlyDashboardMetrics;
  settings: UserSettings;
  loans: LoanEntry[];
  bills: BillEntry[];
  reminders: ReminderEntry[];
  onNavigate: (tab: AppTab) => void;
  onOpenReminderModal: (preset?: ReminderPreset) => void;
  onToggleReminder: (id: string, completed: boolean) => Promise<void> | void;
  onDeleteReminder: (id: string) => Promise<void> | void;
}

export const OverviewTab: React.FC<Props> = ({
  lang,
  metrics,
  settings,
  loans,
  bills,
  reminders,
  onNavigate,
  onOpenReminderModal,
  onToggleReminder,
  onDeleteReminder,
}) => {
  const { splitAmounts } = metrics;
  const hasIncome = metrics.totalIncome > 0;
  const isMonthDeficit = metrics.estimatedMonthlyBalance < 0;
  const isDayDeficit = metrics.todayBalance < 0;
  const isYearDeficit = metrics.estimatedAnnualBalance < 0;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const upcomingItems = [
    ...loans
      .filter((l) => l.balance > 0)
      .map((l) => ({
        id: `loan_${l.id}`,
        title: l.title,
        amount: l.monthlyPayment,
        kind: lang === 'si' ? 'ණය' : 'Loan',
        dueDay: l.dueDay,
        ...daysUntilDue(l.dueDay, l.lastPaidMonth),
      })),
    ...bills.map((b) => ({
      id: `bill_${b.id}`,
      title: b.title,
      amount: b.amount,
      kind: lang === 'si' ? 'බිල්' : 'Bill',
      dueDay: b.dueDay,
      ...daysUntilDue(b.dueDay, b.lastPaidMonth),
    })),
  ].sort((a, b) => a.days - b.days);

  return (
    <div className="space-y-6">
      {/* Ordered Quick Jump & Primary Action Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('income')}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B7A75] text-white text-xs sm:text-sm font-semibold hover:bg-[#096662] transition-colors whitespace-nowrap shrink-0"
          >
            <span>{tr(COPY.income.addBtn, lang)}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <span>{tr(COPY.expenses.addBtn, lang)}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenReminderModal()}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Bell className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF]" />
            <span>{tr(COPY.reminders.setBtn, lang)}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 md:pt-0">
          {[
            { id: 'section-daily', label: tr(COPY.overview.navDaily, lang) },
            { id: 'section-monthly', label: tr(COPY.overview.navMonthly, lang) },
            { id: 'section-yearly', label: tr(COPY.overview.navYearly, lang) },
            { id: 'section-reminders', label: tr(COPY.overview.navReminders, lang) },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => scrollToSection(nav.id)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0B111A] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#0B7A75] dark:hover:text-[#2DD4BF] transition-colors whitespace-nowrap shrink-0"
            >
              {nav.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: DAILY INCOME & EXPENSES (ACCURATE · LIVE UPDATED STATUS) */}
      <section
        id="section-daily"
        className="scroll-mt-20 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.overview.dailyTitle, lang)}
            </h2>
            <p className="text-xs font-medium text-[#0B7A75] dark:text-[#2DD4BF] mt-0.5">
              {tr(COPY.overview.dailyBadge, lang)}
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
            {metrics.todayKey}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.dailyIncome, lang)}
            </div>
            <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatRs(metrics.todayIncome)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.dailyIncomeHint, lang)}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.dailyRealSpent, lang)}
            </div>
            <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatRs(metrics.todayExpenses)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
              {tr(COPY.overview.dailyLoggedCount, lang)}: {metrics.todayExpensesCount}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.dailyBalance, lang)}
            </div>
            <div
              className={`text-2xl font-bold font-mono-num ${
                isDayDeficit
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0B7A75] dark:text-[#2DD4BF]'
              }`}
            >
              {formatRs(metrics.todayBalance)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {!hasIncome
                ? tr(COPY.overview.noIncomeYet, lang)
                : isDayDeficit
                  ? tr(COPY.overview.aboveIncome, lang)
                  : tr(COPY.overview.dailyBadge, lang)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs text-slate-600 dark:text-slate-300">
          <div>
            {tr(COPY.overview.dailyFoodBenchmark, lang)}:{' '}
            <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
              {formatRs(metrics.estimatedDailyFood)}
            </span>{' '}
            <span className="text-slate-500 dark:text-slate-400">
              ({lang === 'si' ? `අද ආහාර: ${formatRs(metrics.todayFoodExpenses)}` : `Logged food today: ${formatRs(metrics.todayFoodExpenses)}`})
            </span>
          </div>

          {metrics.todayDueObligations > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('obligations')}
              className="font-semibold text-red-600 dark:text-red-400 hover:underline font-mono-num"
            >
              {tr(COPY.overview.dailyDueToday, lang)}: {formatRs(metrics.todayDueObligations)}
            </button>
          )}
        </div>
      </section>

      {/* SECTION 2: MONTHLY INCOME & EXPENSES (ESTIMATE + CONSUMPTION STATUS) */}
      <section
        id="section-monthly"
        className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
      >
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(COPY.overview.monthlyTitle, lang)}
              </h2>
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mt-0.5">
                {tr(COPY.overview.monthlyBadge, lang)}
              </p>
            </div>
            <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
              {metrics.monthKey}
            </span>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.monthlyEstBalance, lang)}
            </div>
            <div
              className={`text-3xl sm:text-4xl font-bold font-mono-num tracking-tight ${
                isMonthDeficit
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0B7A75] dark:text-[#2DD4BF]'
              }`}
            >
              {formatRs(metrics.estimatedMonthlyBalance)}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {tr(COPY.overview.monthlyIncome, lang)}
              </span>
              <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                + {formatRs(metrics.totalIncome)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {tr(COPY.overview.monthlyLoggedExpenses, lang)}
              </span>
              <span className="text-sm font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                − {formatRs(metrics.totalExpenses)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  {tr(COPY.overview.monthlyRemainingFood, lang)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  {tr(COPY.overview.monthlyEstimate, lang)}: {formatRs(metrics.estimatedMonthlyFood)} ·{' '}
                  {tr(COPY.overview.realFoodSpent, lang)}: {formatRs(metrics.realFoodExpenses)}
                </div>
              </div>
              <span className="text-sm font-semibold font-mono-num text-amber-700 dark:text-amber-400 shrink-0">
                − {formatRs(metrics.remainingFoodEstimate)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {tr(COPY.overview.monthlyLoansBills, lang)}
              </span>
              <span className="text-sm font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                − {formatRs(metrics.totalObligations)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {tr(COPY.overview.monthlyActualSoFar, lang)}
              </span>
              <span className="text-xs font-semibold font-mono-num text-slate-700 dark:text-slate-200">
                {formatRs(metrics.remainingBalance)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(COPY.overview.splitTitle, lang)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(COPY.overview.splitSub, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-semibold text-[#0B7A75] dark:text-[#2DD4BF] hover:underline whitespace-nowrap shrink-0"
              >
                {tr(COPY.nav.settings, lang)}
              </button>
            </div>

            {metrics.estimatedMonthlyBalance > 0 ? (
              <div className="space-y-4">
                <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                  <div
                    style={{ width: `${splitAmounts.bankPct}%` }}
                    className="bg-[#0B7A75] dark:bg-[#2DD4BF] transition-all"
                  />
                  <div
                    style={{ width: `${splitAmounts.cashPct}%` }}
                    className="bg-amber-500 transition-all"
                  />
                  <div
                    style={{ width: `${splitAmounts.funPct}%` }}
                    className="bg-slate-500 dark:bg-slate-400 transition-all"
                  />
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-700 dark:text-slate-300">
                      {tr(COPY.overview.bank, lang)}{' '}
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                        · {splitAmounts.bankPct}%
                      </span>
                    </span>
                    <span className="text-sm font-bold font-mono-num text-[#0B7A75] dark:text-[#2DD4BF]">
                      {formatRs(splitAmounts.bank)}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-700 dark:text-slate-300">
                      {tr(COPY.overview.cash, lang)}{' '}
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                        · {splitAmounts.cashPct}%
                      </span>
                    </span>
                    <span className="text-sm font-bold font-mono-num text-amber-700 dark:text-amber-400">
                      {formatRs(splitAmounts.cash)}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-700 dark:text-slate-300">
                      {tr(COPY.overview.fun, lang)}{' '}
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                        · {splitAmounts.funPct}%
                      </span>
                    </span>
                    <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatRs(splitAmounts.fun)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                {!hasIncome ? tr(COPY.overview.noIncomeYet, lang) : tr(COPY.overview.aboveIncome, lang)}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr(COPY.settings.householdLabel, lang)}: {settings.persons}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {tr(COPY.overview.foodRealNote, lang)}
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 3: YEARLY INCOME & EXPENSES (12-MONTH ESTIMATE WITH CURRENT STATUS) */}
      <section
        id="section-yearly"
        className="scroll-mt-20 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.overview.yearlyTitle, lang)}
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(COPY.overview.yearlyBadge, lang)}
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
            {metrics.yearKey} (12 mo)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.yearlyIncome, lang)}
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatRs(metrics.estimatedAnnualIncome)}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.yearlyExpenses, lang)}
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatRs(metrics.estimatedAnnualExpenses)}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.yearlyObligations, lang)}
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatRs(metrics.estimatedAnnualObligations)}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200/70 dark:border-slate-800 p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(COPY.overview.yearlyBalance, lang)}
            </div>
            <div
              className={`text-xl font-bold font-mono-num ${
                isYearDeficit
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0B7A75] dark:text-[#2DD4BF]'
              }`}
            >
              {formatRs(metrics.estimatedAnnualBalance)}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
          {tr(COPY.overview.yearlyYtdNote, lang)} ({metrics.yearKey}): {formatRs(metrics.ytdExpenses)}
        </div>
      </section>

      {/* SECTION 4: UPCOMING BILLS, LOANS & SCHEDULED REMINDERS */}
      <section
        id="section-reminders"
        className="scroll-mt-20 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.overview.upcomingTitle, lang)}
          </h2>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenReminderModal()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#0B7A75] hover:text-white transition-colors whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{tr(COPY.reminders.setBtn, lang)}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('obligations')}
              className="text-xs font-semibold text-[#0B7A75] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
            >
              {tr(COPY.nav.obligations, lang)}
            </button>
          </div>
        </div>

        {upcomingItems.length === 0 && reminders.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            {tr(COPY.overview.noUpcoming, lang)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {upcomingItems.slice(0, 6).map((item) => {
              const isUrgent = !item.isPaidThisMonth && item.days <= 3;
              let dueLabel = `${item.days} ${tr(COPY.overview.daysLeft, lang)}`;
              if (item.isPaidThisMonth) {
                dueLabel = tr(COPY.overview.paidTag, lang);
              } else if (item.isOverdueThisMonth) {
                dueLabel = `${tr(COPY.overview.overdue, lang)} (${Math.abs(item.days)}d)`;
              } else if (item.days === 0) {
                dueLabel = tr(COPY.overview.dueToday, lang);
              } else if (item.days === 1) {
                dueLabel = tr(COPY.overview.dueTomorrow, lang);
              }

              return (
                <div
                  key={item.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.kind} · {lang === 'si' ? `දින ${item.dueDay}` : `Day ${item.dueDay}`}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatRs(item.amount)}
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        item.isPaidThisMonth
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isUrgent
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.isPaidThisMonth ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : isUrgent ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{dueLabel}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {reminders.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr(COPY.reminders.customHeading, lang)}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {reminders.map((rem) => (
                <div key={rem.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold truncate ${
                        rem.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {rem.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                      {rem.date} · {rem.time}
                      {rem.amount > 0 ? ` · ${formatRs(rem.amount)}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleReminder(rem.id, !rem.completed)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors ${
                        rem.completed
                          ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                          : 'text-slate-400 hover:text-[#0B7A75] dark:hover:text-[#2DD4BF] hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      aria-label={tr(COPY.reminders.markDone, lang)}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem.id)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      aria-label={tr(COPY.common.delete, lang)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

