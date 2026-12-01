"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PublicState } from "@/lib/types";
import { api } from "./api";

let supabase: SupabaseClient | null | undefined;
function realtimeClient(): SupabaseClient | null {
  if (supabase !== undefined) return supabase;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  supabase = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return supabase;
}

/**
 * Keeps the game state fresh. Supabase Realtime pokes us when anything changes;
 * polling is the safety net (and the only mechanism when Realtime isn't configured).
 */
export function useGameState(token: string | null) {
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0); // serverNow - Date.now()
  const inFlight = useRef(false);
  const again = useRef(false);
  const [rtConnected, setRtConnected] = useState(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        again.current = false;
        try {
          const t0 = Date.now();
          const s = await api<PublicState>("/api/state", { token });
          const t1 = Date.now();
          setOffset(s.serverNow - (t0 + t1) / 2);
          setState(s);
          setError(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } while (again.current);
    } finally {
      inFlight.current = false;
    }
  }, [token]);

  // Realtime pokes
  useEffect(() => {
    const client = realtimeClient();
    if (!client) return;
    const channel = client
      .channel("game-signals")
      .on("postgres_changes", { event: "*", schema: "public", table: "game_signals" }, () => void refresh())
      .subscribe((status) => setRtConnected(status === "SUBSCRIBED"));
    return () => {
      void client.removeChannel(channel);
    };
  }, [refresh]);

  // Polling + wake up when the tab becomes visible again
  useEffect(() => {
    void refresh();
    const ms = rtConnected ? 3000 : 1000;
    const id = setInterval(() => void refresh(), ms);
    const onVis = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, rtConnected]);

  // When a deadline passes, ask the server to move on right away.
  const deadline = state?.game?.deadlineAt ?? null;
  useEffect(() => {
    if (!deadline) return;
    const wait = deadline - (Date.now() + offset) + 150;
    const id = setTimeout(() => void refresh(), Math.max(0, wait));
    return () => clearTimeout(id);
  }, [deadline, offset, refresh]);

  return { state, error, refresh, offset, realtime: rtConnected };
}

/** Milliseconds left until `deadline`, re-rendering ~10x per second. */
export function useCountdown(deadline: number | null, offset: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return 0;
  return Math.max(0, deadline - (now + offset));
}
