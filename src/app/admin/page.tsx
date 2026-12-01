"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/client/api";
import { AdminGate } from "@/components/AdminGate";
import { CATEGORIES, type AppSettings, type QuestionRow } from "@/lib/types";

export default function AdminPage() {
  return (
    <AdminGate>
      <Admin />
    </AdminGate>
  );
}

function Admin() {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [filter, setFilter] = useState<"all" | "submitted" | "seed" | "rejected">("all");
  const [editing, setEditing] = useState<QuestionRow | null>(null);
  const [origin, setOrigin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const [q, s] = await Promise.all([api<QuestionRow[]>("/api/admin/questions"), api<AppSettings>("/api/admin/settings")]);
    setQuestions(q);
    setSettings(s);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window is only available after mount
    setOrigin(window.location.origin);
    void load();
  }, []);

  const shown = useMemo(
    () =>
      questions.filter((q) =>
        filter === "all" ? true : filter === "seed" ? q.is_seed : filter === "submitted" ? !q.is_seed : q.status === "rejected",
      ),
    [questions, filter],
  );
  const approved = questions.filter((q) => q.status === "approved");
  const submitted = questions.filter((q) => !q.is_seed);

  async function saveSettings(patch: Partial<AppSettings>) {
    setSettings(await api<AppSettings>("/api/admin/settings", { method: "PATCH", body: patch }));
    setMsg("Saved ✓");
    setTimeout(() => setMsg(null), 1500);
  }
  async function setStatus(q: QuestionRow, status: "approved" | "rejected") {
    await api(`/api/admin/questions/${q.id}`, { method: "PATCH", body: { status } });
    await load();
  }
  async function remove(q: QuestionRow) {
    if (!window.confirm(`Delete "${q.prompt}"?`)) return;
    await api(`/api/admin/questions/${q.id}`, { method: "DELETE" });
    await load();
  }

  const submitUrl = `${origin}/submit`;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">🛠️ Question pool</h1>
        <div className="flex gap-2">
          <Link href="/host" className="btn btn-yellow">Open host screen ▶</Link>
          <button className="btn btn-ghost" onClick={async () => { await api("/api/admin/logout", { body: {} }); location.reload(); }}>Log out</button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card p-4">
          <div className="text-sm uppercase opacity-70">In the pool</div>
          <div className="text-4xl font-extrabold">{approved.length}</div>
          <div className="text-sm opacity-80">{submitted.length} submitted by the team · {questions.length - submitted.length} seed</div>
          <ul className="mt-2 text-sm opacity-80">
            {CATEGORIES.map((c) => (
              <li key={c}>{c}: {approved.filter((q) => q.category === c).length}</li>
            ))}
          </ul>
        </div>
        <div className="card flex items-center gap-4 p-4">
          {origin && (
            <div className="rounded-xl bg-white p-2">
              <QRCodeSVG value={submitUrl} size={110} />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-bold">Share the submit link</div>
            <div className="truncate text-sm opacity-80">{submitUrl}</div>
            <button className="btn btn-ghost mt-2 !px-3 !py-1 text-sm" onClick={() => navigator.clipboard.writeText(submitUrl).then(() => setMsg("Link copied ✓"))}>
              Copy link
            </button>
          </div>
        </div>
        {settings && (
          <div className="card flex flex-col gap-2 p-4 text-sm">
            <label className="flex items-center justify-between gap-2 font-bold">
              Submissions open
              <input type="checkbox" className="h-5 w-5" checked={settings.submissions_open} onChange={(e) => saveSettings({ submissions_open: e.target.checked })} />
            </label>
            <NumberSetting label="Questions per game" value={settings.question_count} onSave={(v) => saveSettings({ question_count: v })} />
            <NumberSetting label="Points for correct" value={settings.correct_points} onSave={(v) => saveSettings({ correct_points: v })} />
            <NumberSetting label="Penalty for wrong" value={settings.wrong_penalty} onSave={(v) => saveSettings({ wrong_penalty: v })} />
            <NumberSetting label="Buzz window (sec)" value={settings.buzz_ms / 1000} onSave={(v) => saveSettings({ buzz_ms: v * 1000 })} />
            <NumberSetting label="Answer time (sec)" value={settings.answer_ms / 1000} onSave={(v) => saveSettings({ answer_ms: v * 1000 })} />
            <NumberSetting label="Scoreboard every N" value={settings.leaderboard_every} onSave={(v) => saveSettings({ leaderboard_every: v })} />
            {msg && <div className="font-bold text-emerald-300">{msg}</div>}
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {(["all", "submitted", "seed", "rejected"] as const).map((f) => (
          <button key={f} className={`btn !px-4 !py-1 ${filter === f ? "btn-yellow" : "btn-ghost"}`} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>

      {editing && <Editor q={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}

      <ul className="mt-4 flex flex-col gap-3">
        {shown.map((q) => (
          <li key={q.id} className={`card p-4 ${q.status === "rejected" ? "opacity-50" : ""}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider opacity-70">
              <span>{q.category}</span>·<span>{q.is_seed ? "seed" : `by ${q.author_name}`}</span>
              {q.status === "rejected" && <span className="rounded bg-red-500 px-1 text-white">rejected</span>}
            </div>
            <div className="mt-1 text-lg font-bold">{q.prompt}</div>
            <div className="mt-1 text-sm">
              ✅ {q.correct_answer} <span className="opacity-60">· ❌ {q.wrong_answers.join(" · ")}</span>
            </div>
            {q.explanation && <div className="mt-1 text-sm opacity-80">💡 {q.explanation}</div>}
            {q.media_url && <div className="mt-1 truncate text-xs opacity-60">🎞️ {q.media_url}</div>}
            <div className="mt-2 flex gap-2">
              <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => setEditing(q)}>Edit</button>
              {q.status === "approved" ? (
                <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => setStatus(q, "rejected")}>Reject</button>
              ) : (
                <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => setStatus(q, "approved")}>Approve</button>
              )}
              <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => remove(q)}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

function NumberSetting({ label, value, onSave }: { label: string; value: number; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(value));
  return (
    <label className="flex items-center justify-between gap-2">
      {label}
      <input
        className="input !w-20 !py-1 text-right"
        type="number"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => Number(v) !== value && !Number.isNaN(Number(v)) && onSave(Number(v))}
      />
    </label>
  );
}

function Editor({ q, onClose, onSaved }: { q: QuestionRow; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState({
    category: q.category,
    prompt: q.prompt,
    correctAnswer: q.correct_answer,
    wrongAnswers: [...q.wrong_answers],
    explanation: q.explanation,
    mediaUrl: q.media_url ?? "",
    authorName: q.author_name,
  });
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <form
        className="card flex max-h-[90vh] w-full max-w-xl flex-col gap-3 overflow-auto !bg-indigo-950 p-5"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api(`/api/admin/questions/${q.id}`, { method: "PATCH", body: { ...d, mediaUrl: d.mediaUrl || null } });
            onSaved();
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
      >
        <h2 className="text-2xl font-extrabold">Edit question</h2>
        <select className="input" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>
          {[...new Set([...CATEGORIES, d.category])].map((c) => <option key={c}>{c}</option>)}
        </select>
        <textarea className="input" value={d.prompt} onChange={(e) => setD({ ...d, prompt: e.target.value })} />
        <input className="input !border-emerald-400" value={d.correctAnswer} onChange={(e) => setD({ ...d, correctAnswer: e.target.value })} />
        {d.wrongAnswers.map((w, i) => (
          <input key={i} className="input" value={w} onChange={(e) => { const x = [...d.wrongAnswers]; x[i] = e.target.value; setD({ ...d, wrongAnswers: x }); }} />
        ))}
        <textarea className="input" placeholder="Explanation" value={d.explanation} onChange={(e) => setD({ ...d, explanation: e.target.value })} />
        <input className="input" placeholder="GIF / image https link" value={d.mediaUrl} onChange={(e) => setD({ ...d, mediaUrl: e.target.value })} />
        <label className="text-sm">
          Author name (must match their player name to block them from buzzing)
          <input className="input mt-1" value={d.authorName} onChange={(e) => setD({ ...d, authorName: e.target.value })} />
        </label>
        {error && <p className="font-bold text-red-300">{error}</p>}
        <div className="flex gap-2">
          <button className="btn btn-yellow flex-1">Save</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
