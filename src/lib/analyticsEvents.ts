import { ONBOARDING_ROUTES } from "@/lib/onboardingRoutes";

/**
 * Screens in the order a new user walks them. Mixpanel funnels use
 * "Onboarding Step Viewed" with the `step` property, in this order.
 * Apple Health is skipped on devices that don't offer it, so a funnel
 * should not require that step.
 */
const STEP_LABELS: Record<string, string> = {
  "/app/onboarding/goal": "Goal",
  "/app/onboarding/name": "Name",
  "/app/onboarding/gender": "Gender",
  "/app/onboarding/dob": "Birthday",
  "/app/onboarding/body": "Body",
  "/app/onboarding/activity": "Activity",
  "/app/onboarding/health": "Apple Health",
  "/app/onboarding/source": "Source",
  "/app/onboarding/blocker": "Blocker",
};

export const ONBOARDING_STEPS = [
  { path: "/app/welcome", step: "Welcome" },
  ...ONBOARDING_ROUTES.map((path) => ({
    path,
    step: STEP_LABELS[path] ?? path,
  })),
  { path: "/app/onboarding/analyzing", step: "Analyzing" },
  { path: "/app/signin", step: "Sign in" },
  { path: "/app/trial", step: "Trial" },
  { path: "/app/trial/reminder", step: "Trial reminder" },
  { path: "/app/paywall", step: "Paywall" },
  { path: "/app/today", step: "Today" },
] as const;

export interface AnalyticsEvent {
  name: string;
  props: Record<string, string | number | boolean>;
}

/** One event per screen. Onboarding steps share a name so a funnel can order them. */
export function eventForPath(pathname: string): AnalyticsEvent {
  const match = ONBOARDING_STEPS.find((s) => s.path === pathname);
  if (match && (pathname === "/app/welcome" || pathname.startsWith("/app/onboarding"))) {
    const index = ONBOARDING_STEPS.findIndex((s) => s.path === pathname);
    return {
      name: "Onboarding Step Viewed",
      props: { step: match.step, step_index: index + 1, path: pathname },
    };
  }
  if (match) {
    return { name: "Screen Viewed", props: { screen: match.step, path: pathname } };
  }
  return { name: "Screen Viewed", props: { screen: pathname, path: pathname } };
}
