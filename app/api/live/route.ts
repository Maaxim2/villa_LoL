import { NextRequest, NextResponse } from "next/server";
import { liveInvolvements, liveView, type LiveData, type LiveView } from "@/lib/live";
import { CAPTURE, captureMods, captureTarget, rollCaptures } from "@/lib/collection";
import { findLiveGame, liveCapKey, liveGames, liveKey, storeLiveGame } from "@/lib/collection-server";
import { getChampions } from "@/lib/ddragon";
import { loadState } from "@/lib/state";
import { kvGet, kvLock, kvSet, kvUnlock } from "@/lib/store";

export const dynamic = "force-dynamic";

/** A live game is considered over when its overlay has been silent this long. */
const STALE_MS = 60_000;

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
  const received = Date.now();
  const body = (await req.json().catch(() => ({}))) as { me?: string; data?: LiveData; demo?: boolean };
  const state = await loadState();
  if (state.weekend?.closedAt) return cors(NextResponse.json({ error: "Week-end clôturé" }, { status: 409 }));
  const weekendId = state.weekend?.id;
  const pl = state.players.find((p) => p.puuid === body.me);
  if (!pl) return cors(NextResponse.json({ error: "Joueur inconnu : choisis-le dans les réglages de l'overlay" }, { status: 404 }));
  const { version, champs } = await getChampions();
  const ids = champs.map((c) => c.id);
  const view = body.data ? liveView(state, pl, body.data, ids, received) : undefined;
  if (!view) return cors(NextResponse.json({ error: "Invocateur introuvable dans la partie" }, { status: 409 }));

  view.ddVersion = version;
  const start = received - view.gameTime * 1000;
  if (view.collection && start < state.config.startTime) view.collection.counts = false;
  if (view.collection?.counts && !body.demo) {
    // Two overlays (or a delayed retry) must not both draw and announce different results.
    const lock = liveCapKey(pl.puuid, weekendId) + ":lock";
    if (!(await kvLock(lock, 60))) return cors(NextResponse.json({ error: "Mise à jour des captures en cours" }, { status: 409 }));
    try {
      const games = await liveGames(pl.puuid, weekendId);
      let lc = findLiveGame(games, view.champion, start);
      if (!lc || start >= lc.start + lc.gameTime * 1000 + 30_000) {
        lc = { start, champion: view.champion, gameTime: view.gameTime, rolls: [] };
      }
      const inv = liveInvolvements(body.data!, ids);
      const { rolls, pity } = rollCaptures(inv, pl.collection?.pity ?? 0, Math.random, lc.rolls, captureMods(pl, lc.start));
      view.collection.pityLeft = Math.max(1, CAPTURE.pity - pity);
      const captured = rolls.filter(r => r.captured);
      const taken = captured.flatMap(r => r.champ ? [r.champ] : []);
      view.captures = captured.map(r => {
        const fresh = !r.champ;
        if (fresh) {
          Object.assign(r, captureTarget(pl, r.victim, ids, Math.random, taken));
          taken.push(r.champ!);
        }
        const champ = r.champ!;
        return { champ, kind: r.kind, fresh, ...(champ !== r.victim ? { aimed: r.victim, why: r.wild ? "wild" as const : "dup" as const } : {}) };
      });
      lc.rolls = rolls;
      lc.gameTime = Math.max(lc.gameTime, view.gameTime);
      await kvSet(liveCapKey(pl.puuid, weekendId), storeLiveGame(games, lc));
    } finally {
      await kvUnlock(lock);
    }
  }
  if (!body.demo && start >= state.config.startTime) await kvSet(liveKey(pl.puuid, weekendId), view);
  return cors(NextResponse.json(view));
}

/** Live games in progress, for the phones. */
export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me");
  const state = await loadState();
  const views = state.weekend?.closedAt ? [] :
    await Promise.all(state.players.map((p) => kvGet<LiveView>(liveKey(p.puuid, state.weekend?.id))));
  const live = views
    .filter((v): v is LiveView => !!v && Date.now() - v.at < STALE_MS)
    // Only the owner sees an unfinished private objective from a previous save.
    .map((v) => (v.puuid === me ? v : { ...v, quests: v.quests.filter((q) => q.kind !== "contrat") }));
  return cors(NextResponse.json({ live, players: state.players.map((p) => ({ puuid: p.puuid, gameName: p.gameName })) }));
}
