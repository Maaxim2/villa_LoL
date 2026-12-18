import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as live } from "../app/api/live/route";
import { POST as action } from "../app/api/action/route";
import { GET as state } from "../app/api/state/route";
import { addXp, CAPTURE, collectionOf, newCard } from "../lib/collection";
import { liveGames } from "../lib/collection-server";
import { xpForElo } from "../lib/elo";
import { liveMatch, type LiveData } from "../lib/live";
import { getKills, getMatch, getMatchIds } from "../lib/riot";
import { defaultState, loadState, publicView, saveState } from "../lib/state";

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

describe("Synchro du casse", () => {
  async function duo(start: number) {
    const s = await loadState();
    s.heist = { createdAt: start - 1000 };
    s.activity = { key: "heist", createdAt: start - 1000 };
    await saveState(s);
    const { m } = liveMatch(data, "alt")!;
    m.participants[0].assists = 6;
    m.participants.push({ ...m.participants[0], puuid: "a", champion: "Lux", kills: 6, assists: 0 });
    vi.mocked(getMatch).mockResolvedValue({ ...m, id: "EUW1_1", start });
    return Array.from({ length: 6 }, (_, i) => ({ t: (i + 1) * 10000, killer: "a", victim: "live:enemy", assisters: ["alt"] }));
  }

  it("enchaîne les sept étapes de la carte sans dépenser le coffre personnel d’un absent", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(10000);
    const s = await loadState();
    addXp(s.players[1], xpForElo(2750));
    collectionOf(s.players[2]).cards.push(newCard("Garen", "starter", 0));
    s.players[2].roulette = { key: "Garen", role: "TOP", createdAt: 1000 };
    await saveState(s);
    const ids: string[] = [];
    vi.mocked(getMatchIds).mockImplementation(async () => ids);
    const sync = async () => {
      const res = await post("sync");
      expect(res.status).toBe(200);
      const view = publicView(await loadState());
      expect(view.lastSyncError).toBeUndefined();
      return view;
    };
    const game = async (ally: string, third = true) => {
      const { m } = liveMatch(data, "alt")!;
      const id = `EUW1_${ids.length + 1}`;
      ids.unshift(id);
      const start = Date.now() + 20000;
      clock.mockReturnValue(start + m.duration * 1000);
      m.participants[0].assists = 6;
      m.participants.push({ ...m.participants[0], puuid: "a", champion: ally, kills: 6, assists: 0 });
      if (third) m.participants.push({ ...m.participants[0], puuid: "b", champion: "Garen", assists: 0 });
      vi.mocked(getMatch).mockResolvedValue({ ...m, id, start });
      vi.mocked(getKills).mockResolvedValue(Array.from({ length: 6 }, (_, i) =>
        ({ t: (i + 1) * 10000, killer: "a", victim: "live:enemy", assisters: ["alt"] })));
      return sync();
    };

    const tavern = await sync();
    expect(tavern.mode?.spotId).toBe("taverne");
    expect(tavern.pendingModes.map(m => m.id)).toEqual(["temple", "arene", "sanctuaire"]);
    expect(tavern.imposed.find(x => x.target === "a")?.spotId).toBe("quais");
    const temple = await game("Lux", false);
    expect(temple.matches[0].heist?.elo).toBe(10);
    expect(temple.mode?.spotId).toBe("temple");
    expect(temple.imposed.find(x => x.target === "a")?.spotId).toBe("remparts");
    expect(temple.players[2].deferredChest?.key).toBe("Garen");
    const arena = await game(temple.theme!.recommended!.a);
    expect(arena.mode?.spotId).toBe("arene");
    expect(arena.imposed.find(x => x.target === "a")?.spotId).toBe("atelier");
    expect((await post("draftPick", { me: arena.draft!.picks.a.by, target: "a", champ: "Kaisa" })).status).toBe(200);
    const altar = await game("Kaisa");
    expect(altar.mode?.spotId).toBe("sanctuaire");
    expect(altar.imposed.some(x => x.target === "a")).toBe(false);
    expect(altar.players[2].deferredChest?.createdAt).toBe(1000);
    const free = await game(altar.players[1].roulette!.key);
    expect(free.active).toBeUndefined();
    expect(free.pendingModes).toEqual([]);
    expect(free.mapModes).toEqual(["taverne", "temple", "arene", "sanctuaire"]);
    expect(free.players[2].roulette?.createdAt).toBe(1000);
    const replay = await sync();
    expect(replay.matches).toEqual(free.matches);
    expect(replay.players[2].roulette).toEqual(free.players[2].roulette);
    expect(replay.active).toBeUndefined();
  });

  it("attend le journal manquant ou partiel puis paie une seule fois les deux comptes principaux", async () => {
    const kills = await duo(Date.now() - 1_200_000);
    vi.mocked(getKills).mockRejectedValueOnce(new Error("pending")).mockResolvedValueOnce(kills.slice(0, 5)).mockResolvedValue(kills);
    for (let i = 0; i < 2; i++) {
      const waiting = await (await post("sync")).json();
      expect(waiting.lastSyncError).toContain("casse de Bilgewater");
      expect(waiting.active.key).toBe("heist");
      expect(waiting.matches).toHaveLength(0);
    }
    await post("sync");
    const final = await (await post("sync")).json();
    expect(final.lastSyncError).toBeUndefined();
    expect(final.matches).toHaveLength(1);
    expect(final.matches[0].heist).toMatchObject({ elo: 10, pairs: [{ a: "p", b: "a", count: 6 }] });
    expect(final.ledger.filter((e: {label: string}) => e.label.includes("Casse"))).toHaveLength(2);
    expect(final.active).toBeUndefined();
  });

  it("n'attend pas un journal complet qui ne colle pas au tableau des scores", async () => {
    const kills = await duo(Date.now() - 1_200_000);
    vi.mocked(getKills).mockResolvedValue(kills.map(e => ({ ...e, assisters: [] })));
    const done = await (await post("sync")).json();
    expect(done.lastSyncError).toBeUndefined();
    expect(done.matches).toHaveLength(1);
    expect(done.matches[0].heist).toBeUndefined();
    expect(done.active.key).toBe("heist");
  });

  it("publie la partie après le délai sans brûler le casse et l'applique à la suivante", async () => {
    const kills = await duo(Date.now() - 5_000_000);
    vi.mocked(getKills).mockRejectedValueOnce(new Error("pending")).mockResolvedValue(kills);
    const first = await (await post("sync")).json();
    expect(first.matches).toHaveLength(1);
    expect(first.matches[0].heist).toBeUndefined();
    expect(first.active.key).toBe("heist");
    const old = await getMatch("europe", "EUW1_1", "test");
    vi.mocked(getMatchIds).mockResolvedValue(["EUW1_2", "EUW1_1"]);
    vi.mocked(getMatch).mockResolvedValue({ ...old, id: "EUW1_2", start: Date.now() - 1_200_000 });
    const final = await (await post("sync")).json();
    expect(final.matches).toHaveLength(2);
    expect(final.matches[0].heist.elo).toBe(10);
    expect(final.active).toBeUndefined();
  });
});
