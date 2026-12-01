"use client";

const LETTERS = ["A", "B", "C", "D"];
const COLORS = ["bg-rose-500", "bg-sky-500", "bg-amber-500", "bg-emerald-500"];

export function Options({
  options,
  correctOption,
  selected,
  onPick,
  counts,
  big = false,
  disabled = false,
}: {
  options: string[];
  correctOption?: number | null;
  /** The viewer's own pick. */
  selected?: number | null;
  onPick?: (i: number) => void;
  /** How many people picked each option (shown after reveal). */
  counts?: number[];
  big?: boolean;
  disabled?: boolean;
}) {
  const revealed = correctOption !== undefined && correctOption !== null;
  return (
    <div className={`grid gap-3 ${big ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
      {options.map((opt, i) => {
        const isCorrect = revealed && i === correctOption;
        const isSelected = selected === i;
        const isWrongPick = revealed && isSelected && !isCorrect;
        const dim = revealed ? !isCorrect && !isWrongPick : selected != null && !isSelected;
        const clickable = !!onPick && !disabled && !revealed;
        return (
          <button
            key={i}
            type="button"
            disabled={!clickable}
            onClick={() => clickable && onPick?.(i)}
            className={`relative flex items-center gap-3 rounded-2xl px-4 text-left font-bold shadow-lg transition disabled:cursor-default
              ${big ? "py-3 text-lg md:py-5 md:text-3xl" : "py-4 text-lg"}
              ${COLORS[i]} ${dim ? "opacity-40" : ""}
              ${isCorrect ? "ring-4 ring-white anim-pop" : ""}
              ${isSelected && !revealed ? "scale-[1.03] ring-4 ring-yellow-300" : ""}
              ${isWrongPick ? "anim-shake ring-4 ring-red-300" : ""}
              ${clickable ? "active:scale-95" : ""}`}
          >
            <span className={`flex shrink-0 items-center justify-center rounded-full bg-white/25 font-extrabold ${big ? "h-9 w-9 md:h-12 md:w-12" : "h-9 w-9"}`}>
              {isCorrect ? "✓" : isWrongPick ? "✗" : LETTERS[i]}
            </span>
            <span className="flex-1 leading-tight">{opt}</span>
            {isSelected && !revealed && <span className="text-sm font-extrabold">YOUR PICK</span>}
            {revealed && counts && (
              <span className={`rounded-full bg-black/25 px-3 py-0.5 tabular-nums ${big ? "text-base md:text-2xl" : "text-base"}`}>
                {counts[i]} 👤
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
