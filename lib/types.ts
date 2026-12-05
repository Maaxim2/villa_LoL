export type Regional = "europe" | "americas" | "asia" | "sea";

export interface PartSummary {
  puuid: string;
  profileIcon?: number;
  name: string;
  champion: string;
  teamId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  damage: number;
  damageTaken: number;
  heal: number;
  vision: number;
  wardsKilled: number;
  pinks: number;
  firstBlood: boolean;
  doubles: number;
  triples: number;
  quadras: number;
  pentas: number;
  turrets: number;
  dragons: number;
  barons: number;
  ccTime: number;
  soloKills: number;
  steals: number;
  killParticipation: number;
  position: string;
}

export interface MatchSummary {
  id: string;
  start: number; // ms
  duration: number; // seconds
  queueId: number;
  mode: string;
  participants: PartSummary[];
  teams: { teamId: number; win: boolean; barons: number; dragons: number; kills: number }[];
}

export interface BingoCell {
  key: string;
  doneMatch?: string;
}

export interface Pending {
  key: string;
  createdAt: number;
  /** Roulette only: imposed role (teamPosition) for players with a fixed champion pool. */
  role?: string;
}

export interface Account {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export interface Player {
  puuid: string;
  gameName: string;
  tagLine: string;
  /** Extra Riot accounts (smurfs) whose games count for this player. */
  alts?: Account[];
  profileIcon?: number;
  /** Fixed champion pool (ddragon ids): roulette, contracts and bingo only use these. */
  pool?: string[];
  birthday?: boolean;
  bingo: BingoCell[];
  roulette?: Pending; // key = champion id
  contract?: Pending; // key = contract key
  /** Chest re-rolls earned in games (MVP, roulette won, contract done). */
  rerolls?: number;
  /** Chests won on kills and what came out of them. */
  loot?: Loot;
}

export type ChestTier = "petit" | "grand" | "legendaire";

export interface ChestDrop {
  id: string;
  tier: ChestTier;
  matchId: string;
  at: number;
}

export interface LootReward {
  kind: "points" | "reroll" | "shield" | "malus" | "title";
  label: string;
  points?: number;
  title?: string;
}

export interface Loot {
  /** Kills in a row without a chest. */
  pity: number;
  /** Chests not opened yet. */
  chests: ChestDrop[];
  /** Contract jokers: the next failed contract counts as done. */
  shields?: number;
  /** Penalties left to hand out. */
  maluses?: number;
  titles?: string[];
  /** Title shown under the name. */
  title?: string;
  opened?: number;
  last?: { chestId: string; tier: ChestTier; reward: LootReward; at: number };
}

/** A penalty a player gave a friend for the next game. */
export interface Malus {
  id: string;
  from: string;
  to: string;
  text: string;
  at: number;
}

export type BetCategory = "kills" | "deaths" | "damage" | "vision" | "cs";

export interface Bet {
  id: string;
  category: BetCategory;
  createdAt: number;
  predictions: Record<string, string>; // voter puuid -> target puuid
}

export interface LedgerEntry {
  puuid: string;
  points: number;
  label: string;
  matchId?: string;
  at: number;
}

export interface MatchRecord {
  id: string;
  start: number;
  duration: number;
  mode: string;
  tracked: { puuid: string; champion: string; win: boolean; k: number; d: number; a: number; pentas?: number }[];
  notes: string[];
  mvp?: string;
  boulet?: string;
  gage?: string;
}

export interface BossTargets {
  wins: number;
  barons: number;
  dragons: number;
  pentas: number;
  kills: number;
}

export interface Config {
  regional: Regional;
  startTime: number; // ms
  riotKey?: string;
  keyUpdatedAt?: number;
  boss: BossTargets;
}

/** Reverse draft: someone else picks your champion. Keyed by the player who must play it. */
export interface DraftPick {
  by: string; // puuid of the player who picks
  champ?: string;
  at?: number; // when the champion was picked
}

/** King of the game (best KDA) imposes a champion on a teammate for the next game. */
export interface King {
  puuid: string;
  matchId: string;
  kda: number;
  target?: string;
  champ?: string;
  at?: number;
}

/** What the pre-game draw picked to spice up the next game. */
export type ActivityKey = "theme" | "draft" | "bet" | "roulette" | "contracts";
export interface Activity {
  key: ActivityKey;
  /** What exactly was drawn, e.g. the theme's name. */
  detail?: string;
  createdAt: number;
}

export type TrophyKey = "mvp" | "feeder" | "penta" | "play" | "tilt" | "vocal";

export interface State {
  config: Config;
  players: Player[];
  bet?: Bet;
  theme?: Pending;
  draft?: { createdAt: number; picks: Record<string, DraftPick> };
  king?: King;
  /** Pre-game draw; a new one is allowed once a game has been played since. */
  activity?: Activity;
  /** trophy -> voter puuid -> chosen puuid */
  /** Penalties handed out with chest loot, waiting to be played. */
  maluses?: Malus[];
  trophies?: Partial<Record<TrophyKey, Record<string, string>>>;
  processed: string[];
  matches: MatchRecord[];
  ledger: LedgerEntry[];
  boss: { wins: number; barons: number; dragons: number; pentas: number; kills: number };
  lastSync?: number;
  lastSyncError?: string;
}

export interface ChampInfo {
  id: string;
  name: string;
  tags: string[];
  range: number;
}
