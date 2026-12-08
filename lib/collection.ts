import type { KillEvent } from "./riot";
import { champRegion, REGION_NAMES, regionAtLevel, type RegionId } from "./regions";
import type { Card, Collection, MatchSummary, PartSummary, Player, State } from "./types";

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

/** Chance to capture the enemy champion: per kill, per assist. Guaranteed after `pity` kills without one. */
export const CAPTURE = { kill: 0.08, assist: 0.03, pity: 15 };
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
 * Map events: reaching these levels on the road triggers an event that changes the player's
 * next games. The effect applies from the next game on, never the game that triggered it.
 */
export const MAP_EVENTS = [
  { id: "maree", level: 3, region: "bilgewater", name: "Prime de Bilgewater", games: 2, text: "Tes assists capturent aussi bien que tes kills (8 %)." },
  { id: "lanternes", level: 5, region: "ionia", name: "Fête des lanternes", games: 2, text: "Chaque capture débloque un stuff de plus sur la carte." },
  { id: "banniere", level: 7, region: "demacia", name: "Bannière de Demacia", games: 2, text: "En cas de victoire, chaque joueur de la villa dans la partie gagne +80 XP." },
  { id: "sang", level: 9, region: "noxus", name: "Sang noxien", games: 2, text: "Tes séries de kills comptent double pour le multiplicateur de capture." },
  { id: "surcharge", level: 11, region: "piltover", name: "Surcharge hextech", games: 2, text: "Toutes tes chances de capture sont multipliées par 1,5." },
  { id: "aspects", level: 13, region: "targon", name: "Bénédiction des Aspects", games: 3, text: "Ton premier kill de chaque partie capture à coup sûr." },
] as const satisfies readonly { id: string; level: number; region: RegionId; name: string; games: number; text: string }[];
export type MapEventId = (typeof MAP_EVENTS)[number]["id"];
export const BANNER_XP = 80;

export const XP = { game: 100, win: 50, kill: 10, assist: 4, capture: 40, build: 120, mvp: 60, goal: 60 };

/** XP needed to go from `level` to the next one. */
export const xpToNext = (level: number) => 300 + 100 * (level - 1);

/** Champion level (1 to 7) from the XP earned while playing it. */
export const CHAMP_LEVELS = [0, 200, 500, 900, 1400, 2000, 2800];
export function champLevel(xp = 0) {
  let level = 1;
  while (level < CHAMP_LEVELS.length && xp >= CHAMP_LEVELS[level]) level++;
  const from = CHAMP_LEVELS[level - 1];
  const to = CHAMP_LEVELS[level];
  return { level, into: xp - from, need: to != null ? to - from : 0, max: to == null };
}
/** Every level gives a build plan; every IMPOSE_EVERY levels, an imposition token. */
export const IMPOSE_EVERY = 3;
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

export function levelOf(xp: number) {
  let level = 1;
  let rest = xp;
  while (rest >= xpToNext(level)) rest -= xpToNext(level++);
  return { level, into: rest, need: xpToNext(level) };
}

/** Adds XP and hands out the level rewards. Returns the levels gained. */
export function addXp(pl: Player, n: number) {
  const c = collectionOf(pl);
  const before = levelOf(c.xp).level;
  c.xp += n;
  const after = levelOf(c.xp).level;
  for (let l = before + 1; l <= after; l++) {
    c.tokens.build++;
    if (l % IMPOSE_EVERY === 0) c.tokens.impose++;
    for (const ev of MAP_EVENTS) {
      if (ev.level !== l || c.eventsSeen?.includes(ev.id)) continue;
      (c.eventsSeen ??= []).push(ev.id);
      (c.events ??= []).push({ id: ev.id, left: ev.games });
    }
  }
  return after - before;
}

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const cardOf = (pl: Player, champ: string) => pl.collection?.cards.find((c) => same(c.champ, champ));

/** Fixed-pool players (LePalouf) are outside the collection rule. */
export const isPoolPlayer = (pl: Player) => !!pl.pool?.length;

