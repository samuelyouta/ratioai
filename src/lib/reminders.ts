import { LocalNotifications } from "@capacitor/local-notifications";
import { toast } from "sonner";
import { translate, type TranslationKey } from "@/i18n";
import { isNative } from "@/lib/native";
import { DATA_CHANGED_EVENT, getMealsForDay, getProfile, sumMeals } from "@/lib/profile";
import { getTimeZone, instantForWallClock, shiftDayKey, todayKey, type DayKey } from "@/lib/dayKey";

/**
 * Smart reminders adapt to the time of day and to what was logged:
 *   12:30 lunch    — nothing logged yet, or most of the day's calories still to go
 *   16:00 protein  — protein well behind target
 *   19:00 dinner   — a large share of calories still left
 *   21:00 night    — almost at the calorie target, or every goal hit
 *
 * On iPhone they are scheduled as local notifications for today and the next two
 * days, then rebuilt every time a meal changes so each message reflects the latest
 * totals. Future days have nothing logged yet, so they get the "nothing logged"
 * variants until the app recomputes them.
 */

export type ReminderSlot = "lunch" | "protein" | "dinner" | "night";

export const REMINDER_SLOTS: { slot: ReminderSlot; hour: number; minute: number }[] = [
  { slot: "lunch", hour: 12, minute: 30 },
  { slot: "protein", hour: 16, minute: 0 },
  { slot: "dinner", hour: 19, minute: 0 },
  { slot: "night", hour: 21, minute: 0 },
];

export interface DayIntake {
  calories: number;
  protein: number;
  mealsLogged: number;
}

export interface Targets {
  calorieTarget: number;
  proteinTarget: number;
}

export interface ReminderMessage {
  title: TranslationKey;
  body: TranslationKey;
  params?: Record<string, number>;
}

const ENABLED_KEY = "ratioai.reminders.enabled";
const WEB_FIRED_KEY = "ratioai.reminders.webFired";
const BASE_ID = 42000;
const DAYS_AHEAD = 3;

/** Which message, if any, a slot should show for the given intake. Pure, so it is easy to test. */
export function reminderFor(slot: ReminderSlot, intake: DayIntake, targets: Targets): ReminderMessage | null {
  const { calorieTarget, proteinTarget } = targets;
  if (calorieTarget <= 0) return null;
  const caloriesLeft = Math.round(calorieTarget - intake.calories);
  const proteinLeft = Math.round(proteinTarget - intake.protein);

  switch (slot) {
    case "lunch":
      if (intake.mealsLogged === 0) return { title: "rem.lunch.title", body: "rem.lunch.empty" };
      if (intake.calories < calorieTarget * 0.4) {
        return { title: "rem.lunch.title", body: "rem.lunch.body", params: { kcal: caloriesLeft } };
      }
      return null;
    case "protein":
      if (intake.mealsLogged > 0 && proteinTarget > 0 && intake.protein < proteinTarget * 0.6) {
        return { title: "rem.protein.title", body: "rem.protein.body", params: { grams: proteinLeft } };
      }
      return null;
    case "dinner":
      if (intake.mealsLogged === 0) return { title: "rem.dinner.title", body: "rem.dinner.empty" };
      if (caloriesLeft >= calorieTarget * 0.35) {
        return { title: "rem.dinner.title", body: "rem.dinner.body", params: { kcal: caloriesLeft } };
      }
      return null;
    case "night":
      if (intake.mealsLogged === 0) return null;
      if (
        intake.calories >= calorieTarget * 0.9 &&
        intake.calories <= calorieTarget * 1.1 &&
        proteinTarget > 0 &&
        intake.protein >= proteinTarget
      ) {
        return { title: "rem.goal.title", body: "rem.goal.body" };
      }
      if (caloriesLeft > 0 && caloriesLeft <= calorieTarget * 0.15) {
        return { title: "rem.night.title", body: "rem.night.body", params: { kcal: caloriesLeft } };
      }
      return null;
  }
}

export function areRemindersEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

function intakeFor(day: DayKey): DayIntake {
  const meals = getMealsForDay(day);
  const totals = sumMeals(meals);
  return { calories: totals.calories, protein: totals.protein, mealsLogged: meals.length };
}

