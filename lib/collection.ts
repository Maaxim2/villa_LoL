import type { KillEvent } from "./riot";
import { championsOf, champRegion, REGION_NAMES, regionAtElo, type RegionId } from "./regions";
import { BUILD_EVERY, eloGain, eloOf, IMPOSE_EVERY_ELO, rankOf, stepsBetween } from "./elo";
import type { ActivityKey, Card, Collection, MatchSummary, PartSummary, Player, State } from "./types";

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

/**
 * Chance to capture the enemy champion: per kill, per assist. Guaranteed after `pity` kills without one.
 * At most `perGame` captures in one game. Fixed-pool players (LePalouf) have their odds multiplied
 * by `poolOdds` and at most `poolPerGame` capture per game.
 * `wild`: chance that a capture brings a random champion instead of the one killed.
 */
export const CAPTURE = { kill: 0.08, assist: 0.03, pity: 15, perGame: 3, poolOdds: 0.5, poolPerGame: 1, wild: 0.1 };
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
 * Places on the map road. Reaching a place's Elo triggers it once per player:
 * - "champion": you meet a champion of the region; your next game, whatever you play,
 *   you must build that champion's most played build (bonus XP if respected);
 * - "mode": the next game is played in that mode, for the whole villa.
 */
export const MAP_SPOTS = [
  { id: "taverne", elo: 900, region: "bilgewater", kind: "mode", mode: "contracts", name: "Taverne des contrebandiers" },
  { id: "quais", elo: 1000, region: "bilgewater", kind: "champion", name: "Rencontre sur les quais" },
  { id: "temple", elo: 1150, region: "ionia", kind: "mode", mode: "theme", name: "Temple des lanternes" },
  { id: "remparts", elo: 1450, region: "demacia", kind: "champion", name: "Rencontre aux remparts" },
  { id: "arene", elo: 1850, region: "noxus", kind: "mode", mode: "draft", name: "Arène noxienne" },
  { id: "atelier", elo: 2300, region: "piltover", kind: "champion", name: "Rencontre à l'atelier" },
  { id: "sanctuaire", elo: 2750, region: "targon", kind: "mode", mode: "roulette", name: "Sanctuaire des Aspects" },
] as const satisfies readonly { id: string; elo: number; region: RegionId; kind: "mode" | "champion"; mode?: ActivityKey; name: string }[];
export type MapSpot = (typeof MAP_SPOTS)[number];
/** XP for building the met champion's build in the next game. */
export const ENCOUNTER_XP = 150;

