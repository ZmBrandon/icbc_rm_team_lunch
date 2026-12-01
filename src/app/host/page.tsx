"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/client/api";
import { burst, fireworks, sounds } from "@/lib/client/fx";
import { useCountdown, useGameState } from "@/lib/client/useGameState";
import type { PublicState } from "@/lib/types";
import { AdminGate } from "@/components/AdminGate";
import { CountdownBar } from "@/components/CountdownBar";
import { Leaderboard } from "@/components/Leaderboard";
import { Media } from "@/components/Media";
import { Options } from "@/components/Options";
import { Podium } from "@/components/Podium";
import { Sticker } from "@/components/Sticker";
import { HowToPlay } from "@/components/HowToPlay";
import { BackButton } from "@/components/BackButton";

export default function HostPage() {
  return (
    <AdminGate>
      <Host />
    </AdminGate>
  );
}

function Host() {
  const { state, error, refresh, offset, realtime } = useGameState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [count, setCount] = useState(20);
  const [seconds, setSeconds] = useState(30);

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      sounds.unlock();
      setBusy(true);
      setActionError(null);
      try {
        await api("/api/host", { body });
      } catch (e) {
        setActionError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
        void refresh();
      }
    },
    [refresh],
  );

  useHostEffects(state, soundOn, offset);

  // Keyboard: → or Space = Next / Reveal now
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      const g = state?.game;
      if (!g || g.status === "finished") return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        if (g.phase === "question") void act({ action: "reveal" });
        else if (g.phase !== "lobby" || state.players.length > 0) void act({ action: "next" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, state]);

  if (!state) return <div className="p-10 text-center opacity-70">{error ?? "Loading…"}</div>;
  const g = state.game;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className="btn btn-ghost !px-3 !py-1" onClick={() => { sounds.unlock(); setSoundOn(!soundOn); }}>
        {soundOn ? "🔊" : "🔇"}
      </button>
      <span className={`rounded-full px-2 py-0.5 ${realtime ? "bg-emerald-500/30" : "bg-white/10"}`}>
        {realtime ? "⚡ realtime" : "polling"}
      </span>
      <Link className="btn btn-ghost !px-3 !py-1" href="/admin" target="_blank">Questions ↗</Link>
      {g && g.status !== "finished" && (
        <button
          className="btn btn-pink !px-3 !py-1"
          onClick={() => window.confirm("Finish the game now and show everyone the final scoreboard?") && act({ action: "finish" })}
        >
          🏁 Finish game
        </button>
      )}
    </div>
  );

  // No game yet, or last one finished
  if (!g || g.status === "finished") {
    return (
      <Frame toolbar={toolbar}>
        <div className="flex flex-1 flex-col items-center justify-center gap-8">
          {g?.status === "finished" && state.players.length > 0 ? (
            <>
              <h1 className="anim-pop text-center text-4xl font-extrabold md:text-6xl">🏆 Final results</h1>
              <div className="w-full max-w-3xl">
                <Podium players={state.players} awards={state.awards} />
              </div>
              <div className="w-full max-w-xl">
                <Leaderboard players={state.players.slice(3)} />
              </div>
            </>
          ) : (
            <div className="anim-pop text-center">
              <div className="text-8xl anim-wiggle inline-block md:text-9xl">🔔</div>
              <h1 className="text-5xl font-extrabold md:text-7xl">Lunch Buzz</h1>
            </div>
          )}
          <div className="card flex flex-wrap items-center justify-center gap-3 p-4">
            <label className="flex items-center gap-2 font-bold">
              Questions
              <input className="input !w-20" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2 font-bold">
              Seconds per question
              <input className="input !w-20" type="number" min={5} max={300} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
            </label>
            <button className="btn btn-yellow text-lg" disabled={busy} onClick={() => act({ action: "create", count, answerSeconds: seconds })}>
              {g ? "Open a new game" : "Open the game"} 🚪
            </button>
          </div>
          <p className="max-w-xl text-center opacity-70">
            Opening the game shows a QR code so people can join. Questions start when you press Start.
          </p>
          {actionError && <p className="font-bold text-red-300">{actionError}</p>}
        </div>
      </Frame>
    );
  }

  if (g.phase === "lobby") return <Lobby state={state} toolbar={toolbar} onStart={() => act({ action: "next" })} busy={busy} />;

  if (g.phase === "leaderboard") {
    return (
      <Frame toolbar={toolbar}>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6">
          <h1 className="anim-pop text-center text-4xl font-extrabold md:text-6xl">📊 Scoreboard</h1>
          <p className="text-center text-lg opacity-80 md:text-2xl">After {g.round + 1} of {g.totalRounds} questions</p>
          <Leaderboard players={state.players} big limit={10} onAdjust={(playerId, delta) => act({ action: "adjust", playerId, delta })} />
          <NextButton onClick={() => act({ action: "next" })} busy={busy} />
        </div>
      </Frame>
    );
  }

  return <QuestionScreen state={state} offset={offset} toolbar={toolbar} act={act} busy={busy} actionError={actionError} />;
}

