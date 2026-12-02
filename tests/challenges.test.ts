import { describe, expect, it } from "vitest";
import { bingoDef, bingoScore, contractDef, newBingo, poolContracts, processMatch, rouletteDraw, totals, POINTS } from "../lib/challenges";
import { defaultState } from "../lib/state";
import type { ChampInfo, MatchSummary, PartSummary, State } from "../lib/types";

const base: PartSummary = {
  puuid: "", name: "", champion: "Garen", teamId: 100, win: true, kills: 3, deaths: 3, assists: 3,
  cs: 150, gold: 10000, damage: 15000, damageTaken: 20000, heal: 0, vision: 20, wardsKilled: 0,
  pinks: 1, firstBlood: false, doubles: 0, triples: 0, quadras: 0, pentas: 0, turrets: 0, dragons: 0,
  barons: 0, ccTime: 10, soloKills: 0, steals: 0, killParticipation: 0.4, position: "TOP",
};
const part = (o: Partial<PartSummary>): PartSummary => ({ ...base, ...o });

const champs: ChampInfo[] = [
  { id: "Teemo", name: "Teemo", tags: ["Marksman"], range: 500 },
  { id: "Veigar", name: "Veigar", tags: ["Mage"], range: 525 },
  { id: "Garen", name: "Garen", tags: ["Fighter"], range: 175 },
];
const info = (c: string) => champs.find((x) => x.id.toLowerCase() === c.toLowerCase());

function setup(): State {
  const s = defaultState();
  s.config.startTime = 1000;
  s.players = ["a", "b", "c"].map((p) => ({ puuid: p, gameName: p.toUpperCase(), tagLine: "EUW", bingo: [] }));
  return s;
}

function match(id: string, parts: PartSummary[], start = 5000): MatchSummary {
  return {
    id, start, duration: 30 * 60, queueId: 400, mode: "CLASSIC", participants: parts,
    teams: [
      { teamId: 100, win: parts.find((p) => p.teamId === 100)?.win ?? false, barons: 1, dragons: 3, kills: 20 },
      { teamId: 200, win: !(parts.find((p) => p.teamId === 100)?.win ?? false), barons: 0, dragons: 1, kills: 10 },
    ],
  };
}

const pts = (s: State, p: string) => totals(s).find((t) => t.puuid === p)!.points;

