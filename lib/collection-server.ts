import { getBuilds } from "./builds";
import { collectionOf, isPoolPlayer, newCard, TEAM_MILESTONES, teamDex, type CaptureRoll } from "./collection";
import { getChampions } from "./ddragon";
import { pick } from "./challenges";
import { kvGet } from "./store";
import type { State } from "./types";

/** Capture rolls drawn live by the overlay for one game. */
export interface LiveCaptures {
  /** Estimated game start (ms). */
  start: number;
  champion: string;
  gameTime: number;
  rolls: (CaptureRoll & { t: number })[];
}
export const liveCapKey = (puuid: string) => `villa:livecap:${puuid}`;

/** Live rolls of a player that belong to this game (same champion, start within 5 minutes). */
export async function presetFor(puuid: string, champion: string, start: number) {
  const lc = await kvGet<LiveCaptures>(liveCapKey(puuid));
  if (!lc || lc.champion.toLowerCase() !== champion.toLowerCase() || Math.abs(lc.start - start) > 5 * 60_000) return undefined;
  return lc.rolls;
}

/** Draws the builds still owed on cards (new captures, upgrades, level plans are chosen by hand). */
export async function fillCards(state: State, rnd = Math.random) {
  for (const p of state.players) {
    for (const card of p.collection?.cards ?? []) {
      let n = card.pendingBuilds ?? 0;
      const noRunes = card.builds.filter((b) => !b.runes);
      if (!n && !noRunes.length) continue;
      const { builds } = await getBuilds(card.champ).catch(() => ({ builds: [] as Awaited<ReturnType<typeof getBuilds>>["builds"] }));
      // Builds unlocked before runes existed: give them the runes of the same items, when known.
      const same = (a: number[], b: number[]) => [...a].sort().join("-") === [...b].sort().join("-");
      for (const old of noRunes) {
        const match = builds.find((b) => b.runes && same(b.items, old.items) && !card.builds.some((x) => x.id === b.id));
        if (match) Object.assign(old, { id: match.id, runes: match.runes });
      }
      if (!n) continue;
      const free = builds.filter((b) => !card.builds.some((x) => x.id === b.id));
      while (n > 0 && free.length) {
        const b = free.splice(Math.floor(rnd() * free.length), 1)[0];
        card.builds.push({ id: b.id, items: b.items, ...(b.runes ? { runes: b.runes } : {}) });
        n--;
      }
      // Nothing left to unlock: drop what is owed. Keep it if the stats were unreachable.
      card.pendingBuilds = builds.length ? undefined : n || undefined;
    }
  }
}

/** Team collection milestones: rewards for everyone the first time they are reached. */
export async function teamRewards(state: State, rnd = Math.random): Promise<string[]> {
  const notes: string[] = [];
  const n = teamDex(state).length;
  const reached = new Set(state.teamMilestones ?? []);
  const { champs } = await getChampions();
  for (const ms of TEAM_MILESTONES) {
    if (n < ms.n || reached.has(ms.n)) continue;
    reached.add(ms.n);
    notes.push(`🏆 Collection de la villa : ${ms.n} champions ! ${ms.label}`);
    for (const p of state.players) {
      if (ms.n === 15 && !isPoolPlayer(p)) {
        const free = champs.filter((c) => !p.collection?.cards.some((x) => x.champ.toLowerCase() === c.id.toLowerCase()));
        if (free.length) collectionOf(p).cards.push(newCard(pick(free, rnd).id, "team", Date.now()));
      }
      if (ms.n === 30) collectionOf(p).tokens.mode++;
    }
  }
  state.teamMilestones = [...reached];
  return notes;
}

/** Turns the collection on: a random starter champion for everyone without a fixed pool. */
export async function drawStarters(state: State, rnd = Math.random, only?: string) {
  const { champs } = await getChampions();
  const taken = new Set<string>();
  for (const p of state.players) {
    if (only && p.puuid !== only) continue;
    const c = collectionOf(p);
    // Fixed-pool players get cards for their champions, to unlock and follow builds on them.
    if (isPoolPlayer(p)) {
      for (const champ of p.pool!) if (!c.cards.some((x) => x.champ.toLowerCase() === champ.toLowerCase())) c.cards.push(newCard(champ, "starter", Date.now()));
      continue;
    }
    if (c.starter) continue;
    const free = champs.filter((x) => !taken.has(x.id));
    const champ = pick(free.length ? free : champs, rnd).id;
    taken.add(champ);
    c.starter = champ;
    c.cards.push(newCard(champ, "starter", Date.now()));
  }
  state.collectionOn = true;
  await fillCards(state, rnd);
}
