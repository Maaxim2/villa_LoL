import { ELO_BASE, ELO_SUMMIT } from "../../lib/elo";
import type { MapSpot } from "../../lib/collection";
import type { IconName } from "../hextech";

import { capitals, type Capital, WORLD } from "../../lib/geography";
export { WORLD };

// Anchors in the original illustration's coordinate system (1536 × 1024).
export const illustratedLands: { id: Capital; icon: IconName; x: number; y: number }[] = [
  { id: "bilgewater", icon: "anchor", x: 227, y: 742 },
  { id: "ionia", icon: "mask", x: 335, y: 371 },
  { id: "demacia", icon: "crest", x: 731, y: 566 },
  { id: "noxus", icon: "challenge", x: 814, y: 210 },
  { id: "piltover", icon: "crystal", x: 1256, y: 537 },
  { id: "targon", icon: "star", x: 1315, y: 174 },
];

// Extra waypoints bend the trail around buildings and cliffs. Use the same
// polyline for drawing and interpolation, so moving pins never leave the trail.
const illustratedAnchors = [
  [ELO_BASE, 227, 742], [900, 165, 573], [1000, 289, 500], [1050, 335, 371],
  [1150, 494, 408], [1220, 552, 534], [1300, 731, 566], [1450, 921, 442],
  [1550, 899, 328], [1650, 814, 210], [1850, 1045, 270], [1950, 1086, 425],
  [2050, 1256, 537], [2300, 1433, 399], [2500, 1315, 174],
  [2750, 1250, 98], [ELO_SUMMIT, 1315, 22],
];

export const lands = illustratedLands.map(({id, icon}) => ({
  id, icon, x: capitals[id].x, y: capitals[id].z,
}));

// The game pieces and the houses around each square share a single address.
export const squares = {
  taverne: {x:-304,z:1202},
  quais: {x:225,z:740},
  temple: {x:-68,z:-167},
  remparts: {x:1085,z:1217},
  arene: {x:958,z:237},
  atelier: {x:2080,z:410},
  sanctuaire: {x:1786,z:-403},
} satisfies Record<MapSpot["id"], {x:number; z:number}>;

const stop = (elo: number, {x,z}: {x:number;z:number}) => [elo,x,z];
export const summit = { x: 1916, z: -427 };
export const anchors = [
  stop(ELO_BASE, capitals.bilgewater), [850,-407,1022], stop(900,squares.taverne),
  [940,-39,1170], [980,173,885], stop(1000,squares.quais), [1015,147,566],
  stop(1050,capitals.ionia), [1100,-355,76], stop(1150,squares.temple),
  [1170,172,140], [1190,335,371], [1210,555,568], [1240,725,815], [1270,772,1040],
  stop(1300,capitals.demacia), [1360,802,1492], [1410,1063,1447], stop(1450,squares.remparts),
  [1500,930,667], [1550,906,460], [1600,799,274], stop(1650,capitals.noxus),
  [1750,823,-10], stop(1850,squares.arene), [1950,1294,533], stop(2050,capitals.piltover),
  stop(2300,squares.atelier), [2400,2016,112], stop(2500,capitals.targon),
  stop(2750,squares.sanctuaire), stop(ELO_SUMMIT,summit),
];

function route(anchors: number[][]) {
  const trail = anchors.flatMap((b, i) => {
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

  function position(elo: number) {
    const i = trail.findIndex(([e]) => e >= elo);
    const a = i > 0 ? trail[i - 1] : i === 0 ? trail[0] : trail[trail.length - 1];
    const b = trail[i] ?? a;
    const t = b === a ? 0 : (elo - a[0]) / (b[0] - a[0]);
    return { x: a[1] + t * (b[1] - a[1]), y: a[2] + t * (b[2] - a[2]) };
  }
  return { trail, position };
}

export const { trail, position } = route(anchors);
export const illustrated = { lands: illustratedLands, ...route(illustratedAnchors) };

export function pathUntil(elo: number) {
  const end = illustrated.position(elo);
  return [...illustrated.trail.filter(([e]) => e < elo).map(([, x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`), `${end.x},${end.y}`].join(" ");
}

export const percent = ({ x, y }: { x: number; y: number }) => ({
  left: `${x / WORLD.w * 100}%`,
  top: `${y / WORLD.h * 100}%`,
});
