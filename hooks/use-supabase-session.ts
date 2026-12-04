"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export function useSupabaseSession(): { session: Session | null; authReady: boolean; recovery: boolean; endRecovery: () => void } {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // True while a player is finishing a password reset: the emailed link signs
  // them in, and the app must ask for the new password before showing the map.
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      // The reset email links back with ?reset=1; some browsers deliver the
      // session without the PASSWORD_RECOVERY event, so the marker counts too.
      if (data.session && new URLSearchParams(window.location.search).get("reset") === "1") setRecovery(true);
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
      setSession(next);
      setAuthReady(true);
    });
    // getSession() can stall indefinitely when another tab of the same origin
    // holds auth-js's navigator.locks web lock (the "stuck on Enter the map /
    // endless loading" window states). If neither the initial read nor an
    // auth event has resolved shortly, unblock the UI as signed-out; the auth
    // listener still corrects the state the moment the lock frees up.
    const watchdog = window.setTimeout(() => {
      if (mounted) setAuthReady(true);
    }, 4000);
    return () => {
      mounted = false;
      window.clearTimeout(watchdog);
      data.subscription.unsubscribe();
    };
  }, []);

  const endRecovery = () => {
    setRecovery(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("reset");
    url.searchParams.delete("code");
    window.history.replaceState(null, "", url.pathname + url.search);
  };

  return { session, authReady, recovery, endRecovery };
}
