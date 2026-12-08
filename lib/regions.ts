/**
 * Regions of the villa map, on the server side: where each player stands on the road (from their
 * Elo) and which champions come from each region (for the region capture bonus).
 */

export type RegionId =
  | "bilgewater" | "ionia" | "demacia" | "noxus" | "piltover" | "targon"
  | "freljord" | "shurima" | "ixtal" | "shadow" | "void";

export const REGION_NAMES: Record<RegionId, string> = {
  bilgewater: "Bilgewater",
  ionia: "Ionia",
  demacia: "Demacia",
  noxus: "Noxus",
  piltover: "Piltover et Zaun",
  targon: "Mont Targon",
  freljord: "Freljord",
  shurima: "Shurima",
  ixtal: "Ixtal",
  shadow: "Îles Obscures",
  void: "Le Néant",
};

/** The road, region by region: from this Elo on, the player stands in this region. */
export const ROAD: { from: number; region: RegionId }[] = [
  { from: 800, region: "bilgewater" },
  { from: 1050, region: "ionia" },
  { from: 1300, region: "demacia" },
  { from: 1650, region: "noxus" },
  { from: 2050, region: "piltover" },
  { from: 2500, region: "targon" },
];

export function regionAtElo(elo: number): RegionId {
  let r = ROAD[0].region;
  for (const s of ROAD) if (elo >= s.from) r = s.region;
  return r;
}

/** Elo range of a region on the road (`to` excluded), for the region cards. */
export function roadRange(id: RegionId) {
  const i = ROAD.findIndex((r) => r.region === id);
  return i < 0 ? {} : { from: ROAD[i].from, to: ROAD[i + 1]?.from };
}

/** Champions native to a region (Data Dragon ids). Zaun counts with Piltover. Others have none. */
const NATIVE: Record<RegionId, string[]> = {
  bilgewater: ["Fizz", "Gangplank", "Graves", "Illaoi", "MissFortune", "Nautilus", "Nilah", "Pyke", "TahmKench", "TwistedFate"],
  ionia: ["Ahri", "Akali", "Hwei", "Irelia", "Ivern", "Jhin", "Karma", "Kayn", "Kennen", "LeeSin", "Lillia", "MasterYi", "Rakan", "Sett", "Shen", "Syndra", "Varus", "MonkeyKing", "Xayah", "Yasuo", "Yone", "Yunara", "Zed"],
  demacia: ["Fiora", "Galio", "Garen", "JarvanIV", "Kayle", "Lucian", "Lux", "Morgana", "Poppy", "Quinn", "Shyvana", "Sona", "Sylas", "Vayne", "XinZhao"],
  noxus: ["Ambessa", "Briar", "Cassiopeia", "Darius", "Draven", "Katarina", "Kled", "Leblanc", "Mel", "Mordekaiser", "Rell", "Riven", "Samira", "Sion", "Swain", "Talon", "Vladimir"],
  piltover: ["Caitlyn", "Camille", "Ezreal", "Heimerdinger", "Jayce", "Orianna", "Seraphine", "Vi", "Blitzcrank", "DrMundo", "Ekko", "Janna", "Jinx", "Renata", "Singed", "Twitch", "Urgot", "Viktor", "Warwick", "Zac", "Zeri", "Ziggs"],
  targon: ["Aphelios", "AurelionSol", "Diana", "Leona", "Pantheon", "Soraka", "Taric", "Zoe"],
  freljord: ["Anivia", "Ashe", "Aurora", "Braum", "Gnar", "Gragas", "Lissandra", "Nunu", "Olaf", "Ornn", "Sejuani", "Trundle", "Tryndamere", "Udyr", "Volibear"],
  shurima: ["Akshan", "Amumu", "Azir", "KSante", "Naafiri", "Nasus", "Rammus", "Renekton", "Sivir", "Taliyah", "Xerath", "Zilean"],
  ixtal: ["Malphite", "Milio", "Neeko", "Nidalee", "Qiyana", "Rengar", "Skarner", "Zyra"],
  shadow: ["Elise", "Gwen", "Hecarim", "Kalista", "Karthus", "Maokai", "Thresh", "Vex", "Viego", "Yorick"],
  void: ["Belveth", "Chogath", "Kaisa", "Kassadin", "Khazix", "KogMaw", "Malzahar", "RekSai", "Velkoz"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const BY_CHAMP = new Map<string, RegionId>();
for (const [r, list] of Object.entries(NATIVE) as [RegionId, string[]][]) for (const c of list) BY_CHAMP.set(norm(c), r);

/** Region of a champion, when it has one on the map. */
export const champRegion = (champ: string): RegionId | undefined => BY_CHAMP.get(norm(champ));

export const championsOf = (r: RegionId) => NATIVE[r];
