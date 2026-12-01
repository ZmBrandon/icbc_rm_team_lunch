import { NextResponse, type NextRequest } from "next/server";
import { getState } from "@/lib/game";
import { handle, playerToken } from "@/lib/http";

export const GET = handle(async (req: NextRequest) => {
  const state = await getState(playerToken(req));
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
});
