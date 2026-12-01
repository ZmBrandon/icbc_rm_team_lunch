import "server-only";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { GameError } from "./game";
import { diagnose } from "./diagnose";

/** Wraps a route handler so thrown errors become JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof GameError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      }
      if (err instanceof z.ZodError) {
        const msg = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
        return NextResponse.json({ error: msg, code: "invalid" }, { status: 400 });
      }
      console.error(err);
      return NextResponse.json({ error: `Server problem: ${diagnose(err)}`, code: "server" }, { status: 500 });
    }
  };
}

export function unauthorized() {
  return NextResponse.json({ error: "Host passcode required.", code: "unauthorized" }, { status: 401 });
}

export function playerToken(req: Request): string | null {
  return req.headers.get("x-player-token");
}
