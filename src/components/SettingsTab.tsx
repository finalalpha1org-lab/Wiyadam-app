import { Bell, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { COPY, GROCERY_UNITS, tr } from '../i18n';
import {
  DEFAULT_MARKET_PRICES,
  FIELD_LIMITS,
  GroceryUnit,
  Language,
  MarketPriceItem,
  ThemeMode,
  UserSettings,
  WorkspaceMode,
} from '../types';
import {
  fromPerPersonDisplayValue,
  normalizeGroceryUnit,
  normalizeMarketPriceItem,
  perPersonDisplayUnit,
  toPerPersonDisplayValue,
} from '../utils/finance';
import { DirectReviewRecord } from '../utils/review';
import { AboutReviewSection } from './AboutReviewSection';

interface Props {
  lang: Language;
  theme: ThemeMode;
  workspaceMode?: WorkspaceMode;
  settings: UserSettings;
  isOwnerInboxVisible?: boolean;
  ownerReviews?: DirectReviewRecord[];
  onMarkReviewStatus?: (id: string, status: 'new' | 'read') => Promise<void>;
  onDeleteOwnerReview?: (id: string) => Promise<void>;
  onUpdateSettings: (next: UserSettings) => Promise<void> | void;
  onToggleTheme: (next: ThemeMode) => void;
  onEnableReminders: () => Promise<{ enabled: boolean; channel: 'capacitor' | 'web' | 'in-app' }>;
  onTestReminder: () => Promise<{ sentNative: boolean; title: string; body: string }>;
}

interface MarketPriceDraft {
  id: string;
  si: string;
  en: string;
  quantity: string;
  unit: GroceryUnit;
  unitPrice: string;
  perPersonInput: string;
}

function toPriceDrafts(items: MarketPriceItem[]): MarketPriceDraft[] {
  return items.map((raw) => {
    const item = normalizeMarketPriceItem(raw);
    const unit = item.unit || 'kg';
    return {
      id: item.id,
      si: item.si,
      en: item.en,
      quantity: String(item.quantity || 1),
      unit,
      unitPrice: String(item.unitPrice),
      perPersonInput: String(toPerPersonDisplayValue(item.dailyKgPerPerson, unit)),
    };
  });
}

function clampPersons(val: string): number {
  const num = Number(val);
  if (!val.trim() || Number.isNaN(num)) return 1;
  return Math.max(1, Math.min(FIELD_LIMITS.PERSONS_MAX, Math.round(num)));
}

function clampSplit(val: string): number {
  const num = Number(val);
  if (!val.trim() || Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function clampQuantity(val: string): number {
  const num = Number(val);
  if (!val.trim() || Number.isNaN(num) || num <= 0) return 1;
  return Math.max(0.001, Math.min(100000, num));
}

function clampPrice(val: string): number {
  const num = Number(val);
  if (!val.trim() || Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(1000000, num));
}

function clampPerPersonDisplay(val: string): number {
  const num = Number(val);
  if (!val.trim() || Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(1000000, num));
}

const UNIT_KEYS: GroceryUnit[] = ['kg', 'g', 'mg', 'l', 'ml', 'unit', 'other'];

export const SettingsTab: React.FC<Props> = ({
  lang,
  theme,
  workspaceMode = 'personal',
  settings,
  isOwnerInboxVisible = false,
  ownerReviews = [],
  onMarkReviewStatus,
  onDeleteOwnerReview,
  onUpdateSettings,
  onToggleTheme,
  onEnableReminders,
  onTestReminder,
}) => {
  const [draftLang, setDraftLang] = useState<Language>(settings.lang);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(settings.notificationsEnabled);
  const [personsInput, setPersonsInput] = useState<string>(String(settings.persons));
  const [splitBankInput, setSplitBankInput] = useState<string>(String(settings.splitBank));
  const [splitCashInput, setSplitCashInput] = useState<string>(String(settings.splitCash));
  const [splitFunInput, setSplitFunInput] = useState<string>(String(settings.splitFun));
  const [priceDrafts, setPriceDrafts] = useState<MarketPriceDraft[]>(() =>
    toPriceDrafts(settings.marketPrices),
  );

  const [savedToast, setSavedToast] = useState('');
  const [reminderNotice, setReminderNotice] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemUnit, setNewItemUnit] = useState<GroceryUnit>('kg');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemUsage, setNewItemUsage] = useState('50');

  useEffect(() => {
    setDraftLang(settings.lang);
    setNotificationsEnabled(settings.notificationsEnabled);
    setPersonsInput(String(settings.persons));
    setSplitBankInput(String(settings.splitBank));
    setSplitCashInput(String(settings.splitCash));
    setSplitFunInput(String(settings.splitFun));
    setPriceDrafts(toPriceDrafts(settings.marketPrices));
  }, [settings]);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(''), 2500);
  };

  const formatPerPersonUnitLabel = (unit: GroceryUnit) => {
    const pUnit = perPersonDisplayUnit(unit);
    if (pUnit === 'unit') {
      return lang === 'si' ? 'ඒකක' : 'unit';
    }
    return pUnit;
  };

  const buildCleanedSettings = (override?: Partial<UserSettings>): UserSettings => {
    const persons = clampPersons(personsInput);
    const splitBank = clampSplit(splitBankInput);
    const splitCash = clampSplit(splitCashInput);
    const splitFun = clampSplit(splitFunInput);
    const marketPrices: MarketPriceItem[] = priceDrafts.map((item) => {
      const unit = normalizeGroceryUnit(item.unit, item.id);
      const displayUsage = clampPerPersonDisplay(item.perPersonInput);
      return {
        id: item.id,
        si: item.si.trim() || item.en.trim() || 'භාණ්ඩය',
        en: item.en.trim() || item.si.trim() || 'Item',
        quantity: clampQuantity(item.quantity),
        unit,
        unitPrice: clampPrice(item.unitPrice),
        dailyKgPerPerson: fromPerPersonDisplayValue(displayUsage, unit),
      };
    });

    return {
      lang: draftLang,
      persons,
      splitBank,
      splitCash,
      splitFun,
      notificationsEnabled,
      marketPrices,
      ...override,
    };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = buildCleanedSettings();
    setPersonsInput(String(cleaned.persons));
    setSplitBankInput(String(cleaned.splitBank));
    setSplitCashInput(String(cleaned.splitCash));
    setSplitFunInput(String(cleaned.splitFun));
    setPriceDrafts(toPriceDrafts(cleaned.marketPrices));
    await onUpdateSettings(cleaned);
    showToast(tr(COPY.settings.savedMsg, cleaned.lang));
  };

  const handleAddGroceryItem = async () => {
    const trimmed = newItemName.trim().slice(0, 60);
    if (!trimmed || priceDrafts.length >= FIELD_LIMITS.MARKET_PRICES_MAX) return;
    const displayUsage = clampPerPersonDisplay(newItemUsage);
    const newItem: MarketPriceItem = {
      id: `groc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      si: trimmed,
      en: trimmed,
      quantity: clampQuantity(newItemQty),
      unit: newItemUnit,
      unitPrice: clampPrice(newItemPrice),
      dailyKgPerPerson: fromPerPersonDisplayValue(displayUsage, newItemUnit),
    };
    const base = buildCleanedSettings();
    const next: UserSettings = {
      ...base,
      marketPrices: [...base.marketPrices, newItem],
    };
    setPriceDrafts(toPriceDrafts(next.marketPrices));
    setNewItemName('');
    setNewItemQty('1');
    setNewItemUnit('kg');
    setNewItemPrice('');
    setNewItemUsage('50');
    await onUpdateSettings(next);
    showToast(tr(COPY.settings.groceryItemAdded, next.lang));
  };

  const handleDeleteGroceryItem = async (id: string) => {
    if (priceDrafts.length <= 1) return;
    const base = buildCleanedSettings();
    const next: UserSettings = {
      ...base,
      marketPrices: base.marketPrices.filter((item) => item.id !== id),
    };
    setPriceDrafts(toPriceDrafts(next.marketPrices));
    await onUpdateSettings(next);
    showToast(tr(COPY.settings.savedMsg, next.lang));
  };

  const handleResetDefaultPrices = async () => {
    const next = buildCleanedSettings({ marketPrices: DEFAULT_MARKET_PRICES });
    setPriceDrafts(toPriceDrafts(next.marketPrices));
    await onUpdateSettings(next);
    showToast(tr(COPY.settings.savedMsg, next.lang));
  };

  const handleEnableNotifications = async () => {
    const res = await onEnableReminders();
    setNotificationsEnabled(res.enabled);
    const updated = buildCleanedSettings({ notificationsEnabled: res.enabled });
    await onUpdateSettings(updated);
    if (res.channel === 'in-app') {
      setReminderNotice(
        lang === 'si'
          ? 'ඇප් එක තුළ මතක් කිරීම් සක්‍රීයයි. (දුරකථන background notifications සඳහා Android APK හෝ Home Screen PWA ලෙස ස්ථාපනය කරන්න.)'
          : 'In-app reminders are active. (Install as Home Screen PWA or Android APK for background device alerts.)',
      );
    } else {
      setReminderNotice(
        lang === 'si'
          ? 'දුරකථන / බ්‍රව්සර් මතක් කිරීම් සක්‍රීය කරන ලදී.'
          : 'Device & browser notifications enabled.',
      );
    }
  };

  const handleTest = async () => {
    const res = await onTestReminder();
    setReminderNotice(
      res.sentNative
        ? `${res.title}: ${res.body}`
        : lang === 'si'
          ? `ඇප් මතක් කිරීම: ${res.body}`
          : `In-app reminder: ${res.body}`,
    );
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(COPY.settings.title, lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(COPY.settings.subtitle, lang)}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {tr(COPY.settings.langLabel, lang)}
            </label>
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
              <button
                type="button"
                onClick={() => {
                  setDraftLang('si');
                  void onUpdateSettings(buildCleanedSettings({ lang: 'si' }));
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  draftLang === 'si'
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                සිංහල
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftLang('en');
                  void onUpdateSettings(buildCleanedSettings({ lang: 'en' }));
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  draftLang === 'en'
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {tr(COPY.settings.themeLabel, lang)}
            </label>
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B111A]">
              <button
                type="button"
                onClick={() => onToggleTheme('light')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tr(COPY.settings.light, lang)}
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme('dark')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  theme === 'dark'
                    ? 'bg-[#131C29] text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tr(COPY.settings.dark, lang)}
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            {tr(COPY.settings.householdLabel, lang)}
          </label>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={FIELD_LIMITS.PERSONS_MAX}
            value={personsInput}
            onChange={(e) => setPersonsInput(e.target.value)}
            onBlur={() => setPersonsInput(String(clampPersons(personsInput)))}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            {tr(COPY.settings.splitConfig, lang)}
          </label>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.splitBankShort, lang)}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={splitBankInput}
                onChange={(e) => setSplitBankInput(e.target.value)}
                onBlur={() => setSplitBankInput(String(clampSplit(splitBankInput)))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.splitCashShort, lang)}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={splitCashInput}
                onChange={(e) => setSplitCashInput(e.target.value)}
                onBlur={() => setSplitCashInput(String(clampSplit(splitCashInput)))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.splitFunShort, lang)}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={splitFunInput}
                onChange={(e) => setSplitFunInput(e.target.value)}
                onBlur={() => setSplitFunInput(String(clampSplit(splitFunInput)))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {tr(COPY.settings.remindersTitle, lang)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <Bell className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF]" />
              <span>
                {notificationsEnabled
                  ? tr(COPY.settings.remindersActive, lang)
                  : tr(COPY.settings.enableReminders, lang)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleTest()}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>{tr(COPY.settings.testReminder, lang)}</span>
            </button>
          </div>
          {reminderNotice && (
            <p className="text-xs text-[#0B7A75] dark:text-[#2DD4BF] leading-relaxed">
              {reminderNotice}
            </p>
          )}
        </div>
      </section>

      <section className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.settings.pricesTitle, lang)}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(COPY.settings.pricesHint, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleResetDefaultPrices()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{tr(COPY.settings.resetPrices, lang)}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {priceDrafts.map((item, idx) => (
            <div key={item.id} className="py-4 space-y-2.5">
              {/* Line 1: Clean Item Name + Delete */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={lang === 'si' ? item.si : item.en}
                  aria-label={tr(COPY.settings.groceryNamePlaceholder, lang)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPriceDrafts((prev) =>
                      prev.map((p, i) => {
                        if (i !== idx) return p;
                        if (p.id.startsWith('groc_') || p.si === p.en) {
                          return { ...p, si: val, en: val };
                        }
                        return lang === 'si' ? { ...p, si: val } : { ...p, en: val };
                      }),
                    );
                  }}
                  className="flex-1 min-w-0 min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={priceDrafts.length <= 1}
                  onClick={() => void handleDeleteGroceryItem(item.id)}
                  aria-label={tr(COPY.common.delete, lang)}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Line 2: Pack Quantity + Measuring Unit + Price */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0.001}
                    max={100000}
                    step="any"
                    value={item.quantity}
                    aria-label={tr(COPY.settings.groceryQtyLabel, lang)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPriceDrafts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, quantity: val } : p)),
                      );
                    }}
                    onBlur={() => {
                      setPriceDrafts((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, quantity: String(clampQuantity(p.quantity)) } : p,
                        ),
                      );
                    }}
                    className="w-20 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={item.unit}
                    aria-label={tr(COPY.settings.groceryUnitLabel, lang)}
                    onChange={(e) => {
                      const nextUnit = e.target.value as GroceryUnit;
                      setPriceDrafts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, unit: nextUnit } : p)),
                      );
                    }}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
                  >
                    {UNIT_KEYS.map((u) => (
                      <option key={u} value={u}>
                        {GROCERY_UNITS[u][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Rs.</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={1000000}
                    value={item.unitPrice}
                    aria-label={tr(COPY.settings.groceryPricePlaceholder, lang)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPriceDrafts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, unitPrice: val } : p)),
                      );
                    }}
                    onBlur={() => {
                      setPriceDrafts((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, unitPrice: String(clampPrice(p.unitPrice)) } : p,
                        ),
                      );
                    }}
                    className="w-24 sm:w-28 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-right text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Line 3: Simplified Daily Per-Person Usage */}
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(COPY.settings.groceryUsageLabel, lang)}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={1000000}
                    step="any"
                    value={item.perPersonInput}
                    aria-label={tr(COPY.settings.groceryUsageLabel, lang)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPriceDrafts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, perPersonInput: val } : p)),
                      );
                    }}
                    onBlur={() => {
                      setPriceDrafts((prev) =>
                        prev.map((p, i) =>
                          i === idx
                            ? { ...p, perPersonInput: String(clampPerPersonDisplay(p.perPersonInput)) }
                            : p,
                        ),
                      );
                    }}
                    className="w-20 min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-xs font-mono-num text-right text-slate-900 dark:text-slate-100"
                  />
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-10">
                    {formatPerPersonUnitLabel(item.unit)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Add Additional Grocery Item */}
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {tr(COPY.settings.addGroceryTitle, lang)}
            </span>
            <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              {priceDrafts.length}/{FIELD_LIMITS.MARKET_PRICES_MAX}
            </span>
          </div>

          <input
            type="text"
            maxLength={60}
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder={tr(COPY.settings.groceryNamePlaceholder, lang)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.groceryQtyLabel, lang)}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0.001}
                max={100000}
                step="any"
                value={newItemQty}
                onChange={(e) => setNewItemQty(e.target.value)}
                onBlur={() => setNewItemQty(String(clampQuantity(newItemQty)))}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.groceryUnitLabel, lang)}
              </label>
              <select
                value={newItemUnit}
                onChange={(e) => {
                  const u = e.target.value as GroceryUnit;
                  setNewItemUnit(u);
                  if (u === 'unit' || u === 'other') {
                    if (newItemUsage === '50') setNewItemUsage('1');
                  } else if (newItemUsage === '1') {
                    setNewItemUsage('50');
                  }
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                {UNIT_KEYS.map((u) => (
                  <option key={u} value={u}>
                    {GROCERY_UNITS[u][lang]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.groceryPricePlaceholder, lang)}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={1000000}
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
                placeholder="400"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                {tr(COPY.settings.groceryUsageLabel, lang)} ({formatPerPersonUnitLabel(newItemUnit)})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={1000000}
                step="any"
                value={newItemUsage}
                onChange={(e) => setNewItemUsage(e.target.value)}
                onBlur={() => setNewItemUsage(String(clampPerPersonDisplay(newItemUsage)))}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!newItemName.trim() || priceDrafts.length >= FIELD_LIMITS.MARKET_PRICES_MAX}
            onClick={() => void handleAddGroceryItem()}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#0B7A75] dark:border-[#2DD4BF] text-xs font-semibold text-[#0B7A75] dark:text-[#2DD4BF] hover:bg-[#0B7A75] hover:text-white dark:hover:bg-[#2DD4BF] dark:hover:text-slate-950 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(COPY.settings.addGroceryBtn, lang)}</span>
          </button>
        </div>

        <div className="pt-2 flex items-center justify-between gap-4">
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {savedToast}
          </span>
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] transition-colors shrink-0 whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{tr(COPY.settings.saveSettings, lang)}</span>
          </button>
        </div>
      </section>
      </form>

      <AboutReviewSection
        lang={lang}
        workspaceMode={workspaceMode}
        isOwnerInboxVisible={isOwnerInboxVisible}
        ownerReviews={ownerReviews}
        onMarkReviewStatus={onMarkReviewStatus}
        onDeleteOwnerReview={onDeleteOwnerReview}
      />
    </div>
  );
};


