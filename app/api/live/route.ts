import { NextRequest, NextResponse } from "next/server";
import { liveView, type LiveData, type LiveView } from "@/lib/live";
import { loadState } from "@/lib/state";
import { kvGet, kvSet } from "@/lib/store";

export const dynamic = "force-dynamic";

/** A live game is considered over when its overlay has been silent this long. */
const STALE_MS = 60_000;
const key = (puuid: string) => `villa:live:${puuid}`;

function cors(res: NextResponse) {
  res.headers.set("access-control-allow-origin", "*");
  res.headers.set("access-control-allow-headers", "content-type");
  return res;
}

export function OPTIONS() {
  return cors(new NextResponse(null, { status: 204 }));
}

/**
 * The overlay posts the Live Client Data of its PC here and gets the challenges to show back.
 * Never touches the main state: points and challenges are only granted by « Synchro ».
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { me?: string; data?: LiveData };
  const state = await loadState();
  const pl = state.players.find((p) => p.puuid === body.me);
  if (!pl) return cors(NextResponse.json({ error: "Joueur inconnu : choisis-le dans les réglages de l'overlay" }, { status: 404 }));
  const view = body.data ? liveView(state, pl, body.data) : undefined;
  if (!view) return cors(NextResponse.json({ error: "Invocateur introuvable dans la partie" }, { status: 409 }));
  await kvSet(key(pl.puuid), view);
  return cors(NextResponse.json(view));
}

/** Live games in progress, for the phones. */
export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me");
  const state = await loadState();
  const views = await Promise.all(state.players.map((p) => kvGet<LiveView>(key(p.puuid))));
  const live = views
    .filter((v): v is LiveView => !!v && Date.now() - v.at < STALE_MS)
    // Secret contracts stay secret.
    .map((v) => (v.puuid === me ? v : { ...v, quests: v.quests.filter((q) => q.kind !== "contrat") }));
  return cors(NextResponse.json({ live, players: state.players.map((p) => ({ puuid: p.puuid, gameName: p.gameName })) }));
}
