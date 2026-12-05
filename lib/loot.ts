import type { ChestTier, LootReward, PartSummary, Player, State } from "./types";

/** Chance per kill, before multikill bonuses. */
export const LOOT_RATES: Record<ChestTier, number> = { legendaire: 0.01, grand: 0.03, petit: 0.1 };
/** Kills in a row without a chest before a small chest is guaranteed. */
export const LOOT_PITY = 10;
/** Most chests one player can get from a single game. */
export const LOOT_MAX_PER_GAME = 5;
/** Bonus roll per multikill, with its chance multiplier. A pentakill always drops a legendary chest. */
export const MULTI_BONUS = { doubles: 2, triples: 3, quadras: 4 } as const;

export const TIER_LABEL: Record<ChestTier, string> = { petit: "Petit coffre", grand: "Grand coffre", legendaire: "Coffre légendaire" };
export const TIER_PLURAL: Record<ChestTier, string> = { petit: "Petits coffres", grand: "Grands coffres", legendaire: "Coffres légendaires" };

/** Original titles earned from chests (cosmetic). */
export const TITLES: Record<ChestTier, string[]> = {
  petit: ["Ramasseur de sbires", "Poseur de balises", "Touriste de la rivière"],
  grand: ["Voleur de buffs", "Chasseur de drakes", "Roi du dive", "Mécano de Piltover"],
  legendaire: ["Voleur de Baron", "Yordle d'honneur", "Fléau de la Faille", "Main de Zaun", "Héritier hextech"],
};

/** Penalties a player can hand to a friend for the next game. Played on trust, not checked. */
export const MALUSES = [
  "Pas de Flash pour la prochaine game",
  "Aucune balise posée de la game",
  "Pas de rappel avant 8 minutes",
  "Les bottes s'achètent en dernier",
  "Caméra verrouillée toute la game",
  "Uniquement des pings, pas un mot en vocal",
  "Premier objet choisi par le groupe",
  "Tu annonces chacun de tes kills au vocal avec une voix de commentateur",
];

/** One roll: which chest (if any) a kill drops, with a chance multiplier. */
export function rollChest(mult: number, rnd = Math.random): ChestTier | undefined {
  const r = rnd();
  let acc = 0;
  for (const tier of ["legendaire", "grand", "petit"] as ChestTier[]) {
    acc += LOOT_RATES[tier] * mult;
    if (r < acc) return tier;
  }
  return undefined;
}

/**
 * Chests earned in one game: one roll per kill, a boosted bonus roll per multikill,
 * a legendary per pentakill, and the pity counter carried over between games.
 */
export function rollGame(p: Pick<PartSummary, "kills" | "doubles" | "triples" | "quadras" | "pentas">, pity: number, rnd = Math.random) {
  const chests: ChestTier[] = [];
  for (let i = 0; i < p.pentas; i++) chests.push("legendaire");
  for (let i = 0; i < p.kills; i++) {
    const t = rollChest(1, rnd);
    if (t) {
      chests.push(t);
      pity = 0;
    } else if (++pity >= LOOT_PITY) {
      chests.push("petit");
      pity = 0;
    }
  }
  for (const [k, mult] of Object.entries(MULTI_BONUS) as [keyof typeof MULTI_BONUS, number][]) {
    for (let i = 0; i < p[k]; i++) {
      const t = rollChest(mult, rnd);
      if (t) chests.push(t);
    }
  }
  const order: ChestTier[] = ["legendaire", "grand", "petit"];
  chests.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { chests: chests.slice(0, LOOT_MAX_PER_GAME), pity };
}

type Weighted = [number, (pl: Player, rnd: () => number) => LootReward];

const points = (n: number): Weighted[1] => () => ({ kind: "points", label: `+${n} points`, points: n });
const title = (tier: ChestTier): Weighted[1] => (pl, rnd) => {
  const owned = new Set(pl.loot?.titles ?? []);
  const free = TITLES[tier].filter((t) => !owned.has(t));
  // Already own them all: points instead.
  if (!free.length) return points(tier === "legendaire" ? 15 : 5)(pl, rnd);
  const t = free[Math.floor(rnd() * free.length)];
  return { kind: "title", label: `Titre « ${t} »`, title: t };
};
const reroll: Weighted[1] = () => ({ kind: "reroll", label: "Une relance de roulette" });
const shield: Weighted[1] = () => ({ kind: "shield", label: "Joker de contrat" });
const malus: Weighted[1] = () => ({ kind: "malus", label: "Un malus à donner" });

const TABLES: Record<ChestTier, Weighted[]> = {
  petit: [[30, points(3)], [30, reroll], [15, shield], [20, malus], [5, title("petit")]],
  grand: [[30, points(8)], [20, reroll], [20, shield], [15, malus], [15, title("grand")]],
  legendaire: [[45, points(20)], [55, title("legendaire")]],
};

/** What a chest holds, decided when it is opened. */
export function drawReward(tier: ChestTier, pl: Player, rnd = Math.random): LootReward {
  const table = TABLES[tier];
  let r = rnd() * table.reduce((s, [w]) => s + w, 0);
  for (const [w, make] of table) {
    if ((r -= w) < 0) return make(pl, rnd);
  }
  return table[table.length - 1][1](pl, rnd);
}

export const lootOf = (pl: Player) => (pl.loot ??= { pity: 0, chests: [] });

/** Opens one of the player's chests and applies its reward. */
export function openChest(state: State, pl: Player, chestId: string, rerollMax: number, rnd = Math.random) {
  const loot = lootOf(pl);
  const chest = loot.chests.find((c) => c.id === chestId);
  if (!chest) throw new Error("Ce coffre n'existe plus");
  loot.chests = loot.chests.filter((c) => c.id !== chestId);
  let reward = drawReward(chest.tier, pl, rnd);
  // Re-rolls are capped: a full stock turns into points.
  if (reward.kind === "reroll" && (pl.rerolls ?? 0) >= rerollMax) reward = { kind: "points", label: "+2 points (relances déjà pleines)", points: 2 };
  switch (reward.kind) {
    case "points":
      state.ledger.push({ puuid: pl.puuid, points: reward.points!, label: `${TIER_LABEL[chest.tier]} : ${reward.label}`, at: Date.now() });
      break;
    case "reroll":
      pl.rerolls = (pl.rerolls ?? 0) + 1;
      break;
    case "shield":
      loot.shields = (loot.shields ?? 0) + 1;
      break;
    case "malus":
      loot.maluses = (loot.maluses ?? 0) + 1;
      break;
    case "title":
      loot.titles = [...(loot.titles ?? []), reward.title!];
      loot.title ??= reward.title;
      break;
  }
  loot.opened = (loot.opened ?? 0) + 1;
  loot.last = { chestId, tier: chest.tier, reward, at: Date.now() };
  return reward;
}
