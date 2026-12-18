import { getBuilds } from "./builds";
import { buildLookup, fillLoanBuilds } from "./loans";
import { canStartActivity, pendingModes, startActivity } from "./activities";
import { ACTIVITIES, pick } from "./challenges";
import { cardOf, champKey, collectionOf, isPoolPlayer, MAP_SPOTS, newCard, resolvedMapModes, spotChampion, TEAM_MILESTONES, teamDex, type CaptureRoll } from "./collection";
import { getChampions } from "./ddragon";
import { kvGet } from "./store";
import { starterCandidates, starterOf, starterRole } from "./starters";
import type { State } from "./types";

/** Capture rolls drawn live by the overlay for one game. */
export interface LiveCaptures {
  /** Estimated game start (ms). */
  start: number;
  champion: string;
  gameTime: number;
  rolls: CaptureRoll[];
}
// Keep the original keys for existing villas. An in-flight overlay request can
// finish after a reset without overwriting the first rolls of the next weekend.
export const liveCapKey = (puuid: string, weekendId = 1) =>
  weekendId === 1 ? `villa:livecap:${puuid}` : `villa:livecap:${weekendId}:${puuid}`;
export const liveKey = (puuid: string, weekendId = 1) =>
  weekendId === 1 ? `villa:live:${puuid}` : `villa:live:${weekendId}:${puuid}`;
/** Live games kept per player, so a game not synced yet keeps its rolls while the next one is played. */
export const LIVE_GAMES_KEPT = 30; // Same history window as getMatchIds.
const SAME_GAME_MS = 5 * 60_000;

/** The live games of a player, newest last (older versions stored a single game). */
export async function liveGames(puuid: string, weekendId?: number): Promise<LiveCaptures[]> {
  const v = await kvGet<LiveCaptures | LiveCaptures[]>(liveCapKey(puuid, weekendId));
  return !v ? [] : Array.isArray(v) ? v : [v];
}

/** The live game in `games` that is this one (same champion, start within 5 minutes). */
export function findLiveGame(games: LiveCaptures[], champion: string, start: number) {
  return games
    .filter((g) => champKey(g.champion) === champKey(champion) && Math.abs(g.start - start) <= SAME_GAME_MS)
    .sort((a, b) => Math.abs(a.start - start) - Math.abs(b.start - start))[0];
}

/** Puts a live game back in the list (replacing its older copy) and keeps the newest ones. */
export function storeLiveGame(games: LiveCaptures[], lc: LiveCaptures) {
  const rest = games.filter((g) => g !== lc && !(champKey(g.champion) === champKey(lc.champion) && Math.abs(g.start - lc.start) <= SAME_GAME_MS));
  return [...rest, lc].sort((a, b) => a.start - b.start).slice(-LIVE_GAMES_KEPT);
}

/** Live rolls of a player that belong to this game. */
export async function presetFor(puuid: string, champion: string, start: number, weekendId?: number) {
  return findLiveGame(await liveGames(puuid, weekendId), champion, start)?.rolls;
}

/** Only show unconfirmed captures to their owner. The live log remains read-only here:
 * a processed game (including a gift already sent) must never appear as pending again. */
export async function pendingCaptures(state: State, me?: string) {
  if (state.weekend?.closedAt || !state.collectionOn || !me || !state.players.some(p => p.puuid === me)) return [];
  const games = await liveGames(me, state.weekend?.id);
  const synced = new Set<LiveCaptures>();
  for (const match of state.matches) {
    const part = match.tracked.find(p => p.puuid === me);
    if (!part) continue;
    const game = findLiveGame(games, part.champion, match.start);
    if (game) synced.add(game);
  }
  return games
    .filter(g => !synced.has(g) && g.start >= state.config.startTime && g.gameTime >= 300)
    .flatMap(g => g.rolls.filter(r => r.captured).map(r => r.champ ?? r.victim));
}

/** Draw the builds owed for new cards and rank milestones. Players spend plans manually. */
export async function fillCards(state: State, rnd = Math.random, only?: string) {
  for (const p of state.players) {
    if (only && p.puuid !== only) continue;
    for (const card of p.collection?.cards ?? []) {
      let n = card.pendingBuilds ?? 0;
      const noRunes = card.builds.filter((b) => !b.runes);
      if (!n && !noRunes.length) continue;
      const { builds } = await getBuilds(card.champ).catch(() => ({ builds: [] as Awaited<ReturnType<typeof getBuilds>>["builds"] }));
      // Builds unlocked before runes existed: give them the runes of the same items, when known.
      const same = (a: number[], b: number[]) => [...a].sort().join("-") === [...b].sort().join("-");
      for (const old of noRunes) {
        const match = builds.find((b) => b.runes && same(b.items, old.items) && !card.builds.some((x) => x.id === b.id));
        if (match) Object.assign(old, { id: match.id, runes: match.runes });
      }
      if (!n) continue;
      const free = builds.filter((b) => !card.builds.some((x) => x.id === b.id));
      while (n > 0 && free.length) {
        const b = free.splice(Math.floor(rnd() * free.length), 1)[0];
        card.builds.push({ id: b.id, items: b.items, ...(b.runes ? { runes: b.runes } : {}) });
        n--;
      }
      // Nothing left to unlock: drop what is owed. Keep it if the stats were unreachable.
      card.pendingBuilds = builds.length ? undefined : n || undefined;
    }
  }
}

