import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  BillEntry,
  DEFAULT_MARKET_PRICES,
  DEFAULT_SETTINGS,
  ExpenseEntry,
  FIELD_LIMITS,
  IncomeEntry,
  LoanEntry,
  ReminderEntry,
  UserSettings,
} from './types';
import { normalizeGroceryUnit, normalizeMarketPriceItem } from './utils/finance';

const app = initializeApp(firebaseConfig);
function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createFirestoreInstance();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface AuthActionResult {
  ok: boolean;
  errorCode?: string;
}

export async function signInWithGoogle(): Promise<AuthActionResult> {
  try {
    await signInWithPopup(auth, googleProvider);
    return { ok: true };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : 'auth/unknown';
    return { ok: false, errorCode: code };
  }
}

export async function signOutAccount(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore transient sign-out failures
  }
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function sanitizeSettings(s: UserSettings): UserSettings {
  return {
    lang: s.lang === 'en' ? 'en' : 'si',
    persons: Math.max(1, Math.min(FIELD_LIMITS.PERSONS_MAX, Math.round(s.persons || 1))),
    splitBank: Math.max(0, Math.min(100, Math.round(s.splitBank || 0))),
    splitCash: Math.max(0, Math.min(100, Math.round(s.splitCash || 0))),
    splitFun: Math.max(0, Math.min(100, Math.round(s.splitFun || 0))),
    notificationsEnabled: Boolean(s.notificationsEnabled),
    marketPrices: (s.marketPrices.length ? s.marketPrices : DEFAULT_MARKET_PRICES)
      .slice(0, FIELD_LIMITS.MARKET_PRICES_MAX)
      .map((item) => ({
        id: clampStr(item.id || 'item', 40).replace(/[^a-zA-Z0-9_-]/g, '_') || 'item',
        si: clampStr(item.si || 'භාණ්ඩය', 60) || 'භාණ්ඩය',
        en: clampStr(item.en || 'Item', 60) || 'Item',
        quantity: Math.max(0.001, Math.min(100000, Number(item.quantity) || 1)),
        unit: normalizeGroceryUnit(item.unit, item.id),
        unitPrice: Math.max(0, Math.min(1000000, Number(item.unitPrice) || 0)),
        dailyKgPerPerson: Math.max(0, Math.min(50, Number(item.dailyKgPerPerson) || 0)),
      })),
  };
}

