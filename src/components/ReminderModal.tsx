import { Bell, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { COPY, tr } from '../i18n';
import {
  BillEntry,
  ExpenseEntry,
  FIELD_LIMITS,
  Language,
  LoanEntry,
  ReminderEntry,
  ReminderLinkedType,
} from '../types';
import { formatRs, todayIso } from '../utils/finance';

export interface ReminderPreset {
  linkedType: ReminderLinkedType;
  linkedId: string;
  title: string;
  amount: number;
  suggestedDate?: string;
}

interface Props {
  open: boolean;
  lang: Language;
  bills: BillEntry[];
  loans: LoanEntry[];
  expenses: ExpenseEntry[];
  preset: ReminderPreset | null;
  onClose: () => void;
  onSave: (reminder: Omit<ReminderEntry, 'id'>) => Promise<void> | void;
}

function nextDueDateIso(dueDay: number): string {
  const now = new Date();
  const clamped = Math.max(1, Math.min(28, Math.round(dueDay || 1)));
  let candidate = new Date(now.getFullYear(), now.getMonth(), clamped);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (candidate < todayMidnight) {
    candidate = new Date(now.getFullYear(), now.getMonth() + 1, clamped);
  }
  const y = candidate.getFullYear();
  const m = String(candidate.getMonth() + 1).padStart(2, '0');
  const d = String(candidate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ReminderModal: React.FC<Props> = ({
  open,
  lang,
  bills,
  loans,
  expenses,
  preset,
  onClose,
  onSave,
}) => {
  const [selectedRef, setSelectedRef] = useState('custom:');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState('09:00');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (preset) {
      setSelectedRef(preset.linkedId ? `${preset.linkedType}:${preset.linkedId}` : 'custom:');
      setTitle(preset.title);
      setAmount(preset.amount > 0 ? String(Math.round(preset.amount)) : '');
      setDate(preset.suggestedDate || todayIso());
      setTime('09:00');
    } else {
      setSelectedRef('custom:');
      setTitle('');
      setAmount('');
      setDate(todayIso());
      setTime('09:00');
    }
  }, [open, preset]);

  if (!open) return null;

  const handleLinkChange = (value: string) => {
    setSelectedRef(value);
    const [type, id] = value.split(':') as [ReminderLinkedType, string];
    if (type === 'bill') {
      const b = bills.find((x) => x.id === id);
      if (b) {
        setTitle(b.title);
        setAmount(String(Math.round(b.amount)));
        setDate(nextDueDateIso(b.dueDay));
      }
    } else if (type === 'loan') {
      const l = loans.find((x) => x.id === id);
      if (l) {
        setTitle(l.title);
        setAmount(String(Math.round(l.monthlyPayment)));
        setDate(nextDueDateIso(l.dueDay));
      }
    } else if (type === 'expense') {
      const e = expenses.find((x) => x.id === id);
      if (e) {
        setTitle(e.title);
        setAmount(String(Math.round(e.amount)));
        setDate(todayIso());
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const [rawType, rawId] = selectedRef.split(':');
    const linkedType: ReminderLinkedType =
      rawType === 'bill' || rawType === 'loan' || rawType === 'expense' ? rawType : 'custom';

    setBusy(true);
    try {
      await onSave({
        title: trimmed.slice(0, FIELD_LIMITS.TITLE_MAX),
        date: FIELD_LIMITS.DATE_REGEX.test(date) ? date : todayIso(),
        time: FIELD_LIMITS.TIME_REGEX.test(time) ? time : '09:00',
        linkedType,
        linkedId: linkedType === 'custom' ? '' : (rawId || '').slice(0, 128),
        amount: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(amount) || 0)),
        completed: false,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF] shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {tr(COPY.reminders.modalTitle, lang)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={tr(COPY.common.close, lang)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.reminders.linkLabel, lang)}
            </label>
            <select
              value={selectedRef}
              onChange={(e) => handleLinkChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            >
              <option value="custom:">{tr(COPY.reminders.customOption, lang)}</option>
              {bills.length > 0 && (
                <optgroup label={tr(COPY.obligations.billsTab, lang)}>
                  {bills.map((b) => (
                    <option key={b.id} value={`bill:${b.id}`}>
                      {b.title} · {formatRs(b.amount)}
                    </option>
                  ))}
                </optgroup>
              )}
              {loans.length > 0 && (
                <optgroup label={tr(COPY.obligations.loansTab, lang)}>
                  {loans.map((l) => (
                    <option key={l.id} value={`loan:${l.id}`}>
                      {l.title} · {formatRs(l.monthlyPayment)}
                    </option>
                  ))}
                </optgroup>
              )}
              {expenses.length > 0 && (
                <optgroup label={tr(COPY.nav.expenses, lang)}>
                  {expenses.slice(0, 15).map((ex) => (
                    <option key={ex.id} value={`expense:${ex.id}`}>
                      {ex.title} · {formatRs(ex.amount)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.reminders.titleLabel, lang)}
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'si' ? 'උදා: විදුලි බිල ගෙවීම' : 'e.g. Pay CEB Electricity Bill'}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.reminders.dateLabel, lang)}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tr(COPY.reminders.timeLabel, lang)}
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {tr(COPY.reminders.amountLabel, lang)}
            </label>
            <input
              type="number"
              min={0}
              max={FIELD_LIMITS.AMOUNT_MAX}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A75]"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors"
          >
            <Bell className="w-4 h-4" />
            <span>{tr(COPY.reminders.saveBtn, lang)}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
