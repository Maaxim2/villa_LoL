import { describe, expect, it } from "vitest";
import { processMatch } from "../lib/challenges";
import { collectionOf, newCard, XP_PER_POINT } from "../lib/collection";
import { HEIST_TARGETS } from "../lib/heist";
import { liveView, type LiveData } from "../lib/live";
import { summarize, type KillEvent } from "../lib/riot";
import { defaultState } from "../lib/state";

function setup(n = 2, eliminations = 6) {
  const state = defaultState();
  state.collectionOn = true;
  state.config.startTime = 0;
  state.heist = { createdAt: 1000 };
  state.mode = { by: "a", mode: "Casse de Bilgewater", key: "heist", at: 1000 };
  state.players = ["a", "b", "c", "d", "e"].slice(0, n).map((id, i) => ({
    puuid: id, gameName: id.toUpperCase(), tagLine: "EUW", pool: i === 1 ? ["Veigar"] : undefined,
  }));
  const participants = state.players.map((p, i) => {
    const champ = ["Lux", "Veigar", "Jinx", "Garen", "LeeSin"][i];
    collectionOf(p).cards = [newCard(champ, "starter", 0)];
    return { puuid: p.puuid, championName: champ, teamId: 100, kills: i === 0 ? eliminations : 0, assists: i ? eliminations : 0 };
  });
  const match = summarize({ metadata: { matchId: "game" }, info: {
    gameStartTimestamp: 2000, gameEndTimestamp: 1000000, gameDuration: 1500, teams: [], gameMode: "CLASSIC",
    participants: [...participants, { puuid: "foe", championName: "Zed", teamId: 200 }],
  } });
  const kills: KillEvent[] = Array.from({ length: eliminations }, (_, i) => ({
    killer: "a", assisters: participants.slice(1).map(p => p.puuid), victim: "foe", t: (i + 1) * 10000,
  }));
  const play = (events?: KillEvent[]) => processMatch(state, match, () => undefined, () => 0.99, { kills: events });
  return { state, match, kills, play };
}

describe("Casse de Bilgewater · résolution et journal", () => {
  for (const n of [2, 3, 4, 5]) {
    it.each([[0, 10], [1, 5], [2, 0]])(`${n} joueurs · quota moins %i donne %i Elo chacun une seule fois`, (off, elo) => {
      const count = HEIST_TARGETS[n] - off;
      const { state, play, kills } = setup(n, count);
      play(kills);
      play(kills);
      expect(state.matches).toHaveLength(1);
      expect(state.heist).toBeUndefined();
      expect(state.mode).toBeUndefined();
      const rec = state.matches[0];
      expect(rec.heist?.pairs).toHaveLength(n * (n - 1) / 2);
      expect(rec.heist?.pairs.every(pair => pair.count === count)).toBe(true);
      expect(rec.heist?.elo).toBe(elo);
      for (const t of rec.tracked) {
        const gains = state.ledger.filter(x => x.puuid === t.puuid && x.label.startsWith("Casse"));
        expect(gains.length).toBe(elo ? 1 : 0);
        const bonus = (gains[0]?.points ?? 0) * XP_PER_POINT;
        expect(bonus).toBe(elo * 5);
        expect(t.rewards?.find(x => x.label === "Défis")?.xp ?? 0).toBe(bonus);
        expect(t.xp).toBe(t.rewards!.reduce((sum, r) => sum + r.xp, 0));
      }
    });
  }

  it("deux assists, alias, doublons et éliminations adverses", () => {
    const { state, play, kills, match } = setup();
    state.players[0].alts = [{ puuid: "alt", gameName: "Alias", tagLine: "EUW" }];
    Object.assign(match.participants[0], { puuid: "alt", kills: 0, assists: 6 });
    match.participants.push({ ...match.participants[0], puuid: "friend", champion: "Ashe" });
    const shared = kills.map(k => ({ ...k, killer: "friend", assisters: ["alt", "b", "b"] }));
    play([...shared, shared[0], { t: 10, killer: "foe", victim: "friend", assisters: ["b", "alt"] }]);
    expect(state.matches[0].heist).toEqual({ pairs: [{ a: "a", b: "b", count: 6 }], elo: 10, target: 6 });
  });

  it.each(["solo", "remake", "avant", "camp adverse", "hors collection", "absent", "partiel", "incohérent"])(
    "conserve le casse et son annonce si le match est inexploitable · %s", reason => {
      const { state, match, kills, play } = setup();
      if (reason === "solo") match.participants.splice(1, 1);
      if (reason === "remake") match.duration = 299;
      if (reason === "avant") match.start = 500;
      if (reason === "camp adverse") match.participants[1].teamId = 200;
      if (reason === "hors collection") match.participants[1].champion = "Urgot";
      if (reason === "partiel") kills.pop();
      if (reason === "incohérent") kills[0].victim = "ghost";
      play(reason === "absent" ? undefined : kills);
      expect(state.heist?.createdAt).toBe(1000);
      expect(state.mode?.key).toBe("heist");
      expect(state.ledger.some(e => e.label.includes("Casse"))).toBe(false);
      expect(state.matches[0]?.heist).toBeUndefined();
    },
  );

  it("un journal complet sans kill donne un échec et libère la roue", () => {
    const { state, play } = setup(2, 0);
    play([]);
    expect(state.matches[0].heist?.elo).toBe(0);
    expect(state.heist).toBeUndefined();
  });

  it("une assist manquante d'un seul membre reporte tout le casse", () => {
    const { state, play, kills } = setup(3, 6);
    kills[0].assisters.pop();
    play(kills);
    expect(state.heist).toBeDefined();
    expect(state.matches[0].notes.join(" ")).toContain("reporté");
  });
});

describe("Casse de Bilgewater · direct provisoire", () => {
  const player = (id: string, championName: string, team = "ORDER") => ({
    riotId: id + "#EUW", championName, team, scores: { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 },
  });
  const data: LiveData = {
    activePlayer: { riotId: "A#EUW" }, gameData: { gameTime: 600 },
    allPlayers: [player("A", "Lux"), player("Alias", "Veigar"), player("Friend", "Garen"), player("Z", "Zed", "CHAOS")],
    events: { Events: Array.from({ length: 5 }, (_, i) => ({
      EventName: "ChampionKill", EventTime: i + 1, KillerName: "Friend", VictimName: "Z#EUW", Assisters: ["A", "Alias"],
    })) },
  };
  it("partage les assistances, suit un compte lié et ne verse jamais de gain", () => {
    const { state } = setup();
    state.players[1].alts = [{ puuid: "alt", gameName: "Alias", tagLine: "EUW" }];
    const before = structuredClone(state);
    const v = liveView(state, state.players[0], data)!;
    expect(v.heist).toMatchObject({ elo: 5, target: 6, createdAt: 1000, pairs: [{ a: "a", b: "b", count: 5 }] });
    expect(v.quests[0].detail).toContain("5/6");
    expect(state).toEqual(before);
  });
  it("ignore un homonyme portant un autre tag et un casse lancé après le début", () => {
    const { state } = setup();
    state.players[1].gameName = "Alias";
    state.players[1].tagLine = "OTHER";
    expect(liveView(state, state.players[0], data)?.heist).toBeUndefined();
    state.heist!.createdAt = Date.now();
    expect(liveView(state, state.players[0], data)?.quests).toEqual([]);
  });
});
