import { addCapture, applyCollection, gameCounts, type CollectionInput } from "./collection";
import type {
  BetCategory,
  BingoCell,
  ChampInfo,
  LedgerEntry,
  MatchRecord,
  MatchSummary,
  PartSummary,
  State,
  TrophyKey,
  ActivityKey,
} from "./types";

/* ------------------------------------------------------------------ */
/* Pools                                                               */
/* ------------------------------------------------------------------ */

type Test = (p: PartSummary, m: MatchSummary) => boolean;

const minutes = (m: MatchSummary) => Math.max(1, m.duration / 60);
const teammates = (p: PartSummary, m: MatchSummary) =>
  m.participants.filter((x) => x.teamId === p.teamId);

export const BINGO: Record<string, { label: string; test: Test }> = {
  deathless: { label: "0 mort", test: (p) => p.deaths === 0 },
  kills10: { label: "10 kills ou +", test: (p) => p.kills >= 10 },
  assists15: { label: "15 assists ou +", test: (p) => p.assists >= 15 },
  cs200: { label: "200 CS ou +", test: (p) => p.cs >= 200 },
  firstBlood: { label: "First blood", test: (p) => p.firstBlood },
  double: { label: "Double kill", test: (p) => p.doubles > 0 },
  triple: { label: "Triple kill", test: (p) => p.triples > 0 },
  vision40: { label: "Score de vision 40+", test: (p) => p.vision >= 40 },
  pinks3: { label: "3 Pink wards achetées", test: (p) => p.pinks >= 3 },
  dmg25k: { label: "25k dégâts aux champions", test: (p) => p.damage >= 25000 },
  kda5: {
    label: "KDA 5 ou +",
    test: (p) => (p.kills + p.assists) / Math.max(1, p.deaths) >= 5,
  },
  fastWin: { label: "Gagner en moins de 25 min", test: (p, m) => p.win && m.duration < 25 * 60 },
  longGame: { label: "Game de 40 min ou +", test: (_p, m) => m.duration >= 40 * 60 },
  turrets2: { label: "Détruire 2 tours", test: (p) => p.turrets >= 2 },
  soloKill: { label: "Solo kill", test: (p) => p.soloKills >= 1 },
  steal: { label: "Voler un objectif épique", test: (p) => p.steals >= 1 },
  gold15k: { label: "15k golds", test: (p) => p.gold >= 15000 },
  feeder: { label: "10 morts ou + (aïe)", test: (p) => p.deaths >= 10 },
  kp70: { label: "70% de participation aux kills", test: (p) => p.killParticipation >= 0.7 },
  tank30k: { label: "Encaisser 30k dégâts", test: (p) => p.damageTaken >= 30000 },
  heal8k: { label: "Soigner 8k", test: (p) => p.heal >= 8000 },
  cc40: { label: "40s de contrôle infligé", test: (p) => p.ccTime >= 40 },
  wards5: { label: "Détruire 5 wards", test: (p) => p.wardsKilled >= 5 },
  dragon: { label: "Tuer un dragon soi-même", test: (p) => p.dragons >= 1 },
  baron: { label: "Last-hit le Baron", test: (p) => p.barons >= 1 },
  csmin8: { label: "8 CS/min", test: (p, m) => p.cs / minutes(m) >= 8 },
  win: { label: "Gagner une game", test: (p) => p.win },
  topDmg: {
    label: "Top dégâts de l'équipe",
    test: (p, m) => teammates(p, m).every((t) => t.damage <= p.damage),
  },
  zeroKillWin: { label: "Gagner avec 0 kill", test: (p) => p.win && p.kills === 0 },
  support: { label: "Jouer support", test: (p) => p.position === "UTILITY" },
};

