import { eloOf, rankOf } from "./elo";
import { addCapture, applyCollection, gameCounts, goalsFor, isGivenChamp, XP_PER_POINT, type CollectionInput } from "./collection";
import type {
  ChampInfo,
  LedgerEntry,
  MatchRecord,
  MatchSummary,
  PartSummary,
  State,
  ActivityKey,
} from "./types";

/* ------------------------------------------------------------------ */
/* Pools                                                               */
/* ------------------------------------------------------------------ */

type Test = (p: PartSummary, m: MatchSummary) => boolean;

const minutes = (m: MatchSummary) => Math.max(1, m.duration / 60);
const teammates = (p: PartSummary, m: MatchSummary) =>
  m.participants.filter((x) => x.teamId === p.teamId);

export const CONTRACTS: Record<string, { label: string; test: Test }> = {
  pacifist: {
    label: "Gagner avec au moins une assist et deux fois plus d’assists que de kills",
    test: (p) => p.win && p.assists > 0 && p.assists >= p.kills * 2,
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

/** Signature challenges (harder, used for the secret contracts of fixed-pool players). */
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
function sigDef(key: string): Def | undefined {
  const [, champ, k] = key.split(":");
  const d = signatureOf(champ).find((x) => x.key === k);
  return d && onChamp(champ, d);
}
export const contractDef = (key: string) => (key.startsWith("sig:") ? sigDef(key) : CONTRACTS[key]);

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

/** Challenge points: each one is worth +5 Elo (wins and MVP count in the game XP instead). */
export const POINTS = {
  win: 1,
  mvp: 2,
  penta: 10,
  quadra: 5,
  roulettePlayed: 2,
  rouletteWin: 3,
  contract: 4,
  theme: 3,
  draft: 3,
};

/** Chest re-rolls a player can hold at once. */
export const REROLL_MAX = 3;

export const ACTIVITIES: Record<ActivityKey, { label: string; hint: string }> = {
  theme: { label: "Thème imposé", hint: "Toute l'équipe doit respecter le thème tiré." },
  draft: { label: "Draft inversée", hint: "Chacun choisit le champion d'un autre." },
  roulette: { label: "Coffre pour tous", hint: "Chacun reçoit un champion au hasard." },
  contracts: { label: "Contrats secrets", hint: "Chacun pioche un objectif caché." },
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

/** Roulette draw: any champion, or for a fixed-pool player one of theirs plus a random role. */
export function rouletteDraw(champions: string[], pool: string[] | undefined, rnd = Math.random) {
  if (pool?.length) return { key: pick(pool, rnd), role: pick(Object.keys(ROLES), rnd) };
  return { key: pick(champions, rnd) };
}

export function scoreFor(p: PartSummary, m: MatchSummary): number {
  // No single stat can dominate. A support and a carry meeting their role
  // targets get the same credit for damage and vision.
  const g = goalsFor(p.position);
  const ratio = kda(p);
  const participation = Math.min(1, Math.max(0, p.killParticipation));
  const dmg = Math.min(1.5, p.damage / minutes(m) / g.dmg);
  const vision = Math.min(1.5, p.vision / minutes(m) / g.vision);
  return 4 * ratio / (ratio + 3) + 4 * participation + dmg + vision + (p.win ? 2 : 0);
}

/** The ranking: by Elo (progression of the weekend), then by wins. */
export function totals(state: State) {
  return state.players
    .map((pl) => {
      const games = state.matches.filter((m) => m.tracked.some((t) => t.puuid === pl.puuid && t.counted !== false));
      const elo = eloOf(pl.collection?.xp);
      const rank = rankOf(elo);
      return {
        puuid: pl.puuid,
        name: pl.gameName,
        elo,
        rank: { id: rank.id, label: rank.label, next: rank.next },
        cards: (pl.collection?.cards.length ?? 0) + (pl.collection?.gifts?.length ?? 0),
        games: games.length,
        wins: games.filter((m) => m.tracked.find((t) => t.puuid === pl.puuid)?.win).length,
        mvps: games.filter((m) => m.mvp === pl.puuid).length,
        boulets: games.filter((m) => m.boulet === pl.puuid).length,
        lastChampion: games[0]?.tracked.find((t) => t.puuid === pl.puuid)?.champion,
        profileIcon: pl.profileIcon,
        birthday: !!pl.birthday,
        accounts: 1 + (pl.alts?.length ?? 0),
      };
    })
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);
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
    notes.push(`[ticket] ${pl.gameName} gagne une relance de coffre (${why})`);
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
        owned: new Set((c?.cards ?? []).map((x) => x.champ)),
        gifts: c?.gifts?.length ?? 0,
        xp: c?.xp ?? 0,
        seen: c?.eventsSeen?.length ?? 0,
      }] as const;
    }),
  );

  // Collection rule: a game played outside your collection gives neither points nor captures.
  const countsMap = new Map(tracked.map((p) => [p.puuid, gameCounts(state, byPuuid.get(p.puuid)!, p.champion, m.start)]));
  const counts = (puuid: string) => countsMap.get(puuid) !== false;
  // Champions given for this game (read now: the chest and the draft are cleared below).
  const given = new Set(tracked.filter((p) => isGivenChamp(state, byPuuid.get(p.puuid)!, p.champion, m.start)).map((p) => p.puuid));

  for (const p of tracked) {
    const pl = byPuuid.get(p.puuid)!;
    if (!counts(p.puuid)) {
      notes.push(`[ban] ${pl.gameName} a joué ${p.champion}, hors de sa collection : partie non comptée`);
      continue;
    }
    if (p.win) add(p.puuid, POINTS.win, "Victoire");

    if (p.pentas > 0) {
      add(p.puuid, POINTS.penta * p.pentas, "PENTAKILL");
      notes.push(`[penta] PENTAKILL de ${pl.gameName} !`);
    } else if (p.quadras > 0) {
      add(p.puuid, POINTS.quadra * p.quadras, "Quadrakill");
      notes.push(`[multikill] Quadrakill de ${pl.gameName}`);
    }

    // Roulette
    if (pl.roulette && m.start >= pl.roulette.createdAt) {
      const { role } = pl.roulette;
      const wanted = pl.roulette.key + (role ? ` ${ROLES[role] ?? role}` : "");
      if (p.champion.toLowerCase() === pl.roulette.key.toLowerCase() && (!role || p.position === role)) {
        add(p.puuid, POINTS.roulettePlayed, `Roulette : ${wanted} joué`);
        if (p.win) add(p.puuid, POINTS.rouletteWin, `Roulette : victoire avec ${wanted}`);
        notes.push(`[chest] ${pl.gameName} a joué ${wanted} (roulette)${p.win ? " et a gagné !" : ""}`);
        if (p.win) reroll(p.puuid, "victoire avec le coffre");
        // Winning the chest grants a capture. Only playing the card increases its rank.
        if (p.win && state.collectionOn && !pl.pool?.length) {
          const res = addCapture(pl, pl.roulette.key, m.start, input.champions, rnd);
          const what = res.dup ? `a déjà ${res.dup} : capture ${res.champ} à la place` : res.result === "new" ? `capture sa carte ${res.champ}` : `reçoit un plan de stuff pour le doublon de ${res.champ}`;
          notes.push(`[capture] Coffre gagné : ${pl.gameName} ${what}`);
        }
      } else {
        notes.push(`[chest] ${pl.gameName} n'a pas joué ${wanted} (roulette ratée)`);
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
        notes.push(`[contract] Contrat secret de ${pl.gameName} : « ${c.label} » ${ok ? "réussi" : "raté"}`);
      }
      pl.contract = undefined;
    }

    // Reverse draft: play the champion someone else picked for you.
    const dp = state.draft?.picks[p.puuid];
    if (dp?.champ && dp.at != null && m.start >= dp.at) {
      const ok = p.champion.toLowerCase() === dp.champ.toLowerCase();
      if (ok) add(p.puuid, POINTS.draft, `Draft inversée : ${dp.champ} joué`);
      notes.push(`[draft] Draft inversée : ${pl.gameName} ${ok ? "a bien joué" : "n'a pas joué"} ${dp.champ} (choisi par ${nameOf(dp.by)})`);
      delete state.draft!.picks[p.puuid];
      if (Object.keys(state.draft!.picks).length === 0) state.draft = undefined;
    }
  }

  // Group challenges need at least 2 of us in the same game.
  const eligible = tracked.filter((p) => counts(p.puuid));
  if (eligible.length >= 2) {
    // Theme
    const theme = state.theme;
    if (theme && m.start >= theme.createdAt) {
      const t = THEMES[theme.key];
      if (t) {
        // Fixed-pool players are exempt: they only need to be on one of their champions.
        const fixed = (p: PartSummary) => !!byPuuid.get(p.puuid)?.pool?.length;
        const poolOk = eligible.filter(fixed).every((p) => byPuuid.get(p.puuid)!.pool!.some((c) => c.toLowerCase() === p.champion.toLowerCase()));
        const others = eligible.filter((p) => !fixed(p)).map((p) => p.champion);
        const ok = poolOk && (others.length === 0 || t.test(others, champInfo));
        if (ok) for (const p of eligible) add(p.puuid, POINTS.theme, `Thème : ${t.label}`);
        notes.push(`[theme] Thème « ${t.label} » ${ok ? "respecté" : "pas respecté"}`);
      }
      state.theme = undefined;
    }

    // MVP / Boulet
    const scored = eligible.map((p) => ({ p, s: scoreFor(p, m) })).sort((a, b) => b.s - a.s);
    if (scored[0].s !== scored[scored.length - 1].s) {
      // Break exact ties within each extreme without favoring Riot's participant order.
      const tied = (score: number) => pick(scored.filter((x) => x.s === score), rnd).p.puuid;
      rec.mvp = tied(scored[0].s);
      rec.boulet = tied(scored[scored.length - 1].s);
      rec.gage = pick(GAGES, rnd);
      if (byPuuid.get(rec.boulet)?.pool?.length) rec.gage = rec.gage.replace("le champion choisi", "le poste choisi");
      add(rec.mvp, POINTS.mvp, "MVP de la game");
      reroll(rec.mvp, "MVP");
    }
  }

  // Solo games cannot consume a theme that still needs a group.
  if (eligible.length) {
    if (state.activity && m.start >= state.activity.createdAt && !(state.activity.key === "theme" && state.theme)) state.activity = undefined;
    if (state.mode && m.start >= state.mode.at && !(state.mode.key === "theme" && state.theme)) state.mode = undefined;
  }

  // Wins and MVP already give XP.
  const bonusXp: Record<string, number> = {};
  for (const e of ledger) {
    if (!counts(e.puuid) || e.label === "Victoire" || e.label === "MVP de la game") continue;
    bonusXp[e.puuid] = (bonusXp[e.puuid] ?? 0) + e.points * XP_PER_POINT;
  }
  const { rewards, cardRanks } = applyCollection(state, m, tracked, counts, rec.mvp, notes, { ...input, bonusXp, given }, rnd);

  // The MVP picks the boulet's champion and role for the next game.
  if (rec.mvp && rec.boulet && rec.mvp !== rec.boulet && state.collectionOn) {
    state.mvpOrder = { by: rec.mvp, target: rec.boulet, matchId: m.id };
    notes.push(`[order] ${nameOf(rec.mvp)} choisit le champion et le rôle de ${nameOf(rec.boulet)} pour la prochaine partie`);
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
      if (!b.owned.has(card.champ)) caps.push({ champ: card.champ, result: "new" });
    }
    for (const g of (c.gifts ?? []).slice(b.gifts)) caps.push({ champ: g, result: "gift" });
    if (caps.length) t.captures = caps;
    const gain = cardRanks.get(t.puuid);
    if (gain) t.cardRank = gain;
    if (c.xp > b.xp) {
      t.xp = c.xp - b.xp;
      t.rewards = rewards.get(t.puuid);
    }
    const spots = (c.eventsSeen ?? []).slice(b.seen);
    if (spots.length) t.spots = spots;
  }
  // Newest first; games arrive oldest first, but keep the order right whatever happens.
  state.matches.unshift(rec);
  state.matches.sort((a, b) => b.start - a.start);
}