/** The champion met at a "champion" place: drawn among the region's champions, fixed for the weekend. */
export function spotChampion(state: Pick<State, "config">, spot: Pick<MapSpot, "id" | "region">) {
  const list = championsOf(spot.region);
  let h = 2166136261;
  for (const ch of `${state.config.startTime ?? 0}:${spot.id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return list[(h >>> 0) % list.length];
}

/**
 * XP per game event; Elo = XP / 5 (see lib/elo.ts). A game is worth about 50 Elo.
 * `goal` is LePalouf's reward per role goal met. He has no cards, so no card build to respect:
 * his 4 goals together are worth one build respected (4 x 30 = 120 XP = +24 Elo). It was 60 per
 * goal, which gave him up to +48 Elo per game on top of the same base as everyone.
 */
export const XP = { game: 100, win: 50, kill: 10, assist: 5, capture: 40, build: 120, mvp: 60, goal: 30 };
/** XP for each challenge point (contract, theme, draft...): 1 point = +5 Elo. */
export const XP_PER_POINT = 25;

/**
 * Champion fatigue: playing the same champion again and again wears it out. Among your last
 * `window` games that counted, the more were on this champion, the less Elo a new game on it
 * brings: `mult[n]` for n previous games on it. With window 2: from the 2nd game out of 3.
 * Not for fixed-pool players (LePalouf), nor for a champion you did not choose (chest, reverse
 * draft, imposition, theme loan).
 */
export const FATIGUE = { window: 2, mult: [1, 0.75, 0.5] };

/** Fatigue of a champion for a player, from the games that counted before `before`. */
export function fatigueOf(state: Pick<State, "matches">, pl: Player, champ: string, before = Infinity) {
  if (isPoolPlayer(pl)) return { games: 0, mult: 1 };
  const recent = state.matches
    .filter((m) => m.start < before)
    .map((m) => ({ start: m.start, t: m.tracked.find((t) => t.puuid === pl.puuid) }))
    .filter((x) => x.t && x.t.counted !== false)
    .sort((a, b) => b.start - a.start)
    .slice(0, FATIGUE.window);
  const games = recent.filter((x) => same(x.t!.champion, champ)).length;
  return { games, mult: FATIGUE.mult[Math.min(games, FATIGUE.mult.length - 1)] };
}

/** A random champion for a wild capture, never the one killed. */
export function wildChamp(champions: string[], victim: string, rnd = Math.random) {
  const list = champions.filter((c) => !same(c, victim));
  return list.length ? list[Math.floor(rnd() * list.length)] : undefined;
}

/** Does the player already have this champion (a card, or a gift for fixed-pool players)? */
export function owns(pl: Player, champ: string) {
  return isPoolPlayer(pl) ? (pl.collection?.gifts ?? []).some((g) => same(g, champ)) : !!cardOf(pl, champ);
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

/**
 * Fatigue of every champion a player played lately, for the fatigue panel: how many of the
 * last games were on it, the multiplier of the next game on it, and the games on other
 * champions needed before it is fresh again.
 */
export function fatigueList(state: Pick<State, "matches">, pl: Player) {
  if (isPoolPlayer(pl)) return [];
  const recent = state.matches
    .map((m) => ({ start: m.start, t: m.tracked.find((t) => t.puuid === pl.puuid) }))
    .filter((x) => x.t && x.t.counted !== false)
    .sort((a, b) => b.start - a.start)
    .slice(0, FATIGUE.window)
    .map((x) => x.t!.champion);
  const out: { champ: string; games: number; mult: number; restIn: number }[] = [];
  recent.forEach((champ, i) => {
    if (out.some((o) => same(o.champ, champ))) return;
    const games = recent.filter((c) => same(c, champ)).length;
    const mult = FATIGUE.mult[Math.min(games, FATIGUE.mult.length - 1)];
    // The newest game on it (index i) leaves the window after window - i games on other champions.
    if (mult < 1) out.push({ champ, games, mult, restIn: FATIGUE.window - i });
  });
  return out;
}

/** Was this champion given to the player for the game (chest, reverse draft, imposition, theme loan)? */
export function isGivenChamp(state: State, pl: Player, champ: string, start: number) {
  if (pl.roulette && start >= pl.roulette.createdAt && same(pl.roulette.key, champ)) return true;
  const dp = state.draft?.picks[pl.puuid];
  if (dp?.champ && dp.at != null && start >= dp.at && same(dp.champ, champ)) return true;
  if ((state.imposed ?? []).some((x) => x.target === pl.puuid && x.champ && start >= x.at && same(x.champ, champ))) return true;
  const loan = state.theme?.loans?.[pl.puuid];
  return !!loan && start >= state.theme!.createdAt && same(loan, champ);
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
export const MAX_TIER = 3;
export const TIERS = ["", "Bronze", "Argent", "Or"];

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

/** Fixed-pool players (LePalouf) are outside the collection rule. */
export const isPoolPlayer = (pl: Player) => !!pl.pool?.length;

/** Champions a player may play in a game starting at `start` and still progress. */
export function allowedChamps(state: State, pl: Player, start: number): string[] {
  const out = (pl.collection?.cards ?? []).map((c) => c.champ);
  if (pl.roulette && start >= pl.roulette.createdAt) out.push(pl.roulette.key);
  const dp = state.draft?.picks[pl.puuid];
  if (dp?.champ && dp.at != null && start >= dp.at) out.push(dp.champ);
  for (const x of state.imposed ?? []) if (x.target === pl.puuid && x.champ && start >= x.at) out.push(x.champ);
  const loan = state.theme?.loans?.[pl.puuid];
  if (loan && start >= state.theme!.createdAt) out.push(loan);
  return out;
}

/**
 * A theme was drawn: every collector who owns no card that fits it gets a random fitting
 * champion lent for the themed game, so the theme never locks them out of progressing.
 */
export function themeLoans(state: State, fits: string[], rnd = Math.random): Record<string, string> {
  const out: Record<string, string> = {};
  if (!state.collectionOn || !fits.length) return out;
  const fitSet = new Set(fits.map((c) => c.toLowerCase()));
  for (const pl of state.players) {
    if (isPoolPlayer(pl)) continue;
    const cards = pl.collection?.cards ?? [];
    if (cards.some((c) => fitSet.has(c.champ.toLowerCase()))) continue;
    out[pl.puuid] = fits[Math.floor(rnd() * fits.length)];
  }
  return out;
}

/** Does this game count for the player (points, XP, captures)? */
export function gameCounts(state: State, pl: Player, champ: string, start: number) {
  if (!state.collectionOn || isPoolPlayer(pl)) return true;
  return allowedChamps(state, pl, start).some((c) => same(c, champ));
}

/* ------------------------------------------------------------------ */
/* Captures                                                            */
/* ------------------------------------------------------------------ */

/** One capture attempt, in the order of the game. `n` = rank among the player's kills (or assists). */
export interface CaptureRoll {
  kind: "kill" | "assist";
  n: number;
  victim: string;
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
export function captureMods(pl: Player): CaptureMods {
  const region = regionAtElo(eloOf(pl.collection?.xp ?? 0));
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

/**
 * Rolls the capture attempts in order, reusing the results already drawn live by the overlay.
 * Once the player has `mods.max` captures in the game, the next kills capture nothing (and do not
 * count toward the pity either).
 */
export function rollCaptures(inv: Involvement[], pity: number, rnd = Math.random, preset: CaptureRoll[] = [], mods: CaptureMods = {}) {
  const rolls: CaptureRoll[] = [];
  let got = 0;
  for (const x of inv) {
    if (mods.max != null && got >= mods.max) {
      rolls.push({ kind: x.kind, n: x.n, victim: x.victim, captured: false });
      continue;
    }
    const done = preset.find((r) => r.kind === x.kind && r.n === x.n && same(r.victim, x.victim));
    let captured: boolean;
    const extra = done?.captured && done.champ ? { champ: done.champ, ...(done.wild ? { wild: true } : {}), ...(done.dup ? { dup: true } : {}) } : {};
    if (done) captured = done.captured;
    else if (x.kind === "kill" && pity + 1 >= CAPTURE.pity) captured = true;
    else captured = rnd() < captureOdds(x, mods);
    if (captured) { pity = 0; got++; }
    else if (x.kind === "kill") pity++;
    rolls.push({ kind: x.kind, n: x.n, victim: x.victim, captured, ...(captured ? extra : {}) });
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
    if (e.killer === puuid) out.push({ kind: "kill", n: ++k, victim: victim.champion, streak: ++streak });
    else if (e.assisters.includes(puuid)) out.push({ kind: "assist", n: ++a, victim: victim.champion });
  }
  return out;
}

/**
 * Adds a captured champion: a new card, or a gift for fixed-pool players. A champion the player
 * already has brings a random one they do not have instead (`dup`). Only when there is no
 * champion list (or none left) does it fall back to upgrading the card.
 */
export function addCapture(pl: Player, champ: string, at: number, champions: string[] = [], rnd = Math.random): { result: "new" | "upgrade" | "max" | "gift"; champ: string; dup?: string } {
  const c = collectionOf(pl);
  let dup: string | undefined;
  if (owns(pl, champ)) {
    const other = randomUnowned(pl, champions, rnd);
    if (other) { dup = champ; champ = other; }
  }
  const extra = dup ? { dup } : {};
  if (isPoolPlayer(pl)) {
    (c.gifts ??= []).push(champ);
    return { result: "gift", champ, ...extra };
  }
  const card = cardOf(pl, champ);
  if (!card) {
    c.cards.push({ champ, tier: 1, builds: [], pendingBuilds: 1, from: "capture", at });
    return { result: "new", champ, ...extra };
  }
  if (card.tier >= MAX_TIER) return { result: "max", champ };
  card.tier++;
  card.pendingBuilds = (card.pendingBuilds ?? 0) + 1;
  return { result: "upgrade", champ };
}

export function newCard(champ: string, from: Card["from"], at: number): Card {
  return { champ, tier: 1, builds: [], pendingBuilds: 1, from, at };
}

/** Distinct champions captured by the whole villa (cards and gifts). */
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
  /** XP won through the challenges of this game (contracts, theme, bingo...), per player. */
  bonusXp?: Record<string, number>;
  /** Every champion id (Data Dragon), for the wild captures. */
  champions?: string[];
  /** Players whose champion was given for this game (chest, draft, imposition, loan): no fatigue. */
  given?: Set<string>;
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
  if (!state.collectionOn) return;
  const byPuuid = new Map(state.players.map((p) => [p.puuid, p]));
  // Where each player stood when the game was played.
  const modsOf = new Map(tracked.map((p) => [p.puuid, byPuuid.get(p.puuid) ? captureMods(byPuuid.get(p.puuid)!) : {}]));
  for (const p of tracked) {
    const pl = byPuuid.get(p.puuid);
    if (!pl || !counts(p.puuid)) continue;
    const c = collectionOf(pl);
    const mods = modsOf.get(p.puuid) ?? {};
    let xp = XP.game + (p.win ? XP.win : 0) + p.kills * XP.kill + p.assists * XP.assist + (input.bonusXp?.[p.puuid] ?? 0);

    // Build of the card respected at the end of the game.
    const card = cardOf(pl, p.champion);
    const items = p.items ?? [];
    const okBuild = card?.builds.find((b) => buildRespected(b, items, m.duration, p.keystone));
    if (okBuild) {
      xp += XP.build;
      notes.push(`[build] ${pl.gameName} a respecté le stuff de sa carte ${card!.champ} (+${eloGain(XP.build)} Elo)`);
    }

    // LePalouf: goals by role.
    if (isPoolPlayer(pl)) {
      const res = goalResults(p, m.duration);
      const ok = res.filter((r) => r.ok);
      xp += ok.length * XP.goal;
      notes.push(`[goal] Objectifs de ${pl.gameName} : ${ok.length}/4${ok.length ? ` (${ok.map((r) => r.label).join(", ")})` : ""}`);
    }

    // Captures. Without the timeline (Riot did not give it), the rolls drawn live by the overlay
    // still count.
    const preset = input.presets?.[p.puuid];
    if (input.kills || preset?.length) {
      const inv = input.kills ? involvements(input.kills, p.puuid, m) : [];
      const { rolls, pity } = input.kills ? rollCaptures(inv, c.pity, rnd, preset, mods) : { rolls: preset!, pity: preset!.some((r) => r.captured) ? 0 : c.pity };
      c.pity = pity;
      const best = streakOf(Math.max(0, ...inv.map((x) => x.streak ?? 0)));
      if (best) notes.push(`[streak] ${pl.gameName} : ${best.label} (captures ×${String(best.mult).replace(".", ",")})`);
      const taken: string[] = [];
      for (const r of rolls.filter((x) => x.captured)) {
        const aimed = r.victim;
        // Decided live by the overlay, or now: a wild champion now and then, a new one for a double.
        const t = r.champ ? { champ: r.champ, wild: r.wild, dup: r.dup } : captureTarget(pl, aimed, input.champions, rnd, taken);
        const got = addCapture(pl, t.champ, m.start, input.champions, rnd);
        taken.push(got.champ);
        xp += XP.capture;
        if (t.wild) notes.push(`[capture] Capture sauvage : ${pl.gameName} visait ${aimed}, c'est ${got.champ} qui répond`);
        else if (t.dup || got.dup || !same(got.champ, aimed)) notes.push(`[capture] ${pl.gameName} a déjà ${aimed} : ${got.champ} le remplace`);
        else if (mods.region && champRegion(aimed) === mods.region) notes.push(`[map] Capture en terre natale (${REGION_NAMES[mods.region]}) : chances ×${REGION_BONUS}`);
        notes.push(
          got.result === "gift" ? `[capture] ${pl.gameName} capture ${got.champ} (carte à offrir)`
          : got.result === "new" ? `[capture] ${pl.gameName} capture ${got.champ} !`
          : got.result === "upgrade" ? `[capture] ${pl.gameName} recapture ${got.champ} : carte ${TIERS[cardOf(pl, got.champ)!.tier]}`
          : `[capture] ${pl.gameName} recapture ${got.champ} (carte déjà en or)`,
        );
      }
    }

    if (mvp === p.puuid) {
      xp += XP.mvp;
      c.mvps++;
      if (c.mvps % MODE_EVERY === 0) {
        c.tokens.mode++;
        notes.push(`[mode] ${pl.gameName} a ${c.mvps} MVP : jeton « Choix du mode » gagné`);
      }
    }

    // Champion fatigue: the same champion too often brings less.
    const tired = (input.given ? input.given.has(p.puuid) : isGivenChamp(state, pl, p.champion, m.start)) ? undefined : fatigueOf(state, pl, p.champion, m.start);
    if (tired && tired.mult < 1) {
      const kept = Math.round(xp * tired.mult);
      notes.push(`[fatigue] ${p.champion} est fatigué pour ${pl.gameName} (${tired.games + 1}e game sur les ${FATIGUE.window + 1} dernières) : Elo ×${String(tired.mult).replace(".", ",")}, ${eloGain(kept - xp)}`);
      xp = kept;
    }

    // Champion level: what this game brought on the champion played.
    const played = cardOf(pl, p.champion);
    if (played) {
      const before = champLevel(played.xp).level;
      played.games = (played.games ?? 0) + 1;
      played.wins = (played.wins ?? 0) + (p.win ? 1 : 0);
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

  // Impositions played in this game.
  if (state.imposed?.length) {
    state.imposed = state.imposed.filter((x) => {
      const p = tracked.find((t) => t.puuid === x.target);
      if (!p || m.start < x.at) return true;
      const checks = [
        x.champ ? same(p.champion, x.champ) : true,
        x.role ? p.position === x.role : true,
        x.build ? buildRespected(x.build, p.items ?? [], m.duration, p.keystone) : true,
      ];
      const pl = byPuuid.get(x.target);
      const who = pl?.gameName ?? "?";
      const ok = checks.every(Boolean);
      if (x.reason === "map") {
        notes.push(`[impose] ${who} ${ok ? "a respecté" : "n'a pas respecté"} le stuff de ${x.from ?? "la rencontre"}${ok && pl ? ` (+${eloGain(ENCOUNTER_XP)} Elo)` : ""}`);
        if (ok && pl) {
          const up = addXp(pl, ENCOUNTER_XP);
          if (up) notes.push(`[rank] ${who} est promu ${up.name}`);
        }
      } else notes.push(`[impose] ${who} ${ok ? "a respecté" : "n'a pas respecté"} ce qu'on lui a imposé`);
      return false;
    });
    if (!state.imposed.length) state.imposed = undefined;
  }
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
