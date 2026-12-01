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
    await admin`update app_settings set read_ms = 0, buzz_ms = 60000, answer_ms = 60000, question_count = 6`;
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

  it("runs a round: only one buzz wins, scoring works, authors are blocked", async () => {
    // Alice submits a question from her phone.
    const sql = (await import("@/lib/db")).db();
    await sql`delete from questions where is_seed`;
    for (let i = 0; i < 3; i++) {
      await sql`insert into questions (category, prompt, correct_answer, wrong_answers, explanation, is_seed)
                values ('Other', ${"Seed " + i}, 'yes', ${["n1", "n2", "n3"]}, 'because', true)`;
    }
    await sql`insert into questions (category, prompt, correct_answer, wrong_answers, explanation, author_name, author_device_id)
              values ('Other', 'Alice question', 'yes', ${["n1", "n2", "n3"]}, 'because', 'Alice', 'alice-phone')`;

    await game.createGame(4);
    const alice = await game.joinGame("Alice", "alice-phone", false);
    const bob = await game.joinGame("Bob", "bob-phone", false);
    const carol = await game.joinGame("carol", "carol-phone", false);
    await expect(game.joinGame("CAROL", "other", false)).rejects.toThrow(/already in the game/);

    let s = await game.getState(alice.token);
    expect(s.players).toHaveLength(3);
    expect(s.me?.name).toBe("Alice");

    // Find which round holds Alice's question.
    const [g] = await admin`select id from games order by created_at desc limit 1`;
    const [aq] = await admin`select idx from game_questions where game_id = ${g.id} and prompt = 'Alice question'`;

    await game.hostAction({ action: "next" });
    for (let round = 0; round < 4; round++) {
      s = await game.getState(bob.token); // read_ms = 0, so this opens buzzing
      expect(s.game?.phase).toBe("open");
      expect(s.reveal).toBeNull();
      expect(JSON.stringify(s)).not.toContain("correct_option");

      if (round === aq.idx) {
        expect(s.game?.authorPlayerIds).toEqual([alice.playerId]);
        expect(await game.buzz(alice.token, round)).toEqual({ ok: false, reason: "author" });
      }

      // Bob and Carol buzz at the same time: exactly one wins.
      const results = await Promise.all([game.buzz(bob.token, round), game.buzz(carol.token, round)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const winner = results[0].ok ? bob : carol;
      const loser = results[0].ok ? carol : bob;

      const right = await correctOption(round);
      // Winner answers wrong, buzzing reopens; loser then answers right.
      expect(await game.answer(winner.token, round, (right + 1) % 4)).toEqual({ ok: true, correct: false });
      s = await game.getState(null);
      expect(s.game?.phase).toBe("open");
      expect(s.game?.lockedPlayerIds).toContain(winner.playerId);
      expect(await game.buzz(winner.token, round)).toEqual({ ok: false, reason: "locked" });
      expect((await game.buzz(loser.token, round)).ok).toBe(true);
      expect(await game.answer(loser.token, round, right)).toEqual({ ok: true, correct: true });

      s = await game.getState(null);
      expect(s.game?.phase).toBe("reveal");
      expect(s.reveal?.correctOption).toBe(right);
      await game.hostAction({ action: "next" });
    }
    s = await game.getState(null);
    expect(s.game?.phase).toBe("finished");
    const total = s.players.reduce((n, p) => n + p.score, 0);
    expect(total).toBe(4 * (100 - 50));
    expect(s.awards?.length).toBeGreaterThan(0);
  });

  it("times out an unanswered buzz and reveals when nobody is left", async () => {
    await admin`update app_settings set answer_ms = 3000`;
    await game.createGame(1);
    const p = await game.joinGame("Solo", "solo", false);
    await game.hostAction({ action: "next" });
    await game.getState(null);
    expect((await game.buzz(p.token, 0)).ok).toBe(true);
    await admin`update games set deadline_at = now() - interval '1 second' where status <> 'finished'`;
    const s = await game.getState(p.token);
    expect(s.game?.phase).toBe("reveal");
    expect(s.game?.lastResult?.timeout).toBe(true);
    expect(s.me?.score).toBe(-50);
  });
});
