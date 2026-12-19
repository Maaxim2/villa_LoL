import { describe, expect, it } from "vitest";
import { cardRankGain, cardStanding, CARD_RANKS, MAX_TIER } from "../lib/card-rank";
import { receiveCard, reservedChampions } from "../lib/collection";
import { addCapture, addXp, allowedChamps, themeLoans, champLevel, CAPTURE, FATIGUE, fatigueList, fatigueOf, captureMods, captureOdds, gameCounts, goalResults, involvements, rollCaptures, XP, XP_PER_POINT } from "../lib/collection";
import { processMatch, scoreFor, totals } from "../lib/challenges";
import { trophiesView } from "../lib/trophies";
import { publicView } from "../lib/state";
import { ELO_BASE, eloOf, rankOf, xpForElo } from "../lib/elo";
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
    { puuid: "a", gameName: "A", tagLine: "EUW", collection: { cards: [{ champ: "Garen", tier: 1, builds: [{ id: "x", items: [3078, 6610, 3053] }], from: "starter", at: 0 }], xp: 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0, starter: "Garen" } },
    { puuid: "b", gameName: "B", tagLine: "EUW", collection: { cards: [{ champ: "Lux", tier: 1, builds: [], from: "starter", at: 0 }], xp: 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 } },
    { puuid: "p", gameName: "Palouf", tagLine: "EUW", pool: ["Veigar", "Urgot"] },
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

describe("villa Elo", () => {
  it("climbs from 800, hands out tokens every 100 / 600 Elo and reports promotions", () => {
    expect(eloOf(0)).toBe(ELO_BASE);
    expect(rankOf(800)).toMatchObject({ id: "iron", label: "Fer IV" });
    expect(rankOf(1460)).toMatchObject({ id: "gold", label: "Or III" });
    expect(rankOf(2650)).toMatchObject({ id: "challenger", label: "Challenger", next: undefined });
    const pl: Player = { puuid: "x", gameName: "X", tagLine: "" };
    expect(addXp(pl, xpForElo(990))).toBeUndefined(); // still Fer
    expect(addXp(pl, xpForElo(1010) - xpForElo(990))?.name).toBe("Bronze");
    expect(addXp(pl, xpForElo(1405) - xpForElo(1010))?.name).toBe("Or");
    expect(pl.collection!.tokens).toEqual({ build: 6, impose: 1, mode: 0 });
  });

  it("ranks the leaderboard by Elo", () => {
    const s = setup();
    s.players[1].collection!.xp = xpForElo(1300);
    s.players[0].collection!.xp = xpForElo(900);
    expect(totals(s).map((t) => [t.name, t.elo, t.rank.label])).toEqual([["B", 1300, "Argent II"], ["A", 900, "Fer II"], ["Palouf", 800, "Fer IV"]]);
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
    expect(involvements(kills, "a", m)).toEqual([{ kind: "kill", n: 1, victim: "Zed", streak: 1, atMs: 1 }, { kind: "kill", n: 2, victim: "Ahri", streak: 2, atMs: 2 }]);
    expect(involvements(kills, "b", m)).toEqual([{ kind: "assist", n: 1, victim: "Zed", atMs: 1 }]);
  });
  it("gives a random champion you do not have when you capture one you have", () => {
    const s = setup();
    expect(addCapture(s.players[0], "Garen", 0, ["Garen", "Lux", "Teemo"], () => 0)).toEqual({ result: "new", champ: "Lux", dup: "Garen" });
    expect(s.players[0].collection!.cards.map((c) => [c.champ, c.tier])).toEqual([["Garen", 1], ["Lux", 1]]);
    expect(addCapture(s.players[0], "Garen", 0)).toEqual({ result: "plan", champ: "Garen" });
    expect(s.players[0].collection!.tokens.build).toBe(1);
    expect(s.players[0].collection!.cards[0].tier).toBe(1);
  });
  it("keeps gifts for fixed-pool players, a new one for a double", () => {
    const s = setup();
    expect(addCapture(s.players[2], "Zed", 0, ["Zed", "Ahri"])).toEqual({ result: "gift", champ: "Zed" });
    expect(addCapture(s.players[2], "Zed", 0, ["Zed", "Ahri"])).toEqual({ result: "gift", champ: "Ahri", dup: "Zed" });
    expect(s.players[2].collection!.gifts).toEqual(["Zed", "Ahri"]);
    expect(s.players[2].collection!.cards.map((c) => c.champ)).toEqual(["Zed", "Ahri"]);
    // Offering the copy does not take the card back: a new Zed is still a duplicate.
    s.players[2].collection!.gifts = [];
    expect(addCapture(s.players[2], "Zed", 0, ["Zed", "Ahri", "Lux"])).toEqual({ result: "gift", champ: "Lux", dup: "Zed" });
  });
  it("matches champion names whatever their spelling", () => {
    const s = setup();
    s.players[0].collection!.cards.push({ champ: "Kaisa", tier: 1, builds: [], from: "capture", at: 0 });
    expect(gameCounts(s, s.players[0], "Kai'Sa", 0)).toBe(true);
    const pre = [{ kind: "kill" as const, n: 1, victim: "FiddleSticks", captured: true, champ: "Teemo" }];
    expect(rollCaptures([{ kind: "kill", n: 1, victim: "Fiddlesticks" }], 0, never, pre).rolls[0]).toMatchObject({ captured: true, champ: "Teemo" });
  });
});

