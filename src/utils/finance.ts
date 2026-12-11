import {
  BillEntry,
  ExpenseEntry,
  GroceryUnit,
  IncomeEntry,
  LoanEntry,
  MarketPriceItem,
  UserSettings,
} from '../types';

const VALID_GROCERY_UNITS: GroceryUnit[] = ['kg', 'g', 'mg', 'l', 'ml', 'unit', 'other'];

export function normalizeGroceryUnit(unit?: string, id?: string): GroceryUnit {
  if (unit && (VALID_GROCERY_UNITS as string[]).includes(unit)) {
    return unit as GroceryUnit;
  }
  if (id === 'coconut_oil') return 'unit';
  return 'kg';
}

export function normalizeMarketPriceItem(item: MarketPriceItem): MarketPriceItem {
  const unit = normalizeGroceryUnit(item.unit, item.id);
  const quantity = Math.max(0.001, Math.min(100000, Number(item.quantity) || 1));
  return {
    ...item,
    quantity,
    unit,
  };
}

export function packSizeInBaseUnits(quantity: number, unit: GroceryUnit): number {
  const q = Math.max(0.001, quantity || 1);
  if (unit === 'g') return q / 1000;
  if (unit === 'mg') return q / 1000000;
  if (unit === 'ml') return q / 1000;
  return q;
}

export function perPersonDisplayUnit(unit: GroceryUnit): 'g' | 'mg' | 'ml' | 'unit' {
  if (unit === 'kg' || unit === 'g') return 'g';
  if (unit === 'mg') return 'mg';
  if (unit === 'l' || unit === 'ml') return 'ml';
  return 'unit';
}

export function toPerPersonDisplayValue(dailyBasePerPerson: number, unit: GroceryUnit): number {
  const val = Math.max(0, Number(dailyBasePerPerson) || 0);
  if (unit === 'kg' || unit === 'g' || unit === 'l' || unit === 'ml') {
    return Math.round(val * 1000 * 100) / 100;
  }
  if (unit === 'mg') {
    return Math.round(val * 1000000 * 100) / 100;
  }
  return Math.round(val * 100) / 100;
}

export function fromPerPersonDisplayValue(displayVal: number, unit: GroceryUnit): number {
  const val = Math.max(0, Number(displayVal) || 0);
  if (unit === 'kg' || unit === 'g' || unit === 'l' || unit === 'ml') {
    return Math.min(50, val / 1000);
  }
  if (unit === 'mg') {
    return Math.min(50, val / 1000000);
  }
  return Math.min(50, val);
}

