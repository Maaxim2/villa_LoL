import { describe, expect, it } from "vitest";
import type { KillEvent } from "../lib/riot";

import { heist, HEIST_TARGETS as quota } from "../lib/heist";

describe("Casse de Bilgewater", () => {
  const team = ["top", "jungle", "LePalouf", "adc", "support"];
  const kill = (killer: string, ...assisters: string[]): KillEvent => ({ killer, assisters, victim: "enemy", t: 0 });

  it("crédite aussi deux assists sur le même ennemi et garde chaque duo distinct", () => {
    const allies = ["top", "LePalouf", "support"];
    const shared = kill("adc", ...allies);
    const almost = [shared, shared, shared, shared, kill("top", "support", "support")];
    expect(heist(allies, almost)?.pairs.map(p => p.count)).toEqual([4, 5, 4]);
    expect(heist(allies, almost)?.elo).toBe(5);
    expect(heist(allies, [...almost, kill("LePalouf", "top", "support")])?.elo).toBe(10);
    expect(heist(allies, Array(20).fill(kill("top", "LePalouf")))?.elo).toBe(0);
    expect(heist(["top"], almost)).toBeUndefined();
    expect(heist(allies, undefined)).toBeUndefined();
  });

  it("compare les tailles du groupe sur les mêmes combats fictifs", () => {
    // Enumerate the 31 possible non-empty subsets of a five-person team.
    // Each event chooses uniformly among subsets of its prescribed size.
    const subsets = Array.from({ length: 31 }, (_, i) => team.filter((_, j) => (i + 1) & (1 << j)));
    const bySize = team.map((_, i) => subsets.filter(group => group.length === i + 1)
      .map(([killer, ...assists]) => kill(killer, ...assists)));
    const games = 5000;
    let seed = 1337;
    const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32;
    const scenarios = [
      { label: "20 éliminations", sizes: [4, 6, 7, 2, 1] },
      { label: "30 en petits groupes", sizes: [0, 10, 20, 0, 0] },
      { label: "30 dont 3 à cinq", sizes: [6, 9, 7, 5, 3] },
    ];
    const rows = scenarios.flatMap(({ label, sizes }) => {
      const fights = sizes.flatMap((n, i) => Array<KillEvent[]>(n).fill(bySize[i]));
      const groups = [2, 3, 4, 5].map(n => ({ allies: team.slice(0, n), small: 0, full: 0 }));
      for (let i = 0; i < games; i++) {
        const events = fights.map(options => options[Math.floor(random() * options.length)]);
        for (const group of groups) {
          const result = heist(group.allies, events)!;
          if (result.elo === 10) group.full++;
          if (result.elo === 5) group.small++;
        }
      }
      return groups.map(({ allies, small, full }) => ({
        scénario: label, joueurs: allies.length, quota: quota[allies.length],
        petit: 100 * small / games, complet: 100 * full / games, elo: (5 * small + 10 * full) / games,
      }));
    });
    console.table(rows);
    // A grouped game should be easier than scattered fights at equal average participation.
    for (let i = 0; i < 4; i++) expect(rows[8 + i].elo).toBeGreaterThan(rows[4 + i].elo);
  });
});
