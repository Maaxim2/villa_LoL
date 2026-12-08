import { addXp, collectionOf } from "./collection";
import type { Player } from "./types";

/** Secrets hidden on the villa map (ids match app/map/landmarks.ts). */
export const EGG_IDS = ["baron", "dragon", "poros", "mushrooms", "ship", "ward", "sword", "disc", "void", "lantern"] as const;
export type EggId = (typeof EGG_IDS)[number];

/** Each secret gives XP (30 XP = +6 Elo); some counts give a token. */
export const EGG_REWARDS = { xp: 30, buildAt: 5, modeAt: EGG_IDS.length };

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
