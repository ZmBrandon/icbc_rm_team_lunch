"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { BackButton } from "./BackButton";

/** Shows a passcode prompt until the host is logged in. */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api("/api/admin/settings")
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, []);

  if (authed === null) return <div className="p-10 text-center opacity-70">Loading…</div>;
  if (authed) return <>{children}</>;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-4 py-6">
      <BackButton className="self-start" />
      <div className="text-7xl anim-float">🔐</div>
      <h1 className="text-3xl font-extrabold">Host passcode</h1>
      <form
        className="card flex w-full flex-col gap-3 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/api/admin/login", { body: { passcode: code } });
            setAuthed(true);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
      >
        <input className="input" type="password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        {error && <p className="font-bold text-red-300">{error}</p>}
        <button className="btn btn-yellow">Enter</button>
      </form>
    </main>
  );
}
