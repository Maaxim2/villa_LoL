import { eloOf, rankOf } from "./elo";
import { addCapture, applyCollection, champKey, collectionSize, goalsFor, isGivenChamp, matchPlans, XP_PER_POINT, type CollectionInput } from "./collection";
import { finishGroup } from "./game-plan";
import { matchHeist, weakestPair } from "./heist";
import { contractDef, LEGACY_CONTRACT_POINTS } from "./legacy-contracts";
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

const minutes = (m: MatchSummary) => Math.max(1, m.duration / 60);

export const ROLES: Record<string, string> = { TOP: "Top", JUNGLE: "Jungle", MIDDLE: "Mid", BOTTOM: "ADC", UTILITY: "Support" };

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
    hint: "La villa tire une région qui laisse un champion différent à chacun.",
    groups: REGIONS,
  },
  bump: { label: "Compo bump : un knock-up ou un recul dans le kit", test: inList(BUMPS) },
  big: { label: "Compo gros : que des gros champions", test: inList(BIG) },
  letter: {
    label: "Tous des champions qui commencent par la même lettre",
    test: (c) => new Set(c.map((x) => x[0]?.toLowerCase())).size === 1,
    perChamp: false,
    hint: "La villa tire une lettre commune avec assez de champions pour le groupe.",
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
  "commente le premier combat de la prochaine game en direct",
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
  heistSmall: 1,
  heistFull: 2,
  theme: 3,
  draft: 3,
};

/** Chest re-rolls a player can hold at once. */
export const REROLL_MAX = 3;