describe("processMatch", () => {
  it("counts games on a linked account for the main player", () => {
    const s = setup();
    s.players[0].alts = [{ puuid: "a-smurf", gameName: "Smurf", tagLine: "EUW" }];
    processMatch(s, match("alt1", [
      part({ puuid: "a-smurf", profileIcon: 7 }),
      part({ puuid: "b", profileIcon: 42 }),
    ]), info, () => 0);
    expect(s.matches[0].tracked.map((t) => t.puuid).sort()).toEqual(["a", "b"]);
    expect(pts(s, "a")).toBeGreaterThanOrEqual(POINTS.win);
    expect(s.players[0].profileIcon).toBeUndefined(); // smurf icon not used
    expect(s.players[1].profileIcon).toBe(42);
  });

  it("awards win, MVP and assigns boulet + gage", () => {
    const s = setup();
    processMatch(s, match("m1", [
      part({ puuid: "a", kills: 12, deaths: 1, damage: 30000 }),
      part({ puuid: "b", kills: 0, deaths: 9, damage: 5000 }),
      part({ puuid: "x", teamId: 200, win: false }),
    ]), info, () => 0);
    expect(s.matches[0].mvp).toBe("a");
    expect(s.matches[0].boulet).toBe("b");
    expect(s.matches[0].gage).toBeTruthy();
    expect(pts(s, "a")).toBe(POINTS.win + POINTS.mvp);
    expect(pts(s, "b")).toBe(POINTS.win);
    expect(s.boss.wins).toBe(1);
    expect(s.boss.barons).toBe(1);
  });

  it("ignores games before start, remakes and duplicates", () => {
    const s = setup();
    processMatch(s, match("old", [part({ puuid: "a" })], 10), info);
    const remake = match("rmk", [part({ puuid: "a" })]);
    remake.duration = 200;
    processMatch(s, remake, info);
    const m = match("m1", [part({ puuid: "a" })]);
    processMatch(s, m, info);
    processMatch(s, m, info);
    expect(s.matches).toHaveLength(1);
    expect(pts(s, "a")).toBe(POINTS.win);
  });

  it("resolves roulette and secret contract", () => {
    const s = setup();
    s.players[0].roulette = { key: "Teemo", createdAt: 4000 };
    s.players[0].contract = { key: "survivor", createdAt: 4000 };
    s.players[1].roulette = { key: "Veigar", createdAt: 4000 };
    processMatch(s, match("m1", [
      part({ puuid: "a", champion: "Teemo", deaths: 1 }),
      part({ puuid: "b", champion: "Garen", win: true }),
    ]), info);
    expect(s.players[0].roulette).toBeUndefined();
    expect(s.players[0].contract).toBeUndefined();
    expect(s.players[1].roulette).toBeUndefined();
    const aLabels = s.ledger.filter((e) => e.puuid === "a").map((e) => e.label);
    expect(aLabels.some((l) => l.startsWith("Roulette : Teemo joué"))).toBe(true);
    expect(aLabels.some((l) => l.startsWith("Roulette : victoire"))).toBe(true);
    expect(aLabels.some((l) => l.startsWith("Contrat"))).toBe(true);
    expect(s.ledger.some((e) => e.puuid === "b" && e.label.startsWith("Roulette"))).toBe(false);
  });

  it("does not resolve challenges created after the game started", () => {
    const s = setup();
    s.players[0].roulette = { key: "Teemo", createdAt: 9999 };
    processMatch(s, match("m1", [part({ puuid: "a", champion: "Teemo" })]), info);
    expect(s.players[0].roulette).toBeDefined();
  });

  it("resolves bets and themes for group games only", () => {
    const s = setup();
    s.bet = { id: "1", category: "kills", createdAt: 0, predictions: { a: "b", b: "a", c: "b" } };
    s.theme = { key: "yordles", createdAt: 0 };
    // Solo game: nothing resolved
    processMatch(s, match("solo", [part({ puuid: "a" })]), info);
    expect(s.bet).toBeDefined();
    processMatch(s, match("m2", [
      part({ puuid: "a", champion: "Teemo", kills: 2 }),
      part({ puuid: "b", champion: "Veigar", kills: 8 }),
    ]), info);
    expect(s.bet).toBeUndefined();
    expect(s.theme).toBeUndefined();
    const betWinners = s.ledger.filter((e) => e.label.startsWith("Pari")).map((e) => e.puuid).sort();
    expect(betWinners).toEqual(["a", "c"]);
    expect(s.ledger.filter((e) => e.label.startsWith("Thème")).map((e) => e.puuid).sort()).toEqual(["a", "b"]);
  });

  it("fails a theme when one player breaks it", () => {
    const s = setup();
    s.theme = { key: "yordles", createdAt: 0 };
    processMatch(s, match("m", [part({ puuid: "a", champion: "Teemo" }), part({ puuid: "b", champion: "Garen" })]), info);
    expect(s.ledger.some((e) => e.label.startsWith("Thème"))).toBe(false);
    expect(s.matches[0].notes.some((n) => n.includes("pas respecté"))).toBe(true);
  });

  it("ticks bingo cells and scores lines", () => {
    const s = setup();
    s.players[0].bingo = ["deathless", "kills10", "win", "firstBlood", ...Array(12).fill("baron")].map((key) => ({ key }));
    processMatch(s, match("m", [part({ puuid: "a", deaths: 0, kills: 11, firstBlood: true })]), info);
    const b = bingoScore(s.players[0].bingo);
    expect(b.count).toBe(4);
    expect(b.lines).toBe(1);
    expect(b.points).toBe(4 * POINTS.bingoCell + POINTS.bingoLine);
  });
});

