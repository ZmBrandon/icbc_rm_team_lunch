import { NextResponse } from "next/server";
import { getSettings } from "@/lib/game";
import { handle } from "@/lib/http";
import { connection } from "next/server";

export const GET = handle(async () => {
  await connection();
  const s = await getSettings();
  return NextResponse.json(
    {
      submissionsOpen: s.submissions_open,
      realtime: process.env.NEXT_PUBLIC_SUPABASE_URL ? true : false,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
