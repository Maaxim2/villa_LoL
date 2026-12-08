import { describe, expect, it } from "vitest";
import { addCapture, addXp, allowedChamps, themeLoans, champLevel, CAPTURE, gameCounts, goalResults, involvements, levelOf, rollCaptures, xpToNext } from "../lib/collection";
import { processMatch, totals } from "../lib/challenges";
import { defaultState } from "../lib/state";
import type { MatchSummary, PartSummary, Player, State } from "../lib/types";
import type { KillEvent } from "../lib/riot";

const base: PartSummary = {
  puuid: "", name: "", champion: "Garen", teamId: 100, win: true, kills: 2, deaths: 3, assists: 1,
  cs: 150, gold: 10000, damage: 15000, damageTaken: 20000, heal: 0, vision: 20, wardsKilled: 0,
  pinks: 1, firstBlood: false, doubles: 0, triples: 0, quadras: 0, pentas: 0, turrets: 0, dragons: 0,
  barons: 0, ccTime: 10, soloKills: 0, steals: 0, killParticipation: 0.4, position: "TOP", items: [3078, 6610, 3053, 3047],
};
const part = (o: Partial<PartSummary>): PartSummary => ({ ...base, ...o });
const never = () => 0.99;
const always = () => 0;

function setup(): State {
  const s = defaultState();
  s.config.startTime = 0;
  s.collectionOn = true;
  s.players = [
    { puuid: "a", gameName: "A", tagLine: "EUW", bingo: [], collection: { cards: [{ champ: "Garen", tier: 1, builds: [{ id: "x", items: [3078, 6610, 3053] }], from: "starter", at: 0 }], xp: 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0, starter: "Garen" } },
    { puuid: "b", gameName: "B", tagLine: "EUW", bingo: [], collection: { cards: [{ champ: "Lux", tier: 1, builds: [], from: "starter", at: 0 }], xp: 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 } },
    { puuid: "p", gameName: "Palouf", tagLine: "EUW", bingo: [], pool: ["Veigar", "Urgot"] },
  ];
  return s;
}
const match = (parts: PartSummary[]): MatchSummary => ({
  id: "M1", start: 5000, duration: 30 * 60, queueId: 400, mode: "CLASSIC", participants: parts,
  teams: [{ teamId: 100, win: true, barons: 0, dragons: 0, kills: 10 }, { teamId: 200, win: false, barons: 0, dragons: 0, kills: 5 }],
});
const kills: KillEvent[] = [
  { t: 1, killer: "a", victim: "z", assisters: ["b"] },
  { t: 2, killer: "a", victim: "y", assisters: [] },
  { t: 3, killer: "z", victim: "a", assisters: [] },
];

describe("levels", () => {
  it("derives the level and hands out tokens", () => {
    expect(levelOf(xpToNext(1) + 5)).toEqual({ level: 2, into: 5, need: xpToNext(2) });
    const pl: Player = { puuid: "x", gameName: "X", tagLine: "", bingo: [] };
    const total = xpToNext(1) + xpToNext(2) + xpToNext(3);
    expect(addXp(pl, total)).toBe(3);
    expect(pl.collection!.tokens).toEqual({ build: 3, impose: 1, mode: 0 });
  });
});

describe("champion level", () => {
  it("goes from 1 to 7", () => {
    expect(champLevel(0)).toEqual({ level: 1, into: 0, need: 200, max: false });
    expect(champLevel(650)).toMatchObject({ level: 3, into: 150, need: 400 });
    expect(champLevel(99999)).toMatchObject({ level: 7, max: true });
  });
});

describe("captures", () => {
  it("guarantees a capture after the pity streak and reuses live rolls", () => {
    const inv = [{ kind: "kill" as const, n: 1, victim: "Zed" }, { kind: "kill" as const, n: 2, victim: "Ahri" }];
    expect(rollCaptures(inv, CAPTURE.pity - 2, never).rolls.map((r) => r.captured)).toEqual([false, true]);
    const pre = [{ kind: "kill" as const, n: 1, victim: "Zed", captured: true }];
    expect(rollCaptures(inv, 0, never, pre)).toEqual({ rolls: [{ ...inv[0], captured: true }, { ...inv[1], captured: false }], pity: 1 });
  });
  it("lists kills and assists on enemies only", () => {
    const m = match([part({ puuid: "a" }), part({ puuid: "b", champion: "Lux" }), part({ puuid: "z", champion: "Zed", teamId: 200 }), part({ puuid: "y", champion: "Ahri", teamId: 200 })]);
    expect(involvements(kills, "a", m)).toEqual([{ kind: "kill", n: 1, victim: "Zed", streak: 1 }, { kind: "kill", n: 2, victim: "Ahri", streak: 2 }]);
    expect(involvements(kills, "b", m)).toEqual([{ kind: "assist", n: 1, victim: "Zed" }]);
  });
  it("upgrades owned cards and keeps gifts for fixed-pool players", () => {
    const s = setup();
    expect(addCapture(s.players[0], "Garen", 0)).toBe("upgrade");
    expect(s.players[0].collection!.cards[0]).toMatchObject({ tier: 2, pendingBuilds: 1 });
    expect(addCapture(s.players[2], "Zed", 0)).toBe("gift");
    expect(s.players[2].collection!.gifts).toEqual(["Zed"]);
  });
});

