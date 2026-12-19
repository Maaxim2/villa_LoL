import { contractDef } from "./legacy-contracts";
import { canStartActivity, pendingModes } from "./activities";
import { activeGroup, chestConflict, orderConflict, planFor, restoreActivities } from "./game-plan";
import { HEIST_TARGETS } from "./heist";
import { totals, THEMES, POINTS, ROLES, ACTIVITIES, REROLL_MAX } from "./challenges";
import { allowedChamps, cardOf, giftsSent, poolCards, CAPTURE, FATIGUE, fatigueList, fatigueOf, ENCOUNTER_XP, REGION_BONUS, reservedChampions, resolvedMapModes, STREAKS, CHAMP_LEVELS, champLevel, goalsFor, MODE_EVERY, ROLE_GOALS, TEAM_MILESTONES, teamDex, TIERS, XP, XP_PER_POINT } from "./collection";
import { EGG_REWARDS, TREASURE_REWARDS, type TreasureResult } from "./eggs";
import { mapSpotsView } from "./spots";
import { championsOf, REGION_NAMES, regionAtElo, roadRange, type RegionId } from "./regions";
import { BUILD_EVERY, ELO_BASE, ELO_SUMMIT, eloOf, IMPOSE_EVERY_ELO, RANKS, rankOf, XP_PER_ELO } from "./elo";
import { trophiesView } from "./trophies";
import { kvCommit, kvGet, kvSet, hasPersistentStore } from "./store";
import { ddArgs, lookup } from "./ddragon";
import { liveCapKey, liveKey, pendingCaptures } from "./collection-server";
import { defaultStarterRole, starterOf, starterRole } from "./starters";
import type { ChampInfo, State, Weekend } from "./types";

const KEY = "villa:state";
const archiveKey = (id: number) => `villa:weekend:${id}`;
export const weekendOf = (s: State): Weekend => s.weekend ?? { id: 1, name: "Week-end 1" };

export function defaultState(): State {
  return {
    config: {
      regional: "europe",
      startTime: Date.now(),
    },
    players: [],
    processed: [],
    matches: [],
    ledger: [],
  };
}

export async function loadState(): Promise<State> {
  const state = (await kvGet<State>(KEY)) ?? defaultState();
  restoreActivities(state);
  poolCards(state);
  return state;
}

export async function saveState(s: State, change?: { archive: PublicState } | { deleteId: number }) {
  // Totals, trophies and replays all depend on the complete period.
  s.matches.sort((a, b) => b.start - a.start);
  if (!change) return kvSet(KEY, s);
  if ("deleteId" in change) return kvCommit({ [KEY]: s }, [archiveKey(change.deleteId)]);
  const { archive } = change;
  const id = archive.weekend.id;
  const live = archive.players.flatMap(p => [liveKey(p.puuid, id), liveCapKey(p.puuid, id)]);
  await kvCommit({ [KEY]: s, [archiveKey(id)]: archive }, live);
}

/** An archive becomes visible only once its index entry has been saved. */
export async function loadArchive(s: State, id: number) {
  if (!s.archives?.some(a => a.id === id)) return;
  return kvGet<PublicState>(archiveKey(id));
}

export function riotKey(s: State) {
  return s.config.riotKey || process.env.RIOT_API_KEY || "";
}

export async function playerView(s: State, me?: string): Promise<PublicState> {
  if (s.weekend?.closedAt) {
    const snapshot = await loadArchive(s, s.weekend.id);
    if (snapshot) return { ...snapshot, config: publicConfig(s), archives: s.archives ?? [] };
  }
  const [dd, pending] = await Promise.all([ddArgs(), pendingCaptures(s, me)]);
  return publicView(s, me, ...dd, pending);
}

function publicConfig(s: State) {
  return {
    regional: s.config.regional,
    startTime: s.config.startTime,
    hasKey: !!riotKey(s),
    keyFromEnv: !s.config.riotKey && !!process.env.RIOT_API_KEY,
    keyUpdatedAt: s.config.keyUpdatedAt,
    adminProtected: !!process.env.ADMIN_PASSWORD,
    persistent: hasPersistentStore,
  };
}