describe("processMatch with the collection", () => {
  it("ignores games played outside the collection", () => {
    const s = setup();
    processMatch(s, match([part({ puuid: "a", champion: "Garen" }), part({ puuid: "b", champion: "Jinx" }), part({ puuid: "z", champion: "Zed", teamId: 200 }), part({ puuid: "y", champion: "Ahri", teamId: 200 })]), () => undefined, always, { kills });
    const elo = (p: string) => totals(s).find((t) => t.puuid === p)!.elo;
    expect(elo("b")).toBe(ELO_BASE);
    expect(s.players[1].collection!.xp).toBe(0);
    expect(elo("a")).toBeGreaterThan(ELO_BASE);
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
    expect(a.points).toBe(s.ledger.filter((e) => e.puuid === "a").reduce((n, e) => n + e.points, 0));
    expect(totals(s).find((t) => t.puuid === "a")!.elo).toBe(eloOf(a.xp));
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

  it("winning with the chest champion captures it, or a new one when you have it", () => {
    const s = setup();
    s.players[0].roulette = { key: "Teemo", createdAt: 4000 };
    s.players[1].roulette = { key: "Lux", createdAt: 4000 };
    processMatch(s, match([part({ puuid: "a", champion: "Teemo" }), part({ puuid: "b", champion: "Lux" })]), () => undefined, never, { kills: [], champions: ["Lux", "Teemo", "Zed"] });
    expect(s.players[0].collection!.cards.some((c) => c.champ === "Teemo")).toBe(true);
    const b = s.players[1].collection!.cards;
    // Both champions earned two marks from playing and winning.
    expect(b.find((c) => c.champ === "Lux")).toMatchObject({tier:2, rankMarks:2});
    expect(s.players[0].collection!.cards.find(c=>c.champ==="Teemo")).toMatchObject({tier:2,rankMarks:2});
    expect(b.length).toBe(2);
    expect(s.matches[0].notes.some((n) => n.includes("a déjà Lux"))).toBe(true);
  });
});

describe("champion fatigue", () => {
  // Solo games (no MVP, no challenges): only the game XP moves, so the fatigue is easy to read.
  const solo = (s: State, puuid: string, champion: string, start: number) =>
    processMatch(s, { ...match([part({ puuid, champion, kills: 0, assists: 0, win: false, items: [] })]), id: `G${start}`, start }, () => undefined, never, { kills: [] });
  const gainOf = (s: State, id: string, puuid: string) => s.matches.find((m) => m.id === id)!.tracked.find((t) => t.puuid === puuid)!.xp ?? 0;

  it("lowers the Elo of a champion played again and again", () => {
    const s = setup();
    addCapture(s.players[0], "Lux", 0);
    for (let i = 1; i <= 6; i++) solo(s, "a", "Garen", i * 10_000);
    const gains = [1, 2, 3, 4, 5, 6].map((i) => gainOf(s, `G${i * 10_000}`, "a"));
    const full = XP.game;
    // From the 2nd game out of the last 3 on the same champion.
    expect(gains).toEqual([full, ...[1, 2, 2, 2, 2].map((n) => Math.round(full * FATIGUE.mult[n]))]);
    expect(s.matches[0].notes.some((n) => n.startsWith("[fatigue] Garen est fatigué pour A"))).toBe(true);
    expect(fatigueOf(s, s.players[0], "Garen")).toEqual({ games: 2, mult: FATIGUE.mult[2] });
  });

  it("wears off when other champions are played", () => {
    const s = setup();
    s.players[0].collection!.cards.push({ champ: "Darius", tier: 1, builds: [], from: "capture", at: 0 });
    ["Garen", "Garen", "Darius", "Darius"].forEach((c, i) => solo(s, "a", c, (i + 1) * 10_000));
    expect(fatigueOf(s, s.players[0], "Garen").mult).toBe(1); // no Garen in the last 2
    expect(fatigueOf(s, s.players[0], "Darius").mult).toBe(FATIGUE.mult[2]);
  });

  it("spares LePalouf and the champions you did not choose", () => {
    const s = setup();
    for (let i = 1; i <= 5; i++) solo(s, "p", "Veigar", i * 10_000);
    expect(gainOf(s, "G50000", "p")).toBeGreaterThanOrEqual(XP.game);
    expect(s.matches.some((m) => m.notes.some((n) => n.startsWith("[fatigue]")))).toBe(false);

    for (let i = 1; i <= 4; i++) solo(s, "a", "Garen", 100_000 + i * 10_000);
    s.players[0].roulette = { key: "Garen", createdAt: 150_000 } as Player["roulette"];
    solo(s, "a", "Garen", 160_000);
    expect(gainOf(s, "G160000", "a")).toBe(XP.game + POINTS_ROULETTE_XP);
  });
});
const POINTS_ROULETTE_XP = 2 * XP_PER_POINT; // roulettePlayed, lost game

describe("weekend balance", () => {
  it("enforces the fixed pool and still accepts a previously imposed champion", () => {
    const s = setup(), pl = s.players[2];
    expect(gameCounts(s, pl, "Veigar", 100)).toBe(true);
    expect(gameCounts(s, pl, "Ashe", 100)).toBe(false);
    s.imposed = [{ id: "x", target: pl.puuid, at: 200, by: "a", champ: "Ashe", reason: "mvp" }];
    expect(gameCounts(s, pl, "Ashe", 100)).toBe(false);
    expect(gameCounts(s, pl, "Ashe", 300)).toBe(true);
  });

  it("includes the map encounter once in the match, rank and mastery totals", () => {
    const s = setup();
    s.imposed = [{ id: "x", by: "map", reason: "map", target: "a", at: 1, build: { id: "b", items: [3078, 6610, 3053] } }];
    processMatch(s, match([part({ puuid: "a" })]), () => undefined);
    const t = s.matches[0].tracked[0];
    const total = t.rewards!.reduce((sum, r) => sum + r.xp, 0);
    expect(t.rewards!.filter((r) => r.label === "Rencontre")).toHaveLength(1);
    expect(t.rewards!.some(r => r.label.startsWith("Stuff"))).toBe(false);
    expect(total).toBe(t.xp);
    expect(s.players[0].collection!.cards[0].xp).toBe(total);
    expect(s.players[0].collection!.xp).toBe(total);
    expect(s.imposed).toBeUndefined();
  });

  it("rewards assists and kills equally, up to 18 participations", () => {
    const solo = (kills: number, assists: number) => {
      const s = setup();
      processMatch(s, match([part({ puuid: "a", items: [], kills, assists })]), () => undefined);
      return s.matches[0].tracked[0].xp!;
    };
    expect(solo(12, 4)).toBe(solo(2, 14));
    expect(solo(0, 60)).toBe(solo(18, 0));
    expect(solo(0, 60)).toBe(XP.game + XP.win + XP.combatCap);
  });

  it("preserves all bonuses when tired and never penalizes the only card", () => {
    const s = setup();
    const play = (n: number) => {
      processMatch(s, { ...match([part({ puuid: "a" })]), start: n, id: String(n) }, () => undefined);
      return s.matches[0].tracked[0].xp!;
    };
    const first = play(1);
    expect(play(2)).toBe(first);
    addCapture(s.players[0], "Ashe", 2);
    expect(play(3)).toBe(first - XP.game / 2);
    s.players[0].roulette = { key: "Garen", createdAt: 4 };
    expect(play(4)).toBeGreaterThan(first);
  });

  it("credits at most one build even if all four role goals are met", () => {
    const s = setup();
    s.players[0].pool = ["Garen"];
    processMatch(s, match([part({ puuid: "a", damage: 26000, cs: 250, vision: 50 })]), () => undefined);
    const t = s.matches[0].tracked[0];
    expect(t.xp).toBe(XP.game + XP.win + 2 * XP.kill + XP.assist + XP.build);
    expect(t.rewards?.reduce((sum, r) => sum + r.xp, 0)).toBe(t.xp);
    expect(4 * XP.goal).toBe(XP.build);
  });

  it("gives comparable MVP scores at the targets of two different roles", () => {
    const bot = part({ position: "BOTTOM", kills: 12, assists: 3, damage: 22500, vision: 15 });
    const sup = part({ position: "UTILITY", kills: 2, assists: 13, damage: 10500, vision: 60 });
    const m = match([bot, sup]);
    expect(scoreFor(sup, m)).toBeCloseTo(scoreFor(bot, m));
    expect(scoreFor({ ...sup, assists: 999, deaths: 0 }, m)).toBeLessThan(14);
  });

  it("ignores an ineligible player's kills, wins, awards and encounter rewards", () => {
    const s = setup();
    s.imposed = [{ id: "x", by: "map", reason: "map", target: "b", at: 1, build: { id: "b", items: [3078, 6610, 3053] } }];
    processMatch(s, match([part({ puuid: "a" }), part({ puuid: "b", kills: 40 })]), () => undefined);
    expect(s.matches[0].mvp).toBeUndefined();
    expect(s.mvpOrder).toBeUndefined();
    expect(s.imposed).toHaveLength(1);
    expect(s.players[1].rerolls).toBeUndefined();
    expect(totals(s).find((p) => p.puuid === "b")).toMatchObject({ games: 0, wins: 0, elo: ELO_BASE });
    expect(trophiesView(s).find((t) => t.key === "butcher")?.winner).toBe("a");
  });

  it("replays live misses, including assists, and freezes the guarantee at cap", () => {
    const s = setup();
    const inv = Array.from({ length: CAPTURE.pity }, (_, i) => ({ kind: "assist" as const, n: i + 1, victim: "Zed" }));
    const pre = rollCaptures(inv.slice(0, -1), 0, never);
    processMatch(s, match([part({ puuid: "a" })]), () => undefined, never, { presets: { a: pre.rolls } });
    expect(s.players[0].collection!.pity).toBe(CAPTURE.pity - 1);
    expect(rollCaptures(inv, 0, never, pre.rolls).rolls.at(-1)?.captured).toBe(true);
    expect(rollCaptures(inv, 0, always, [], { max: 1 }).pity).toBe(0);
  });

  it("replaces the regional bonus for one counted game, respecting its start time", () => {
    const s = setup();
    const pl = s.players[0];
    pl.collection!.hunt = { region: "freljord", at: 4000 };
    expect(captureMods(pl, 3000).region).toBe("bilgewater");
    expect(captureMods(pl, 5000).region).toBe("freljord");
    expect(publicView(s).players[0].collection).toMatchObject({ region: "bilgewater", hunt: "freljord" });
    const game = (id: string, start: number, champion: string) => {
      const m = match([part({ puuid: "a", champion }), part({ puuid: "x", champion: "Ashe", teamId: 200 })]);
      processMatch(s, { ...m, id, start }, () => undefined, () => .09, { kills: [{ killer: "a", victim: "x", assisters: [], t: 1 }] });
    };
    game("prev", 3000, "Garen");
    game("invalid", 4500, "Zed");
    expect(pl.collection!.hunt).toBeDefined();
    expect(pl.collection!.cards).toHaveLength(1);
    game("ok", 5000, "Garen");
    expect(pl.collection!.hunt).toBeUndefined();
    expect(pl.collection!.cards[1].champ).toBe("Ashe");
  });
});

describe("captures per game", () => {
  const many = (killer: string, n: number): KillEvent[] => Array.from({ length: n }, (_, i) => ({ t: i + 1, killer, victim: i % 2 ? "z" : "y", assisters: [] }));
  const game = (puuid: string, champion: string) =>
    match([part({ puuid, champion, kills: 6 }), part({ puuid: "z", champion: "Zed", teamId: 200 }), part({ puuid: "y", champion: "Ahri", teamId: 200 })]);

  it("caps the captures at 3 per game", () => {
    const s = setup();
    processMatch(s, game("a", "Garen"), () => undefined, always, { kills: many("a", 6) });
    const t = s.matches[0].tracked.find((x) => x.puuid === "a")!;
    expect(s.matches[0].notes.filter((n) => n.startsWith("[capture] A ")).length).toBe(CAPTURE.perGame);
    expect(t.captures?.length ?? 0).toBeLessThanOrEqual(CAPTURE.perGame);
  });

  it("gives LePalouf lower odds and 1 capture per game", () => {
    const s = setup();
    processMatch(s, game("p", "Veigar"), () => undefined, always, { kills: many("p", 6) });
    expect(s.players[2].collection!.gifts).toHaveLength(CAPTURE.poolPerGame);
    const pal = captureMods(s.players[2]);
    expect(captureOdds({ kind: "kill", victim: "Zed" }, pal)).toBeCloseTo(CAPTURE.kill * CAPTURE.poolOdds);
    // A roll at 0.05 captures at normal odds but not at half odds.
    expect(rollCaptures([{ kind: "kill", n: 1, victim: "Zed" }], 0, () => 0.05, [], pal).rolls[0].captured).toBe(false);
    expect(rollCaptures([{ kind: "kill", n: 1, victim: "Zed" }], 0, () => 0.05, [], captureMods(s.players[0])).rolls[0].captured).toBe(true);
  });
});

describe("captures drawn live by the overlay", () => {
  const solo = () => match([part({ puuid: "a", champion: "Garen", kills: 1 }), part({ puuid: "z", champion: "Zed", teamId: 200 })]);
  it("keeps a wild capture when Riot returns an empty timeline, exactly once", () => {
    const s = setup();
    const presets = { a: [{ kind: "kill" as const, n: 1, victim: "Zed", captured: true, champ: "Teemo", wild: true }] };
    for (let i = 0; i < 2; i++) processMatch(s, solo(), () => undefined, never, { presets, kills: [] });
    expect(s.players[0].collection!.cards.map(c => c.champ)).toEqual(["Garen", "Teemo"]);
    expect(s.matches[0].tracked[0].rewards?.filter(r => r.label.startsWith("Capture"))).toEqual([{label:"Capture de Teemo",xp:XP.capture}]);
    expect(s.matches[0].tracked[0].captures).toEqual([{champ:"Teemo",result:"new"}]);
  });
  it("reserves LePalouf's only slot for his announced gift when Riot adds an earlier assist", () => {
    const s = setup();
    const m = match([part({puuid:"p",champion:"Urgot",assists:2}), part({puuid:"z",champion:"Zed",teamId:200}), part({puuid:"y",champion:"Ashe",teamId:200})]);
    const presets = { p: [{kind:"assist" as const, n:1, victim:"Zed", captured:true, champ:"Lux", wild:true}] };
    const events = ["y","z"].map((victim,t) => ({t,victim,killer:"a",assisters:["p"]}));
    processMatch(s, m, () => undefined, always, { presets, kills: events });
    expect(s.players[2].collection?.gifts).toEqual(["Lux"]);
    expect(s.players[2].collection?.cards.map(c => c.champ)).toEqual(["Lux"]);
    expect(s.matches[0].tracked[0].captures).toEqual([{champ:"Lux",result:"gift"}]);
    expect(s.players[2].collection?.pity).toBe(0);
  });
  it("applies the guarantee if the previous game was synced after the overlay drew a miss", () => {
    const miss = {kind:"assist" as const,n:1,victim:"Zed",captured:false};
    expect(rollCaptures([miss], CAPTURE.pity-1, never, [miss])).toEqual({rolls:[{...miss,captured:true}],pity:0});
  });
  it("uses the game clock when a participation changes kind or the live feed loses its prefix", () => {
    const first = { kind:"assist" as const, n:1, victim:"Zed", atMs:60_000, captured:true, champ:"Lux", wild:true };
    const late = { kind:"assist" as const, n:1, victim:"Zed", atMs:300_000 };
    const partial = rollCaptures([late], 0, never, [first]);
    expect(partial.rolls).toEqual([first, {...late,captured:false}]);
    const corrected = rollCaptures([{kind:"kill",n:1,victim:"Zed",atMs:60_500}, late], 0, always, partial.rolls);
    expect(corrected.rolls).toEqual([{...first,kind:"kill",atMs:60_500}, {...late,captured:false}]);
    expect(corrected.pity).toBe(1);
  });
  it("lists a plan in the match even when a duplicate does not add a new card", () => {
    const s = setup();
    const presets = { a: [{ kind:"kill" as const, n:1, victim:"Zed", captured:true, champ:"Garen" }] };
    processMatch(s, solo(), () => undefined, never, {presets, champions:["Garen"]});
    expect(s.players[0].collection!.tokens.build).toBe(1);
    expect(s.matches[0].tracked[0].captures).toEqual([{champ:"Garen",result:"plan"}]);
  });
  it("keeps the champion decided live, even without the timeline", () => {
    const s = setup();
    const presets = { a: [{ kind: "kill" as const, n: 1, victim: "Zed", captured: true, champ: "Zed" }] };
    processMatch(s, solo(), () => undefined, never, { presets, champions: ["Zed", "Teemo"] });
    expect(s.players[0].collection!.cards.map((c) => c.champ)).toContain("Zed");
    expect(s.matches[0].tracked[0].captures).toEqual([{ champ: "Zed", result: "new" }]);
  });
  it("turns a capture of a champion you have into a new one", () => {
    const s = setup();
    const m = match([part({ puuid: "a", champion: "Garen", kills: 1 }), part({ puuid: "z", champion: "Garen", teamId: 200 })]);
    // Rolls in order: capture (0.01 < 6 %), no wild capture (0.5), then the random new champion.
    const seq = [0.01, 0.5, 0];
    processMatch(s, m, () => undefined, () => seq.shift() ?? 0.99, { kills: [{ t: 1, killer: "a", victim: "z", assisters: [] }], champions: ["Garen", "Teemo"] });
    expect(s.players[0].collection!.cards.map((c) => [c.champ, c.tier])).toEqual([["Garen", 2], ["Teemo", 1]]);
    expect(s.matches[0].tracked[0].captures).toEqual([{champ:"Teemo", result:"new"}]);
    expect(s.matches[0].notes.some((n) => n.includes("a déjà Garen : Teemo le remplace"))).toBe(true);
  });
});

describe("card ranks", () => {
  const loss = {win:false, kills:0, assists:0, build:false};
  it("uses the same objective for all roles, with at most one bonus", () => {
    const card = { tier: 1 };
    expect(cardRankGain(card, loss)).toMatchObject({tier:1, gained:1, bonus:null});
    expect(cardRankGain(card, {...loss, assists:9})).toMatchObject({tier:1, gained:1});
    expect(cardRankGain(card, {...loss, assists:10})).toMatchObject({tier:2, gained:2, bonus:"impact"});
    expect(cardRankGain(card, {...loss, kills:4, assists:6, win:true})).toMatchObject({gained:3, builds:1});
    expect(cardRankGain(card, {...loss, assists:10, build:true, win:true})).toMatchObject({gained:3, bonus:"build"});
  });
  it("preserves old frames and awards every crossed milestone exactly once", () => {
    expect(cardStanding({tier:3}).marks).toBe(4);
    const a=cardRankGain({tier:3},loss);
    expect(a).toMatchObject({tier:3,total:5,builds:0});
    const b=cardRankGain({tier:a.tier,rankMarks:a.total},{...loss,win:true,build:true});
    expect(b).toMatchObject({tier:5,total:8,builds:1});
  });
  it("keeps all 18 marks until the third win, even if the last game awards zero extra marks", () => {
    const a=cardRankGain({tier:8,rankMarks:17,wins:2},{...loss,build:true});
    expect(a).toMatchObject({tier:8,gained:1,total:18,plans:0});
    const b=cardRankGain({tier:8,rankMarks:a.total,wins:2},{...loss,win:true});
    expect(b).toMatchObject({tier:9,gained:0,total:18,plans:1});
    expect(cardRankGain({tier:9,rankMarks:18,wins:3},loss)).toMatchObject({tier:9,gained:0,plans:0,builds:0});
  });
  it("keeps rank promotions out of the capture count and ignores replayed match IDs", () => {
    const s=setup();
    const pl=s.players[0], c=pl.collection!;
    receiveCard(pl,"Ahri","gift",0);
    for(let i=1;i<=6;i++){
      const m={...match([part({puuid:"a"})]),id:"rank"+i,start:5000*i};
      processMatch(s,m,()=>undefined,never);
      processMatch(s,m,()=>undefined,never);
      expect(s.matches[0].tracked[0].cardRank).toMatchObject({gained:3,total:i*3});
      expect(s.matches[0].tracked[0].captures).toBeUndefined();
    }
    expect(CARD_RANKS.map(r=>r.name)).toEqual(["Bronze","Argent","Or","Platine","Émeraude","Diamant","Maître","Grand Maître","Challenger"]);
    expect(c.cards[0]).toMatchObject({tier:MAX_TIER,games:6,wins:6,rankMarks:18,pendingBuilds:4});
    expect(c.tokens.build).toBe(1+Math.floor(c.xp/500));
    expect(c.cards[1]).toMatchObject({tier:1,rankMarks:0});
    expect(receiveCard(pl,"AHRI","gift",0)).toBe("plan");
    expect(c.cards[1]).toMatchObject({tier:1,rankMarks:0});
    expect(c.tokens.build).toBe(2+Math.floor(c.xp/500));
  });
  it("awards the same marks with a fixed roster and keeps the captured card next to its gift copy", () => {
    const s=setup();
    const pl=s.players[2];
    pl.collection={...s.players[1].collection!,cards:[{champ:"Veigar",tier:1,builds:[],from:"starter",at:0}]};
    processMatch(s,match([part({puuid:"p",champion:"Veigar",win:false,assists:12})]),()=>undefined,never);
    expect(pl.collection.cards[0]).toMatchObject({tier:2,rankMarks:2,pendingBuilds:1});
    expect(addCapture(pl,"Ahri",6000).result).toBe("gift");
    expect(pl.collection.cards.map(c=>c.champ)).toEqual(["Veigar","Ahri"]);
    expect(pl.collection.cards[1]).toMatchObject({from:"capture",tier:1});
    expect(pl.collection.gifts).toEqual(["Ahri"]);
  });
  it("leaves unowned loans, ignored results and remakes out of rank gains", () => {
    const s=setup();
    const pl=s.players[0];
    for(const [id,champion,duration] of [["invalid","Lux",1900],["remake","Garen",200],["loan","Vex",1900]] as const) {
      if(id==="loan") s.theme={key:"big",createdAt:100,loans:{a:champion}};
      processMatch(s,{...match([part({puuid:"a", champion})]),duration,id},()=>undefined,never);
    }
    expect(s.matches).toHaveLength(2);
    expect(s.matches.every(m=>!m.tracked[0].cardRank)).toBe(true);
    expect(pl.collection!.cards).toHaveLength(1);
    expect(pl.collection!.cards[0].tier).toBe(1);
  });
});

describe("wild captures and fatigue panel", () => {
  it("sometimes captures a random champion instead of the one killed", () => {
    const s = setup();
    const m = match([part({ puuid: "a", champion: "Garen", kills: 1 }), part({ puuid: "z", champion: "Zed", teamId: 200 })]);
    // rnd 0: the kill captures, the wild roll hits (0 < 10 %), and the first other champion answers.
    processMatch(s, m, () => undefined, always, { kills: [{ t: 1, killer: "a", victim: "z", assisters: [] }], champions: ["Zed", "Teemo", "Lux"] });
    const cards = s.players[0].collection!.cards.map((c) => c.champ);
    expect(cards).toContain("Teemo");
    expect(cards).not.toContain("Zed");
    expect(s.matches[0].notes.some((n) => n.includes("Capture sauvage"))).toBe(true);
  });

  it("lists the tired champions with the games needed to rest", () => {
    const s = setup();
    const solo = (champion: string, start: number) =>
      processMatch(s, { ...match([part({ puuid: "a", champion, win: false, items: [] })]), id: `G${start}`, start }, () => undefined, never, { kills: [] });
    solo("Garen", 10_000);
    expect(fatigueList(s, s.players[0])).toEqual([]);
    addCapture(s.players[0], "Darius", 15_000);
    // One game on Garen: playing it again next is the 2nd out of 3.
    expect(fatigueList(s, s.players[0])).toEqual([{ champ: "Garen", games: 1, mult: FATIGUE.mult[1], restIn: 1 }]);
    solo("Darius", 20_000);
    expect(fatigueList(s, s.players[0]).map(f => f.champ)).toEqual(["Darius"]);
    expect(fatigueOf(s, s.players[0], "Garen").mult).toBe(1);
    expect(fatigueList(s, s.players[2])).toEqual([]);
  });
});

it("ne réserve que les champions indispensables à trois pools qui se recoupent", () => {
  const champs = ["Veigar", "Urgot", "Lux", "Garen"];
  const pools = Array.from({ length: 15 }, (_, i) => champs.filter((_, n) => (i + 1) & (1 << n)));
  const s = defaultState();
  // Compare to all legal lineups for every combination of three non-empty pools.
  for (const a of pools) for (const b of pools) for (const c of pools) {
    const lineups = a.flatMap(x => b.flatMap(y => c.map(z => new Set([x, y, z])))).filter(set => set.size === 3);
    if (!lineups.length) continue;
    const forced = champs.filter(champ => lineups.every(set => set.has(champ)));
    s.players = [a, b, c].map((pool, i) => ({ puuid: String(i), gameName: String(i), tagLine: "EUW", pool }));
    expect(reservedChampions(s, "collector").sort()).toEqual(forced.sort());
  }
});
