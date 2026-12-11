import { User, onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  Cloud,
  Download,
  Home,
  Landmark,
  LogOut,
  Moon,
  Receipt,
  Settings,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { ExpensesTab } from './components/ExpensesTab';
import { IncomeTab } from './components/IncomeTab';
import { ObligationsTab } from './components/ObligationsTab';
import { OverviewTab } from './components/OverviewTab';
import { ReceiptModal } from './components/ReceiptModal';
import { ReminderModal, ReminderPreset } from './components/ReminderModal';
import { SettingsTab } from './components/SettingsTab';
import {
  addCloudBill,
  addCloudExpense,
  addCloudIncome,
  addCloudLoan,
  addCloudReminder,
  auth,
  deleteCloudDoc,
  ensureUserProfile,
  generateSafeId,
  saveCloudSettings,
  signInWithGoogle,
  signOutAccount,
  subscribeUserWorkspace,
  syncLocalBundleToCloud,
  updateCloudBillPaid,
  updateCloudLoanPayment,
  updateCloudReminderCompleted,
} from './firebase';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { COPY, tr } from './i18n';
import {
  AppTab,
  BillEntry,
  DEFAULT_SETTINGS,
  ExpenseEntry,
  IncomeEntry,
  Language,
  LoanEntry,
  ReceiptRecord,
  ReminderEntry,
  ThemeMode,
  UserSettings,
} from './types';
import {
  calculateDashboardMetrics,
  formatRs,
  normalizeMarketPriceItem,
  todayIso,
} from './utils/finance';
import {
  getNewlyDueCustomReminders,
  getUrgentObligations,
  requestAndSyncPaymentReminders,
  sendWebNotification,
  triggerTestNotification,
} from './utils/notifications';

const LOCAL_STORAGE_KEY = 'wg_v2_workspace';
const THEME_STORAGE_KEY = 'wg_theme';

interface LocalWorkspace {
  settings: UserSettings;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  loans: LoanEntry[];
  bills: BillEntry[];
  reminders: ReminderEntry[];
}

function loadLocalWorkspace(): LocalWorkspace {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalWorkspace>;
      const mergedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
      mergedSettings.marketPrices = Array.isArray(mergedSettings.marketPrices) && mergedSettings.marketPrices.length > 0
        ? mergedSettings.marketPrices.map(normalizeMarketPriceItem)
        : DEFAULT_SETTINGS.marketPrices;
      return {
        settings: mergedSettings,
        incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        loans: Array.isArray(parsed.loans) ? parsed.loans : [],
        bills: Array.isArray(parsed.bills) ? parsed.bills : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      };
    }
  } catch {
    // Fall back to empty defaults
  }
  return {
    settings: DEFAULT_SETTINGS,
    incomes: [],
    expenses: [],
    loans: [],
    bills: [],
    reminders: [],
  };
}

