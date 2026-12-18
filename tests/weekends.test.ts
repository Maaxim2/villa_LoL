import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as action } from "../app/api/action/route";
import { GET as state } from "../app/api/state/route";
import { GET as live, POST as overlay } from "../app/api/live/route";
import { collectionOf, newCard } from "../lib/collection";
import { liveCapKey, liveKey, pendingCaptures, presetFor } from "../lib/collection-server";
import { liveMatch } from "../lib/live";
import { getKills, getMatch, getMatchIds } from "../lib/riot";
import { defaultState, loadState, saveState, type PublicState } from "../lib/state";
import { kvCommit } from "../lib/store";
import type { MatchSummary } from "../lib/types";

const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../lib/store", () => ({
  hasPersistentStore: true,
  kvGet: async (key: string) => structuredClone(storage.get(key)),
  kvSet: async (key: string, value: unknown) => storage.set(key, structuredClone(value)),
  kvCommit: vi.fn(async (entries: Record<string, unknown>, remove: string[]) => {
    for (const [k, v] of Object.entries(entries)) storage.set(k, structuredClone(v));
    for (const key of remove) storage.delete(key);
  }),
  kvLock: async (key: string) => {
    if (storage.has(key)) return false;
    storage.set(key, true);
    return true;
  },
  kvUnlock: async (key: string) => storage.delete(key),
}));
vi.mock("../lib/ddragon", async original => {
  const ids = ["Veigar", "Lux", "Zed"];
  const champs = ids.map(id => ({ id, name: id, range: 500, tags: [] }));
  return {
    ...await original<typeof import("../lib/ddragon")>(),
    getChampions: async () => ({ version: "test", champs }),
    ddArgs: async () => ["test", ids, champs],
  };
});
vi.mock("../lib/builds", () => ({ getBuilds: async () => ({ builds: [] }) }));
vi.mock("../lib/riot", async original => ({
  ...await original<typeof import("../lib/riot")>(),
  getMatch: vi.fn(), getMatchIds: vi.fn(), getKills: vi.fn(),
}));

