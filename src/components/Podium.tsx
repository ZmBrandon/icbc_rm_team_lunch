"use client";

import type { Award, PublicPlayer } from "@/lib/types";

export function Podium({ players, awards }: { players: PublicPlayer[]; awards: Award[] | null }) {
  const [first, second, third] = players;
  const col = (p: PublicPlayer | undefined, place: number, height: string, delay: number) => (
    <div className="flex w-1/3 max-w-[220px] flex-col items-center justify-end">
      {p && (
        <div className="anim-pop flex flex-col items-center" style={{ animationDelay: `${delay + 600}ms` }}>
          <div className={`${place === 1 ? "text-5xl md:text-7xl anim-float" : "text-4xl md:text-5xl"}`}>{p.avatar}</div>
          <div className="mt-1 max-w-full truncate text-base font-extrabold md:text-xl">{p.name}</div>
          <div className="text-sm opacity-80 tabular-nums md:text-lg">{p.score} pts</div>
        </div>
      )}
      <div
        className={`anim-rise mt-2 flex w-full items-start justify-center rounded-t-2xl pt-3 text-3xl font-extrabold md:text-5xl
          ${place === 1 ? "bg-yellow-400 text-indigo-950" : place === 2 ? "bg-slate-300 text-indigo-950" : "bg-amber-700"}`}
        style={{ height, animationDelay: `${delay}ms` }}
      >
        {place}
      </div>
    </div>
  );
  return (
    <div className="flex w-full flex-col items-center gap-8">
      <div className="flex w-full items-end justify-center gap-3">
        {col(second, 2, "clamp(5rem, 18vw, 9rem)", 400)}
        {col(first, 1, "clamp(7rem, 26vw, 13rem)", 900)}
        {col(third, 3, "clamp(3.5rem, 12vw, 6rem)", 0)}
      </div>
      {awards && awards.length > 0 && (
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {awards.map((a, i) => (
            <div key={a.title} className="card anim-slide flex items-center gap-4 p-4" style={{ animationDelay: `${1500 + i * 200}ms` }}>
              <div className="text-4xl">{a.emoji}</div>
              <div>
                <div className="text-sm uppercase tracking-wider opacity-70">{a.title}</div>
                <div className="text-xl font-extrabold">{a.winner}</div>
                <div className="text-sm opacity-80">{a.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
