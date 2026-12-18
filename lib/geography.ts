/** Keep the illustrated itinerary in its original coordinates. The outer
 * coasts and navigable water extend equally far beyond all four edges. */
export const WORLD = { w: 1536, h: 1024 };
export const OFFSHORE = 720;
export const limits = {
  west: -OFFSHORE, north: -OFFSHORE,
  east: WORLD.w + OFFSHORE, south: WORLD.h + OFFSHORE,
};

// Coordinates in the playable world, shared by the client and the
// treasure checks on the server. X runs east, Z runs south.
export const capitals = {
  bilgewater: { x:-197, z:782 },
  ionia:      { x:-239, z:261 },
  demacia:    { x:648, z:1290 },
  noxus:      { x:541, z:-173 },
  piltover:   { x:1852, z:687 },
  targon:     { x:1820, z:-308 },
} as const;
export type Capital = keyof typeof capitals;
