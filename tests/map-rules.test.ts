import { describe, expect, it, vi } from "vitest";
vi.mock("../lib/builds", () => ({ getBuilds: async (champ: string) => ({ champ, builds: [{ id: "a", items: [1, 2, 3], play: 50 }, { id: "b", items: [4, 5, 6], play: 900 }] }) }));
import { addXp, CAPTURE, captureMods, captureOdds, involvements, levelOf, MAP_SPOTS, REGION_BONUS, spotChampion, streakOf, xpToNext } from "../lib/collection";
import { resolveSpots } from "../lib/collection-server";
import { championsOf } from "../lib/regions";
import { defaultState } from "../lib/state";
import { champRegion, regionAtLevel } from "../lib/regions";
import type { MatchSummary, PartSummary, Player } from "../lib/types";

const xpFor = (L: number) => { let s = 0; for (let l = 1; l < L; l++) s += xpToNext(l); return s; };
const player = (xp = 0): Player => ({ puuid: "a", gameName: "A", tagLine: "", bingo: [], collection: { cards: [], xp, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 } });

describe("regions", () => {
  it("follows the road by level", () => {
    expect([1, 3, 4, 6, 8, 10, 12, 13].map(regionAtLevel)).toEqual(["bilgewater", "bilgewater", "ionia", "demacia", "noxus", "piltover", "targon", "targon"]);
    expect(champRegion("MonkeyKing")).toBe("ionia");
    expect(champRegion("jinx")).toBe("piltover");
    expect(champRegion("Veigar")).toBeUndefined();
  });
  it("doubles the odds on the region's champions", () => {
    const mods = captureMods(player(xpFor(4)));
    expect(mods.region).toBe("ionia");
    expect(captureOdds({ kind: "kill", victim: "Ahri" }, mods)).toBeCloseTo(CAPTURE.kill * REGION_BONUS);
    expect(captureOdds({ kind: "kill", victim: "Garen" }, mods)).toBeCloseTo(CAPTURE.kill);
    expect(captureOdds({ kind: "assist", victim: "Yasuo" }, mods)).toBeCloseTo(CAPTURE.assist * REGION_BONUS);
  });
});

describe("kill streaks", () => {
  it("multiplies kill odds and resets on death", () => {
    expect(streakOf(2)).toBeUndefined();
    expect(streakOf(3)?.mult).toBe(1.5);
    expect(streakOf(5)?.mult).toBe(2);
    expect(streakOf(9)?.mult).toBe(3);
    expect(captureOdds({ kind: "kill", victim: "Garen", streak: 5 })).toBeCloseTo(CAPTURE.kill * 2);
    const p = (puuid: string, champion: string, teamId: number) => ({ puuid, champion, teamId }) as PartSummary;
    const m = { participants: [p("a", "Garen", 100), p("x", "Zed", 200), p("y", "Ahri", 200)] } as MatchSummary;
    const inv = involvements([
      { t: 1, killer: "a", victim: "x", assisters: [] },
      { t: 2, killer: "a", victim: "y", assisters: [] },
      { t: 3, killer: "x", victim: "a", assisters: [] },
      { t: 4, killer: "a", victim: "x", assisters: [] },
    ], "a", m);
    expect(inv.map((x) => x.streak)).toEqual([1, 2, 1]);
  });
});

describe("map places", () => {
  it("trigger once when their level is reached", () => {
    const pl = player();
    addXp(pl, xpFor(3));
    expect(pl.collection!.pendingSpots).toEqual(["taverne", "quais"]);
    addXp(pl, 1);
    expect(pl.collection!.eventsSeen).toEqual(["taverne", "quais"]);
    expect(levelOf(pl.collection!.xp).level).toBe(3);
    expect(MAP_SPOTS.every((e) => e.level <= 13)).toBe(true);
  });
  it("meet a champion of the region, the same for everyone all weekend", () => {
    const s = defaultState();
    for (const sp of MAP_SPOTS.filter((x) => x.kind === "champion")) {
      expect(championsOf(sp.region)).toContain(spotChampion(s, sp));
      expect(spotChampion(s, sp)).toBe(spotChampion(s, sp));
    }
  });
  it("impose the most played build of the champion met, and set the next mode", async () => {
    const s = defaultState();
    const pl = player();
    s.players = [pl];
    addXp(pl, xpFor(3));
    const notes = await resolveSpots(s, 1000);
    const quais = MAP_SPOTS.find((x) => x.id === "quais")!;
    expect(s.imposed).toHaveLength(1);
    expect(s.imposed![0]).toMatchObject({ target: "a", reason: "map", build: { id: "b", items: [4, 5, 6] }, at: 1000 });
    expect(s.imposed![0].from).toContain(spotChampion(s, quais));
    expect(pl.contract).toBeDefined();
    expect(s.mode?.mode).toContain("Contrats secrets");
    expect(notes).toHaveLength(2);
    expect(pl.collection!.pendingSpots).toBeUndefined();
  });
});
