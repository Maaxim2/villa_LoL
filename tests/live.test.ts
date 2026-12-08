import { describe, expect, it } from "vitest";
import { liveMatch, liveStatus, liveView, type LiveData } from "../lib/live";
import { CONTRACTS } from "../lib/challenges";
import type { PartSummary } from "../lib/types";

// A few challenge tests, to check what the live data can tell.
const T = {
  firstBlood: (p: PartSummary) => p.firstBlood,
  kills10: (p: PartSummary) => p.kills >= 10,
  dmg25k: (p: PartSummary) => p.damage >= 25000,
  win: (p: PartSummary) => p.win,
};
import { defaultState } from "../lib/state";

const pl = (name: string, team: string, champ: string, k: number, d: number, a: number, cs = 50) => ({
  championName: champ, riotId: `${name}#EUW`, riotIdGameName: name, summonerName: name, team, position: "TOP",
  scores: { kills: k, deaths: d, assists: a, creepScore: cs, wardScore: 12.4 },
});
const data: LiveData = {
  activePlayer: { riotId: "Max#EUW", riotIdGameName: "Max" },
  allPlayers: [pl("Max", "ORDER", "Garen", 4, 0, 2, 120), pl("Bob", "ORDER", "Ahri", 2, 1, 3), pl("Zed", "CHAOS", "Zed", 1, 6, 0)],
  events: { Events: [
    { EventName: "FirstBlood", EventTime: 200, Recipient: "Max" },
    { EventName: "ChampionKill", EventTime: 200, KillerName: "Max", VictimName: "Zed", Assisters: [] },
    { EventName: "ChampionKill", EventTime: 300, KillerName: "Max", VictimName: "Zed", Assisters: ["Bob"] },
    { EventName: "Multikill", EventTime: 300, KillerName: "Max", KillStreak: 2 },
    { EventName: "DragonKill", EventTime: 400, KillerName: "Max", Stolen: "True" },
  ] },
  gameData: { gameMode: "CLASSIC", gameTime: 600 },
};

describe("live", () => {
  it("builds a summary for the active player", () => {
    const { p } = liveMatch(data, "me")!;
    expect(p).toMatchObject({ puuid: "me", champion: "Garen", kills: 4, firstBlood: true, doubles: 1, soloKills: 1, dragons: 1, steals: 1, vision: 12 });
    expect(p.killParticipation).toBe(1);
  });
  it("tells done, open and after-the-game tests apart", () => {
    const { p, m } = liveMatch(data, "me")!;
    expect(liveStatus(T.firstBlood, p, m)).toBe("done");
    expect(liveStatus(T.kills10, p, m)).toBe("open");
    expect(liveStatus(T.dmg25k, p, m)).toBe("synchro");
    expect(liveStatus(T.win, p, m)).toBe("synchro");
    expect(liveStatus(CONTRACTS.hunter.test, p, m)).toBe("done");
  });
  it("lists the player's challenges", () => {
    const s = defaultState();
    s.players = [{ puuid: "me", gameName: "Max", tagLine: "EUW", roulette: { key: "Garen", createdAt: 0 }, contract: { key: "hunter", createdAt: 0 } }];
    const v = liveView(s, s.players[0], data)!;
    expect(v.quests.map((q) => [q.kind, q.status])).toEqual([["roulette", "done"], ["contrat", "done"]]);
    expect(v.stats.csMin).toBe(12);
  });
  it("returns nothing when the player is not in the game", () => {
    expect(liveMatch({ ...data, activePlayer: { riotIdGameName: "Nope" } }, "me")).toBeUndefined();
  });
});
