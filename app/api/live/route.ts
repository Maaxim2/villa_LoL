import { NextRequest, NextResponse } from "next/server";
import { liveInvolvements, liveView, type LiveData, type LiveView } from "@/lib/live";
import { CAPTURE, captureMods, captureTarget, rollCaptures } from "@/lib/collection";
import { findLiveGame, liveCapKey, liveGames, storeLiveGame, type LiveCaptures } from "@/lib/collection-server";
import { getChampions } from "@/lib/ddragon";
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
  const { version, champs } = await getChampions();
  const ids = champs.map((c) => c.id);
  const view = body.data ? liveView(state, pl, body.data, ids) : undefined;
  if (!view) return cors(NextResponse.json({ error: "Invocateur introuvable dans la partie" }, { status: 409 }));

  // Captures drawn live, so the overlay can show them right away; the Synchro reuses these rolls.
  // Every game is kept until it is synced, even when the next one has started.
  view.ddVersion = version;
  if (view.collection?.counts) {
    const start = Date.now() - view.gameTime * 1000;
    const games = await liveGames(pl.puuid);
    let lc = findLiveGame(games, view.champion, start);
    if (!lc || view.gameTime + 5 < lc.gameTime) lc = { start, champion: view.champion, gameTime: view.gameTime, rolls: [] };
    const inv = liveInvolvements(body.data!, ids);
    const { rolls, pity } = rollCaptures(inv, pl.collection?.pity ?? 0, Math.random, lc.rolls, captureMods(pl, lc.start));
    view.collection.pityLeft = Math.max(1, CAPTURE.pity - pity);
    const known = new Set(lc.rolls.map((r) => `${r.kind}${r.n}`));
    // The champion each new capture brings is decided now, so the overlay and the app agree.
    const taken: string[] = [];
    for (const r of rolls) {
      if (!r.captured) continue;
      if (!r.champ) Object.assign(r, captureTarget(pl, r.victim, ids, Math.random, taken));
      taken.push(r.champ!);
    }
    lc.rolls = rolls.map((r) => ({ ...r, t: lc!.rolls.find((x) => x.kind === r.kind && x.n === r.n)?.t ?? Date.now() }));
    lc.gameTime = view.gameTime;
    await kvSet(liveCapKey(pl.puuid), storeLiveGame(games, lc));
    view.captures = rolls.filter((r) => r.captured).map((r) => ({ champ: r.champ ?? r.victim, kind: r.kind, fresh: !known.has(`${r.kind}${r.n}`), ...(r.champ && r.champ !== r.victim ? { aimed: r.victim, why: r.wild ? "wild" as const : "dup" as const } : {}) }));
  }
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
