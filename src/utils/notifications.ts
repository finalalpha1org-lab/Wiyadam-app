import { BillEntry, Language, LoanEntry, ReminderEntry } from '../types';
import { currentMonthKey, daysUntilDue, formatRs, todayIso } from './finance';

interface CapacitorLocalNotificationsPlugin {
  requestPermissions: () => Promise<{ display?: string }>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: {
        on?: { day: number; hour: number; minute: number };
        at?: Date;
        allowWhileIdle?: boolean;
      };
    }>;
  }) => Promise<void>;
}

export interface UrgentObligation {
  id: string;
  title: string;
  amount: number;
  kind: 'loan' | 'bill';
  dueDay: number;
  days: number;
  isOverdueThisMonth: boolean;
}

const LAST_WEB_NOTIFY_KEY = 'wg_last_web_notified_day';
const FIRED_CUSTOM_REM_KEY = 'wg_fired_custom_reminders';

function getCapacitorNotifications(): CapacitorLocalNotificationsPlugin | null {
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { LocalNotifications?: CapacitorLocalNotificationsPlugin } };
  }).Capacitor;
  return cap?.Plugins?.LocalNotifications ?? null;
}

export function getUrgentObligations(
  loans: LoanEntry[],
  bills: BillEntry[],
): UrgentObligation[] {
  return [
    ...loans
      .filter((l) => l.balance > 0)
      .map((l) => ({
        id: `loan_${l.id}`,
        title: l.title,
        amount: l.monthlyPayment,
        kind: 'loan' as const,
        dueDay: l.dueDay,
        ...daysUntilDue(l.dueDay, l.lastPaidMonth),
      })),
    ...bills.map((b) => ({
      id: `bill_${b.id}`,
      title: b.title,
      amount: b.amount,
      kind: 'bill' as const,
      dueDay: b.dueDay,
      ...daysUntilDue(b.dueDay, b.lastPaidMonth),
    })),
  ]
    .filter((item) => !item.isPaidThisMonth && item.days <= 3)
    .sort((a, b) => a.days - b.days);
}

