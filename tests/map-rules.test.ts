import { describe, expect, it } from "vitest";
import { addXp, CAPTURE, captureMods, captureOdds, involvements, levelOf, MAP_EVENTS, REGION_BONUS, rollCaptures, streakOf, xpToNext } from "../lib/collection";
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
    expect(streakOf(3, { events: ["sang"] })?.mult).toBe(2);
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

describe("map events", () => {
  it("trigger once when their level is reached", () => {
    const pl = player();
    addXp(pl, xpFor(5));
    expect(pl.collection!.events?.map((e) => e.id)).toEqual(["maree", "lanternes"]);
    addXp(pl, 1);
    expect(pl.collection!.eventsSeen).toEqual(["maree", "lanternes"]);
    expect(levelOf(pl.collection!.xp).level).toBe(5);
    expect(MAP_EVENTS.every((e) => e.level <= 13)).toBe(true);
  });
  it("change the odds", () => {
    expect(captureOdds({ kind: "assist", victim: "Garen" }, { events: ["maree"] })).toBeCloseTo(CAPTURE.kill);
    expect(captureOdds({ kind: "kill", victim: "Garen" }, { events: ["surcharge"] })).toBeCloseTo(CAPTURE.kill * 1.5);
    const never = () => 0.99;
    const inv = [{ kind: "kill" as const, n: 1, victim: "Zed" }, { kind: "kill" as const, n: 2, victim: "Ahri" }];
    expect(rollCaptures(inv, 0, never, [], { events: ["aspects"] }).rolls.map((r) => r.captured)).toEqual([true, false]);
  });
});
