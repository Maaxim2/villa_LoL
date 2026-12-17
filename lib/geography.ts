/** Keep the illustrated itinerary in its original coordinates. The outer
 * coasts and navigable water extend equally far beyond all four edges. */
export const WORLD = { w: 1536, h: 1024 };
export const OFFSHORE = 720;
export const limits = {
  west: -OFFSHORE, north: -OFFSHORE,
  east: WORLD.w + OFFSHORE, south: WORLD.h + OFFSHORE,
};
