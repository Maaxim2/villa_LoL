import { describe, expect, it } from "vitest";
import { drawReward, LOOT_PITY, openChest, rollChest, rollGame, TITLES } from "../lib/loot";
import { processMatch, contractDef } from "../lib/challenges";
import { defaultState } from "../lib/state";
import type { MatchSummary, PartSummary, Player } from "../lib/types";

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const never = () => 0.99;
const player = (): Player => ({ puuid: "a", gameName: "A", tagLine: "EUW", bingo: [] });
const multi = { kills: 0, doubles: 0, triples: 0, quadras: 0, pentas: 0 };

describe("rollChest", () => {
  it("uses 1% / 3% / 10% bands", () => {
    expect(rollChest(1, () => 0.005)).toBe("legendaire");
    expect(rollChest(1, () => 0.02)).toBe("grand");
    expect(rollChest(1, () => 0.1)).toBe("petit");
    expect(rollChest(1, () => 0.14)).toBeUndefined();
  });
  it("scales with the multikill multiplier", () => {
    expect(rollChest(3, () => 0.4)).toBe("petit");
  });
});

describe("rollGame", () => {
  it("guarantees a small chest after the pity streak, carried between games", () => {
    const a = rollGame({ ...multi, kills: 6 }, 0, never);
    expect(a).toEqual({ chests: [], pity: 6 });
    const b = rollGame({ ...multi, kills: 5 }, a.pity, never);
    expect(b.chests).toEqual(["petit"]);
    expect(b.pity).toBe(5 + 6 - LOOT_PITY);
  });
  it("gives a legendary per pentakill and caps chests per game", () => {
    expect(rollGame({ ...multi, pentas: 1 }, 0, never).chests).toEqual(["legendaire"]);
    expect(rollGame({ ...multi, kills: 20 }, 0, () => 0).chests).toHaveLength(5);
  });
  it("adds a boosted roll per multikill", () => {
    // 0.2 misses a normal roll but hits a quadra roll (x4 -> 56%).
    expect(rollGame({ ...multi, quadras: 1 }, 0, () => 0.2).chests).toEqual(["petit"]);
  });
});

describe("openChest", () => {
  it("applies points, titles and caps re-rolls", () => {
    const s = defaultState();
    const pl = player();
    s.players = [pl];
    pl.loot = { pity: 0, chests: [{ id: "c1", tier: "legendaire", matchId: "m", at: 0 }, { id: "c2", tier: "petit", matchId: "m", at: 0 }] };
    const r = openChest(s, pl, "c1", 3, seq(0.9, 0));
    expect(r.kind).toBe("title");
    expect(pl.loot.title).toBe(TITLES.legendaire[0]);
    pl.rerolls = 3;
    // 0.4 * 105 = 42 -> reroll band of the small table, turned into points when full.
    const r2 = openChest(s, pl, "c2", 3, () => 0.4);
    expect(r2.kind).toBe("points");
    expect(pl.rerolls).toBe(3);
    expect(s.ledger.at(-1)!.points).toBe(2);
    expect(pl.loot.chests).toHaveLength(0);
    expect(() => openChest(s, pl, "c2", 3)).toThrow();
  });
  it("falls back to points when every title of a tier is owned", () => {
    const pl = player();
    pl.loot = { pity: 0, chests: [], titles: [...TITLES.legendaire] };
    expect(drawReward("legendaire", pl, () => 0.99).kind).toBe("points");
  });
});

describe("processMatch loot", () => {
  const base: PartSummary = {
    puuid: "a", name: "", champion: "Garen", teamId: 100, win: true, kills: 3, deaths: 3, assists: 3,
    cs: 150, gold: 10000, damage: 15000, damageTaken: 20000, heal: 0, vision: 20, wardsKilled: 0,
    pinks: 1, firstBlood: false, doubles: 0, triples: 0, quadras: 0, pentas: 1, turrets: 0, dragons: 0,
    barons: 0, ccTime: 10, soloKills: 0, steals: 0, killParticipation: 0.4, position: "TOP",
  };
  const m: MatchSummary = { id: "EUW_1", start: 5000, duration: 1800, queueId: 400, mode: "CLASSIC", participants: [base], teams: [{ teamId: 100, win: true, barons: 0, dragons: 0, kills: 3 }] };

  it("drops chests and uses a contract joker", () => {
    const s = defaultState();
    s.config.startTime = 0;
    const pl = player();
    pl.contract = { key: "pinks", createdAt: 0 };
    expect(contractDef("pinks")!.test(base, m)).toBe(false);
    pl.loot = { pity: 0, chests: [], shields: 1 };
    s.players = [pl];
    processMatch(s, m, () => undefined, never);
    expect(pl.loot.chests.map((c) => c.tier)).toEqual(["legendaire"]);
    expect(s.matches[0].notes.some((n) => n.includes("1 coffre légendaire"))).toBe(true);
    expect(pl.loot.shields).toBe(0);
    expect(s.ledger.some((e) => e.label.startsWith("Contrat"))).toBe(true);
  });

  it("clears maluses once the target has played", () => {
    const s = defaultState();
    s.config.startTime = 0;
    s.players = [player()];
    s.maluses = [{ id: "x", from: "b", to: "a", text: "Pas de Flash", at: 1000 }, { id: "y", from: "b", to: "a", text: "plus tard", at: 9000 }];
    processMatch(s, m, () => undefined, never);
    expect(s.maluses.map((x) => x.id)).toEqual(["y"]);
  });
});
