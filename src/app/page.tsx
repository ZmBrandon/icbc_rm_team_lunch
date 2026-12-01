import Link from "next/link";
import { HowToPlay, OpensNotice } from "@/components/HowToPlay";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <div className="anim-pop">
        <div className="text-8xl anim-wiggle inline-block">🔔</div>
        <h1 className="mt-2 text-5xl font-extrabold tracking-tight">Lunch Buzz</h1>
        <p className="mt-2 text-lg opacity-80">Team lunch trivia. Answer fast, answer right, win glory.</p>
      </div>
      <OpensNotice />
      <div className="flex w-full flex-col gap-4">
        <Link href="/submit" className="btn btn-yellow w-full text-xl">✍️ Submit a question</Link>
        <Link href="/play" className="btn btn-pink w-full text-xl">🎮 Join the game</Link>
      </div>
      <HowToPlay compact />
      <Link href="/host" className="text-sm underline opacity-60">Host screen</Link>
    </main>
  );
}
