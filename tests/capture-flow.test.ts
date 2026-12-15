import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as live } from "../app/api/live/route";
import { POST as action } from "../app/api/action/route";
import { GET as state } from "../app/api/state/route";
import { CAPTURE, collectionOf, newCard } from "../lib/collection";
import { liveGames } from "../lib/collection-server";
import { liveMatch, type LiveData } from "../lib/live";
import { getKills, getMatch, getMatchIds } from "../lib/riot";
import { defaultState, loadState, saveState } from "../lib/state";

// Use the real route handlers and serialized state. Only external services and storage are faked.
const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../lib/store", () => ({
  hasPersistentStore: true,
  kvGet: async (key: string) => structuredClone(storage.get(key)),
  kvSet: async (key: string, value: unknown) => { storage.set(key, structuredClone(value)); },
  kvLock: async (key: string) => {
    if (storage.has(key)) return false;
    storage.set(key, true);
    return true;
  },
  kvUnlock: async (key: string) => storage.delete(key),
}));
vi.mock("../lib/riot", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/riot")>(),
  getMatchIds: vi.fn(), getMatch: vi.fn(), getKills: vi.fn(),
}));
vi.mock("../lib/builds", () => ({ getBuilds: async () => ({ builds: [{ id: "one", items: [1,2,3] }] }) }));
vi.mock("../lib/ddragon", async importOriginal => {
  const ids = ["Veigar", "Lux", "Zed", "Garen", "Kaisa"];
  const champs = ids.map(id => ({ id, name: id, tags: [], range: 500 }));
  return {
    ...await importOriginal<typeof import("../lib/ddragon")>(),
    getChampions: async () => ({ version: "test", champs }),
    ddArgs: async () => ["test", ids, champs],
  };
});

const request = (body: object) => new NextRequest("http://localhost/api", { method:"POST", body:JSON.stringify(body) });
const post = (type: string, extra = {}) => action(request({ me:"p", type, ...extra }));
const gift = (champ: string, target = "a") => post("giftCard", { champ, target });
const data: LiveData = {
  activePlayer: { riotId:"PaloufAlt#EUW" },
  allPlayers: [
    { riotId:"PaloufAlt#EUW", championName:"Veigar", team:"ORDER", scores:{kills:0,deaths:0,assists:1,creepScore:10,wardScore:1} },
    { riotId:"Enemy#EUW", championName:"Zed", team:"CHAOS", scores:{kills:0,deaths:1,assists:0,creepScore:10,wardScore:1} },
  ],
  gameData: { gameTime: 1200 },
  events: { Events: [{ EventName:"ChampionKill", EventTime:500.5, VictimName:"Enemy", KillerName:"Friend", Assisters:["PaloufAlt"] }] },
};

