import { describe, it, expect, beforeEach, vi } from "vitest";

const purchases = vi.hoisted(() => ({
  isConfigured: vi.fn(async () => ({ isConfigured: true })),
  configure: vi.fn(async () => undefined),
  logIn: vi.fn(async () => ({ customerInfo: null })),
  setLogLevel: vi.fn(async () => undefined),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true },
}));

vi.mock("@/lib/native", () => ({
  isNative: () => true,
}));

vi.mock("@/lib/appleAds", () => ({
  enableAppleAdsAttribution: vi.fn(async () => undefined),
}));

vi.mock("@revenuecat/purchases-capacitor", () => ({
  Purchases: purchases,
  LOG_LEVEL: { DEBUG: "DEBUG" },
}));

describe("configureRevenueCat on iOS", () => {
  beforeEach(() => {
    vi.resetModules();
    purchases.isConfigured.mockResolvedValue({ isConfigured: true });
    purchases.configure.mockClear();
    purchases.logIn.mockClear();
  });

  it("does not call configure again when AppDelegate already initialized RevenueCat", async () => {
    const { configureRevenueCat } = await import("@/lib/subscriptions");
    await configureRevenueCat();
    expect(purchases.configure).not.toHaveBeenCalled();
  });

  it("configures from JS when the native bootstrap did not run", async () => {
    purchases.isConfigured.mockResolvedValue({ isConfigured: false });
    vi.stubEnv("VITE_REVENUECAT_IOS_API_KEY", "appl_test");
    const { configureRevenueCat } = await import("@/lib/subscriptions");
    await configureRevenueCat();
    expect(purchases.configure).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });
});