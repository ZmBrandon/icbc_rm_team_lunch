import "server-only";
import { db, type Tx } from "./db";
import { sha256, newPlayerToken } from "./auth";
import {
  AVATARS,
  afterReveal,
  buildOptions,
  cleanName,
  isAuthor,
  nameKey,
  pickQuestions,
  rankPlayers,
  shuffle,
} from "./logic";
import type {
  AppSettings,
  Award,
  GameSettings,
  LastResult,
  Phase,
  PublicPlayer,
  PublicState,
  QuestionRow,
} from "./types";

export class GameError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

interface GameRow {
  id: string;
  status: "lobby" | "playing" | "finished";
  phase: Phase;
  round: number;
  total_rounds: number;
  deadline_at: Date | null;
  opened_at: Date | null;
  buzz_remaining_ms: number | null;
  buzzed_player_id: string | null;
  locked_player_ids: string[];
  last_result: LastResult | null;
  settings: GameSettings;
  created_at: Date;
}

interface PlayerRow {
  id: string;
  game_id: string;
  name: string;
  name_key: string;
  avatar: string;
  device_id: string | null;
  score: number;
  correct_count: number;
  wrong_count: number;
  buzz_count: number;
  buzz_ms_total: string | number;
  streak: number;
  best_streak: number;
}

interface GameQuestionRow {
  game_id: string;
  idx: number;
  category: string;
  prompt: string;
  options: string[];
  correct_option: number;
  explanation: string;
  media_url: string | null;
  author_name: string;
  author_device_id: string | null;
}