/** What the phones receive: no API key, and only your own private legacy draw. */
export function publicView(s: State, me?: string, ddVersion = "15.1.1", champions: string[] = [], champInfo: ChampInfo[] = [], pending: string[] = []) {
  const group = activeGroup(s);
  const theme = group?.key === "theme" ? s.theme : undefined;
  const themeLabel = theme && (THEMES[theme.key]?.label + (theme.group ? ` · ${theme.group}` : ""));
  const active = group && { ...group, label: ACTIVITIES[group.key].label, detail: themeLabel };
  const mapSpots = mapSpotsView(s);
  const mode = active && s.mode?.key === active.key ? { ...s.mode, key: active.key } : undefined;
  if (mode && active) {
    // Older saves could keep the label of an overwritten theme.
    const spot = mapSpots.find(sp => sp.mode === mode.key && (sp.id === mode.spotId || mode.mode.endsWith(`(${sp.name})`)));
    mode.spotId = spot?.id;
    mode.mode = active.label + (active.detail ? ` · ${active.detail}` : "") + (spot ? ` (${spot.name})` : "");
  }
  const activities = Object.entries(ACTIVITIES).map(([key, a]) => ({
    key, ...a, available: canStartActivity(s, key as keyof typeof ACTIVITIES),
  }));
  const plans = new Map(s.players.map(p => [p.puuid, planFor(s, p)]));
  const info = lookup(champInfo);
  const byName = [...champInfo].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return {
    config: publicConfig(s),
    weekend: weekendOf(s),
    archives: s.archives ?? [],
    players: s.players.map((p) => {
      const plan = plans.get(p.puuid)!;
      return {
        puuid: p.puuid,
        gameName: p.gameName,
        tagLine: p.tagLine,
        alts: p.alts ?? [],
        profileIcon: p.profileIcon,
        pool: p.pool ?? [],
        starterPreference: p.starterPreference,
        defaultStarterRole: defaultStarterRole(p),
        starterRole: starterRole(p),
        pendingCaptures: p.puuid === me ? pending : [],
        birthday: !!p.birthday,
        roulette: plan.chest,
        deferredChest: plan.chest !== p.roulette ? p.roulette : undefined,
        reservedChampions: reservedChampions(s, p.puuid),
        chestBlock: chestConflict(plan),
        orderBlock: orderConflict(plan),
        buildBlock: orderConflict(plan, true),
        loan: s.collectionOn && plan.champ && !cardOf(p, plan.champ) ? { champ: plan.champ, build: plan.loanBuild } : undefined,
        rerolls: p.rerolls ?? 0,
        collection: p.collection && {
          starter: p.pool?.length ? p.collection.starter : starterOf(p),
          cards: p.collection.cards.map((c) => ({ ...c, level: champLevel(c.xp), fatigue: fatigueOf(s, p, c.champ) })),
          xp: p.collection.xp,
          elo: eloOf(p.collection.xp),
          rank: rankOf(eloOf(p.collection.xp)),
          tokens: p.collection.tokens,
          mvps: p.collection.mvps,
          pity: p.collection.pity,
          gifts: p.collection.gifts ?? [],
          giftsSent: giftsSent(s, p),
          eggs: p.collection.eggs ?? [],
          treasures: p.collection.treasures ?? [],
          spots: p.collection.eventsSeen ?? [],
          region: regionAtElo(eloOf(p.collection.xp)),
          hunt: p.collection.hunt?.region,
          pendingSpots: p.collection.pendingSpots ?? [],
        },
        fatigue: s.collectionOn ? fatigueList(s, p) : [],
        allowed: s.collectionOn && !p.pool?.length ? allowedChamps(s, p, Date.now()) : undefined,
        contract:
          p.contract && p.puuid === me
            ? { ...p.contract, label: contractDef(p.contract.key)?.label }
            : undefined,
      };
    }),
    active,
    theme: theme && { ...theme, label: themeLabel },
    draft: group?.key === "draft" ? s.draft : undefined,
    heist: group?.key === "heist" ? s.heist : undefined,
    heistTargets: HEIST_TARGETS,
    activity: active && s.activity?.key === active.key ? { ...s.activity, key: active.key, label: active.label, detail: active.detail } : undefined,
    activities,
    pendingModes: pendingModes(s).map(sp => ({ id: sp.id, key: sp.mode, name: sp.name, label: ACTIVITIES[sp.mode].label })),
    rerollMax: REROLL_MAX,
    collectionOn: !!s.collectionOn,
    imposed: (s.imposed ?? []).map(x => ({
      ...x, waiting: x.reason === "map" ? plans.get(x.target)?.encounter !== x : plans.get(x.target)?.order !== x,
    })),
    mvpOrder: s.mvpOrder,
    mode,
    teamDex: teamDex(s),
    teamMilestones: TEAM_MILESTONES.map((m) => ({ ...m, done: (s.teamMilestones ?? []).includes(m.n) })),
    eggRewards: EGG_REWARDS,
    treasureRewards: TREASURE_REWARDS,
    mapSpots,
    mapModes: resolvedMapModes(s),
    regions: Object.fromEntries((Object.keys(REGION_NAMES) as RegionId[]).map((id) => [id, { name: REGION_NAMES[id], bonus: REGION_BONUS, ...roadRange(id), champs: championsOf(id) }])),
    elo: { base: ELO_BASE, summit: ELO_SUMMIT, xpPerElo: XP_PER_ELO, buildEvery: BUILD_EVERY, imposeEvery: IMPOSE_EVERY_ELO, ranks: RANKS, pointXp: XP_PER_POINT },
    rules: { fatigue: FATIGUE, champLevels: CHAMP_LEVELS, capture: CAPTURE, regionBonus: REGION_BONUS, streaks: STREAKS, encounterXp: ENCOUNTER_XP, xp: XP, modeEvery: MODE_EVERY, modes: activities, tiers: TIERS, roleGoals: ROLE_GOALS, defaultGoals: goalsFor("") },
    trophies: trophiesView(s),
    matches: [...s.matches].sort((a, b) => b.start - a.start).map((m) => ({
      ...m,
      // Games recorded before the detail: points found back in the ledger.
      tracked: m.tracked.map((t) => (t.points != null ? t : { ...t, points: s.ledger.filter((e) => e.matchId === m.id && e.puuid === t.puuid).reduce((n, e) => n + e.points, 0) })),
    })),
    ledger: s.ledger.slice(s.weekend?.closedAt ? 0 : -100).reverse(),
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
    points: POINTS,
    roles: ROLES,
    ddVersion,
    champions,
    champList: byName.map((c) => ({ id: c.id, name: c.name })),
  };
}

export type PublicState = ReturnType<typeof publicView>;
export type ActionState = PublicState & { treasureResult?: TreasureResult };
