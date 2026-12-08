import { ACTIVITIES, CONTRACTS, THEMES, drawDraft, pick, poolContracts, rouletteDraw } from "./challenges";
import { themeLoans } from "./collection";
import { getChampions } from "./ddragon";
import type { ActivityKey, BetCategory, Player, State } from "./types";

/** Pre-game activities (theme, reverse draft, bet, chest for all, secret contracts), shared by actions and the map. */

export const BET_CATS: BetCategory[] = ["kills", "deaths", "damage", "vision", "cs"];

export async function drawRoulette(p: Player) {
  const { champs } = await getChampions();
  p.roulette = { ...rouletteDraw(champs.map((c) => c.id), p.pool), createdAt: Date.now() };
}

export function drawContract(p: Player) {
  const keys = p.pool?.length ? poolContracts(p.pool).map((c) => c.key) : Object.keys(CONTRACTS);
  p.contract = { key: pick(keys), createdAt: Date.now() };
}

/** Pre-game draw: picks an activity among those not already running, and sets it up. */
export async function drawActivity(state: State) {
  const free: ActivityKey[] = (Object.keys(ACTIVITIES) as ActivityKey[]).filter((k) =>
    k === "draft" ? !state.draft : k === "bet" ? !state.bet : k === "roulette" ? state.players.some((p) => !p.roulette) : k === "contracts" ? state.players.some((p) => !p.contract) : true,
  );
  const key = pick(free.length ? free : (["theme"] as ActivityKey[]));
  const now = Date.now();
  const detail = await startActivity(state, key, now);
  state.activity = { key, detail, createdAt: now };
}

/** Sets up one activity (drawn, or chosen with a "Choix du mode" token). Returns what was drawn. */
export async function startActivity(state: State, key: ActivityKey, now: number, themeKey?: string): Promise<string | undefined> {
  let detail: string | undefined;
  if (key === "theme") {
    const t = themeKey ?? pick(Object.keys(THEMES));
    await setTheme(state, t, now);
    detail = THEMES[t].label;
  } else if (key === "draft") {
    const picks = drawDraft(state.players);
    state.draft = { createdAt: now, picks: Object.fromEntries(Object.entries(picks).map(([t, by]) => [t, { by }])) };
  } else if (key === "bet") {
    const category = pick(BET_CATS);
    state.bet = { id: crypto.randomUUID(), category, createdAt: now, predictions: {} };
    detail = BET_LABELS_SHORT[category];
  } else if (key === "roulette") {
    for (const p of state.players) if (!p.roulette) await drawRoulette(p);
  } else {
    for (const p of state.players) if (!p.contract) drawContract(p);
  }
  return detail;
}

/** Sets the theme, and lends a fitting champion to collectors who own none. */
export async function setTheme(state: State, key: string, now: number) {
  state.theme = { key, createdAt: now };
  const t = THEMES[key];
  if (!state.collectionOn || t.perChamp === false) return;
  const { champs } = await getChampions();
  const byId = new Map(champs.map((c) => [c.id.toLowerCase(), c]));
  const info = (c: string) => byId.get(c.toLowerCase());
  const fits = champs.filter((c) => t.test([c.id], info)).map((c) => c.id);
  const loans = themeLoans(state, fits);
  if (Object.keys(loans).length) state.theme.loans = loans;
}

const BET_LABELS_SHORT: Record<BetCategory, string> = { kills: "le plus de kills", deaths: "le plus de morts", damage: "le plus de dégâts", vision: "la meilleure vision", cs: "le plus de CS" };
