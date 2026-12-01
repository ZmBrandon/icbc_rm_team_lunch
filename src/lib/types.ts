// Types shared by the server (API routes) and the browser.

export type Phase =
  | "lobby"
  | "reading"
  | "open"
  | "answering"
  | "reveal"
  | "leaderboard"
  | "finished";

export const CATEGORIES = [
  "ICBC & Insurance",
  "Records Mgmt (SharePoint, OTCS)",
  "Culture & Fun",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface GameSettings {
  correct_points: number;
  wrong_penalty: number;
  read_ms: number;
  buzz_ms: number;
  answer_ms: number;
  leaderboard_every: number;
}

export interface AppSettings extends GameSettings {
  submissions_open: boolean;
  question_count: number;
}

export interface LastResult {
  playerId: string | null;
  correct: boolean;
  option: number | null;
  timeout?: boolean;
  noBuzz?: boolean;
  skipped?: boolean;
  points?: number;
  at: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  score: number;
  correctCount: number;
  wrongCount: number;
  buzzCount: number;
  avgBuzzMs: number | null;
  streak: number;
  bestStreak: number;
}

export interface Award {
  emoji: string;
  title: string;
  winner: string;
  detail: string;
}

export interface PublicState {
  serverNow: number;
  game: null | {
    id: string;
    status: "lobby" | "playing" | "finished";
    phase: Phase;
    round: number;
    totalRounds: number;
    deadlineAt: number | null;
    buzzedPlayerId: string | null;
    authorPlayerIds: string[];
    lockedPlayerIds: string[];
    lastResult: LastResult | null;
    settings: GameSettings;
  };
  question: null | {
    idx: number;
    category: string;
    prompt: string;
    options: string[];
    mediaUrl: string | null;
    authorName: string;
  };
  /** Only present once the current question is revealed. */
  reveal: null | { correctOption: number; explanation: string };
  players: PublicPlayer[];
  me: PublicPlayer | null;
  awards: Award[] | null;
}

export interface QuestionInput {
  category: string;
  prompt: string;
  correctAnswer: string;
  wrongAnswers: string[];
  explanation: string;
  mediaUrl?: string | null;
  authorName: string;
}

export interface QuestionRow {
  id: string;
  category: string;
  prompt: string;
  correct_answer: string;
  wrong_answers: string[];
  explanation: string;
  media_url: string | null;
  author_name: string;
  author_device_id: string | null;
  status: "approved" | "rejected";
  is_seed: boolean;
  created_at: Date;
}
