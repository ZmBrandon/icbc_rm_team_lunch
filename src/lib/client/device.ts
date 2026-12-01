"use client";

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: ignore */
  }
}

/** A random id that stays on this phone, used to recognise question authors. */
export function getDeviceId(): string {
  let id = safeGet("lb_device");
  if (!id) {
    id = crypto.randomUUID();
    safeSet("lb_device", id);
  }
  return id;
}

export interface Session {
  playerId: string;
  token: string;
  name: string;
}

export function loadSession(): Session | null {
  const raw = safeGet("lb_session");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null) {
  safeSet("lb_session", s ? JSON.stringify(s) : null);
}

export function loadName(): string {
  return safeGet("lb_name") ?? "";
}
export function saveName(name: string) {
  safeSet("lb_name", name);
}