describe("fixed champion pool", () => {
  const pool = ["Veigar", "Urgot"];

  it("draws roulette, contracts and bingo only from the pool", () => {
    for (let i = 0; i < 20; i++) {
      const r = rouletteDraw(["Teemo", "Garen"], pool);
      expect(pool).toContain(r.key);
      expect(r.role).toBeTruthy();
    }
    expect(poolContracts(pool).every((c) => /^(Veigar|Urgot) : /.test(c.label))).toBe(true);
    const grid = newBingo(Math.random, pool);
    expect(grid).toHaveLength(16);
    expect(grid.every((c) => /^(Veigar|Urgot) : /.test(bingoDef(c.key)!.label))).toBe(true);
  });

  it("checks champion and role for the pool roulette, and champion for contracts", () => {
    const s = setup();
    s.players[0].pool = pool;
    s.players[0].roulette = { key: "Urgot", role: "TOP", createdAt: 0 };
    s.players[0].contract = { key: "sig:Urgot:towers", createdAt: 0 };
    processMatch(s, match("p1", [part({ puuid: "a", champion: "Urgot", position: "TOP", turrets: 2 })]), info);
    expect(pts(s, "a")).toBe(POINTS.win + POINTS.roulettePlayed + POINTS.rouletteWin + POINTS.contract);

    s.players[0].roulette = { key: "Urgot", role: "TOP", createdAt: 0 };
    s.players[0].contract = { key: "sig:Veigar:nuke", createdAt: 0 };
    processMatch(s, match("p2", [part({ puuid: "a", champion: "Urgot", position: "MIDDLE", damage: 40000 })]), info);
    expect(pts(s, "a")).toBe(2 * POINTS.win + POINTS.roulettePlayed + POINTS.rouletteWin + POINTS.contract);
    expect(contractDef("sig:Veigar:nuke")!.label).toContain("Veigar");
  });

  it("exempts pool players from themes when they play one of their champions", () => {
    const s = setup();
    s.players[0].pool = pool;
    s.theme = { key: "mages", createdAt: 0 };
    processMatch(s, match("t1", [
      part({ puuid: "a", champion: "Urgot" }),
      part({ puuid: "b", champion: "Veigar" }),
    ]), info, () => 0);
    expect(s.matches[0].notes.some((n) => n.includes("✅"))).toBe(true);
  });
});

describe("theme classes", () => {
  it("uses only the main Data Dragon class", async () => {
    const { THEMES } = await import("../lib/challenges");
    const data: ChampInfo[] = [
      { id: "Varus", name: "Varus", tags: ["Marksman", "Mage"], range: 575 },
      { id: "Lux", name: "Lux", tags: ["Mage", "Support"], range: 550 },
    ];
    const look = (c: string) => data.find((x) => x.id === c);
    expect(THEMES.mages.test(["Varus"], look)).toBe(false);
    expect(THEMES.mages.test(["Lux"], look)).toBe(true);
    expect(THEMES.marksmen.test(["Varus"], look)).toBe(true);
  });
});

describe("hand-picked themes", () => {
  it("checks yordles, global ults, bumps and big bodies by id", async () => {
    const { THEMES } = await import("../lib/challenges");
    const none = () => undefined;
    expect(THEMES.yordles.test(["Smolder"], none)).toBe(false);
    expect(THEMES.yordles.test(["Teemo", "veigar"], none)).toBe(true);
    expect(THEMES.avengers.test(["Ashe", "Shen", "Soraka", "Karthus", "Jinx"], none)).toBe(true);
    expect(THEMES.avengers.test(["Ashe", "Lux"], none)).toBe(false);
    expect(THEMES.bump.test(["MonkeyKing", "Yasuo", "Urgot"], none)).toBe(true);
    expect(THEMES.big.test(["Chogath", "Gragas", "Urgot"], none)).toBe(true);
    expect(THEMES.big.test(["Teemo"], none)).toBe(false);
  });
});

