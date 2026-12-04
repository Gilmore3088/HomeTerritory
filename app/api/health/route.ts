import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Deployment check: reports which required settings are present (never their
 * values) and whether the database answers. Safe to expose; used by the
 * launch runbook and by uptime monitors.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const config = {
    supabaseUrl: Boolean(url),
    publishableKey: Boolean(key),
    secretKey: Boolean(process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY),
    cronSecret: Boolean(process.env.CRON_SECRET),
    push: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
  };

  let database = false;
  if (url && key) {
    try {
      // The auth health endpoint needs only the publishable key and proves the
      // project is reachable and awake.
      const response = await fetch(`${url}/auth/v1/health`, {
        headers: { apikey: key },
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      database = response.ok;
    } catch {
      database = false;
    }
  }

  const ok = config.supabaseUrl && config.publishableKey && config.secretKey && config.cronSecret && database;
  return NextResponse.json({ ok, config, database }, { status: ok ? 200 : 503 });
}
