import { NextResponse, connection } from "next/server";
import { db } from "@/lib/db";
import { diagnose } from "@/lib/diagnose";

/** Setup checklist for a fresh deployment. Shows what's configured, never the values. */
export async function GET() {
  await connection();
  const checks: { check: string; ok: boolean; detail?: string }[] = [];
  const env = (k: string) => !!process.env[k];

  checks.push({ check: "DATABASE_URL set", ok: env("DATABASE_URL") });
  checks.push({
    check: "ADMIN_PASSCODE set",
    ok: env("ADMIN_PASSCODE"),
    detail: env("ADMIN_PASSCODE") ? undefined : "Not set, so the host passcode is the default 'lunchbuzz'. Set your own in Vercel.",
  });
  checks.push({
    check: "Supabase Realtime keys set (optional)",
    ok: env("NEXT_PUBLIC_SUPABASE_URL") && env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    detail: "Optional. Without them phones refresh every second instead of instantly.",
  });

  if (env("DATABASE_URL")) {
    try {
      const sql = db();
      await sql`select 1`;
      checks.push({ check: "Database connection", ok: true });
      try {
        const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from questions`;
        const [s] = await sql<{ answer_ms: number }[]>`select answer_ms from app_settings where id = 1`;
        await sql`select 1 from answers limit 1`;
        checks.push({ check: "Tables created (schema.sql)", ok: !!s });
        checks.push({
          check: "Questions in the pool",
          ok: n > 0,
          detail: n > 0 ? `${n} questions` : "Run supabase/seed.sql to add the 30 starter questions.",
        });
      } catch (err) {
        checks.push({ check: "Tables created (schema.sql)", ok: false, detail: diagnose(err) });
      }
    } catch (err) {
      checks.push({ check: "Database connection", ok: false, detail: diagnose(err) });
    }
  }

  const ok = checks.filter((c) => !c.check.includes("optional") && !c.check.startsWith("ADMIN")).every((c) => c.ok);
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
