import { ELO_BASE, ELO_SUMMIT } from "../../lib/elo";
import type { RegionId } from "@/lib/regions";
import type { IconName } from "../hextech";

import { WORLD } from "../../lib/geography";
export { WORLD };

// Anchors in the original illustration's coordinate system (1536 × 1024).
export const lands: { id: RegionId; icon: IconName; x: number; y: number }[] = [
  { id: "bilgewater", icon: "anchor", x: 227, y: 742 },
  { id: "ionia", icon: "mask", x: 335, y: 371 },
  { id: "demacia", icon: "crest", x: 731, y: 566 },
  { id: "noxus", icon: "challenge", x: 814, y: 210 },
  { id: "piltover", icon: "crystal", x: 1256, y: 537 },
  { id: "targon", icon: "star", x: 1315, y: 174 },
];

// Extra waypoints bend the trail around buildings and cliffs. Use the same
// polyline for drawing and interpolation, so moving pins never leave the trail.
export const anchors = [
  [ELO_BASE, 227, 742], [900, 165, 573], [1000, 289, 500], [1050, 335, 371],
  [1150, 494, 408], [1220, 552, 534], [1300, 731, 566], [1450, 921, 442],
  [1550, 899, 328], [1650, 814, 210], [1850, 1045, 270], [1950, 1086, 425],
  [2050, 1256, 537], [2300, 1433, 399], [2500, 1315, 174],
  [2750, 1250, 98], [ELO_SUMMIT, 1315, 22],
];

export const trail = anchors.flatMap((b, i) => {
  const c = anchors[i + 1];
  if (!c) return [b];
  const a = anchors[i - 1] ?? b;
  const d = anchors[i + 2] ?? c;
  return Array.from({ length: 20 }, (_, j) => {
    const t = j / 20;
    const curve = (k: number) => b[k] + t / 2 * (
      c[k] - a[k] + t * (2*a[k] - 5*b[k] + 4*c[k] - d[k] + t * (3*(b[k] - c[k]) + d[k] - a[k]))
    );
    return [b[0] + t * (c[0] - b[0]), curve(1), curve(2)];
  });
});

export function position(elo: number) {
  const i = trail.findIndex(([e]) => e >= elo);
  const a = i > 0 ? trail[i - 1] : i === 0 ? trail[0] : trail[trail.length - 1];
  const b = trail[i] ?? a;
  const t = b === a ? 0 : (elo - a[0]) / (b[0] - a[0]);
  return { x: a[1] + t * (b[1] - a[1]), y: a[2] + t * (b[2] - a[2]) };
}

export function pathUntil(elo: number) {
  const end = position(elo);
  return [...trail.filter(([e]) => e < elo).map(([, x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`), `${end.x},${end.y}`].join(" ");
}

export const percent = ({ x, y }: { x: number; y: number }) => ({
  left: `${x / WORLD.w * 100}%`,
  top: `${y / WORLD.h * 100}%`,
});