export function formatRs(amount: number): string {
  const rounded = Math.round(amount);
  return `Rs. ${rounded.toLocaleString('en-US')}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentMonthKey(): string {
  return todayIso().slice(0, 7);
}

export function incomeMonthlyEquivalent(item: IncomeEntry): number {
  if (item.frequency === 'daily') {
    return item.amount * Math.max(1, Math.min(31, item.daysPerMonth || 22));
  }
  return item.amount;
}

export function computeDailyFoodEstimate(prices: MarketPriceItem[], persons: number): number {
  const safePersons = Math.max(1, persons || 1);
  return (
    prices.reduce((sum, raw) => {
      const item = normalizeMarketPriceItem(raw);
      const basePack = packSizeInBaseUnits(item.quantity || 1, item.unit || 'kg');
      const costPerBase = item.unitPrice / basePack;
      return sum + costPerBase * Math.max(0, item.dailyKgPerPerson || 0);
    }, 0) * safePersons
  );
}

export function projectLoanUnpaid(loan: LoanEntry): Array<{
  monthOffset: number;
  projectedBalance: number;
  addedInterest: number;
}> {
  const monthlyRate = Math.max(0, loan.annualRate) / 1200;
  return [1, 2, 3].map((offset) => {
    const projectedBalance = loan.balance * Math.pow(1 + monthlyRate, offset);
    return {
      monthOffset: offset,
      projectedBalance,
      addedInterest: Math.max(0, projectedBalance - loan.balance),
    };
  });
}

export function applyLoanPayment(loan: LoanEntry): number {
  const monthlyRate = Math.max(0, loan.annualRate) / 1200;
  return Math.max(0, Math.round(loan.balance * (1 + monthlyRate) - loan.monthlyPayment));
}

export function daysUntilDue(dueDay: number, lastPaidMonth: string): {
  days: number;
  isPaidThisMonth: boolean;
  isOverdueThisMonth: boolean;
} {
  const now = new Date();
  const thisMonth = currentMonthKey();
  const isPaidThisMonth = lastPaidMonth === thisMonth;
  const clampedDay = Math.max(1, Math.min(28, Math.round(dueDay || 1)));
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const thisMonthDue = new Date(now.getFullYear(), now.getMonth(), clampedDay);

  if (isPaidThisMonth) {
    const nextMonthDue = new Date(now.getFullYear(), now.getMonth() + 1, clampedDay);
    return {
      days: Math.round((nextMonthDue.getTime() - todayMidnight.getTime()) / 86400000),
      isPaidThisMonth: true,
      isOverdueThisMonth: false,
    };
  }

  if (thisMonthDue < todayMidnight) {
    const overdueDays = Math.round((todayMidnight.getTime() - thisMonthDue.getTime()) / 86400000);
    return {
      days: -overdueDays,
      isPaidThisMonth: false,
      isOverdueThisMonth: true,
    };
  }

  return {
    days: Math.round((thisMonthDue.getTime() - todayMidnight.getTime()) / 86400000),
    isPaidThisMonth: false,
    isOverdueThisMonth: false,
  };
}

export interface MonthlyDashboardMetrics {
  monthKey: string;
  yearKey: string;
  todayKey: string;
  daysInMonth: number;
  // Daily (Accurate with live updated status)
  todayIncome: number;
  todayExpenses: number;
  todayFoodExpenses: number;
  todayExpensesCount: number;
  todayDueObligations: number;
  todayBalance: number;
  // Monthly (Estimate + real logged status)
  totalIncome: number;
  totalExpenses: number;
  realFoodExpenses: number;
  estimatedDailyFood: number;
  estimatedMonthlyFood: number;
  remainingFoodEstimate: number;
  estimatedMonthlyExpenses: number;
  totalLoanPayments: number;
  totalBills: number;
  totalObligations: number;
  remainingBalance: number;
  estimatedMonthlyBalance: number;
  // Yearly (12-month estimate with current status)
  ytdIncome: number;
  ytdExpenses: number;
  estimatedAnnualIncome: number;
  estimatedAnnualExpenses: number;
  estimatedAnnualObligations: number;
  estimatedAnnualBalance: number;
  splitAmounts: {
    bank: number;
    cash: number;
    fun: number;
    bankPct: number;
    cashPct: number;
    funPct: number;
  };
}

export function calculateDashboardMetrics(
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
  loans: LoanEntry[],
  bills: BillEntry[],
  settings: UserSettings,
  monthKey = currentMonthKey(),
  todayKey = todayIso(),
): MonthlyDashboardMetrics {
  const yearKey = todayKey.slice(0, 4);
  const [yr, mo] = monthKey.split('-').map(Number);
  const daysInMonth = yr && mo ? new Date(yr, mo, 0).getDate() : 30;
  const todayDayNum = Number(todayKey.slice(8, 10)) || 1;

  const monthIncomes = incomes.filter((x) => x.month === monthKey || x.frequency === 'monthly');
  const monthExpenses = expenses.filter((x) => x.date.startsWith(monthKey));
  const todayExpenseItems = monthExpenses.filter((x) => x.date === todayKey);

  // Daily income = active daily wages (exact daily rate) + daily pro-rata share of monthly/one-time
  const todayIncome = monthIncomes.reduce((acc, item) => {
    if (item.frequency === 'daily') {
      return acc + item.amount;
    }
    return acc + item.amount / daysInMonth;
  }, 0);

  const todayExpenses = todayExpenseItems.reduce((acc, item) => acc + item.amount, 0);
  const todayFoodExpenses = todayExpenseItems
    .filter((x) => x.category === 'food')
    .reduce((acc, item) => acc + item.amount, 0);
  const todayExpensesCount = todayExpenseItems.length;

  const todayDueObligations =
    loans
      .filter((l) => l.balance > 0 && l.dueDay === todayDayNum && l.lastPaidMonth !== monthKey)
      .reduce((acc, l) => acc + l.monthlyPayment, 0) +
    bills
      .filter((b) => b.dueDay === todayDayNum && b.lastPaidMonth !== monthKey)
      .reduce((acc, b) => acc + b.amount, 0);

  const todayBalance = todayIncome - todayExpenses;

  // Monthly totals
  const totalIncome = monthIncomes.reduce((acc, item) => acc + incomeMonthlyEquivalent(item), 0);
  const totalExpenses = monthExpenses.reduce((acc, item) => acc + item.amount, 0);
  const realFoodExpenses = monthExpenses
    .filter((x) => x.category === 'food')
    .reduce((acc, item) => acc + item.amount, 0);

  const totalLoanPayments = loans
    .filter((l) => l.balance > 0)
    .reduce((acc, l) => acc + l.monthlyPayment, 0);
  const totalBills = bills.reduce((acc, b) => acc + b.amount, 0);
  const totalObligations = totalLoanPayments + totalBills;

  const estimatedDailyFood = computeDailyFoodEstimate(settings.marketPrices, settings.persons);
  const estimatedMonthlyFood = estimatedDailyFood * 30;
  const remainingFoodEstimate = Math.max(0, estimatedMonthlyFood - realFoodExpenses);
  const estimatedMonthlyExpenses = totalExpenses + remainingFoodEstimate;

  const remainingBalance = totalIncome - totalExpenses - totalObligations;
  const estimatedMonthlyBalance = totalIncome - estimatedMonthlyExpenses - totalObligations;

  // Yearly 12-month estimate grounded in current status
  const recurringMonthlyIncome = monthIncomes
    .filter((x) => x.frequency === 'monthly' || x.frequency === 'daily')
    .reduce((acc, item) => acc + incomeMonthlyEquivalent(item), 0);
  const yearOneTimeIncomes = incomes
    .filter((x) => x.frequency === 'one_time' && x.month.startsWith(yearKey))
    .reduce((acc, item) => acc + item.amount, 0);
  const ytdIncome = incomes
    .filter((x) => x.month.startsWith(yearKey) || x.frequency === 'monthly')
    .reduce((acc, item) => acc + incomeMonthlyEquivalent(item), 0);
  const ytdExpenses = expenses
    .filter((x) => x.date.startsWith(yearKey))
    .reduce((acc, item) => acc + item.amount, 0);

  const estimatedAnnualIncome = recurringMonthlyIncome * 12 + yearOneTimeIncomes;
  const estimatedAnnualExpenses = Math.max(ytdExpenses, estimatedMonthlyExpenses * 12);
  const annualLoans = loans
    .filter((l) => l.balance > 0)
    .reduce(
      (acc, l) => acc + Math.min(l.balance * (1 + Math.max(0, l.annualRate) / 100), l.monthlyPayment * 12),
      0,
    );
  const estimatedAnnualObligations = totalBills * 12 + annualLoans;
  const estimatedAnnualBalance =
    estimatedAnnualIncome - estimatedAnnualExpenses - estimatedAnnualObligations;

  const weightSum =
    Math.max(0, settings.splitBank) +
      Math.max(0, settings.splitCash) +
      Math.max(0, settings.splitFun) || 1;

  const bankPct = Math.round((Math.max(0, settings.splitBank) / weightSum) * 100);
  const cashPct = Math.round((Math.max(0, settings.splitCash) / weightSum) * 100);
  const funPct = Math.max(0, 100 - bankPct - cashPct);

  const positiveLeft = Math.max(0, estimatedMonthlyBalance);

  return {
    monthKey,
    yearKey,
    todayKey,
    daysInMonth,
    todayIncome,
    todayExpenses,
    todayFoodExpenses,
    todayExpensesCount,
    todayDueObligations,
    todayBalance,
    totalIncome,
    totalExpenses,
    realFoodExpenses,
    estimatedDailyFood,
    estimatedMonthlyFood,
    remainingFoodEstimate,
    estimatedMonthlyExpenses,
    totalLoanPayments,
    totalBills,
    totalObligations,
    remainingBalance,
    estimatedMonthlyBalance,
    ytdIncome,
    ytdExpenses,
    estimatedAnnualIncome,
    estimatedAnnualExpenses,
    estimatedAnnualObligations,
    estimatedAnnualBalance,
    splitAmounts: {
      bank: Math.round((positiveLeft * Math.max(0, settings.splitBank)) / weightSum),
      cash: Math.round((positiveLeft * Math.max(0, settings.splitCash)) / weightSum),
      fun: Math.round((positiveLeft * Math.max(0, settings.splitFun)) / weightSum),
      bankPct,
      cashPct,
      funPct,
    },
  };
}
