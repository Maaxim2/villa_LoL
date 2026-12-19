import { planFor, type GamePlan } from "./game-plan";
import type { KillEvent } from "./riot";
import { cardRankGain, TIERS, type CardRankGain } from "./card-rank";
export { MAX_TIER, TIERS } from "./card-rank";
import { championsOf, champRegion, REGION_NAMES, regionAtElo, type RegionId } from "./regions";
import { BUILD_EVERY, eloGain, eloOf, IMPOSE_EVERY_ELO, rankOf, stepsBetween } from "./elo";
import type { ActivityKey, Card, Collection, MatchSummary, PartSummary, Player, State, TrackedGame } from "./types";

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

/**
 * Both kills and assists advance the same guarantee.
 * At most `perGame` captures in one game. Fixed-pool players (LePalouf) have their odds multiplied
 * by `poolOdds` and at most `poolPerGame` capture per game.
 * `wild`: chance that a capture brings a random champion instead of the one killed.
 */
export const CAPTURE = { kill: 0.06, assist: 0.05, pity: 20, perGame: 3, poolOdds: 0.5, poolPerGame: 1, wild: 0.1 };
/** Capture odds are multiplied by this for champions of the region where the player stands on the map. */
export const REGION_BONUS = 2;
/** Kill streaks (kills without dying in the game) multiply the kill capture odds. */
export const STREAKS = [
  { at: 3, mult: 1.5, label: "Série meurtrière" },
  { at: 5, mult: 2, label: "Déchaîné" },
  { at: 8, mult: 3, label: "Légendaire" },
];
/** Odds never go above this, so a capture stays a surprise. */
export const MAX_ODDS = 0.9;

/**
 * Places on the map road. Each player records the stop once. Modes are shared:
 * - "champion": you meet a champion of the region; your next game, whatever you play,
 *   you can try that champion's most played build instead of your own;
 * - "mode": the first arrival triggers one activity for the whole villa.
 */
export const MAP_SPOTS = [
  { id: "taverne", elo: 900, region: "bilgewater", kind: "mode", mode: "heist", name: "Taverne des contrebandiers" },
  { id: "quais", elo: 1000, region: "bilgewater", kind: "champion", name: "Rencontre sur les quais" },
  { id: "temple", elo: 1150, region: "ionia", kind: "mode", mode: "theme", name: "Temple des lanternes" },
  { id: "remparts", elo: 1450, region: "demacia", kind: "champion", name: "Rencontre aux remparts" },
  { id: "arene", elo: 1850, region: "noxus", kind: "mode", mode: "draft", name: "Arène noxienne" },
  { id: "atelier", elo: 2300, region: "piltover", kind: "champion", name: "Rencontre à l'atelier" },
  { id: "sanctuaire", elo: 2750, region: "targon", kind: "mode", mode: "roulette", name: "Sanctuaire des Aspects" },
] as const satisfies readonly { id: string; elo: number; region: RegionId; kind: "mode" | "champion"; mode?: ActivityKey; name: string }[];
export type MapSpot = (typeof MAP_SPOTS)[number];
/** Infer shared stops from saves made before the group history existed. */
export function resolvedMapModes(state: State) {
  return state.mapModes ?? MAP_SPOTS.filter((sp) => sp.kind === "mode" && state.players.some(({ collection: c }) =>
    c?.eventsSeen?.includes(sp.id) && !c.pendingSpots?.includes(sp.id),
  )).map((sp) => sp.id);
}

/** XP for building the met champion's build in the next game. */
export const ENCOUNTER_XP = 100;

