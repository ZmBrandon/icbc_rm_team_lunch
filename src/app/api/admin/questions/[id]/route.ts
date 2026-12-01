import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { patchToColumns } from "@/lib/game";
import { handle, unauthorized } from "@/lib/http";
import { questionPatchSchema } from "@/lib/validation";

export const PATCH = handle(async (req: NextRequest, ctx: RouteContext<"/api/admin/questions/[id]">) => {
  if (!isAdmin(req)) return unauthorized();
  const { id } = await ctx.params;
  const cols = patchToColumns(questionPatchSchema.parse(await req.json()));
  const sql = db();
  const [row] = await sql`update questions set ${sql({ ...cols, updated_at: new Date() })} where id = ${id} returning *`;
  return NextResponse.json(row ?? null);
});

export const DELETE = handle(async (req: NextRequest, ctx: RouteContext<"/api/admin/questions/[id]">) => {
  if (!isAdmin(req)) return unauthorized();
  const { id } = await ctx.params;
  await db()`delete from questions where id = ${id}`;
  return NextResponse.json({ ok: true });
});
