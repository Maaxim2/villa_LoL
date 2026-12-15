import { describe, expect, it } from "vitest";
import { examples, previewAtLevel } from "../app/card-preview";
import { CARD_RANKS } from "../lib/card-rank";
import { CHAMP_LEVELS, MAX_TIER, champLevel } from "../lib/collection";

describe("champion gallery", () => {
  it("uses live mastery thresholds, varied ranks and different builds", () => {
    expect(new Set(examples.map(c => c.tier)).size).toBe(5);
    expect(examples.some(c=>c.tier===MAX_TIER)).toBe(true);
    for (const card of examples) {
      expect(card.level).toEqual(champLevel(card.xp));
      expect(new Set(card.builds.map(b => b.id)).size).toBe(card.builds.length);
    }
    expect(examples.some(c => c.builds.length > 1)).toBe(true);
  });

  it("lets each frame show every mastery without modifying the original", () => {
    const source = examples[0];
    const original = structuredClone(source);
    for (let tier = 1; tier <= MAX_TIER; tier++) {
      CHAMP_LEVELS.forEach((xp, i) => {
        const card = previewAtLevel(source, tier, i + 1);
        expect(card).toMatchObject({ champ:original.champ, builds:original.builds, tier, xp, level: champLevel(xp), rankMarks:CARD_RANKS[tier-1].marks });
        expect(card.level).toMatchObject({ level: i + 1, into: 0, max: i === CHAMP_LEVELS.length - 1 });
      });
    }
    expect(source).toEqual(original);
  });
});
