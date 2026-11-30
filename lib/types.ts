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
  tracked: { puuid: string; champion: string; win: boolean; k: number; d: number; a: number }[];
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

export interface State {
  config: Config;
  players: Player[];
  bet?: Bet;
  theme?: Pending;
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
