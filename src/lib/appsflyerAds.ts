import AppsFlyer from "appsflyer-capacitor-plugin";
import { getPlatform } from "@/lib/native";
import { requestTrackingPermission } from "@/lib/attPrompt";
import type { ProductDetails } from "@/lib/tiktokAds";

/**
 * AppsFlyer (MMP) for install attribution across ad networks, including TikTok.
 *
 * - Dormant unless `VITE_APPSFLYER_DEV_KEY` is set and the app runs natively on iOS.
 * - Follows SDK 7's startup order: init, wait for the session-ready callback, then
 *   start. It starts after the App Tracking Transparency prompt so installs carry
 *   the user's real tracking choice; declining still allows SKAdNetwork measurement.
 * - Uses AppsFlyer's standard event names so partner postbacks (TikTok, Meta) map
 *   them without custom configuration.
 * - Only generic funnel events and the pseudonymous account id are sent. Never pass
 *   meals, photos, body metrics, goals, name or email.
 */

let initPromise: Promise<boolean> | null = null;

function devKey(): string | null {
  return import.meta.env.VITE_APPSFLYER_DEV_KEY || null;
}

function appleAppId(): string {
  return import.meta.env.VITE_APPSFLYER_APP_ID || "6787262904";
}

export function isAppsFlyerEnabled(): boolean {
  return getPlatform() === "ios" && devKey() !== null;
}

async function startAppsFlyer(): Promise<boolean> {
  const key = devKey();
  if (!key) return false;
  try {
    await requestTrackingPermission();
    if (import.meta.env.VITE_APPSFLYER_DEBUG === "true") {
      await AppsFlyer.enableDebug({ enabled: true });
    }
    await AppsFlyer.init({ devKey: key, appId: appleAppId() });
    await new Promise<void>((resolve, reject) => {
      AppsFlyer.registerSessionReadyListener(() => {
        AppsFlyer.start().then(resolve, reject);
      }).catch(reject);
    });
    return true;
  } catch (e) {
    console.warn("AppsFlyer init failed", e);
    return false;
  }
}

/** Idempotent. Resolves to true once AppsFlyer is running. */
export function initAppsFlyer(): Promise<boolean> {
  if (!isAppsFlyerEnabled()) return Promise.resolve(false);
  if (!initPromise) initPromise = startAppsFlyer();
  return initPromise;
}

async function call(label: string, action: () => Promise<unknown>): Promise<void> {
  if (!isAppsFlyerEnabled()) return;
  if (!(await initAppsFlyer())) return;
  try {
    await action();
  } catch (e) {
    console.warn(`AppsFlyer ${label} failed`, e);
  }
}

function send(eventName: string, eventValues?: Record<string, unknown>): Promise<void> {
  return call(eventName, () => AppsFlyer.logEvent({ eventName, eventValues: eventValues ?? {} }));
}

/** Pseudonymous account id only, so installs and purchases join up across devices. */
export function identify(userId: string): Promise<void> {
  return call("identify", () => AppsFlyer.setCustomerUserId({ customerId: userId }));
}

export function trackRegistration(method: string): Promise<void> {
  return send("af_complete_registration", { af_registration_method: method });
}

export function trackLogin(): Promise<void> {
  return send("af_login");
}

export function trackOnboardingCompleted(): Promise<void> {
  return send("af_tutorial_completion", { af_success: true });
}

export function trackCheckoutStarted({ productId, amount, currency }: ProductDetails): Promise<void> {
  return send("af_initiated_checkout", {
    af_content_id: productId,
    af_content_type: "subscription",
    af_price: amount,
    af_currency: currency.toUpperCase(),
    af_quantity: 1,
  });
}

/** Revenue rides on `af_purchase` only, so `af_subscribe` never double-counts it. */
export async function trackSubscriptionPurchased({ productId, amount, currency }: ProductDetails): Promise<void> {
  const base = {
    af_content_id: productId,
    af_content_type: "subscription",
    af_currency: currency.toUpperCase(),
    af_quantity: 1,
  };
  await send("af_purchase", { ...base, af_revenue: amount });
  await send("af_subscribe", base);
}

export function resetAppsFlyerForTests(): void {
  initPromise = null;
}