/** Team collection milestones: rewards for everyone the first time they are reached. */
export async function teamRewards(state: State, rnd = Math.random): Promise<string[]> {
  const notes: string[] = [];
  const n = teamDex(state).length;
  const reached = new Set(state.teamMilestones ?? []);
  const { champs } = await getChampions();
  for (const ms of TEAM_MILESTONES) {
    if (n < ms.n || reached.has(ms.n)) continue;
    reached.add(ms.n);
    notes.push(`[villa] Collection de la villa : ${ms.n} champions ! ${ms.label}`);
    for (const p of state.players) {
      if (ms.n === 15 && !isPoolPlayer(p)) {
        const free = champs.filter((c) => !p.collection?.cards.some((x) => x.champ.toLowerCase() === c.id.toLowerCase()));
        if (free.length) collectionOf(p).cards.push(newCard(pick(free, rnd).id, "team", Date.now()));
      }
      if (ms.n === 30) collectionOf(p).tokens.mode++;
    }
  }
  state.teamMilestones = [...reached];
  return notes;
}

/** The group draw and late joiners use the same role and duplicate rules. */
export async function drawStarters(state: State, rnd = Math.random, only?: string) {
  const { champs } = await getChampions();
  const ids = champs.map(c => c.id);
  const taken = new Set<string>();
  for (const p of state.players) {
    const starter = starterOf(p);
    if (starter) taken.add(champKey(starter));
    for (const id of p.pool ?? []) taken.add(champKey(id));
  }
  // Give restricted draws first choice, especially with the small offline catalog.
  const players = state.players.filter(p => !only || p.puuid === only);
  players.sort((a, b) => Number(!!starterRole(b)) - Number(!!starterRole(a)));
  for (const p of players) {
    const c = collectionOf(p);
    // Fixed-pool players get cards for their champions, to unlock and follow builds on them.
    if (isPoolPlayer(p)) {
      for (const champ of p.pool!) if (!c.cards.some((x) => x.champ.toLowerCase() === champ.toLowerCase())) c.cards.push(newCard(champ, "starter", Date.now()));
      continue;
    }
    if (starterOf(p)) continue;
    const candidates = starterCandidates(p, ids);
    const owned = new Set(c.cards.map(card => champKey(card.champ)));
    const missing = candidates.filter(id => !owned.has(champKey(id)));
    const free = missing.filter(id => !taken.has(champKey(id)));
    const champ = pick(free.length ? free : missing.length ? missing : candidates, rnd);
    taken.add(champKey(champ));
    c.starter = champ;
    if (!owned.has(champKey(champ))) c.cards.push(newCard(champ, "starter", Date.now()));
  }
  // A theme drawn before the initial collection already has a lineup. Keep
  // those reserved champions playable even if the starter draw differs.
  if (!state.collectionOn && state.theme?.recommended) {
    for (const p of state.players) {
      const champ = state.theme.recommended[p.puuid];
      if (champ && !isPoolPlayer(p) && !cardOf(p, champ)) (state.theme.loans ??= {})[p.puuid] = champ;
    }
  }
  state.collectionOn = true;
  await fillCards(state, rnd, only);
}

/** Shared stops advance in road order, once per villa. Personal encounters
 * use a separate slot and stay queued while another build is imposed. */
export async function resolveSpots(state: State, now = Date.now()): Promise<string[]> {
  const notes: string[] = [];
  const resolved = state.mapModes = resolvedMapModes(state);
  const lookup = buildLookup();
  const next = pendingModes(state).find(sp => canStartActivity(state, sp.mode, true));
  if (state.collectionOn && next) {
    const owner = state.players.find(p => p.collection?.pendingSpots?.includes(next.id))!;
    try {
      const detail = await startActivity(state, next.mode, now, undefined, true, lookup);
      resolved.push(next.id);
      const label = ACTIVITIES[next.mode].label + (detail ? ` · ${detail}` : "");
      state.mode = { by: owner.puuid, key: next.mode, spotId: next.id, mode: `${label} (${next.name})`, at: now };
      notes.push(`[map] ${owner.gameName} atteint ${next.name} · prochain défi collectif, ${label}`);
    } catch {
      // A partial/offline champion catalog can make a group draw impossible.
      // Keep the stop instead of rolling back scores from this sync.
      notes.push(`[map] ${next.name} reste en attente d'un tirage réalisable.`);
    }
  }

  await Promise.all(state.players.map(async pl => {
    const c = pl.collection;
    if (!c?.pendingSpots?.length) return;
    const pending = c.pendingSpots.filter(id => !resolved.includes(id));
    c.pendingSpots = pending.length ? pending : undefined;
    if (!state.collectionOn || state.imposed?.some(x => x.target === pl.puuid && (x.reason === "map" || x.build))) return;
    const spot = MAP_SPOTS.find(x => x.kind === "champion" && pending.includes(x.id));
    if (!spot) return;
    const champ = spotChampion(state, spot);
    const build = await lookup(champ);
    if (!build) {
      notes.push(`[map] Rencontre de ${pl.gameName} avec ${champ} en attente du stuff. Nouvel essai à la prochaine synchro.`);
      return;
    }
    (state.imposed ??= []).push({
      id: crypto.randomUUID(), target: pl.puuid, by: "map", from: `${champ}, ${spot.name.toLowerCase()}`,
      build, reason: "map", spotId: spot.id, at: now,
    });
    const rest = pending.filter(id => id !== spot.id);
    c.pendingSpots = rest.length ? rest : undefined;
    notes.push(`[map] ${pl.gameName} rencontre ${champ} (${spot.name}). Son stuff est une option pour la prochaine partie.`);
  }));
  await fillLoanBuilds(state, lookup);
  return notes;
}
