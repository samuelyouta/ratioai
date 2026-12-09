import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2, Mail, CheckCircle, LogIn } from "lucide-react";
import { Browser } from "@capacitor/browser";
import { supabase } from "@/integrations/supabase/client";
import {
  signInWithOAuth,
  getEmailRedirectUrl,
  formatOAuthError,
  browserPendingMessage,
  consumeAuthRedirect,
  passwordSignInError,
  routeAfterSignIn,
} from "@/lib/auth";
import { syncUserDataBeforeRouting } from "@/lib/userSync";
import { translate, useT } from "@/i18n";

/**
 * Sign-in gate shown after onboarding completes and before the paywall / app.
 * Three options: Apple, Google, Email (magic link).
 */
const SignIn = () => {
  const navigate = useNavigate();
  const { t, rich } = useT();
  const location = useLocation();
  const from = (location.state as { from?: string; error?: string } | null)?.from || "/app/today";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"apple" | "google" | "email" | "password" | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(
    (location.state as { error?: string } | null)?.error ?? null,
  );
  const hasPassword = password.length > 0;

  useEffect(() => {
    if ((location.state as { error?: string } | null)?.error) {
      navigate(location.pathname, { replace: true, state: { from } });
    }
  }, [from, location.pathname, location.state, navigate]);

  /**
   * If the in-app browser closes without handing a session back (the iPad
   * failure App Review hit), say so and offer a way forward instead of just
   * dropping the user back on this screen with no explanation.
   */
  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    let handle: { remove: () => Promise<void> } | undefined;

    void Browser.addListener("browserFinished", () => {
      window.setTimeout(async () => {
        if (cancelled) return;
        const { data } = await supabase.auth.getSession();
        if (data.session?.user || cancelled) return;
        setPending(null);
        setErr(translate("auth.incomplete"));
      }, 1_500);
    }).then((h) => {
      handle = h;
    });

    return () => {
      cancelled = true;
      void handle?.remove();
    };
  }, [pending]);

  const finishNativeSession = async () => {
    const { data: userResult } = await supabase.auth.getUser();
    const user = userResult.user ?? (await supabase.auth.getSession()).data.session?.user;
    if (!user) {
      setErr(t("auth.noAccount"));
      return;
    }
    const result = await syncUserDataBeforeRouting(user.id);
    const next = routeAfterSignIn(result, consumeAuthRedirect(from));
    if (!next) {
      setErr(t("auth.restoreFailed"));
      return;
    }
    navigate(next, { replace: true });
  };

  const handleOAuth = async (provider: "google" | "apple") => {
    setErr(null);
    setPending(null);
    setBusy(provider);
    try {
      const { error, cancelled, nativeSession, browserPending } = await signInWithOAuth(provider, from);
      if (cancelled) {
        setErr(t("auth.cancelled", { provider: provider === "apple" ? "Apple" : "Google" }));
        return;
      }
      if (error) {
        setErr(formatOAuthError(provider, error));
        return;
      }
      if (browserPending) {
        setPending(browserPendingMessage(provider));
        return;
      }
      if (nativeSession) {
        await finishNativeSession();
      }
    } catch (e) {
      console.error(e);
      setErr(t("auth.failed"));
    } finally {
      setBusy(null);
    }
  };

  
  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErr(t("auth.validEmail"));
      return;
    }
    if (!password) {
      setErr(t("auth.enterPassword"));
      return;
    }
    setBusy("password");
    const { data, error } = await supabase.auth.signInWithPassword({
      email: trimmed,
      password,
    });
    setBusy(null);
    if (error || !data.user) {
      setErr(passwordSignInError(error?.message));
      return;
    }
    const result = await syncUserDataBeforeRouting(data.user.id);
    const next = routeAfterSignIn(result, consumeAuthRedirect(from));
    if (!next) {
      setErr(t("auth.restoreFailed"));
      return;
    }
    navigate(next, { replace: true });
  };

  /** A typed password means "sign me in", not "email me a link". */
  const handleEmailFormSubmit = (e: React.FormEvent) => {
    if (hasPassword) return void handlePasswordSignIn(e);
    return void handleEmail(e);
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErr(t("auth.validEmail"));
      return;
    }
    setBusy("email");
    const { error } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: {
        emailRedirectTo: getEmailRedirectUrl(from),
        shouldCreateUser: true,
      },
    });
    setBusy(null);
    if (error) {
      setErr(t("auth.linkFail"));
      return;
    }
    setSent(true);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="safe-top-sticky">
        <div className="h-1 w-full bg-muted">
          <div className="h-full w-full gradient-glow" />
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 180, damping: 24 }}
          className="w-full max-w-sm"
        >
          <p className="text-[10px] uppercase tracking-[0.25em] text-primary mb-3 text-center">
            {t("auth.lastStep")}
          </p>
          <h1 className="text-3xl font-bold text-foreground text-center leading-tight">
            {t("auth.savePlan")}
          </h1>
          <p className="text-sm text-muted-foreground text-center mt-3 leading-relaxed">
            {t("auth.create")}
          </p>

          <div className="mt-8 space-y-3">
            {/* Apple */}
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={() => handleOAuth("apple")}
              disabled={busy !== null}
              className="w-full flex items-center justify-center gap-3 bg-foreground text-background rounded-xl px-4 py-3.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {busy === "apple" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 384 512" fill="currentColor" aria-hidden="true">
                  <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zM236.5 105.8c22.2-26.4 20.2-50.4 19.6-59.1-19.7 1.1-42.5 13.4-55.5 28.5-14.3 16.2-22.7 36.2-20.9 58.7 21.3 1.6 40.7-9.4 56.8-28.1z"/>
                </svg>
              )}
              {t("auth.apple")}
            </motion.button>

            {/* Google */}
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={() => handleOAuth("google")}
              disabled={busy !== null}
              className="w-full flex items-center justify-center gap-3 bg-card border border-border rounded-xl px-4 py-3.5 text-sm font-semibold text-foreground hover:border-primary/60 transition-colors disabled:opacity-60"
            >
              {busy === "google" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.1 29.3 35 24 35c-6.1 0-11-4.9-11-11s4.9-11 11-11c2.8 0 5.4 1 7.4 2.8l5.7-5.7C33.6 6.1 29 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c2.8 0 5.4 1 7.4 2.8l5.7-5.7C33.6 6.1 29 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                  <path fill="#4CAF50" d="M24 44c5 0 9.5-1.9 12.9-5l-6-5.1C29 35.5 26.6 36 24 36c-5.3 0-9.7-3.4-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.4 5.8l6 5.1c4.2-3.9 6.6-9.6 6.6-15.4 0-1.3-.1-2.4-.4-3z"/>
                </svg>
              )}
              {t("auth.google")}
            </motion.button>

            {/* Divider */}
            <div className="flex items-center gap-3 py-2">
              <div className="flex-1 h-px bg-border" />
              <span className="text-[10px] uppercase tracking-widest text-muted-foreground">{t("auth.or")}</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            {/* Email */}
            {sent ? (
              <div className="flex items-center justify-center gap-2 bg-primary/10 border border-primary/30 rounded-xl px-4 py-3.5 text-sm text-foreground">
                <CheckCircle className="w-4 h-4 text-primary" />
                {t("auth.inbox")}
              </div>
            ) : (
              <form onSubmit={handleEmailFormSubmit} className="space-y-2">
                <input
                  type="email"
                  placeholder="you@email.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (err) setErr(null);
                  }}
                  className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-colors"
                  maxLength={255}
                />
                <input
                  type="password"
                  placeholder={t("auth.password")}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (err) setErr(null);
                  }}
                  className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-colors"
                  autoComplete="current-password"
                />

                {/* Whichever action matches what was typed is the primary one,
                    so entering a password never sends an unwanted email link. */}
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground rounded-xl px-4 py-3.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  {busy === "email" || busy === "password" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : hasPassword ? (
                    <LogIn className="w-4 h-4" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  {hasPassword ? t("auth.signIn") : t("auth.sendLink")}
                </button>
                {!hasPassword && (
                  <p className="text-[11px] text-muted-foreground text-center leading-relaxed pt-1">
                    {t("auth.havePassword")}
                  </p>
                )}
              </form>
            )}

            {pending && (
              <p className="text-primary text-xs text-center pt-1 leading-relaxed">{pending}</p>
            )}
            {err && <p className="text-destructive text-xs text-center pt-1">{err}</p>}
          </div>

          <p className="mt-8 text-[11px] text-muted-foreground text-center leading-relaxed">
            {rich("auth.agree", {
              terms: <a href="/terms" className="underline hover:text-primary">{t("auth.termsLink")}</a>,
              privacy: <a href="/privacy" className="underline hover:text-primary">{t("auth.privacyLink")}</a>,
            })}
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default SignIn;
