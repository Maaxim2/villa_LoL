import { describe, expect, it } from "vitest";
import { timelineKills } from "../lib/sync";

const k = (killer?: string) => ({ t: 1, killer, victim: "x", assisters: [] });

describe("timelineKills", () => {
  it("counts only the kills of tracked players", () => {
    expect(timelineKills([k("a"), k("b"), k("enemy"), k(undefined)], [{ puuid: "a" }, { puuid: "b" }])).toBe(2);
  });
  it("counts nothing without a timeline", () => {
    expect(timelineKills(undefined, [{ puuid: "a" }])).toBe(0);
  });
});