/** Champions a player may play in a game starting at `start` and still progress. */
export function allowedChamps(state: State, pl: Player, start: number): string[] {
  const out = (pl.collection?.cards ?? []).map((c) => c.champ);
  if (pl.roulette && start >= pl.roulette.createdAt) out.push(pl.roulette.key);
  const dp = state.draft?.picks[pl.puuid];
  if (dp?.champ && dp.at != null && start >= dp.at) out.push(dp.champ);
  if (state.king?.target === pl.puuid && state.king.champ && state.king.at != null && start >= state.king.at) out.push(state.king.champ);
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
}

/** A kill or assist of the player on an enemy champion. */
export interface Involvement {
  kind: "kill" | "assist";
  n: number;
  victim: string;
  /** For kills: kills in a row without dying, this one included. */
  streak?: number;
}

/** What changes a player's capture odds: where they stand on the map and their running events. */
export interface CaptureMods {
  region?: RegionId;
  events?: string[];
}

/** The capture modifiers of a player right now. */
export function captureMods(pl: Player): CaptureMods {
  const c = pl.collection;
  return { region: regionAtLevel(levelOf(c?.xp ?? 0).level), events: (c?.events ?? []).filter((e) => e.left > 0).map((e) => e.id) };
}

export function streakOf(streak = 0, mods: CaptureMods = {}) {
  const n = mods.events?.includes("sang") ? streak * 2 : streak;
  let best: (typeof STREAKS)[number] | undefined;
  for (const s of STREAKS) if (n >= s.at) best = s;
  return best;
}

/** Odds of capturing on this kill or assist, before the pity rule. */
export function captureOdds(x: Pick<Involvement, "kind" | "victim" | "streak">, mods: CaptureMods = {}) {
  const ev = mods.events ?? [];
  let p = x.kind === "kill" || ev.includes("maree") ? CAPTURE.kill : CAPTURE.assist;
  if (mods.region && champRegion(x.victim) === mods.region) p *= REGION_BONUS;
  if (x.kind === "kill") p *= streakOf(x.streak, mods)?.mult ?? 1;
  if (ev.includes("surcharge")) p *= 1.5;
  return Math.min(MAX_ODDS, p);
}

