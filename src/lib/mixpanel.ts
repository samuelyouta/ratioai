import mixpanel from "mixpanel-browser";

/**
 * Mixpanel for product funnels. The project token is public (it ships in the
 * app) but must be set at build time: Codemagic group `ratioai_env`,
 * `VITE_MIXPANEL_TOKEN`. Project: https://mixpanel.com/project/4091627
 *
 * No meals, photos, body measurements, name, or email are sent.
 */

let started = false;

function token(): string | null {
  const value = import.meta.env.VITE_MIXPANEL_TOKEN;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function initMixpanel(): void {
  const projectToken = token();
  if (!projectToken || started) return;
  try {
    mixpanel.init(projectToken, {
      autocapture: false,
      track_pageview: false,
      persistence: "localStorage",
      api_host: "https://api.mixpanel.com",
      ignore_dnt: true,
    });
    started = true;
  } catch (e) {
    console.warn("Mixpanel init failed", e);
  }
}

export function trackEvent(name: string, props?: Record<string, string | number | boolean>): void {
  if (!token()) return;
  initMixpanel();
  try {
    mixpanel.track(name, props);
  } catch (e) {
    console.warn("Mixpanel track failed", e);
  }
}

/** Join later events to the signed-in account. Anonymous onboarding stays on the same device id. */
export function identifyUser(userId: string): void {
  if (!token() || !userId) return;
  initMixpanel();
  try {
    mixpanel.identify(userId);
  } catch (e) {
    console.warn("Mixpanel identify failed", e);
  }
}

export function resetMixpanel(): void {
  if (!started) return;
  try {
    mixpanel.reset();
  } catch (e) {
    console.warn("Mixpanel reset failed", e);
  }
}
