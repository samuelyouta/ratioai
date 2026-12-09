import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { supabase } from "@/integrations/supabase/client";
import { SocialLogin } from "@capgo/capacitor-social-login";
export type OAuthProvider = "google" | "apple";

const AUTH_REDIRECT_KEY = "ratioai.auth_redirect";
const NATIVE_LOGIN_TIMEOUT_MS = 90_000;
/** Public HTTPS origin for email magic links and native OAuth bridge. */
const PUBLIC_WEB_ORIGIN = (
  import.meta.env.VITE_PUBLIC_APP_URL || "https://ratioai.vercel.app"
).replace(/\/$/, "");

/** Google OAuth client IDs (must match Info.plist + Supabase Auth → Google → Client IDs). */
export const GOOGLE_WEB_CLIENT_ID =
  "115954156521-qr7bi7462eetkfcltjsid71d70nhccvl.apps.googleusercontent.com";
export const GOOGLE_IOS_CLIENT_ID =
  "115954156521-8d5o95c67lpkr7dht14bg9nquq4ju209.apps.googleusercontent.com";

/** Set VITE_NATIVE_SOCIAL_LOGIN=true to use on-device Google/Apple SDKs (needs Supabase iOS client ID). */
const USE_NATIVE_SOCIAL_LOGIN = import.meta.env.VITE_NATIVE_SOCIAL_LOGIN === "true";

let socialLoginInitialized = false;
let socialLoginInitPromise: Promise<void> | null = null;

/** Native custom-scheme callback (must match Info.plist CFBundleURLSchemes). */
export const NATIVE_AUTH_CALLBACK = "com.ratioai.ios://auth-callback";

/** HTTPS bridge — Supabase redirects here; page deep-links into the app. */
export const NATIVE_OAUTH_BRIDGE = `${PUBLIC_WEB_ORIGIN}/app/auth/native-bridge`;

export type SignInResult = {
  error: Error | null;
  cancelled?: boolean;
  nativeSession?: boolean;
  browserPending?: boolean;
};

/**
 * ASAuthorization reports a plain "canceled" (code 1001) both when the user
 * dismisses the sheet and when the sheet never managed to present — which is
 * what iPad hit during App Review. A cancel this fast cannot be a human, so we
 * treat it as a failure and fall back to the browser flow instead of silently
 * leaving the user on the sign-in screen.
 */
const MIN_HUMAN_CANCEL_MS = 1_200;

