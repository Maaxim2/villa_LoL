import { ddArgs } from "@/lib/ddragon";
import { NextRequest, NextResponse } from "next/server";
import { loadState, publicView } from "@/lib/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me") ?? undefined;
  // Read only: games are fetched from Riot when someone presses « Synchro ».
  const state = await loadState();
  return NextResponse.json(publicView(state, me, ...(await ddArgs())));
}
