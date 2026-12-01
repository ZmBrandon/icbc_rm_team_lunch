import "server-only";

/**
 * Turns a server error into a plain-English setup hint (never includes secrets),
 * so "something went wrong" on a fresh deployment says what to fix.
 */
export function diagnose(err: unknown): string {
  const e = err as { code?: string; message?: string; errno?: string } | undefined;
  const code = e?.code ?? e?.errno ?? "";
  const msg = String(e?.message ?? err ?? "");

  if (/DATABASE_URL is not set/.test(msg)) {
    return "DATABASE_URL is not set. Add it in Vercel → Settings → Environment Variables, then Redeploy.";
  }
  if (code === "42P01") {
    return "The database tables don't exist yet. Run supabase/schema.sql and supabase/seed.sql in the Supabase SQL Editor.";
  }
  if (code === "42703" || code === "23514") {
    return "The database is on an older version. Run supabase/schema.sql again in the Supabase SQL Editor.";
  }
  if (code === "28P01" || /password authentication failed/i.test(msg)) {
    return "Database password is wrong. In DATABASE_URL replace [YOUR-PASSWORD] with your Supabase database password (no brackets). If the password has symbols like @ # / ? %, reset it in Supabase to letters and numbers only.";
  }
  if (/tenant or user not found/i.test(msg)) {
    return "DATABASE_URL user is wrong. Copy the 'Transaction pooler' string from Supabase → Connect; the user looks like postgres.<project-ref>.";
  }
  if (/invalid url|ERR_INVALID_URL|URIError/i.test(msg + code)) {
    return "DATABASE_URL isn't a valid URL. If your password has symbols like @ # / ? %, reset it in Supabase to letters and numbers only.";
  }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|CONNECT_TIMEOUT|ECONNRESET/.test(code + msg)) {
    return "Can't reach the database. Check the host and port in DATABASE_URL (Transaction pooler, port 6543) and that the Supabase project isn't paused.";
  }
  if (/self[- ]signed|certificate/i.test(msg)) {
    return "SSL problem connecting to the database. Use the Supabase pooler connection string.";
  }
  return `Unexpected server error${code ? ` (${code})` : ""}. Open /api/health for details.`;
}
