import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSettings, updateSettings } from "@/lib/game";
import { isAdmin } from "@/lib/auth";
import { handle, unauthorized } from "@/lib/http";

const patch = z.object({
  submissions_open: z.boolean().optional(),
  question_count: z.number().int().min(1).max(50).optional(),
  answer_ms: z.number().int().min(5000).max(300000).optional(),
  leaderboard_every: z.number().int().min(0).max(50).optional(),
});

export const GET = handle(async (req: NextRequest) => {
  if (!isAdmin(req)) return unauthorized();
  return NextResponse.json(await getSettings());
});

export const PATCH = handle(async (req: NextRequest) => {
  if (!isAdmin(req)) return unauthorized();
  return NextResponse.json(await updateSettings(patch.parse(await req.json())));
});
