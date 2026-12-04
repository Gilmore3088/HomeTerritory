# Launch runbook

Everything in the repository is ready to ship. What is left needs credentials
only the owner holds. Work top to bottom; each step says how to tell it worked.

## 1. Database (about 5 minutes)

1. GitHub → **Settings → Secrets and variables → Actions**: add
   `SUPABASE_ACCESS_TOKEN` (a Supabase personal access token) and
   `SUPABASE_DB_PASSWORD` (the project's database password).
2. **Actions → Deploy Supabase database → Run workflow** on `main` (after this
   branch is merged). It dry-runs, applies every pending migration in order,
   and prints the migration list.
3. Worked if: the final step lists `20261204100000` in both the local and
   remote columns.

The migrations are additive and were applied clean, in order, to a fresh local
stack. `20261204100000_production_mode.sql` asserts on its way out that every
active multiple-choice question has at least four options, so a partial apply
fails loudly instead of shipping two-option questions.

## 2. Supabase Auth settings

In the Supabase dashboard for project `gduvdnpxgdniogmxxlmg`:

| Setting | Value |
| --- | --- |
| Authentication → URL Configuration → Site URL | the production URL, e.g. `https://your-domain` |
| …→ Redirect URLs | `https://your-domain/**` (plus any Vercel preview pattern you use) |
| Authentication → Sign In / Providers → Email → Minimum password length | 8 |
| …→ Confirm email | **On**, once custom SMTP is set (see below) |
| Authentication → Emails → SMTP Settings | a real provider (Resend, Postmark, SES…) |

Why SMTP matters: the app has real self-serve signup and "Forgot password?"
now. Supabase's built-in mailer is rate-limited to a handful of messages an
hour and is meant for development only. Until SMTP is set up, the workable
stop-gap for a friends-only launch is to turn **Confirm email off** — signup
then signs players straight in — and accept that password reset emails may be
throttled.

Also delete the old invite-gated signup function, which the app no longer
calls: **Edge Functions → `test-signup` → Delete** (and remove its
`TEST_INVITE_CODE` / `ALLOWED_ORIGINS` secrets).

## 3. Vercel

1. Import the repository and set these environment variables for Production:

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://gduvdnpxgdniogmxxlmg.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Settings → API Keys → publishable |
   | `SUPABASE_SECRET_KEY` | Supabase → Settings → API Keys → secret (server only) |
   | `CRON_SECRET` | a long random string (`openssl rand -hex 32`) |
   | `NEXT_PUBLIC_SITE_URL` | the production URL |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | a contact address shown on the terms and privacy pages |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional; `npx web-push generate-vapid-keys` |

   Leave `NEXT_PUBLIC_PLAYTEST_TOOLS` **unset** in production. Setting it to
   `1` (previews, local) brings back the playtest league option, the
   fast-forward button and the action refill.
2. Deploy. `vercel.json` schedules `/api/cron/tick` daily at 08:05 UTC.
3. Worked if: `https://your-domain/api/health` returns `{"ok":true,…}` with
   every `config` flag true (push may be false if you skipped VAPID).

The cron is a safety net, not a dependency: scoring and season end also run
the moment any player opens a league after the day turns.

## 4. Smoke test on two phones

1. Phone A: create an account, create a league, tap **Share invite link**.
2. Phone B: open the link, create an account — it lands in the lobby without
   typing a code.
3. Both pick a home state; A starts the season.
4. Each answers the opening question, B claims a neighbour, A attacks it, B
   gets the defense prompt (and a push alert if VAPID is set and B opted in).
5. Add to Home Screen on both and confirm the app opens full-screen.

## 5. After launch

- Watch **Supabase → Table editor → `question_reports`**. Three separate
  players reporting a question quarantines it automatically; restore one with
  the service-role `reactivate_question` RPC.
- Account deletion is handled by request to the support address (delete the
  user under **Authentication → Users**; their rows cascade). Self-serve
  deletion is on the backlog.
- Rollback: Vercel → Deployments → promote the previous deployment. The
  migrations are backwards compatible with the previous client.