export const CONTRACTS: Record<string, { label: string; test: Test }> = {
  pacifist: {
    label: "Gagner avec plus d'assists que de kills (x2)",
    test: (p) => p.win && p.assists >= p.kills * 2,
  },
  pinks: { label: "Acheter au moins 4 Pink wards", test: (p) => p.pinks >= 4 },
  clean: {
    label: "Faire 5 kills ou + en mourant 3 fois max",
    test: (p) => p.kills >= 5 && p.deaths <= 3,
  },
  carry: {
    label: "Finir top dégâts de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.damage <= p.damage),
  },
  tank: {
    label: "Finir celui qui a le plus encaissé de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.damageTaken <= p.damageTaken),
  },
  farmer: { label: "Atteindre 7 CS/min", test: (p, m) => p.cs / minutes(m) >= 7 },
  hunter: { label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
  eye: { label: "Score de vision supérieur à 1,5/min", test: (p, m) => p.vision / minutes(m) >= 1.5 },
  multi: { label: "Faire au moins un double kill", test: (p) => p.doubles >= 1 },
  everywhere: { label: "Participer à 65% des kills de l'équipe", test: (p) => p.killParticipation >= 0.65 },
  demolition: { label: "Détruire 2 tours toi-même", test: (p) => p.turrets >= 2 },
  survivor: { label: "Mourir 2 fois maximum", test: (p) => p.deaths <= 2 },
  rich: {
    label: "Finir le plus riche de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.gold <= p.gold),
  },
  ccKing: { label: "Infliger 30s de contrôle", test: (p) => p.ccTime >= 30 },
};

/* ------------------------------------------------------------------ */
/* Champion-specific challenges, for players with a fixed pool          */
/* ------------------------------------------------------------------ */

export const ROLES: Record<string, string> = { TOP: "Top", JUNGLE: "Jungle", MIDDLE: "Mid", BOTTOM: "ADC", UTILITY: "Support" };

type Def = { key: string; label: string; test: Test };
const topOfTeam = (f: (x: PartSummary) => number): Test => (p, m) => teammates(p, m).every((t) => f(t) <= f(p));

/** Signature challenges (harder, used for secret contracts and bingo). */
const SIGNATURE: Record<string, Def[]> = {
  veigar: [
    { key: "cage", label: "La cage ! 25s de contrôle infligé", test: (p) => p.ccTime >= 25 },
    { key: "evil", label: "Top dégâts de la game", test: (p, m) => m.participants.every((t) => t.damage <= p.damage) },
    { key: "stacks", label: "12 kills ou plus", test: (p) => p.kills >= 12 },
    { key: "burst", label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
    { key: "tiny", label: "Gagner en mourant 3 fois max", test: (p) => p.win && p.deaths <= 3 },
    { key: "nuke", label: "30k dégâts aux champions", test: (p) => p.damage >= 30000 },
  ],
  urgot: [
    { key: "exec", label: "Deux solo kills (exécution !)", test: (p) => p.soloKills >= 2 },
    { key: "wall", label: "Encaisser 35k dégâts", test: (p) => p.damageTaken >= 35000 },
    { key: "towers", label: "Détruire 2 tours", test: (p) => p.turrets >= 2 },
    { key: "carry", label: "Top dégâts de ton équipe", test: topOfTeam((x) => x.damage) },
    { key: "reaper", label: "8 kills ou plus", test: (p) => p.kills >= 8 },
    { key: "fear", label: "Infliger 30s de contrôle", test: (p) => p.ccTime >= 30 },
  ],
};
const SIGNATURE_DEFAULT: Def[] = [
  { key: "carry", label: "Top dégâts de ton équipe", test: topOfTeam((x) => x.damage) },
  { key: "solo", label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
  { key: "kills", label: "10 kills ou plus", test: (p) => p.kills >= 10 },
  { key: "clean", label: "Gagner en mourant 3 fois max", test: (p) => p.win && p.deaths <= 3 },
];
/** Easier per-champion cells to fill a bingo grid. */
const CHAMP_CELLS: Def[] = [
  { key: "win", label: "Gagner", test: (p) => p.win },
  { key: "deathless", label: "0 mort", test: (p) => p.deaths === 0 },
  { key: "kills10", label: "10 kills ou +", test: (p) => p.kills >= 10 },
  { key: "kda5", label: "KDA 5 ou +", test: (p) => (p.kills + p.assists) / Math.max(1, p.deaths) >= 5 },
  { key: "double", label: "Double kill", test: (p) => p.doubles > 0 },
  { key: "triple", label: "Triple kill", test: (p) => p.triples > 0 },
  { key: "fb", label: "First blood", test: (p) => p.firstBlood },
  { key: "assists10", label: "10 assists ou +", test: (p) => p.assists >= 10 },
  { key: "cs150", label: "150 CS ou +", test: (p) => p.cs >= 150 },
  { key: "kp60", label: "60% de participation aux kills", test: (p) => p.killParticipation >= 0.6 },
];

const sigKey = (champ: string, key: string) => `sig:${champ}:${key}`;
const onChamp = (champ: string, d: Def): Def => ({
  key: sigKey(champ, d.key),
  label: `${champ} : ${d.label}`,
  test: (p, m) => p.champion.toLowerCase() === champ.toLowerCase() && d.test(p, m),
});
const signatureOf = (champ: string) => SIGNATURE[champ.toLowerCase()] ?? SIGNATURE_DEFAULT;

export function poolContracts(pool: string[]): Def[] {
  return pool.flatMap((c) => signatureOf(c).map((d) => onChamp(c, d)));
}
function poolCells(pool: string[]): Def[] {
  return pool.flatMap((c) => [...signatureOf(c), ...CHAMP_CELLS].map((d) => onChamp(c, d)));
}
function sigDef(key: string, withCells: boolean): Def | undefined {
  const [, champ, k] = key.split(":");
  const list = withCells ? [...signatureOf(champ), ...CHAMP_CELLS] : signatureOf(champ);
  const d = list.find((x) => x.key === k);
  return d && onChamp(champ, d);
}
export const contractDef = (key: string) => (key.startsWith("sig:") ? sigDef(key, false) : CONTRACTS[key]);
export const bingoDef = (key: string) => (key.startsWith("sig:") ? sigDef(key, true) : BINGO[key]);

// Data Dragon has no species or ability tags: these lists are checked by hand (Data Dragon ids).
// Yordles per Riot's Universe bios (Smolder is a dragon, Yuumi a cat).
export const YORDLES = [
  "Amumu", "Corki", "Fizz", "Gnar", "Heimerdinger", "Kennen", "Kled", "Lulu", "Poppy", "Rumble",
  "Teemo", "Tristana", "Veigar", "Vex", "Ziggs",
];

/** Ultimates that reach the whole map, plus the very long range ones (TF, Pantheon, Nocturne, Galio, Ryze, Taliyah). */
export const GLOBAL_ULTS = [
  "Ashe", "Draven", "Ezreal", "Gangplank", "Jinx", "Karthus", "Senna", "Shen", "Soraka",
  "TwistedFate", "Pantheon", "Nocturne", "Galio", "Ryze", "Taliyah",
];

/** A knock-up or knockback somewhere in the kit. */
export const BUMPS = [
  "Aatrox", "Alistar", "AurelionSol", "Azir", "Blitzcrank", "Braum", "Chogath", "Draven", "Fizz", "Galio",
  "Gnar", "Gragas", "Hecarim", "Janna", "JarvanIV", "Jayce", "Kalista", "KSante", "LeeSin", "Lulu",
  "Malphite", "Maokai", "Milio", "MonkeyKing", "Nami", "Nautilus", "Nunu", "Ornn", "Poppy", "Quinn",
  "Rakan", "Rammus", "RekSai", "Rell", "Riven", "Sejuani", "Shyvana", "Singed", "Sion", "Sylas",
  "Syndra", "TahmKench", "Taliyah", "Thresh", "Tristana", "Urgot", "Vayne", "Vi", "XinZhao", "Yasuo",
  "Yone", "Zac", "Ziggs", "Zyra",
];

/** Big bodies. */
export const BIG = [
  "Alistar", "AurelionSol", "Braum", "Chogath", "DrMundo", "Galio", "Gragas", "Hecarim", "Ivern",
  "Malphite", "Maokai", "Mordekaiser", "Nasus", "Nautilus", "Nunu", "Ornn", "Renekton", "Sion",
  "Skarner", "TahmKench", "Trundle", "Urgot", "Volibear", "Zac",
];

/** Home region per Riot's Universe site. Unaffiliated champions (Bard, Ryze, Jax…) are left out. */
export const REGIONS: Record<string, string[]> = {
  "Bandle City": ["Corki", "Lulu", "Rumble", "Teemo", "Tristana", "Veigar", "Yuumi"],
  Bilgewater: ["Fizz", "Gangplank", "Graves", "Illaoi", "MissFortune", "Nautilus", "Nilah", "Pyke", "TahmKench", "TwistedFate"],
  Demacia: ["Fiora", "Galio", "Garen", "JarvanIV", "Kayle", "Lucian", "Lux", "Morgana", "Poppy", "Quinn", "Shyvana", "Sona", "Sylas", "Vayne", "XinZhao"],
  Freljord: ["Anivia", "Ashe", "Aurora", "Braum", "Gnar", "Gragas", "Lissandra", "Nunu", "Olaf", "Ornn", "Sejuani", "Trundle", "Tryndamere", "Udyr", "Volibear"],
  Ionia: ["Ahri", "Akali", "Hwei", "Irelia", "Ivern", "Jhin", "Karma", "Kayn", "Kennen", "LeeSin", "Lillia", "MasterYi", "MonkeyKing", "Rakan", "Sett", "Shen", "Syndra", "Varus", "Xayah", "Yasuo", "Yone", "Yunara", "Zed"],
  Ixtal: ["Malphite", "Milio", "Neeko", "Nidalee", "Qiyana", "Rengar", "Skarner", "Zyra"],
  Noxus: ["Ambessa", "Briar", "Cassiopeia", "Darius", "Draven", "Elise", "Katarina", "Kled", "Leblanc", "Mel", "Mordekaiser", "Rell", "Riven", "Samira", "Sion", "Swain", "Talon", "Vladimir"],
  Piltover: ["Caitlyn", "Camille", "Ezreal", "Heimerdinger", "Jayce", "Orianna", "Seraphine", "Vi"],
  "Îles obscures": ["Gwen", "Hecarim", "Kalista", "Karthus", "Maokai", "Thresh", "Vex", "Viego", "Yorick"],
  Shurima: ["Akshan", "Amumu", "Azir", "KSante", "Naafiri", "Nasus", "Rammus", "Renekton", "Sivir", "Taliyah", "Xerath"],
  Targon: ["Aphelios", "AurelionSol", "Diana", "Leona", "Pantheon", "Soraka", "Taric", "Zoe"],
  "Le Néant": ["Belveth", "Chogath", "Kaisa", "Kassadin", "Khazix", "KogMaw", "Malzahar", "RekSai", "Velkoz"],
  Zaun: ["Blitzcrank", "DrMundo", "Ekko", "Janna", "Jinx", "Renata", "Singed", "Twitch", "Urgot", "Viktor", "Warwick", "Zac", "Zeri", "Ziggs"],
};

type ThemeTest = (champs: string[], info: (c: string) => ChampInfo | undefined) => boolean;

const inList = (list: string[]): ThemeTest => {
  const set = new Set(list.map((x) => x.toLowerCase()));
  return (champs) => champs.every((c) => set.has(c.toLowerCase()));
};

// Data Dragon lists a main class first, then a secondary one (Varus: Marksman, Mage).
// Only the main class counts, otherwise marksmen with magic damage show up as mages.
const allTag = (tag: string): ThemeTest => (champs, info) =>
  champs.every((c) => info(c)?.tags[0] === tag);

/** All champions come from one same region. */
const sameRegion: ThemeTest = (champs) =>
  Object.values(REGIONS).some((ids) => {
    const set = new Set(ids.map((x) => x.toLowerCase()));
    return champs.every((c) => set.has(c.toLowerCase()));
  });

/**
 * perChamp: false when the theme is about the whole team (any champion can fit).
 * groups: champions listed by group instead of one flat list (mirror compo).
 */
export const THEMES: Record<string, { label: string; test: ThemeTest; perChamp?: false; hint?: string; groups?: Record<string, string[]> }> = {
  yordles: { label: "Que des yordles", test: inList(YORDLES) },
  avengers: { label: "Avengers : que des ultimes globaux (ou presque)", test: inList(GLOBAL_ULTS) },
  mirror: {
    label: "Compo miroir : tous de la même région",
    test: sameRegion,
    perChamp: false,
    hint: "Mettez-vous d'accord sur une région, puis chacun prend un champion de cette région.",
    groups: REGIONS,
  },
  bump: { label: "Compo bump : un knock-up ou un recul dans le kit", test: inList(BUMPS) },
  big: { label: "Compo gros : que des gros champions", test: inList(BIG) },
  letter: {
    label: "Tous des champions qui commencent par la même lettre",
    test: (c) => new Set(c.map((x) => x[0]?.toLowerCase())).size === 1,
    perChamp: false,
    hint: "Tous les champions marchent : mettez-vous d'accord sur une lettre.",
  },
  mages: { label: "Que des mages", test: allTag("Mage") },
  assassins: { label: "Que des assassins", test: allTag("Assassin") },
  tanks: { label: "Que des tanks", test: allTag("Tank") },
  marksmen: { label: "Que des tireurs (5 ADC !)", test: allTag("Marksman") },
  melee: {
    label: "Que des champions de mêlée",
    test: (c, info) => c.every((x) => (info(x)?.range ?? 999) < 300),
  },
  short: { label: "Noms de 4 lettres maximum", test: (c, info) => c.every((x) => (info(x)?.name ?? x).replace(/[^a-z]/gi, "").length <= 4) },
};

export const GAGES = [
  "fait la vaisselle",
  "va chercher les boissons pour tout le monde",
  "choisit la musique de personne pendant 1h (silence !)",
  "doit appeler tout le monde « Invocateur » jusqu'à la prochaine game",
  "prépare le prochain café / thé",
  "fait 20 pompes",
  "joue la prochaine game avec le champion choisi par les autres",
  "débarrasse la table",
  "porte un accessoire ridicule pendant la prochaine game",
  "fait un discours d'excuse dramatique à l'équipe",
];

export const BET_LABELS: Record<BetCategory, string> = {
  kills: "Qui fera le plus de kills ?",
  deaths: "Qui mourra le plus ?",
  damage: "Qui fera le plus de dégâts ?",
  vision: "Qui aura le meilleur score de vision ?",
  cs: "Qui fera le plus de CS ?",
};

export const POINTS = {
  win: 1,
  mvp: 2,
  penta: 10,
  quadra: 5,
  roulettePlayed: 2,
  rouletteWin: 3,
  contract: 4,
  bet: 2,
  theme: 3,
  bingoCell: 1,
  bingoLine: 3,
  bingoFull: 10,
  draft: 3,
  king: 3,
};

/** Chest re-rolls a player can hold at once. */
export const REROLL_MAX = 3;

export const ACTIVITIES: Record<ActivityKey, { label: string; hint: string }> = {
  theme: { label: "Thème imposé", hint: "Toute l'équipe doit respecter le thème tiré." },
  draft: { label: "Draft inversée", hint: "Chacun choisit le champion d'un autre." },
  bet: { label: "Pari", hint: "Tout le monde pronostique avant la game." },
  roulette: { label: "Coffre pour tous", hint: "Chacun reçoit un champion au hasard." },
  contracts: { label: "Contrats secrets", hint: "Chacun pioche un objectif caché." },
};

export const TROPHIES: Record<TrophyKey, string> = {
  mvp: "MVP du week-end",
  feeder: "Roi du feed",
  penta: "Plus gros pentakill raté",
  play: "Plus beau play",
  tilt: "Plus beau tilt",
  vocal: "Meilleur vocal",
};

/** KDA used to crown the king of a game. */
export const kda = (p: { kills: number; deaths: number; assists: number }) => (p.kills + p.assists) / Math.max(1, p.deaths);

/**
 * Reverse draft: every player without a fixed pool gets a champion picked by someone else.
 * Fixed-pool players are never picked for, but they do pick for someone.
 * Returns target puuid -> picker puuid.
 */
export function drawDraft(players: { puuid: string; pool?: string[] }[], rnd = Math.random): Record<string, string> {
  const targets = players.filter((p) => !p.pool?.length).map((p) => p.puuid);
  const fixed = players.filter((p) => p.pool?.length).map((p) => p.puuid);
  if (targets.length === 0 || players.length < 2) return {};
  for (let attempt = 0; attempt < 500; attempt++) {
    const pickers = shuffle(players.map((p) => p.puuid), rnd).slice(0, targets.length);
    if (targets.some((t, i) => pickers[i] === t)) continue;
    // Fixed-pool players must get someone to pick for (as long as there are enough targets).
    if (fixed.length <= targets.length && fixed.some((f) => !pickers.includes(f))) continue;
    return Object.fromEntries(targets.map((t, i) => [t, pickers[i]]));
  }
  return {};
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function shuffle<T>(arr: T[], rnd = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = <T,>(arr: T[], rnd = Math.random): T => arr[Math.floor(rnd() * arr.length)];

export function newBingo(rnd = Math.random, pool?: string[]): BingoCell[] {
  const keys = pool?.length ? poolCells(pool).map((d) => d.key) : Object.keys(BINGO);
  return shuffle(keys, rnd)
    .slice(0, 16)
    .map((key) => ({ key }));
}

/** Roulette draw: any champion, or for a fixed-pool player one of theirs plus a random role. */
export function rouletteDraw(champions: string[], pool: string[] | undefined, rnd = Math.random) {
  if (pool?.length) return { key: pick(pool, rnd), role: pick(Object.keys(ROLES), rnd) };
  return { key: pick(champions, rnd) };
}

const LINES: number[][] = (() => {
  const l: number[][] = [];
  for (let i = 0; i < 4; i++) {
    l.push([0, 1, 2, 3].map((j) => i * 4 + j));
    l.push([0, 1, 2, 3].map((j) => j * 4 + i));
  }
  l.push([0, 5, 10, 15], [3, 6, 9, 12]);
  return l;
})();

export function bingoScore(cells: BingoCell[]) {
  const done = cells.map((c) => !!c.doneMatch);
  const count = done.filter(Boolean).length;
  const lines = LINES.filter((l) => l.every((i) => done[i])).length;
  const full = count === 16;
  return {
    count,
    lines,
    full,
    points: count * POINTS.bingoCell + lines * POINTS.bingoLine + (full ? POINTS.bingoFull : 0),
  };
}

export function scoreFor(p: PartSummary, m: MatchSummary): number {
  const team = teammates(p, m);
  const teamDmg = team.reduce((s, t) => s + t.damage, 0) || 1;
  const kda = (p.kills + p.assists) / Math.max(1, p.deaths);
  return kda + (p.damage / teamDmg) * 10 + (p.vision / minutes(m)) * 2 + (p.win ? 2 : 0);
}

export function totals(state: State) {
  return state.players
    .map((pl) => {
      const ledger = state.ledger.filter((e) => e.puuid === pl.puuid).reduce((s, e) => s + e.points, 0);
      const bingo = bingoScore(pl.bingo);
      const games = state.matches.filter((m) => m.tracked.some((t) => t.puuid === pl.puuid));
      return {
        puuid: pl.puuid,
        name: pl.gameName,
        points: ledger + bingo.points,
        bingo,
        games: games.length,
        wins: games.filter((m) => m.tracked.find((t) => t.puuid === pl.puuid)?.win).length,
        mvps: state.matches.filter((m) => m.mvp === pl.puuid).length,
        boulets: state.matches.filter((m) => m.boulet === pl.puuid).length,
        lastChampion: games[0]?.tracked.find((t) => t.puuid === pl.puuid)?.champion,
        profileIcon: pl.profileIcon,
        birthday: !!pl.birthday,
        accounts: 1 + (pl.alts?.length ?? 0),
      };
    })
    .sort((a, b) => b.points - a.points);
}

/* ------------------------------------------------------------------ */
/* Match processing                                                    */
/* ------------------------------------------------------------------ */

export function processMatch(
  state: State,
  m: MatchSummary,
  champInfo: (c: string) => ChampInfo | undefined,
  rnd = Math.random,
  input: CollectionInput = {},
): void {
  if (state.processed.includes(m.id)) return;
  state.processed.push(m.id);

  const byPuuid = new Map(state.players.map((p) => [p.puuid, p]));
  // Games played on a linked account count for the main player.
  // The summoner icon follows the main account only (games arrive oldest first, so the latest wins).
  for (const p of m.participants) {
    const pl = byPuuid.get(p.puuid);
    if (pl && p.profileIcon != null) pl.profileIcon = p.profileIcon;
  }
  const alias = new Map(state.players.flatMap((p) => (p.alts ?? []).map((a) => [a.puuid, p.puuid] as const)));
  if (alias.size) m = { ...m, participants: m.participants.map((p) => (alias.has(p.puuid) ? { ...p, puuid: alias.get(p.puuid)! } : p)) };
  const tracked = m.participants.filter((p) => byPuuid.has(p.puuid));
  // Ignore remakes and games played before the weekend started.
  if (tracked.length === 0 || m.duration < 300 || m.start < state.config.startTime) return;

  const nameOf = (puuid: string) => byPuuid.get(puuid)?.gameName ?? "?";
  const ledger: LedgerEntry[] = [];
  const add = (puuid: string, points: number, label: string) =>
    ledger.push({ puuid, points, label, matchId: m.id, at: m.start });
  const notes: string[] = [];
  const reroll = (puuid: string, why: string) => {
    const pl = byPuuid.get(puuid);
    if (!pl || (pl.rerolls ?? 0) >= REROLL_MAX) return;
    pl.rerolls = (pl.rerolls ?? 0) + 1;
    notes.push(`🎟️ ${pl.gameName} gagne une relance de coffre (${why})`);
  };

  const rec: MatchRecord = {
    id: m.id,
    start: m.start,
    duration: m.duration,
    mode: m.mode,
    tracked: tracked.map((p) => ({
      puuid: p.puuid,
      champion: p.champion,
      win: p.win,
      k: p.kills,
      d: p.deaths,
      a: p.assists,
      ...(p.pentas ? { pentas: p.pentas } : {}),
      team: p.teamId,
      position: p.position || undefined,
      items: p.items?.filter((x) => x > 0),
      keystone: p.keystone,
      cs: p.cs,
      gold: p.gold,
      damage: p.damage,
      vision: p.vision,
    })),
    others: m.participants
      .filter((p) => !byPuuid.has(p.puuid))
      .map((p) => ({ champion: p.champion, team: p.teamId, win: p.win, k: p.kills, d: p.deaths, a: p.assists })),
    notes,
  };
  // Where each player stood before the game, to tell what it brought (captures, XP, map places).
  const before = new Map(
    tracked.map((p) => {
      const c = byPuuid.get(p.puuid)!.collection;
      return [p.puuid, {
        tiers: new Map((c?.cards ?? []).map((x) => [x.champ, x.tier])),
        gifts: c?.gifts?.length ?? 0,
        xp: c?.xp ?? 0,
        seen: c?.eventsSeen?.length ?? 0,
      }] as const;
    }),
  );

  // Collection rule: a game played outside your collection gives neither points nor captures.
  const countsMap = new Map(tracked.map((p) => [p.puuid, gameCounts(state, byPuuid.get(p.puuid)!, p.champion, m.start)]));
  const counts = (puuid: string) => countsMap.get(puuid) !== false;

  for (const p of tracked) {
    const pl = byPuuid.get(p.puuid)!;
    if (!counts(p.puuid)) {
      notes.push(`🚫 ${pl.gameName} a joué ${p.champion}, hors de sa collection : partie non comptée`);
      continue;
    }
    if (p.win) add(p.puuid, POINTS.win, "Victoire");

    if (p.pentas > 0) {
      add(p.puuid, POINTS.penta * p.pentas, "PENTAKILL");
      notes.push(`🔥 PENTAKILL de ${pl.gameName} !`);
    } else if (p.quadras > 0) {
      add(p.puuid, POINTS.quadra * p.quadras, "Quadrakill");
      notes.push(`⚡ Quadrakill de ${pl.gameName}`);
    }

    // Bingo
    for (const cell of pl.bingo) {
      if (!cell.doneMatch && bingoDef(cell.key)?.test(p, m)) cell.doneMatch = m.id;
    }

    // Roulette
    if (pl.roulette && m.start >= pl.roulette.createdAt) {
      const { role } = pl.roulette;
      const wanted = pl.roulette.key + (role ? ` ${ROLES[role] ?? role}` : "");
      if (p.champion.toLowerCase() === pl.roulette.key.toLowerCase() && (!role || p.position === role)) {
        add(p.puuid, POINTS.roulettePlayed, `Roulette : ${wanted} joué`);
        if (p.win) add(p.puuid, POINTS.rouletteWin, `Roulette : victoire avec ${wanted}`);
        notes.push(`🎰 ${pl.gameName} a joué ${wanted} (roulette)${p.win ? " et a gagné !" : ""}`);
        if (p.win) reroll(p.puuid, "victoire avec le coffre");
        // Collection: winning with the chest champion captures it (or upgrades the card).
        if (p.win && state.collectionOn && !pl.pool?.length) {
          const res = addCapture(pl, pl.roulette.key, m.start);
          const what = res === "new" ? "capture sa carte" : res === "upgrade" ? "améliore sa carte" : "a déjà sa carte au max";
          notes.push(`🃏 Coffre gagné : ${pl.gameName} ${what} ${pl.roulette.key}`);
        }
      } else {
        notes.push(`🎰 ${pl.gameName} n'a pas joué ${wanted} (roulette ratée)`);
      }
      pl.roulette = undefined;
    }

    // Secret contract
    if (pl.contract && m.start >= pl.contract.createdAt) {
      const c = contractDef(pl.contract.key);
      if (c) {
        const ok = c.test(p, m);
        if (ok) add(p.puuid, POINTS.contract, `Contrat : ${c.label}`);
        if (ok) reroll(p.puuid, "contrat réussi");
        notes.push(`🕵️ Contrat secret de ${pl.gameName} : « ${c.label} » ${ok ? "✅ réussi" : "❌ raté"}`);
      }
      pl.contract = undefined;
    }

    // Reverse draft: play the champion someone else picked for you.
    const dp = state.draft?.picks[p.puuid];
    if (dp?.champ && dp.at != null && m.start >= dp.at) {
      const ok = p.champion.toLowerCase() === dp.champ.toLowerCase();
      if (ok) add(p.puuid, POINTS.draft, `Draft inversée : ${dp.champ} joué`);
      notes.push(`🔄 Draft inversée : ${pl.gameName} ${ok ? "a bien joué" : "n'a pas joué"} ${dp.champ} (choisi par ${nameOf(dp.by)})`);
      delete state.draft!.picks[p.puuid];
      if (Object.keys(state.draft!.picks).length === 0) state.draft = undefined;
    }
  }

  // King's challenge: the champion imposed by the previous king.
  const king = state.king;
  if (king?.target && king.champ && king.at != null && m.start >= king.at) {
    const p = tracked.find((x) => x.puuid === king.target);
    if (p) {
      const ok = p.champion.toLowerCase() === king.champ.toLowerCase();
      if (ok) add(p.puuid, POINTS.king, `Défi du roi : ${king.champ} joué`);
      notes.push(`👑 Défi du roi : ${nameOf(p.puuid)} ${ok ? "a joué" : "n'a pas joué"} ${king.champ} (imposé par ${nameOf(king.puuid)})`);
      state.king = undefined;
    }
  }

  // Group challenges need at least 2 of us in the same game.
  if (tracked.length >= 2) {
    // Bet
    const bet = state.bet;
    if (bet && m.start >= bet.createdAt) {
      const key: Record<BetCategory, (p: PartSummary) => number> = {
        kills: (p) => p.kills,
        deaths: (p) => p.deaths,
        damage: (p) => p.damage,
        vision: (p) => p.vision,
        cs: (p) => p.cs,
      };
      const best = Math.max(...tracked.map(key[bet.category]));
      const winners = tracked.filter((p) => key[bet.category](p) === best).map((p) => p.puuid);
      const good = Object.entries(bet.predictions).filter(([, target]) => winners.includes(target));
      for (const [voter] of good) add(voter, POINTS.bet, `Pari gagné : ${BET_LABELS[bet.category]}`);
      notes.push(
        `🎲 ${BET_LABELS[bet.category]} → ${winners.map(nameOf).join(", ")}` +
          (good.length ? ` (bien vu : ${good.map(([v]) => nameOf(v)).join(", ")})` : " (personne n'avait vu ça)"),
      );
      state.bet = undefined;
    }

    // Theme
    const theme = state.theme;
    if (theme && m.start >= theme.createdAt) {
      const t = THEMES[theme.key];
      if (t) {
        // Fixed-pool players are exempt: they only need to be on one of their champions.
        const fixed = (p: PartSummary) => !!byPuuid.get(p.puuid)?.pool?.length;
        const poolOk = tracked.filter(fixed).every((p) => byPuuid.get(p.puuid)!.pool!.some((c) => c.toLowerCase() === p.champion.toLowerCase()));
        const others = tracked.filter((p) => !fixed(p)).map((p) => p.champion);
        const ok = poolOk && (others.length === 0 || t.test(others, champInfo));
        if (ok) for (const p of tracked) add(p.puuid, POINTS.theme, `Thème : ${t.label}`);
        notes.push(`🎭 Thème « ${t.label} » ${ok ? "✅ respecté" : "❌ pas respecté"}`);
      }
      state.theme = undefined;
    }

    // MVP / Boulet
    const scored = tracked.map((p) => ({ p, s: scoreFor(p, m) })).sort((a, b) => b.s - a.s);
    rec.mvp = scored[0].p.puuid;
    rec.boulet = scored[scored.length - 1].p.puuid;
    rec.gage = pick(GAGES, rnd);
    if (byPuuid.get(rec.boulet)?.pool?.length) rec.gage = rec.gage.replace("le champion choisi", "le poste choisi");
    add(rec.mvp, POINTS.mvp, "MVP de la game");
    reroll(rec.mvp, "MVP");

    // New king: best KDA of the game, unless a previous king's order is still waiting to be played.
    if (!state.king?.target || !state.king.champ) {
      const best = [...tracked].sort((a, b) => kda(b) - kda(a))[0];
      state.king = { puuid: best.puuid, matchId: m.id, kda: Math.round(kda(best) * 10) / 10 };
      notes.push(`👑 ${nameOf(best.puuid)} est roi de la game (KDA ${state.king.kda}) et impose un champion à un coéquipier`);
    }
  }

  // Boss (collective goals): count each of our teams once.
  const ourTeams = new Set(tracked.map((p) => p.teamId));
  for (const team of m.teams.filter((t) => ourTeams.has(t.teamId))) {
    if (team.win) state.boss.wins++;
    state.boss.barons += team.barons;
    state.boss.dragons += team.dragons;
  }
  for (const p of tracked) {
    state.boss.pentas += p.pentas;
    state.boss.kills += p.kills;
  }

  // The pre-game draw was for this game: a new one can be drawn.
  if (state.activity && m.start >= state.activity.createdAt) state.activity = undefined;

  applyCollection(state, m, tracked, counts, rec.mvp, notes, input, rnd);

  // The MVP picks the boulet's champion and role for the next game.
  if (rec.mvp && rec.boulet && rec.mvp !== rec.boulet && state.collectionOn) {
    state.mvpOrder = { by: rec.mvp, target: rec.boulet, matchId: m.id };
    notes.push(`🧭 ${nameOf(rec.mvp)} choisit le champion et le rôle de ${nameOf(rec.boulet)} pour la prochaine partie`);
  }

  const kept = ledger.filter((e) => counts(e.puuid));
  state.ledger.push(...kept);

  // What the game brought to each player, for the game detail.
  for (const t of rec.tracked) {
    if (!counts(t.puuid)) t.counted = false;
    t.points = kept.filter((e) => e.puuid === t.puuid).reduce((n, e) => n + e.points, 0);
    const c = byPuuid.get(t.puuid)?.collection;
    const b = before.get(t.puuid);
    if (!c || !b) continue;
    const caps: NonNullable<typeof t.captures> = [];
    for (const card of c.cards) {
      const was = b.tiers.get(card.champ);
      if (was == null) caps.push({ champ: card.champ, result: "new" });
      else if (card.tier > was) caps.push({ champ: card.champ, result: "upgrade" });
    }
    for (const g of (c.gifts ?? []).slice(b.gifts)) caps.push({ champ: g, result: "gift" });
    if (caps.length) t.captures = caps;
    if (c.xp > b.xp) t.xp = c.xp - b.xp;
    const spots = (c.eventsSeen ?? []).slice(b.seen);
    if (spots.length) t.spots = spots;
  }
  // Newest first; games arrive oldest first, but keep the order right whatever happens.
  state.matches.unshift(rec);
  state.matches.sort((a, b) => b.start - a.start);
}
