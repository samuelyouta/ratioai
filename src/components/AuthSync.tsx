import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { registerCloudSyncListener } from "@/lib/cloudSyncTrigger";
import { scheduleCloudPush, syncUserData } from "@/lib/userSync";
import { trackSignIn, trackSignOut } from "@/lib/adEvents";
import { identifyUser, resetMixpanel, trackEvent } from "@/lib/mixpanel";

/**
 * Keeps authenticated users' local profile + meals in sync with cloud tables.
 * Runs on sign-in and when an existing session is restored.
 */
const AuthSync = () => {
  useEffect(() => {
    let active = true;

    const runSync = async (userId: string) => {
      if (!active) return;
      await syncUserData(userId);
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        runSync(session.user.id);
        enrollNurture(session.user.id);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        session?.user &&
        (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED")
      ) {
        runSync(session.user.id);
      }
      if (session?.user && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        enrollNurture(session.user.id);
      }
      if (session?.user && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        identifyUser(session.user.id);
      }
      if (session?.user && event === "SIGNED_IN") {
        trackSignIn(session.user);
        trackEvent("Signed In", { provider: session.user.app_metadata?.provider ?? "email" });
      }
      if (event === "SIGNED_OUT") {
        trackSignOut();
        resetMixpanel();
      }
    });

    const unregister = registerCloudSyncListener(() => scheduleCloudPush());

    // Pick up meals logged on another device when the app comes back to the foreground.
    let lastResync = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastResync < 60_000) return;
      lastResync = Date.now();
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) runSync(session.user.id);
      });
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
      unregister();
    };
  }, []);

  return null;
};

/** Saves the address, records that the app is still installed, and sends the welcome once. */
function enrollNurture(userId: string) {
  const key = `ratioai-nurture-ping:${userId}`;
  try {
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 6 * 60 * 60 * 1000) return;
  } catch {
    // Private mode can block storage. The server still sends the welcome once.
  }
  void supabase.functions.invoke("send-welcome-email", { body: {} }).then(({ data, error }) => {
    const skipped = (data as { skipped?: string } | null)?.skipped;
    const sent = (data as { success?: boolean } | null)?.success;
    if (error || (!sent && skipped !== "already-enrolled" && skipped !== "reviewer")) return;
    try {
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // The server record is what prevents a second welcome.
    }
  });
}

export default AuthSync;
