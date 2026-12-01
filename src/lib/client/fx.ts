"use client";

import confetti from "canvas-confetti";

export function burst(big = false) {
  const colors = ["#facc15", "#f472b6", "#60a5fa", "#34d399", "#a78bfa"];
  confetti({ particleCount: big ? 180 : 90, spread: big ? 110 : 75, origin: { y: 0.65 }, colors });
  if (big) {
    setTimeout(() => confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0 }, colors }), 250);
    setTimeout(() => confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1 }, colors }), 400);
  }
}

export function fireworks(durationMs = 3500) {
  const end = Date.now() + durationMs;
  const tick = () => {
    confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (Date.now() < end) requestAnimationFrame(tick);
  };
  tick();
}

// --- Sounds, synthesized with Web Audio so there are no files to host ---

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.2) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sounds = {
  /** Call once from a click so browsers allow audio later. */
  unlock() {
    audio();
  },
  buzz() {
    tone(880, 0, 0.12, "square", 0.15);
    tone(1320, 0.1, 0.25, "square", 0.15);
  },
  correct() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.25, "triangle", 0.25));
  },
  wrong() {
    tone(220, 0, 0.25, "sawtooth", 0.15);
    tone(160, 0.22, 0.4, "sawtooth", 0.15);
  },
  tick() {
    tone(1000, 0, 0.05, "square", 0.06);
  },
  fanfare() {
    [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.3, "triangle", 0.25));
  },
  join() {
    tone(660, 0, 0.1, "sine", 0.15);
    tone(990, 0.08, 0.15, "sine", 0.15);
  },
};