export function getAppUrl(path: string): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${window.location.origin}${base}${normalizedPath}`;
}

export function getAuthCallbackUrl(): string {
  if (Capacitor.isNativePlatform()) {
    return NATIVE_OAUTH_BRIDGE;
  }
  return getAppUrl("/app/auth/callback");
}

export function storeAuthRedirect(path: string) {
  try {
    sessionStorage.setItem(AUTH_REDIRECT_KEY, path);
  } catch {
    /* storage unavailable */
  }
}

/** Where to send the user on cold start after handling OAuth URL params. */
export function getLaunchPath(hasProfile: boolean, hasSession: boolean): string {
  if (!hasProfile) return "/app/welcome";
  if (!hasSession) return "/app/signin";
  return "/app/today";
}

/**
 * Where to send a user who has just authenticated.
 *
 * Never the welcome screen: someone who just signed in on a fresh install has
 * no profile yet, and bouncing them back to "Get Started" reads as a failed
 * sign-in. Send them into onboarding to finish setting up instead.
 */
export function getPostSignInPath(hasProfile: boolean, redirect: string): string {
  if (!hasProfile) return "/app/onboarding/goal";
  // Returning accounts go straight to the app. RequireSubscription still
  // sends people without a plan into the trial. New accounts onboard first.
  return redirect;
}

/** Null means "stay on sign-in" because the cloud could not be read. */
export function routeAfterSignIn(
  result: { hasAccountData: boolean; failed: boolean },
  redirect: string,
): string | null {
  if (result.hasAccountData) return getPostSignInPath(true, redirect);
  if (result.failed) return null;
  return getPostSignInPath(false, redirect);
}

/** Turn a Supabase password error into something a user can act on. */
export function passwordSignInError(message?: string): string {
  const lower = (message || "").toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "That email and password combination was not recognised.";
  }
  if (lower.includes("email not confirmed")) {
    return "This account still needs its email confirmed before it can sign in.";
  }
  if (lower.includes("failed to fetch") || lower === "load failed" || lower.includes("network")) {
    return "Could not reach the server. Check your connection and try again.";
  }
  return message || "Could not sign in with password.";
}

/** True when the current path is an auth/onboarding screen that may consume a launch URL. */
export function isAuthFlowPath(pathname: string): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  return (
    path.endsWith("/app/signin") ||
    path.includes("/app/auth/") ||
    path.endsWith("/app/welcome") ||
    path === "/"
  );
}

export function consumeAuthRedirect(fallback = "/app/today"): string {
  try {
    const stored = sessionStorage.getItem(AUTH_REDIRECT_KEY);
    sessionStorage.removeItem(AUTH_REDIRECT_KEY);
    return stored || fallback;
  } catch {
    return fallback;
  }
}

export function hasAuthCallbackParams(
  search = typeof window !== "undefined" ? window.location.search : "",
  hash = typeof window !== "undefined" ? window.location.hash : "",
): boolean {
  const query = new URLSearchParams(search);
  if (query.has("code") || query.has("error") || query.has("error_description")) return true;
  if (!hash || hash.length < 2) return false;
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  return (
    hashParams.has("access_token") ||
    hashParams.has("refresh_token") ||
    hashParams.has("error") ||
    hashParams.has("error_description")
  );
}

export function authCallbackPathFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const search = parsed.search || "";
    const hash = parsed.hash || "";
    if (!hasAuthCallbackParams(search, hash)) return null;
    return `/app/auth/callback${search}${hash}`;
  } catch {
    return null;
  }
}

export function parseAuthParamsFromUrl(url: string): { code: string | null; error: string | null } {
  try {
    const parsed = new URL(url);
    const query = new URLSearchParams(parsed.search);
    const hash = new URLSearchParams((parsed.hash || "").replace(/^#/, ""));
    return {
      code: query.get("code") || hash.get("code"),
      error:
        query.get("error_description") ||
        query.get("error") ||
        hash.get("error_description") ||
        hash.get("error"),
    };
  } catch {
    return { code: null, error: null };
  }
}

const HANDLED_AUTH_CODE_KEY = "ratioai.handled_oauth_code";

function markAuthCodeHandled(code: string) {
  try {
    sessionStorage.setItem(HANDLED_AUTH_CODE_KEY, code);
  } catch {
    /* storage unavailable */
  }
}

function wasAuthCodeHandled(code: string): boolean {
  try {
    return sessionStorage.getItem(HANDLED_AUTH_CODE_KEY) === code;
  } catch {
    return false;
  }
}

/**
 * Complete PKCE in the Capacitor WebView (where the code_verifier lives).
 * Must not full-reload the app — that re-fires getLaunchUrl and loops.
 */
export async function completeNativeAuthFromUrl(url: string): Promise<{
  ok: boolean;
  error?: string;
  alreadyHandled?: boolean;
}> {
  const { code, error } = parseAuthParamsFromUrl(url);
  if (error) return { ok: false, error };
  if (!code) return { ok: false, error: "Missing auth code" };
  if (wasAuthCodeHandled(code)) return { ok: true, alreadyHandled: true };

  markAuthCodeHandled(code);

  const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (data.session?.user) return { ok: true };

  const { data: existing } = await supabase.auth.getSession();
  if (existing.session?.user) return { ok: true };

  return { ok: false, error: exchangeError?.message || "Sign-in failed. Try again." };
}

async function ensureSocialLoginInitialized() {
  if (socialLoginInitialized) return;
  if (!socialLoginInitPromise) {
    socialLoginInitPromise = SocialLogin.initialize({
      google: {
        webClientId: GOOGLE_WEB_CLIENT_ID,
        iOSClientId: GOOGLE_IOS_CLIENT_ID,
        iOSServerClientId: GOOGLE_WEB_CLIENT_ID,
        mode: "online",
      },
      apple: {},
    })
      .then(() => {
        socialLoginInitialized = true;
      })
      .catch((err) => {
        socialLoginInitPromise = null;
        throw err;
      });
  }
  await socialLoginInitPromise;
}

function generateNonce(length = 32): string {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._";
  let result = "";
  const randomValues = new Uint8Array(length);
  crypto.getRandomValues(randomValues);
  randomValues.forEach((v) => {
    result += chars[v % chars.length];
  });
  return result;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out. Close any sign-in sheet and try again.`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function isCancelledError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return (
    lower.includes("cancel") ||
    lower.includes("cancelled") ||
    lower.includes("canceled") ||
    lower.includes("error 1001") ||
    lower.includes("the user canceled") ||
    lower.includes("code: 12501") ||
    lower.includes("code=-5")
  );
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function isGoogleAudienceError(message: string): boolean {
  return message.toLowerCase().includes("unacceptable audience");
}

function isRecoverableNativeError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    isGoogleAudienceError(message) ||
    lower.includes("nonce") ||
    lower.includes("invalid") ||
    lower.includes("1000") ||
    lower.includes("1001") ||
    lower.includes("authorizationerror")
  );
}

/**
 * Reliable native sign-in: Supabase OAuth in the in-app browser → HTTPS bridge → app deep link.
 * Uses the web Google client ID, so no iOS client ID is required in Supabase.
 */
async function signInWithBrowserOAuth(
  provider: OAuthProvider,
  redirectPath: string,
): Promise<SignInResult> {
  storeAuthRedirect(redirectPath);
  const options: { redirectTo: string; scopes?: string; skipBrowserRedirect: boolean } = {
    redirectTo: NATIVE_OAUTH_BRIDGE,
    skipBrowserRedirect: true,
  };
  if (provider === "apple") {
    options.scopes = "name email";
  }
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options });
  if (error || !data?.url) {
    return { error: new Error(error?.message ?? "Could not start sign-in.") };
  }
  await Browser.open({ url: data.url });
  return { error: null, browserPending: true };
}

