import { getProfile } from "@/lib/profile";
import { supportsAppleHealth } from "@/lib/appleHealth";

export const HEALTH_ROUTE = "/app/onboarding/health";

/** Onboarding screens in order; `step` on the layout is an index into this list. */
export const ONBOARDING_ROUTES = [
  "/app/onboarding/goal",
  "/app/onboarding/name",
  "/app/onboarding/gender",
  "/app/onboarding/dob",
  "/app/onboarding/body",
  "/app/onboarding/activity",
  HEALTH_ROUTE,
  "/app/onboarding/source",
  "/app/onboarding/blocker",
] as const;

/** The Apple Health step only exists in the iOS app. */
export function nextAfterActivity(): string {
  return supportsAppleHealth() ? HEALTH_ROUTE : "/app/onboarding/source";
}

export function previousOnboardingRoute(step: number): string {
  if (step <= 0) return getProfile() ? "/app/profile" : "/app/welcome";
  let index = Math.min(step, ONBOARDING_ROUTES.length) - 1;
  if (ONBOARDING_ROUTES[index] === HEALTH_ROUTE && !supportsAppleHealth()) index -= 1;
  return ONBOARDING_ROUTES[index];
}
