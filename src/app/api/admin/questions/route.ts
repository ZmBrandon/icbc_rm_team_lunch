import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { handle, unauthorized } from "@/lib/http";
import type { QuestionRow } from "@/lib/types";

export const GET = handle(async (req: NextRequest) => {
  if (!isAdmin(req)) return unauthorized();
  const sql = db();
  const rows = await sql<QuestionRow[]>`
    select * from questions order by is_seed asc, created_at desc`;
  return NextResponse.json(rows);
});
