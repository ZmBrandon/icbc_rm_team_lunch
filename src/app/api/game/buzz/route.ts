import { NextResponse } from "next/server";
import { z } from "zod";
import { buzz } from "@/lib/game";
import { handle, playerToken } from "@/lib/http";

const body = z.object({ round: z.number().int() });

export const POST = handle(async (req: Request) => {
  const token = playerToken(req);
  if (!token) return NextResponse.json({ error: "Join first" }, { status: 401 });
  const { round } = body.parse(await req.json());
  return NextResponse.json(await buzz(token, round));
});
