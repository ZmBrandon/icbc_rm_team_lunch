"use client";

import type { PublicPlayer } from "@/lib/types";
import { rankNumbers } from "@/lib/logic";

export function Leaderboard({
  players,
  highlightId,
  limit,
  big = false,
  onAdjust,
}: {
  players: PublicPlayer[];
  highlightId?: string | null;
  limit?: number;
  big?: boolean;
  onAdjust?: (playerId: string, delta: number) => void;
}) {
  const ranks = rankNumbers(players);
  const shown = players.slice(0, limit ?? players.length);
  const medal = (r: number) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : `#${r}`);
  return (
    <ol className="flex flex-col gap-2">
      {shown.map((p, i) => (
        <li
          key={p.id}
          className={`anim-slide flex items-center gap-2 rounded-2xl px-3 md:gap-3 md:px-4 ${big ? "py-2 text-lg md:py-3 md:text-2xl" : "py-2 text-base md:text-lg"}
            ${p.id === highlightId ? "bg-yellow-400 text-indigo-950" : "bg-white/10"}`}
          style={{ animationDelay: `${i * 70}ms` }}
        >
          <span className="w-8 shrink-0 text-center font-extrabold md:w-10">{medal(ranks[i])}</span>
          <span className={big ? "text-3xl md:text-4xl" : "text-2xl"}>{p.avatar}</span>
          <span className="flex-1 truncate font-bold">
            {p.name}
            {p.streak >= 3 && <span className="ml-2 anim-wiggle inline-block">🔥</span>}
          </span>
          <span className="shrink-0 font-extrabold tabular-nums">{p.score} <span className="text-sm opacity-70">pts</span></span>
          {onAdjust && (
            <span className="ml-1 flex shrink-0 gap-1 text-sm">
              <button className="btn btn-ghost !px-2 !py-1" onClick={() => onAdjust(p.id, -1)}>−1</button>
              <button className="btn btn-ghost !px-2 !py-1" onClick={() => onAdjust(p.id, 1)}>+1</button>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
