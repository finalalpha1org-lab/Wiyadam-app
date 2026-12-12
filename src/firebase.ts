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
  orderBy,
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
  BusinessExpense,
  BusinessProduct,
  BusinessSale,
  DEFAULT_MARKET_PRICES,
  DEFAULT_SETTINGS,
  ExpenseEntry,
  FIELD_LIMITS,
  IncomeEntry,
  LoanEntry,
  ReminderEntry,
  UserSettings,
} from './types';
import { normalizeGroceryUnit, normalizeMarketPriceItem, todayIso } from './utils/finance';
import { DirectReviewRecord, REVIEW_LIMITS, ValidatedReview } from './utils/review';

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
    workspaceMode: s.workspaceMode === 'business' ? 'business' : 'personal',
    businessName: clampStr(s.businessName || '', FIELD_LIMITS.BUSINESS_NAME_MAX),
    businessType:
      s.businessType === 'food_shop' || s.businessType === 'custom' ? s.businessType : 'grocery',
    counterCashInput: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(s.counterCashInput) || 0)),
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
  col:
    | 'incomes'
    | 'expenses'
    | 'loans'
    | 'bills'
    | 'reminders'
    | 'businessProducts'
    | 'businessSales'
    | 'businessExpenses',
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

export async function upsertCloudBusinessProduct(
  uid: string,
  item: BusinessProduct,
  isEdit: boolean,
): Promise<void> {
  const path = `users/${uid}/businessProducts/${item.id}`;
  const updatedDate = FIELD_LIMITS.DATE_REGEX.test(item.updatedAt) ? item.updatedAt : todayIso();
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    const payload = {
      name: clampStr(item.name, FIELD_LIMITS.TITLE_MAX) || 'Item',
      category: clampStr(item.category, FIELD_LIMITS.CATEGORY_MAX) || 'General',
      unit: item.unit,
      stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.stockQty) || 0)),
      lowStockAlert: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.lowStockAlert) || 0)),
      costPrice: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.costPrice) || 0)),
      sellingPrice: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.sellingPrice) || 1)),
      updatedDate,
    };
    if (isEdit) {
      await updateDoc(doc(db, 'users', uid, 'businessProducts', item.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'businessProducts', item.id), {
        uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function addCloudBusinessProductsBatch(
  uid: string,
  items: BusinessProduct[],
): Promise<void> {
  const path = `users/${uid}/businessProducts`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    const batch = writeBatch(db);
    for (const item of items.slice(0, 30)) {
      const updatedDate = FIELD_LIMITS.DATE_REGEX.test(item.updatedAt) ? item.updatedAt : todayIso();
      batch.set(doc(db, 'users', uid, 'businessProducts', item.id), {
        uid,
        name: clampStr(item.name, FIELD_LIMITS.TITLE_MAX) || 'Item',
        category: clampStr(item.category, FIELD_LIMITS.CATEGORY_MAX) || 'General',
        unit: item.unit,
        stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.stockQty) || 0)),
        lowStockAlert: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.lowStockAlert) || 0)),
        costPrice: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.costPrice) || 0)),
        sellingPrice: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.sellingPrice) || 1)),
        updatedDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function restockCloudBusinessProduct(
  uid: string,
  id: string,
  newStockQty: number,
  costPrice: number,
  sellingPrice: number,
  expense?: BusinessExpense,
): Promise<void> {
  const path = `users/${uid}/businessProducts/${id}`;
  const updatedDate = todayIso();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'businessProducts', id), {
      stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(newStockQty) || 0)),
      costPrice: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(costPrice) || 0)),
      sellingPrice: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sellingPrice) || 1)),
      updatedDate,
      updatedAt: serverTimestamp(),
    });
    if (expense) {
      batch.set(doc(db, 'users', uid, 'businessExpenses', expense.id), {
        uid,
        title: clampStr(expense.title, FIELD_LIMITS.TITLE_MAX) || 'Restock',
        category: expense.category,
        amount: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(expense.amount) || 1)),
        date: FIELD_LIMITS.DATE_REGEX.test(expense.date) ? expense.date : todayIso(),
        notes: clampStr(expense.notes || '', FIELD_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudBusinessSale(
  uid: string,
  sale: BusinessSale,
  updatedProductStock?: { id: string; stockQty: number; updatedDate: string },
): Promise<void> {
  const path = `users/${uid}/businessSales/${sale.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'businessSales', sale.id), {
      uid,
      productId: clampStr(sale.productId || '', 128),
      productName: clampStr(sale.productName, FIELD_LIMITS.TITLE_MAX) || 'Sale',
      quantitySold: Math.max(0.001, Math.min(FIELD_LIMITS.STOCK_MAX, Number(sale.quantitySold) || 1)),
      unit: sale.unit,
      costPricePerUnit: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.costPricePerUnit) || 0)),
      sellingPricePerUnit: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.sellingPricePerUnit) || 0)),
      totalAmount: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.totalAmount) || 1)),
      costTotal: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.costTotal) || 0)),
      profit: Math.max(-FIELD_LIMITS.AMOUNT_MAX, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.profit) || 0)),
      customerName: clampStr(sale.customerName || '', FIELD_LIMITS.CUSTOMER_MAX),
      paymentStatus: sale.paymentStatus === 'credit' ? 'credit' : 'paid',
      date: FIELD_LIMITS.DATE_REGEX.test(sale.date) ? sale.date : todayIso(),
      notes: clampStr(sale.notes || '', FIELD_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (updatedProductStock) {
      batch.update(doc(db, 'users', uid, 'businessProducts', updatedProductStock.id), {
        stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(updatedProductStock.stockQty) || 0)),
        updatedDate: updatedProductStock.updatedDate,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markCloudBusinessSalePaid(uid: string, saleId: string): Promise<void> {
  const path = `users/${uid}/businessSales/${saleId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'businessSales', saleId), {
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudBusinessSale(
  uid: string,
  saleId: string,
  restoredProductStock?: { id: string; stockQty: number; updatedDate: string },
): Promise<void> {
  const path = `users/${uid}/businessSales/${saleId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'businessSales', saleId));
    if (restoredProductStock) {
      batch.update(doc(db, 'users', uid, 'businessProducts', restoredProductStock.id), {
        stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(restoredProductStock.stockQty) || 0)),
        updatedDate: restoredProductStock.updatedDate,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addCloudBusinessExpense(uid: string, item: BusinessExpense): Promise<void> {
  const path = `users/${uid}/businessExpenses/${item.id}`;
  try {
    await ensureUserProfile(uid, DEFAULT_SETTINGS);
    await setDoc(doc(db, 'users', uid, 'businessExpenses', item.id), {
      uid,
      title: clampStr(item.title, FIELD_LIMITS.TITLE_MAX) || 'Expense',
      category: item.category,
      amount: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.amount) || 1)),
      date: FIELD_LIMITS.DATE_REGEX.test(item.date) ? item.date : todayIso(),
      notes: clampStr(item.notes || '', FIELD_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
    businessProducts?: BusinessProduct[];
    businessSales?: BusinessSale[];
    businessExpenses?: BusinessExpense[];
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

    for (const item of (payload.businessProducts || []).slice(0, 100)) {
      const updatedDate = FIELD_LIMITS.DATE_REGEX.test(item.updatedAt) ? item.updatedAt : todayIso();
      batch.set(doc(db, 'users', uid, 'businessProducts', item.id), {
        uid,
        name: clampStr(item.name, FIELD_LIMITS.TITLE_MAX) || 'Item',
        category: clampStr(item.category, FIELD_LIMITS.CATEGORY_MAX) || 'General',
        unit: item.unit,
        stockQty: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.stockQty) || 0)),
        lowStockAlert: Math.max(0, Math.min(FIELD_LIMITS.STOCK_MAX, Number(item.lowStockAlert) || 0)),
        costPrice: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.costPrice) || 0)),
        sellingPrice: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(item.sellingPrice) || 1)),
        updatedDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const sale of (payload.businessSales || []).slice(0, 100)) {
      batch.set(doc(db, 'users', uid, 'businessSales', sale.id), {
        uid,
        productId: clampStr(sale.productId || '', 128),
        productName: clampStr(sale.productName, FIELD_LIMITS.TITLE_MAX) || 'Sale',
        quantitySold: Math.max(0.001, Math.min(FIELD_LIMITS.STOCK_MAX, Number(sale.quantitySold) || 1)),
        unit: sale.unit,
        costPricePerUnit: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.costPricePerUnit) || 0)),
        sellingPricePerUnit: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.sellingPricePerUnit) || 0)),
        totalAmount: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.totalAmount) || 1)),
        costTotal: Math.max(0, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.costTotal) || 0)),
        profit: Math.max(-FIELD_LIMITS.AMOUNT_MAX, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(sale.profit) || 0)),
        customerName: clampStr(sale.customerName || '', FIELD_LIMITS.CUSTOMER_MAX),
        paymentStatus: sale.paymentStatus === 'credit' ? 'credit' : 'paid',
        date: FIELD_LIMITS.DATE_REGEX.test(sale.date) ? sale.date : todayIso(),
        notes: clampStr(sale.notes || '', FIELD_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const exp of (payload.businessExpenses || []).slice(0, 80)) {
      batch.set(doc(db, 'users', uid, 'businessExpenses', exp.id), {
        uid,
        title: clampStr(exp.title, FIELD_LIMITS.TITLE_MAX) || 'Expense',
        category: exp.category,
        amount: Math.max(0.01, Math.min(FIELD_LIMITS.AMOUNT_MAX, Number(exp.amount) || 1)),
        date: FIELD_LIMITS.DATE_REGEX.test(exp.date) ? exp.date : todayIso(),
        notes: clampStr(exp.notes || '', FIELD_LIMITS.NOTES_MAX),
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
    onBusinessProducts: (items: BusinessProduct[]) => void;
    onBusinessSales: (items: BusinessSale[]) => void;
    onBusinessExpenses: (items: BusinessExpense[]) => void;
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
          workspaceMode: d.workspaceMode === 'business' ? 'business' : 'personal',
          businessName: typeof d.businessName === 'string' ? d.businessName : '',
          businessType:
            d.businessType === 'food_shop' || d.businessType === 'custom'
              ? d.businessType
              : 'grocery',
          counterCashInput: Number(d.counterCashInput) || 0,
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

  const bizProductsQuery = query(
    collection(db, 'users', uid, 'businessProducts'),
    where('uid', '==', uid),
    limit(200),
  );
  const unsubBizProducts = onSnapshot(
    bizProductsQuery,
    (snap) => {
      const items: BusinessProduct[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name || ''),
          category: String(d.category || ''),
          unit: d.unit || 'unit',
          stockQty: Number(d.stockQty) || 0,
          lowStockAlert: Number(d.lowStockAlert) || 0,
          costPrice: Number(d.costPrice) || 0,
          sellingPrice: Number(d.sellingPrice) || 0,
          updatedAt: String(d.updatedDate || todayIso()),
        };
      });
      callbacks.onBusinessProducts(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/businessProducts`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const bizSalesQuery = query(
    collection(db, 'users', uid, 'businessSales'),
    where('uid', '==', uid),
    limit(250),
  );
  const unsubBizSales = onSnapshot(
    bizSalesQuery,
    (snap) => {
      const items: BusinessSale[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          productId: String(d.productId || ''),
          productName: String(d.productName || ''),
          quantitySold: Number(d.quantitySold) || 1,
          unit: d.unit || 'unit',
          costPricePerUnit: Number(d.costPricePerUnit) || 0,
          sellingPricePerUnit: Number(d.sellingPricePerUnit) || 0,
          totalAmount: Number(d.totalAmount) || 0,
          costTotal: Number(d.costTotal) || 0,
          profit: Number(d.profit) || 0,
          customerName: String(d.customerName || ''),
          paymentStatus: d.paymentStatus === 'credit' ? 'credit' : 'paid',
          date: String(d.date || ''),
          notes: String(d.notes || ''),
        };
      });
      items.sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onBusinessSales(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/businessSales`);
      } catch (e) {
        callbacks.onError(e as Error);
      }
    },
  );

  const bizExpensesQuery = query(
    collection(db, 'users', uid, 'businessExpenses'),
    where('uid', '==', uid),
    limit(200),
  );
  const unsubBizExpenses = onSnapshot(
    bizExpensesQuery,
    (snap) => {
      const items: BusinessExpense[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title || ''),
          category: d.category || 'other',
          amount: Number(d.amount) || 0,
          date: String(d.date || ''),
          notes: String(d.notes || ''),
        };
      });
      items.sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onBusinessExpenses(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/businessExpenses`);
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
    unsubBizProducts();
    unsubBizSales();
    unsubBizExpenses();
  };
}

export async function submitDirectReviewToFirestore(review: ValidatedReview): Promise<string> {
  const id = generateSafeId('rev');
  const path = `reviews/${id}`;
  const cleanAttachments = review.attachments
    .slice(0, REVIEW_LIMITS.MAX_ATTACHMENTS)
    .map((att) => ({
      filename: att.filename.slice(0, 64),
      dataUrl: `data:${att.contentType};base64,${att.base64Content}`,
    }))
    .filter((att) => att.dataUrl.length <= REVIEW_LIMITS.FIRESTORE_MAX_DATA_URL_CHARS);

  try {
    await setDoc(doc(db, 'reviews', id), {
      rating: Math.max(1, Math.min(5, Math.round(review.rating))),
      category: review.category,
      message: review.message.slice(0, REVIEW_LIMITS.MESSAGE_MAX),
      senderName: review.senderName.slice(0, REVIEW_LIMITS.NAME_MAX),
      replyEmail: review.replyEmail.slice(0, REVIEW_LIMITS.EMAIL_MAX),
      lang: review.lang,
      workspaceMode: review.workspaceMode,
      appVersion: (review.appVersion || '2.0').slice(0, REVIEW_LIMITS.VERSION_MAX),
      attachmentCount: cleanAttachments.length,
      attachments: cleanAttachments,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOwnerReviews(
  onReviews: (items: DirectReviewRecord[]) => void,
  onNotOwner: () => void,
): () => void {
  const reviewsQuery = query(
    collection(db, 'reviews'),
    orderBy('createdAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    reviewsQuery,
    (snap) => {
      const items: DirectReviewRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt as Timestamp | undefined;
        let createdAtIso = '';
        try {
          createdAtIso = createdAtTs?.toDate ? createdAtTs.toDate().toISOString() : '';
        } catch {
          createdAtIso = '';
        }
        return {
          id: docSnap.id,
          rating: Number(d.rating) || 5,
          category: d.category || 'praise',
          message: String(d.message || ''),
          senderName: String(d.senderName || ''),
          replyEmail: String(d.replyEmail || ''),
          lang: d.lang === 'en' ? 'en' : 'si',
          workspaceMode: d.workspaceMode === 'business' ? 'business' : 'personal',
          appVersion: String(d.appVersion || '2.0'),
          attachmentCount: Number(d.attachmentCount) || 0,
          attachments: Array.isArray(d.attachments)
            ? d.attachments.map((att: { filename?: unknown; dataUrl?: unknown }) => ({
                filename: String(att?.filename || 'screenshot.png'),
                dataUrl: String(att?.dataUrl || ''),
              }))
            : [],
          status: d.status === 'read' ? 'read' : 'new',
          createdAtIso,
        };
      });
      onReviews(items);
    },
    (error) => {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      if (code === 'permission-denied') {
        // Non-owner users are strictly denied by firestore.rules; hide inbox quietly without throwing
        onNotOwner();
        return;
      }
      onNotOwner();
    },
  );
}

export async function markOwnerReviewStatus(
  reviewId: string,
  status: 'new' | 'read',
): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOwnerReview(reviewId: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type { Timestamp };
