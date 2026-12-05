import { beforeEach, describe, expect, it } from "vitest";
import { ONBOARDING_ROUTES, nextAfterActivity, previousOnboardingRoute } from "@/lib/onboardingRoutes";
import { calculateTargets, saveProfile, type Profile } from "@/lib/profile";

describe("previousOnboardingRoute", () => {
  beforeEach(() => localStorage.clear());

  it("goes to the previous step", () => {
    expect(previousOnboardingRoute(1)).toBe(ONBOARDING_ROUTES[0]);
    expect(previousOnboardingRoute(5)).toBe(ONBOARDING_ROUTES[4]);
    expect(previousOnboardingRoute(8)).toBe(ONBOARDING_ROUTES[7]);
  });

  it("skips the Apple Health step outside the iOS app", () => {
    const sourceStep = ONBOARDING_ROUTES.indexOf("/app/onboarding/source");
    expect(previousOnboardingRoute(sourceStep)).toBe("/app/onboarding/activity");
    expect(nextAfterActivity()).toBe("/app/onboarding/source");
  });

  it("leaves the first step for the welcome screen when new", () => {
    expect(previousOnboardingRoute(0)).toBe("/app/welcome");
  });

  it("leaves the first step for the profile when one exists", () => {
    const s = { gender: "male", age: 30, heightCm: 180, weightKg: 80, activity: "moderate", goal: "maintain" } as const;
    saveProfile({ ...s, ...calculateTargets(s) } as Profile);
    expect(previousOnboardingRoute(0)).toBe("/app/profile");
  });
});
