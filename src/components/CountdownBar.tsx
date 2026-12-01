"use client";

export function CountdownBar({ msLeft, totalMs, color = "bg-yellow-400" }: { msLeft: number; totalMs: number; color?: string }) {
  const pct = totalMs > 0 ? Math.max(0, Math.min(100, (msLeft / totalMs) * 100)) : 0;
  const urgent = msLeft < 3000;
  return (
    <div className="w-full">
      <div className="h-3 w-full overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${urgent ? "bg-red-500" : color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className={`mt-1 text-right text-sm font-bold tabular-nums ${urgent ? "text-red-300" : "opacity-80"}`}>
        {Math.ceil(msLeft / 1000)}s
      </div>
    </div>
  );
}
