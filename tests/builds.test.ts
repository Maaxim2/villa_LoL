import { describe, expect, it } from "vitest";
import { buildRespected, idLists, opggChampion, parseBuilds } from "../lib/builds";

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
    const text = "core_items: Items(ids=[3089, 4645, 3157], play=900) fourth_items: [Items(ids=[3135]), Items(ids=[3102])]";
    expect(idLists(text, "core_items").map((x) => x.ids)).toEqual([[3089, 4645, 3157]]);
    expect(idLists(text, "fourth_items").map((x) => x.ids)).toEqual([[3135], [3102]]);
  });
  it("checks a build against the final items", () => {
    const b = { id: "x", items: [1, 2, 3] };
    expect(buildRespected(b, [1, 2, 3, 9], 30 * 60)).toBe(true);
    expect(buildRespected(b, [1, 2], 30 * 60)).toBe(false);
    expect(buildRespected(b, [1, 2], 20 * 60)).toBe(true);
    expect(parseBuilds("[1001, 3089, 4645, 3157]", new Set([3089, 4645, 3157]))[0].items).toEqual([3089, 4645, 3157]);
  });
});
