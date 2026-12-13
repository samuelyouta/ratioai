import { describe, expect, it } from "vitest";
import { eventForPath } from "@/lib/analyticsEvents";

describe("eventForPath", () => {
  it("orders the onboarding funnel from welcome through analyzing", () => {
    const welcome = eventForPath("/app/welcome");
    const goal = eventForPath("/app/onboarding/goal");
    const analyzing = eventForPath("/app/onboarding/analyzing");
    expect(welcome).toEqual({
      name: "Onboarding Step Viewed",
      props: { step: "Welcome", step_index: 1, path: "/app/welcome" },
    });
    expect(goal.name).toBe("Onboarding Step Viewed");
    expect(goal.props.step).toBe("Goal");
    expect(analyzing.props.step).toBe("Analyzing");
    expect(Number(analyzing.props.step_index)).toBeGreaterThan(Number(goal.props.step_index));
  });

  it("tracks the paywall as a screen, not an onboarding step", () => {
    expect(eventForPath("/app/paywall").name).toBe("Screen Viewed");
    expect(eventForPath("/app/paywall").props.screen).toBe("Paywall");
  });
});
