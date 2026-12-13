import mixpanel from "mixpanel-browser";

/**
 * Mixpanel browser SDK (the app UI is React inside a Capacitor WebView).
 * Project 4091627, US data residency. The project token is public and ships
 * in the client. `VITE_MIXPANEL_TOKEN` overrides it when set at build time.
 *
 * Meals, photos, body measurements, name, and email are not sent.
 */

const PROJECT_TOKEN = "424203cba4a51c5b54b8c9926824c7b2";
const STARTED = "__ratioaiMixpanelStarted";

function projectToken(): string {
  const override = import.meta.env.VITE_MIXPANEL_TOKEN;
  return typeof override === "string" && override.length > 0 ? override : PROJECT_TOKEN;
}

function isStarted(): boolean {
  return typeof window !== "undefined" && (window as unknown as Record<string, boolean>)[STARTED] === true;
}

/** Shared initializer. Safe to call from any effect; child effects can run before App's. */
function ensureMixpanel(): typeof mixpanel | null {
  if (typeof window === "undefined") return null;
  if (!isStarted()) {
    mixpanel.init(projectToken(), {
      autocapture: false,
      track_pageview: false,
      persistence: "localStorage",
      api_host: "https://api.mixpanel.com",
    });
    (window as unknown as Record<string, boolean>)[STARTED] = true;
  }
  return mixpanel;
}

export function initMixpanel(): void {
  try {
    ensureMixpanel();
  } catch (e) {
    console.warn("Mixpanel init failed", e);
  }
}

export function trackEvent(name: string, props?: Record<string, string | number | boolean>): void {
  try {
    ensureMixpanel()?.track(name, props);
  } catch (e) {
    console.warn("Mixpanel track failed", e);
  }
}

const MEAL_SOURCES = new Set(["photo", "voice", "manual"]);

/** Fired only after a meal is saved. `source` is omitted when it isn't one of the planned values. */
export function trackMealLogged(source: string | undefined): void {
  if (source && MEAL_SOURCES.has(source)) {
    trackEvent("Meal Logged", { source });
    return;
  }
  trackEvent("Meal Logged");
}

/** Join later events to the account id. Call on sign-in and on every launch while already signed in. */
export function identifyUser(userId: string): void {
  if (!userId) return;
  try {
    ensureMixpanel()?.identify(userId);
  } catch (e) {
    console.warn("Mixpanel identify failed", e);
  }
}

export function resetMixpanel(): void {
  if (!isStarted()) return;
  try {
    mixpanel.reset();
  } catch (e) {
    console.warn("Mixpanel reset failed", e);
  }
}
