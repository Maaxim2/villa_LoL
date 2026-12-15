import { NextRequest, NextResponse } from "next/server";
import { loadState, playerView } from "@/lib/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me") ?? undefined;
  // Read only: games are fetched from Riot when someone presses « Synchro ».
  const state = await loadState();
  return NextResponse.json(await playerView(state, me));
}
