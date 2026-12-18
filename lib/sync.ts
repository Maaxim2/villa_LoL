import { mainAccounts, processMatch } from "./challenges";
import { getChampions, lookup } from "./ddragon";
import { getKills, getMatch, getMatchIds, getProfileIcon, RiotError, type KillEvent } from "./riot";
import { fillCards, presetFor, resolveSpots, teamRewards } from "./collection-server";
import { matchPlans, type CaptureRoll } from "./collection";
import { activeGroup } from "./game-plan";
import { matchHeist } from "./heist";
import { loadState, riotKey, saveState } from "./state";
import type { State } from "./types";

const MAX_NEW_MATCHES = 15;
/**
 * Riot publishes a game's timeline (who killed whom) a little after the game itself. Until this
 * long after the end, a game without its timeline waits for the next Synchro rather than losing
 * its captures; after that, only the captures drawn live by the overlays count.
 */
const TIMELINE_WAIT_MS = 45 * 60_000;

/** Kills made by the tracked players in a timeline. */
export function timelineKills(kills: KillEvent[] | undefined, tracked: { puuid: string }[]) {
  const ids = new Set(tracked.map(p => p.puuid));
  return kills?.filter(e => e.killer && ids.has(e.killer)).length ?? 0;
}

/** Pull new games for every player under the same action lock as gifts and other mutations. */
export async function syncAll(force = false, current?: State) {
  let state = current ?? await loadState();
  if (state.weekend?.closedAt) return state;
  if (!force && state.lastSync && Date.now() - state.lastSync < 90_000) return state;
  const key = riotKey(state);
  if (!key || state.players.length === 0) return state;

  try {
    const { regional, startTime } = state.config;
    const ids = new Set<string>();
    for (const p of state.players) {
      for (const puuid of [p.puuid, ...(p.alts ?? []).map((a) => a.puuid)])
        for (const id of await getMatchIds(regional, puuid, startTime, key)) ids.add(id);
    }
    const fresh = [...ids].filter((id) => !state.processed.includes(id));
    const matches = [];
    for (const id of fresh.slice(0, MAX_NEW_MATCHES)) {
      const match = await getMatch(regional, id, key);
      // Riot takes whole seconds. A game just before a reset must not delay the next timeline.
      if (match.start >= startTime) matches.push(match);
    }
    matches.sort((a, b) => a.start - b.start);

    // Collection: who killed whom (timeline), and the captures already drawn live by the overlays.
    const { champs } = await getChampions();
    const info = lookup(champs);
    const champions = champs.map(c => c.id);
    let waiting: string | undefined;
    const ours = new Set(state.players.flatMap(p => [p.puuid, ...(p.alts ?? []).map(a => a.puuid)]));
    const processed = new Set<string>();
    for (const m of matches) {
      if (!state.collectionOn || m.duration < 300) {
        processMatch(state, m, info);
        continue;
      }
      let kills: KillEvent[] | undefined;
      let why = "";
      try {
        kills = await getKills(regional, m.id, key);
      } catch (e) {
        why = e instanceof RiotError ? e.message : String(e);
      }
      const presets: Record<string, CaptureRoll[]> = {};
      let missing = false;
      for (const p of m.participants.filter((x) => ours.has(x.puuid))) {
        const main = state.players.find((pl) => pl.puuid === p.puuid || pl.alts?.some((a) => a.puuid === p.puuid))!;
        const pre = await presetFor(main.puuid, p.champion, m.start, state.weekend?.id);
        if (pre) presets[main.puuid] = pre;
        if ((pre?.filter(r => r.kind === "kill").length ?? 0) < p.kills ||
            (pre?.filter(r => r.kind === "assist").length ?? 0) < p.assists) missing = true;
      }
      // Overlay rolls can replace missing captures, never a duo timeline.
      let missingHeist = false;
      if (activeGroup(state, m.start)?.key === "heist") {
        const mapped = mainAccounts(state, m, kills);
        const tracked = mapped.match.participants.filter(p => ours.has(p.puuid));
        const { counts, grouped } = matchPlans(state, tracked, m.start);
        // Only a timeline that is absent or still short of the scoreboard's kills is worth waiting
        // for. A full one that disagrees on assists will not change: the heist stays pending.
        missingHeist = grouped && tracked.every(p => counts(p.puuid)) && !matchHeist(mapped.match, tracked, mapped.kills) &&
          timelineKills(mapped.kills, tracked) < tracked.reduce((n, p) => n + p.kills, 0);
      }
      if (((!kills?.length && missing) || missingHeist) && Date.now() - (m.start + m.duration * 1000) < TIMELINE_WAIT_MS) {
        const detail = why || (kills ? `journal incomplet, ${kills.length} élimination${kills.length > 1 ? "s" : ""} publiée${kills.length > 1 ? "s" : ""}` : "");
        const left = Math.max(1, Math.ceil((m.start + m.duration * 1000 + TIMELINE_WAIT_MS - Date.now()) / 60_000));
        waiting = `Détail des kills indisponible chez Riot${detail ? " (" + detail + ")" : ""}. Relance la synchro dans quelques minutes pour ${missingHeist ? "le casse de Bilgewater" : "les captures"} (au plus ${left} min d'attente, ensuite la partie est comptée sans).`;
        break;
      }
      processMatch(state, m, info, Math.random, { kills, presets, champions });
      processed.add(m.id);
    }
    if (state.collectionOn) {
      await fillCards(state);
      const notes = [...(await resolveSpots(state)), ...(await teamRewards(state))];
      const latest = state.matches.find(m => processed.has(m.id));
      if (notes.length && latest) latest.notes.push(...notes);
    }
    // Fill in summoner icons for players who have no game yet.
    const platform = [...ids, ...state.processed][0]?.split("_")[0];
    for (const p of state.players) {
      if (p.profileIcon != null) continue;
      p.profileIcon = await getProfileIcon(regional, p.puuid, key, platform).catch(() => undefined);
    }
    state.lastSync = Date.now();
    state.lastSyncError = waiting;
    await saveState(state);
  } catch (e) {
    state = await loadState();
    state.lastSync = Date.now();
    state.lastSyncError = e instanceof RiotError ? e.message : String(e);
    await saveState(state);
  }
  return state;
}
