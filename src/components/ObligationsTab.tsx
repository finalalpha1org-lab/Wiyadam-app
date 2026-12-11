import { Bell, CheckCircle2, Eye, Plus, Trash2, Upload } from 'lucide-react';
import React, { useState } from 'react';
import { BILL_CATEGORIES, COPY, tr } from '../i18n';
import {
  BillCategory,
  BillEntry,
  FIELD_LIMITS,
  Language,
  LoanEntry,
  ReceiptRecord,
} from '../types';
import { ReminderPreset } from './ReminderModal';
import {
  applyLoanPayment,
  currentMonthKey,
  daysUntilDue,
  formatRs,
  projectLoanUnpaid,
} from '../utils/finance';
import {
  deleteReceiptRecord,
  getReceiptRecord,
  saveReceiptFile,
} from '../utils/receiptStorage';

interface Props {
  lang: Language;
  loans: LoanEntry[];
  bills: BillEntry[];
  onAddLoan: (loan: LoanEntry) => Promise<void> | void;
  onPayLoan: (loan: LoanEntry, newBalance: number, paidMonth: string) => Promise<void> | void;
  onDeleteLoan: (id: string) => Promise<void> | void;
  onAddBill: (bill: BillEntry) => Promise<void> | void;
  onPayBill: (bill: BillEntry, paidMonth: string) => Promise<void> | void;
  onDeleteBill: (id: string) => Promise<void> | void;
  onOpenReceipt: (receipt: ReceiptRecord) => void;
  onSetReminder: (preset?: ReminderPreset) => void;
  createId: (prefix: string) => string;
}

