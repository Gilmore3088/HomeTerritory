import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/flags";
import extra from "@/components/production.module.css";

export const metadata: Metadata = { title: "Terms · Territory" };

export default function TermsPage() {
  return (
    <main className={extra.legalPage}>
      <article>
        <Link href="/">← Back to Territory</Link>
        <h1>Terms of play</h1>
        <p>Territory is a free game for private groups of friends. By creating an account you agree to the following.</p>
        <h2>Play fair</h2>
        <ul>
          <li>One account per person. Do not play on someone else&rsquo;s account.</li>
          <li>Answer from what you know. Looking answers up spoils the game for your league.</li>
          <li>Use &ldquo;Report question&rdquo; for questions that are wrong or unclear, not to skip ones you do not know.</li>
          <li>Keep league and display names civil.</li>
        </ul>
        <h2>The game may change</h2>
        <p>Rules, scoring and questions are still being tuned. We may change them, correct results affected by a faulty question, or remove accounts that abuse the game.</p>
        <h2>No warranty</h2>
        <p>The game is provided as is, with no guarantee of availability. It involves no money, prizes or wagering.</p>
        <h2>Trivia content</h2>
        <p>Team, league and player names appear only to identify the subject of a question. Territory is not affiliated with or endorsed by any league, team or player.</p>
        {SUPPORT_EMAIL && <><h2>Contact</h2><p><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p></>}
      </article>
    </main>
  );
}
