import { champKey, isPoolPlayer } from "./collection";
import type { Player } from "./types";

// Data Dragon tags describe classes, not lanes. These lists only guide the first draw.
const byRole = {
  TOP: [
    "Aatrox", "Camille", "Chogath", "Darius", "DrMundo", "Fiora", "Gangplank", "Garen",
    "Gnar", "Gwen", "Illaoi", "Jax", "Kennen", "Kled", "KSante", "Malphite", "Mordekaiser",
    "Nasus", "Ornn", "Renekton", "Riven", "Sett", "Shen", "Singed", "Sion", "Teemo",
    "Tryndamere", "Urgot", "Yorick",
  ],
  UTILITY: [
    "Alistar", "Bard", "Blitzcrank", "Braum", "Janna", "Karma", "Leona", "Lulu", "Lux",
    "Milio", "Morgana", "Nami", "Nautilus", "Pyke", "Rakan", "Rell", "Renata", "Senna",
    "Seraphine", "Sona", "Soraka", "Taric", "Thresh", "Yuumi", "Zilean", "Zyra",
  ],
  JUNGLE: [
    "Amumu", "Belveth", "Briar", "Diana", "Elise", "Evelynn", "Fiddlesticks", "Graves",
    "Hecarim", "Ivern", "JarvanIV", "Kayn", "Khazix", "Kindred", "LeeSin", "Lillia",
    "MasterYi", "Nidalee", "Nocturne", "Nunu", "Rammus", "RekSai", "Rengar", "Sejuani",
    "Shaco", "Shyvana", "Udyr", "Vi", "Viego", "Warwick", "XinZhao", "Zac",
  ],
  BOTTOM: [
    "Aphelios", "Ashe", "Caitlyn", "Draven", "Ezreal", "Jhin", "Jinx", "Kaisa", "Kalista",
    "KogMaw", "Lucian", "MissFortune", "Samira", "Sivir", "Smolder", "Tristana", "Twitch",
    "Varus", "Vayne", "Xayah", "Yunara", "Zeri",
  ],
};

const roles = new Map<string, keyof typeof byRole>([
  ["manounet", "TOP"],
  ["djsourciere", "UTILITY"],
  ["shadowsworde", "JUNGLE"],
  ["calvasse", "BOTTOM"],
]);

export function starterRole(player: Player) {
  if (isPoolPlayer(player)) return;
  for (const account of [player, ...(player.alts ?? [])]) {
    const key = account.gameName.split("#")[0].normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
    const role = roles.get(key);
    if (role) return role;
  }
}

/** A gift may arrive before the first draw. Only a starter card counts as a previous draw. */
export function starterOf(player: Player) {
  const c = player.collection;
  return c?.starter ?? c?.cards.find(card => card.from === "starter")?.champ;
}

export function starterCandidates(player: Player, champions: string[]) {
  const role = starterRole(player);
  if (!role) return champions;
  const ids = new Set(byRole[role].map(champKey));
  const available = champions.filter(id => ids.has(champKey(id)));
  // A partial catalog should never force a player into another lane.
  return available.length ? available : byRole[role];
}
