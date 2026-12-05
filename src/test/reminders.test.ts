import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ln = vi.hoisted(() => ({
  cancel: vi.fn().mockResolvedValue(undefined),
  checkPermissions: vi.fn().mockResolvedValue({ display: "granted" }),
  requestPermissions: vi.fn().mockResolvedValue({ display: "granted" }),
  schedule: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: ln }));
vi.mock("@/lib/native", () => ({ isNative: () => true, getPlatform: () => "ios" }));

import { reminderFor, setRemindersEnabled, syncReminders } from "@/lib/reminders";
import { calculateTargets, saveMeal, saveProfile, type Meal, type Profile } from "@/lib/profile";
import { setTimeZone } from "@/lib/dayKey";

const targets = { calorieTarget: 2000, proteinTarget: 150 };
const day = (calories: number, protein: number, mealsLogged = 1) => ({ calories, protein, mealsLogged });

describe("reminderFor", () => {
  it("nudges lunch when nothing is logged or most calories are left", () => {
    expect(reminderFor("lunch", day(0, 0, 0), targets)?.body).toBe("rem.lunch.empty");
    expect(reminderFor("lunch", day(500, 30), targets)).toEqual({
      title: "rem.lunch.title",
      body: "rem.lunch.body",
      params: { kcal: 1500 },
    });
    expect(reminderFor("lunch", day(900, 60), targets)).toBeNull();
  });

  it("asks for more protein only when well behind", () => {
    expect(reminderFor("protein", day(1000, 40), targets)?.params).toEqual({ grams: 110 });
    expect(reminderFor("protein", day(1000, 100), targets)).toBeNull();
    expect(reminderFor("protein", day(0, 0, 0), targets)).toBeNull();
  });

  it("reminds about dinner when plenty of calories remain", () => {
    expect(reminderFor("dinner", day(1100, 80), targets)?.params).toEqual({ kcal: 900 });
    expect(reminderFor("dinner", day(1500, 80), targets)).toBeNull();
    expect(reminderFor("dinner", day(0, 0, 0), targets)?.body).toBe("rem.dinner.empty");
  });

  it("at night, says almost done or celebrates, and never shames", () => {
    expect(reminderFor("night", day(1800, 100), targets)?.body).toBe("rem.night.body");
    expect(reminderFor("night", day(1950, 160), targets)?.body).toBe("rem.goal.body");
    expect(reminderFor("night", day(2600, 100), targets)).toBeNull();
    expect(reminderFor("night", day(0, 0, 0), targets)).toBeNull();
  });
});

describe("syncReminders", () => {
  const profile = () => {
    const s = { gender: "male", age: 30, heightCm: 180, weightKg: 80, activity: "moderate", goal: "maintain" } as const;
    saveProfile({ ...s, ...calculateTargets(s) } as Profile);
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    ln.checkPermissions.mockResolvedValue({ display: "granted" });
    setTimeZone("UTC");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("schedules today's remaining check-ins from the latest totals", async () => {
    profile();
    saveMeal({
      id: "m1",
      loggedAt: "2026-12-04T08:00:00Z",
      title: "Oats",
      items: [{ name: "Oats", portion: "1 bowl", calories: 400, protein: 15, carbs: 60, fat: 8 }],
      totalCalories: 400,
      totalProtein: 15,
      totalCarbs: 60,
      totalFat: 8,
    } as Meal);
    await syncReminders();

    expect(ln.cancel).toHaveBeenCalled();
    const scheduled = ln.schedule.mock.calls.at(-1)![0].notifications;
    const today = scheduled.filter((n: { schedule: { at: Date } }) =>
      n.schedule.at.toISOString().startsWith("2026-12-04"),
    );
    expect(today.map((n: { schedule: { at: Date } }) => n.schedule.at.toISOString())).toEqual([
      "2026-12-04T12:30:00.000Z",
      "2026-12-04T16:00:00.000Z",
      "2026-12-04T19:00:00.000Z",
    ]);
    expect(today[0].body).toContain("kcal");
  });

  it("schedules nothing when reminders are switched off or permission is missing", async () => {
    profile();
    await setRemindersEnabled(false);
    expect(ln.schedule).not.toHaveBeenCalled();

    localStorage.removeItem("ratioai.reminders.enabled");
    ln.checkPermissions.mockResolvedValue({ display: "denied" });
    await syncReminders();
    expect(ln.schedule).not.toHaveBeenCalled();
  });
});
