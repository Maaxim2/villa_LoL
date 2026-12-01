import { bingoScore, totals, contractDef, bingoDef, THEMES, BET_LABELS, POINTS, ROLES } from "./challenges";
import { kvGet, kvSet, hasPersistentStore } from "./store";
import { lookup } from "./ddragon";
import type { ChampInfo, State } from "./types";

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
  s.matches = s.matches.slice(0, 200);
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
      hasContract: !!p.contract,
      contract:
        p.contract && p.puuid === me
          ? { ...p.contract, label: contractDef(p.contract.key)?.label }
          : undefined,
    })),
    bet: s.bet && { ...s.bet, label: BET_LABELS[s.bet.category] },
    theme: s.theme && { ...s.theme, label: THEMES[s.theme.key]?.label },
    matches: s.matches.slice(0, 50),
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
    })),
    betCategories: Object.entries(BET_LABELS).map(([key, label]) => ({ key, label })),
    points: POINTS,
    roles: ROLES,
    ddVersion,
    champions,
  };
}

export type PublicState = ReturnType<typeof publicView>;
