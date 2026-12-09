import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { consumeAuthRedirect, routeAfterSignIn } from "@/lib/auth";
import { syncUserDataBeforeRouting } from "@/lib/userSync";

/**
 * Web OAuth / magic-link landing page.
 * Native iOS completes PKCE in AuthDeepLink instead of this route.
 */
const AuthCallback = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState("Signing you in…");
  const doneRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get("code");
    const authError = params.get("error_description") || params.get("error");

    const finish = async (userId: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setMessage("Restoring your data…");
      const result = await syncUserDataBeforeRouting(userId);
      const next = routeAfterSignIn(result, consumeAuthRedirect());
      navigate(
        next ?? "/app/signin",
        next
          ? { replace: true }
          : {
              replace: true,
              state: { error: "We couldn't load your saved account. Check your connection and try again." },
            },
      );
    };

    const fail = (reason: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      navigate("/app/signin", {
        replace: true,
        state: { error: reason },
      });
    };

    if (authError) {
      fail(authError);
      return;
    }

    let hardTimeout: number | undefined;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION")) {
        finish(session.user.id);
      }
    });

    const run = async () => {
      const { data: initial } = await supabase.auth.getSession();
      if (initial.session?.user) {
        finish(initial.session.user.id);
        return;
      }

      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (data.session?.user) {
          finish(data.session.user.id);
          return;
        }
        if (error) {
          const { data: retry } = await supabase.auth.getSession();
          if (retry.session?.user) {
            finish(retry.session.user.id);
            return;
          }
          fail(error.message || "Sign-in failed. Try again.");
          return;
        }
      }

      hardTimeout = window.setTimeout(async () => {
        if (doneRef.current) return;
        setMessage("Still working…");
        const { data: last } = await supabase.auth.getSession();
        if (last.session?.user) {
          finish(last.session.user.id);
        } else {
          fail("Sign-in timed out. Try again.");
        }
      }, 8000);
    };

    void run();

    return () => {
      sub.subscription.unsubscribe();
      if (hardTimeout) clearTimeout(hardTimeout);
    };
    // Intentionally once per mount — re-running on search changes caused reload loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3">
      <div className="w-6 h-6 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
};

export default AuthCallback;
