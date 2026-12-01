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

  // Keyboard: → or Space = Next, S = Skip
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      const phase = state?.game?.phase;
      if ((e.key === "ArrowRight" || e.key === " ") && phase && ["lobby", "reveal", "leaderboard"].includes(phase)) {
        e.preventDefault();
        void act({ action: "next" });
      }
      if (e.key.toLowerCase() === "s" && phase && ["reading", "open", "answering"].includes(phase)) void act({ action: "skip" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, state?.game?.phase]);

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
        <button className="btn btn-ghost !px-3 !py-1" onClick={() => window.confirm("End the game now?") && act({ action: "end" })}>
          End game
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
              <h1 className="anim-pop text-6xl font-extrabold">🏆 Final results</h1>
              <div className="w-full max-w-3xl">
                <Podium players={state.players} awards={state.awards} />
              </div>
              <div className="w-full max-w-xl">
                <Leaderboard players={state.players.slice(3)} />
              </div>
            </>
          ) : (
            <div className="anim-pop text-center">
              <div className="text-9xl anim-wiggle inline-block">🔔</div>
              <h1 className="text-7xl font-extrabold">Lunch Buzz</h1>
            </div>
          )}
          <div className="card flex items-center gap-3 p-4">
            <label className="font-bold">Questions</label>
            <input className="input !w-24" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} />
            <button className="btn btn-yellow text-lg" disabled={busy} onClick={() => act({ action: "create", count })}>
              {g ? "New game" : "Create game"}
            </button>
          </div>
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
          <h1 className="anim-pop text-center text-6xl font-extrabold">📊 Scoreboard</h1>
          <p className="text-center text-2xl opacity-80">After {g.round + 1} of {g.totalRounds} questions</p>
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
    <main className="flex min-h-screen w-full flex-1 flex-col px-6 py-4 md:px-10">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-2xl font-extrabold">🔔 Lunch Buzz</div>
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
      <div className="grid flex-1 grid-cols-1 items-center gap-10 lg:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center gap-4">
          <h1 className="text-5xl font-extrabold">Scan to join!</h1>
          <div className="anim-pop rounded-3xl bg-white p-5 shadow-2xl">
            {url && <QRCodeSVG value={url} size={340} level="M" />}
          </div>
          <div className="text-2xl font-bold opacity-90">{url.replace(/^https?:\/\//, "")}</div>
        </div>
        <div className="flex flex-col gap-6">
          <div className="text-3xl font-extrabold">
            {state.players.length === 0 ? "Waiting for players…" : `${state.players.length} player${state.players.length > 1 ? "s" : ""} in the house 🎉`}
          </div>
          <div className="flex flex-wrap gap-4">
            {state.players.map((p) => (
              <div key={p.id} className="anim-pop card flex flex-col items-center px-5 py-3">
                <div className="text-6xl anim-float" style={{ animationDelay: `${(p.name.length % 5) * 0.3}s` }}>{p.avatar}</div>
                <div className="mt-1 max-w-36 truncate text-xl font-bold">{p.name}</div>
              </div>
            ))}
            {state.players.length === 0 && <Sticker mood="lobby" size="text-8xl" />}
          </div>
          <div className="card p-4 text-lg">
            <b>How to play:</b> read the question → when the button turns red, <b>BUZZ!</b> → first buzzer gets 10s to pick
            the answer. ✅ +{state.game!.settings.correct_points} · ❌ −{state.game!.settings.wrong_penalty} and others can steal.
            You can&apos;t buzz on your own question 🤐
          </div>
          <button className="btn btn-yellow self-start text-3xl" disabled={busy || state.players.length === 0} onClick={onStart}>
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
  const buzzed = state.players.find((p) => p.id === g.buzzedPlayerId);
  const r = g.lastResult;
  const resultPlayer = state.players.find((p) => p.id === r?.playerId);
  const authors = state.players.filter((p) => g.authorPlayerIds.includes(p.id));
  const locked = state.players.filter((p) => g.lockedPlayerIds.includes(p.id));

  let banner: React.ReactNode = null;
  if (g.phase === "reading") banner = <Banner sticker="waiting" text="Read the question…" />;
  else if (g.phase === "open")
    banner = (
      <Banner
        sticker={r && !r.correct && r.playerId ? "wrong" : "buzzed"}
        text={r && !r.correct && r.playerId ? `${resultPlayer?.name} missed! Buzzers open again!` : "BUZZERS OPEN!"}
        seed={g.lockedPlayerIds.length}
      />
    );
  else if (g.phase === "answering") banner = <Banner sticker="buzzed" text={`${buzzed?.avatar ?? ""} ${buzzed?.name ?? "Someone"} buzzed!`} />;
  else if (g.phase === "reveal") {
    if (r?.correct) banner = <Banner sticker="correct" text={`${resultPlayer?.avatar} ${resultPlayer?.name} got it! +${r.points}`} seed={g.round} />;
    else if (r?.skipped) banner = <Banner sticker="skip" text="Skipped" />;
    else if (r?.noBuzz) banner = <Banner sticker="nobuzz" text="Nobody buzzed!" />;
    else banner = <Banner sticker="wrong" text="Nobody got it!" seed={g.round} />;
  }

  return (
    <Frame toolbar={toolbar}>
      <div className="grid flex-1 grid-cols-1 gap-8 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between text-xl font-bold opacity-80">
            <span>Question {g.round + 1} / {g.totalRounds}</span>
            <span className="rounded-full bg-white/10 px-4 py-1">{q.category}</span>
          </div>
          <h1 key={g.round} className="anim-slide text-4xl font-extrabold leading-tight md:text-5xl">{q.prompt}</h1>
          {q.authorName && q.authorName !== "Quizmaster" && (
            <div className="text-lg opacity-75">
              ✍️ Submitted by <b>{q.authorName}</b>
              {authors.length > 0 && " (they can't buzz 🤐)"}
            </div>
          )}
          {g.phase !== "reveal" && <Media url={q.mediaUrl} className="max-h-56" />}
          {g.phase === "reading" && <CountdownBar msLeft={msLeft} totalMs={g.settings.read_ms} color="bg-sky-400" />}
          {g.phase === "open" && <CountdownBar msLeft={msLeft} totalMs={g.settings.buzz_ms} />}
          {g.phase === "answering" && <CountdownBar msLeft={msLeft} totalMs={g.settings.answer_ms} color="bg-pink-400" />}
          <Options options={q.options} big correctOption={state.reveal?.correctOption} pickedOption={r && !r.correct ? r.option : null} />
          {banner}
          {g.phase === "reveal" && state.reveal && (
            <div className="card anim-slide flex flex-col items-center gap-4 p-6 md:flex-row">
              <div className="flex-1">
                <div className="text-lg font-bold uppercase tracking-wider opacity-70">💡 Why</div>
                <p className="text-2xl leading-snug">{state.reveal.explanation || "No explanation given. Ask the author! 😄"}</p>
              </div>
              <Media url={q.mediaUrl} />
            </div>
          )}
          {locked.length > 0 && g.phase !== "reveal" && (
            <div className="opacity-75">🔒 Out this round: {locked.map((p) => p.name).join(", ")}</div>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            {g.phase === "reveal" ? (
              <NextButton onClick={() => act({ action: "next" })} busy={busy} last={g.round + 1 >= g.totalRounds} />
            ) : (
              <button className="btn btn-ghost" onClick={() => act({ action: "skip" })} disabled={busy}>Skip ⏭ (S)</button>
            )}
            {actionError && <span className="font-bold text-red-300">{actionError}</span>}
          </div>
        </div>
        <aside className="flex flex-col gap-3">
          <div className="text-2xl font-extrabold">Scores</div>
          <Leaderboard players={state.players} highlightId={g.buzzedPlayerId} limit={12} onAdjust={(playerId, delta) => act({ action: "adjust", playerId, delta })} />
        </aside>
      </div>
    </Frame>
  );
}

function Banner({ sticker, text, seed = 0 }: { sticker: Parameters<typeof Sticker>[0]["mood"]; text: string; seed?: number }) {
  return (
    <div key={text} className="anim-pop flex items-center justify-center gap-5 py-2">
      <Sticker mood={sticker} size="text-7xl" seed={seed} />
      <div className="text-4xl font-extrabold md:text-5xl">{text}</div>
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
  const prev = useRef<{ phase?: string; resultAt?: number; players?: number }>({});
  const msLeft = useCountdown(g?.phase === "open" || g?.phase === "answering" ? g.deadlineAt : null, offset);
  const lastTick = useRef<number>(0);

  useEffect(() => {
    if (!g) return;
    const p = prev.current;
    if (p.phase !== g.phase) {
      if (g.phase === "answering" && soundOn) sounds.buzz();
      if (g.phase === "finished" && p.phase) {
        if (soundOn) sounds.fanfare();
        fireworks();
        setTimeout(() => burst(true), 1200);
      }
      if (g.phase === "leaderboard" && soundOn) sounds.fanfare();
    }
    const r = g.lastResult;
    if (r && r.at !== p.resultAt && p.resultAt !== undefined) {
      if (r.correct) {
        if (soundOn) sounds.correct();
        burst();
      } else if (r.playerId && soundOn) sounds.wrong();
    }
    if (p.players !== undefined && (state?.players.length ?? 0) > p.players && g.phase === "lobby" && soundOn) sounds.join();
    prev.current = { phase: g.phase, resultAt: r?.at ?? 0, players: state?.players.length ?? 0 };
  }, [g, soundOn, state?.players.length]);

  useEffect(() => {
    const s = Math.ceil(msLeft / 1000);
    if (soundOn && msLeft > 0 && s <= 3 && s !== lastTick.current) sounds.tick();
    lastTick.current = s;
  }, [msLeft, soundOn]);
}
