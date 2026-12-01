import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createGame, hostAction } from "@/lib/game";
import { isAdmin } from "@/lib/auth";
import { handle, unauthorized } from "@/lib/http";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), count: z.number().int().min(1).max(50).optional() }),
  z.object({ action: z.literal("next") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("end") }),
  z.object({ action: z.literal("adjust"), playerId: z.string().uuid(), delta: z.number().int().min(-1000).max(1000) }),
  z.object({ action: z.literal("kick"), playerId: z.string().uuid() }),
]);

export const POST = handle(async (req: NextRequest) => {
  if (!isAdmin(req)) return unauthorized();
  const b = body.parse(await req.json());
  if (b.action === "create") {
    const id = await createGame(b.count);
    return NextResponse.json({ ok: true, gameId: id });
  }
  await hostAction(b);
  return NextResponse.json({ ok: true });
});
