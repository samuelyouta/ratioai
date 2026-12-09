import { describe, it, expect, beforeEach, vi } from "vitest";

type Row = { user_id: string; client_id: string; data: Record<string, unknown> };

const db = vi.hoisted(() => ({
  meals: [] as { user_id: string; client_id: string; logged_at: string; data: Record<string, unknown> }[],
  failMealFetch: false,
  onMealFetch: null as null | (() => void),
  fetchCalls: 0,
  upserts: 0,
  noUniqueKey: false,
  cloudProfile: null as null | Record<string, unknown>,
  profileUpserts: [] as Record<string, unknown>[],
}));

vi.mock("@/integrations/supabase/client", () => {
  const empty = () => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.maybeSingle = async () => ({ data: null, error: null });
    q.upsert = async () => ({ error: null });
    return q;
  };

  const profiles = () => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.maybeSingle = async () => ({ data: db.cloudProfile ? { data: db.cloudProfile } : null, error: null });
    q.upsert = async (row: Record<string, unknown>) => {
      db.profileUpserts.push(row);
      db.cloudProfile = row.data as Record<string, unknown>;
      return { error: null };
    };
    return q;
  };

  const meals = () => ({
    select: () => {
      let userId = "";
      let clientId: string | null = null;
      const q: Record<string, unknown> = {};
      q.eq = (c: string, v: string) => (c === "user_id" ? (userId = v) : (clientId = v), q);
      q.limit = async () => ({
        data: db.meals.filter((m) => m.user_id === userId && m.client_id === clientId),
        error: null,
      });
      q.order = () => q;
      q.range = async (from: number, to: number) => {
        db.fetchCalls++;
        db.onMealFetch?.();
        if (db.failMealFetch) return { data: null, error: new Error("offline") };
        const rows = db.meals.filter((r) => r.user_id === userId).slice(from, to + 1);
        return { data: rows.map((r) => ({ data: r.data })), error: null };
      };
      return q;
    },
    insert: async (r: Row) => {
      db.meals.push({ ...r, logged_at: String(r.data.loggedAt) });
      return { error: null };
    },
    update: (r: Row) => {
      const q: Record<string, unknown> = {};
      let n = 0;
      q.eq = () => {
        if (++n < 2) return q;
        const i = db.meals.findIndex((m) => m.user_id === r.user_id && m.client_id === r.client_id);
        db.meals[i] = { ...r, logged_at: String(r.data.loggedAt) };
        return Promise.resolve({ error: null });
      };
      return q;
    },
    upsert: async (rows: Row[]) => {
      db.upserts++;
      if (db.noUniqueKey) return { error: { code: "42P10", message: "no unique constraint" } };
      for (const r of rows) {
        const i = db.meals.findIndex((m) => m.user_id === r.user_id && m.client_id === r.client_id);
        const row = { ...r, logged_at: String(r.data.loggedAt) };
        if (i >= 0) db.meals[i] = row;
        else db.meals.push(row);
      }
      return { error: null };
    },
    delete: () => {
      const q: Record<string, unknown> = {};
      q.eq = () => q;
      q.in = async (_c: string, ids: string[]) => {
        db.meals = db.meals.filter((m) => !ids.includes(m.client_id));
        return { error: null };
      };
      return q;
    },
  });

  return {
    supabase: {
      from: (table: string) => (table === "meals" ? meals() : table === "profiles" ? profiles() : empty()),
      auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
    },
  };
});

import { getMeals, getPendingMealIds, getProfile, saveMeal, saveProfile, type Meal, type Profile } from "@/lib/profile";
import { profileFromCloudRow, syncUserData } from "@/lib/userSync";
import { setTimeZone } from "@/lib/dayKey";

const meal = (id: string, over: Partial<Meal> = {}): Meal => ({
  id,
  loggedAt: "2026-05-20T18:00:00.000Z",
  title: id,
  icon: "",
  items: [],
  totalCalories: 400,
  totalProtein: 0,
  totalCarbs: 0,
  totalFat: 0,
  hiddenIngredient: null,
  source: "photo",
  verified: true,
  day: "2026-05-20",
  ...over,
});

const cloudRow = (m: Meal) => ({ user_id: "u1", client_id: m.id, logged_at: m.loggedAt, data: m as unknown as Record<string, unknown> });

