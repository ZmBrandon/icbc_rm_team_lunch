import { NextResponse } from "next/server";
import { z } from "zod";
import { answer } from "@/lib/game";
import { handle, playerToken } from "@/lib/http";

const body = z.object({ round: z.number().int(), option: z.number().int().min(0).max(3) });

export const POST = handle(async (req: Request) => {
  const token = playerToken(req);
  if (!token) return NextResponse.json({ error: "Join first" }, { status: 401 });
  const { round, option } = body.parse(await req.json());
  return NextResponse.json(await answer(token, round, option));
});
