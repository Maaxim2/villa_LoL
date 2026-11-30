import { processMatch } from "./challenges";
import { getChampions, lookup } from "./ddragon";
import { getMatch, getMatchIds, RiotError } from "./riot";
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
      for (const id of await getMatchIds(regional, p.puuid, startTime, key)) ids.add(id);
    }
    const fresh = [...ids].filter((id) => !state.processed.includes(id));
    const matches = [];
    for (const id of fresh.slice(0, MAX_NEW_MATCHES)) matches.push(await getMatch(regional, id, key));
    matches.sort((a, b) => a.start - b.start);

    // Reload just before writing to keep actions made during the Riot calls.
    state = await loadState();
    const info = lookup((await getChampions()).champs);
    for (const m of matches) processMatch(state, m, info);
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
