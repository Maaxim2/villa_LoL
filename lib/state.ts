import { bingoScore, totals, contractDef, bingoDef, THEMES, BET_LABELS, POINTS, ROLES, TROPHIES, ACTIVITIES, REROLL_MAX } from "./challenges";
import { allowedChamps, CAPTURE, captureMods, ENCOUNTER_XP, REGION_BONUS, STREAKS, CHAMP_LEVELS, champLevel, goalsFor, IMPOSE_EVERY, levelOf, MODE_EVERY, ROLE_GOALS, TEAM_MILESTONES, teamDex, TIERS, XP } from "./collection";
import { EGG_REWARDS } from "./eggs";
import { mapSpotsView } from "./spots";
import { championsOf, REGION_NAMES, ROAD, type RegionId } from "./regions";
import { kvGet, kvSet, hasPersistentStore } from "./store";
import { lookup } from "./ddragon";
import type { ChampInfo, State, TrophyKey } from "./types";

const KEY = "villa:state";

export function defaultState(): State {
  return {
    config: {
      regional: "europe",
      startTime: Date.now(),
      boss: { wins: 30, barons: 10, dragons: 25, pentas: 1, kills: 300 },
    },
    players: [],
    processed: [],
    matches: [],
    ledger: [],
    boss: { wins: 0, barons: 0, dragons: 0, pentas: 0, kills: 0 },
  };
}

export async function loadState(): Promise<State> {
  return (await kvGet<State>(KEY)) ?? defaultState();
}

export async function saveState(s: State) {
  // Keep the blob small: the full match list is only needed for the feed.
  s.processed = s.processed.slice(-500);
  s.matches = s.matches.sort((a, b) => b.start - a.start).slice(0, 200);
  await kvSet(KEY, s);
}

export function riotKey(s: State) {
  return s.config.riotKey || process.env.RIOT_API_KEY || "";
}

