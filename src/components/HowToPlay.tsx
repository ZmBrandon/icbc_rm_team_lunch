export function HowToPlay({ seconds = 30, compact = false }: { seconds?: number; compact?: boolean }) {
  const steps = [
    ["📱", "Scan the QR code and enter your name."],
    ["❓", `Each question has 4 choices and ${seconds} seconds on the clock.`],
    ["👆", "Tap your answer. You can change it until time runs out. Whatever is picked then gets submitted."],
    ["💡", "When time's up we reveal the answer and explain why."],
    ["🤐", "If you wrote the question, you sit that one out."],
    ["🏆", "One point per correct answer. Most points wins; ties go to whoever answered faster."],
  ];
  return (
    <div className={`card ${compact ? "p-4" : "p-5"} text-left`}>
      <div className={`${compact ? "text-lg" : "text-2xl"} mb-2 font-extrabold`}>How to play</div>
      <ol className="flex flex-col gap-2">
        {steps.map(([emoji, text]) => (
          <li key={text} className={`flex gap-3 ${compact ? "text-base" : "text-lg"}`}>
            <span className="shrink-0">{emoji}</span>
            <span className="opacity-90">{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The date the game opens, shown before the host opens it. */
export const GAME_OPENS = "Thursday, Dec 3 at lunch";

export function OpensNotice() {
  return (
    <div className="card anim-pop flex items-center gap-4 border-yellow-300/60 p-4 text-left">
      <div className="text-5xl anim-float">🍱</div>
      <div>
        <div className="text-xl font-extrabold">The game opens {GAME_OPENS}</div>
        <div className="opacity-85">Until then you can submit questions for the pool. The host will start the game at lunch.</div>
      </div>
    </div>
  );
}
