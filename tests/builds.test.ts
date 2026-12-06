import { describe, expect, it } from "vitest";
import { buildPool, buildRespected, idLists, opggChampion, parseBuilds, parseCompact, runePage } from "../lib/builds";

describe("builds", () => {
  it("names champions the OP.GG way", () => {
    expect(opggChampion("Lee Sin")).toBe("LEE_SIN");
    expect(opggChampion("Kai'Sa")).toBe("KAISA");
    expect(opggChampion("Nunu & Willump")).toBe("NUNU");
    expect(opggChampion("Dr. Mundo")).toBe("DR_MUNDO");
  });
  it("reads item lists from JSON or compact text", () => {
    const json = { data: { core_items: { ids: [3089, 4645, 3157], play: 900 }, fourth_items: [{ ids: [3135], play: 300 }, { ids: [3102], play: 200 }] } };
    expect(idLists(json, "core_items")).toEqual([{ ids: [3089, 4645, 3157], play: 900 }]);
    expect(idLists(json, "fourth_items").map((x) => x.ids)).toEqual([[3135], [3102]]);
    const text = "class LolGetChampionAnalysis: data\nclass Data: core_items,fourth_items\nclass CoreItems: ids,play,pick_rate\nclass FourthItems: ids,pick_rate,play\n\nLolGetChampionAnalysis(Data(CoreItems([3089,4645,3157],29211,0.13),[FourthItems([3135],0.4,500),FourthItems([3102],0.2,300)]))";
    expect(idLists(text, "core_items")).toEqual([{ ids: [3089, 4645, 3157], play: 29211 }]);
    expect(idLists(text, "fourth_items")).toEqual([{ ids: [3135], play: 500 }, { ids: [3102], play: 300 }]);
    expect(idLists(text, "fourth_items").map((x) => x.ids)).toEqual([[3135], [3102]]);
  });
  it("checks a build against the final items", () => {
    const b = { id: "x", items: [1, 2, 3] };
    expect(buildRespected(b, [1, 2, 3, 9], 30 * 60)).toBe(true);
    expect(buildRespected(b, [1, 2], 30 * 60)).toBe(false);
    expect(buildRespected(b, [1, 2], 20 * 60)).toBe(true);
    expect(parseBuilds("[1001, 3089, 4645, 3157]", new Set([3089, 4645, 3157]))[0].items).toEqual([3089, 4645, 3157]);
  });
  it("parses OP.GG compact text with runes and French names", () => {
    const text = [
      "class LolGetChampionAnalysis: data",
      "class Data: core_items,fourth_items,runes",
      "class CoreItems: ids,play,pick_rate",
      "class FourthItems: ids,play,pick_rate",
      "class Runes: id,play,primary_page_id,primary_page_name,primary_rune_ids,primary_rune_names,secondary_page_id,secondary_page_name,secondary_rune_ids,secondary_rune_names,stat_mod_ids,stat_mod_names",
      "",
      `LolGetChampionAnalysis(Data(CoreItems([3118,4645,3157],29211,0.13),[FourthItems([3089],800,0.3),FourthItems([3135],5,0.01)],Runes(12,9000,8200,"Sorcellerie",[8229,8226,8210,8237],["Comète arcanique","Ruban de mana","Transcendance","Brûlure"],8000,"Précision",[9111,8014],["Triomphe","Coup de grâce (L'exécuteur)"],[5008,5008,5001],["Force adaptative","Force adaptative","PV"])))`,
    ].join("\n");
    const d = parseCompact(text) as any;
    expect(d.data.core_items.play).toBe(29211);
    const r = runePage(text)!;
    expect(r.primary).toEqual([8229, 8226, 8210, 8237]);
    expect(r.secondaryNames).toEqual(["Triomphe", "Coup de grâce (L'exécuteur)"]);
    expect(r.shards).toEqual([5008, 5008, 5001]);
    expect(idLists(text, "fourth_items")).toEqual([{ ids: [3089], play: 800 }, { ids: [3135], play: 5 }]);
  });

  it("keeps every build played 10+ times, with the runes of its role", () => {
    const leg = new Set([1, 2, 3, 4, 5, 6]);
    const runes = { id: "r", play: 50, primaryStyle: 8200, primary: [8229], secondaryStyle: 8000, secondary: [], shards: [] };
    const pool = buildPool([
      { pos: "mid", core: { ids: [1, 2, 3], play: 100 }, next: [{ ids: [4], play: 30 }, { ids: [5], play: 9 }], runes },
      { pos: "top", core: { ids: [1, 2, 6], play: 8 }, next: [] },
    ], leg);
    expect(pool.map((b) => b.items)).toEqual([[1, 2, 3], [1, 2, 4], [1, 3, 4]]);
    expect(pool.every((b) => b.runes?.id === "r" && b.id.endsWith("~r"))).toBe(true);
  });

  it("needs the keystone of the build when the game tells it", () => {
    const b = { items: [1, 2, 3], runes: { primary: [8229] } };
    expect(buildRespected(b, [1, 2, 3], 30 * 60, 8229)).toBe(true);
    expect(buildRespected(b, [1, 2, 3], 30 * 60, 8112)).toBe(false);
    expect(buildRespected(b, [1, 2, 3], 30 * 60)).toBe(true);
  });
});
