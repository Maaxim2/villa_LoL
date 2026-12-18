import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/action/route";
import { collectionOf } from "../lib/collection";
import { EGG_IDS, findEgg, findTreasure, TREASURE_REWARDS } from "../lib/eggs";
import { xpForElo } from "../lib/elo";
import { defaultState, publicView } from "../lib/state";
import { kvGet, kvLock, kvSet, kvUnlock } from "../lib/store";
import { TREASURE_IDS, TREASURE_SITES, type TreasureId } from "../lib/treasures";
import type { Player, State } from "../lib/types";

vi.mock("../lib/store", () => ({
  kvGet: vi.fn(), kvSet: vi.fn(), kvLock: vi.fn(async () => true), kvUnlock: vi.fn(), hasPersistentStore: false,
}));
vi.mock("../lib/ddragon", async original => ({
  ...await original<typeof import("../lib/ddragon")>(), ddArgs: async () => ["test", [], []],
}));

const player = (id = "A"): Player => ({ puuid: id, gameName: id, tagLine: "EUW" });
const at = (id: TreasureId) => ({ ...TREASURE_SITES[id], night: true });
const answers: Partial<Record<TreasureId, string>> = {
  wreck: "anchor-star-compass", bell: "low-high-mid", clock: "5", ember: "3",
};
const collect = (p: Player, id: TreasureId) => findTreasure(p, id, at(id), answers[id]);

describe("3D treasures", () => {
  it("keeps Atlas milestones independent and credits each person once, including after a reload", () => {
    const s = defaultState();
    const a = player(), b = player("B");
    s.players = [a, b];
    EGG_IDS.forEach(id => findEgg(a, id));
    const before = structuredClone(a.collection!);
    expect(publicView(s).players[0].collection?.treasures).toEqual([]);
    const receipts = TREASURE_IDS.map(id => collect(a, id));
    expect(receipts[3]).toMatchObject({ status: "found", build: 1 });
    expect(receipts[7]).toMatchObject({ status: "found", mode: 1 });
    expect(a.collection?.eggs).toEqual(before.eggs);
    expect(a.collection?.xp).toBe(before.xp + 8 * TREASURE_REWARDS.xp);
    // At 900 Elo there is also a regular plan, on top of both hunts.
    expect(a.collection?.tokens).toEqual({ build: 3, mode: 2, impose: 0 });
    const saved: State = JSON.parse(JSON.stringify(s));
    for (const id of TREASURE_IDS) expect(collect(saved.players[0], id)).toEqual({ status: "already" });
    expect(saved.players[0].collection).toEqual(a.collection);
    expect(collect(b, "bottle").status).toBe("found");
    expect(b.collection?.xp).toBe(30);
    const view = publicView(s, b.puuid);
    expect(view.players[0].collection?.treasures).toEqual(TREASURE_IDS);
    expect(view.trophies.find(t => t.key === "explorer")).toMatchObject({ winner: "A", value: 18 });
  });

  it("rejects unknown, remote, wrong-floor and malformed visits before awarding anything", () => {
    const p = player(), visit = at("vial");
    for (const id of ["baron", ["bottle"], "__proto__", null]) {
      expect(() => findTreasure(p, id, visit, "")).toThrow("Trésor inconnu");
    }
    for (const other of [undefined, {...visit, y: 6}, {...visit, x: NaN}, {...visit, z: 31}, {...visit, area: "ionia"}]) {
      expect(() => findTreasure(p, "vial", other, "")).toThrow();
    }
    expect(p.collection).toBeUndefined();
  });

  it("requires the letter, correct combinations, and night at the summit without penalising retries", () => {
    const p = player();
    expect(collect(p, "wreck").status).toBe("locked");
    expect(findTreasure(p, "star", {...at("star"), night: false}, "").status).toBe("daylight");
    expect(p.collection).toBeUndefined();
    collect(p, "bottle");
    for (const id of ["wreck", "bell", "clock", "ember"] as const) {
      const before = structuredClone(p.collection);
      for (const answer of [undefined, "wrong", [answers[id]]]) {
        expect(findTreasure(p, id, at(id), answer)).toEqual({ status: "incorrect" });
      }
      expect(p.collection).toEqual(before);
      expect(collect(p, id).status).toBe("found");
    }
    expect(collect(p, "star").status).toBe("found");
  });

  it("reports all rewards when a journal milestone coincides with a rank promotion", () => {
    const p = player();
    const c = collectionOf(p);
    c.xp = xpForElo(1395);
    c.treasures = ["bottle", "bell", "duck"];
    expect(collect(p, "star")).toEqual({ status: "found", rank: "Or", build: 2, impose: 1, mode: 0, xp: 30 });
  });

  it("persists only confirmed gains via the locked action route and queues a crossed stop before collection starts", async () => {
    const s = defaultState();
    s.players = [player()];
    collectionOf(s.players[0]).xp = xpForElo(894);
    vi.mocked(kvGet).mockResolvedValue(s);
    const request = (extra: object) => POST(new NextRequest("http://localhost/api/action", {
      method: "POST", body: JSON.stringify({ type: "findTreasure", treasure: "bottle", visit: at("bottle"), ...extra }),
    }));
    expect((await request({})).status).toBe(400);
    expect((await request({ me: "A", treasure: "nope" })).status).toBe(400);
    const miss = await request({ me: "A", treasure: "clock", visit: at("clock"), answer: "11" });
    expect((await miss.json()).treasureResult).toEqual({ status: "incorrect" });
    expect(kvSet).not.toHaveBeenCalled();
    const ok = await request({ me: "A", xp: 100000, mode: 22 });
    const result = await ok.json();
    expect(result.treasureResult).toMatchObject({ status: "found", xp: 30, build: 1, mode: 0 });
    expect(result.players[0].collection).toMatchObject({ elo: 900, treasures: ["bottle"] });
    expect(result.mode).toBeUndefined();
    expect(result.players[0].collection.pendingSpots).toEqual(["taverne"]);
    expect(kvSet).toHaveBeenCalledWith("villa:state", s);
    const again = await request({ me: "A" });
    expect((await again.json()).treasureResult).toEqual({ status: "already" });
    expect(kvSet).toHaveBeenCalledTimes(1);
    expect(kvLock).toHaveBeenCalledTimes(5);
    expect(kvUnlock).toHaveBeenCalledTimes(5);
  });
});
