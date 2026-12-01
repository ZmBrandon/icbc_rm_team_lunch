"use client";

/** Animated emoji "GIF" stickers, so the game has motion without any external media. */
export type Mood = "correct" | "wrong" | "nobuzz" | "buzzed" | "author" | "waiting" | "trophy" | "lobby" | "skip" | "locked" | "fire";

const STICKERS: Record<Mood, { emoji: string[]; anim: string; caption?: string }> = {
  correct: { emoji: ["🎉", "🥳", "🤩"], anim: "anim-pop" },
  wrong: { emoji: ["😬", "🙈", "💥"], anim: "anim-shake" },
  nobuzz: { emoji: ["🦗"], anim: "anim-wiggle", caption: "*crickets*" },
  buzzed: { emoji: ["🔔"], anim: "anim-wiggle" },
  author: { emoji: ["🤐"], anim: "anim-float" },
  waiting: { emoji: ["🍕", "🍜", "🌮"], anim: "anim-float" },
  trophy: { emoji: ["🏆"], anim: "anim-pop" },
  lobby: { emoji: ["🍱"], anim: "anim-float" },
  skip: { emoji: ["⏭️"], anim: "anim-pop" },
  locked: { emoji: ["🔒"], anim: "anim-shake" },
  fire: { emoji: ["🔥"], anim: "anim-wiggle" },
};

export function Sticker({ mood, size = "text-7xl", seed = 0 }: { mood: Mood; size?: string; seed?: number }) {
  const s = STICKERS[mood];
  const emoji = s.emoji[Math.abs(seed) % s.emoji.length];
  return (
    <div className="flex flex-col items-center" aria-hidden>
      <div key={`${mood}-${seed}`} className={`${size} ${s.anim} leading-none drop-shadow-lg`}>
        {emoji}
      </div>
      {s.caption && <div className="mt-1 text-sm italic opacity-70">{s.caption}</div>}
    </div>
  );
}
