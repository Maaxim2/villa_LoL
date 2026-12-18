import { describe, expect, it, vi } from "vitest";
vi.mock("../lib/builds", () => ({ getBuilds: async (champ: string) => ({ champ, builds: [{ id: "a", items: [1, 2, 3], play: 50 }, { id: "b", items: [4, 5, 6], play: 900 }] }) }));
import { addXp, CAPTURE, captureMods, captureOdds, involvements, MAP_SPOTS, REGION_BONUS, spotChampion, streakOf } from "../lib/collection";
import { resolveSpots } from "../lib/collection-server";
import { championsOf } from "../lib/regions";
import { defaultState, publicView } from "../lib/state";
import { champRegion, regionAtElo } from "../lib/regions";
import { ELO_SUMMIT, eloOf, xpForElo } from "../lib/elo";
import type { MatchSummary, PartSummary, Player } from "../lib/types";


const player = (xp = 0): Player => ({ puuid: "a", gameName: "A", tagLine: "", collection: { cards: [], xp, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 } });

describe("regions", () => {
  it("follows the road by level", () => {
    expect([800, 1049, 1050, 1300, 1650, 2050, 2500, 2800].map(regionAtElo)).toEqual(["bilgewater", "bilgewater", "ionia", "demacia", "noxus", "piltover", "targon", "targon"]);
    expect(champRegion("MonkeyKing")).toBe("ionia");
    expect(champRegion("jinx")).toBe("piltover");
    expect(champRegion("Veigar")).toBeUndefined();
  });
  it("doubles the odds on the region's champions", () => {
    const mods = captureMods(player(xpForElo(1100)));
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
  it("reads legacy shared stops without replaying them for a slower player", async () => {
    const s = defaultState();
    const a = player(), b = { ...player(), puuid: "b" };
    s.players = [a, b];
    a.collection!.eventsSeen = ["taverne"];
    addXp(b, xpForElo(900));
    expect(publicView(s).mapModes).toEqual(["taverne"]);
    await resolveSpots(s);
    expect(s.mode).toBeUndefined();
    expect(b.collection!.pendingSpots).toBeUndefined();
  });

  it("runs a shared event only once and keeps blocked encounters in order", async () => {
    const s = defaultState();
    const a = player(), b = { ...player(), puuid: "b" };
    s.players = [a, b];
    s.collectionOn = true;
    s.activity = { key: "roulette", createdAt: 1 };
    s.chests = { createdAt: 1, draws: { a: { key: "Jinx", createdAt: 1 } } };
    addXp(a, xpForElo(1450));
    addXp(b, xpForElo(900));
    await resolveSpots(s, 1000);
    expect(s.mode).toBeUndefined();
    expect(a.collection!.pendingSpots).toEqual(["taverne", "temple", "remparts"]);
    expect(s.imposed).toHaveLength(1);
    s.activity = undefined;
    s.chests = undefined;
    await resolveSpots(s, 2000);
    expect(s.mapModes).toEqual(["taverne"]);
    expect(b.collection!.pendingSpots).toBeUndefined();
    expect(a.collection!.pendingSpots).toEqual(["temple", "remparts"]);
    expect(s.imposed).toHaveLength(1);
    expect(s.mode?.at).toBe(2000);
    s.imposed = undefined;
    await resolveSpots(s, 3000);
    expect(s.imposed).toHaveLength(1);
    expect(a.collection!.pendingSpots).toEqual(["temple"]);
    expect(s.mode?.at).toBe(2000);
  });

  it("trigger once when their Elo is reached", () => {
    const pl = player();
    addXp(pl, xpForElo(1000));
    expect(pl.collection!.pendingSpots).toEqual(["taverne", "quais"]);
    addXp(pl, 1);
    expect(pl.collection!.eventsSeen).toEqual(["taverne", "quais"]);
    expect(eloOf(pl.collection!.xp)).toBe(1000);
    expect(MAP_SPOTS.every((e) => e.elo <= ELO_SUMMIT)).toBe(true);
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
    s.players = [pl, { ...player(), puuid: "b" }];
    s.collectionOn = true;
    addXp(pl, xpForElo(1000));
    const notes = await resolveSpots(s, 1000);
    const quais = MAP_SPOTS.find((x) => x.id === "quais")!;
    expect(s.imposed).toHaveLength(1);
    expect(s.imposed![0]).toMatchObject({ target: "a", reason: "map", build: { id: "b", items: [4, 5, 6] }, at: 1000 });
    expect(s.imposed![0].from).toContain(spotChampion(s, quais));
    expect(s.heist?.createdAt).toBe(1000);
    expect(s.mode?.mode).toContain("Casse de Bilgewater");
    expect(notes).toHaveLength(2);
    expect(pl.collection!.pendingSpots).toBeUndefined();
  });
});
