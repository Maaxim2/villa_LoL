import { addXp, collectionOf } from "./collection";
import { TREASURE_IDS, inReach, puzzleObstacle, type TreasureVisit } from "./treasures";
import type { Player } from "./types";

/** Secrets hidden on the villa map (ids match app/map/landmarks.ts). */
export const EGG_IDS = ["baron", "dragon", "poros", "mushrooms", "ship", "ward", "sword", "disc", "void", "lantern"] as const;
export type EggId = (typeof EGG_IDS)[number];

/** Each secret gives XP (30 XP = +6 Elo); some counts give a token. */
export const EGG_REWARDS = { xp: 30, buildAt: 5, modeAt: EGG_IDS.length };
export const TREASURE_REWARDS = { xp: EGG_REWARDS.xp, buildAt: 4, modeAt: TREASURE_IDS.length };

/** Records a secret found by a player and hands out its reward, once per secret. Returns what was earned. */
export function findEgg(pl: Player, id: string): { already: boolean; xp: number; rank?: string; build: boolean; mode: boolean } {
  if (!(EGG_IDS as readonly string[]).includes(id)) throw new Error("Secret inconnu");
  const c = collectionOf(pl);
  c.eggs ??= [];
  if (c.eggs.includes(id)) return { already: true, xp: 0, build: false, mode: false };
  c.eggs.push(id);
  const rank = addXp(pl, EGG_REWARDS.xp)?.name;
  const build = c.eggs.length === EGG_REWARDS.buildAt;
  const mode = c.eggs.length === EGG_REWARDS.modeAt;
  if (build) c.tokens.build++;
  if (mode) c.tokens.mode++;
  return { already: false, xp: EGG_REWARDS.xp, rank, build, mode };
}

export type TreasureResult =
  | { status: "already" | "incorrect" | "locked" | "daylight" }
  | { status: "found"; xp: number; rank?: string; build: number; impose: number; mode: number };

export function findTreasure(pl: Player, rawId: unknown, visit: TreasureVisit | undefined, answer: unknown): TreasureResult {
  const id = TREASURE_IDS.find(key => key === rawId);
  if (!id) throw new Error("Trésor inconnu");
  if (!visit || !inReach(id, visit)) throw new Error("Approche-toi du trésor.");
  const found = pl.collection?.treasures ?? [];
  if (found.includes(id)) return { status: "already" };
  const obstacle = puzzleObstacle(id, found, visit.night, answer);
  if (obstacle) return { status: obstacle };

  const c = collectionOf(pl);
  const before = { ...c.tokens };
  c.treasures = [...found, id];
  const rank = addXp(pl, TREASURE_REWARDS.xp)?.name;
  if (c.treasures.length === TREASURE_REWARDS.buildAt) c.tokens.build++;
  if (c.treasures.length === TREASURE_REWARDS.modeAt) c.tokens.mode++;
  // Climbing a rank or crossing a regular Elo threshold can also pay out.
  return {
    status: "found", xp: TREASURE_REWARDS.xp, rank,
    build: c.tokens.build - before.build,
    impose: c.tokens.impose - before.impose,
    mode: c.tokens.mode - before.mode,
  };
}