function Frame({ children, toolbar }: { children: React.ReactNode; toolbar: React.ReactNode }) {
  return (
    <main className="flex min-h-screen w-full flex-1 flex-col px-4 py-4 md:px-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <BackButton />
          <div className="text-xl font-extrabold md:text-2xl">🔔 Lunch Buzz</div>
        </div>
        {toolbar}
      </div>
      {children}
    </main>
  );
}

function Lobby({ state, toolbar, onStart, busy }: { state: PublicState; toolbar: React.ReactNode; onStart: () => void; busy: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window is only available after mount
    setUrl(`${window.location.origin}/play`);
  }, []);
  return (
    <Frame toolbar={toolbar}>
      <div className="grid flex-1 grid-cols-1 items-center gap-6 lg:grid-cols-[auto_1fr] lg:gap-10">
        <div className="flex flex-col items-center gap-4">
          <h1 className="text-3xl font-extrabold md:text-5xl">Scan to join!</h1>
          <div className="anim-pop w-full max-w-[340px] rounded-3xl bg-white p-4 shadow-2xl md:p-5">
            {url && <QRCodeSVG value={url} size={340} level="M" style={{ width: "100%", height: "auto" }} />}
          </div>
          <div className="break-all text-center text-lg font-bold opacity-90 md:text-2xl">{url.replace(/^https?:\/\//, "")}</div>
        </div>
        <div className="flex flex-col gap-6">
          <div className="text-2xl font-extrabold md:text-3xl">
            {state.players.length === 0 ? "Waiting for players…" : `${state.players.length} player${state.players.length > 1 ? "s" : ""} in the house 🎉`}
          </div>
          <div className="flex flex-wrap gap-4">
            {state.players.map((p) => (
              <div key={p.id} className="anim-pop card flex flex-col items-center px-3 py-2 md:px-5 md:py-3">
                <div className="text-4xl anim-float md:text-6xl" style={{ animationDelay: `${(p.name.length % 5) * 0.3}s` }}>{p.avatar}</div>
                <div className="mt-1 max-w-36 truncate text-xl font-bold">{p.name}</div>
              </div>
            ))}
            {state.players.length === 0 && <Sticker mood="lobby" size="text-8xl" />}
          </div>
          <HowToPlay seconds={Math.round(state.game!.settings.answer_ms / 1000)} />
          <button className="btn btn-yellow w-full text-2xl md:w-auto md:self-start md:text-3xl" disabled={busy || state.players.length === 0} onClick={onStart}>
            Start game ▶
          </button>
        </div>
      </div>
    </Frame>
  );
}

function QuestionScreen({
  state,
  offset,
  toolbar,
  act,
  busy,
  actionError,
}: {
  state: PublicState;
  offset: number;
  toolbar: React.ReactNode;
  act: (b: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  actionError: string | null;
}) {
  const g = state.game!;
  const q = state.question;
  const msLeft = useCountdown(g.deadlineAt, offset);
  if (!q) return null;
  const authors = state.players.filter((p) => g.authorPlayerIds.includes(p.id));
  const eligible = state.players.filter((p) => !g.authorPlayerIds.includes(p.id));
  const answered = new Set(g.answeredPlayerIds);
  const answeredCount = eligible.filter((p) => answered.has(p.id)).length;
  const isLast = g.round + 1 >= g.totalRounds;

  let banner: React.ReactNode = null;
  if (g.phase === "reveal" && state.reveal) {
    const right = state.players.filter((p) => state.reveal!.correctPlayerIds.includes(p.id));
    if (right.length === 0) banner = <Banner sticker="nobuzz" text="Nobody got it! 😱" />;
    else if (right.length === eligible.length) banner = <Banner sticker="correct" text="Everyone got it! 🎉" seed={g.round} />;
    else
      banner = (
        <div className="anim-pop flex flex-col items-center gap-3 py-2">
          <div className="flex items-center gap-4">
            <Sticker mood="correct" size="text-6xl" seed={g.round} />
            <div className="text-2xl font-extrabold md:text-4xl">{right.length} of {eligible.length} got it!</div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {right.map((p, i) => (
              <span key={p.id} className="anim-pop rounded-full bg-emerald-500/80 px-3 py-1 text-lg font-bold" style={{ animationDelay: `${i * 60}ms` }}>
                {i === 0 && "⚡ "}{p.avatar} {p.name}
              </span>
            ))}
          </div>
        </div>
      );
  }

  return (
    <Frame toolbar={toolbar}>
      <div className="grid flex-1 grid-cols-1 gap-8 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2 text-base font-bold opacity-80 md:text-xl">
            <span>Question {g.round + 1} / {g.totalRounds}</span>
            <span className="rounded-full bg-white/10 px-4 py-1">{q.category}</span>
          </div>
          <h1 key={g.round} className="anim-slide text-2xl font-extrabold leading-tight md:text-5xl">{q.prompt}</h1>
          {q.authorName && q.authorName !== "Quizmaster" && (
            <div className="text-lg opacity-75">
              ✍️ Submitted by <b>{q.authorName}</b>
              {authors.length > 0 && " (sitting this one out 🤐)"}
            </div>
          )}
          {g.phase === "question" && <Media url={q.mediaUrl} className="max-h-56" />}
          {g.phase === "question" && <CountdownBar msLeft={msLeft} totalMs={g.settings.answer_ms} />}
          <Options options={q.options} big correctOption={state.reveal?.correctOption} counts={state.reveal?.counts} />
          {g.phase === "question" && (
            <div className="flex flex-col gap-3">
              <div className="text-2xl font-extrabold md:text-3xl">
                {answeredCount} / {eligible.length} answered {answeredCount === eligible.length && eligible.length > 0 && "✅"}
              </div>
              <div className="flex flex-wrap gap-2">
                {eligible.map((p) => (
                  <span
                    key={p.id}
                    className={`rounded-full px-3 py-1 text-lg font-bold transition ${answered.has(p.id) ? "anim-pop bg-emerald-500/80" : "bg-white/10 opacity-50"}`}
                  >
                    {p.avatar} {p.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          {banner}
          {g.phase === "reveal" && state.reveal && (
            <div className="card anim-slide flex flex-col items-center gap-4 p-6 md:flex-row">
              <div className="flex-1">
                <div className="text-lg font-bold uppercase tracking-wider opacity-70">💡 Why</div>
                <p className="text-lg leading-snug md:text-2xl">{state.reveal.explanation || "No explanation given. Ask the author! 😄"}</p>
              </div>
              <Media url={q.mediaUrl} />
            </div>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            {g.phase === "reveal" ? (
              <>
                <NextButton onClick={() => act({ action: "next" })} busy={busy} last={isLast} />
                {!isLast && (
                  <button className="btn btn-ghost" disabled={busy} onClick={() => act({ action: "finish" })}>
                    Make this the last question 🏁
                  </button>
                )}
              </>
            ) : (
              <button className="btn btn-yellow text-xl" onClick={() => act({ action: "reveal" })} disabled={busy}>
                Reveal now ⏩ <span className="text-sm opacity-60">(→)</span>
              </button>
            )}
            {actionError && <span className="font-bold text-red-300">{actionError}</span>}
          </div>
        </div>
        <aside className="flex flex-col gap-3">
          <div className="text-2xl font-extrabold">Scores</div>
          <Leaderboard players={state.players} limit={15} onAdjust={(playerId, delta) => act({ action: "adjust", playerId, delta })} />
        </aside>
      </div>
    </Frame>
  );
}

function Banner({ sticker, text, seed = 0 }: { sticker: Parameters<typeof Sticker>[0]["mood"]; text: string; seed?: number }) {
  return (
    <div key={text} className="anim-pop flex items-center justify-center gap-5 py-2">
      <Sticker mood={sticker} size="text-5xl md:text-7xl" seed={seed} />
      <div className="text-2xl font-extrabold md:text-5xl">{text}</div>
    </div>
  );
}

function NextButton({ onClick, busy, last = false }: { onClick: () => void; busy: boolean; last?: boolean }) {
  return (
    <button className="btn btn-yellow text-2xl" onClick={onClick} disabled={busy}>
      {last ? "Final results 🏆" : "Next ▶"} <span className="text-sm opacity-60">(→)</span>
    </button>
  );
}

/** Sounds and confetti on the big screen when things happen. */
function useHostEffects(state: PublicState | null, soundOn: boolean, offset: number) {
  const g = state?.game;
  const prev = useRef<{ phase?: string; round?: number; players?: number; answered?: number }>({});
  const msLeft = useCountdown(g?.phase === "question" ? g.deadlineAt : null, offset);
  const lastTick = useRef<number>(0);

  useEffect(() => {
    if (!g) return;
    const p = prev.current;
    const changed = p.phase !== g.phase || p.round !== g.round;
    if (changed && p.phase) {
      if (g.phase === "reveal") {
        const right = state?.reveal?.correctPlayerIds.length ?? 0;
        if (right > 0) {
          if (soundOn) sounds.correct();
          burst();
        } else if (soundOn) sounds.wrong();
      }
      if (g.phase === "question" && soundOn) sounds.buzz();
      if (g.phase === "leaderboard" && soundOn) sounds.fanfare();
      if (g.phase === "finished") {
        if (soundOn) sounds.fanfare();
        fireworks();
        setTimeout(() => burst(true), 1200);
      }
    }
    const answered = g.answeredPlayerIds.length;
    if (!changed && g.phase === "question" && p.answered !== undefined && answered > p.answered && soundOn) sounds.join();
    if (p.players !== undefined && (state?.players.length ?? 0) > p.players && g.phase === "lobby" && soundOn) sounds.join();
    prev.current = { phase: g.phase, round: g.round, players: state?.players.length ?? 0, answered };
  }, [g, soundOn, state?.players.length, state?.reveal]);

  useEffect(() => {
    const s = Math.ceil(msLeft / 1000);
    if (soundOn && msLeft > 0 && s <= 5 && s !== lastTick.current) sounds.tick();
    lastTick.current = s;
  }, [msLeft, soundOn]);
}