export async function ensureUserProfile(uid: string, initialSettings: UserSettings): Promise<void> {
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const clean = sanitizeSettings(initialSettings);
      await setDoc(ref, {
        uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function saveCloudSettings(uid: string, settings: UserSettings): Promise<void> {
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const clean = sanitizeSettings(settings);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function addCloudIncome(uid: string, item: IncomeEntry): Promise<void> {
  const path = `users/${uid}/incomes/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'incomes', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
      amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
      category: item.category,
      frequency: item.frequency,
      daysPerMonth: Math.max(1, Math.min(31, Math.round(item.daysPerMonth || 22))),
      month: item.month,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudDoc(
  uid: string,
  col: 'incomes' | 'expenses' | 'loans' | 'bills' | 'reminders',
  id: string,
): Promise<void> {
  const path = `users/${uid}/${col}/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, col, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addCloudExpense(uid: string, item: ExpenseEntry): Promise<void> {
  const path = `users/${uid}/expenses/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'expenses', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
      amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
      category: item.category,
      date: item.date,
      notes: clampStr(item.notes || '', FIELD_LIMITS.NOTES_MAX),
      hasReceipt: Boolean(item.hasReceipt),
      receiptName: clampStr(item.receiptName || '', FIELD_LIMITS.RECEIPT_NAME_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addCloudLoan(uid: string, item: LoanEntry): Promise<void> {
  const path = `users/${uid}/loans/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'loans', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
      balance: Math.max(0, Math.min(FIELD_LIMITS.LOAN_BALANCE_MAX, Number(item.balance))),
      annualRate: Math.max(0, Math.min(FIELD_LIMITS.ANNUAL_RATE_MAX, Number(item.annualRate))),
      monthlyPayment: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.monthlyPayment))),
      dueDay: Math.max(1, Math.min(28, Math.round(item.dueDay || 1))),
      lastPaidMonth: item.lastPaidMonth || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudLoanPayment(
  uid: string,
  id: string,
  newBalance: number,
  lastPaidMonth: string,
): Promise<void> {
  const path = `users/${uid}/loans/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'loans', id), {
      balance: Math.max(0, Math.min(FIELD_LIMITS.LOAN_BALANCE_MAX, Number(newBalance))),
      lastPaidMonth,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudBill(uid: string, item: BillEntry): Promise<void> {
  const path = `users/${uid}/bills/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'bills', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
      category: item.category,
      amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
      dueDay: Math.max(1, Math.min(28, Math.round(item.dueDay || 1))),
      lastPaidMonth: item.lastPaidMonth || '',
      hasReceipt: Boolean(item.hasReceipt),
      receiptName: clampStr(item.receiptName || '', FIELD_LIMITS.RECEIPT_NAME_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudBillPaid(
  uid: string,
  id: string,
  lastPaidMonth: string,
): Promise<void> {
  const path = `users/${uid}/bills/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'bills', id), {
      lastPaidMonth,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudReminder(uid: string, item: ReminderEntry): Promise<void> {
  const path = `users/${uid}/reminders/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'reminders', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
      date: item.date,
      time: item.time,
      linkedType: item.linkedType,
      linkedId: clampStr(item.linkedId || '', 128),
      amount: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount) || 0)),
      completed: Boolean(item.completed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudReminderCompleted(
  uid: string,
  id: string,
  completed: boolean,
): Promise<void> {
  const path = `users/${uid}/reminders/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reminders', id), {
      completed: Boolean(completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncLocalBundleToCloud(
  uid: string,
  payload: {
    settings: UserSettings;
    incomes: IncomeEntry[];
    expenses: ExpenseEntry[];
    loans: LoanEntry[];
    bills: BillEntry[];
    reminders: ReminderEntry[];
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    const clean = sanitizeSettings(payload.settings);

    if (!userSnap.exists()) {
      batch.set(userRef, {
        uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of payload.incomes.slice(0, 50)) {
      batch.set(doc(db, 'users', uid, 'incomes', item.id), {
        uid,
        title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
        amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
        category: item.category,
        frequency: item.frequency,
        daysPerMonth: Math.max(1, Math.min(31, Math.round(item.daysPerMonth || 22))),
        month: item.month,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of payload.expenses.slice(0, 80)) {
      batch.set(doc(db, 'users', uid, 'expenses', item.id), {
        uid,
        title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
        amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
        category: item.category,
        date: item.date,
        notes: clampStr(item.notes || '', FIELD_LIMITS.NOTES_MAX),
        hasReceipt: Boolean(item.hasReceipt),
        receiptName: clampStr(item.receiptName || '', FIELD_LIMITS.RECEIPT_NAME_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of payload.loans.slice(0, 30)) {
      batch.set(doc(db, 'users', uid, 'loans', item.id), {
        uid,
        title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
        balance: Math.max(0, Math.min(FIELD_LIMITS.LOAN_BALANCE_MAX, Number(item.balance))),
        annualRate: Math.max(0, Math.min(FIELD_LIMITS.ANNUAL_RATE_MAX, Number(item.annualRate))),
        monthlyPayment: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.monthlyPayment))),
        dueDay: Math.max(1, Math.min(28, Math.round(item.dueDay || 1))),
        lastPaidMonth: item.lastPaidMonth || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of payload.bills.slice(0, 30)) {
      batch.set(doc(db, 'users', uid, 'bills', item.id), {
        uid,
        title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
        category: item.category,
        amount: Math.max(1, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount))),
        dueDay: Math.max(1, Math.min(28, Math.round(item.dueDay || 1))),
        lastPaidMonth: item.lastPaidMonth || '',
        hasReceipt: Boolean(item.hasReceipt),
        receiptName: clampStr(item.receiptName || '', FIELD_LIMITS.RECEIPT_NAME_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of payload.reminders.slice(0, 50)) {
      batch.set(doc(db, 'users', uid, 'reminders', item.id), {
        uid,
        title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX),
        date: item.date,
        time: item.time,
        linkedType: item.linkedType,
        linkedId: clampStr(item.linkedId || '', 128),
        amount: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount) || 0)),
        completed: Boolean(item.completed),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserWorkspace(
  uid: string,
  callbacks: {
    onSettings: (settings: UserSettings) => void;
    onIncomes: (items: IncomeEntry[]) => void;
    onExpenses: (items: ExpenseEntry[]) => void;
    onLoans: (items: LoanEntry[]) => void;
    onBills: (items: BillEntry[]) => void;
    onReminders: (items: ReminderEntry[]) => void;
    onError: (err: Error) => void;
  },
): () => void {
  const unsubSettings = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onSettings({
          lang: d.lang === 'en' ? 'en' : 'si',
          persons: Number(d.persons) || 3,
          splitBank: Number(d.splitBank) ?? 50,
          splitCash: Number(d.splitCash) ?? 30,
          splitFun: Number(d.splitFun) ?? 20,
          notificationsEnabled: Boolean(d.notificationsEnabled),
          marketPrices: Array.isArray(d.marketPrices) && d.marketPrices.length > 0
            ? d.marketPrices.map(normalizeMarketPriceItem)
            : DEFAULT_MARKET_PRICES,
        });
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const incomesQuery = query(
    collection(db, 'users', uid, 'incomes'),
    where('uid', '==', uid),
    limit(100),
  );
  const unsubIncomes = onSnapshot(
    incomesQuery,
    (snap) => {
      const items: IncomeEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          amount: Number(d.amount) || 0,
          category: d.category || 'salary',
          frequency: d.frequency || 'monthly',
          daysPerMonth: Number(d.daysPerMonth) || 22,
          month: String(d.month || ''),
        };
      });
      callbacks.onIncomes(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/incomes`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const expensesQuery = query(
    collection(db, 'users', uid, 'expenses'),
    where('uid', '==', uid),
    limit(150),
  );
  const unsubExpenses = onSnapshot(
    expensesQuery,
    (snap) => {
      const items: ExpenseEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          amount: Number(d.amount) || 0,
          category: d.category || 'other',
          date: String(d.date || ''),
          notes: String(d.notes || ''),
          hasReceipt: Boolean(d.hasReceipt),
          receiptName: String(d.receiptName || ''),
        };
      });
      items.sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onExpenses(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/expenses`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const loansQuery = query(
    collection(db, 'users', uid, 'loans'),
    where('uid', '==', uid),
    limit(50),
  );
  const unsubLoans = onSnapshot(
    loansQuery,
    (snap) => {
      const items: LoanEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          balance: Number(d.balance) || 0,
          annualRate: Number(d.annualRate) || 0,
          monthlyPayment: Number(d.monthlyPayment) || 0,
          dueDay: Number(d.dueDay) || 1,
          lastPaidMonth: String(d.lastPaidMonth || ''),
        };
      });
      callbacks.onLoans(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/loans`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const billsQuery = query(
    collection(db, 'users', uid, 'bills'),
    where('uid', '==', uid),
    limit(50),
  );
  const unsubBills = onSnapshot(
    billsQuery,
    (snap) => {
      const items: BillEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          category: d.category || 'other',
          amount: Number(d.amount) || 0,
          dueDay: Number(d.dueDay) || 1,
          lastPaidMonth: String(d.lastPaidMonth || ''),
          hasReceipt: Boolean(d.hasReceipt),
          receiptName: String(d.receiptName || ''),
        };
      });
      callbacks.onBills(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/bills`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const remindersQuery = query(
    collection(db, 'users', uid, 'reminders'),
    where('uid', '==', uid),
    limit(50),
  );
  const unsubReminders = onSnapshot(
    remindersQuery,
    (snap) => {
      const items: ReminderEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          date: String(d.date || ''),
          time: String(d.time || '09:00'),
          linkedType: d.linkedType || 'custom',
          linkedId: String(d.linkedId || ''),
          amount: Number(d.amount) || 0,
          completed: Boolean(d.completed),
        };
      });
      items.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
      callbacks.onReminders(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/reminders`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  return () => {
    unsubSettings();
    unsubIncomes();
    unsubExpenses();
    unsubLoans();
    unsubBills();
    unsubReminders();
  };
}

export type { Timestamp };
