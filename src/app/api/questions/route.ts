import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { GameError, getSettings } from "@/lib/game";
import { handle } from "@/lib/http";
import { deviceSchema, questionSchema } from "@/lib/validation";
import { z } from "zod";
import type { QuestionRow } from "@/lib/types";

/** Submit a question to the pool. */
export const POST = handle(async (req: Request) => {
  const raw = await req.json();
  const q = questionSchema.parse(raw);
  const deviceId = deviceSchema.parse(raw.deviceId);
  const settings = await getSettings();
  if (!settings.submissions_open) throw new GameError("closed", "Submissions are closed. See you at lunch!", 403);
  const sql = db();
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from questions where author_device_id = ${deviceId}`;
  if (n >= 15) throw new GameError("too_many", "That's 15 questions from you already. Thank you! 🙏", 429);
  const [row] = await sql<QuestionRow[]>`
    insert into questions (category, prompt, correct_answer, wrong_answers, explanation, media_url, author_name, author_device_id)
    values (${q.category}, ${q.prompt}, ${q.correctAnswer}, ${q.wrongAnswers}, ${q.explanation}, ${q.mediaUrl}, ${q.authorName}, ${deviceId})
    returning *`;
  return NextResponse.json(row);
});

/** The questions this device submitted. */
export const GET = handle(async (req: NextRequest) => {
  const deviceId = z.string().max(64).parse(req.nextUrl.searchParams.get("device") ?? "");
  if (!deviceId) return NextResponse.json([]);
  const rows = await db()<QuestionRow[]>`
    select * from questions where author_device_id = ${deviceId} order by created_at desc`;
  return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
});
