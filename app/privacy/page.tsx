import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/flags";
import extra from "@/components/production.module.css";

export const metadata: Metadata = { title: "Privacy · Territory" };

export default function PrivacyPage() {
  return (
    <main className={extra.legalPage}>
      <article>
        <Link href="/">← Back to Territory</Link>
        <h1>Privacy notice</h1>
        <p>Territory is a private sports trivia game played between friends. This page says what the game stores and why.</p>
        <h2>What we store</h2>
        <ul>
          <li><strong>Your account:</strong> the email address and password you sign up with (the password is stored only as a secure hash) and the display name you choose.</li>
          <li><strong>Your play:</strong> the leagues you join, the states you hold, your answers to trivia questions, your scores and the activity feed entries your moves create.</li>
          <li><strong>Notifications:</strong> if you turn on alerts, the push subscription your browser issues, so we can tell you when a state of yours is attacked.</li>
        </ul>
        <h2>Who can see it</h2>
        <p>Your display name, map, scores and activity are visible to the other members of leagues you join. Your email address is not shown to other players. We do not sell personal data or show advertising.</p>
        <h2>Where it lives</h2>
        <p>Data is stored with our hosting providers, Supabase (database and sign-in) and Vercel (the website), which process it on our behalf.</p>
        <h2>Cookies and device storage</h2>
        <p>The game uses cookies and local storage only to keep you signed in and to remember which league you last opened. There is no advertising or cross-site tracking.</p>
        <h2>Deleting your data</h2>
        <p>You can ask for your account and everything attached to it to be deleted at any time{SUPPORT_EMAIL ? <> by writing to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></> : " by contacting the person who runs this copy of the game"}. Turning off alerts in the game removes the push subscription from this device.</p>
        <h2>Children</h2>
        <p>Territory is not intended for children under 13.</p>
      </article>
    </main>
  );
}