async function nativeGoogleSignIn(redirectPath: string): Promise<SignInResult> {
  const result = await withTimeout(
    SocialLogin.login({
      provider: "google",
      options: { scopes: ["email", "profile"], forcePrompt: true },
    }),
    NATIVE_LOGIN_TIMEOUT_MS,
    "Google sign-in",
  );
  const googleResult = result.result;
  if (!googleResult || googleResult.responseType !== "online" || !googleResult.idToken) {
    return signInWithBrowserOAuth("google", redirectPath);
  }
  const accessToken = googleResult.accessToken?.token ?? undefined;
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: googleResult.idToken,
    access_token: accessToken,
  });
  if (error) {
    if (isRecoverableNativeError(error.message)) {
      return signInWithBrowserOAuth("google", redirectPath);
    }
    return { error: new Error(error.message) };
  }
  return { error: null, nativeSession: true };
}

async function nativeAppleSignIn(redirectPath: string): Promise<SignInResult> {
  const rawNonce = generateNonce();
  // Apple hashes request.nonce with SHA-256 into the ID token.
  // Passing a pre-hashed value causes "nonce mismatch" with Supabase.
  const result = await withTimeout(
    SocialLogin.login({
      provider: "apple",
      options: { scopes: ["name", "email"], nonce: rawNonce },
    }),
    NATIVE_LOGIN_TIMEOUT_MS,
    "Apple sign-in",
  );
  const appleResult = result.result;
  if (!appleResult?.idToken) {
    return signInWithBrowserOAuth("apple", redirectPath);
  }

  const attempts: Array<{ nonce?: string }> = [{ nonce: rawNonce }, {}];
  let lastError: Error | null = null;
  for (const opts of attempts) {
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: appleResult.idToken,
      nonce: opts.nonce,
    });
    if (!error && data.user) {
      return { error: null, nativeSession: true };
    }
    lastError = error ? new Error(error.message) : lastError;
  }

  console.warn("Native Apple ID token rejected, falling back to browser OAuth", lastError?.message);
  return signInWithBrowserOAuth("apple", redirectPath);
}

export async function signInWithOAuth(
  provider: OAuthProvider,
  redirectPath = "/app/today",
): Promise<SignInResult> {
  storeAuthRedirect(redirectPath);

  if (!Capacitor.isNativePlatform()) {
    const options: { redirectTo: string; scopes?: string } = {
      redirectTo: getAuthCallbackUrl(),
    };
    if (provider === "apple") options.scopes = "name email";
    const { error } = await supabase.auth.signInWithOAuth({ provider, options });
    return { error: error ? new Error(error.message) : null };
  }

  const startedAt = Date.now();
  try {
    await ensureSocialLoginInitialized();
    // App Store Guideline 4.8: Sign in with Apple must be a native equivalent to Google.
    if (provider === "apple") {
      const native = await nativeAppleSignIn(redirectPath);
      if (native.error && !native.cancelled) {
        return signInWithBrowserOAuth("apple", redirectPath);
      }
      return native;
    }
    if (provider === "google") {
      if (USE_NATIVE_SOCIAL_LOGIN) return nativeGoogleSignIn(redirectPath);
      return signInWithBrowserOAuth("google", redirectPath);
    }
    return { error: new Error("Unknown provider") };
  } catch (e) {
    if (isCancelledError(e)) {
      if (Date.now() - startedAt < MIN_HUMAN_CANCEL_MS) {
        return signInWithBrowserOAuth(provider, redirectPath);
      }
      return { error: null, cancelled: true };
    }
    return signInWithBrowserOAuth(provider, redirectPath);
  }
}

export function getEmailRedirectUrl(redirectPath = "/app/today"): string {
  storeAuthRedirect(redirectPath);
  if (Capacitor.isNativePlatform()) {
    return NATIVE_OAUTH_BRIDGE;
  }
  if (
    typeof window !== "undefined" &&
    (window.location.protocol === "capacitor:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname.endsWith(".local"))
  ) {
    return `${PUBLIC_WEB_ORIGIN}/app/auth/callback`;
  }
  return getAppUrl("/app/auth/callback");
}

export function formatOAuthError(provider: OAuthProvider, err: Error): string {
  const msg = err.message || "";
  const name = provider === "google" ? "Google" : "Apple";
  if (msg.toLowerCase().includes("timed out")) return msg;
  if (msg.toLowerCase().includes("audience")) {
    // Backend misconfiguration. Keep the fix in the log, not on a user's screen.
    console.error(
      `${name} provider rejected the ID token audience. Add com.ratioai.ios to the ` +
        "Supabase Apple provider's authorized client IDs.",
      msg,
    );
    return `${name} sign-in is unavailable right now. Please sign in with your email and password.`;
  }
  return `${name} sign-in failed. Try again, or sign in with your email and password.`;
}

export function browserPendingMessage(provider: OAuthProvider): string {
  return `Finish ${provider === "google" ? "Google" : "Apple"} sign-in in the browser window, then you’ll return here automatically.`;
}