describe("syncUserData", () => {
  beforeEach(() => {
    localStorage.clear();
    setTimeZone("UTC");
    db.meals = [];
    db.failMealFetch = false;
    db.onMealFetch = null;
    db.fetchCalls = 0;
    db.upserts = 0;
    db.noUniqueKey = false;
    db.cloudProfile = null;
    db.profileUpserts = [];
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("keeps a meal that was logged while the cloud fetch was in flight", async () => {
    db.meals = [cloudRow(meal("cloud"))];
    db.onMealFetch = () => saveMeal(meal("during-sync", { loggedAt: "2026-05-21T09:00:00.000Z", day: undefined }));

    await syncUserData("u1");

    const ids = getMeals().map((m) => m.id).sort();
    expect(ids).toEqual(["cloud", "during-sync"]);
    expect(db.meals.map((m) => m.client_id).sort()).toEqual(["cloud", "during-sync"]);
    expect(getPendingMealIds().size).toBe(0);
  });

  it("leaves the local log untouched when the cloud cannot be read", async () => {
    saveMeal(meal("a"));
    db.failMealFetch = true;
    await syncUserData("u1");
    expect(getMeals().map((m) => m.id)).toEqual(["a"]);
    expect(db.meals.map((m) => m.client_id)).toEqual(["a"]);
  });

  it("reads every page of the cloud history", async () => {
    db.meals = Array.from({ length: 1203 }, (_, i) =>
      cloudRow(meal(`m${i}`, { loggedAt: new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString(), day: undefined })),
    );
    await syncUserData("u1");
    expect(getMeals()).toHaveLength(1203);
    expect(db.fetchCalls).toBe(3);
  });

  it("uploads local meals the cloud is missing even when they are not marked pending", async () => {
    localStorage.setItem("ratioai.meals", JSON.stringify([meal("legacy")]));
    await syncUserData("u1");
    expect(db.meals.map((m) => m.client_id)).toEqual(["legacy"]);
  });

  it("coalesces overlapping syncs into one follow-up run", async () => {
    await Promise.all([syncUserData("u1"), syncUserData("u1"), syncUserData("u1")]);
    expect(db.fetchCalls).toBe(2);
  });

  it("still backs up meals when the cloud table lacks the unique key", async () => {
    db.noUniqueKey = true;
    db.meals = [cloudRow(meal("a", { title: "old" }))];
    saveMeal(meal("a", { title: "new" }));
    saveMeal(meal("b"));
    await syncUserData("u1");
    expect(db.meals.map((m) => [m.client_id, m.data.title]).sort()).toEqual([["a", "new"], ["b", "b"]]);
    expect(getPendingMealIds().size).toBe(0);
  });

  it("restores the account's profile instead of overwriting it with a fresh onboarding", async () => {
    db.cloudProfile = { name: "Original", calorieTarget: 2100 };
    saveProfile({ name: "Fresh", calorieTarget: 1800 } as Profile);
    await syncUserData("u1");
    expect(getProfile()?.name).toBe("Original");
    expect(db.profileUpserts).toHaveLength(0);
  });

  it("restores a profile that was saved in table columns", () => {
    const profile = profileFromCloudRow({ name: "Sam", calorie_target: 2100, goal: "lose" });
    expect(profile?.name).toBe("Sam");
    expect(profile?.calorieTarget).toBe(2100);
    expect(profile?.goal).toBe("lose");
  });

  it("does not treat the empty sign-up row as a finished account", () => {
    expect(profileFromCloudRow({ id: "u1", name: null, data: null, calorie_target: null })).toBeNull();
  });

  it("lets someone with cloud meals in even when the profile row is empty", async () => {
    db.meals = [cloudRow(meal("lunch"))];
    await syncUserData("u1");
    expect(getProfile()?.calorieTarget).toBe(2000);
    expect(getMeals().map((m) => m.id)).toEqual(["lunch"]);
  });

  it("pushes local profile edits once this device is synced with the account", async () => {
    db.cloudProfile = { name: "Original" };
    await syncUserData("u1");
    saveProfile({ name: "Edited" } as Profile);
    await syncUserData("u1");
    expect(db.cloudProfile?.name).toBe("Edited");
  });
});
