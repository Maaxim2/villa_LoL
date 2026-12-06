import { describe, expect, it } from "vitest";
import { EGG_IDS, EGG_REWARDS, findEgg } from "../lib/eggs";
import type { Player } from "../lib/types";

const player = (): Player => ({ puuid: "p", gameName: "A", tagLine: "EUW", bingo: [] });

describe("map secrets", () => {
  it("gives XP once per secret", () => {
    const p = player();
    expect(findEgg(p, "baron").xp).toBe(EGG_REWARDS.xp);
    expect(findEgg(p, "baron").already).toBe(true);
    expect(p.collection!.xp).toBe(EGG_REWARDS.xp);
  });
  it("gives a build plan at 5 and a mode token when all are found", () => {
    const p = player();
    const res = EGG_IDS.map((id) => findEgg(p, id));
    expect(res[EGG_REWARDS.buildAt - 1].build).toBe(true);
    expect(res[EGG_IDS.length - 1].mode).toBe(true);
    expect(p.collection!.tokens.mode).toBe(1);
  });
  it("rejects unknown secrets", () => {
    expect(() => findEgg(player(), "nope")).toThrow();
  });
});
