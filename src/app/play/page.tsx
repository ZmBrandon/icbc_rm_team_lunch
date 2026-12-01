"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { getDeviceId, loadName, loadSession, saveName, saveSession, type Session } from "@/lib/client/device";
import { burst } from "@/lib/client/fx";
import { useCountdown, useGameState } from "@/lib/client/useGameState";
import { rankNumbers } from "@/lib/logic";
import type { PublicState } from "@/lib/types";
import { CountdownBar } from "@/components/CountdownBar";
import { Leaderboard } from "@/components/Leaderboard";
import { Media } from "@/components/Media";
import { Options } from "@/components/Options";
import { Sticker } from "@/components/Sticker";

export default function PlayPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage after mount
    setSession(loadSession());
    setReady(true);
  }, []);
  const { state, error, refresh, offset } = useGameState(session?.token ?? null);

  if (!ready || !state) {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Sticker mood="waiting" />
          <p className="opacity-80">{error ? `Connecting… (${error})` : "Loading…"}</p>
        </div>
      </Shell>
    );
  }

  const joined = session && state.me && state.me.id === session.playerId;
  if (!joined || !state.game) {
    return (
      <Shell>
        <JoinForm
          state={state}
          onJoined={(s) => {
            saveSession(s);
            setSession(s);
            void refresh();
          }}
        />
      </Shell>
    );
  }
  return (
    <Shell me={state.me}>
      <Game state={state} token={session!.token} offset={offset} refresh={refresh} />
    </Shell>
  );
}

function Shell({ children, me }: { children: React.ReactNode; me?: PublicState["me"] }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 pt-4">
      <header className="mb-4 flex items-center justify-between">
        <div className="text-xl font-extrabold">🔔 Lunch Buzz</div>
        {me && (
          <div className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-bold">
            <span className="text-xl">{me.avatar}</span>
            <span className="max-w-28 truncate">{me.name}</span>
            <span className="rounded-full bg-yellow-400 px-2 text-indigo-950 tabular-nums">{me.score}</span>
          </div>
        )}
      </header>
      {children}
    </main>
  );
}

function JoinForm({ state, onJoined }: { state: PublicState; onJoined: (s: Session) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askReclaim, setAskReclaim] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage after mount
    setName(loadName());
  }, []);

  const noGame = !state.game || state.game.status === "finished";

  async function join(reclaim = false) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ playerId: string; token: string }>("/api/game/join", {
        body: { name, deviceId: getDeviceId(), reclaim },
      });
      saveName(name);
      setAskReclaim(false);
      onJoined({ ...res, name });
    } catch (e) {
      if (e instanceof ApiError && e.code === "name_taken") setAskReclaim(true);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
      <div className="anim-pop">
        <div className="text-8xl anim-wiggle inline-block">🔔</div>
        <h1 className="mt-2 text-4xl font-extrabold">Join the game</h1>
        {noGame && <p className="mt-2 opacity-80">The host hasn&apos;t opened the game yet. You can enter your name now.</p>}
      </div>
      <form
        className="card flex w-full flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void join();
        }}
      >
        <input
          className="input text-center text-xl font-bold"
          placeholder="Your name"
          maxLength={20}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        {error && <p className="rounded-xl bg-red-500/80 px-3 py-2 font-bold">{error}</p>}
        {askReclaim ? (
          <div className="flex gap-2">
            <button type="button" className="btn btn-yellow flex-1" onClick={() => void join(true)} disabled={busy}>
              Yes, that&apos;s me
            </button>
            <button type="button" className="btn btn-ghost flex-1" onClick={() => { setAskReclaim(false); setError(null); setName(""); }}>
              Pick another name
            </button>
          </div>
        ) : (
          <button className="btn btn-yellow text-xl" disabled={busy || noGame || !name.trim()}>
            {noGame ? "Waiting for host…" : busy ? "Joining…" : "Let's go! 🚀"}
          </button>
        )}
      </form>
      {state.players.length > 0 && !noGame && (
        <p className="opacity-70">{state.players.length} player{state.players.length > 1 ? "s" : ""} already in</p>
      )}
    </div>
  );
}

