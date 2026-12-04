# Implementation status

## Phase 1 (Stabilize): complete

The application, database schema, RLS policies, authenticated RPC game engine,
realtime subscriptions, seed data, PWA shell, cron route, and CI workflow are
all in place and audited. The full season loop (create group, join, start
season, claim, attack, defend, score, daily tick) runs clean end-to-end on a
local Supabase stack; every audit finding is fixed or backlogged (none open);
`components/territory-game-v2.tsx` no longer exists as an 859-line monolith —
it is a coordinator plus focused components/hooks, every file under 300 lines.
See `docs/superpowers/audit-findings.md` ("Phase 1 closeout") for the full
criterion-by-criterion evidence.

A local Supabase stack (`supabase start` / `npm run stack:reset`, ports
shifted +1000 per `docs/superpowers/local-stack.md`) plus a three-layer test
suite now back the codebase:

- **Unit** (`npm test`) — pure game-logic and helper tests.
- **DB engine** (`npm run test:db`) — the PostgreSQL RPC functions exercised
  against the local stack, including race conditions, defense/attack timing,
  and security-definer grant checks.
- **Smoke** (`npm run test:smoke`) — one scripted three-player mini-season
  against the local stack.

`npm run typecheck`, `npm run build`, and `npm run lint` all pass clean.

## Phase 2a (Foundation): complete

The data layer is unified: `TerritoryGame` and `GameRuntimeControls` no longer
run two independent `group_snapshot` poll loops against the same
`territory_group` localStorage key — a single `GameDataProvider` drives one
poll loop that both consume, so the turn banner and the map always agree on
the selected league. The stale-operation bug is fixed: `loadSnapshot` now
clears a resolved session instead of leaving a stale question card behind
after a poll. A commissioner-gated `advance_group_day` RPC and its UI control
let the commissioner advance the current local day on demand rather than
waiting on the wall clock. See
`docs/superpowers/specs/2026-08-04-p2a-foundation-design.md` and
`docs/superpowers/plans/2026-08-04-p2a-foundation.md` for the design and task
breakdown.

## Phase 2b + gap-closing wave (2026-08-10): complete

Every incomplete feature surfaced by the 2026-08-10 system review is closed
in code:

- **Broadcast restyle finished.** Loading, toast, auth, league entry, lobby,
  overlays, league picker, question screen (with a visual countdown bar) and
  the result posters all speak the locked Broadcast light language; dead
  legacy classes are gone from `globals.css`.
- **UX papercuts.** Timeouts say "Time's up" instead of reading as wrong
  answers; blocked territory actions explain themselves; the report flow is
  an in-app dialog; the turn banner auto-clears; tab refocus refreshes the
  data layer; a twilight-decay banner warns before and during the final-days
  garrison decay.
- **Login unstick.** An auth watchdog breaks the cross-tab `getSession`
  stall, and the league-entry screen waits for the first `get_my_groups`
  read instead of flashing at (or stranding) players who have leagues.
- **League options + timezone.** The create form exposes season length
  (7–60; the table constraint now matches), opening mode, board scope,
  difficulty and a validated timezone that `create_group_v2` finally writes.
- **Game-day counter.** `groups.day_offset` + offset-aware
  `group_local_date` let `advance_group_day(p_group_id, p_days)` fast-forward
  whole days — scoring, action refresh, fortify windows and season end move
  together. Verified against a scratch Postgres 16: five taps produced five
  scored days.
- **Engine fixes.** Region bonus scoped to the season's territories (lower48
  Pacific is completable); exhaustion fallback prefers the closest tier;
  `create_group` v1's stale grant revoked (audit-tested); quarantine gained a
  service-role `reactivate_question` undo.
- **PWA + push.** The service worker and manifest actually load now; opt-in
  web-push defense alerts ship end to end (subscription table under RLS,
  server-verified send route, sw handlers) behind VAPID env keys.
- **Question bank v2.** The single-subject starter bank is deactivated in
  favor of 550 hand-written `starter_seed_v2` questions — 11 per state with
  distinct subjects and sport codes that match the engine's `SPORTS` filter.
- **Infra.** CI gained an `engine` job that boots the Supabase CLI stack and
  runs the DB + smoke suites on every push/PR; `test-signup` CORS is scoped
  by an `ALLOWED_ORIGINS` secret; the `db reset` seed WARN is gone.

Balance ruling recorded: defense has never consumed an action in the current
engine — the playtest confusion was the test-mode turn model — so the fix is
legibility (the dock and turn banner now say defending is free), not an
economy change.

## Production readiness (2026-12-04): complete in code

The game was playtest-only: every league was a turn-based test league, signup
went through an invite-gated edge function, and a commissioner could
fast-forward anyone's season. That is closed:

- **Real leagues by default.** `create_group_v2` is called with
  `p_test_mode: false`; playtest tools exist only behind
  `NEXT_PUBLIC_PLAYTEST_TOOLS=1`, and `advance_group_day` refuses real leagues
  server-side.
- **Real accounts.** Self-serve signup, email confirmation handling, password
  reset, readable auth errors. `test-signup` is deleted.
- **Invite links.** `/?join=CODE` survives signup and auto-joins the league;
  the lobby shares it through the native share sheet.
- **A season has an end.** Final standings screen, and `reopen_league` lets
  the commissioner run a rematch with the same people.
- **No cron dependency.** `group_snapshot` settles a turned day or an overdue
  season end when a player opens the league.
- **Fairer trivia.** Every multiple-choice question has four options; the
  clock is 15s/25s by format; a player never sees the same question twice in
  a season and league-unseen questions are preferred; report refunds are
  capped at three a day; the sport-diversity bonus counts the right window.
- **Mobile UI.** The floating log-out/alerts/report buttons that covered the
  header and timer are gone, replaced by a menu behind the league name and an
  in-flow report link. Toasts show on every screen. A player overrun before
  their opening question is no longer stuck; a landless player is told the
  whole map is open. Result screens name what happened ("State lost", "Line
  held") instead of "Operation failed".
- **Platform.** Terms, privacy, error and 404 pages; security headers;
  `/api/health`; committed lockfile with `npm ci` in CI; Supabase CLI pinned;
  two unused map dependencies (and their one high-severity advisory) removed.

Verified on a local Supabase stack: 44 unit tests, 48 DB engine tests and the
smoke season pass; typecheck, lint and build are clean; a scripted two-phone
browser run covers signup → invite link → lobby → opening → claim → attack →
defense → season end → rematch.

## Production deployment: owner action

Nothing has been deployed from this work: the hosted project and Vercel need
credentials only the owner holds. `docs/LAUNCH.md` is the runbook — GitHub
secrets and the deploy workflow, Supabase Auth URL/SMTP settings, Vercel
environment variables, and a two-phone smoke test.