const TIMED: Phase[] = ["reading", "open", "answering"];

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(sql: Tx = db()): Promise<AppSettings> {
  const [row] = await sql<AppSettings[]>`select * from app_settings where id = 1`;
  if (!row) throw new GameError("no_settings", "Database not initialized. Run supabase/schema.sql.", 500);
  return row;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const allowed: (keyof AppSettings)[] = [
    "submissions_open",
    "question_count",
    "correct_points",
    "wrong_penalty",
    "read_ms",
    "buzz_ms",
    "answer_ms",
    "leaderboard_every",
  ];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  if (Object.keys(clean).length === 0) return getSettings();
  const sql = db();
  await sql`update app_settings set ${sql(clean)} where id = 1`;
  return getSettings();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function latestGame(sql: Tx, lock = false): Promise<GameRow | null> {
  const rows = lock
    ? await sql<GameRow[]>`select * from games order by created_at desc limit 1 for update`
    : await sql<GameRow[]>`select * from games order by created_at desc limit 1`;
  return rows[0] ?? null;
}

async function lockGame(sql: Tx, id: string): Promise<GameRow> {
  const [g] = await sql<GameRow[]>`select * from games where id = ${id} for update`;
  if (!g) throw new GameError("no_game", "Game not found", 404);
  return g;
}

async function gameQuestion(sql: Tx, gameId: string, idx: number): Promise<GameQuestionRow | null> {
  const [q] = await sql<GameQuestionRow[]>`
    select * from game_questions where game_id = ${gameId} and idx = ${idx}`;
  return q ?? null;
}

async function playerByToken(sql: Tx, token: string | null | undefined): Promise<PlayerRow | null> {
  if (!token) return null;
  const [p] = await sql<PlayerRow[]>`select * from players where token_hash = ${sha256(token)}`;
  return p ?? null;
}

async function setGame(sql: Tx, id: string, patch: Partial<GameRow>): Promise<GameRow> {
  const values: Record<string, unknown> = { ...patch, updated_at: new Date() };
  if ("last_result" in patch) values.last_result = patch.last_result === null ? null : sql.json(patch.last_result as never);
  const [g] = await sql<GameRow[]>`update games set ${sql(values)} where id = ${id} returning *`;
  return g;
}

async function startRound(sql: Tx, g: GameRow, round: number, now: number): Promise<GameRow> {
  return setGame(sql, g.id, {
    status: "playing",
    phase: "reading",
    round,
    deadline_at: new Date(now + g.settings.read_ms),
    opened_at: null,
    buzz_remaining_ms: null,
    buzzed_player_id: null,
    locked_player_ids: [],
    last_result: null,
  });
}

/** Players who could still buzz on this round. */
async function eligibleCount(sql: Tx, g: GameRow, q: GameQuestionRow): Promise<number> {
  const players = await sql<PlayerRow[]>`select * from players where game_id = ${g.id}`;
  return players.filter((p) => !g.locked_player_ids.includes(p.id) && !isAuthor(p, q)).length;
}

async function logEvent(sql: Tx, g: GameRow, playerId: string | null, type: string, msAfterOpen: number | null) {
  await sql`insert into events (game_id, round, player_id, type, ms_after_open)
            values (${g.id}, ${g.round}, ${playerId}, ${type}, ${msAfterOpen})`;
}

/** Penalizes the buzzed player and either reopens buzzing or reveals the answer. */
async function applyWrong(
  sql: Tx,
  g: GameRow,
  q: GameQuestionRow,
  playerId: string,
  option: number | null,
  now: number,
): Promise<GameRow> {
  const penalty = g.settings.wrong_penalty;
  await sql`update players set score = score - ${penalty}, wrong_count = wrong_count + 1, streak = 0
            where id = ${playerId}`;
  await logEvent(sql, g, playerId, option === null ? "timeout" : "wrong", null);
  const locked = [...g.locked_player_ids, playerId];
  const result: LastResult = {
    playerId,
    correct: false,
    option,
    timeout: option === null,
    points: -penalty,
    at: now,
  };
  const remaining = g.buzz_remaining_ms ?? 0;
  const lockedGame = { ...g, locked_player_ids: locked };
  const left = await eligibleCount(sql, lockedGame, q);
  if (left > 0 && remaining > 1000) {
    return setGame(sql, g.id, {
      phase: "open",
      locked_player_ids: locked,
      buzzed_player_id: null,
      deadline_at: new Date(now + remaining),
      opened_at: new Date(now),
      buzz_remaining_ms: null,
      last_result: result,
    });
  }
  return setGame(sql, g.id, {
    phase: "reveal",
    locked_player_ids: locked,
    deadline_at: null,
    last_result: result,
  });
}

/** Moves the game forward if the current timed phase has run out. Call with the row locked. */
async function applyDue(sql: Tx, g: GameRow, now: number): Promise<GameRow> {
  for (let guard = 0; guard < 5; guard++) {
    if (!TIMED.includes(g.phase) || !g.deadline_at || g.deadline_at.getTime() > now) return g;
    if (g.phase === "reading") {
      g = await setGame(sql, g.id, {
        phase: "open",
        opened_at: g.deadline_at,
        deadline_at: new Date(g.deadline_at.getTime() + g.settings.buzz_ms),
      });
    } else if (g.phase === "open") {
      g = await setGame(sql, g.id, {
        phase: "reveal",
        deadline_at: null,
        last_result: { playerId: null, correct: false, option: null, noBuzz: true, at: now },
      });
    } else {
      const q = await gameQuestion(sql, g.id, g.round);
      if (!q || !g.buzzed_player_id) {
        g = await setGame(sql, g.id, { phase: "reveal", deadline_at: null });
      } else {
        g = await applyWrong(sql, g, q, g.buzzed_player_id, null, now);
      }
    }
  }
  return g;
}

function toPublicPlayer(p: PlayerRow): PublicPlayer {
  const total = Number(p.buzz_ms_total);
  return {
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
    correctCount: p.correct_count,
    wrongCount: p.wrong_count,
    buzzCount: p.buzz_count,
    avgBuzzMs: p.buzz_count > 0 ? Math.round(total / p.buzz_count) : null,
    streak: p.streak,
    bestStreak: p.best_streak,
  };
}

async function computeAwards(sql: Tx, g: GameRow, players: PublicPlayer[]): Promise<Award[]> {
  const awards: Award[] = [];
  const buzzers = players.filter((p) => p.avgBuzzMs !== null);
  if (buzzers.length) {
    const fastest = [...buzzers].sort((a, b) => a.avgBuzzMs! - b.avgBuzzMs!)[0];
    awards.push({
      emoji: "⚡",
      title: "Fastest Finger",
      winner: `${fastest.avatar} ${fastest.name}`,
      detail: `avg ${(fastest.avgBuzzMs! / 1000).toFixed(2)}s to buzz`,
    });
    const brave = [...buzzers].sort((a, b) => b.buzzCount - a.buzzCount)[0];
    awards.push({
      emoji: "🦸",
      title: "Brave Buzzer",
      winner: `${brave.avatar} ${brave.name}`,
      detail: `${brave.buzzCount} buzzes`,
    });
  }
  const streaker = [...players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (streaker && streaker.bestStreak >= 2) {
    awards.push({
      emoji: "🔥",
      title: "On Fire",
      winner: `${streaker.avatar} ${streaker.name}`,
      detail: `${streaker.bestStreak} correct in a row`,
    });
  }
  const authors = await sql<{ author_name: string; n: number }[]>`
    select author_name, count(*)::int as n from game_questions
    where game_id = ${g.id} and author_name <> '' and author_name <> 'Quizmaster'
    group by author_name order by n desc limit 1`;
  if (authors[0]) {
    awards.push({
      emoji: "✍️",
      title: "Question Master",
      winner: authors[0].author_name,
      detail: `${authors[0].n} question${authors[0].n > 1 ? "s" : ""} in today's game`,
    });
  }
  return awards;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function getState(token?: string | null): Promise<PublicState> {
  const sql = db();
  const now = Date.now();
  let g = await latestGame(sql);
  if (g && TIMED.includes(g.phase) && g.deadline_at && g.deadline_at.getTime() <= now) {
    const id = g.id;
    g = await sql.begin(async (tx) => applyDue(tx, await lockGame(tx, id), Date.now()));
  }
  const empty: PublicState = {
    serverNow: Date.now(),
    game: null,
    question: null,
    reveal: null,
    players: [],
    me: null,
    awards: null,
  };
  if (!g) return empty;

  const [playerRows, q, meRow] = await Promise.all([
    sql<PlayerRow[]>`select * from players where game_id = ${g.id}`,
    g.round >= 0 ? gameQuestion(sql, g.id, g.round) : Promise.resolve(null),
    playerByToken(sql, token),
  ]);
  const players = rankPlayers(playerRows.map(toPublicPlayer));
  const showQuestion = q && !["lobby", "finished", "leaderboard"].includes(g.phase);
  const revealed = q && ["reveal", "leaderboard", "finished"].includes(g.phase);
  const me = meRow && meRow.game_id === g.id ? toPublicPlayer(meRow) : null;

  return {
    serverNow: Date.now(),
    game: {
      id: g.id,
      status: g.status,
      phase: g.phase,
      round: g.round,
      totalRounds: g.total_rounds,
      deadlineAt: g.deadline_at ? g.deadline_at.getTime() : null,
      buzzedPlayerId: g.buzzed_player_id,
      authorPlayerIds: q ? playerRows.filter((p) => isAuthor(p, q)).map((p) => p.id) : [],
      lockedPlayerIds: g.locked_player_ids,
      lastResult: g.last_result,
      settings: g.settings,
    },
    question:
      showQuestion && q
        ? {
            idx: q.idx,
            category: q.category,
            prompt: q.prompt,
            options: q.options,
            mediaUrl: q.media_url,
            authorName: q.author_name,
          }
        : null,
    reveal: revealed && q ? { correctOption: q.correct_option, explanation: q.explanation } : null,
    players,
    me,
    awards: g.phase === "finished" ? await computeAwards(sql, g, players) : null,
  };
}

export async function createGame(count?: number): Promise<string> {
  const sql = db();
  const settings = await getSettings(sql);
  const n = Math.max(1, Math.min(50, count ?? settings.question_count));
  const pool = await sql<QuestionRow[]>`select * from questions where status = 'approved'`;
  if (pool.length === 0) throw new GameError("no_questions", "The question pool is empty.");
  const picked = pickQuestions(pool, n);
  const gameSettings: GameSettings = {
    correct_points: settings.correct_points,
    wrong_penalty: settings.wrong_penalty,
    read_ms: settings.read_ms,
    buzz_ms: settings.buzz_ms,
    answer_ms: settings.answer_ms,
    leaderboard_every: settings.leaderboard_every,
  };
  return sql.begin(async (tx) => {
    await tx`update games set status = 'finished', phase = 'finished' where status <> 'finished'`;
    const [g] = await tx<{ id: string }[]>`
      insert into games (total_rounds, settings) values (${picked.length}, ${tx.json(gameSettings as never)})
      returning id`;
    const rows = picked.map((q, idx) => {
      const { options, correctOption } = buildOptions(q.correct_answer, q.wrong_answers);
      return {
        game_id: g.id,
        idx,
        question_id: q.id,
        category: q.category,
        prompt: q.prompt,
        options,
        correct_option: correctOption,
        explanation: q.explanation,
        media_url: q.media_url,
        author_name: q.author_name,
        author_device_id: q.author_device_id,
      };
    });
    await tx`insert into game_questions ${tx(rows)}`;
    return g.id;
  });
}

export async function joinGame(
  rawName: string,
  deviceId: string | null,
  reclaim: boolean,
): Promise<{ playerId: string; token: string }> {
  const name = cleanName(rawName);
  if (name.length < 1 || name.length > 20) throw new GameError("bad_name", "Name must be 1–20 characters.");
  const key = nameKey(name);
  const sql = db();
  return sql.begin(async (tx) => {
    const g = await latestGame(tx, true);
    if (!g || g.status === "finished") throw new GameError("no_game", "No game is running yet. Hang tight!", 404);
    const players = await tx<PlayerRow[]>`select * from players where game_id = ${g.id}`;
    const { token, hash } = newPlayerToken();

    const sameName = players.find((p) => p.name_key === key);
    const sameDevice = deviceId ? players.find((p) => p.device_id === deviceId) : undefined;

    if (sameName && sameName.device_id !== deviceId && !reclaim) {
      throw new GameError("name_taken", `"${name}" is already in the game. Is that you on another device?`, 409);
    }
    const existing = sameName ?? sameDevice;
    if (existing) {
      await tx`update players set token_hash = ${hash}, device_id = ${deviceId}, name = ${name}, name_key = ${key}
               where id = ${existing.id}`;
      return { playerId: existing.id, token };
    }
    const used = new Set(players.map((p) => p.avatar));
    const avatar = shuffle(AVATARS.filter((a) => !used.has(a)))[0] ?? shuffle(AVATARS)[0];
    const [p] = await tx<{ id: string }[]>`
      insert into players (game_id, name, name_key, avatar, device_id, token_hash)
      values (${g.id}, ${name}, ${key}, ${avatar}, ${deviceId}, ${hash}) returning id`;
    return { playerId: p.id, token };
  });
}

export async function buzz(token: string, round: number): Promise<{ ok: boolean; reason?: string }> {
  const sql = db();
  return sql.begin(async (tx) => {
    const me = await playerByToken(tx, token);
    if (!me) throw new GameError("not_joined", "Please join the game first.", 401);
    const now = Date.now();
    let g = await lockGame(tx, me.game_id);
    g = await applyDue(tx, g, now);
    if (g.round !== round) return { ok: false, reason: "wrong_round" };
    if (g.phase === "answering") return { ok: false, reason: "too_slow" };
    if (g.phase !== "open") return { ok: false, reason: "not_open" };
    if (g.locked_player_ids.includes(me.id)) return { ok: false, reason: "locked" };
    const q = await gameQuestion(tx, g.id, g.round);
    if (q && isAuthor(me, q)) return { ok: false, reason: "author" };
    const msAfterOpen = g.opened_at ? Math.max(0, now - g.opened_at.getTime()) : 0;
    await setGame(tx, g.id, {
      phase: "answering",
      buzzed_player_id: me.id,
      buzz_remaining_ms: Math.max(0, (g.deadline_at?.getTime() ?? now) - now),
      deadline_at: new Date(now + g.settings.answer_ms),
    });
    await tx`update players set buzz_count = buzz_count + 1, buzz_ms_total = buzz_ms_total + ${msAfterOpen}
             where id = ${me.id}`;
    await logEvent(tx, g, me.id, "buzz", msAfterOpen);
    return { ok: true };
  });
}

export async function answer(
  token: string,
  round: number,
  option: number,
): Promise<{ ok: boolean; correct?: boolean; reason?: string }> {
  const sql = db();
  return sql.begin(async (tx) => {
    const me = await playerByToken(tx, token);
    if (!me) throw new GameError("not_joined", "Please join the game first.", 401);
    const now = Date.now();
    let g = await lockGame(tx, me.game_id);
    g = await applyDue(tx, g, now);
    if (g.round !== round || g.phase !== "answering" || g.buzzed_player_id !== me.id) {
      return { ok: false, reason: "not_your_turn" };
    }
    const q = await gameQuestion(tx, g.id, g.round);
    if (!q) return { ok: false, reason: "no_question" };
    if (option === q.correct_option) {
      const pts = g.settings.correct_points;
      await tx`update players set score = score + ${pts}, correct_count = correct_count + 1,
                 streak = streak + 1, best_streak = greatest(best_streak, streak + 1)
               where id = ${me.id}`;
      await logEvent(tx, g, me.id, "correct", null);
      await setGame(tx, g.id, {
        phase: "reveal",
        deadline_at: null,
        last_result: { playerId: me.id, correct: true, option, points: pts, at: now },
      });
      return { ok: true, correct: true };
    }
    await applyWrong(tx, g, q, me.id, option, now);
    return { ok: true, correct: false };
  });
}

export type HostAction =
  | { action: "next" }
  | { action: "skip" }
  | { action: "end" }
  | { action: "adjust"; playerId: string; delta: number }
  | { action: "kick"; playerId: string };

export async function hostAction(a: HostAction): Promise<void> {
  const sql = db();
  await sql.begin(async (tx) => {
    const latest = await latestGame(tx, true);
    if (!latest) throw new GameError("no_game", "Create a game first.", 404);
    const now = Date.now();
    const g = await applyDue(tx, latest, now);
    switch (a.action) {
      case "next": {
        if (g.phase === "lobby") {
          await startRound(tx, g, 0, now);
        } else if (g.phase === "reveal") {
          const nextStep = afterReveal(g.round, g.total_rounds, g.settings.leaderboard_every);
          if (nextStep === "finished") {
            await setGame(tx, g.id, { status: "finished", phase: "finished", deadline_at: null });
          } else if (nextStep === "leaderboard") {
            await setGame(tx, g.id, { phase: "leaderboard", deadline_at: null });
          } else {
            await startRound(tx, g, g.round + 1, now);
          }
        } else if (g.phase === "leaderboard") {
          await startRound(tx, g, g.round + 1, now);
        } else {
          throw new GameError("busy", "Wait for this question to finish (or press Skip).");
        }
        break;
      }
      case "skip": {
        if (!TIMED.includes(g.phase)) throw new GameError("busy", "Nothing to skip right now.");
        await setGame(tx, g.id, {
          phase: "reveal",
          deadline_at: null,
          last_result: { playerId: null, correct: false, option: null, skipped: true, at: now },
        });
        break;
      }
      case "end": {
        await setGame(tx, g.id, { status: "finished", phase: "finished", deadline_at: null });
        break;
      }
      case "adjust": {
        const delta = Math.trunc(a.delta);
        await tx`update players set score = score + ${delta} where id = ${a.playerId} and game_id = ${g.id}`;
        break;
      }
      case "kick": {
        await tx`delete from players where id = ${a.playerId} and game_id = ${g.id}`;
        break;
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Question pool
// ---------------------------------------------------------------------------

export interface QuestionPatch {
  category?: string;
  prompt?: string;
  correctAnswer?: string;
  wrongAnswers?: string[];
  explanation?: string;
  mediaUrl?: string | null;
  authorName?: string;
  status?: "approved" | "rejected";
}

export function patchToColumns(p: QuestionPatch): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if (p.category !== undefined) c.category = p.category;
  if (p.prompt !== undefined) c.prompt = p.prompt;
  if (p.correctAnswer !== undefined) c.correct_answer = p.correctAnswer;
  if (p.wrongAnswers !== undefined) c.wrong_answers = p.wrongAnswers;
  if (p.explanation !== undefined) c.explanation = p.explanation;
  if (p.mediaUrl !== undefined) c.media_url = p.mediaUrl || null;
  if (p.authorName !== undefined) c.author_name = p.authorName;
  if (p.status !== undefined) c.status = p.status;
  return c;
}