/** What the phones receive: no API key, and only *your* secret contract. */
export function publicView(s: State, me?: string, ddVersion = "15.1.1", champions: string[] = [], champInfo: ChampInfo[] = []) {
  const info = lookup(champInfo);
  const byName = [...champInfo].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const key = riotKey(s);
  return {
    config: {
      regional: s.config.regional,
      startTime: s.config.startTime,
      boss: s.config.boss,
      hasKey: !!key,
      keyFromEnv: !s.config.riotKey && !!process.env.RIOT_API_KEY,
      keyUpdatedAt: s.config.keyUpdatedAt,
      adminProtected: !!process.env.ADMIN_PASSWORD,
      persistent: hasPersistentStore,
    },
    players: s.players.map((p) => ({
      puuid: p.puuid,
      gameName: p.gameName,
      tagLine: p.tagLine,
      alts: p.alts ?? [],
      profileIcon: p.profileIcon,
      pool: p.pool ?? [],
      birthday: !!p.birthday,
      bingo: p.bingo.map((c) => ({ key: c.key, label: bingoDef(c.key)?.label ?? c.key, done: !!c.doneMatch })),
      bingoScore: bingoScore(p.bingo),
      roulette: p.roulette,
      rerolls: p.rerolls ?? 0,
      collection: p.collection && {
        starter: p.collection.starter,
        cards: p.collection.cards.map((c) => ({ ...c, level: champLevel(c.xp) })),
        xp: p.collection.xp,
        ...levelOf(p.collection.xp),
        tokens: p.collection.tokens,
        mvps: p.collection.mvps,
        pity: p.collection.pity,
        gifts: p.collection.gifts ?? [],
        eggs: p.collection.eggs ?? [],
        spots: p.collection.eventsSeen ?? [],
        region: captureMods(p).region,
      },
      allowed: s.collectionOn && !p.pool?.length ? allowedChamps(s, p, Date.now()) : undefined,
      hasContract: !!p.contract,
      contract:
        p.contract && p.puuid === me
          ? { ...p.contract, label: contractDef(p.contract.key)?.label }
          : undefined,
    })),
    bet: s.bet && { ...s.bet, label: BET_LABELS[s.bet.category] },
    theme: s.theme && { ...s.theme, label: THEMES[s.theme.key]?.label },
    draft: s.draft,
    king: s.king,
    activity: s.activity && { ...s.activity, label: ACTIVITIES[s.activity.key]?.label ?? s.activity.key },
    activities: Object.entries(ACTIVITIES).map(([key, a]) => ({ key, ...a })),
    rerollMax: REROLL_MAX,
    collectionOn: !!s.collectionOn,
    imposed: s.imposed ?? [],
    mvpOrder: s.mvpOrder,
    mode: s.mode,
    teamDex: teamDex(s),
    teamMilestones: TEAM_MILESTONES.map((m) => ({ ...m, done: (s.teamMilestones ?? []).includes(m.n) })),
    eggRewards: EGG_REWARDS,
    mapSpots: mapSpotsView(s),
    regions: Object.fromEntries((Object.keys(REGION_NAMES) as RegionId[]).map((id) => {
      const i = ROAD.findIndex((r) => r.region === id);
      return [id, { name: REGION_NAMES[id], bonus: REGION_BONUS, from: ROAD[i]?.from, to: i >= 0 ? (ROAD[i + 1]?.from ?? 14) - 1 : undefined, champs: championsOf(id) }];
    })),
    rules: { champLevels: CHAMP_LEVELS, capture: CAPTURE, regionBonus: REGION_BONUS, streaks: STREAKS, encounterXp: ENCOUNTER_XP, xp: XP, imposeEvery: IMPOSE_EVERY, modeEvery: MODE_EVERY, modes: Object.entries(ACTIVITIES).map(([key, a]) => ({ key, label: a.label, hint: a.hint })), tiers: TIERS, roleGoals: ROLE_GOALS, defaultGoals: goalsFor("") },
    trophies: trophyView(s, me),
    matches: [...s.matches].sort((a, b) => b.start - a.start).slice(0, 50).map((m) => ({
      ...m,
      // Games recorded before the detail: points found back in the ledger.
      tracked: m.tracked.map((t) => (t.points != null ? t : { ...t, points: s.ledger.filter((e) => e.matchId === m.id && e.puuid === t.puuid).reduce((n, e) => n + e.points, 0) })),
    })),
    ledger: s.ledger.slice(-100).reverse(),
    boss: s.boss,
    leaderboard: totals(s),
    lastSync: s.lastSync,
    lastSyncError: s.lastSyncError,
    themes: Object.entries(THEMES).map(([key, t]) => ({
      key,
      label: t.label,
      hint: t.hint,
      // Champions that fit the theme on their own, for the picker under the theme.
      champs: t.perChamp === false ? [] : byName.filter((c) => t.test([c.id], info)).map((c) => ({ id: c.id, name: c.name })),
      groups: t.groups
        ? Object.entries(t.groups).map(([label, ids]) => {
            const set = new Set(ids.map((x) => x.toLowerCase()));
            return { label, champs: byName.filter((c) => set.has(c.id.toLowerCase())).map((c) => ({ id: c.id, name: c.name })) };
          }).filter((g) => g.champs.length > 0)
        : undefined,
    })),
    betCategories: Object.entries(BET_LABELS).map(([key, label]) => ({ key, label })),
    points: POINTS,
    roles: ROLES,
    ddVersion,
    champions,
    champList: byName.map((c) => ({ id: c.id, name: c.name })),
  };
}

/** Votes per trophy, with a stat reminder where the games can help. */
function trophyView(s: State, me?: string) {
  const name = (puuid: string) => s.players.find((p) => p.puuid === puuid)?.gameName ?? "?";
  const sum = (f: (t: State["matches"][number]["tracked"][number]) => number) => {
    const out = new Map<string, number>();
    for (const m of s.matches) for (const t of m.tracked) out.set(t.puuid, (out.get(t.puuid) ?? 0) + f(t));
    return out;
  };
  const top = (m: Map<string, number>, unit: string) => {
    const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] > 0 ? `Stats : ${name(best[0])}, ${best[1]} ${unit}` : undefined;
  };
  const mvps = new Map<string, number>();
  for (const m of s.matches) if (m.mvp) mvps.set(m.mvp, (mvps.get(m.mvp) ?? 0) + 1);
  const stats: Partial<Record<TrophyKey, string | undefined>> = {
    mvp: top(mvps, "MVP"),
    feeder: top(sum((t) => t.d), "morts"),
  };
  return (Object.keys(TROPHIES) as TrophyKey[]).map((key) => {
    const votes = s.trophies?.[key] ?? {};
    const tally: Record<string, number> = {};
    for (const target of Object.values(votes)) tally[target] = (tally[target] ?? 0) + 1;
    return { key, label: TROPHIES[key], tally, voters: Object.keys(votes).length, mine: me ? votes[me] : undefined, stat: stats[key] };
  });
}

export type PublicState = ReturnType<typeof publicView>;