export const ACTIVITIES: Record<ActivityKey, { label: string; hint: string }> = {
  theme: { label: "Thème imposé", hint: "Toute l'équipe doit respecter le thème tiré." },
  draft: { label: "Draft inversée", hint: "Chacun choisit le champion d'un autre." },
  roulette: { label: "Coffre pour tous", hint: "Chacun reçoit un champion au hasard." },
  heist: { label: "Casse de Bilgewater", hint: "Participez à des éliminations avec chaque allié de la villa. Le duo le moins avancé fixe le butin de tous." },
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
  // A cycle guarantees no self-pick, even with a deterministic test RNG.
  // Replace as many pickers as possible with the fixed-pool volunteers.
  const order = shuffle(targets, rnd);
  const pickers = [...order.slice(1), order[0]];
  shuffle(fixed, rnd).slice(0, order.length).forEach((id, i) => { pickers[i] = id; });
  return Object.fromEntries(order.map((target, i) => [target, pickers[i]]));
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
        cards: collectionSize(state, pl),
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

/** Match-v5 and timeline identifiers must follow the same linked account. */
export function mainAccounts(state: State, m: MatchSummary, kills?: CollectionInput["kills"]) {
  const alias = new Map(state.players.flatMap(p => (p.alts ?? []).map(a => [a.puuid, p.puuid] as const)));
  if (!alias.size) return { match: m, kills };
  const main = (id: string) => alias.get(id) ?? id;
  return {
    match: { ...m, participants: m.participants.map(p => ({ ...p, puuid: main(p.puuid) })) },
    kills: kills?.map(e => ({ ...e, victim: main(e.victim), killer: e.killer && main(e.killer), assisters: e.assisters.map(main) })),
  };
}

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
  const mapped = mainAccounts(state, m, input.kills);
  m = mapped.match;
  input = { ...input, kills: mapped.kills };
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
  // Where each player stood before the game, to tell what it brought (XP and map places).
  const before = new Map(
    tracked.map((p) => {
      const c = byPuuid.get(p.puuid)!.collection;
      return [p.puuid, {
        xp: c?.xp ?? 0,
        seen: c?.eventsSeen?.length ?? 0,
      }] as const;
    }),
  );

  // Collection rule: a game played outside your collection gives neither points nor captures.
  const { plans, counts, grouped } = matchPlans(state, tracked, m.start);
  const group = plans.get(tracked[0].puuid)?.group;
  const given = new Set(tracked.filter(p => isGivenChamp(state, byPuuid.get(p.puuid)!, p.champion, m.start, plans.get(p.puuid))).map(p => p.puuid));
  const eligible = tracked.filter(p => counts(p.puuid));
  const draftTargets = new Set(Object.keys(state.draft?.picks ?? {}));
  const draftPaid = new Set<string>();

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

    const plan = plans.get(p.puuid)!;
    const chest = plan.chest;
    if (chest) {
      const wanted = chest.key;
      if (champKey(p.champion) === champKey(wanted)) {
        add(p.puuid, POINTS.roulettePlayed, `Roulette : ${wanted} joué`);
        if (p.win) add(p.puuid, POINTS.rouletteWin, `Roulette : victoire avec ${wanted}`);
        notes.push(`[chest] ${pl.gameName} a joué ${wanted} (roulette)${p.win ? " et a gagné !" : ""}`);
        if (chest.role && p.position === chest.role) reroll(p.puuid, `poste bonus du coffre · ${ROLES[chest.role]}`);
        if (p.win) reroll(p.puuid, "victoire avec le coffre");
        // Winning the chest grants a capture. Only playing the card increases its rank.
        if (p.win && state.collectionOn && !pl.pool?.length) {
          const res = addCapture(pl, wanted, m.start, input.champions, rnd);
          rec.tracked.find(t => t.puuid === p.puuid)!.captures = [{ champ: res.champ, result: res.result }];
          const what = res.dup ? `a déjà ${res.dup} : capture ${res.champ} à la place` : res.result === "new" ? `capture sa carte ${res.champ}` : `reçoit un plan de stuff pour le doublon de ${res.champ}`;
          notes.push(`[capture] Coffre gagné : ${pl.gameName} ${what}`);
        }
      } else {
        notes.push(`[chest] ${pl.gameName} n'a pas joué ${wanted} (roulette ratée)`);
      }
      if (group?.key === "roulette") delete state.chests!.draws[p.puuid];
      else delete pl.roulette;
    }

    // Resolve only the last private draw from an older save.
    if (pl.contract && m.start >= pl.contract.createdAt) {
      const c = contractDef(pl.contract.key);
      if (c) {
        const ok = c.test(p, m);
        if (ok) add(p.puuid, LEGACY_CONTRACT_POINTS, `Contrat : ${c.label}`);
        if (ok) reroll(p.puuid, "contrat réussi");
        notes.push(`[contract] Contrat secret de ${pl.gameName} : « ${c.label} » ${ok ? "réussi" : "raté"}`);
      }
      pl.contract = undefined;
    }

    const dp = plan.draft;
    if (dp?.champ) {
      const ok = champKey(p.champion) === champKey(dp.champ);
      if (ok) {
        add(p.puuid, POINTS.draft, `Draft inversée : ${dp.champ} joué`);
        draftPaid.add(p.puuid);
        const picker = eligible.find(q => q.puuid === dp.by && q.teamId === p.teamId);
        if (picker && !draftPaid.has(dp.by) && !draftTargets.has(dp.by) &&
          byPuuid.get(dp.by)?.pool?.some(c => champKey(c) === champKey(picker.champion))) {
          add(dp.by, POINTS.draft, `Draft inversée : ${pl.gameName} a joué ton choix`);
          draftPaid.add(dp.by);
          notes.push(`[draft] ${nameOf(dp.by)} a joué son pool et ${pl.gameName} a suivi son choix (+15 Elo)`);
        }
      }
      notes.push(`[draft] Draft inversée : ${pl.gameName} ${ok ? "a bien joué" : "n'a pas joué"} ${dp.champ} (choisi par ${nameOf(dp.by)})`);
      delete state.draft!.picks[p.puuid];
    }
  }

  if (grouped && group?.key === "draft" && !Object.keys(state.draft!.picks).length) finishGroup(state, "draft");
  if (grouped && group?.key === "roulette" && !Object.keys(state.chests!.draws).length) finishGroup(state, "roulette");

  if (grouped && group?.key === "theme" && state.theme) {
    const theme = state.theme;
    const t = THEMES[theme.key];
    if (t) {
      const fixed = (p: PartSummary) => !!byPuuid.get(p.puuid)?.pool?.length;
      const poolOk = eligible.filter(fixed).every(p => byPuuid.get(p.puuid)!.pool!.some(c => champKey(c) === champKey(p.champion)));
      const others = eligible.filter(p => !fixed(p)).map(p => p.champion);
      const ok = poolOk && (theme.fits
        ? others.every(c => theme.fits!.some(id => champKey(c) === champKey(id)))
        : !others.length || t.test(others, champInfo));
      const label = t.label + (theme.group ? ` · ${theme.group}` : "");
      if (ok) for (const p of eligible) add(p.puuid, POINTS.theme, `Thème : ${label}`);
      notes.push(`[theme] Thème « ${label} » ${ok ? "respecté" : "pas respecté"}`);
    }
    finishGroup(state, "theme");
  }

  if (group?.key === "heist" && state.collectionOn && tracked.length >= 2) {
    const validTeam = grouped && eligible.length === tracked.length;
    const result = validTeam ? matchHeist(m, eligible, input.kills) : undefined;
    if (result) {
      rec.heist = result;
      const weakest = weakestPair(result);
      const label = result.elo === 10 ? "Casse réussi" : result.elo === 5 ? "Petit butin" : "Casse raté";
      if (result.elo) {
        const points = result.elo === 10 ? POINTS.heistFull : POINTS.heistSmall;
        for (const p of eligible) add(p.puuid, points, `Casse de Bilgewater · ${label}`);
      }
      notes.push(`[heist] ${label} · ${nameOf(weakest.a)} et ${nameOf(weakest.b)} ont partagé ${weakest.count}/${result.target} éliminations · +${result.elo} Elo chacun`);
      finishGroup(state, "heist");
    } else {
      notes.push(`[heist] Casse reporté · ${validTeam ? "journal des éliminations incomplet" : "tous les joueurs de la villa doivent être éligibles et alliés"}`);
    }
  }

  if (eligible.length >= 2) {
    // MVP / Boulet
    const scored = eligible.map((p) => ({ p, s: scoreFor(p, m) })).sort((a, b) => b.s - a.s);
    if (scored[0].s !== scored[scored.length - 1].s) {
      // Break exact ties within each extreme without favoring Riot's participant order.
      const tied = (score: number) => pick(scored.filter((x) => x.s === score), rnd).p.puuid;
      rec.mvp = tied(scored[0].s);
      rec.boulet = tied(scored[scored.length - 1].s);
      rec.gage = pick(GAGES, rnd);
      add(rec.mvp, POINTS.mvp, "MVP de la game");
      reroll(rec.mvp, "MVP");
    }
  }

  // Wins and MVP already give XP.
  const bonusXp: Record<string, number> = {};
  for (const e of ledger) {
    if (!counts(e.puuid) || e.label === "Victoire" || e.label === "MVP de la game") continue;
    bonusXp[e.puuid] = (bonusXp[e.puuid] ?? 0) + e.points * XP_PER_POINT;
  }
  const { rewards, cardRanks, captures } = applyCollection(state, m, tracked, counts, rec.mvp, notes, { ...input, bonusXp, given, plans }, rnd);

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
    // Record the actual grant, including duplicates converted to plans.
    const caps = captures.get(t.puuid);
    if (caps) t.captures = [...(t.captures ?? []), ...caps];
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
