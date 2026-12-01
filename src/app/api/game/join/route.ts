import { NextResponse } from "next/server";
import { z } from "zod";
import { joinGame } from "@/lib/game";
import { handle } from "@/lib/http";

const body = z.object({
  name: z.string(),
  deviceId: z.string().max(64).nullable().optional(),
  reclaim: z.boolean().optional(),
});

export const POST = handle(async (req: Request) => {
  const b = body.parse(await req.json());
  const res = await joinGame(b.name, b.deviceId ?? null, b.reclaim ?? false);
  return NextResponse.json(res);
});
