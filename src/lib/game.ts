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
  answer_ms_total: string | number;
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

interface AnswerRow {
  player_id: string;
  option: number;
  answered_at: Date;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(sql: Tx = db()): Promise<AppSettings> {
  const [row] = await sql<AppSettings[]>`
    select submissions_open, question_count, answer_ms, leaderboard_every from app_settings where id = 1`;
  if (!row) throw new GameError("no_settings", "Database not initialized. Run supabase/schema.sql.", 500);
  return row;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const allowed: (keyof AppSettings)[] = ["submissions_open", "question_count", "answer_ms", "leaderboard_every"];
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
  const [g] = await sql<GameRow[]>`update games set ${sql(values)} where id = ${id} returning *`;
  return g;
}

async function startQuestion(sql: Tx, g: GameRow, round: number, now: number): Promise<GameRow> {
  return setGame(sql, g.id, {
    status: "playing",
    phase: "question",
    round,
    opened_at: new Date(now),
    deadline_at: new Date(now + g.settings.answer_ms),
  });
}

/** Closes the current question: scores everyone's answers and shows the reveal. */
async function revealQuestion(sql: Tx, g: GameRow): Promise<GameRow> {
  if (g.phase !== "question") return g;
  const q = await gameQuestion(sql, g.id, g.round);
  if (q) {
    const [players, answers] = await Promise.all([
      sql<PlayerRow[]>`select * from players where game_id = ${g.id}`,
      sql<AnswerRow[]>`select player_id, option, answered_at from answers where game_id = ${g.id} and round = ${g.round}`,
    ]);
    const byPlayer = new Map(answers.map((a) => [a.player_id, a]));
    const openedAt = g.opened_at?.getTime() ?? 0;
    for (const p of players) {
      if (isAuthor(p, q)) continue; // authors sit this one out, streak untouched
      const a = byPlayer.get(p.id);
      if (a && a.option === q.correct_option) {
        const ms = Math.max(0, a.answered_at.getTime() - openedAt);
        await sql`update players set score = score + 1, correct_count = correct_count + 1,
                    answer_ms_total = answer_ms_total + ${ms},
                    streak = streak + 1, best_streak = greatest(best_streak, streak + 1)
                  where id = ${p.id}`;
      } else {
        await sql`update players set streak = 0, wrong_count = wrong_count + ${a ? 1 : 0} where id = ${p.id}`;
      }
    }
  }
  return setGame(sql, g.id, { phase: "reveal", deadline_at: null });
}

/** Closes the question if its timer ran out. Call with the game row locked. */
async function applyDue(sql: Tx, g: GameRow, now: number): Promise<GameRow> {
  if (g.phase === "question" && g.deadline_at && g.deadline_at.getTime() <= now) {
    return revealQuestion(sql, g);
  }
  return g;
}

function toPublicPlayer(p: PlayerRow): PublicPlayer {
  const total = Number(p.answer_ms_total);
  return {
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
    correctCount: p.correct_count,
    wrongCount: p.wrong_count,
    avgCorrectMs: p.correct_count > 0 ? Math.round(total / p.correct_count) : null,
    streak: p.streak,
    bestStreak: p.best_streak,
  };
}

async function computeAwards(sql: Tx, g: GameRow, players: PublicPlayer[]): Promise<Award[]> {
  const awards: Award[] = [];
  const correct = players.filter((p) => p.avgCorrectMs !== null);
  if (correct.length) {
    const fastest = [...correct].sort((a, b) => a.avgCorrectMs! - b.avgCorrectMs!)[0];
    awards.push({
      emoji: "⚡",
      title: "Speed Demon",
      winner: `${fastest.avatar} ${fastest.name}`,
      detail: `avg ${(fastest.avgCorrectMs! / 1000).toFixed(1)}s per correct answer`,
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
    where game_id = ${g.id} and idx <= ${g.round} and author_name <> '' and author_name <> 'Quizmaster'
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
  let g = await latestGame(sql);
  if (g && g.phase === "question" && g.deadline_at && g.deadline_at.getTime() <= Date.now()) {
    const id = g.id;
    g = await sql.begin(async (tx) => applyDue(tx, await lockGame(tx, id), Date.now()));
  }
  if (!g) {
    return { serverNow: Date.now(), game: null, question: null, reveal: null, players: [], me: null, myAnswer: null, awards: null };
  }

  const [playerRows, q, meRow, answers] = await Promise.all([
    sql<PlayerRow[]>`select * from players where game_id = ${g.id}`,
    g.round >= 0 ? gameQuestion(sql, g.id, g.round) : Promise.resolve(null),
    playerByToken(sql, token),
    g.round >= 0
      ? sql<AnswerRow[]>`select player_id, option, answered_at from answers where game_id = ${g.id} and round = ${g.round}`
      : Promise.resolve([] as AnswerRow[]),
  ]);
  const players = rankPlayers(playerRows.map(toPublicPlayer));
  const live = q && (g.phase === "question" || g.phase === "reveal");
  const revealed = q && g.phase === "reveal";
  const me = meRow && meRow.game_id === g.id ? toPublicPlayer(meRow) : null;
  const myAnswer = me && live ? (answers.find((a) => a.player_id === me.id)?.option ?? null) : null;

  let reveal: PublicState["reveal"] = null;
  if (revealed && q) {
    const counts = [0, 0, 0, 0];
    for (const a of answers) counts[a.option]++;
    reveal = {
      correctOption: q.correct_option,
      explanation: q.explanation,
      counts,
      correctPlayerIds: answers
        .filter((a) => a.option === q.correct_option)
        .sort((a, b) => a.answered_at.getTime() - b.answered_at.getTime())
        .map((a) => a.player_id),
    };
  }

  return {
    serverNow: Date.now(),
    game: {
      id: g.id,
      status: g.status,
      phase: g.phase,
      round: g.round,
      totalRounds: g.total_rounds,
      deadlineAt: g.deadline_at ? g.deadline_at.getTime() : null,
      authorPlayerIds: q ? playerRows.filter((p) => isAuthor(p, q)).map((p) => p.id) : [],
      answeredPlayerIds: live ? answers.map((a) => a.player_id) : [],
      settings: g.settings,
    },
    question: live && q
      ? { idx: q.idx, category: q.category, prompt: q.prompt, options: q.options, mediaUrl: q.media_url, authorName: q.author_name }
      : null,
    reveal,
    players,
    me,
    myAnswer,
    awards: g.phase === "finished" ? await computeAwards(sql, g, players) : null,
  };
}

/** Opens a new game (lobby). Players can join once this exists. */
export async function createGame(opts: { count?: number; answerSeconds?: number } = {}): Promise<string> {
  const sql = db();
  const settings = await getSettings(sql);
  const n = Math.max(1, Math.min(50, opts.count ?? settings.question_count));
  const answerMs = opts.answerSeconds ? Math.round(opts.answerSeconds * 1000) : settings.answer_ms;
  const pool = await sql<QuestionRow[]>`select * from questions where status = 'approved'`;
  if (pool.length === 0) throw new GameError("no_questions", "The question pool is empty.");
  const picked = pickQuestions(pool, n);
  const gameSettings: GameSettings = { answer_ms: answerMs, leaderboard_every: settings.leaderboard_every };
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
    if (!g || g.status === "finished") {
      throw new GameError("no_game", "The game isn't open yet. It opens at lunch on Thursday, Dec 3!", 404);
    }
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

/** Saves (or changes) a player's pick. Whatever is saved when time runs out counts. */
export async function answer(
  token: string,
  round: number,
  option: number,
): Promise<{ ok: boolean; reason?: string }> {
  const sql = db();
  return sql.begin(async (tx) => {
    const me = await playerByToken(tx, token);
    if (!me) throw new GameError("not_joined", "Please join the game first.", 401);
    const now = Date.now();
    let g = await lockGame(tx, me.game_id);
    g = await applyDue(tx, g, now);
    if (g.round !== round || g.phase !== "question") return { ok: false, reason: "closed" };
    const q = await gameQuestion(tx, g.id, g.round);
    if (q && isAuthor(me, q)) return { ok: false, reason: "author" };
    await tx`insert into answers (game_id, round, player_id, option, answered_at)
             values (${g.id}, ${round}, ${me.id}, ${option}, ${new Date(now)})
             on conflict (game_id, round, player_id) do update set option = excluded.option, answered_at = excluded.answered_at`;
    return { ok: true };
  });
}

export type HostAction =
  | { action: "next" }
  | { action: "reveal" }
  | { action: "finish" }
  | { action: "adjust"; playerId: string; delta: number }
  | { action: "kick"; playerId: string };

export async function hostAction(a: HostAction): Promise<void> {
  const sql = db();
  await sql.begin(async (tx) => {
    const latest = await latestGame(tx, true);
    if (!latest || latest.status === "finished") throw new GameError("no_game", "Open a game first.", 404);
    const now = Date.now();
    let g = await applyDue(tx, latest, now);
    switch (a.action) {
      case "next": {
        if (g.phase === "lobby") {
          await startQuestion(tx, g, 0, now);
        } else if (g.phase === "reveal") {
          const step = afterReveal(g.round, g.total_rounds, g.settings.leaderboard_every);
          if (step === "finished") await setGame(tx, g.id, { status: "finished", phase: "finished", deadline_at: null });
          else if (step === "leaderboard") await setGame(tx, g.id, { phase: "leaderboard", deadline_at: null });
          else await startQuestion(tx, g, g.round + 1, now);
        } else if (g.phase === "leaderboard") {
          await startQuestion(tx, g, g.round + 1, now);
        } else {
          throw new GameError("busy", "Time is still running. Press “Reveal now” to close this question early.");
        }
        break;
      }
      case "reveal": {
        if (g.phase !== "question") throw new GameError("busy", "There's no open question.");
        await revealQuestion(tx, g);
        break;
      }
      case "finish": {
        // Score the open question first so nobody's answer is lost.
        if (g.phase === "question") g = await revealQuestion(tx, g);
        await setGame(tx, g.id, { status: "finished", phase: "finished", deadline_at: null });
        break;
      }
      case "adjust": {
        await tx`update players set score = score + ${Math.trunc(a.delta)} where id = ${a.playerId} and game_id = ${g.id}`;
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
