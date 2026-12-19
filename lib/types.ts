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

/** A build announced for a single loan, never added to the player's cards. */
export interface LoanBuild {
  build: CardBuild;
  at: number;
}

/** Periods when a personal draw was set aside by a collective challenge. */
interface Deferrable {
  pauses?: { from: number; until: number }[];
}

export interface Pending extends Deferrable {
  key: string;
  createdAt: number;
  /** Roulette only: optional role (teamPosition) for players with a fixed champion pool. */
  role?: string;
  /** Theme only: champion lent to a collector who owns no card that fits (puuid -> champion). */
  loans?: Record<string, string>;
  loanBuilds?: Record<string, LoanBuild>;
  /** Frozen list for group themes (one chosen letter or region). */
  group?: string;
  fits?: string[];
  recommended?: Record<string, string>;
  /** Personal or group chest. */
  loanBuild?: LoanBuild;
}

export interface Account {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export type StarterRole = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface Player {
  puuid: string;
  gameName: string;
  tagLine: string;
  /** Extra Riot accounts (smurfs) whose games count for this player. */
  alts?: Account[];
  profileIcon?: number;
  /** Fixed champion pool (ddragon ids): roulette only uses these. */
  pool?: string[];
  /** Defaults to the account's role. FREE allows an unrestricted draw. */
  starterPreference?: StarterRole | "FREE";
  birthday?: boolean;
  roulette?: Pending; // key = champion id
  contract?: Pending; // Legacy draws can finish once, privately.
  /** Chest re-rolls. */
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
  /** 1 Bronze to 9 Challenger. Promotions come from games on this card. */
  tier: number;
  /** Missing on old cards, which keep the minimum for their saved tier. */
  rankMarks?: number;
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
  /** Eligible kills and assists since the last capture. */
  pity: number;
  /** Optional off-road destination for the next eligible game. */
  hunt?: { region: import("./regions").RegionId; at: number };
  tokens: { build: number; impose: number; mode: number };
  mvps: number;
  /** Fixed-pool players (LePalouf): a copy of each capture to offer (the card stays in `cards`). */
  gifts?: string[];
  giftsSent?: number;
  /** Secrets found on the villa map. */
  eggs?: string[];
  /** Separate from the ten shared Atlas / Relief secrets. */
  treasures?: import("./treasures").TreasureId[];
  /** Map places already reached (each triggers once). */
  eventsSeen?: string[];
  /** Map places reached whose effect is still to set up (at the next Synchro or action). */
  pendingSpots?: string[];
}

/** Champion and/or role and/or build imposed on a player for their next game. */
export interface Imposition extends Deferrable {
  id: string;
  target: string;
  by: string;
  champ?: string;
  role?: string;
  build?: CardBuild;
  loanBuild?: LoanBuild;
  reason: "mvp" | "token" | "map";
  /** For "map": who it comes from, shown instead of a player (e.g. "Ahri, rencontrée sur les quais"). */
  from?: string;
  spotId?: string;
  at: number;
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
  /** Individual XP contributions, absent on older records. */
  rewards?: { label: string; xp: number }[];
  /** Personal card progression, kept separately from captures and Elo. */
  cardRank?: import("./card-rank").CardRankGain;
  /** "upgrade" is retained for replays of matches before card ranks. */
  captures?: { champ: string; result: "new" | "upgrade" | "gift" | "plan" }[];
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
  heist?: import("./heist").HeistResult;
}

export interface Config {
  regional: Regional;
  startTime: number; // ms
  /** Remains in force even after deleting the preceding archive. */
  previousClosedAt?: number;
  riotKey?: string;
  keyUpdatedAt?: number;
}

/** Reverse draft: someone else picks your champion. Keyed by the player who must play it. */
export interface DraftPick {
  by: string; // puuid of the player who picks
  champ?: string;
  loanBuild?: LoanBuild;
  at?: number; // when the champion was picked
}

/** What the pre-game draw picked to spice up the next game. */
export type ActivityKey = "theme" | "draft" | "roulette" | "heist";
export interface Activity {
  key: ActivityKey | "contracts"; // old announcements are ignored
  /** What exactly was drawn, e.g. the theme's name. */
  detail?: string;
  createdAt: number;
}

export interface Weekend {
  id: number;
  name: string;
  closedAt?: number;
}

/** Only this index travels with the active game. Results are stored separately. */
export interface WeekendArchive extends Weekend {
  startTime: number;
  closedAt: number;
  games: number;
  players: number;
}

export interface State {
  config: Config;
  /** Existing villas without an id are the first weekend. */
  weekend?: Weekend;
  archives?: WeekendArchive[];
  players: Player[];
  theme?: Pending;
  heist?: { createdAt: number };
  /** Separate from personal chests, which remain available afterwards. */
  chests?: { createdAt: number; draws: Record<string, Pending> };
  draft?: { createdAt: number; picks: Record<string, DraftPick> };
  /** Pre-game draw; a new one is allowed once a game has been played since. */
  activity?: Activity;
  /** Collection mode: on once the starters are drawn. */
  collectionOn?: boolean;
  /** Impositions waiting for the target's next game. */
  imposed?: Imposition[];
  /** The last MVP picks the boulet's champion and role for the next game. */
  mvpOrder?: { by: string; target: string; matchId: string };
  /** Game mode picked with a "Choix du mode" token. */
  mode?: { by: string; mode: string; key?: ActivityKey | "contracts"; spotId?: string; at: number };
  /** Team collection milestones already reached. */
  teamMilestones?: number[];
  /** Group events already launched, once per villa. */
  mapModes?: string[];
  processed: string[];
  matches: MatchRecord[];
  ledger: LedgerEntry[];
  lastSync?: number;
  lastSyncError?: string;
}

export interface ChampInfo {
  id: string;
  name: string;
  tags: string[];
  range: number;
}
