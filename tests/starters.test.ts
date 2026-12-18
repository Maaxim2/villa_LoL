import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionOf, newCard } from "../lib/collection";
import { drawStarters } from "../lib/collection-server";
import { getChampions } from "../lib/ddragon";
import { starterRole } from "../lib/starters";
import { defaultState, publicView } from "../lib/state";
import type { Player } from "../lib/types";

vi.mock("../lib/builds", () => ({ getBuilds: async () => ({ builds: [{ id: "one", items: [1, 2, 3] }] }) }));
vi.mock("../lib/ddragon", async original => ({
  ...await original<typeof import("../lib/ddragon")>(),
  getChampions: vi.fn(),
}));

const player = (gameName: string): Player => ({ puuid: gameName, gameName, tagLine: "EUW" });
const catalog = (...ids: string[]) => vi.mocked(getChampions).mockResolvedValue({
  version: "test", champs: ids.map(id => ({ id, name: id, tags: [], range: 500 })),
});

beforeEach(() => {
  catalog("Ahri", "Garen", "Nami", "LeeSin", "Jinx", "Darius", "Thresh", "Vi", "Kaisa", "Zed");
});

describe("role-based starter draw", () => {
  it.each([
    { roll: 0, expected: ["Garen", "Nami", "LeeSin", "Jinx"] },
    { roll: .999, expected: ["Darius", "Thresh", "Vi", "Kaisa"] },
  ])("draws one random champion per lane at roll $roll and leaves fixed pools alone", async ({roll, expected}) => {
    const state = defaultState();
    state.players = ["Manounet", "DjSourcière", "Shadowsworde", "Calvasse", "LePalouf"].map(player);
    state.players[4].pool = ["Veigar", "Urgot"];
    expect(publicView(state).players.map(p => p.starterRole)).toEqual(["TOP", "UTILITY", "JUNGLE", "BOTTOM", undefined]);
    await drawStarters(state, () => roll);
    expect(state.players.map(p => p.collection?.cards.map(c => c.champ))).toEqual([
      ...expected.map(id => [id]), ["Veigar", "Urgot"],
    ]);
    expect(state.players.slice(0, 4).map(p => p.collection?.starter)).toEqual(expected);
    const first = structuredClone(state.players);
    await drawStarters(state, () => 1 - roll - .0001);
    expect(state.players).toEqual(first);
  });

  it("recognizes name variants and linked accounts while keeping a fixed pool first", () => {
    expect(starterRole(player(" DJ sourciere "))).toBe("UTILITY");
    expect(starterRole(player("DjSourcie\u0300re#EUW"))).toBe("UTILITY");
    expect(starterRole({...player("Alt"), alts:[player("SHADOWSWORDE")]})).toBe("JUNGLE");
    expect(starterRole({...player("Calvasse"), pool:["Veigar"]})).toBeUndefined();
    expect(starterRole(player("Manounet2"))).toBeUndefined();
  });

  it("keeps a late player's gift and avoids assigning the same champion twice", async () => {
    const state = defaultState();
    state.collectionOn = true;
    const p = player("calvasse");
    state.players = [p, player("Other")];
    collectionOf(p).cards.push(newCard("Jinx", "gift", 1));
    await drawStarters(state, () => 0, p.puuid);
    expect(p.collection?.cards.map(c => [c.champ, c.from])).toEqual([["Jinx","gift"], ["Kaisa","starter"]]);
    expect(state.players[1].collection).toBeUndefined();
  });

  it("reserves existing cards and prioritizes role draws over free draws with a small catalog", async () => {
    catalog("Jinx", "Garen", "Ahri");
    const state = defaultState();
    state.players = [player("Guest"), player("Manounet"), player("Calvasse")];
    collectionOf(state.players[1]).cards.push(newCard("Garen", "starter", 1));
    await drawStarters(state, () => 0);
    expect(state.players.map(p => p.collection?.cards.map(c => c.champ))).toEqual([["Ahri"],["Garen"],["Jinx"]]);
  });
});
