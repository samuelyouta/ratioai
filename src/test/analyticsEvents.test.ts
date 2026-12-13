import { describe, expect, it } from "vitest";
import { ONBOARDING_STEP_ORDER, eventForPath } from "@/lib/analyticsEvents";

describe("eventForPath", () => {
  it("uses the Mixpanel step names in funnel order", () => {
    const steps = [
      "/app/welcome",
      "/app/onboarding/goal",
      "/app/onboarding/name",
      "/app/onboarding/gender",
      "/app/onboarding/dob",
      "/app/onboarding/body",
      "/app/onboarding/activity",
      "/app/onboarding/health",
      "/app/onboarding/source",
      "/app/onboarding/blocker",
      "/app/onboarding/analyzing",
    ].map((path) => eventForPath(path)?.props.step);

    expect(steps).toEqual([...ONBOARDING_STEP_ORDER]);
    expect(eventForPath("/app/onboarding/goal")).toEqual({
      name: "Onboarding Step Viewed",
      props: { step: "Goal" },
    });
  });

  it("tracks only Trial, Paywall, and Today as Screen Viewed", () => {
    expect(eventForPath("/app/trial")).toEqual({
      name: "Screen Viewed",
      props: { screen: "Trial" },
    });
    expect(eventForPath("/app/paywall")?.props.screen).toBe("Paywall");
    expect(eventForPath("/app/today")?.props.screen).toBe("Today");
    expect(eventForPath("/app/signin")).toBeNull();
    expect(eventForPath("/app/trial/reminder")).toBeNull();
    expect(eventForPath("/app/log")).toBeNull();
  });
});
