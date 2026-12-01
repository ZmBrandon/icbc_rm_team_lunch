// Integration test against a real Postgres. Runs only when TEST_DATABASE_URL is set:
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/lunchbuzz_test npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("game flow (database)", () => {
  let game: typeof import("@/lib/game");
  let admin: postgres.Sql;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    admin = postgres(url!, { onnotice: () => {} });
    await admin.unsafe(`drop schema public cascade; create schema public;`);
    await admin.unsafe(readFileSync("supabase/schema.sql", "utf8"));
    await admin.unsafe(readFileSync("supabase/seed.sql", "utf8"));
    game = await import("@/lib/game");
  });
  afterAll(async () => {
    await admin.end();
    const { db } = await import("@/lib/db");
    await db().end();
  });

  async function correctOption(round: number) {
    const [g] = await admin`select id from games order by created_at desc limit 1`;
    const [q] = await admin`select correct_option from game_questions where game_id = ${g.id} and idx = ${round}`;
    return q.correct_option as number;
  }
  async function expireTimer() {
    await admin`update games set deadline_at = now() - interval '1 second' where status <> 'finished'`;
  }

  it("blocks joining until the host opens a game", async () => {
    await admin`delete from games`;
    await expect(game.joinGame("Early", "early", false)).rejects.toThrow(/isn't open yet/);
  });

  it("everyone answers; last pick counts; scoring, authors and reveal work", async () => {
    const sql = (await import("@/lib/db")).db();
    await sql`delete from questions where is_seed`;
    for (let i = 0; i < 3; i++) {
      await sql`insert into questions (category, prompt, correct_answer, wrong_answers, explanation, is_seed)
                values ('Other', ${"Seed " + i}, 'yes', ${["n1", "n2", "n3"]}, 'because', true)`;
    }
    await sql`insert into questions (category, prompt, correct_answer, wrong_answers, explanation, author_name, author_device_id)
              values ('Other', 'Alice question', 'yes', ${["n1", "n2", "n3"]}, 'because', 'Alice', 'alice-phone')`;

    await game.createGame({ count: 4, answerSeconds: 30 });
    const alice = await game.joinGame("Alice", "alice-phone", false);
    const bob = await game.joinGame("Bob", "bob-phone", false);
    const carol = await game.joinGame("carol", "carol-phone", false);
    await expect(game.joinGame("CAROL", "other", false)).rejects.toThrow(/already in the game/);

    let s = await game.getState(alice.token);
    expect(s.players).toHaveLength(3);
    expect(s.game?.settings.answer_ms).toBe(30000);

    const [g] = await admin`select id from games order by created_at desc limit 1`;
    const [aq] = await admin`select idx from game_questions where game_id = ${g.id} and prompt = 'Alice question'`;

    await game.hostAction({ action: "next" });
    for (let round = 0; round < 4; round++) {
      s = await game.getState(bob.token);
      expect(s.game?.phase).toBe("question");
      expect(s.reveal).toBeNull();
      expect(JSON.stringify(s)).not.toContain("correct_option");
      const right = await correctOption(round);
      const wrong = (right + 1) % 4;

      if (round === aq.idx) {
        expect(s.game?.authorPlayerIds).toEqual([alice.playerId]);
        expect(await game.answer(alice.token, round, right)).toEqual({ ok: false, reason: "author" });
      } else {
        expect((await game.answer(alice.token, round, wrong)).ok).toBe(true);
      }
      // Bob changes his mind: wrong first, then right. Carol answers wrong.
      await game.answer(bob.token, round, wrong);
      await game.answer(bob.token, round, right);
      await game.answer(carol.token, round, wrong);

      s = await game.getState(bob.token);
      expect(s.myAnswer).toBe(right);
      expect(s.game?.answeredPlayerIds.length).toBe(round === aq.idx ? 2 : 3);

      if (round % 2 === 0) await game.hostAction({ action: "reveal" });
      else await expireTimer(); // the timer closes the question on the next read
      s = await game.getState(null);
      expect(s.game?.phase).toBe("reveal");
      expect(s.reveal?.correctOption).toBe(right);
      expect(s.reveal?.correctPlayerIds).toEqual([bob.playerId]);
      expect(s.reveal?.counts[right]).toBe(1);

      // Too late to answer now.
      expect(await game.answer(carol.token, round, right)).toEqual({ ok: false, reason: "closed" });
      await game.hostAction({ action: "next" });
    }
    s = await game.getState(bob.token);
    expect(s.game?.phase).toBe("finished");
    const byName = Object.fromEntries(s.players.map((p) => [p.name, p]));
    expect(byName.Bob.score).toBe(4);
    expect(byName.Bob.bestStreak).toBe(4);
    expect(byName.Alice.score).toBe(0);
    expect(byName.carol.wrongCount).toBe(4);
    expect(s.players[0].name).toBe("Bob");
    expect(s.awards?.map((a) => a.title)).toContain("Question Master");
  });

  it("host can finish early; the open question is still scored", async () => {
    await game.createGame({ count: 3 });
    const p = await game.joinGame("Solo", "solo", false);
    await game.hostAction({ action: "next" });
    await game.answer(p.token, 0, await correctOption(0));
    await game.hostAction({ action: "finish" });
    const s = await game.getState(p.token);
    expect(s.game?.phase).toBe("finished");
    expect(s.me?.score).toBe(1);
    await expect(game.hostAction({ action: "next" })).rejects.toThrow(/Open a game first/);
  });

  it("host can adjust and kick", async () => {
    await game.createGame({ count: 1 });
    const a = await game.joinGame("A", "a", false);
    await game.joinGame("B", "b", false);
    await game.hostAction({ action: "adjust", playerId: a.playerId, delta: 2 });
    await game.hostAction({ action: "kick", playerId: a.playerId });
    const s = await game.getState(null);
    expect(s.players.map((x) => x.name)).toEqual(["B"]);
  });
});