function Game({
  state,
  token,
  offset,
  refresh,
}: {
  state: PublicState;
  token: string;
  offset: number;
  refresh: () => Promise<void>;
}) {
  const g = state.game!;
  const me = state.me!;
  const q = state.question;
  const msLeft = useCountdown(g.deadlineAt, offset);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const isAuthor = g.authorPlayerIds.includes(me.id);
  const locked = g.lockedPlayerIds.includes(me.id);
  const buzzedPlayer = state.players.find((p) => p.id === g.buzzedPlayerId);
  const iBuzzed = g.phase === "answering" && g.buzzedPlayerId === me.id;

  // Celebrate / commiserate on my own results.
  const lastSeen = useRef<number | null>(null);
  useEffect(() => {
    const r = g.lastResult;
    if (!r || r.at === lastSeen.current) return;
    lastSeen.current = r.at;
    if (r.playerId !== me.id) return;
    if (r.correct) {
      burst();
      navigator.vibrate?.([60, 40, 60]);
    } else {
      navigator.vibrate?.(300);
    }
  }, [g.lastResult, me.id]);

  // Clear the notice when the round changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset per round
    setNotice(null);
  }, [g.round, g.phase]);

  async function doBuzz() {
    if (pending) return;
    setPending(true);
    navigator.vibrate?.(40);
    try {
      const r = await api<{ ok: boolean; reason?: string }>("/api/game/buzz", { body: { round: g.round }, token });
      if (!r.ok) setNotice(r.reason === "too_slow" ? "Too slow! Someone beat you 🐢" : r.reason === "author" ? "That's your question 🤐" : null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
      void refresh();
    }
  }

  async function doAnswer(option: number) {
    if (pending) return;
    setPending(true);
    try {
      await api("/api/game/answer", { body: { round: g.round, option }, token });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
      void refresh();
    }
  }

  if (g.phase === "lobby") {
    return (
      <Center>
        <div className="text-8xl anim-float">{me.avatar}</div>
        <h2 className="text-3xl font-extrabold">You&apos;re in, {me.name}!</h2>
        <p className="opacity-80">Waiting for the host to start… grab some food 🍱</p>
        <p className="text-sm opacity-60">{state.players.length} players joined</p>
      </Center>
    );
  }

  if (g.phase === "finished") {
    const ranks = rankNumbers(state.players);
    const idx = state.players.findIndex((p) => p.id === me.id);
    const rank = ranks[idx];
    return (
      <Center>
        <Sticker mood={rank === 1 ? "trophy" : rank <= 3 ? "correct" : "waiting"} size="text-8xl" />
        <h2 className="text-4xl font-extrabold">{rank === 1 ? "You won! 👑" : `You placed #${rank}`}</h2>
        <p className="text-xl">
          {me.score} points · {me.correctCount} correct · {me.buzzCount} buzzes
        </p>
        <div className="w-full">
          <Leaderboard players={state.players} highlightId={me.id} limit={10} />
        </div>
        <p className="opacity-70">Thanks for playing! 🎉</p>
      </Center>
    );
  }

  if (g.phase === "leaderboard") {
    const idx = state.players.findIndex((p) => p.id === me.id);
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-center text-3xl font-extrabold">Scoreboard 📊</h2>
        <p className="text-center text-xl">You&apos;re #{rankNumbers(state.players)[idx]} with {me.score} pts</p>
        <Leaderboard players={state.players} highlightId={me.id} limit={8} />
      </div>
    );
  }

  if (!q) return <Center><Sticker mood="waiting" /></Center>;

  const live = g.phase !== "reveal";
  const header = (
    <div className={live ? "mb-1" : "mb-3"}>
      <div className="flex justify-between text-sm font-bold opacity-75">
        <span>Question {g.round + 1} / {g.totalRounds}</span>
        <span className="truncate pl-2">{q.category}</span>
      </div>
      <h2 className={`mt-1 font-extrabold leading-snug ${live && !iBuzzed ? "text-xl" : "text-2xl"}`}>{q.prompt}</h2>
    </div>
  );

  if (g.phase === "reveal") {
    const r = g.lastResult;
    const mine = r?.playerId === me.id;
    const who = state.players.find((p) => p.id === r?.playerId);
    let mood: Parameters<typeof Sticker>[0]["mood"] = "nobuzz";
    let line = "Nobody got it!";
    if (r?.correct && mine) { mood = "correct"; line = `Nailed it! +${r.points ?? 100}`; }
    else if (r?.correct) { mood = "correct"; line = `${who?.avatar ?? ""} ${who?.name ?? "Someone"} got it!`; }
    else if (r?.skipped) { mood = "skip"; line = "Skipped"; }
    else if (r?.noBuzz) { mood = "nobuzz"; line = "Nobody buzzed!"; }
    else if (mine) { mood = "wrong"; line = r?.timeout ? "Time's up!" : "Not quite…"; }
    else { mood = "wrong"; line = "Nobody got it!"; }
    return (
      <div className="flex flex-col gap-4">
        {header}
        <div className="flex items-center gap-4">
          <Sticker mood={mood} size="text-6xl" seed={g.round} />
          <div className="text-2xl font-extrabold">{line}</div>
        </div>
        <Options options={q.options} correctOption={state.reveal?.correctOption} pickedOption={mine ? r?.option : null} />
        {state.reveal?.explanation && (
          <div className="card anim-slide p-4">
            <div className="text-sm font-bold uppercase tracking-wider opacity-70">💡 Why</div>
            <p className="text-lg">{state.reveal.explanation}</p>
            {q.authorName && <p className="mt-2 text-sm opacity-70">Question by {q.authorName}</p>}
          </div>
        )}
        <Media url={q.mediaUrl} />
        <p className="text-center text-sm opacity-60">Waiting for the next question…</p>
      </div>
    );
  }

  // reading / open / answering
  return (
    <div className="flex flex-1 flex-col gap-3">
      {header}
      {g.phase === "reading" && <CountdownBar msLeft={msLeft} totalMs={g.settings.read_ms} color="bg-sky-400" />}
      {g.phase === "open" && <CountdownBar msLeft={msLeft} totalMs={g.settings.buzz_ms} />}
      {g.phase === "answering" && <CountdownBar msLeft={msLeft} totalMs={g.settings.answer_ms} color="bg-pink-400" />}

      {iBuzzed ? (
        <div className="flex flex-col gap-3">
          <div className="anim-pop text-center text-2xl font-extrabold">You buzzed! Pick your answer 👇</div>
          <Options options={q.options} onPick={(i) => void doAnswer(i)} />
        </div>
      ) : (
        <>
          <Options options={q.options} compact />
          <div className="mt-auto flex flex-col items-center gap-2 pt-1">
            {isAuthor ? (
              <>
                <Sticker mood="author" size="text-6xl" />
                <p className="text-center text-lg font-bold">This is your question. Sit back and enjoy! 🍿</p>
              </>
            ) : locked ? (
              <>
                <Sticker mood="locked" size="text-6xl" />
                <p className="text-center text-lg font-bold">You&apos;re out for this one.</p>
              </>
            ) : g.phase === "answering" ? (
              <>
                <Sticker mood="buzzed" size="text-6xl" />
                <p className="text-center text-xl font-extrabold">
                  {buzzedPlayer?.avatar} {buzzedPlayer?.name ?? "Someone"} buzzed!
                </p>
              </>
            ) : (
              <BuzzButton disabled={g.phase !== "open" || pending} onBuzz={doBuzz} reading={g.phase === "reading"} />
            )}
            {notice && <p className="anim-shake text-center font-bold text-yellow-300">{notice}</p>}
          </div>
        </>
      )}
    </div>
  );
}

function BuzzButton({ disabled, onBuzz, reading }: { disabled: boolean; onBuzz: () => void; reading: boolean }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        if (!disabled) onBuzz();
      }}
      disabled={disabled}
      className={`flex h-44 w-44 select-none items-center justify-center rounded-full text-4xl font-extrabold tracking-wide transition
        ${reading ? "bg-slate-500 text-white/70" : "bg-red-500 text-white anim-ring shadow-[0_10px_0_#991b1b] active:translate-y-2 active:shadow-[0_2px_0_#991b1b]"}
        disabled:opacity-80`}
      style={{ touchAction: "manipulation" }}
    >
      {reading ? "Ready…" : "BUZZ!"}
    </button>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}
