/**
 * Villa Elo: the single progression number of the weekend. It comes from everything that makes you
 * progress (games, wins, kills or assists, captures, builds respected, challenges, secrets...) and never drops,
 * so nobody is punished for a bad game. It drives the ranking and where your pin stands on the map.
 *
 * The XP earned is kept on the server; Elo = ELO_BASE + XP / XP_PER_ELO.
 */

export const ELO_BASE = 800;
export const XP_PER_ELO = 5;
/** Top of the road, independent of the number of games played. */
export const ELO_SUMMIT = 2800;

export const eloOf = (xp = 0) => ELO_BASE + Math.floor(Math.max(0, xp) / XP_PER_ELO);
export const xpForElo = (elo: number) => Math.max(0, (elo - ELO_BASE) * XP_PER_ELO);
/** Elo shown for an XP gain ("+52 Elo"). */
export const eloGain = (xp: number) => Math.round(xp / XP_PER_ELO);
/** How far along the map road (0 = villa, 1 = summit). */
export const eloToT = (elo: number) => Math.min(1, Math.max(0, (elo - ELO_BASE) / (ELO_SUMMIT - ELO_BASE)));

/** Ranks, as in the League client. Below Master, each rank has 4 divisions of 50 Elo (IV to I). */
export const RANKS = [
  { from: 800, id: "iron", name: "Fer" },
  { from: 1000, id: "bronze", name: "Bronze" },
  { from: 1200, id: "silver", name: "Argent" },
  { from: 1400, id: "gold", name: "Or" },
  { from: 1600, id: "platinum", name: "Platine" },
  { from: 1800, id: "emerald", name: "Émeraude" },
  { from: 2000, id: "diamond", name: "Diamant" },
  { from: 2200, id: "master", name: "Maître" },
  { from: 2400, id: "grandmaster", name: "Grand Maître" },
  { from: 2600, id: "challenger", name: "Challenger" },
] as const;
export type RankId = (typeof RANKS)[number]["id"];
const DIVS = ["IV", "III", "II", "I"];

export function rankOf(elo: number) {
  let i = 0;
  while (i + 1 < RANKS.length && elo >= RANKS[i + 1].from) i++;
  const r = RANKS[i];
  const apex = i >= 7;
  const div = apex ? "" : DIVS[Math.min(3, Math.floor((elo - r.from) / 50))];
  const next = RANKS[i + 1];
  return { id: r.id, name: r.name, div, label: div ? `${r.name} ${div}` : r.name, index: i, next: next && { name: next.name, at: next.from } };
}

/** Rewards while climbing: a build plan every BUILD_EVERY Elo, an imposition token every IMPOSE_EVERY. */
export const BUILD_EVERY = 100;
export const IMPOSE_EVERY_ELO = 600;
/** Number of thresholds of size `step` (counted from ELO_BASE) passed between two Elo values. */
export const stepsBetween = (before: number, after: number, step: number) =>
  Math.max(0, Math.floor((after - ELO_BASE) / step) - Math.floor((before - ELO_BASE) / step));