export default function App() {
  const initialLocal = useMemo(() => loadLocalWorkspace(), []);

  const [tab, setTab] = useState<AppTab>('overview');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage error
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [localData, setLocalData] = useState<LocalWorkspace>(initialLocal);
  const [cloudSettings, setCloudSettings] = useState<UserSettings | null>(null);
  const [cloudIncomes, setCloudIncomes] = useState<IncomeEntry[]>([]);
  const [cloudExpenses, setCloudExpenses] = useState<ExpenseEntry[]>([]);
  const [cloudLoans, setCloudLoans] = useState<LoanEntry[]>([]);
  const [cloudBills, setCloudBills] = useState<BillEntry[]>([]);
  const [cloudReminders, setCloudReminders] = useState<ReminderEntry[]>([]);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudError, setCloudError] = useState<Error | null>(null);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptRecord | null>(null);
  const [showIOSInstall, setShowIOSInstall] = useState(false);
  const [dismissedAlertBanner, setDismissedAlertBanner] = useState(false);
  const [reminderToast, setReminderToast] = useState<{ title: string; body: string } | null>(null);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (cloudError) {
    throw cloudError;
  }

  const isCloudMode = Boolean(authReady && user);
  const settings = isCloudMode ? cloudSettings || localData.settings : localData.settings;
  const incomes = isCloudMode ? cloudIncomes : localData.incomes;
  const expenses = isCloudMode ? cloudExpenses : localData.expenses;
  const loans = isCloudMode ? cloudLoans : localData.loans;
  const bills = isCloudMode ? cloudBills : localData.bills;
  const reminders = isCloudMode ? cloudReminders : localData.reminders;
  const lang: Language = settings.lang;

  // Apply Tailwind v4 dark class & HTML lang attribute
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme, lang]);

  // Persist local guest workspace
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localData));
    } catch {
      // Ignore storage quota errors
    }
  }, [localData]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Subscribe to scoped Firestore collections when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const isTransientOfflineError = (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      return msg.includes('the client is offline') || msg.includes('unavailable');
    };

    void ensureUserProfile(user.uid, localData.settings).catch((err) => {
      if (active && !isTransientOfflineError(err)) {
        setCloudError(err as Error);
      }
    });

    const unsub = subscribeUserWorkspace(user.uid, {
      onSettings: (s) => active && setCloudSettings(s),
      onIncomes: (items) => active && setCloudIncomes(items),
      onExpenses: (items) => active && setCloudExpenses(items),
      onLoans: (items) => active && setCloudLoans(items),
      onBills: (items) => active && setCloudBills(items),
      onReminders: (items) => active && setCloudReminders(items),
      onError: (err) => {
        if (active && !isTransientOfflineError(err)) {
          setCloudError(err);
        }
      },
    });

    return () => {
      active = false;
      unsub();
    };
  }, [authReady, user?.uid]);

  // Keep native/browser reminders synced whenever obligations or custom reminders update
  useEffect(() => {
    if (settings.notificationsEnabled || reminders.length > 0) {
      void requestAndSyncPaymentReminders(loans, bills, lang, false, reminders);
    }
  }, [loans, bills, reminders, settings.notificationsEnabled, lang]);

  // Live check every 20s for due custom date+time reminders while app is open
  useEffect(() => {
    const checkDue = () => {
      const due = getNewlyDueCustomReminders(reminders);
      if (due.length > 0) {
        const first = due[0];
        const title = tr(COPY.reminders.dueNow, lang);
        const body = first.amount > 0 ? `${first.title} · ${formatRs(first.amount)}` : first.title;
        sendWebNotification(title, body);
        setReminderToast({ title, body });
      }
    };
    checkDue();
    const timer = window.setInterval(checkDue, 20000);
    return () => window.clearInterval(timer);
  }, [reminders, lang]);

  const metrics = useMemo(
    () => calculateDashboardMetrics(incomes, expenses, loans, bills, settings),
    [incomes, expenses, loans, bills, settings],
  );
  const urgentObligations = useMemo(
    () => getUrgentObligations(loans, bills),
    [loans, bills],
  );

  const hasUnsyncedLocal =
    isCloudMode &&
    (localData.incomes.length > 0 ||
      localData.expenses.length > 0 ||
      localData.loans.length > 0 ||
      localData.bills.length > 0 ||
      localData.reminders.length > 0);

  const handleSyncLocalToCloud = async () => {
    if (!user) return;
    setSyncingLocal(true);
    try {
      await syncLocalBundleToCloud(user.uid, localData);
      setLocalData((prev) => ({
        ...prev,
        incomes: [],
        expenses: [],
        loans: [],
        bills: [],
        reminders: [],
      }));
    } finally {
      setSyncingLocal(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    const signInPromise = signInWithGoogle();
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const result = await signInPromise;
      if (!result.ok) {
        if (
          result.errorCode === 'auth/popup-closed-by-user' ||
          result.errorCode === 'auth/cancelled-popup-request'
        ) {
          return;
        }
        if (result.errorCode === 'auth/popup-blocked') {
          setAuthNotice(tr(COPY.auth.popupBlocked, lang));
        } else {
          setAuthNotice(tr(COPY.auth.signInFailed, lang));
        }
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleUpdateSettings = async (next: UserSettings) => {
    if (isCloudMode && user) {
      setCloudSettings(next);
      await saveCloudSettings(user.uid, next);
    } else {
      setLocalData((prev) => ({ ...prev, settings: next }));
    }
  };

  const handleAddIncome = async (entry: Omit<IncomeEntry, 'id'>) => {
    const item: IncomeEntry = { id: generateSafeId('inc'), ...entry };
    if (isCloudMode && user) {
      await addCloudIncome(user.uid, item);
    } else {
      setLocalData((prev) => ({ ...prev, incomes: [item, ...prev.incomes] }));
    }
  };

  const handleDeleteIncome = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudDoc(user.uid, 'incomes', id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        incomes: prev.incomes.filter((i) => i.id !== id),
      }));
    }
  };

  const handleAddExpense = async (entry: ExpenseEntry) => {
    if (isCloudMode && user) {
      await addCloudExpense(user.uid, entry);
    } else {
      setLocalData((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudDoc(user.uid, 'expenses', id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
    }
  };

  const handleAddLoan = async (loan: LoanEntry) => {
    if (isCloudMode && user) {
      await addCloudLoan(user.uid, loan);
    } else {
      setLocalData((prev) => ({ ...prev, loans: [loan, ...prev.loans] }));
    }
  };

  const handlePayLoan = async (loan: LoanEntry, newBalance: number, paidMonth: string) => {
    if (isCloudMode && user) {
      await updateCloudLoanPayment(user.uid, loan.id, newBalance, paidMonth);
    } else {
      setLocalData((prev) => ({
        ...prev,
        loans: prev.loans.map((l) =>
          l.id === loan.id ? { ...l, balance: newBalance, lastPaidMonth: paidMonth } : l,
        ),
      }));
    }
  };

  const handleDeleteLoan = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudDoc(user.uid, 'loans', id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        loans: prev.loans.filter((l) => l.id !== id),
      }));
    }
  };

  const handleAddBill = async (bill: BillEntry) => {
    if (isCloudMode && user) {
      await addCloudBill(user.uid, bill);
    } else {
      setLocalData((prev) => ({ ...prev, bills: [bill, ...prev.bills] }));
    }
  };

  const handlePayBill = async (bill: BillEntry, paidMonth: string) => {
    if (isCloudMode && user) {
      await updateCloudBillPaid(user.uid, bill.id, paidMonth);
    } else {
      setLocalData((prev) => ({
        ...prev,
        bills: prev.bills.map((b) =>
          b.id === bill.id ? { ...b, lastPaidMonth: paidMonth } : b,
        ),
      }));
    }
  };

  const handleDeleteBill = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudDoc(user.uid, 'bills', id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        bills: prev.bills.filter((b) => b.id !== id),
      }));
    }
  };

  const openReminderModal = (preset?: ReminderPreset) => {
    setReminderPreset(preset ?? null);
    setReminderModalOpen(true);
  };

  const handleAddReminder = async (entry: Omit<ReminderEntry, 'id'>) => {
    const item: ReminderEntry = { id: generateSafeId('rem'), ...entry };
    if (isCloudMode && user) {
      await addCloudReminder(user.uid, item);
    } else {
      setLocalData((prev) => ({
        ...prev,
        reminders: [...prev.reminders, item].sort((a, b) =>
          `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`),
        ),
      }));
    }
    void requestAndSyncPaymentReminders(loans, bills, lang, true, [...reminders, item]);
    setReminderToast({
      title: tr(COPY.reminders.setBtn, lang),
      body: `${item.title} · ${item.date} ${item.time}`,
    });
    setTimeout(() => setReminderToast(null), 4000);
  };

  const handleToggleReminder = async (id: string, completed: boolean) => {
    if (isCloudMode && user) {
      await updateCloudReminderCompleted(user.uid, id, completed);
    } else {
      setLocalData((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? { ...r, completed } : r)),
      }));
    }
  };

  const handleDeleteReminder = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudDoc(user.uid, 'reminders', id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        reminders: prev.reminders.filter((r) => r.id !== id),
      }));
    }
  };

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: tr(COPY.nav.overview, lang), icon: <Home className="w-5 h-5" /> },
    { id: 'income', label: tr(COPY.nav.income, lang), icon: <Wallet className="w-5 h-5" /> },
    { id: 'expenses', label: tr(COPY.nav.expenses, lang), icon: <Receipt className="w-5 h-5" /> },
    { id: 'obligations', label: tr(COPY.nav.obligations, lang), icon: <Landmark className="w-5 h-5" /> },
    { id: 'settings', label: tr(COPY.nav.settings, lang), icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B111A] text-slate-900 dark:text-slate-100 pb-24 md:pb-12">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 dark:bg-[#131C29]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {tr(COPY.brand, lang)}
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Primary">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#0B7A75] dark:border-[#2DD4BF] text-[#0B7A75] dark:text-[#2DD4BF]'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            {isCloudMode && user ? (
              <button
                type="button"
                onClick={() => void signOutAccount()}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="max-w-[110px] truncate">
                  {user.displayName?.split(' ')[0] || tr(COPY.auth.signOut, lang)}
                </span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B7A75] text-white text-xs font-semibold hover:bg-[#096662] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{tr(COPY.auth.signIn, lang)}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Workspace Toolbar (Language, Theme, Install, Cloud Sync Status) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-num">{todayIso()}</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>
              {isCloudMode ? tr(COPY.auth.cloudSynced, lang) : tr(COPY.auth.localMode, lang)}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hasUnsyncedLocal && (
              <button
                type="button"
                disabled={syncingLocal}
                onClick={() => void handleSyncLocalToCloud()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                {syncingLocal ? tr(COPY.auth.syncing, lang) : tr(COPY.auth.syncLocalBtn, lang)}
              </button>
            )}

            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={() => {
                  if (isInstallable) {
                    void install();
                  } else {
                    setShowIOSInstall(true);
                  }
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C29] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[#0B7A75] dark:text-[#2DD4BF]" />
                <span>{tr(COPY.common.installApp, lang)}</span>
              </button>
            )}

            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => void handleUpdateSettings({ ...settings, lang: 'si' })}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'si'
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                සිංහල
              </button>
              <button
                type="button"
                onClick={() => void handleUpdateSettings({ ...settings, lang: 'en' })}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'en'
                    ? 'bg-white dark:bg-[#131C29] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C29] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              aria-label={tr(COPY.settings.themeLabel, lang)}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
            {tr(COPY.common.offline, lang)}
          </div>
        )}

        {authNotice && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-900 dark:text-amber-200">
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0"
              aria-label={tr(COPY.common.close, lang)}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!dismissedAlertBanner && urgentObligations.length > 0 && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 px-4 py-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setTab('obligations')}
              className="flex items-center gap-3 text-left min-w-0 flex-1"
            >
              <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-amber-950 dark:text-amber-100 truncate">
                  {urgentObligations[0].title} · {formatRs(urgentObligations[0].amount)}
                  {urgentObligations.length > 1
                    ? ` (+${urgentObligations.length - 1})`
                    : ''}
                </div>
                <div className="text-[11px] text-amber-800 dark:text-amber-300">
                  {urgentObligations[0].isOverdueThisMonth
                    ? tr(COPY.overview.overdue, lang)
                    : urgentObligations[0].days === 0
                      ? tr(COPY.overview.dueToday, lang)
                      : urgentObligations[0].days === 1
                        ? tr(COPY.overview.dueTomorrow, lang)
                        : `${urgentObligations[0].days} ${tr(COPY.overview.daysLeft, lang)}`}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setDismissedAlertBanner(true)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0"
              aria-label={tr(COPY.common.close, lang)}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active View */}
        {tab === 'overview' && (
          <OverviewTab
            lang={lang}
            metrics={metrics}
            settings={settings}
            loans={loans}
            bills={bills}
            reminders={reminders}
            onNavigate={setTab}
            onOpenReminderModal={openReminderModal}
            onToggleReminder={handleToggleReminder}
            onDeleteReminder={handleDeleteReminder}
          />
        )}

        {tab === 'income' && (
          <IncomeTab
            lang={lang}
            incomes={incomes}
            onAdd={handleAddIncome}
            onDelete={handleDeleteIncome}
          />
        )}

        {tab === 'expenses' && (
          <ExpensesTab
            lang={lang}
            expenses={expenses}
            onAdd={handleAddExpense}
            onDelete={handleDeleteExpense}
            onOpenReceipt={setActiveReceipt}
            onSetReminder={openReminderModal}
            createId={generateSafeId}
          />
        )}

        {tab === 'obligations' && (
          <ObligationsTab
            lang={lang}
            loans={loans}
            bills={bills}
            onAddLoan={handleAddLoan}
            onPayLoan={handlePayLoan}
            onDeleteLoan={handleDeleteLoan}
            onAddBill={handleAddBill}
            onPayBill={handlePayBill}
            onDeleteBill={handleDeleteBill}
            onOpenReceipt={setActiveReceipt}
            onSetReminder={openReminderModal}
            createId={generateSafeId}
          />
        )}

        {tab === 'settings' && (
          <SettingsTab
            lang={lang}
            theme={theme}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onToggleTheme={setTheme}
            onEnableReminders={() =>
              requestAndSyncPaymentReminders(loans, bills, lang, true, reminders)
            }
            onTestReminder={async () => {
              const res = await triggerTestNotification(loans, bills, lang);
              setReminderToast({ title: res.title, body: res.body });
              setTimeout(() => setReminderToast(null), 4500);
              return res;
            }}
          />
        )}
      </main>

      {reminderToast && (
        <div className="fixed top-16 right-4 left-4 sm:left-auto sm:w-96 z-50 rounded-2xl bg-white dark:bg-[#131C29] border border-[#0B7A75] dark:border-[#2DD4BF] p-4 shadow-xl flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Bell className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {reminderToast.title}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {reminderToast.body}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReminderToast(null)}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            aria-label={tr(COPY.common.close, lang)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#131C29]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                active
                  ? 'text-[#0B7A75] dark:text-[#2DD4BF] font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="text-[10px] leading-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Receipt Preview Modal */}
      <ReceiptModal
        receipt={activeReceipt}
        lang={lang}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Custom Date & Time Reminder Modal */}
      <ReminderModal
        open={reminderModalOpen}
        lang={lang}
        bills={bills}
        loans={loans}
        expenses={expenses}
        preset={reminderPreset}
        onClose={() => setReminderModalOpen(false)}
        onSave={handleAddReminder}
      />

      {/* iOS Safari Install Guide Modal */}
      {showIOSInstall && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(COPY.common.installApp, lang)}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'si'
                ? 'Safari හි Share බොත්තම ඔබා "Add to Home Screen" තෝරන්න.'
                : 'Tap the Share button in Safari and choose "Add to Home Screen".'}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstall(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#0B7A75] text-white text-sm font-semibold"
            >
              {tr(COPY.common.close, lang)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
