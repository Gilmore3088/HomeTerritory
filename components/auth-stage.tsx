"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PATHS } from "@/lib/game-constants";
import { pendingInvite } from "@/lib/invite";
import { authErrorCopy } from "@/lib/ux-copy";
import styles from "./territory-game-v2.module.css";
import extra from "./production.module.css";

const supabase = createClient();

type Mode = "signin" | "signup" | "forgot";

export default function AuthStage({ notify }: { notify: (text: string, error?: boolean) => void }) {
  // An invite link lands here signed-out; a new player is far more likely
  // than a returning one, so open on account creation.
  const [invited] = useState(() => (typeof window === "undefined" ? null : pendingInvite()));
  const [mode, setMode] = useState<Mode>(invited ? "signup" : "signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setNotice(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const address = email.trim().toLowerCase();

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email: address, password });
      setBusy(false);
      if (error) notify(authErrorCopy(error.message), true);
      return;
    }

    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/?reset=1`,
      });
      setBusy(false);
      if (error) notify(authErrorCopy(error.message), true);
      // The same line whether or not the address has an account, so this
      // form cannot be used to find out who plays.
      else setNotice("If that address has an account, a reset link is on its way. Open it on this device.");
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: address,
      password,
      options: {
        data: { display_name: displayName.trim() },
        emailRedirectTo: window.location.origin,
      },
    });
    setBusy(false);
    if (error) {
      notify(authErrorCopy(error.message), true);
      return;
    }
    // With email confirmation on, Supabase answers a duplicate address with
    // a user that has no identities instead of an error.
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      notify("An account with that email already exists. Sign in instead.", true);
      switchMode("signin");
      return;
    }
    if (!data.session) {
      setNotice("Check your email for a confirmation link, then come back and sign in.");
      setMode("signin");
    }
  }

  const title = mode === "signin" ? "Enter the map" : mode === "signup" ? "Create account" : "Send reset link";

  return (
    <main className={styles.authPage}>
      <div className={styles.authBackdrop} aria-hidden="true">
        <svg viewBox="0 0 1030 620">
          {Object.entries(PATHS).map(([code, path]) => (
            <path key={code} d={path} fill={code === "TX" ? "#E0332F" : "#E7E3D8"} stroke="#C8C2B2" strokeWidth="1" />
          ))}
        </svg>
      </div>
      <section className={styles.authHero}>
        <div className={styles.logoMark}>T</div>
        <div className={styles.kicker}>SPORTS TRIVIA · TERRITORY WAR</div>
        <h1>Know the game.<br />Own the map.</h1>
        <p>Claim states, defend borders and settle which friend actually knows sports.</p>
      </section>
      <section className={styles.authPanel}>
        {invited && <div className={extra.inviteBanner}><strong>You&rsquo;re invited.</strong> Create an account or sign in and you&rsquo;ll join the league automatically.</div>}
        {mode !== "forgot" && (
          <div className={styles.segmented}>
            <button type="button" className={mode === "signin" ? styles.segmentActive : ""} onClick={() => switchMode("signin")}>Sign in</button>
            <button type="button" className={mode === "signup" ? styles.segmentActive : ""} onClick={() => switchMode("signup")}>Create account</button>
          </div>
        )}
        <form onSubmit={submit} className={styles.form}>
          {mode === "forgot" && <p className={extra.formLede}>Enter the email you signed up with and we&rsquo;ll send a link to choose a new password.</p>}
          {mode === "signup" && (
            <label><span>Display name</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="nickname" minLength={2} maxLength={24} placeholder="What your friends call you" required /></label>
          )}
          <label><span>Email</span><input type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
          {mode !== "forgot" && (
            <label><span>Password</span><input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} placeholder={mode === "signup" ? "At least 8 characters" : undefined} required /></label>
          )}
          {notice && <div className={styles.confirmNote} role="status">{notice}</div>}
          <button className={styles.primaryButton} disabled={busy}>{busy ? "Working…" : title}</button>
        </form>
        <div className={extra.authLinks}>
          {mode === "signin" && <button type="button" className={styles.textButton} onClick={() => switchMode("forgot")}>Forgot password?</button>}
          {mode === "forgot" && <button type="button" className={styles.textButton} onClick={() => switchMode("signin")}>Back to sign in</button>}
          {mode === "signup" && <span className={extra.legalNote}>By creating an account you agree to the <Link href="/terms">terms</Link> and <Link href="/privacy">privacy notice</Link>.</span>}
        </div>
      </section>
    </main>
  );
}

/** Shown after a reset link signs the player in: choose the new password. */
export function NewPasswordStage({ onDone, notify }: { onDone: () => void; notify: (text: string, error?: boolean) => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      notify(authErrorCopy(error.message), true);
      return;
    }
    notify("Password updated.");
    onDone();
  }

  return (
    <main className={styles.entryPage}>
      <section className={styles.entryPanel}>
        <div className={styles.logoLine}><div className={styles.logoMarkSmall}>T</div><strong>Territory</strong></div>
        <h1>Choose a new password.</h1>
        <form onSubmit={submit} className={styles.form}>
          <label><span>New password</span><input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" placeholder="At least 8 characters" required autoFocus /></label>
          <button className={styles.primaryButton} disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        </form>
        <button type="button" className={styles.textButton} onClick={onDone}>Skip for now</button>
      </section>
    </main>
  );
}
