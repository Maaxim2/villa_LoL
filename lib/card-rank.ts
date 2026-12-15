import { RANKS } from "./elo";
import type { Card } from "./types";

// Keep the saved tier numbers (1 Bronze, 2 Silver, 3 Gold). Card ranks
// share the labels of the Villa ladder, but have no divisions or Elo.
const milestones = [
  [0, null], [2, "build"], [4, null], [6, "build"], [8, null],
  [10, "build"], [12, null], [15, "build"], [18, "plan"],
] as const;
export const CARD_RANKS = milestones.map(([marks, reward], i) => {
  const { id, name } = RANKS[i + 1];
  return { tier: i + 1, id, name, marks, reward };
});
export const TIERS = ["", ...CARD_RANKS.map(r => r.name)];
export const MAX_TIER = CARD_RANKS.length;
export const MAX_MARKS = CARD_RANKS[MAX_TIER - 1].marks;
export const CHALLENGER_WINS = 3;
export const IMPACT_TARGET = 10;

type Standing = Pick<Card, "tier" | "rankMarks" | "wins">;
type Performance = { win: boolean; kills: number; assists: number; build: boolean };

/** Older saves start at the floor of their existing frame. No historical
 * replay, no duplicate rewards. Wins already recorded count for the final gate. */
export function cardStanding(card: Standing) {
  const rank = CARD_RANKS[card.tier - 1];
  const marks = Math.min(MAX_MARKS, Math.max(rank.marks, card.rankMarks ?? 0));
  const next = CARD_RANKS[card.tier];
  const winsLeft = Math.max(0, CHALLENGER_WINS - (card.wins ?? 0));
  return { rank, next, marks, winsLeft };
}

/** Same calculation in real games, the animated report sample and the
 * collection simulator. No Elo, mastery XP or random draws are involved. */
export function cardRankGain(card: Standing, game: Performance) {
  const { rank, marks } = cardStanding(card);
  const bonus = game.build ? "build" : game.kills + game.assists >= IMPACT_TARGET ? "impact" : null;
  const wins = (card.wins ?? 0) + Number(game.win);
  const total = Math.min(MAX_MARKS, marks + 1 + Number(game.win) + Number(!!bonus));
  let tier = rank.tier;
  let builds = 0, plans = 0;
  while (tier < MAX_TIER && total >= CARD_RANKS[tier].marks) {
    const next = CARD_RANKS[tier];
    if (next.tier === MAX_TIER && wins < CHALLENGER_WINS) break;
    if (next.reward === "build") builds++;
    if (next.reward === "plan") plans++;
    tier++;
  }
  return { from: rank.tier, tier, gained: total - marks, total, bonus, wins, builds, plans };
}

export type CardRankGain = ReturnType<typeof cardRankGain>;
