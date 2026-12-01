"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client/api";
import { getDeviceId, loadName, saveName } from "@/lib/client/device";
import { burst } from "@/lib/client/fx";
import { CATEGORIES, type QuestionRow } from "@/lib/types";
import { Sticker } from "@/components/Sticker";
import { BackButton } from "@/components/BackButton";

interface Draft {
  authorName: string;
  category: string;
  prompt: string;
  correctAnswer: string;
  wrongAnswers: [string, string, string];
  explanation: string;
  mediaUrl: string;
}

const blank = (authorName: string): Draft => ({
  authorName,
  category: CATEGORIES[0],
  prompt: "",
  correctAnswer: "",
  wrongAnswers: ["", "", ""],
  explanation: "",
  mediaUrl: "",
});

export default function SubmitPage() {
  const [draft, setDraft] = useState<Draft>(() => blank(""));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mine, setMine] = useState<QuestionRow[]>([]);
  const [open, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thanks, setThanks] = useState(false);

  async function loadMine() {
    setMine(await api<QuestionRow[]>(`/api/questions?device=${encodeURIComponent(getDeviceId())}`));
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage after mount
    setDraft((d) => ({ ...d, authorName: loadName() }));
    api<{ submissionsOpen: boolean }>("/api/config").then((c) => setOpen(c.submissionsOpen)).catch(() => setOpen(true));
    loadMine().catch(() => {});
  }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...draft, deviceId: getDeviceId() };
      if (editingId) await api(`/api/questions/${editingId}`, { method: "PUT", body });
      else await api("/api/questions", { body });
      saveName(draft.authorName);
      setThanks(true);
      burst();
      setDraft(blank(draft.authorName));
      setEditingId(null);
      await loadMine();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function edit(q: QuestionRow) {
    setEditingId(q.id);
    setThanks(false);
    setDraft({
      authorName: q.author_name,
      category: q.category,
      prompt: q.prompt,
      correctAnswer: q.correct_answer,
      wrongAnswers: [q.wrong_answers[0] ?? "", q.wrong_answers[1] ?? "", q.wrong_answers[2] ?? ""],
      explanation: q.explanation,
      mediaUrl: q.media_url ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove(q: QuestionRow) {
    if (!window.confirm("Delete this question?")) return;
    await api(`/api/questions/${q.id}?device=${encodeURIComponent(getDeviceId())}`, { method: "DELETE" });
    await loadMine();
  }

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 py-6">
      <BackButton className="mb-3" />
      <header className="mb-5 flex items-center gap-3">
        <Link href="/" className="text-4xl anim-wiggle">🔔</Link>
        <div>
          <h1 className="text-2xl font-extrabold leading-none sm:text-3xl">Submit a question</h1>
          <p className="opacity-80">Help build the pool for Thursday&apos;s lunch trivia!</p>
        </div>
      </header>

      {open === false ? (
        <div className="card p-6 text-center">
          <Sticker mood="waiting" />
          <p className="mt-3 text-xl font-bold">Submissions are closed. See you at lunch!</p>
        </div>
      ) : (
        <>
          {thanks && (
            <div className="card anim-pop mb-5 flex items-center gap-4 p-4">
              <Sticker mood="correct" size="text-5xl" seed={mine.length} />
              <div>
                <div className="text-xl font-extrabold">Thanks, you&apos;re in the pool! 🙌</div>
                <div className="opacity-85">Heads up: you&apos;ll sit out your own question on game day 😉</div>
              </div>
            </div>
          )}

          <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
            <Field label="Your name" hint="Use the same name you'll play with. You'll sit out your own question on game day.">
              <input className="input" required maxLength={40} value={draft.authorName} onChange={(e) => set("authorName", e.target.value)} placeholder="e.g. Alice W." />
            </Field>
            <Field label="Category">
              <select className="input" value={draft.category} onChange={(e) => set("category", e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Question">
              <textarea className="input min-h-24" required maxLength={300} value={draft.prompt} onChange={(e) => set("prompt", e.target.value)} placeholder="In what year…" />
            </Field>
            <Field label="✅ Correct answer">
              <input className="input !border-emerald-400" required maxLength={120} value={draft.correctAnswer} onChange={(e) => set("correctAnswer", e.target.value)} />
            </Field>
            <Field label="❌ Three wrong answers" hint="Make them believable. That's where the fun is!">
              <div className="flex flex-col gap-2">
                {[0, 1, 2].map((i) => (
                  <input
                    key={i}
                    className="input"
                    required
                    maxLength={120}
                    placeholder={`Wrong answer ${i + 1}`}
                    value={draft.wrongAnswers[i]}
                    onChange={(e) => {
                      const w = [...draft.wrongAnswers] as Draft["wrongAnswers"];
                      w[i] = e.target.value;
                      set("wrongAnswers", w);
                    }}
                  />
                ))}
              </div>
            </Field>
            <Field label="💡 Why? (shown after the answer)">
              <textarea className="input min-h-20" maxLength={600} value={draft.explanation} onChange={(e) => set("explanation", e.target.value)} placeholder="A fun fact or the reason behind the answer" />
            </Field>
            <Field label="🎞️ GIF or image link (optional)" hint="Paste a direct https link ending in .gif/.png/.jpg (on GIPHY: right-click the GIF → Copy image address).">
              <input className="input" type="url" maxLength={600} value={draft.mediaUrl} onChange={(e) => set("mediaUrl", e.target.value)} placeholder="https://media.giphy.com/…/giphy.gif" />
              {draft.mediaUrl.startsWith("https://") && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={draft.mediaUrl} alt="" className="mt-2 max-h-40 rounded-xl" referrerPolicy="no-referrer" />
              )}
            </Field>
            {error && <p className="rounded-xl bg-red-500/80 px-3 py-2 font-bold">{error}</p>}
            <div className="flex gap-3">
              <button className="btn btn-yellow flex-1 text-lg" disabled={busy}>
                {busy ? "Sending…" : editingId ? "Save changes" : "Submit question 🚀"}
              </button>
              {editingId && (
                <button type="button" className="btn btn-ghost" onClick={() => { setEditingId(null); setDraft(blank(draft.authorName)); }}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </>
      )}

      {mine.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-2xl font-extrabold">Your questions ({mine.length})</h2>
          <ul className="flex flex-col gap-3">
            {mine.map((q) => (
              <li key={q.id} className="card p-4">
                <div className="text-xs uppercase tracking-wider opacity-60">{q.category}</div>
                <div className="font-bold">{q.prompt}</div>
                <div className="mt-1 text-sm">✅ {q.correct_answer}</div>
                {open !== false && (
                  <div className="mt-2 flex gap-2">
                    <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => edit(q)}>Edit</button>
                    <button className="btn btn-ghost !px-3 !py-1 text-sm" onClick={() => remove(q)}>Delete</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-bold">{label}</span>
      {children}
      {hint && <span className="text-sm opacity-70">{hint}</span>}
    </label>
  );
}