/** The champion met at a "champion" place: drawn among the region's champions, fixed for the weekend. */
export function spotChampion(state: Pick<State, "config">, spot: Pick<MapSpot, "id" | "region">) {
  const list = championsOf(spot.region);
  let h = 2166136261;
  for (const ch of `${state.config.startTime ?? 0}:${spot.id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return list[(h >>> 0) % list.length];
}

/** XP per game event. Build and role goals share one reward slot. */
export const XP = { game: 100, win: 80, kill: 5, assist: 5, combatCap: 90, capture: 25, build: 80, mvp: 40, goal: 20 };
/** XP for each challenge point (heist, theme, draft...): 1 point = +5 Elo. */
export const XP_PER_POINT = 25;

/**
 * Champion fatigue: playing the same champion again and again wears it out. Only consecutive
 * games that counted reduce the participation reward.
 * Not for fixed-pool players (LePalouf), nor for a champion you did not choose (chest, reverse
 * draft, imposition, theme loan).
 */
export const FATIGUE = { window: 2, mult: [1, 0.75, 0.5] };

// No rotation is possible with a single card.
const rotationPossible = (pl: Player) => !isPoolPlayer(pl) && (pl.collection?.cards.length ?? 0) > 1;

/** Fatigue of a champion for a player, from the games that counted before `before`. */
export function fatigueOf(state: Pick<State, "matches">, pl: Player, champ: string, before = Infinity) {
  if (!rotationPossible(pl)) return { games: 0, mult: 1 };
  const recent = state.matches
    .filter((m) => m.start < before)
    .map((m) => ({ start: m.start, t: m.tracked.find((t) => t.puuid === pl.puuid) }))
    .filter((x) => x.t && x.t.counted !== false)
    .sort((a, b) => b.start - a.start)
    .slice(0, FATIGUE.window);
  let games = 0;
  for (const x of recent) {
    if (!same(x.t!.champion, champ)) break;
    games++;
  }
  return { games, mult: FATIGUE.mult[Math.min(games, FATIGUE.mult.length - 1)] };
}

/** A random champion for a wild capture, never the one killed. */
export function wildChamp(champions: string[], victim: string, rnd = Math.random) {
  const list = champions.filter((c) => !same(c, victim));
  return list.length ? list[Math.floor(rnd() * list.length)] : undefined;
}

/** Does the player already have this champion? Fixed-pool players collect cards too. */
export function owns(pl: Player, champ: string) {
  return !!cardOf(pl, champ);
}

/** A random champion the player does not have yet (and not in `exclude`). */
export function randomUnowned(pl: Player, champions: string[], rnd = Math.random, exclude: string[] = []) {
  const list = champions.filter((c) => !owns(pl, c) && !exclude.some((x) => same(x, c)));
  return list.length ? list[Math.floor(rnd() * list.length)] : undefined;
}

/**
 * The champion a capture actually brings. Now and then a wild one answers instead of the one
 * killed; and capturing a champion you already have brings a random one you do not have.
 * `taken` = champions already captured earlier in the same game, not yet added.
 */
export function captureTarget(pl: Player, victim: string, champions: string[] = [], rnd = Math.random, taken: string[] = []) {
  if (champions.length && rnd() < CAPTURE.wild) {
    const wild = randomUnowned(pl, champions, rnd, [victim, ...taken]);
    if (wild) return { champ: wild, wild: true };
  }
  if (owns(pl, victim) || taken.some((t) => same(t, victim))) {
    const other = randomUnowned(pl, champions, rnd, taken);
    if (other) return { champ: other, dup: true };
  }
  return { champ: victim };
}

/** Only the last champion can be tired. Switching once resets the streak. */
export function fatigueList(state: Pick<State, "matches">, pl: Player) {
  if (!rotationPossible(pl)) return [];
  const champ = [...state.matches].sort((a, b) => b.start - a.start)
    .map(m => m.tracked.find(t => t.puuid === pl.puuid && t.counted !== false))
    .find(Boolean)?.champion;
  return champ ? [{ champ, ...fatigueOf(state, pl, champ), restIn: 1 }] : [];
}

/** A deferred chest or order must never authorize a champion or cancel fatigue. */
export function isGivenChamp(state: State, pl: Player, champ: string, start: number, plan = planFor(state, pl, start)) {
  return same(plan.champ, champ);
}

/** Champion level (1 to 7) from the XP earned while playing it. */
export const CHAMP_LEVELS = [0, 200, 500, 900, 1400, 2000, 2800];
export function champLevel(xp = 0) {
  let level = 1;
  while (level < CHAMP_LEVELS.length && xp >= CHAMP_LEVELS[level]) level++;
  const from = CHAMP_LEVELS[level - 1];
  const to = CHAMP_LEVELS[level];
  return { level, into: xp - from, need: to != null ? to - from : 0, max: to == null };
}

/** MVPs needed for a "Choix du mode" token. */
export const MODE_EVERY = 2;

export const TEAM_MILESTONES: { n: number; label: string }[] = [
  { n: 15, label: "Un champion au hasard pour chacun" },
  { n: 30, label: "Un jeton « Choix du mode » pour chacun" },
  { n: 50, label: "Trophée de la villa" },
];


/** LePalouf's goals, by role: damage/min, CS/min, max deaths, vision/min. */
export const ROLE_GOALS: Record<string, { dmg: number; cs: number; deaths: number; vision: number }> = {
  TOP: { dmg: 600, cs: 6.5, deaths: 5, vision: 0.6 },
  JUNGLE: { dmg: 550, cs: 5.5, deaths: 5, vision: 0.9 },
  MIDDLE: { dmg: 750, cs: 7, deaths: 5, vision: 0.6 },
  BOTTOM: { dmg: 750, cs: 7.5, deaths: 5, vision: 0.5 },
  UTILITY: { dmg: 350, cs: 1, deaths: 6, vision: 2 },
};
const DEFAULT_GOALS = ROLE_GOALS.MIDDLE;

export function goalsFor(position: string) {
  return ROLE_GOALS[position] ?? DEFAULT_GOALS;
}

/** Which of the role goals a game meets. */
export function goalResults(p: Pick<PartSummary, "damage" | "cs" | "deaths" | "vision" | "position">, durationSec: number) {
  const g = goalsFor(p.position);
  const min = Math.max(1, durationSec / 60);
  return [
    { key: "dmg", label: `${g.dmg} dégâts/min`, value: Math.round(p.damage / min), ok: p.damage / min >= g.dmg },
    { key: "cs", label: `${g.cs} CS/min`, value: Math.round((p.cs / min) * 10) / 10, ok: p.cs / min >= g.cs },
    { key: "deaths", label: `${g.deaths} morts max`, value: p.deaths, ok: p.deaths <= g.deaths },
    { key: "vision", label: `${g.vision} vision/min`, value: Math.round((p.vision / min) * 10) / 10, ok: p.vision / min >= g.vision },
  ];
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const collectionOf = (pl: Player): Collection =>
  (pl.collection ??= { cards: [], xp: 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 });

/**
 * Adds XP (so Elo) and hands out the climbing rewards: a build plan every 100 Elo, an imposition
 * token every 600 Elo, and the map places passed. Returns the rank reached when it changed.
 */
export function addXp(pl: Player, n: number) {
  const c = collectionOf(pl);
  const before = eloOf(c.xp);
  c.xp += n;
  const after = eloOf(c.xp);
  c.tokens.build += stepsBetween(before, after, BUILD_EVERY);
  c.tokens.impose += stepsBetween(before, after, IMPOSE_EVERY_ELO);
  for (const sp of MAP_SPOTS) {
    if (after < sp.elo || c.eventsSeen?.includes(sp.id)) continue;
    (c.eventsSeen ??= []).push(sp.id);
    (c.pendingSpots ??= []).push(sp.id);
  }
  const r0 = rankOf(before), r1 = rankOf(after);
  return r1.index > r0.index ? r1 : undefined;
}

/** Champion names compared on letters and digits only: "Kai'Sa" = "Kaisa", "FiddleSticks" = "Fiddlesticks". */
export const champKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const same = (a?: string, b?: string) => !!a && !!b && champKey(a) === champKey(b);
export const cardOf = (pl: Player, champ: string) => pl.collection?.cards.find((c) => same(c.champ, champ));

/** Players with a fixed pool use their roster instead of captured cards. */
export const isPoolPlayer = (pl: Player) => !!pl.pool?.length;

/** Champions a player may play in a game starting at `start` and still progress. */
export function allowedChamps(state: State, pl: Player, start: number): string[] {
  const out = (pl.collection?.cards ?? []).map((c) => c.champ);
  const champ = planFor(state, pl, start).champ;
  if (champ && !out.some(c => same(c, champ))) out.push(champ);
  return out;
}

/** An augmenting path can free a scarce champion for someone with fewer choices. */
function matchChampions(players: Player[], choices: (p: Player) => string[]) {
  const match = new Map<string, Player>();
  const assign = (p: Player, visited: Set<string>): boolean => {
    for (const champ of choices(p)) {
      if (visited.has(champ)) continue;
      visited.add(champ);
      const other = match.get(champ);
      if (other && !assign(other, visited)) continue;
      match.set(champ, p);
      return true;
    }
    return false;
  };
  const missing = players.filter(p => !assign(p, new Set()));
  return { match, missing };
}

/** A personal draw, imposition or draft must leave the other fixed pools
 * playable simultaneously, even when two of them share the same champions. */
export function reservedChampions(state: State, target: string) {
  const taken = new Set<string>();
  const fixed: Player[] = [];
  for (const p of state.players) {
    if (p.puuid === target) continue;
    const champ = planFor(state, p).champ;
    if (champ) taken.add(champ);
    else if (isPoolPlayer(p)) fixed.push(p);
  }
  const available = (p: Player) => p.pool!.filter(c => !taken.has(c));
  const { match } = matchChampions(fixed, available);
  const reserved = [...taken];
  // Only a champion in the current lineup can be indispensable.
  for (const champ of match.keys()) {
    const alternative = matchChampions(fixed, p => available(p).filter(c => c !== champ));
    if (alternative.match.size < match.size) reserved.push(champ);
  }
  return reserved;
}

/** Find distinct champions, keeping as many owned cards as possible. */
export function themeAssignment(state: State, fits: string[], rnd = Math.random) {
  const possible = new Map<string, string[]>();
  const collectors = state.players.filter(p => !isPoolPlayer(p));
  const fixed = state.players.filter(isPoolPlayer);
  const fitting = new Set(fits.map(champKey));
  for (const p of fixed) {
    possible.set(p.puuid, [...p.pool!].sort((a, b) => Number(fitting.has(champKey(a))) - Number(fitting.has(champKey(b)))));
  }
  for (const p of collectors) {
    possible.set(p.puuid, fits.filter(c => !state.collectionOn || cardOf(p, c)));
  }
  const { match, missing } = matchChampions([...fixed, ...collectors], p => possible.get(p.puuid)!);
  if (missing.some(isPoolPlayer)) return;
  const free = fits.filter(c => !match.has(c));
  if (free.length < missing.length) return;
  const loans: Record<string, string> = {};
  for (const p of missing) {
    const champ = free.splice(Math.floor(rnd() * free.length), 1)[0];
    loans[p.puuid] = champ;
    match.set(champ, p);
  }
  return { loans, recommended: Object.fromEntries([...match].map(([champ, p]) => [p.puuid, champ])) };
}

export function themeLoans(state: State, fits: string[], rnd = Math.random): Record<string, string> {
  if (!state.collectionOn) return {};
  return themeAssignment(state, fits, rnd)?.loans ?? {};
}

/** Does this game count for the player (points, XP, captures)? */
export function gameCounts(state: State, pl: Player, champ: string, start: number, plan = planFor(state, pl, start)) {
  if (!state.collectionOn || isGivenChamp(state, pl, champ, start, plan)) return true;
  return isPoolPlayer(pl) ? pl.pool!.some(c => same(c, champ)) : !!cardOf(pl, champ);
}

/** Historic gifts can be recovered from captures recorded before the counter existed. */
export function giftsSent(state: State, p: Player) {
  return p.collection?.giftsSent ?? Math.max(0, state.matches.reduce((total, match) =>
    total + (match.tracked.find(t => t.puuid === p.puuid)?.captures?.filter(c => c.result === "gift").length ?? 0),
  0) - (p.collection?.gifts?.length ?? 0));
}

/** Fixed-pool players keep a card of each capture; a gift is a copy. */
export function collectionSize(_state: State, p: Player) {
  return p.collection?.cards.length ?? 0;
}

/** Older saves kept LePalouf's captures only as gifts. Give him the cards of
 * everything he captured, offered or not. Safe to run on every load. */
export function poolCards(state: State) {
  for (const p of state.players) {
    if (!isPoolPlayer(p) || !p.collection) continue;
    const found: [string, number][] = (p.collection.gifts ?? []).map(g => [g, Date.now()]);
    for (const m of state.matches)
      for (const c of m.tracked.find(t => t.puuid === p.puuid)?.captures ?? [])
        if (c.result === "gift") found.push([c.champ, m.start]);
    for (const [champ, at] of found) if (!cardOf(p, champ)) p.collection.cards.push(newCard(champ, "capture", at));
  }
}

/** A solo game cannot borrow a champion from a group challenge. Evaluate
 * eligibility first with the loans, then exclude them if the party is too small. */
export function matchPlans(state: State, tracked: PartSummary[], start: number) {
  const players = new Map(state.players.map(pl => [pl.puuid, pl]));
  const plans = new Map<string, GamePlan>();
  const counted = new Set<string>();
  const prepare = (groupPlayable: boolean) => {
    counted.clear();
    for (const p of tracked) {
      const pl = players.get(p.puuid)!;
      const plan = planFor(state, pl, start, groupPlayable);
      plans.set(p.puuid, plan);
      if (gameCounts(state, pl, p.champion, start, plan)) counted.add(p.puuid);
    }
  };
  prepare(true);
  const allies = tracked.filter(p => counted.has(p.puuid));
  const grouped = counted.size >= 2 && allies.every(p => p.teamId === allies[0].teamId);
  if (!grouped && [...plans.values()].some(p => p.reserved)) prepare(false);
  return { plans, counts: (id: string) => counted.has(id), grouped };
}

/* ------------------------------------------------------------------ */
/* Captures                                                            */
/* ------------------------------------------------------------------ */

/** One capture attempt, in the order of the game. `n` = rank among the player's kills (or assists). */
export interface CaptureRoll {
  kind: "kill" | "assist";
  n: number;
  victim: string;
  /** Game clock, in milliseconds. Absent on old overlay saves. */
  atMs?: number;
  captured: boolean;
  /** Champion actually obtained, when decided live (wild capture or one already owned). */
  champ?: string;
  wild?: boolean;
  dup?: boolean;
}

/** A kill or assist of the player on an enemy champion. */
export interface Involvement {
  kind: "kill" | "assist";
  n: number;
  victim: string;
  atMs?: number;
  /** For kills: kills in a row without dying, this one included. */
  streak?: number;
}

/** What changes a player's capture odds: the region where they stand on the map, a fixed pool. */
export interface CaptureMods {
  region?: RegionId;
  /** Odds multiplier (fixed-pool players). */
  odds?: number;
  /** Most captures in one game. */
  max?: number;
}

/** The capture modifiers of a player right now. */
export function captureMods(pl: Player, start = Infinity): CaptureMods {
  const hunt = pl.collection?.hunt;
  const region = hunt && hunt.at <= start ? hunt.region : regionAtElo(eloOf(pl.collection?.xp ?? 0));
  return isPoolPlayer(pl) ? { region, odds: CAPTURE.poolOdds, max: CAPTURE.poolPerGame } : { region, max: CAPTURE.perGame };
}

export function streakOf(streak = 0) {
  let best: (typeof STREAKS)[number] | undefined;
  for (const s of STREAKS) if (streak >= s.at) best = s;
  return best;
}

/** Odds of capturing on this kill or assist, before the pity rule. */
export function captureOdds(x: Pick<Involvement, "kind" | "victim" | "streak">, mods: CaptureMods = {}) {
  let p = CAPTURE[x.kind];
  if (mods.region && champRegion(x.victim) === mods.region) p *= REGION_BONUS;
  if (x.kind === "kill") p *= streakOf(x.streak)?.mult ?? 1;
  p *= mods.odds ?? 1;
  return Math.min(MAX_ODDS, p);
}

/** A partial live snapshot or a missing Riot event must never erase an announced roll.
 * Match each event once, using the game clock before the less reliable kill/assist rank. */
function reconcileAttempts(inv: Involvement[], preset: CaptureRoll[], score?: Pick<PartSummary, "kills" | "assists">) {
  const attempts: { event: Involvement; saved?: CaptureRoll }[] = inv.map(event => ({ event }));
  if (!preset.length) return attempts;
  const pending = new Set(preset);
  const pair = (matches: (x: Involvement, r: CaptureRoll) => boolean) => {
    for (const a of attempts) {
      if (a.saved) continue;
      for (const r of pending) {
        if (!matches(a.event, r)) continue;
        a.saved = r;
        pending.delete(r);
        break;
      }
    }
  };
  const close = (x: Involvement, r: CaptureRoll) =>
    x.atMs != null && r.atMs != null && Math.abs(x.atMs - r.atMs) <= 3000;
  // When Riot accounts for every kill (or assist), unmatched live rolls of that kind
  // are already present, even if the two game clocks drifted. A partial tick cannot say this.
  const complete = {
    kill: score && inv.filter(x => x.kind === "kill").length === score.kills,
    assist: score && inv.filter(x => x.kind === "assist").length === score.assists,
  };
  const byRank = (x: Involvement, r: CaptureRoll) =>
    x.kind === r.kind && (complete[x.kind] || x.atMs == null || r.atMs == null);
  // Riot can correct an assist to a kill. The same victim and time still identify the event.
  pair((x, r) => close(x, r) && same(x.victim, r.victim));
  pair((x, r) => byRank(x, r) && x.n === r.n && same(x.victim, r.victim));
  pair((x, r) => byRank(x, r) && same(x.victim, r.victim));
  // Localized names and older snapshots can disagree on the name of the victim.
  pair((x, r) => (x.kind === r.kind && close(x, r)) || (byRank(x, r) && x.n === r.n));
  for (const r of pending) attempts.push({ event: r, saved: r });
  if (pending.size && attempts.every(a => a.event.atMs != null)) {
    attempts.sort((a, b) => a.event.atMs! - b.event.atMs!);
  }
  return attempts;
}

/** Reserve the announced captures before rolling newly discovered events. After the cap
 * no more rolls count towards the guarantee, including for a one-gift roster. */
export function rollCaptures(
  inv: Involvement[], pity: number, rnd = Math.random, preset: CaptureRoll[] = [],
  mods: CaptureMods = {}, score?: Pick<PartSummary, "kills" | "assists">,
) {
  const rolls: CaptureRoll[] = [];
  const max = mods.max ?? Infinity;
  let reserved = preset.filter(r => r.captured).length;
  let got = 0;
  for (const { event: x, saved } of reconcileAttempts(inv, preset, score)) {
    const roll: CaptureRoll = { kind: x.kind, n: x.n, victim: x.victim, captured: false };
    if (x.atMs != null) roll.atMs = x.atMs;
    if (saved?.captured) reserved--;
    if (got < max) {
      // Earlier games may have advanced the guarantee since the overlay drew a miss.
      if (saved?.captured) {
        roll.captured = true;
        if (saved.champ) roll.champ = saved.champ;
        if (saved.wild) roll.wild = true;
        if (saved.dup) roll.dup = true;
      } else if (got + reserved < max) {
        roll.captured = pity + 1 >= CAPTURE.pity || (!saved && rnd() < captureOdds(x, mods));
      }
      if (roll.captured) { pity = 0; got++; }
      else pity++;
    }
    rolls.push(roll);
  }
  return { rolls, pity };
}

/** The player's kills and assists on enemy champions, from the match timeline. */
export function involvements(kills: KillEvent[], puuid: string, m: MatchSummary): Involvement[] {
  const champOf = new Map(m.participants.map((p) => [p.puuid, p]));
  const me = champOf.get(puuid);
  const out: Involvement[] = [];
  let k = 0;
  let a = 0;
  let streak = 0;
  for (const e of [...kills].sort((x, y) => x.t - y.t)) {
    if (e.victim === puuid) streak = 0;
    const victim = champOf.get(e.victim);
    if (!victim || (me && victim.teamId === me.teamId)) continue;
    if (e.killer === puuid) out.push({ kind: "kill", n: ++k, victim: victim.champion, streak: ++streak, atMs: e.t });
    else if (e.assisters.includes(puuid)) out.push({ kind: "assist", n: ++a, victim: victim.champion, atMs: e.t });
  }
  return out;
}

/** A gift is always delivered to its intended champion. If there is no
 * new card to give, the recipient gets a plan to use on any champion. */
export function receiveCard(pl: Player, champ: string, from: "capture" | "gift", at: number) {
  const c = collectionOf(pl);
  if (cardOf(pl, champ)) {
    c.tokens.build++;
    return "plan";
  }
  c.cards.push(newCard(champ, from, at));
  return "new";
}

/** Captures expand the roster first. A full roster or an unavailable
 * champion list uses the same duplicate compensation as a gift. */
export function addCapture(pl: Player, champ: string, at: number, champions: string[] = [], rnd = Math.random): { result: "new" | "plan" | "gift"; champ: string; dup?: string } {
  const c = collectionOf(pl);
  let dup: string | undefined;
  if (owns(pl, champ)) {
    const other = randomUnowned(pl, champions, rnd);
    if (other) { dup = champ; champ = other; }
  }
  const extra = dup ? { dup } : {};
  if (isPoolPlayer(pl)) {
    // LePalouf keeps the card and gets a copy to offer.
    const result = receiveCard(pl, champ, "capture", at);
    if (result === "plan") return { result, champ, ...extra };
    (c.gifts ??= []).push(champ);
    return { result: "gift", champ, ...extra };
  }
  return { result: receiveCard(pl, champ, "capture", at), champ, ...extra };
}

export function newCard(champ: string, from: Card["from"], at: number): Card {
  return { champ, tier: 1, rankMarks: 0, builds: [], pendingBuilds: 1, from, at };
}

/** Distinct champions captured by the whole villa (cards and older gifts). */
export function teamDex(state: State) {
  const set = new Map<string, string>();
  for (const p of state.players) {
    for (const c of p.collection?.cards ?? []) set.set(c.champ.toLowerCase(), c.champ);
    for (const g of p.collection?.gifts ?? []) set.set(g.toLowerCase(), g);
  }
  return [...set.values()];
}

/* ------------------------------------------------------------------ */
/* After a game                                                        */
/* ------------------------------------------------------------------ */

export interface CollectionInput {
  kills?: KillEvent[];
  /** Capture rolls already drawn live by the overlay, per player. */
  presets?: Record<string, CaptureRoll[]>;
  /** XP won through the challenges of this game (heist, theme, draft...), per player. */
  bonusXp?: Record<string, number>;
  /** Every champion id (Data Dragon), for the wild captures. */
  champions?: string[];
  /** Players whose champion was given for this game (chest, draft, imposition, loan): no fatigue. */
  given?: Set<string>;
  /** Frozen before any chest, draft or imposition is consumed. */
  plans?: Map<string, GamePlan>;
}

/**
 * Collection part of a game: XP, captures, card builds, LePalouf's goals, MVP rewards,
 * impositions played. Called by processMatch for the players whose game counts.
 */
export function applyCollection(
  state: State,
  m: MatchSummary,
  tracked: PartSummary[],
  counts: (puuid: string) => boolean,
  mvp: string | undefined,
  notes: string[],
  input: CollectionInput = {},
  rnd = Math.random,
) {
  const rewards = new Map<string, { label: string; xp: number }[]>();
  const cardRanks = new Map<string, CardRankGain>();
  const consumed = new Set<string>();
  const captures = new Map<string, NonNullable<TrackedGame["captures"]>>();
  if (!state.collectionOn) return { rewards, cardRanks, captures };
  const byPuuid = new Map(state.players.map((p) => [p.puuid, p]));
  // Where each player stood when the game was played.
  const modsOf = new Map(tracked.map((p) => [p.puuid, byPuuid.get(p.puuid) ? captureMods(byPuuid.get(p.puuid)!, m.start) : {}]));
  for (const p of tracked) {
    const pl = byPuuid.get(p.puuid);
    if (!pl || !counts(p.puuid)) continue;
    const c = collectionOf(pl);
    const mods = modsOf.get(p.puuid) ?? {};
    const parts: { label: string; xp: number }[] = [];
    const earn = (label: string, xp: number) => { if (xp > 0) parts.push({ label, xp }); };
    const plan = input.plans?.get(p.puuid) ?? planFor(state, pl, m.start);
    const given = input.given?.has(p.puuid) ?? isGivenChamp(state, pl, p.champion, m.start, plan);
    const mult = given ? 1 : fatigueOf(state, pl, p.champion, m.start).mult;
    earn(mult < 1 ? "Participation avec fatigue" : "Participation", Math.round(XP.game * mult));
    if (mult < 1) notes.push(`[fatigue] ${p.champion} est fatigué pour ${pl.gameName} (${eloGain(XP.game * (mult - 1))} Elo de participation)`);
    if (p.win) earn("Victoire", XP.win);
    earn("Kills et assists", Math.min(XP.combatCap, p.kills * XP.kill + p.assists * XP.assist));
    earn("Défis", input.bonusXp?.[p.puuid] ?? 0);

    const card = cardOf(pl, p.champion);
    const respected = (b: NonNullable<GamePlan["loanBuild"]>) => buildRespected(b, p.items ?? [], m.duration, p.keystone);
    const cardOk = card?.builds.some(respected);
    const loanOk = given && plan.loanBuild && respected(plan.loanBuild);
    const encounterOk = plan.encounter?.build && respected(plan.encounter.build);
    // Only the best equipment reward is paid, including for fixed-pool players.
    if (encounterOk) {
      earn("Rencontre", ENCOUNTER_XP);
      notes.push(`[map] ${pl.gameName} a réussi la rencontre avec ${plan.encounter!.from ?? "le champion de la carte"} (+${eloGain(ENCOUNTER_XP)} Elo)`);
    } else if (cardOk || loanOk) {
      earn(cardOk ? "Stuff de la carte" : "Stuff du prêt", XP.build);
      notes.push(`[build] ${pl.gameName} a respecté le stuff ${cardOk ? "de sa carte" : "temporaire de"} ${p.champion} (+${eloGain(XP.build)} Elo)`);
    } else if (isPoolPlayer(pl)) {
      const goals = goalResults(p, m.duration).filter((r) => r.ok);
      earn("Objectifs de rôle", goals.length * XP.goal);
      notes.push(`[goal] Objectifs de ${pl.gameName} : ${goals.length}/4${goals.length ? ` (${goals.map((r) => r.label).join(", ")})` : ""}`);
    }
    if (plan.encounter) consumed.add(plan.encounter.id);
    if (plan.order) {
      const x = plan.order;
      const ok = (!x.champ || same(p.champion, x.champ)) && (!x.role || p.position === x.role) && (!x.build || respected(x.build));
      notes.push(`[impose] ${pl.gameName} ${ok ? "a respecté" : "n'a pas respecté"} la consigne de ${byPuuid.get(x.by)?.gameName ?? "la villa"}`);
      consumed.add(x.id);
    }

    if (c.hunt && c.hunt.at <= m.start) {
      notes.push(`[map] Chasse de ${pl.gameName} terminée · ${REGION_NAMES[c.hunt.region]}`);
      delete c.hunt;
    }

    // Captures. Without the timeline (Riot did not give it), the rolls drawn live by the overlay
    // still count.
    const preset = input.presets?.[p.puuid];
    if (input.kills || preset?.length) {
      // Even if only the overlay is available, replay misses and enforce the cap.
      const inv = input.kills ? involvements(input.kills, p.puuid, m) : [];
      const { rolls, pity } = rollCaptures(inv, c.pity, rnd, preset, mods, p);
      c.pity = pity;
      const best = streakOf(Math.max(0, ...inv.map((x) => x.streak ?? 0)));
      if (best) notes.push(`[streak] ${pl.gameName} : ${best.label} (captures ×${String(best.mult).replace(".", ",")})`);
      const won = rolls.filter(r => r.captured);
      const taken = won.flatMap(r => r.champ ? [r.champ] : []);
      const results: NonNullable<TrackedGame["captures"]> = [];
      for (const r of won) {
        const aimed = r.victim;
        // Decided live by the overlay, or now: a wild champion now and then, a new one for a double.
        const t = r.champ ? { champ: r.champ, wild: r.wild, dup: r.dup } : captureTarget(pl, aimed, input.champions, rnd, taken);
        const got = addCapture(pl, t.champ, m.start, input.champions, rnd);
        results.push({ champ: got.champ, result: got.result });
        earn(`Capture de ${got.champ}`, XP.capture);
        if (t.wild) notes.push(`[capture] Capture sauvage : ${pl.gameName} visait ${aimed}, c'est ${got.champ} qui répond`);
        else if (t.dup || got.dup || !same(got.champ, aimed)) notes.push(`[capture] ${pl.gameName} a déjà ${aimed} : ${got.champ} le remplace`);
        else if (mods.region && champRegion(aimed) === mods.region) notes.push(`[map] Capture en terre natale (${REGION_NAMES[mods.region]}) : chances ×${REGION_BONUS}`);
        notes.push(
          got.result === "gift" ? `[capture] ${pl.gameName} capture ${got.champ} (nouvelle carte, copie à offrir)`
          : got.result === "new" ? `[capture] ${pl.gameName} capture ${got.champ} !`
          : `[capture] ${pl.gameName} reçoit un plan de stuff pour le doublon de ${got.champ}`,
        );
      }
      if (results.length) captures.set(p.puuid, results);
    }

    if (mvp === p.puuid) {
      earn("MVP", XP.mvp);
      c.mvps++;
      if (c.mvps % MODE_EVERY === 0) {
        c.tokens.mode++;
        notes.push(`[mode] ${pl.gameName} a ${c.mvps} MVP : jeton « Choix du mode » gagné`);
      }
    }

    rewards.set(p.puuid, parts);
    const xp = parts.reduce((sum, part) => sum + part.xp, 0);

    // Champion level: what this game brought on the champion played.
    const played = cardOf(pl, p.champion);
    if (played) {
      const before = champLevel(played.xp).level;
      played.games = (played.games ?? 0) + 1;
      const gain = cardRankGain(played, { win: p.win, kills: p.kills, assists: p.assists, build: !!(cardOk || loanOk || encounterOk) });
      played.wins = gain.wins;
      played.rankMarks = gain.total;
      played.tier = gain.tier;
      if (gain.builds) played.pendingBuilds = (played.pendingBuilds ?? 0) + gain.builds;
      c.tokens.build += gain.plans;
      if (gain.from !== gain.tier) {
        notes.push(`[rank] Carte de ${pl.gameName} · ${played.champ} passe de ${TIERS[gain.from]} à ${TIERS[gain.tier]}`);
      }
      cardRanks.set(p.puuid, gain);
      played.kills = (played.kills ?? 0) + p.kills;
      played.xp = (played.xp ?? 0) + xp;
      const after = champLevel(played.xp).level;
      if (after > before) notes.push(`[mastery] ${played.champ} passe niveau ${after} pour ${pl.gameName}`);
    }

    const before = eloOf(c.xp);
    const up = addXp(pl, xp);
    notes.push(`[rank] ${pl.gameName} : +${eloOf(c.xp) - before} Elo (${eloOf(c.xp)})${up ? `, promu ${up.name}` : ""}`);
  }

  // Challenge Elo of players who were not in this game (a bet won from the couch).
  for (const [puuid, bonus] of Object.entries(input.bonusXp ?? {})) {
    const pl = byPuuid.get(puuid);
    if (!pl || bonus <= 0 || tracked.some((t) => t.puuid === puuid)) continue;
    const up = addXp(pl, bonus);
    notes.push(`[rank] ${pl.gameName} : +${eloGain(bonus)} Elo de défis${up ? `, promu ${up.name}` : ""}`);
  }

  if (state.imposed?.length) {
    state.imposed = state.imposed.filter((x) => !consumed.has(x.id));
    if (!state.imposed.length) state.imposed = undefined;
  }
  return { rewards, cardRanks, captures };
}

/**
 * A build is respected when its core items are in the final inventory (2 of 3 for games under
 * 25 min) and, when it has runes and the game tells the keystone, that keystone was taken.
 */
export function buildRespected(build: { items: number[]; runes?: { primary: number[] } }, finalItems: number[], durationSec: number, keystone?: number) {
  const have = build.items.filter((x) => finalItems.includes(x)).length;
  const runesOk = !build.runes?.primary.length || keystone == null || build.runes.primary[0] === keystone;
  return have >= (durationSec < 25 * 60 ? 2 : 3) && runesOk;
}
