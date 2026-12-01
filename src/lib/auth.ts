import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ADMIN_COOKIE = "lb_admin";

function passcode(): string {
  return process.env.ADMIN_PASSCODE || "lunchbuzz";
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function adminCookieValue(): string {
  return sha256(`lunch-buzz-admin:${passcode()}`);
}

export function checkPasscode(input: string): boolean {
  const a = Buffer.from(sha256(input));
  const b = Buffer.from(sha256(passcode()));
  return timingSafeEqual(a, b);
}

export function isAdmin(req: NextRequest): boolean {
  return req.cookies.get(ADMIN_COOKIE)?.value === adminCookieValue();
}

export function newPlayerToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: sha256(token) };
}