/** Rolls the capture attempts in order, reusing the results already drawn live by the overlay. */
export function rollCaptures(inv: Involvement[], pity: number, rnd = Math.random, preset: CaptureRoll[] = [], mods: CaptureMods = {}) {
  const rolls: CaptureRoll[] = [];
  for (const x of inv) {
    const done = preset.find((r) => r.kind === x.kind && r.n === x.n && same(r.victim, x.victim));
    let captured: boolean;
    if (done) captured = done.captured;
    else if (x.kind === "kill" && pity + 1 >= CAPTURE.pity) captured = true;
    else if (x.kind === "kill" && x.n === 1 && mods.events?.includes("aspects")) captured = true;
    else captured = rnd() < captureOdds(x, mods);
    if (captured) pity = 0;
    else if (x.kind === "kill") pity++;
    rolls.push({ kind: x.kind, n: x.n, victim: x.victim, captured });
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

/** Adds a captured champion: a new card, a card upgrade, or a gift for fixed-pool players. */
export function addCapture(pl: Player, champ: string, at: number): "new" | "upgrade" | "max" | "gift" {
  const c = collectionOf(pl);
  if (isPoolPlayer(pl)) {
    (c.gifts ??= []).push(champ);
    return "gift";
  }
  const card = cardOf(pl, champ);
  if (!card) {
    c.cards.push({ champ, tier: 1, builds: [], pendingBuilds: 1, from: "capture", at });
    return "new";
  }
  if (card.tier >= MAX_TIER) return "max";
  card.tier++;
  card.pendingBuilds = (card.pendingBuilds ?? 0) + 1;
  return "upgrade";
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
  // Map events running for this game, taken before the game's XP can trigger new ones.
  const modsOf = new Map(tracked.map((p) => [p.puuid, byPuuid.get(p.puuid) ? captureMods(byPuuid.get(p.puuid)!) : {}]));
  const banners: string[] = [];
  for (const p of tracked) {
    const pl = byPuuid.get(p.puuid);
    if (!pl || !counts(p.puuid)) continue;
    const c = collectionOf(pl);
    const mods = modsOf.get(p.puuid) ?? {};
    const seenBefore = c.eventsSeen?.length ?? 0;
    let xp = XP.game + (p.win ? XP.win : 0) + p.kills * XP.kill + p.assists * XP.assist;

    // Build of the card respected at the end of the game.
    const card = cardOf(pl, p.champion);
    const items = p.items ?? [];
    const okBuild = card?.builds.find((b) => buildRespected(b, items, m.duration, p.keystone));
    if (okBuild) {
      xp += XP.build;
      notes.push(`🛠️ ${pl.gameName} a respecté le stuff de sa carte ${card!.champ} (+${XP.build} XP)`);
    }

    // LePalouf: goals by role.
    if (isPoolPlayer(pl)) {
      const res = goalResults(p, m.duration);
      const ok = res.filter((r) => r.ok);
      xp += ok.length * XP.goal;
      notes.push(`🎯 Objectifs de ${pl.gameName} : ${ok.length}/4${ok.length ? ` (${ok.map((r) => r.label).join(", ")})` : ""}`);
    }

    // Captures.
    if (input.kills) {
      const inv = involvements(input.kills, p.puuid, m);
      const { rolls, pity } = rollCaptures(inv, c.pity, rnd, input.presets?.[p.puuid], mods);
      c.pity = pity;
      const best = streakOf(Math.max(0, ...inv.map((x) => x.streak ?? 0)), mods);
      if (best) notes.push(`🔥 ${pl.gameName} : ${best.label} (captures ×${String(best.mult).replace(".", ",")})`);
      for (const r of rolls.filter((x) => x.captured)) {
        const what = addCapture(pl, r.victim, m.start);
        xp += XP.capture;
        if (mods.events?.includes("lanternes") && (what === "new" || what === "upgrade")) {
          const card = cardOf(pl, r.victim)!;
          card.pendingBuilds = (card.pendingBuilds ?? 0) + 1;
        }
        if (mods.region && champRegion(r.victim) === mods.region) notes.push(`🗺️ Capture en terre natale (${REGION_NAMES[mods.region]}) : chances ×${REGION_BONUS}`);
        notes.push(
          what === "gift" ? `🎴 ${pl.gameName} capture ${r.victim} (carte à offrir)`
          : what === "new" ? `🎴 ${pl.gameName} capture ${r.victim} !`
          : what === "upgrade" ? `🎴 ${pl.gameName} recapture ${r.victim} : carte ${TIERS[cardOf(pl, r.victim)!.tier]}`
          : `🎴 ${pl.gameName} recapture ${r.victim} (carte déjà en or)`,
        );
      }
    }

    if (mvp === p.puuid) {
      xp += XP.mvp;
      c.mvps++;
      if (c.mvps % MODE_EVERY === 0) {
        c.tokens.mode++;
        notes.push(`🎮 ${pl.gameName} a ${c.mvps} MVP : jeton « Choix du mode » gagné`);
      }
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
      if (after > before) notes.push(`🌟 ${played.champ} passe niveau ${after} pour ${pl.gameName}`);
    }

    if (p.win && mods.events?.includes("banniere")) banners.push(pl.gameName);

    // Running map events: one game less.
    if (c.events?.length) {
      for (const e of c.events) if (mods.events?.includes(e.id)) e.left--;
      c.events = c.events.filter((e) => e.left > 0);
      if (!c.events.length) c.events = undefined;
    }

    const up = addXp(pl, xp);
    if (up) notes.push(`⬆️ ${pl.gameName} passe niveau ${levelOf(c.xp).level}`);
    for (const id of c.eventsSeen?.slice(seenBefore) ?? []) {
      const ev = MAP_EVENTS.find((x) => x.id === id)!;
      notes.push(`📯 Événement sur la carte pour ${pl.gameName} : ${ev.name} (${ev.games} prochaines games). ${ev.text}`);
    }
  }

  // Banner of Demacia: a win gives XP to every villa player of the game.
  if (banners.length) {
    for (const p of tracked) {
      const pl = byPuuid.get(p.puuid);
      if (!pl || !counts(p.puuid)) continue;
      addXp(pl, BANNER_XP * banners.length);
    }
    notes.push(`🚩 Bannière de Demacia (${banners.join(", ")}) : +${BANNER_XP * banners.length} XP pour chaque joueur de la villa dans la partie`);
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
      const who = byPuuid.get(x.target)?.gameName ?? "?";
      notes.push(`📜 ${who} ${checks.every(Boolean) ? "a respecté" : "n'a pas respecté"} ce qu'on lui a imposé`);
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
