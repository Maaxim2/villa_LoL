import { describe, expect, it } from "vitest";
import { captureMods, rollCaptures, XP, type Involvement } from "../lib/collection";
import { ELO_BASE, ELO_SUMMIT, XP_PER_ELO } from "../lib/elo";
import { ROAD } from "../lib/regions";
import { lands, position } from "../app/map/trail";
import { secrets } from "../app/map/secrets";
import { EGG_IDS } from "../lib/eggs";
import { cardRankGain, MAX_TIER } from "../lib/card-rank";

// A paired comparison, not a population model. Neutral targets, no streaks,
// fatigue, challenges, MVP or map effects. 50% wins and 50% completed builds.
// Fixed-pool players meet two role goals. Both arms carry pity between games.
const games = 10000;
function scenario(kills: number, assists: number, fixed: boolean) {
  let seed = 9841;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32;
  const mods = captureMods({ puuid: "a", gameName: "A", tagLine: "", pool: fixed ? ["Garen"] : [] });
  const events: Involvement[] = Array.from({ length: kills + assists }, (_, i) => ({
    kind: i < kills ? "kill" : "assist", n: i < kills ? i+1 : i-kills+1, victim: "Veigar",
  }));
  let pity = 0, oldPity = 0, before = 0, after = 0;
  for (let i = 0; i < games; i++) {
    // Use identical per-event random numbers in both arms (including guaranteed rolls).
    const draws = events.map(random);
    let oldCount = 0;
    for (const [j, e] of events.entries()) {
      if (oldCount >= (fixed ? 1 : 3)) break;
      const kill = e.kind === "kill";
      if ((kill && oldPity + 1 >= 15) || draws[j] < (kill ? .08 : .03) * (fixed ? .5 : 1)) {
        oldCount++;
        oldPity = 0;
      } else if (kill) oldPity++;
    }
    const result = rollCaptures(events, pity, () => draws.shift()!, [], mods);
    pity = result.pity;
    const count = result.rolls.filter((r) => r.captured).length;
    const win = i % 2, build = (i >> 1) % 2;
    before += 20 + 10 * win + 2 * kills + assists + 8 * oldCount + build * 24 + (fixed ? 12 : 0);
    after += (XP.game + XP.win * win + Math.min(XP.combatCap, XP.kill * kills + XP.assist * assists)
      + count * XP.capture + Math.max(build * XP.build, fixed ? 2 * XP.goal : 0)) / XP_PER_ELO;
  }
  return { kills, assists, fixed, before: before / games, after: after / games };
}

describe("balance benchmarks", () => {
  // Independent outcomes at a 50% win rate. Combine identical states after
  // each game to get the distribution without relying on random draws.
  it.each([[0,12,5.5],[.5,9,85],[1,7,94.5]])(
    "checks the time to Challenger at objective probability %f", (q, expectedMedian, afterTen) => {
      type Entry = {tier:number; rankMarks:number; wins:number; probability:number};
      let active: Entry[] = [{tier:1,rankMarks:0,wins:0,probability:1}];
      let reached=0, median=0;
      for (let game=1; game<=18; game++) {
        const remaining = new Map<string,Entry>();
        for(const c of active) for(const win of [true,false]) for(const build of [true,false]) {
          const probability = c.probability * .5 * (build ? q : 1-q);
          if(!probability) continue;
          const {tier,total,wins} = cardRankGain(c,{win,build,kills:0,assists:0});
          if(tier===MAX_TIER) { reached+=probability; continue; }
          const key=[tier,total,wins].join("-");
          const previous=remaining.get(key);
          if(previous) previous.probability+=probability;
          else remaining.set(key,{tier,rankMarks:total,wins,probability});
        }
        active=[...remaining.values()];
        if(!median && reached>=.5) median=game;
        if(game===10) expect(100*reached).toBeCloseTo(afterTen,1);
      }
      expect(median).toBe(expectedMedian);
    }
  );
  it("keeps the average spread below 2 Elo at 16 participations", () => {
    const rows = [scenario(12, 4, false), scenario(2, 14, false), scenario(8, 8, false), scenario(8, 8, true)];
    console.table(rows);
    const gains = rows.map((r) => r.after);
    expect(Math.max(...gains) - Math.min(...gains)).toBeLessThan(2);
  });
  it("keeps artwork, road and secrets aligned", () => {
    expect(Object.keys(secrets).sort()).toEqual([...EGG_IDS].sort());
    expect(lands.map((l) => l.id)).toEqual(ROAD.map((r) => r.region));
    ROAD.forEach((r, i) => expect(lands[i]).toMatchObject(position(r.from)));
    expect(position(ELO_BASE - 10)).toEqual(position(ELO_BASE));
    expect(position(ELO_SUMMIT + 10)).toEqual(position(ELO_SUMMIT));
  });
});