const EMPTY_DAY: DayIntake = { calories: 0, protein: 0, mealsLogged: 0 };

const allIds = () =>
  Array.from({ length: DAYS_AHEAD * REMINDER_SLOTS.length }, (_, i) => ({ id: BASE_ID + i }));

let syncChain: Promise<void> = Promise.resolve();

/** Rebuild the scheduled notifications from the latest meals. Safe to call often. */
export function syncReminders(): Promise<void> {
  syncChain = syncChain.then(scheduleNative, scheduleNative);
  return syncChain;
}

async function scheduleNative(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.cancel({ notifications: allIds() });
    const profile = getProfile();
    if (!profile || !areRemindersEnabled()) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    const now = Date.now();
    const today = todayKey();
    const notifications = [];
    for (let d = 0; d < DAYS_AHEAD; d++) {
      const day = shiftDayKey(today, d);
      const intake = d === 0 ? intakeFor(day) : EMPTY_DAY;
      for (const [i, { slot, hour, minute }] of REMINDER_SLOTS.entries()) {
        const at = instantForWallClock(day, hour, minute, 0, getTimeZone());
        if (at.getTime() <= now + 60_000) continue;
        const msg = reminderFor(slot, intake, profile);
        if (!msg) continue;
        notifications.push({
          id: BASE_ID + d * REMINDER_SLOTS.length + i,
          title: translate(msg.title),
          body: translate(msg.body, msg.params),
          schedule: { at, allowWhileIdle: true },
        });
      }
    }
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  } catch (e) {
    console.warn("Could not schedule reminders", e);
  }
}

/** Turn reminders on or off; turning on asks for notification permission if needed. */
export async function setRemindersEnabled(enabled: boolean): Promise<boolean> {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    /* still apply */
  }
  let granted = !enabled;
  if (enabled) {
    if (isNative()) {
      try {
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== "granted") perm = await LocalNotifications.requestPermissions();
        granted = perm.display === "granted";
      } catch {
        granted = false;
      }
    } else {
      granted = (await ensureNotificationPermission()) === "granted";
    }
  }
  await syncReminders();
  return granted;
}

/** Request web notification permission (best-effort, no throw). */
export async function ensureNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported" as const;
  if (Notification.permission === "granted") return "granted" as const;
  if (Notification.permission === "denied") return "denied" as const;
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied" as const;
  }
}

function deliverWeb(title: string, body: string) {
  if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(title, { body, icon: "/favicon.ico", tag: "ratioai-reminder" });
    } catch {
      /* ignore */
    }
  }
  toast(title, { description: body, duration: 8000 });
}

/** Web has no background scheduling, so check the slot that just passed while the app is open. */
function tickWeb() {
  const path = window.location.pathname;
  if (path.startsWith("/app/paywall") || path.startsWith("/app/trial")) return;
  const profile = getProfile();
  if (!profile || !areRemindersEnabled()) return;
  const today = todayKey();
  const now = Date.now();
  const due = [...REMINDER_SLOTS].reverse().find(({ hour, minute }) => {
    const at = instantForWallClock(today, hour, minute, 0, getTimeZone()).getTime();
    return now >= at && now - at < 60 * 60 * 1000;
  });
  if (!due) return;
  const firedKey = `${today}:${due.slot}`;
  try {
    if (localStorage.getItem(WEB_FIRED_KEY) === firedKey) return;
    localStorage.setItem(WEB_FIRED_KEY, firedKey);
  } catch {
    return;
  }
  const msg = reminderFor(due.slot, intakeFor(today), profile);
  if (msg) deliverWeb(translate(msg.title), translate(msg.body, msg.params));
}

/** Keeps reminders current: reschedules on every meal change and when the app returns. */
export function startReminderScheduler(): () => void {
  const refresh = () => {
    if (isNative()) void syncReminders();
    else tickWeb();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") refresh();
  };

  refresh();
  const id = isNative() ? undefined : window.setInterval(tickWeb, 60 * 1000);
  window.addEventListener(DATA_CHANGED_EVENT, refresh);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    if (id !== undefined) window.clearInterval(id);
    window.removeEventListener(DATA_CHANGED_EVENT, refresh);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
