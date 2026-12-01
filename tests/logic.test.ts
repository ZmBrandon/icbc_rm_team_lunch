import { describe, expect, it } from "vitest";
import { afterReveal, buildOptions, isAuthor, nameKey, pickQuestions, rankNumbers, rankPlayers } from "@/lib/logic";

describe("nameKey", () => {
  it("ignores case and extra spaces", () => {
    expect(nameKey("  Alice   Wong ")).toBe("alice wong");
  });
});

describe("buildOptions", () => {
  it("keeps all answers and tracks the correct one", () => {
    for (let i = 0; i < 50; i++) {
      const { options, correctOption } = buildOptions("right", ["a", "b", "c"]);
      expect(options).toHaveLength(4);
      expect(options[correctOption]).toBe("right");
      expect([...options].sort()).toEqual(["a", "b", "c", "right"]);
    }
  });
});

describe("pickQuestions", () => {
  it("prefers submitted questions over seeds", () => {
    const pool = [
      ...Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, is_seed: true })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: `u${i}`, is_seed: false })),
    ];
    const picked = pickQuestions(pool, 4);
    expect(picked).toHaveLength(4);
    expect(picked.filter((q) => !q.is_seed)).toHaveLength(3);
  });
  it("caps at pool size", () => {
    expect(pickQuestions([{ is_seed: true }], 20)).toHaveLength(1);
  });
});

describe("isAuthor", () => {
  const q = { author_device_id: "dev-1", author_name: "Alice" };
  it("matches by device", () => {
    expect(isAuthor({ device_id: "dev-1", name_key: "bob" }, q)).toBe(true);
  });
  it("matches by name", () => {
    expect(isAuthor({ device_id: "dev-2", name_key: "alice" }, q)).toBe(true);
  });
  it("does not match others or blank authors", () => {
    expect(isAuthor({ device_id: "dev-2", name_key: "bob" }, q)).toBe(false);
    expect(isAuthor({ device_id: null, name_key: "" }, { author_device_id: null, author_name: "" })).toBe(false);
  });
});

describe("afterReveal", () => {
  it("shows a leaderboard every N questions and finishes at the end", () => {
    expect(afterReveal(0, 20, 5)).toBe("next");
    expect(afterReveal(4, 20, 5)).toBe("leaderboard");
    expect(afterReveal(19, 20, 5)).toBe("finished");
    expect(afterReveal(4, 20, 0)).toBe("next");
  });
});

describe("ranking", () => {
  it("sorts by score, then faster average, and handles ties", () => {
    const ranked = rankPlayers([
      { name: "b", score: 3, avgCorrectMs: 9000 },
      { name: "a", score: 5, avgCorrectMs: 12000 },
      { name: "c", score: 3, avgCorrectMs: 4000 },
      { name: "d", score: 0, avgCorrectMs: null },
      { name: "e", score: 0, avgCorrectMs: null },
    ]);
    expect(ranked.map((p) => p.name)).toEqual(["a", "c", "b", "d", "e"]);
    expect(rankNumbers(ranked)).toEqual([1, 2, 3, 4, 4]);
  });
});
