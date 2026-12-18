import { capitals } from "./geography";

// Shore and reef use world coordinates. Each interior has its own origin
// at the centre of its floor, including the two levels of Zaun.
export const TREASURE_SITES = {
  bottle: { area: "coast", x: capitals.bilgewater.x+43.6, y: 8.3, z: capitals.bilgewater.z+111 },
  wreck:  { area: "reef", x: 439, y: -39, z: 826 },
  bell:   { area: "ionia", x: -5, y: 2, z: -4 },
  duck:   { area: "demacia", x: -7, y: 7.81, z: -47 },
  ember:  { area: "noxus", x: 6, y: 2, z: -27 },
  clock:  { area: "piltover", x: 7, y: 2, z: -2 },
  vial:   { area: "zaun", x: 15, y: 24, z: -49 },
  star:   { area: "coast", x: capitals.targon.x-4, y: 86, z: capitals.targon.z+31 },
} as const;

export type TreasureId = keyof typeof TREASURE_SITES;
export const TREASURE_IDS = Object.keys(TREASURE_SITES) as TreasureId[];
export type TreasureVisit = { area: string; x: number; y: number; z: number; night: boolean };

/** Shared by the proximity prompt and the action handler. Do not let the
 * market below a walkway or a secondary room activate its treasure. */
export function inReach(id: TreasureId, visit: TreasureVisit) {
  const site = TREASURE_SITES[id];
  return visit.area === site.area && Number.isFinite(visit.x) && Number.isFinite(visit.y) && Number.isFinite(visit.z)
    && Math.abs(visit.y - site.y) <= (id === "wreck" ? 9 : 5)
    && (visit.x - site.x) ** 2 + (visit.z - site.z) ** 2 <= 11 ** 2;
}

/** Guests can try the same puzzles locally. A real claim always runs these
 * checks again with the player's saved discoveries on the server. */
export function puzzleObstacle(id: TreasureId, found: readonly TreasureId[], night: boolean, answer: unknown) {
  if (id === "wreck" && !found.includes("bottle")) return "locked";
  if (id === "star" && night !== true) return "daylight";
  if ((id === "wreck" && answer !== "anchor-star-compass") ||
      (id === "bell" && answer !== "low-high-mid") ||
      (id === "clock" && answer !== "5") ||
      (id === "ember" && answer !== "3")) return "incorrect";
}
