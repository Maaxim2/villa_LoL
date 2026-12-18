import { describe, expect, it } from "vitest";
import { liveInvolvements, liveMatch, liveStatus, liveView, type LiveData } from "../lib/live";
import { contractDef } from "../lib/legacy-contracts";
import { findLiveGame, LIVE_GAMES_KEPT, storeLiveGame } from "../lib/collection-server";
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
  it("distingue deux homonymes par leur tag et ignore les événements ambigus", () => {
    const input: LiveData = {
      ...data,
      activePlayer: { riotIdGameName: "Max", riotIdTagLine: "EUW" },
      allPlayers: [
        { ...pl("Max", "CHAOS", "Veigar", 8, 0, 0), riotId: "Max#FR" },
        ...data.allPlayers!,
      ],
      events: { Events: [
        ...data.events!.Events!,
        { EventName: "ChampionKill", EventTime: 450, KillerName: "Max#EUW", VictimName: "Max#FR" },
      ] },
    };
    expect(liveMatch(input, "me")!.p).toMatchObject({ champion: "Garen", firstBlood: false, soloKills: 1 });
    expect(liveInvolvements(input, [])).toMatchObject([{ kind: "kill", victim: "Veigar" }]);
    expect(liveMatch({ ...input, activePlayer: { riotIdGameName: "Max" } }, "me")).toBeUndefined();
    expect(liveMatch({ ...input, activePlayer: { riotId: "Max#OTHER" } }, "me")).toBeUndefined();
  });

  it("garde l'heure de réception quand le chargement du catalogue prend du temps", () => {
    const s = defaultState();
    s.players = [{ puuid: "me", gameName: "Max", tagLine: "EUW", roulette: { key: "Garen", createdAt: 1001 } }];
    const view = liveView(s, s.players[0], data, [], 601000)!;
    expect(view.at).toBe(601000);
    expect(view.quests).toEqual([]);
  });

  it("tells done, open and after-the-game tests apart", () => {
    const { p, m } = liveMatch(data, "me")!;
    expect(liveStatus(T.firstBlood, p, m)).toBe("done");
    expect(liveStatus(T.kills10, p, m)).toBe("open");
    expect(liveStatus(T.dmg25k, p, m)).toBe("synchro");
    expect(liveStatus(T.win, p, m)).toBe("synchro");
    expect(liveStatus(contractDef("hunter")!.test, p, m)).toBe("done");
  });
  it("lists the player's challenges", () => {
    const s = defaultState();
    s.players = [{ puuid: "me", gameName: "Max", tagLine: "EUW", roulette: { key: "Garen", createdAt: 0 }, contract: { key: "hunter", createdAt: 0 } }];
    const v = liveView(s, s.players[0], data)!;
    expect(v.quests.map((q) => [q.kind, q.status])).toEqual([["roulette", "done"], ["contrat", "done"]]);
    expect(v.stats.csMin).toBe(12);
  });
  it("uses the Data Dragon id, not the client's display name", () => {
    const yi = { ...data, allPlayers: [{ ...pl("Max", "ORDER", "Maître Yi", 0, 0, 0), rawChampionName: "game_character_displayname_MasterYi" }, ...data.allPlayers!.slice(1)] };
    expect(liveMatch(yi, "me", ["MasterYi", "Garen"])!.p.champion).toBe("MasterYi");
    expect(liveMatch(yi, "me")!.p.champion).toBe("MasterYi");
  });
  it("keeps several live games until they are synced", () => {
    const g = (start: number, champion: string) => ({ start, champion, gameTime: 0, rolls: [] });
    let games = storeLiveGame([], g(0, "Garen"));
    games = storeLiveGame(games, g(40 * 60_000, "Ahri"));
    expect(games.map((x) => x.champion)).toEqual(["Garen", "Ahri"]);
    expect(findLiveGame(games, "Garen", 2 * 60_000)?.champion).toBe("Garen");
    expect(findLiveGame(games, "Garen", 40 * 60_000)).toBeUndefined();
    // The same game again replaces its older copy.
    games = storeLiveGame(games, { ...g(60_000, "garen"), gameTime: 900 });
    expect(games.map((x) => [x.champion, x.gameTime])).toEqual([["garen", 900], ["Ahri", 0]]);
    for (let i = 0; i < LIVE_GAMES_KEPT; i++) games = storeLiveGame(games, g((i + 2) * 3_600_000, "Lux"));
    expect(games.length).toBe(LIVE_GAMES_KEPT);
    expect(games[0].start).toBe(2 * 3_600_000);
  });
  it("returns nothing when the player is not in the game", () => {
    expect(liveMatch({ ...data, activePlayer: { riotIdGameName: "Nope" } }, "me")).toBeUndefined();
  });
});
