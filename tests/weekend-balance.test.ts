import { describe, expect, it } from "vitest";
import { processMatch, ROLES, YORDLES } from "../lib/challenges";
import {
  CAPTURE, captureMods, captureOdds, collectionOf, fatigueOf, newCard, rollCaptures, themeLoans, XP,
  type Involvement,
} from "../lib/collection";
import { XP_PER_ELO } from "../lib/elo";
import { defaultState } from "../lib/state";
import type { MatchSummary, PartSummary, Player } from "../lib/types";

const pool = ["Veigar", "Urgot"];
const games = 16;
const roster = [
  { id: "ABC", cards: ["Ahri", "Lux", "Xerath"], rotation: 3 },
  { id: "AB", cards: ["Zed", "Akali"], rotation: 2 },
  { id: "AA", cards: ["Fizz", "Ekko"], rotation: 1 },
  { id: "LePalouf", cards: pool, rotation: 2, fixed: true },
];

function weekend() {
  const state = defaultState();
  state.collectionOn = true;
  state.config.startTime = 0;
  state.players = roster.map(({ id, cards, fixed }) => {
    const player: Player = { puuid: id, gameName: id, tagLine: "", pool: fixed ? cards : undefined };
    collectionOf(player).cards = cards.map(champ => ({
      ...newCard(champ, "starter", 0), builds: [{ id: "sample", items: [1, 2, 3] }],
    }));
    return player;
  });
  return state;
}

// Equal MVP scores, two mid goals, 50% wins and 50% builds in every four games.
function game(i: number): MatchSummary {
  const participants: PartSummary[] = roster.map(({ id, cards, rotation }) => ({
    puuid: id, name: id, champion: cards[i % rotation], teamId: 100, position: "MIDDLE",
    win: i % 2 === 0, kills: 8, assists: 8, deaths: 5, cs: 180, damage: 22500, vision: 12,
    items: i % 4 < 2 ? [1, 2, 3] : [], killParticipation: 0.5, gold: 10000, damageTaken: 10000,
    heal: 0, wardsKilled: 0, pinks: 0, firstBlood: false, doubles: 0, triples: 0, quadras: 0,
    pentas: 0, turrets: 0, dragons: 0, barons: 0, ccTime: 0, soloKills: 0, steals: 0,
  }));
  return { id: String(i), start: (i + 1) * 3600000, duration: 1800, mode: "CLASSIC", queueId: 400, participants, teams: [] };
}

// Exact expectation for a finite weekend. A state is (captures this game, pity).
// After the cap the guarantee is frozen. Only the guarantee carries to the next game.
function captures(player: Player, participations: number) {
  const mods = captureMods(player);
  const cap = mods.max ?? CAPTURE.perGame, size = CAPTURE.pity;
  let dist = new Float64Array((cap + 1) * size);
  dist[0] = 1;
  let total = 0;
  for (let i = 0; i < games; i++) {
    for (let j = 0; j < participations; j++) {
      const kind = j < participations / 2 ? "kill" : "assist";
      const odds = captureOdds({ kind, victim: "Veigar" }, mods);
      const next = new Float64Array(dist.length);
      dist.forEach((mass, index) => {
        if (!mass) return;
        const n = Math.floor(index / size), pity = index % size;
        if (n === cap) {
          next[index] += mass;
          return;
        }
        const hit = pity + 1 === size ? 1 : odds;
        next[(n + 1) * size] += mass * hit;
        if (hit < 1) next[index + 1] += mass * (1 - hit);
      });
      dist = next;
    }
    const carried = new Float64Array(dist.length);
    dist.forEach((mass, index) => {
      total += mass * Math.floor(index / size);
      carried[index % size] += mass;
    });
    dist = carried;
  }
  expect(dist.reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 10);
  return total / games;
}