describe("processMatch with the collection", () => {
  it("ignores games played outside the collection", () => {
    const s = setup();
    processMatch(s, match([part({ puuid: "a", champion: "Garen" }), part({ puuid: "b", champion: "Jinx" }), part({ puuid: "z", champion: "Zed", teamId: 200 }), part({ puuid: "y", champion: "Ahri", teamId: 200 })]), () => undefined, always, { kills });
    const pts = (p: string) => totals(s).find((t) => t.puuid === p)!.points;
    expect(pts("b")).toBe(0);
    expect(s.players[1].collection!.xp).toBe(0);
    expect(pts("a")).toBeGreaterThan(0);
    // a: 2 kills, both captured with rnd=0, build respected.
    expect(s.players[0].collection!.cards.map((c) => c.champ)).toEqual(["Garen", "Zed", "Ahri"]);
    expect(s.matches[0].notes.some((n) => n.includes("hors de sa collection"))).toBe(true);
    expect(s.matches[0].notes.some((n) => n.includes("stuff de sa carte"))).toBe(true);
    // The champion played gets the game's XP.
    const garen = s.players[0].collection!.cards[0];
    expect(garen).toMatchObject({ games: 1, wins: 1, kills: 2 });
    expect(garen.xp).toBe(s.players[0].collection!.xp);
  });
  it("records the game detail: build, stats, points, XP and captures of each player", () => {
    const s = setup();
    processMatch(s, match([part({ puuid: "a", champion: "Garen", keystone: 8010 }), part({ puuid: "b", champion: "Jinx" }), part({ puuid: "z", champion: "Zed", teamId: 200, win: false }), part({ puuid: "y", champion: "Ahri", teamId: 200, win: false })]), () => undefined, always, { kills });
    const rec = s.matches[0];
    const a = rec.tracked.find((t) => t.puuid === "a")!;
    expect(a).toMatchObject({ team: 100, position: "TOP", items: [3078, 6610, 3053, 3047], keystone: 8010, cs: 150, gold: 10000, damage: 15000, vision: 20 });
    expect(a.captures).toEqual([{ champ: "Zed", result: "new" }, { champ: "Ahri", result: "new" }]);
    expect(a.xp).toBe(s.players[0].collection!.xp);
    expect(a.points).toBe(totals(s).find((t) => t.puuid === "a")!.points);
    const b = rec.tracked.find((t) => t.puuid === "b")!;
    expect(b.counted).toBe(false);
    expect(b.points).toBe(0);
    expect(rec.others?.map((o) => o.champion)).toEqual(["Zed", "Ahri"]);
  });
  it("lets the roulette champion count, and gives the MVP the boulet's next game", () => {
    const s = setup();
    s.players[1].roulette = { key: "Jinx", createdAt: 0 };
    expect(gameCounts(s, s.players[1], "Jinx", 5000)).toBe(true);
    processMatch(s, match([part({ puuid: "a", kills: 12, deaths: 0 }), part({ puuid: "b", champion: "Jinx", kills: 0, deaths: 9, win: true })]), () => undefined, never, { kills: [] });
    expect(s.mvpOrder).toMatchObject({ by: "a", target: "b" });
    expect(s.players[0].collection!.mvps).toBe(1);
  });
  it("scores LePalouf's role goals", () => {
    const r = goalResults(part({ position: "MIDDLE", damage: 30 * 800, cs: 30 * 7.2, deaths: 2, vision: 10 }), 30 * 60);
    expect(r.map((x) => x.ok)).toEqual([true, true, true, false]);
  });
});

describe("theme loans and chest", () => {
  it("lends a fitting champion only to collectors with no fitting card", () => {
    const s = setup();
    const loans = themeLoans(s, ["Chogath", "Garen"], () => 0);
    expect(loans).toEqual({ b: "Chogath" }); // A owns Garen, Palouf is exempt
    s.theme = { key: "big", createdAt: 4000, loans };
    expect(allowedChamps(s, s.players[1], 5000)).toContain("Chogath");
    expect(allowedChamps(s, s.players[1], 3000)).not.toContain("Chogath");
    const m = match([part({ puuid: "b", champion: "Chogath" })]);
    expect(gameCounts(s, s.players[1], "Chogath", m.start)).toBe(true);
  });

  it("no loan without collection", () => {
    const s = setup();
    s.collectionOn = false;
    expect(themeLoans(s, ["Chogath"], () => 0)).toEqual({});
  });

  it("winning with the chest champion captures or upgrades its card", () => {
    const s = setup();
    s.players[0].roulette = { key: "Teemo", createdAt: 4000 };
    s.players[1].roulette = { key: "Lux", createdAt: 4000 };
    processMatch(s, match([part({ puuid: "a", champion: "Teemo" }), part({ puuid: "b", champion: "Lux" })]), () => undefined, never, { kills: [] });
    expect(s.players[0].collection!.cards.some((c) => c.champ === "Teemo")).toBe(true);
    expect(s.players[1].collection!.cards.find((c) => c.champ === "Lux")!.tier).toBe(2);
  });
});