describe("weekend extras", () => {
  it("mirror compo needs one shared region", async () => {
    const { THEMES } = await import("../lib/challenges");
    const none = () => undefined;
    expect(THEMES.mirror.test(["Garen", "Lux", "Vayne"], none)).toBe(true);
    expect(THEMES.mirror.test(["Garen", "Darius"], none)).toBe(false);
    expect(THEMES.avengers.test(["TwistedFate", "Pantheon"], none)).toBe(true);
  });

  it("reverse draft never picks for a fixed-pool player but lets them pick", async () => {
    const { drawDraft } = await import("../lib/challenges");
    const players = [{ puuid: "a" }, { puuid: "b" }, { puuid: "c" }, { puuid: "d" }, { puuid: "p", pool: ["Veigar", "Urgot"] }];
    for (let i = 0; i < 50; i++) {
      const d = drawDraft(players);
      expect(Object.keys(d).sort()).toEqual(["a", "b", "c", "d"]);
      expect(Object.values(d)).toContain("p");
      for (const [t, by] of Object.entries(d)) expect(by).not.toBe(t);
      expect(new Set(Object.values(d)).size).toBe(4);
    }
  });

  it("scores the reverse draft pick", () => {
    const s = setup();
    s.draft = { createdAt: 2000, picks: { a: { by: "b", champ: "Teemo", at: 2000 }, b: { by: "a" } } };
    processMatch(s, match("d1", [part({ puuid: "a", champion: "Teemo", win: false }), part({ puuid: "b", win: false })]), info, () => 0);
    expect(pts(s, "a")).toBe(POINTS.draft + 0 + (s.matches[0].mvp === "a" ? POINTS.mvp : 0));
    expect(s.draft?.picks.a).toBeUndefined();
    expect(s.draft?.picks.b).toBeDefined(); // b had no champion picked yet
  });

  it("crowns the best KDA, then scores the imposed champion next game", () => {
    const s = setup();
    processMatch(s, match("k1", [part({ puuid: "a", kills: 10, deaths: 1 }), part({ puuid: "b", kills: 1, deaths: 8 })]), info, () => 0);
    expect(s.king?.puuid).toBe("a");
    s.king = { ...s.king!, target: "b", champ: "Teemo", at: 6000 };
    processMatch(s, match("k2", [part({ puuid: "a", kills: 1, deaths: 5 }), part({ puuid: "b", champion: "Teemo", kills: 9, deaths: 0 })], 7000), info, () => 0);
    expect(s.ledger.some((e) => e.puuid === "b" && e.points === POINTS.king)).toBe(true);
    expect(s.king?.puuid).toBe("b"); // new king crowned
    expect(s.king?.target).toBeUndefined();
  });
});

describe("chest re-rolls and pre-game draw", () => {
  it("earns a re-roll for MVP, roulette won and contract done, capped", () => {
    const s = setup();
    s.players[0].roulette = { key: "Garen", createdAt: 2000 };
    processMatch(s, match("r1", [
      part({ puuid: "a", kills: 12, deaths: 1, damage: 30000 }),
      part({ puuid: "b", kills: 0, deaths: 9, damage: 5000 }),
    ]), info, () => 0);
    // MVP + won with the roulette champion
    expect(s.players[0].rerolls).toBe(2);
    expect(s.players[1].rerolls).toBeUndefined();
    s.players[0].rerolls = 3;
    processMatch(s, match("r2", [
      part({ puuid: "a", kills: 12, deaths: 1, damage: 30000 }),
      part({ puuid: "b", kills: 0, deaths: 9, damage: 5000 }),
    ], 6000), info, () => 0);
    expect(s.players[0].rerolls).toBe(3);
  });

  it("clears the pre-game draw once a game is played after it", () => {
    const s = setup();
    s.activity = { key: "theme", createdAt: 7000 };
    processMatch(s, match("before", [part({ puuid: "a" })], 6000), info);
    expect(s.activity).toBeDefined();
    processMatch(s, match("after", [part({ puuid: "a" })], 8000), info);
    expect(s.activity).toBeUndefined();
  });

  it("keeps the pentas of a game for the cinematic", () => {
    const s = setup();
    processMatch(s, match("p1", [part({ puuid: "a", pentas: 1 })]), info);
    expect(s.matches[0].tracked[0].pentas).toBe(1);
  });
});
