"use client";

const LETTERS = ["A", "B", "C", "D"];
const COLORS = ["bg-rose-500", "bg-sky-500", "bg-amber-500", "bg-emerald-500"];

export function Options({
  options,
  correctOption,
  pickedOption,
  onPick,
  big = false,
  compact = false,
}: {
  options: string[];
  correctOption?: number | null;
  pickedOption?: number | null;
  onPick?: (i: number) => void;
  big?: boolean;
  compact?: boolean;
}) {
  const revealed = correctOption !== undefined && correctOption !== null;
  return (
    <div className={`grid ${compact ? "gap-2" : "gap-3"} ${big || compact ? "grid-cols-2" : "grid-cols-1"}`}>
      {options.map((opt, i) => {
        const isCorrect = revealed && i === correctOption;
        const isWrongPick = revealed && pickedOption === i && i !== correctOption;
        const dim = revealed && !isCorrect;
        const Tag = onPick ? "button" : "div";
        return (
          <Tag
            key={i}
            {...(onPick ? { onClick: () => onPick(i), type: "button" as const } : {})}
            className={`flex items-center gap-3 rounded-2xl px-4 text-left font-bold shadow-lg transition
              ${big ? "py-5 text-2xl md:text-3xl" : compact ? "gap-2 !px-2 py-2 text-sm" : "py-4 text-lg"}
              ${COLORS[i]} ${dim ? "opacity-35" : ""} ${isCorrect ? "ring-4 ring-white anim-pop" : ""}
              ${isWrongPick ? "anim-shake line-through" : ""} ${onPick ? "active:scale-95" : ""}`}
          >
            <span className={`flex shrink-0 items-center justify-center rounded-full bg-white/25 font-extrabold ${big ? "h-12 w-12" : compact ? "h-6 w-6 text-xs" : "h-9 w-9"}`}>
              {isCorrect ? "✓" : LETTERS[i]}
            </span>
            <span className="leading-tight">{opt}</span>
          </Tag>
        );
      })}
    </div>
  );
}
