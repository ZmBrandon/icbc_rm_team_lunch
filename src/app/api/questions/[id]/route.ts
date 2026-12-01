import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { GameError, getSettings } from "@/lib/game";
import { handle } from "@/lib/http";
import { deviceSchema, questionSchema } from "@/lib/validation";

async function assertOwner(id: string, deviceId: string) {
  const sql = db();
  const [row] = await sql<{ author_device_id: string | null }[]>`select author_device_id from questions where id = ${id}`;
  if (!row || row.author_device_id !== deviceId) throw new GameError("forbidden", "You can only change your own questions.", 403);
  const s = await getSettings();
  if (!s.submissions_open) throw new GameError("closed", "Submissions are closed.", 403);
}

/** Edit your own question (same device). */
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/questions/[id]">) => {
  const { id } = await ctx.params;
  const raw = await req.json();
  const deviceId = deviceSchema.parse(raw.deviceId);
  const q = questionSchema.parse(raw);
  await assertOwner(id, deviceId);
  const [row] = await db()`
    update questions set category = ${q.category}, prompt = ${q.prompt}, correct_answer = ${q.correctAnswer},
      wrong_answers = ${q.wrongAnswers}, explanation = ${q.explanation}, media_url = ${q.mediaUrl},
      author_name = ${q.authorName}, updated_at = now()
    where id = ${id} returning *`;
  return NextResponse.json(row);
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/questions/[id]">) => {
  const { id } = await ctx.params;
  const deviceId = deviceSchema.parse(new URL(req.url).searchParams.get("device"));
  await assertOwner(id, deviceId);
  await db()`delete from questions where id = ${id}`;
  return NextResponse.json({ ok: true });
});
