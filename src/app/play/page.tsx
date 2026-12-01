"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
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
import { HowToPlay, OpensNotice } from "@/components/HowToPlay";
import { BackButton } from "@/components/BackButton";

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
      <Game key={state.game.id} state={state} token={session!.token} offset={offset} refresh={refresh} />
    </Shell>
  );
}

function Shell({ children, me }: { children: React.ReactNode; me?: PublicState["me"] }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 pt-4">
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BackButton />
          <div className="hidden text-xl font-extrabold min-[400px]:block">🔔 Lunch Buzz</div>
        </div>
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
      </div>
      {noGame && <OpensNotice />}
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
            {noGame ? "Not open yet ⏳" : busy ? "Joining…" : "Let's go! 🚀"}
          </button>
        )}
      </form>
      {state.players.length > 0 && !noGame && (
        <p className="opacity-70">{state.players.length} player{state.players.length > 1 ? "s" : ""} already in</p>
      )}
      {noGame && (
        <Link href="/submit" className="btn btn-pink w-full text-lg">✍️ Submit a question meanwhile</Link>
      )}
      <HowToPlay compact seconds={!noGame && state.game ? Math.round(state.game.settings.answer_ms / 1000) : 30} />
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
  const [pick, setPick] = useState<{ round: number; option: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isAuthor = g.authorPlayerIds.includes(me.id);
  const seconds = Math.round(g.settings.answer_ms / 1000);

  // My pick: the optimistic local one for this round, else what the server has.
  const myPick = pick && pick.round === g.round ? pick.option : state.myAnswer;
  const gotIt = g.phase === "reveal" && !!state.reveal?.correctPlayerIds.includes(me.id);

  // Celebrate when the answer is revealed and I got it.
  const celebrated = useRef<number | null>(null);
  useEffect(() => {
    if (g.phase !== "reveal" || celebrated.current === g.round) return;
    celebrated.current = g.round;
    if (gotIt) {
      burst();
      navigator.vibrate?.([60, 40, 60]);
    } else if (!isAuthor) {
      navigator.vibrate?.(200);
    }
  }, [g.phase, g.round, gotIt, isAuthor]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset per question
    setNotice(null);
  }, [g.round, g.phase]);

  async function choose(option: number) {
    setPick({ round: g.round, option });
    navigator.vibrate?.(30);
    try {
      const r = await api<{ ok: boolean; reason?: string }>("/api/game/answer", { body: { round: g.round, option }, token });
      if (!r.ok) setNotice(r.reason === "author" ? "That's your question 🤐" : "Time's up for this one!");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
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
        <HowToPlay compact seconds={seconds} />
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
          {me.score} points · {me.correctCount} correct
        </p>
        <div className="w-full">
          <Leaderboard players={state.players} highlightId={me.id} />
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
        <Leaderboard players={state.players} highlightId={me.id} limit={10} />
      </div>
    );
  }

  if (!q) return <Center><Sticker mood="waiting" /></Center>;

  const header = (
    <div>
      <div className="flex justify-between text-sm font-bold opacity-75">
        <span>Question {g.round + 1} / {g.totalRounds}</span>
        <span className="truncate pl-2">{q.category}</span>
      </div>
      <h2 className="mt-1 text-2xl font-extrabold leading-snug">{q.prompt}</h2>
    </div>
  );

  if (g.phase === "reveal") {
    const total = state.reveal?.counts.reduce((a, b) => a + b, 0) ?? 0;
    const right = state.reveal?.correctPlayerIds.length ?? 0;
    let mood: Parameters<typeof Sticker>[0]["mood"];
    let line: string;
    if (isAuthor) { mood = "author"; line = "Your question! How did everyone do?"; }
    else if (gotIt) { mood = "correct"; line = "Correct! +1"; }
    else if (myPick == null) { mood = "nobuzz"; line = "No answer this time"; }
    else { mood = "wrong"; line = "Not quite…"; }
    return (
      <div className="flex flex-col gap-4">
        {header}
        <div className="flex items-center gap-4">
          <Sticker mood={mood} size="text-6xl" seed={g.round} />
          <div>
            <div className="text-2xl font-extrabold">{line}</div>
            <div className="opacity-75">{right} of {total} got it right</div>
          </div>
        </div>
        <Options options={q.options} correctOption={state.reveal?.correctOption} selected={myPick} counts={state.reveal?.counts} />
        {state.reveal?.explanation && (
          <div className="card anim-slide p-4">
            <div className="text-sm font-bold uppercase tracking-wider opacity-70">💡 Why</div>
            <p className="text-lg">{state.reveal.explanation}</p>
            {q.authorName && q.authorName !== "Quizmaster" && <p className="mt-2 text-sm opacity-70">Question by {q.authorName}</p>}
          </div>
        )}
        <Media url={q.mediaUrl} />
        <p className="text-center text-sm opacity-60">Waiting for the next question…</p>
      </div>
    );
  }

  // question phase
  return (
    <div className="flex flex-1 flex-col gap-4">
      {header}
      <CountdownBar msLeft={msLeft} totalMs={g.settings.answer_ms} />
      <Media url={q.mediaUrl} className="max-h-40" />
      {isAuthor ? (
        <>
          <Options options={q.options} disabled />
          <div className="flex flex-col items-center gap-2 pt-2 text-center">
            <Sticker mood="author" size="text-6xl" />
            <p className="text-lg font-bold">This is your question. Sit back and enjoy! 🍿</p>
          </div>
        </>
      ) : (
        <>
          <Options options={q.options} selected={myPick} onPick={(i) => void choose(i)} disabled={msLeft <= 0} />
          <p className="text-center font-bold">
            {myPick == null ? "Tap an answer 👆" : "✓ Answer saved. You can change it until time's up."}
          </p>
        </>
      )}
      {notice && <p className="anim-shake text-center font-bold text-yellow-300">{notice}</p>}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}
