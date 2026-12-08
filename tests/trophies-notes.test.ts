import { describe, expect, it } from "vitest";
import { trophiesView } from "../lib/trophies";
import { parseNote } from "../lib/notes";
import { defaultState } from "../lib/state";
import { xpForElo } from "../lib/elo";

describe("trophies from facts", () => {
  it("go to the best figure, ties broken by Elo, nobody while nothing happened", () => {
    const s = defaultState();
    s.players = ["a", "b"].map((p) => ({ puuid: p, gameName: p.toUpperCase(), tagLine: "EUW", collection: { cards: [], xp: p === "b" ? xpForElo(1200) : 0, pity: 0, tokens: { build: 0, impose: 0, mode: 0 }, mvps: 0 } }));
    const t0 = trophiesView(s);
    expect(t0.every((t) => !t.winner)).toBe(true);
    s.matches = [
      { id: "2", start: 2, duration: 1800, mode: "CLASSIC", notes: [], mvp: "a", tracked: [{ puuid: "a", champion: "Ahri", win: true, k: 10, d: 2, a: 3 }, { puuid: "b", champion: "Zed", win: true, k: 4, d: 2, a: 9 }] },
      { id: "1", start: 1, duration: 1800, mode: "CLASSIC", notes: [], mvp: "b", tracked: [{ puuid: "a", champion: "Lux", win: true, k: 1, d: 5, a: 3 }, { puuid: "b", champion: "Zed", win: false, k: 6, d: 1, a: 2 }] },
    ];
    const by = Object.fromEntries(trophiesView(s).map((t) => [t.key, t]));
    expect(by.butcher).toMatchObject({ winner: "a", text: "11 kills" });
    expect(by.mvp).toMatchObject({ winner: "b", text: "1 MVP" }); // 1 each: b has more Elo
    expect(by.streak).toMatchObject({ winner: "a", text: "2 victoires d'affilée" });
    expect(by.chameleon).toMatchObject({ winner: "a", value: 2 });
    expect(by.feeder).toMatchObject({ winner: "a", text: "7 morts" });
  });
});

describe("game notes", () => {
  it("read the icon tag, and the emoji of older notes", () => {
    expect(parseNote("[capture] A capture Zed !")).toEqual({ icon: "capture", text: "A capture Zed !" });
    expect(parseNote("🎴 A capture Zed !")).toEqual({ icon: "capture", text: "A capture Zed !" });
    expect(parseNote("🔥 PENTAKILL de A !")).toEqual({ icon: "penta", text: "PENTAKILL de A !" });
    expect(parseNote("🕵️ Contrat secret de A : « x » ✅ réussi")).toEqual({ icon: "contract", text: "Contrat secret de A : « x » réussi" });
    expect(parseNote("Rien de spécial")).toEqual({ text: "Rien de spécial" });
  });
});