beforeEach(async () => {
  storage.clear();
  vi.spyOn(Math, "random").mockReturnValue(.99);
  const s = defaultState();
  s.config.startTime = 0;
  s.config.riotKey = "test";
  s.collectionOn = true;
  s.players = [
    {puuid:"p",gameName:"LePalouf",tagLine:"EUW",pool:["Veigar"],profileIcon:1,alts:[{puuid:"alt",gameName:"PaloufAlt",tagLine:"EUW"}]},
    {puuid:"a",gameName:"Ally",tagLine:"EUW",profileIcon:1},
    {puuid:"b",gameName:"Other",tagLine:"EUW",profileIcon:1,pool:["Garen"]},
  ];
  collectionOf(s.players[0]).pity = CAPTURE.pity - 1;
  collectionOf(s.players[0]).cards.push(newCard("Veigar","starter",0));
  collectionOf(s.players[1]).cards.push(newCard("Lux","starter",0));
  await saveState(s);
  const {m} = liveMatch(data, "alt")!;
  vi.mocked(getMatchIds).mockImplementation(async (_,id) => id === "alt" ? ["EUW1_1"] : []);
  vi.mocked(getMatch).mockResolvedValue({...m, id:"EUW1_1", start:Date.now()-1_200_000});
  vi.mocked(getKills).mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("overlay → Synchro → gift", () => {
  it("counts a collector's one assist only once even if Riot's clock is offset", async () => {
    const s = await loadState();
    delete s.players[0].pool;
    await saveState(s);
    const first = await (await live(request({me:"p",data}))).json();
    expect(first.collection.gift).toBe(false);
    expect(first.captures[0].champ).toBe("Zed");
    vi.mocked(getKills).mockResolvedValue([{ t:511_000, killer:"friend", victim:"live:enemy", assisters:["alt"] }]);
    const synced = await (await post("sync")).json();
    expect(synced.lastSyncError).toBeUndefined();
    expect(synced.players[0].collection.pity).toBe(0);
    expect(synced.players[0].collection.cards.map((c: {champ:string}) => c.champ)).toEqual(["Veigar","Zed"]);
    expect(synced.matches[0].tracked[0].captures).toEqual([{champ:"Zed",result:"new"}]);
  });

  it("keeps a linked account's capture across a truncated tick, a late Riot timeline and repeated syncs", async () => {
    const first = await (await live(request({me:"p", data}))).json();
    expect(first.collection).toMatchObject({gift:true, max:1, assist:.025});
    expect(first.captures).toEqual([{champ:"Zed",kind:"assist",fresh:true}]);
    const partial = { ...data, gameData:{gameTime:1190}, events:{Events:[]} };
    const next = await (await live(request({me:"p", data:partial}))).json();
    expect(next.captures).toEqual([{champ:"Zed",kind:"assist",fresh:false}]);
    expect((await liveGames("p"))[0].rolls[0].atMs).toBe(500500);
    expect((await loadState()).players[0].collection?.gifts).toBeUndefined();
    const peek = async (me: string) => (await (await state(new NextRequest("http://localhost/api/state?me=" + me))).json()).players[0];
    expect((await peek("p")).pendingCaptures).toEqual(["Zed"]);
    expect((await peek("a")).pendingCaptures).toEqual([]);
    vi.mocked(getKills).mockRejectedValueOnce(new Error("timeline pending"));
    const synced = await (await post("sync")).json();
    expect(synced.lastSyncError).toBeUndefined();
    expect(synced.players[0].collection.gifts).toEqual(["Zed"]);
    expect(synced.players[0].pendingCaptures).toEqual([]);
    expect(synced.matches[0].tracked[0].captures).toEqual([{champ:"Zed",result:"gift"}]);
    expect((await (await gift("zed")).json()).giftResult).toBe("new");
    expect((await gift("Zed")).status).toBe(400);
    await post("sync");
    expect((await peek("p")).pendingCaptures).toEqual([]);
    const final = await loadState();
    expect(final.players[0].collection?.gifts).toEqual([]);
    expect(final.players[1].collection?.cards[1]).toMatchObject({champ:"Zed",from:"gift",builds:[{id:"one"}]});
    expect(final.players[1].collection?.tokens.build).toBe(0);
    expect(final.matches).toHaveLength(1);
  });

  it("refuses invalid targets without consuming a gift, then compensates a duplicate only once", async () => {
    const s = await loadState();
    collectionOf(s.players[0]).gifts = ["Lux","Kaisa"];
    await saveState(s);
    for (const id of ["p","b","unknown"]) expect((await gift("Lux",id)).status).toBe(400);
    expect((await loadState()).players[0].collection?.gifts).toEqual(["Lux","Kaisa"]);
    const responses = await Promise.all([gift("Lux"), gift("Lux")]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    expect((await responses.find(r=>r.ok)!.json()).giftResult).toBe("plan");
    const final = await loadState();
    expect(final.players[0].collection?.gifts).toEqual(["Kaisa"]);
    expect(final.players[1].collection?.cards).toHaveLength(1);
    expect(final.players[1].collection?.tokens.build).toBe(1);
  });

  it("does not acknowledge or consume a gift while a sync is saving the same state", async () => {
    const s = await loadState();
    collectionOf(s.players[0]).gifts = ["Kaisa"];
    await saveState(s);
    let status;
    vi.mocked(getKills).mockImplementationOnce(async () => {
      status = (await gift("Kai'Sa")).status;
      return [];
    });
    const synced = await (await post("sync")).json();
    expect(status).toBe(409);
    expect(synced.lastSyncError).toMatch(/indisponible/);
    expect(synced.players[0].collection.gifts).toEqual(["Kaisa"]);
    expect((await gift("Kai'Sa")).status).toBe(200);
    expect((await loadState()).players[1].collection?.cards[1].champ).toBe("Kaisa");
  });

  it("keeps demos and ineligible champions out of the saved rolls", async () => {
    await live(request({me:"p",data,demo:true}));
    const off = await (await live(request({me:"b",data}))).json();
    expect(off.collection.counts).toBe(false);
    expect(await liveGames("p")).toEqual([]);
    expect(await liveGames("b")).toEqual([]);
  });
});
