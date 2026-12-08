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
  /** Final inventory (item ids). */
  items?: number[];
  /** Keystone rune taken (perks.styles[0].selections[0].perk). */
  keystone?: number;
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
  /** Theme only: champion lent to a collector who owns no card that fits (puuid -> champion). */
  loans?: Record<string, string>;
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
  /** Champion collection, XP and tokens. */
  collection?: Collection;
}

export interface CardBuild {
  id: string;
  items: number[];
  /** Rune page unlocked with the items (OP.GG ids and French names). */
  runes?: import("./builds").RunePage;
}

/** A champion card: owning it lets you play the champion and progress. */
export interface Card {
  champ: string;
  /** 1 bronze, 2 silver, 3 gold: each new capture of an owned champion upgrades it. */
  tier: number;
  /** Builds unlocked on this champion, among its most played ones. */
  builds: CardBuild[];
  /** Builds still to draw (filled in after the game, once the stats are fetched). */
  pendingBuilds?: number;
  from: "starter" | "capture" | "gift" | "team";
  at: number;
  /** Games, wins, kills and XP earned while playing this champion (champion level). */
  games?: number;
  wins?: number;
  kills?: number;
  xp?: number;
}

export interface Collection {
  starter?: string;
  cards: Card[];
  /** Total XP of the weekend; the level is derived from it. */
  xp: number;
  /** Kills in a row without a capture. */
  pity: number;
  tokens: { build: number; impose: number; mode: number };
  mvps: number;
  /** Fixed-pool players (LePalouf) keep their captures here to offer them. */
  gifts?: string[];
  /** Secrets found on the villa map. */
  eggs?: string[];
  /** Map places already reached (each triggers once). */
  eventsSeen?: string[];
  /** Map places reached whose effect is still to set up (at the next Synchro or action). */
  pendingSpots?: string[];
}

/** Champion and/or role and/or build imposed on a player for their next game. */
export interface Imposition {
  id: string;
  target: string;
  by: string;
  champ?: string;
  role?: string;
  build?: CardBuild;
  reason: "mvp" | "token" | "map";
  /** For "map": who it comes from, shown instead of a player (e.g. "Ahri, rencontrée sur les quais"). */
  from?: string;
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

/** One villa player in a game. Fields after pentas are missing on games recorded before the detail. */
export interface TrackedGame {
  puuid: string;
  champion: string;
  win: boolean;
  k: number;
  d: number;
  a: number;
  pentas?: number;
  team?: number;
  position?: string;
  /** Final inventory (item ids) and keystone rune. */
  items?: number[];
  keystone?: number;
  cs?: number;
  gold?: number;
  damage?: number;
  vision?: number;
  /** False when the game did not count (champion outside the collection). */
  counted?: boolean;
  /** Points earned in this game. */
  points?: number;
  /** XP earned in this game. */
  xp?: number;
  /** Champions captured in this game (new card, upgrade, or card to offer). */
  captures?: { champ: string; result: "new" | "upgrade" | "gift" }[];
  /** Map places reached thanks to this game. */
  spots?: string[];
}

export interface MatchRecord {
  id: string;
  start: number;
  duration: number;
  mode: string;
  tracked: TrackedGame[];
  /** The other players of the game (not from the villa), for the detail. Missing on old games. */
  others?: { champion: string; team: number; win: boolean; k: number; d: number; a: number }[];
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
  /** Collection mode: on once the starters are drawn. */
  collectionOn?: boolean;
  /** Impositions waiting for the target's next game. */
  imposed?: Imposition[];
  /** The last MVP picks the boulet's champion and role for the next game. */
  mvpOrder?: { by: string; target: string; matchId: string };
  /** Game mode picked with a "Choix du mode" token. */
  mode?: { by: string; mode: string; at: number };
  /** Team collection milestones already reached. */
  teamMilestones?: number[];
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
