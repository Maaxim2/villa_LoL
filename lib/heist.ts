import type { KillEvent } from "./riot";
import type { MatchSummary, PartSummary } from "./types";

/** Index by the number of Villa allies actually in the match. */
export const HEIST_TARGETS = [0, 0, 6, 5, 4, 4] as const;
export type HeistResult = {
  pairs: { a: string; b: string; count: number }[];
  target: number;
  elo: 0 | 5 | 10;
};

/** One enemy death advances each involved pair once, including two assists. */
export function heist(allies: string[], kills?: KillEvent[]): HeistResult | undefined {
  const target = HEIST_TARGETS[allies.length];
  if (!target || !kills || new Set(allies).size !== allies.length) return;
  const pairs = allies.flatMap((a, i) => allies.slice(i + 1).map(b => ({ a, b, count: 0 })));
  for (const { killer, assisters } of kills) {
    const involved = (id: string) => killer === id || assisters.includes(id);
    for (const pair of pairs) if (involved(pair.a) && involved(pair.b)) pair.count++;
  }
  const minimum = Math.min(...pairs.map(p => p.count));
  return { pairs, target, elo: minimum >= target ? 10 : minimum === target - 1 ? 5 : 0 };
}

/** The scoreboard alone cannot establish which kills were shared. An incomplete
 * timeline must not turn a pending heist into a loss. Live progress is provisional. */
export function matchHeist(
  match: MatchSummary, players: PartSummary[], kills: KillEvent[] | undefined, live = false,
) {
  if (!kills || !HEIST_TARGETS[players.length] || !players.every(p => p.teamId === players[0].teamId)) return;
  const team = players[0].teamId;
  const teams = new Map(match.participants.map(p => [p.puuid, p.teamId]));
  const seen = new Set<string>();
  const enemyDeaths = kills.filter(e => {
    if (!e.killer || teams.get(e.killer) !== team || !teams.has(e.victim) || teams.get(e.victim) === team) return false;
    const id = e.t + ":" + e.victim;
    if (e.t > 0 && seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (!live && players.some(p =>
    enemyDeaths.filter(e => e.killer === p.puuid).length !== p.kills ||
    enemyDeaths.filter(e => e.killer !== p.puuid && e.assisters.includes(p.puuid)).length !== p.assists
  )) return;
  return heist(players.map(p => p.puuid), enemyDeaths);
}

export function weakestPair(result: HeistResult) {
  return result.pairs.reduce((weak, pair) => pair.count < weak.count ? pair : weak);
}
