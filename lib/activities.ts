import { ACTIVITIES, ROLES, THEMES, drawDraft, pick, rouletteDraw, shuffle } from "./challenges";
import { champKey, MAP_SPOTS, reservedChampions, resolvedMapModes, themeAssignment } from "./collection";
import { getChampions, lookup } from "./ddragon";
import { activeGroup, chestConflict, planFor } from "./game-plan";
import { buildLookup, fillLoanBuilds } from "./loans";
import type { ActivityKey, ChampInfo, Pending, Player, State } from "./types";

function supported(state: State, key: ActivityKey) {
  return state.players.length >= 2 && (key !== "draft" || state.players.some(p => !p.pool?.length))
    && (key !== "heist" || !!state.collectionOn);
}

/** A reached collective stop has priority over another manual draw. */
export function pendingModes(state: State) {
  const seen = resolvedMapModes(state);
  return MAP_SPOTS.filter(sp => sp.kind === "mode").filter(sp => !seen.includes(sp.id) &&
    state.players.some(p => p.collection?.pendingSpots?.includes(sp.id)));
}

export function canStartActivity(state: State, key: ActivityKey, fromMap = false) {
  if (!Object.hasOwn(ACTIVITIES, key) || activeGroup(state) || !supported(state, key)) return false;
  return fromMap || !state.collectionOn || !pendingModes(state).some(sp => supported(state, sp.mode));
}

export async function drawRoulette(state: State, p: Player) {
  const plan = planFor(state, p);
  const conflict = chestConflict(plan);
  if (conflict) throw new Error(conflict);
  if (plan.chest && !p.rerolls) throw new Error("Ton coffre se rouvre après la prochaine partie ou avec une relance.");
  const { champs } = await getChampions();
  const taken = new Set(reservedChampions(state, p.puuid).map(champKey));
  const options = (p.pool?.length ? p.pool : champs.map(c => c.id)).filter(id => !taken.has(champKey(id)));
  if (!options.length) throw new Error("Tous les champions disponibles sont déjà réservés.");
  const different = options.filter(id => id !== plan.chest?.key);
  if (!different.length && !p.pool?.length) throw new Error("Aucun autre champion disponible pour cette relance.");
  const choices = different.length ? different : options;
  const draw = { ...rouletteDraw(choices, p.pool?.length ? choices : undefined), createdAt: Date.now() };
  // A fixed pool may have only one champion left. Spending a reroll must
  // then change at least the optional role.
  if (!different.length && plan.chest?.role && draw.role === plan.chest.role)
    draw.role = pick(Object.keys(ROLES).filter(role => role !== plan.chest!.role));
  if (plan.group?.key === "roulette") state.chests!.draws[p.puuid] = draw;
  else p.roulette = draw;
  if (plan.chest) p.rerolls = (p.rerolls ?? 0) - 1;
  await fillLoanBuilds(state);
}

/** Resolve group themes up front, including a playable common letter or region.
 * Prefer groups that require the fewest loans and preserve a distinct lineup. */
export function makeTheme(state: State, champs: ChampInfo[], key: string, now: number): Pending | undefined {
  const t = THEMES[key];
  const info = lookup(champs);
  const groups = new Map<string, string[]>();
  if (key === "mirror") {
    const ids = new Set(champs.map(c => c.id));
    for (const [region, list] of Object.entries(t.groups!)) groups.set(region, list.filter(c => ids.has(c)));
  } else if (key === "letter") {
    for (const { id } of champs) {
      const initial = id[0].toUpperCase();
      if (!groups.has(initial)) groups.set(initial, []);
      groups.get(initial)!.push(id);
    }
  } else {
    groups.set("", champs.filter(c => t.test([c.id], info)).map(c => c.id));
  }
  const options = [...groups].flatMap(([group, fits]) => {
    if (!fits.length) return [];
    const assignment = themeAssignment(state, fits);
    if (!assignment) return [];
    const { loans, recommended } = assignment;
    const cost = Object.keys(loans).length;
    return [{ cost, value: { key, createdAt: now, group: group || undefined, fits, recommended, loans: cost ? loans : undefined } }];
  });
  const min = Math.min(...options.map(option => option.cost));
  return pick(options.filter(option => option.cost === min))?.value;
}

export async function drawActivity(state: State) {
  const free = (Object.keys(ACTIVITIES) as ActivityKey[]).filter(k => canStartActivity(state, k));
  if (!free.length) throw new Error("Termine le défi en cours et les étapes en attente avant un nouveau tirage.");
  const key = pick(free);
  const now = Date.now();
  const detail = await startActivity(state, key, now);
  state.activity = { key, detail, createdAt: now };
}

/** Every entry point (direct, wheel, token or map) uses the same guard. */
export async function startActivity(
  state: State, key: ActivityKey, now: number, themeKey?: string, fromMap = false, lookupBuild = buildLookup(),
): Promise<string | undefined> {
  if (!Object.hasOwn(ACTIVITIES, key) || !canStartActivity(state, key, fromMap))
    throw new Error("Défi indisponible. Vérifie le groupe, le défi actif et les étapes en attente.");
  let detail: string | undefined;
  if (key === "theme") {
    const { champs } = await getChampions();
    const keys = themeKey ? [themeKey] : shuffle(Object.keys(THEMES));
    let theme: Pending | undefined;
    for (const k of keys) {
      if (!Object.hasOwn(THEMES, k)) throw new Error("Thème inconnu.");
      theme = makeTheme(state, champs, k, now);
      if (theme) break;
    }
    if (!theme) throw new Error("Ce thème ne permet pas de proposer un champion différent à chacun.");
    state.theme = theme;
    detail = THEMES[theme.key].label + (theme.group ? ` · ${theme.group}` : "");
  } else if (key === "draft") {
    const picks = drawDraft(state.players);
    state.draft = { createdAt: now, picks: Object.fromEntries(Object.entries(picks).map(([t, by]) => [t, { by }])) };
  } else if (key === "roulette") {
    const { champs } = await getChampions();
    const players = state.players.map(p => p.pool?.length ? { ...p, pool: shuffle(p.pool) } : p);
    const assignment = themeAssignment({ ...state, players, collectionOn: false }, shuffle(champs.map(c => c.id)));
    if (!assignment) throw new Error("Impossible de proposer des champions distincts à tout le groupe.");
    const draws: Record<string, Pending> = {};
    for (const pl of state.players) {
      const ids = [assignment.recommended[pl.puuid]];
      draws[pl.puuid] = { ...rouletteDraw(ids, pl.pool?.length ? ids : undefined), createdAt: now };
    }
    state.chests = { createdAt: now, draws };
  } else {
    state.heist = { createdAt: now };
  }
  if (key === "theme" || key === "roulette") await fillLoanBuilds(state, lookupBuild);
  return detail;
}