describe("Villa · 16 parties à performances égales", () => {
  it("sépare la fatigue, le stuff et le gain moyen des captures", () => {
    const s = weekend();
    for (let i = 0; i < games; i++) processMatch(s, game(i), () => undefined);
    expect(s.matches.every(m => !m.mvp && m.tracked.every(p => p.counted !== false))).toBe(true);
    const rows = s.players.map(player => {
      const base = player.collection!.xp / games / XP_PER_ELO;
      const gain = captures(player, 16) * XP.capture / XP_PER_ELO;
      return { joueur: player.gameName, base, captures: gain, elo: base + gain };
    });
    console.table(rows);
    const [abc, ab, aa, fixed] = rows;
    expect(abc.elo).toBe(ab.elo);
    expect(abc.elo - aa.elo).toBeCloseTo((5 + 14 * 10) / games);
    expect(fixed.base - abc.base).toBe(4);
    expect(Math.abs(fixed.elo - abc.elo)).toBeLessThan(2);
  });

  it("mesure la sensibilité du pool fixe au nombre de participations", () => {
    const [classic, , , fixed] = weekend().players;
    const rows = [8, 16, 24, 32].map(n => {
      const normal = captures(classic, n), gifts = captures(fixed, n);
      return { participations: n, normal, gifts, écartCaptureElo: (gifts - normal) * XP.capture / XP_PER_ELO };
    });
    console.table(rows);
    expect(rows.every(r => r.gifts <= CAPTURE.poolPerGame && r.normal <= CAPTURE.perGame)).toBe(true);
    expect(rows[0].écartCaptureElo).toBeGreaterThan(rows[3].écartCaptureElo);
  });

  it("part d'une seule carte et joue à chaque fois la moins fatiguée", () => {
    const runs = 2000;
    const events: Involvement[] = Array.from({ length: 16 }, (_, i) => ({
      kind: i < 8 ? "kill" : "assist", n: i % 8 + 1, victim: "Veigar",
    }));
    let seed = 9841;
    const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32;
    const [normal, , , fixed] = weekend().players;
    const results = [normal, fixed].map(player => {
      const mods = captureMods(player);
      let total = 0, penalty = 0;
      for (let r = 0; r < runs; r++) {
        const s = weekend();
        const pl = s.players.find(p => p.puuid === player.puuid)!;
        const cards = pl.collection!.cards;
        if (!pl.pool) cards.length = 1;
        let pity = 0;
        for (let j = 0; j < games; j++) {
          const choices = cards.map(({ champ }) => ({ champ, mult: fatigueOf(s, pl, champ).mult }));
          const pick = choices.sort((a, b) => b.mult - a.mult)[0];
          penalty += XP.game * (1 - pick.mult) / XP_PER_ELO;
          s.matches.unshift({
            id: String(j), start: j, duration: 1800, mode: "CLASSIC", notes: [],
            tracked: [{ puuid: pl.puuid, champion: pick.champ, win: j % 2 === 0, k: 8, d: 5, a: 8 }],
          });
          const result = rollCaptures(events, pity, random, [], mods);
          pity = result.pity;
          for (const roll of result.rolls) {
            if (!roll.captured) continue;
            total++;
            // A fourth card cannot improve the choice with a two-game fatigue window.
            if (!pl.pool && cards.length < 3) cards.push(newCard(roster[0].cards[cards.length], "capture", j));
          }
        }
      }
      const mean = total / (runs * games);
      expect(mean).toBeCloseTo(captures(player, 16), 1);
      return { joueur: player.gameName, captures: mean, fatigueSur16Parties: penalty / runs };
    });
    console.table(results);
    expect(results[0].fatigueSur16Parties).toBeLessThan(5);
    expect(results[1].fatigueSur16Parties).toBe(0);
  });

  it("vérifie si les prêts tirés à quatre réservent les yordles déjà attribués", () => {
    const s = weekend();
    s.players.push({ puuid: "d", gameName: "D", tagLine: "" });
    for (const p of s.players) if (!p.pool) collectionOf(p).cards = [newCard("Lux", "starter", 0)];
    const loans = Object.values(themeLoans(s, YORDLES, () => 0));
    const n = YORDLES.length;
    const distinct = loans.reduce((p, _, i) => p * (n - i) / n, 1);
    console.table({ prêts: loans.length, distinctsSiTirageIdentique: new Set(loans).size, risqueDoublonSiIndépendants: 1 - distinct });
    expect(loans).toHaveLength(4);
    expect(new Set(loans).size).toBe(4);
    expect(loans.every(c => YORDLES.includes(c))).toBe(true);
  });

  it("compare le même match sur carte, sur prêt et avec une consigne de poste", () => {
    // Independent games, so winning a chest cannot change what was owned before the next draw.
    const modes = ["libre", "draft", "thème", "coffre", "rencontre"] as const;
    const rows = modes.map(mode => {
      let normal = 0, fixed = 0, played = 0;
      for (const role of Object.keys(ROLES)) for (let i = 0; i < 4; i++) {
        const s = weekend(), m = game(i);
        const a = s.players[0], p = s.players[3];
        const [classic, special] = [m.participants[0], m.participants[3]];
        m.participants = [classic, special];
        const loanBuild = { at: 1, build: { id: "sample", items: [1, 2, 3] } };
        if (mode === "coffre") {
          classic.champion = "Teemo";
          a.roulette = { key: classic.champion, createdAt: 1, loanBuild };
          p.roulette = { key: special.champion, role, createdAt: 1 };
        } else if (mode === "draft") {
          classic.champion = "Teemo";
          s.draft = { createdAt: 1, picks: { ABC: { champ: "Teemo", by: p.puuid, at: 1, loanBuild } } };
        } else if (mode === "thème") {
          classic.champion = "Teemo";
          s.theme = { key: "yordles", createdAt: 1, loans: { ABC: "Teemo" }, loanBuilds: { ABC: loanBuild } };
        } else if (mode === "rencontre") {
          s.imposed = [a, p].map(({ puuid }) => ({
            target: puuid, id: puuid, by: "map", at: 1, reason: "map", build: { id: "other", items: [4, 5, 6] },
          }));
          classic.items = special.items = [4, 5, 6];
        }
        processMatch(s, m, () => undefined);
        normal += a.collection!.xp;
        fixed += p.collection!.xp;
        played++;
      }
      return { mode, normal: normal / played / XP_PER_ELO, fixed: fixed / played / XP_PER_ELO };
    });
    console.table(rows);
    const [regular, draft, theme, chest, map] = rows;
    expect(draft.normal).toBe(theme.normal);
    expect(draft.normal - regular.normal).toBe(15);
    expect(theme.fixed).toBe(draft.fixed);
    expect(chest.fixed - regular.fixed).toBeCloseTo(17.5);
    expect(map.fixed).toBe(map.normal);
    for (const row of [draft, theme, chest]) expect(row.fixed - row.normal).toBeCloseTo(regular.fixed - regular.normal);
  });
});
