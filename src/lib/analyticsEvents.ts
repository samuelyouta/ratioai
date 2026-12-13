/**
 * Tracking plan from Mixpanel project 4091627.
 * Onboarding steps use one event so a funnel can order them by `step`.
 * Apple Health is only reached on iPhone, so that step is optional in the funnel.
 */

const ONBOARDING_STEP_BY_PATH: Record<string, string> = {
  "/app/welcome": "Welcome",
  "/app/onboarding/goal": "Goal",
  "/app/onboarding/name": "Name",
  "/app/onboarding/gender": "Gender",
  "/app/onboarding/dob": "Birthday",
  "/app/onboarding/body": "Body",
  "/app/onboarding/activity": "Activity",
  "/app/onboarding/health": "Apple Health",
  "/app/onboarding/source": "Source",
  "/app/onboarding/blocker": "Blocker",
  "/app/onboarding/analyzing": "Analyzing",
};

const SCREEN_BY_PATH: Record<string, string> = {
  "/app/trial": "Trial",
  "/app/paywall": "Paywall",
  "/app/today": "Today",
};

export const ONBOARDING_STEP_ORDER = [
  "Welcome",
  "Goal",
  "Name",
  "Gender",
  "Birthday",
  "Body",
  "Activity",
  "Apple Health",
  "Source",
  "Blocker",
  "Analyzing",
] as const;

export interface AnalyticsEvent {
  name: string;
  props: Record<string, string>;
}

/** Returns the planned event for a route, or null when that route is not in the plan. */
export function eventForPath(pathname: string): AnalyticsEvent | null {
  const step = ONBOARDING_STEP_BY_PATH[pathname];
  if (step) return { name: "Onboarding Step Viewed", props: { step } };
  const screen = SCREEN_BY_PATH[pathname];
  if (screen) return { name: "Screen Viewed", props: { screen } };
  return null;
}
