import { processMatch } from "./challenges";
import { getChampions, lookup } from "./ddragon";
import { getKills, getMatch, getMatchIds, getProfileIcon, RiotError, type KillEvent } from "./riot";
import { fillCards, presetFor, resolveSpots, teamRewards } from "./collection-server";
import type { CaptureRoll } from "./collection";
import { loadState, riotKey, saveState } from "./state";
import { kvLock, kvUnlock } from "./store";

const MAX_NEW_MATCHES = 15;

/** Pull new games for every player and apply the challenges. */
export async function syncAll(force = false) {
  let state = await loadState();
  if (!force && state.lastSync && Date.now() - state.lastSync < 90_000) return state;
  const key = riotKey(state);
  if (!key || state.players.length === 0) return state;
  if (!(await kvLock("villa:sync-lock", 120))) return state;

  try {
    const { regional, startTime } = state.config;
    const ids = new Set<string>();
    for (const p of state.players) {
      for (const puuid of [p.puuid, ...(p.alts ?? []).map((a) => a.puuid)])
        for (const id of await getMatchIds(regional, puuid, startTime, key)) ids.add(id);
    }
    const fresh = [...ids].filter((id) => !state.processed.includes(id));
    const matches = [];
    for (const id of fresh.slice(0, MAX_NEW_MATCHES)) matches.push(await getMatch(regional, id, key));
    matches.sort((a, b) => a.start - b.start);

    // Collection: who killed whom (timeline), and the captures already drawn live by the overlays.
    const extra = new Map<string, { kills?: KillEvent[]; presets: Record<string, CaptureRoll[]> }>();
    if (state.collectionOn) {
      const ours = new Set(state.players.flatMap((p) => [p.puuid, ...(p.alts ?? []).map((a) => a.puuid)]));
      for (const m of matches) {
        const kills = await getKills(regional, m.id, key).catch(() => undefined);
        const presets: Record<string, CaptureRoll[]> = {};
        for (const p of m.participants.filter((x) => ours.has(x.puuid))) {
          const main = state.players.find((pl) => pl.puuid === p.puuid || pl.alts?.some((a) => a.puuid === p.puuid))!;
          const pre = await presetFor(main.puuid, p.champion, m.start);
          if (pre) presets[main.puuid] = pre;
        }
        // Timeline puuids of linked accounts count for the main player.
        const alias = (x?: string) => state.players.find((pl) => pl.alts?.some((a) => a.puuid === x))?.puuid ?? x;
        extra.set(m.id, { kills: kills?.map((e) => ({ ...e, killer: alias(e.killer), victim: alias(e.victim)!, assisters: e.assisters.map((a) => alias(a)!) })), presets });
      }
    }

    // Reload just before writing to keep actions made during the Riot calls.
    state = await loadState();
    const { champs } = await getChampions();
    const info = lookup(champs);
    const champions = champs.map((c) => c.id);
    for (const m of matches) processMatch(state, m, info, Math.random, { ...extra.get(m.id), champions });
    if (state.collectionOn) {
      await fillCards(state);
      const notes = [...(await resolveSpots(state)), ...(await teamRewards(state))];
      if (notes.length && state.matches[0]) state.matches[0].notes.push(...notes);
    }
    // Fill in summoner icons for players who have no game yet.
    const platform = [...ids, ...state.processed][0]?.split("_")[0];
    for (const p of state.players) {
      if (p.profileIcon != null) continue;
      p.profileIcon = await getProfileIcon(regional, p.puuid, key, platform).catch(() => undefined);
    }
    state.lastSync = Date.now();
    state.lastSyncError = undefined;
    await saveState(state);
  } catch (e) {
    state = await loadState();
    state.lastSync = Date.now();
    state.lastSyncError = e instanceof RiotError ? e.message : String(e);
    await saveState(state);
  } finally {
    await kvUnlock("villa:sync-lock");
  }
  return state;
}