export const ObligationsTab: React.FC<Props> = ({
  lang,
  loans,
  bills,
  onAddLoan,
  onPayLoan,
  onDeleteLoan,
  onAddBill,
  onPayBill,
  onDeleteBill,
  onOpenReceipt,
  onSetReminder,
  createId,
}) => {
  const [section, setSection] = useState<'loans' | 'bills'>('loans');

  // Loan form state
  const [loanTitle, setLoanTitle] = useState('');
  const [loanBalance, setLoanBalance] = useState('');
  const [loanRate, setLoanRate] = useState('14');
  const [loanPayment, setLoanPayment] = useState('');
  const [loanDay, setLoanDay] = useState('15');

  // Bill form state
  const [billTitle, setBillTitle] = useState('');
  const [billCategory, setBillCategory] = useState<BillCategory>('electricity');
  const [billAmount, setBillAmount] = useState('');
  const [billDay, setBillDay] = useState('10');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const monthKey = currentMonthKey();

  const handleLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = loanTitle.trim();
    const bal = Number(loanBalance);
    const rate = Number(loanRate) || 0;
    const pay = Number(loanPayment) || 0;
    const day = Math.max(1, Math.min(28, Math.round(Number(loanDay) || 1)));
    if (!trimmed || !(bal >= 0)) return;

    setBusy(true);
    try {
      await onAddLoan({
        id: createId('loan'),
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        balance: Math.min(FIELD_LIMITS.LOAN_BALANCE_MAX, bal),
        annualRate: Math.max(0, Math.min(FIELD_LIMITS.ANNUAL_RATE_MAX, rate)),
        monthlyPayment: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, pay)),
        dueDay: day,
        lastPaidMonth: '',
      });
      setLoanTitle('');
      setLoanBalance('');
      setLoanPayment('');
    } finally {
      setBusy(false);
    }
  };

  const handleBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = billTitle.trim();
    const amt = Number(billAmount);
    const day = Math.max(1, Math.min(28, Math.round(Number(billDay) || 1)));
    if (!trimmed || !(amt > 0)) return;

    setBusy(true);
    const id = createId('bill');
    try {
      let hasReceipt = false;
      let receiptName = '';
      if (billFile) {
        const saved = await saveReceiptFile(`bill_${id}`, billFile);
        hasReceipt = true;
        receiptName = saved.fileName;
      }

      await onAddBill({
        id,
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        category: billCategory,
        amount: Math.min(FIELD_LIMITS.AMOUNT_MAX, amt),
        dueDay: day,
        lastPaidMonth: '',
        hasReceipt,
        receiptName: receiptName.slice(0, FIELD_LIMITS.RECEIPT_NAME_MAX),
      });
      setBillTitle('');
      setBillAmount('');
      setBillFile(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBill = async (id: string) => {
    await deleteReceiptRecord(`bill_${id}`);
    await onDeleteBill(id);
  };

  const handleViewBillReceipt = async (id: string) => {
    const rec = await getReceiptRecord(`bill_${id}`);
    if (rec) onOpenReceipt(rec);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.obligations.title, lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(COPY.obligations.subtitle, lang)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => onSetReminder()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C29] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5 text-[#0B7A75] dark:text-[#2DD4BF]" />
            <span>{tr(COPY.reminders.setBtn, lang)}</span>
          </button>

          <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setSection('loans')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === 'loans'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tr(COPY.obligations.loansTab, lang)} ({loans.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('bills')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === 'bills'
                  ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tr(COPY.obligations.billsTab, lang)} ({bills.length})
            </button>
          </div>
        </div>
      </div>

      {section === 'loans' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.obligations.addLoanTitle, lang)}
            </h3>
            <form onSubmit={handleLoanSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.obligations.loanName, lang)}
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.TITLE_MAX}
                  value={loanTitle}
                  onChange={(e) => setLoanTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.loanBalance, lang)}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={FIELD_LIMITS.LOAN_BALANCE_MAX}
                    step="any"
                    value={loanBalance}
                    onChange={(e) => setLoanBalance(e.target.value)}
                    placeholder="100000"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.loanRate, lang)}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={FIELD_LIMITS.ANNUAL_RATE_MAX}
                    step="0.1"
                    value={loanRate}
                    onChange={(e) => setLoanRate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.loanPay, lang)}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={FIELD_LIMITS.AMOUNT_MAX}
                    step="any"
                    value={loanPayment}
                    onChange={(e) => setLoanPayment(e.target.value)}
                    placeholder="5000"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.dueDay, lang)}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={loanDay}
                    onChange={(e) => setLoanDay(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{tr(COPY.obligations.addLoanBtn, lang)}</span>
              </button>
            </form>
          </section>

          <div className="lg:col-span-7 space-y-4">
            {loans.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {tr(COPY.obligations.noLoans, lang)}
              </div>
            ) : (
              loans.map((loan) => {
                const projections = projectLoanUnpaid(loan);
                const due = daysUntilDue(loan.dueDay, loan.lastPaidMonth);
                const paidThisMonth = loan.lastPaidMonth === monthKey;

                return (
                  <article
                    key={loan.id}
                    className="rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {loan.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                          {formatRs(loan.balance)} · {loan.annualRate}% ·{' '}
                          {formatRs(loan.monthlyPayment)}/mo ·{' '}
                          {lang === 'si' ? `දින ${loan.dueDay}` : `Day ${loan.dueDay}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onSetReminder({
                              linkedType: 'loan',
                              linkedId: loan.id,
                              title: loan.title,
                              amount: loan.monthlyPayment,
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
                          onClick={() => onDeleteLoan(loan.id)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          aria-label={tr(COPY.common.delete, lang)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {tr(COPY.obligations.unpaidHeading, lang)}
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {projections.map((p) => {
                          const label =
                            p.monthOffset === 1
                              ? tr(COPY.obligations.month1, lang)
                              : p.monthOffset === 2
                                ? tr(COPY.obligations.month2, lang)
                                : tr(COPY.obligations.month3, lang);
                          return (
                            <div
                              key={p.monthOffset}
                              className="py-2 flex items-center justify-between gap-3 text-sm"
                            >
                              <span className="text-slate-600 dark:text-slate-300">{label}</span>
                              <span className="font-mono-num font-semibold text-red-600 dark:text-red-400">
                                {formatRs(p.projectedBalance)}{' '}
                                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                  (+{formatRs(p.addedInterest)})
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <span
                        className={`text-xs font-medium ${
                          paidThisMonth
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : due.isOverdueThisMonth
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {paidThisMonth
                          ? tr(COPY.overview.paidTag, lang)
                          : due.isOverdueThisMonth
                            ? `${tr(COPY.overview.overdue, lang)} (${Math.abs(due.days)}d)`
                            : `${due.days} ${tr(COPY.overview.daysLeft, lang)}`}
                      </span>

                      <button
                        type="button"
                        disabled={paidThisMonth || loan.balance <= 0}
                        onClick={() => onPayLoan(loan, applyLoanPayment(loan), monthKey)}
                        className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B7A75] text-white text-xs font-semibold hover:bg-[#096662] disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{tr(COPY.obligations.markPaid, lang)}</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.obligations.addBillTitle, lang)}
            </h3>

            <form onSubmit={handleBillSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.obligations.billName, lang)}
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.TITLE_MAX}
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                  placeholder={lang === 'si' ? 'උදා: විදුලි බිල' : 'e.g. CEB Electricity'}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.billCategory, lang)}
                  </label>
                  <select
                    value={billCategory}
                    onChange={(e) => setBillCategory(e.target.value as BillCategory)}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  >
                    {Object.entries(BILL_CATEGORIES).map(([k, labels]) => (
                      <option key={k} value={k}>
                        {labels[lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {tr(COPY.obligations.billAmount, lang)}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={FIELD_LIMITS.AMOUNT_MAX}
                    step="any"
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    placeholder="2500"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {tr(COPY.obligations.dueDay, lang)}
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={billDay}
                  onChange={(e) => setBillDay(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
                />
              </div>

              <div>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111A] text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:border-[#0B7A75] transition-colors">
                  <span className="truncate">
                    {billFile ? billFile.name : tr(COPY.obligations.billReceipt, lang)}
                  </span>
                  <Upload className="w-4 h-4 shrink-0 text-[#0B7A75] dark:text-[#2DD4BF]" />
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="sr-only"
                    onChange={(e) => setBillFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{tr(COPY.obligations.addBillBtn, lang)}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              {tr(COPY.obligations.billsTab, lang)}
            </h3>

            {bills.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                {tr(COPY.obligations.noBills, lang)}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {bills.map((bill) => {
                  const due = daysUntilDue(bill.dueDay, bill.lastPaidMonth);
                  const paidThisMonth = bill.lastPaidMonth === monthKey;

                  return (
                    <div
                      key={bill.id}
                      className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {bill.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {BILL_CATEGORIES[bill.category]?.[lang] || bill.category} ·{' '}
                          {lang === 'si' ? `දින ${bill.dueDay}` : `Day ${bill.dueDay}`} ·{' '}
                          <span
                            className={
                              paidThisMonth
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : due.isOverdueThisMonth
                                  ? 'text-red-600 dark:text-red-400 font-medium'
                                  : ''
                            }
                          >
                            {paidThisMonth
                              ? tr(COPY.overview.paidTag, lang)
                              : due.isOverdueThisMonth
                                ? `${tr(COPY.overview.overdue, lang)} (${Math.abs(due.days)}d)`
                                : `${due.days} ${tr(COPY.overview.daysLeft, lang)}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 mr-1">
                          {formatRs(bill.amount)}
                        </span>

                        {bill.hasReceipt && (
                          <button
                            type="button"
                            onClick={() => handleViewBillReceipt(bill.id)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#0B7A75] dark:text-[#2DD4BF] hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                            aria-label={tr(COPY.expenses.viewReceipt, lang)}
                            title={bill.receiptName}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={paidThisMonth}
                          onClick={() => onPayBill(bill, monthKey)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#0B7A75] hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {paidThisMonth ? tr(COPY.overview.paidTag, lang) : tr(COPY.obligations.markPaid, lang)}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSetReminder({
                              linkedType: 'bill',
                              linkedId: bill.id,
                              title: bill.title,
                              amount: bill.amount,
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
                          onClick={() => handleDeleteBill(bill.id)}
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
      )}
    </div>
  );
};
