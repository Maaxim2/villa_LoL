import { champLevel, FATIGUE, CHAMP_LEVELS } from "../lib/collection";
import { CARD_RANKS } from "../lib/card-rank";
import type { Card, CardBuild } from "../lib/types";

// Examples for the read-only gallery. Never part of a player's collection or sync.
const sorcery = {
  id: "sorcery", play: 0, primaryStyle: 8200, primary: [8229, 8226, 8210, 8237],
  secondaryStyle: 8300, secondary: [8304, 8347], shards: [5008, 5008, 5001],
};
const precision = {
  id: "precision", play: 0, primaryStyle: 8000, primary: [8010, 9111, 9104, 8299],
  secondaryStyle: 8400, secondary: [8444, 8451], shards: [5005, 5008, 5001],
};
const resolve = {
  id: "resolve", play: 0, primaryStyle: 8400, primary: [8439, 8463, 8473, 8242],
  secondaryStyle: 8300, secondary: [8306, 8347], shards: [5007, 5011, 5001],
};
const build = (runes: typeof sorcery, ...items: number[]): CardBuild =>
  ({ id: items.join("-") + "~" + runes.id, runes, items });

/** Show how one portrait changes at a given threshold, without changing its source. */
export function previewAtLevel(card: (typeof examples)[number], tier: number, level: number) {
  const xp = CHAMP_LEVELS[level - 1];
  const rankMarks = CARD_RANKS[tier-1].marks;
  const games = Math.ceil(rankMarks / 2);
  return { ...card, tier, rankMarks, games, wins: Math.floor(games*.6), kills: Math.round(games*card.kills/card.games), xp, level: champLevel(xp) };
}

function example(champ: string, tier: number, from: Card["from"], xp: number, games: number, wins: number, kills: number, builds: CardBuild[], recent = 0) {
  return { champ, tier, rankMarks: CARD_RANKS[tier-1].marks, from, at: 0, xp, games, wins, kills, builds,
    level: champLevel(xp), fatigue: { games: recent, mult: FATIGUE.mult[recent] } };
}

export const examples = [
  example("Lux", 8, "starter", 2260, 7, 4, 46, [build(sorcery, 6655, 4645, 3089), build(sorcery, 6655, 3157, 3135)]),
  example("Yasuo", 6, "capture", 1320, 5, 3, 37, [build(precision, 3153, 3031, 6673)]),
  example("Ahri", 2, "gift", 335, 1, 1, 9, [build(sorcery, 6655, 4628, 3089)]),
  example("Thresh", 9, "team", 2930, 16, 10, 22, [build(resolve, 3190, 3109, 3050), build(resolve, 3109, 3190, 3075)], 1),
  example("Garen", 4, "capture", 820, 4, 2, 19, [build(precision, 3078, 3046, 3742)]),
];
