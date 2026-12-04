"use client";

import extra from "@/components/production.module.css";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={extra.errorPage}>
      <div>
        <h1>That play broke down.</h1>
        <p>Something went wrong on this screen. Your league and moves are safe on the server.</p>
        <button type="button" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