export function getNewlyDueCustomReminders(reminders: ReminderEntry[]): ReminderEntry[] {
  const now = new Date();
  let firedIds: string[] = [];
  try {
    const raw = localStorage.getItem(FIRED_CUSTOM_REM_KEY);
    if (raw) firedIds = JSON.parse(raw) as string[];
  } catch {
    firedIds = [];
  }

  const due = reminders.filter((r) => {
    if (r.completed || firedIds.includes(r.id)) return false;
    const target = new Date(`${r.date}T${r.time}:00`);
    return !Number.isNaN(target.getTime()) && now.getTime() >= target.getTime();
  });

  if (due.length > 0) {
    try {
      const updated = Array.from(new Set([...firedIds, ...due.map((d) => d.id)])).slice(-100);
      localStorage.setItem(FIRED_CUSTOM_REM_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage error
    }
  }

  return due;
}

export function sendWebNotification(title: string, body: string): boolean {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (Notification.permission === 'granted') {
        const notif = new Notification(title, {
          body,
          icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
          badge: `${import.meta.env.BASE_URL}pwa-192x192.png`,
          tag: 'wiyadam-alert',
          vibrate: [200, 100, 200],
          silent: false,
        } as NotificationOptions);
        notif.onclick = () => {
          window.focus();
          notif.close();
        };

        // Play subtle web alert beep using Web Audio API for sound support
        try {
          const AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
          if (AudioContext) {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.5);
          }
        } catch {
          // Ignore audio context autoplay restrictions
        }

        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export async function requestAndSyncPaymentReminders(
  loans: LoanEntry[],
  bills: BillEntry[],
  lang: Language,
  askPermission = false,
  customReminders: ReminderEntry[] = [],
): Promise<{ enabled: boolean; channel: 'capacitor' | 'web' | 'in-app' }> {
  const ln = getCapacitorNotifications();
  const monthKey = currentMonthKey();
  const appTitle = lang === 'si' ? 'වියදම් Guide' : 'Wiyadam Guide';

  if (ln) {
    try {
      const perm = await ln.requestPermissions();
      if (perm.display === 'denied') {
        return { enabled: true, channel: 'in-app' };
      }
      const pending = await ln.getPending();
      if (pending.notifications.length > 0) {
        await ln.cancel(pending);
      }

      const items = [
        ...loans
          .filter((l) => l.balance > 0 && l.lastPaidMonth !== monthKey)
          .map((l) => ({ title: l.title, amount: l.monthlyPayment, day: l.dueDay })),
        ...bills
          .filter((b) => b.lastPaidMonth !== monthKey)
          .map((b) => ({ title: b.title, amount: b.amount, day: b.dueDay })),
      ];

      const notifications: Array<{
        id: number;
        title: string;
        body: string;
        sound?: string;
        channelId?: string;
        schedule: {
          on?: { day: number; hour: number; minute: number };
          at?: Date;
          allowWhileIdle: boolean;
        };
      }> = [];

      items.forEach((item, idx) => {
        const prevDay = Math.max(1, item.day - 1);
        notifications.push({
          id: idx * 2 + 1,
          title: appTitle,
          body:
            lang === 'si'
              ? `${item.title} (${formatRs(item.amount)}) හෙට ගෙවිය යුතුයි`
              : `${item.title} (${formatRs(item.amount)}) is due tomorrow`,
          sound: 'default',
          channelId: 'wiyadam_reminders',
          schedule: { on: { day: prevDay, hour: 9, minute: 0 }, allowWhileIdle: true },
        });
        notifications.push({
          id: idx * 2 + 2,
          title: appTitle,
          body:
            lang === 'si'
              ? `${item.title} (${formatRs(item.amount)}) අද ගෙවිය යුතුයි`
              : `${item.title} (${formatRs(item.amount)}) is due today`,
          sound: 'default',
          channelId: 'wiyadam_reminders',
          schedule: { on: { day: item.day, hour: 9, minute: 0 }, allowWhileIdle: true },
        });
      });

      const nowMs = Date.now();
      customReminders
        .filter((r) => !r.completed)
        .forEach((r, idx) => {
          const target = new Date(`${r.date}T${r.time}:00`);
          if (!Number.isNaN(target.getTime()) && target.getTime() > nowMs) {
            notifications.push({
              id: 5000 + idx,
              title: appTitle,
              body: r.amount > 0 ? `${r.title} · ${formatRs(r.amount)}` : r.title,
              sound: 'default',
              channelId: 'wiyadam_reminders',
              schedule: { at: target, allowWhileIdle: true },
            });
          }
        });

      if (notifications.length > 0) {
        await ln.schedule({ notifications });
      }
      return { enabled: true, channel: 'capacitor' };
    } catch {
      return { enabled: true, channel: 'in-app' };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      let permission = Notification.permission;
      if (askPermission && permission === 'default') {
        permission = await Notification.requestPermission();
      }
      if (permission === 'granted') {
        const urgent = getUrgentObligations(loans, bills);
        const today = todayIso();
        const alreadySentToday = localStorage.getItem(LAST_WEB_NOTIFY_KEY) === today;

        if ((askPermission || (!alreadySentToday && urgent.length > 0)) && urgent.length > 0) {
          const body = urgent
            .slice(0, 2)
            .map((u) => `${u.title} · ${formatRs(u.amount)}`)
            .join(' | ');
          new Notification(appTitle, { body, icon: `${import.meta.env.BASE_URL}pwa-192x192.png` });
          localStorage.setItem(LAST_WEB_NOTIFY_KEY, today);
        } else if (askPermission) {
          new Notification(appTitle, {
            body:
              lang === 'si'
                ? 'ණය සහ බිල්පත් මතක් කිරීම් සක්‍රීයයි.'
                : 'Loan and bill due-date reminders are active.',
            icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
          });
        }
        return { enabled: true, channel: 'web' };
      }
    } catch {
      // Blocked in iframe or iOS Safari browser tab
    }
  }

  return { enabled: true, channel: 'in-app' };
}

export async function triggerTestNotification(
  loans: LoanEntry[],
  bills: BillEntry[],
  lang: Language,
): Promise<{ sentNative: boolean; title: string; body: string }> {
  const urgent = getUrgentObligations(loans, bills);
  const title = lang === 'si' ? 'වියදම් Guide — මතක් කිරීම' : 'Wiyadam Guide — Reminder';
  const body =
    urgent.length > 0
      ? urgent
          .slice(0, 2)
          .map((u) =>
            lang === 'si'
              ? `${u.title} (${formatRs(u.amount)}) ගෙවීමට ආසන්නයි`
              : `${u.title} (${formatRs(u.amount)}) is due soon`,
          )
          .join(' · ')
      : lang === 'si'
        ? 'ඔබගේ ණය සහ බිල්පත් මතක් කිරීම් ක්‍රියාත්මක වේ.'
        : 'Your loan and bill due-date reminders are active.';

  const ln = getCapacitorNotifications();
  if (ln) {
    try {
      await ln.requestPermissions();
      await ln.schedule({
        notifications: [
          {
            id: 9999,
            title,
            body,
            schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true },
          },
        ],
      });
      return { sentNative: true, title, body };
    } catch {
      // Fall through to Web/In-App
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm === 'granted') {
        new Notification(title, { body, icon: `${import.meta.env.BASE_URL}pwa-192x192.png` });
        return { sentNative: true, title, body };
      }
    } catch {
      // Fall back to in-app toast
    }
  }

  return { sentNative: false, title, body };
}
