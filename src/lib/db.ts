import "server-only";
import postgres from "postgres";

// One pool per server instance. On Vercel use Supabase's *transaction pooler*
// connection string (port 6543) so many short-lived functions share connections.
const globalForDb = globalThis as unknown as { __lunchBuzzSql?: postgres.Sql };

export function db(): postgres.Sql {
  if (!globalForDb.__lunchBuzzSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See README.md → Setup.");
    globalForDb.__lunchBuzzSql = postgres(url, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require",
    });
  }
  return globalForDb.__lunchBuzzSql;
}

export type Tx = postgres.TransactionSql | postgres.Sql;