const now = Date.UTC(2026, 11, 18, 19, 30, 0, 504);
const request = (body: object) => new NextRequest("http://localhost/api/action", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const post = (type: string, extra = {}) => action(request({ me: "a", type, weekendId: 1, ...extra }));
const read = (id?: number) => state(new NextRequest("http://localhost/api/state?me=a" + (id === undefined ? "" : "&weekend=" + id)));
const view = async (id?: number): Promise<PublicState> => {
  const response = await read(id);
  expect(response.status).toBe(200);
  return response.json();
};
const account = {
  puuid: "a", gameName: "Original", tagLine: "EUW", profileIcon: 10, pool: ["Veigar"], birthday: true,
  alts: [{ puuid: "alt", gameName: "Alt", tagLine: "FR" }],
};

beforeEach(async () => {
  storage.clear();
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_PASSWORD", "");
  vi.spyOn(Date, "now").mockReturnValue(now);
  // Old-format villa, with progression in each part of the game.
  const s = defaultState();
  s.config = { regional: "americas", startTime: now - 86400000, riotKey: "PRIVATE_KEY", keyUpdatedAt: now - 500 };
  s.players = [{ ...account, contract: { key: "PRIVATE_CONTRACT", createdAt: 1 },
    roulette: { key: "Veigar", createdAt: 1 }, rerolls: 2 }];
  Object.assign(collectionOf(s.players[0]), {
    xp: 1000, cards: [newCard("Veigar", "starter", 1)], gifts: ["Zed"], mvps: 1, pity: 19,
    eggs: ["dragon"], treasures: ["bottle"], eventsSeen: ["taverne"], tokens: { build: 1, impose: 1, mode: 1 },
  });
  s.collectionOn = true;
  s.activity = { key: "contracts", createdAt: 1 };
  s.draft = { createdAt: 1, picks: { a: { by: "b" } } };
  s.theme = { key: "mages", createdAt: 1 };
  s.mode = { by: "a", mode: "Défi", at: 1 };
  s.imposed = [{ by: "a", target: "b", champ: "Zed", id: "x", at: 1, reason: "token" }];
  s.mvpOrder = { by: "a", target: "b", matchId: "game" };
  s.mapModes = ["taverne"];
  s.teamMilestones = [15];
  s.processed = ["game"];
  s.ledger = [{ puuid: "a", at: now - 600000, matchId: "game", points: 2, label: "Roulette" }];
  s.matches = [{ id: "game", start: now - 600000, duration: 500, mode: "ARAM", mvp: "a",
    tracked: [{ puuid: "a", win: true, champion: "Veigar", k: 7, d: 2, a: 10, items: [3089] }], notes: ["Souvenir"] }];
  s.lastSync = now - 15000;
  s.lastSyncError = "PRIVATE_ERROR";
  await saveState(s);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("weekend lifecycle", () => {
  it("archives the full legacy villa and resets only progression, preserving Riot settings and registrations", async () => {
    const before = await view();
    expect(before.weekend).toEqual({ id: 1, name: "Week-end 1" });
    expect(before.players[0].contract).toBeDefined();
    expect((await post("setConfig", { name: "  LAN   hiver " })).status).toBe(200);
    const result = await post("restartWeekend", { name: "  Retour à la villa  " });
    expect(result.status).toBe(200);
    const fresh = await result.json();
    expect(fresh.weekend).toEqual({ id: 2, name: "Retour à la villa" });
    expect(fresh.archives).toEqual([{ id: 1, name: "LAN hiver", startTime: before.config.startTime, closedAt: now, games: 1, players: 1 }]);
    expect(fresh.leaderboard[0]).toMatchObject({ games: 0, wins: 0, elo: 800, cards: 0, mvps: 0 });
    expect(fresh.collectionOn).toBe(false);
    expect(fresh.trophies.every((t: { winner?: string }) => !t.winner)).toBe(true);
    expect(JSON.stringify(fresh)).not.toMatch(/PRIVATE_|Souvenir/);
    const raw = await loadState();
    expect(raw).toEqual({
      config: { regional: "americas", startTime: now, previousClosedAt: now, riotKey: "PRIVATE_KEY", keyUpdatedAt: now - 500 },
      players: [account], matches: [], processed: [], ledger: [], weekend: fresh.weekend, archives: fresh.archives,
    });
    const past = await view(1);
    expect(past.weekend).toEqual({ id: 1, name: "LAN hiver", closedAt: now });
    expect(past.leaderboard).toEqual(before.leaderboard);
    expect(past.trophies).toEqual(before.trophies);
    expect(past.matches).toEqual(before.matches);
    expect(past.ledger).toEqual(before.ledger);
    expect(past.players[0].collection).toEqual(before.players[0].collection);
    expect(past.archives).toEqual([]);
    expect(JSON.stringify(storage.get("villa:weekend:1"))).not.toContain("PRIVATE_");
    expect((await post("startCollection", { weekendId: 2 })).status).toBe(200);
    expect((await view()).players[0].collection?.cards[0].champ).toBe("Veigar");
    await post("findEgg", { weekendId: 2, egg: "dragon" });
    expect((await view()).leaderboard[0].elo).toBe(806);
    expect(await view(1)).toEqual(past);
  });

  it("freezes a closed weekend for all devices and starts again later without duplicating it", async () => {
    expect((await post("startWeekend")).status).toBe(409);
    expect((await post("closeWeekend")).status).toBe(200);
    const closed = await view();
    expect(closed.matches).toEqual((await view(1)).matches);
    expect(closed.players[0].contract).toBeUndefined();
    expect(closed.weekend.closedAt).toBe(now);
    for (const type of ["sync", "setConfig", "startCollection", "removePlayer", "findEgg", "closeWeekend", "restartWeekend"])
      expect((await post(type)).status).toBe(409);
    expect(getMatchIds).not.toHaveBeenCalled();
    expect((await overlay(request({ me: "a" }))).status).toBe(409);
    expect((await (await live(new NextRequest("http://localhost/api/live"))).json()).live).toEqual([]);
    expect(await view()).toEqual(closed);
    vi.mocked(Date.now).mockReturnValue(now + 300000);
    expect((await post("startWeekend")).status).toBe(200);
    const next = await view();
    expect(next.config.startTime).toBe(now + 300000);
    expect(next.weekend).toEqual({ id: 2, name: "Week-end 2" });
    expect(next.archives).toEqual(closed.archives);
    expect(next.matches).toEqual([]);
  });

  it("keeps all games and ledger entries, including records beyond the old feed and storage limits", async () => {
    const s = await loadState();
    s.matches = Array.from({ length: 205 }, (_, i) => ({ ...s.matches[0], id: String(i), start: now - 800000 + i }));
    s.ledger = s.matches.map(m => ({ ...s.ledger[0], matchId: m.id }));
    await saveState(s);
    await post("restartWeekend");
    const archive = await view(1);
    expect(archive.matches).toHaveLength(205);
    expect(archive.matches.at(-1)).toMatchObject({ id: "0", tracked: [{ points: 2 }] });
    expect(archive.ledger).toHaveLength(205);
    expect(archive.leaderboard[0].games).toBe(205);
    expect(archive.trophies.find(t => t.key === "butcher")?.value).toBe(7 * 205);
  });

  it("can reuse an older roster without importing its scores or its old settings", async () => {
    await post("restartWeekend");
    await post("removePlayer", { weekendId: 2, puuid: "a" });
    await post("setConfig", { weekendId: 2, regional: "asia" });
    expect((await post("restartWeekend", { weekendId: 2, rosterId: 99 })).status).toBe(400);
    expect((await view()).archives).toHaveLength(1);
    await post("restartWeekend", { weekendId: 2, rosterId: 1 });
    const fresh = await loadState();
    expect(fresh.config.regional).toBe("asia");
    expect(fresh.players).toEqual([account]);
    expect(fresh.matches).toEqual([]);
    expect((await view(2)).players).toEqual([]);
  });
});

describe("starter settings across weekends", () => {
  it("checks admin credentials, role values, the player and the current weekend before saving", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "admin");
    const set = (starterPreference: unknown, extra = {}) => post("setSpecial", {
      password: "admin", puuid: "a", starterPreference, ...extra,
    });
    const before = await loadState();
    expect((await set("TOP", { password: "" })).status).toBe(401);
    expect((await set("TOP", { puuid: "unknown" })).status).toBe(400);
    expect((await set("TOP", { weekendId: 2 })).status).toBe(409);
    for (const invalid of ["MID", "constructor", "__proto__", "", null, ["TOP"], 123]) {
      expect((await set(invalid, { birthday: false })).status).toBe(400);
    }
    expect(await loadState()).toEqual(before);
    expect((await set("MIDDLE")).status).toBe(200);
    expect((await loadState()).players[0]).toEqual({ ...before.players[0], starterPreference: "MIDDLE" });
    await post("closeWeekend", { password: "admin" });
    expect((await set("FREE")).status).toBe(409);
    expect((await view(1)).players[0].starterPreference).toBe("MIDDLE");
  });

  it("restores manual and free choices with their rosters, without replacing an existing draw", async () => {
    const initial = await loadState();
    initial.players[0].gameName = "Manounet";
    await saveState(initial);
    const set = (weekendId: number, starterPreference: string) =>
      post("setSpecial", { puuid: "a", weekendId, starterPreference });
    expect((await set(1, "UTILITY")).status).toBe(200);
    expect((await view()).players[0].starterRole).toBeUndefined(); // Fixed pool still takes priority.
    await post("restartWeekend");
    expect((await view()).players[0].starterPreference).toBe("UTILITY");
    await post("setSpecial", { weekendId: 2, puuid: "a", pool: [] });
    expect((await view()).players[0].starterRole).toBe("UTILITY");
    await post("startCollection", { weekendId: 2 });
    expect((await view()).players[0].collection?.starter).toBe("Lux");
    await set(2, "FREE");
    expect((await view()).players[0].collection?.starter).toBe("Lux");
    await post("closeWeekend", { weekendId: 2 });
    await post("startWeekend", { weekendId: 2 });
    expect((await view()).players[0].starterPreference).toBe("FREE");
    expect((await view()).players[0].starterRole).toBeUndefined();
    await set(3, "AUTO");
    expect((await view()).players[0].starterRole).toBe("TOP");
    expect((await loadState()).players[0].starterPreference).toBeUndefined();
    await post("restartWeekend", { weekendId: 3, rosterId: 1 });
    expect((await view()).players[0].starterPreference).toBe("UTILITY");
    await post("restartWeekend", { weekendId: 4, rosterId: 2 });
    expect((await view()).players[0].starterPreference).toBe("FREE");
    expect((await view()).players[0].starterRole).toBeUndefined();
    expect((await view(2)).players[0].collection?.starter).toBe("Lux");
  });
});

describe("archive deletion and isolation", () => {
  it("deletes only the confirmed archive and never resumes importing its games", async () => {
    await post("restartWeekend");
    await post("restartWeekend", { weekendId: 2 });
    await post("findEgg", { weekendId: 3, egg: "dragon" });
    const before = await loadState();
    const first = await view(1);
    const remove = (archiveId: number, closedAt?: number) => post("deleteArchive", { weekendId: 3, archiveId, closedAt });
    expect((await remove(3, now)).status).toBe(400);
    expect((await remove(2)).status).toBe(400);
    expect((await remove(2, now - 1)).status).toBe(400);
    expect((await remove(2, now)).status).toBe(200);
    expect((await read(2)).status).toBe(404);
    expect(storage.has("villa:weekend:2")).toBe(false);
    expect((await remove(2, now)).status).toBe(400);
    expect(await view(1)).toEqual(first);
    expect(await loadState()).toEqual({ ...before, archives: before.archives?.filter(a => a.id !== 2) });
    expect((await remove(1, now)).status).toBe(200);
    expect((await post("setConfig", { weekendId: 3, startTime: now - 1000 })).status).toBe(400);
    await post("restartWeekend", { weekendId: 3 });
    expect((await view()).weekend.id).toBe(4);
    expect((await view()).archives.map(a => a.id)).toEqual([3]);
  });

  it("can remove the most recently closed period before opening the next without keeping a hidden copy", async () => {
    await post("setConfig", { name: "À effacer" });
    await post("closeWeekend");
    expect((await post("deleteArchive", { archiveId: 1, closedAt: now })).status).toBe(200);
    expect((await read(1)).status).toBe(404);
    expect(JSON.stringify([...storage.values()])).not.toMatch(/À effacer|Souvenir|PRIVATE_CONTRACT/);
    const waiting = await view();
    expect(waiting.archives).toEqual([]);
    expect(waiting.matches).toEqual([]);
    expect(waiting.weekend.closedAt).toBe(now);
    expect((await post("findEgg", { egg: "dragon" })).status).toBe(409);
    await post("startWeekend");
    expect((await view()).weekend.id).toBe(2);
    expect((await loadState()).players).toEqual([account]);
    expect((await view()).archives).toEqual([]);
  });

  it("checks admin credentials, rejects stale phones and only commits one concurrent restart", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "pw");
    const before = await loadState();
    const external = request({ type: "restartWeekend", weekendId: 1, password: "pw" });
    external.headers.set("sec-fetch-site", "cross-site");
    expect((await action(external)).status).toBe(403);
    for (const type of ["closeWeekend", "restartWeekend", "startWeekend", "setConfig", "deleteArchive"])
      expect((await post(type)).status).toBe(401);
    expect(await loadState()).toEqual(before);
    expect((await post("restartWeekend", { password: "pw", weekendId: undefined })).status).toBe(409);
    const responses = await Promise.all([post("restartWeekend", { password: "pw" }), post("restartWeekend", { password: "pw" })]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await post("restartWeekend", { password: "pw" })).status).toBe(409);
    expect((await post("sync")).status).toBe(409);
    expect((await post("findEgg", { weekendId: undefined, egg: "dragon" })).status).toBe(409);
    expect((await post("deleteArchive", { weekendId: 2, archiveId: 1, closedAt: now })).status).toBe(401);
    expect((await view()).archives.map(a => a.id)).toEqual([1]);
    expect((await view()).leaderboard[0].elo).toBe(800);
    expect(getMatchIds).not.toHaveBeenCalled();
  });

  it("does not partially archive a villa if validation or the commit fails", async () => {
    const before = await loadState();
    for (const name of [" ", false, "x".repeat(49)]) expect((await post("restartWeekend", { name })).status).toBe(400);
    for (const startTime of ["wrong", -1, now]) expect((await post("setConfig", { startTime })).status).toBe(400);
    vi.mocked(kvCommit).mockRejectedValueOnce(new Error("PRIVATE_KEY"));
    const error = await post("restartWeekend");
    expect(error.status).toBe(503);
    expect(await error.text()).not.toContain("PRIVATE_KEY");
    expect((await read(1)).status).toBe(404);
    expect(await loadState()).toEqual(before);
    expect((await post("closeWeekend")).status).toBe(200);
    vi.mocked(kvCommit).mockRejectedValueOnce(new Error("Stockage indisponible"));
    expect((await post("deleteArchive", { archiveId: 1, closedAt: now })).ok).toBe(false);
    expect((await view(1)).matches[0].id).toBe("game");
  });

  it("isolates late overlay events and ignores Riot games just before the new millisecond boundary", async () => {
    const previous = { start: now - 1, champion: "Veigar", gameTime: 500, rolls: [{ captured: true, victim: "Zed" }] };
    storage.set(liveKey("a"), { at: now, puuid: "a" });
    storage.set(liveCapKey("a"), [previous]);
    await post("restartWeekend");
    expect(storage.has(liveKey("a"))).toBe(false);
    expect(storage.has(liveCapKey("a"))).toBe(false);
    // An overlay request that started before the close finishes after the next draw.
    storage.set(liveCapKey("a"), [{ ...previous, start: now + 10 }]);
    storage.set(liveKey("a"), { at: now, puuid: "a" });
    await post("startCollection", { weekendId: 2 });
    expect(await pendingCaptures(await loadState(), "a")).toEqual([]);
    expect(await presetFor("a", "Veigar", now, 2)).toBeUndefined();
    expect((await (await live(new NextRequest("http://localhost/api/live?me=a"))).json()).live).toEqual([]);
    vi.mocked(getMatchIds).mockResolvedValue(["previous"]);
    vi.mocked(getMatch).mockResolvedValue({ id: "previous", start: now - 1 } as MatchSummary);
    expect((await post("sync", { weekendId: 2 })).status).toBe(200);
    expect(getMatchIds).toHaveBeenCalledWith("americas", "alt", now, "PRIVATE_KEY");
    expect(getKills).not.toHaveBeenCalled();
    expect((await view()).matches).toEqual([]);
    expect((await loadState()).processed).toEqual([]);
  });

  it("counts the first new game exactly once and leaves the archive intact", async () => {
    await post("restartWeekend");
    const previous = await view(1);
    const data = {
      activePlayer: { riotId: "Alt#FR" }, gameData: { gameTime: 700 },
      allPlayers: [{ riotId: "Alt#FR", championName: "Veigar", team: "ORDER",
        scores: { kills: 0, deaths: 0, assists: 0, creepScore: 90, wardScore: 1 } }],
    };
    await post("startCollection", { weekendId: 2 });
    vi.mocked(Date.now).mockReturnValue(now + 700000);
    expect((await overlay(request({ me: "a", data }))).status).toBe(200);
    expect(storage.has(liveKey("a", 2))).toBe(true);
    vi.mocked(getMatchIds).mockResolvedValue(["new"]);
    vi.mocked(getMatch).mockResolvedValue({ ...liveMatch(data, "alt")!.m, id: "new", start: now });
    vi.mocked(getKills).mockResolvedValue([]);
    await post("sync", { weekendId: 2 });
    await post("sync", { weekendId: 2 });
    const running = await view();
    expect(running.matches.map(m => m.id)).toEqual(["new"]);
    expect(running.leaderboard[0].elo).toBeGreaterThan(800);
    expect(getMatch).toHaveBeenCalledTimes(1);
    expect(await view(1)).toEqual(previous);
  });
});
