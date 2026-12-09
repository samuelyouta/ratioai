import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/native", () => ({
  isNative: () => true,
  getPlatform: () => "ios",
}));

import { getPostSignInPath } from "@/lib/auth";

describe("post sign-in on iOS", () => {
  it("sends a finished account into the app, and a new one into onboarding", () => {
    expect(getPostSignInPath(true, "/app/today")).toBe("/app/today");
    expect(getPostSignInPath(true, "/app/history")).toBe("/app/history");
    expect(getPostSignInPath(false, "/app/today")).toBe("/app/onboarding/goal");
  });
});
