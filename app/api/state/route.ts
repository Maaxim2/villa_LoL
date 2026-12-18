import { NextRequest, NextResponse } from "next/server";
import { loadArchive, loadState, playerView } from "@/lib/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me") ?? undefined;
  // Read only: games are fetched from Riot when someone presses « Synchro ».
  const state = await loadState();
  const weekend = req.nextUrl.searchParams.get("weekend");
  if (weekend !== null) {
    const archive = await loadArchive(state, Number(weekend));
    if (!archive) return NextResponse.json({ error: "Week-end archivé introuvable." }, { status: 404 });
    return NextResponse.json(archive, { headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.json(await playerView(state, me), { headers: { "Cache-Control": "private, no-store" } });
}
