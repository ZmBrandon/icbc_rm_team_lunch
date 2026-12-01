// Pure game helpers (no database), unit-tested in logic.test.ts.

export const AVATARS = [
  "🦊", "🐼", "🐯", "🦁", "🐸", "🐵", "🐨", "🐷", "🐙", "🦄",
  "🐳", "🦉", "🐧", "🐢", "🦖", "🐝", "🦩", "🐿️", "🦦", "🐻",
];

/** Normalizes a display name so "  Alice  Wong" and "alice wong" match. */
export function nameKey(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ");
}

/** Fisher–Yates shuffle; returns a new array. `rand` is injectable for tests. */
export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffles the correct answer in with the wrong ones and reports where it landed. */
export function buildOptions(
  correct: string,
  wrong: readonly string[],
  rand: () => number = Math.random,
): { options: string[]; correctOption: number } {
  const tagged = shuffle(
    [{ text: correct, ok: true }, ...wrong.map((text) => ({ text, ok: false }))],
    rand,
  );
  return { options: tagged.map((t) => t.text), correctOption: tagged.findIndex((t) => t.ok) };
}

/**
 * Picks the questions for a game: player submissions first (they're the fun part),
 * then seed questions to fill up, then shuffles the final order.
 */
export function pickQuestions<T extends { is_seed: boolean }>(
  pool: readonly T[],
  count: number,
  rand: () => number = Math.random,
): T[] {
  const submitted = shuffle(pool.filter((q) => !q.is_seed), rand);
  const seeds = shuffle(pool.filter((q) => q.is_seed), rand);
  return shuffle([...submitted, ...seeds].slice(0, count), rand);
}

/** Whether a player is the author of a question (same device, or same name). */
export function isAuthor(
  player: { device_id: string | null; name_key: string },
  question: { author_device_id: string | null; author_name: string },
): boolean {
  if (player.device_id && question.author_device_id && player.device_id === question.author_device_id) {
    return true;
  }
  const authorKey = nameKey(question.author_name ?? "");
  return authorKey !== "" && authorKey === player.name_key;
}

/** What happens after the host presses "Next" on a reveal screen. */
export function afterReveal(
  round: number,
  totalRounds: number,
  leaderboardEvery: number,
): "finished" | "leaderboard" | "next" {
  if (round + 1 >= totalRounds) return "finished";
  if (leaderboardEvery > 0 && (round + 1) % leaderboardEvery === 0) return "leaderboard";
  return "next";
}

type Rankable = { score: number; avgCorrectMs: number | null; name: string };

function tieKey(p: Rankable): number {
  return p.avgCorrectMs ?? Number.MAX_SAFE_INTEGER;
}

/** Players ranked by score, then by faster average time on correct answers, then name. */
export function rankPlayers<T extends Rankable>(players: readonly T[]): T[] {
  return [...players].sort((a, b) => b.score - a.score || tieKey(a) - tieKey(b) || a.name.localeCompare(b.name));
}

/** Rank numbers with ties ("1, 2, 2, 4"); equal score and equal speed share a place. */
export function rankNumbers(players: readonly Rankable[]): number[] {
  return players.map((p, i) => {
    let r = i;
    while (r > 0 && players[r - 1].score === p.score && tieKey(players[r - 1]) === tieKey(p)) r--;
    return r + 1;
  });
}

const URL_RE = /^https:\/\/[^\s]+$/i;
export function isSafeMediaUrl(url: string | null | undefined): boolean {
  return !!url && URL_RE.test(url) && url.length <= 600;
}
