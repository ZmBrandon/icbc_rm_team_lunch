// Types shared by the server (API routes) and the browser.

export type Phase = "lobby" | "question" | "reveal" | "leaderboard" | "finished";

export const CATEGORIES = [
  "ICBC & Insurance",
  "Records Mgmt (SharePoint, OTCS)",
  "Culture & Fun",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface GameSettings {
  answer_ms: number;
  leaderboard_every: number;
}

export interface AppSettings extends GameSettings {
  submissions_open: boolean;
  question_count: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  /** Number of correct answers (plus any host adjustments). */
  score: number;
  correctCount: number;
  wrongCount: number;
  /** Average seconds to answer, over correct answers (tie-breaker). */
  avgCorrectMs: number | null;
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
    authorPlayerIds: string[];
    /** Who has answered the current question (not what they picked). */
    answeredPlayerIds: string[];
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
  reveal: null | {
    correctOption: number;
    explanation: string;
    /** How many players picked each option. */
    counts: number[];
    correctPlayerIds: string[];
  };
  players: PublicPlayer[];
  me: PublicPlayer | null;
  /** My pick for the current question, if any. */
  myAnswer: number | null;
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
