import type { ChampInfo } from "./types";

const FALLBACK_VERSION = "15.1.1";

export interface ChampData {
  version: string;
  champs: ChampInfo[];
}

let cache: { at: number; data: ChampData } | undefined;

export async function getChampions(): Promise<ChampData> {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.data;
  try {
    const versions: string[] = await fetch("https://ddragon.leagueoflegends.com/api/versions.json", {
      next: { revalidate: 86400 },
    }).then((r) => r.json());
    const version = versions[0];
    const json = await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/fr_FR/champion.json`,
      { next: { revalidate: 86400 } },
    ).then((r) => r.json());
    const champs: ChampInfo[] = Object.values(json.data as Record<string, any>).map((c) => ({
      id: c.id,
      name: c.name,
      tags: c.tags,
      range: c.stats?.attackrange ?? 500,
    }));
    cache = { at: Date.now(), data: { version, champs } };
    return cache.data;
  } catch {
    // Offline fallback so the app still works without Data Dragon.
    const names: [string, string[], number][] = [
      ["Ahri", ["Mage", "Assassin"], 550], ["Garen", ["Fighter", "Tank"], 175],
      ["Jinx", ["Marksman"], 525], ["Teemo", ["Marksman", "Assassin"], 500],
      ["Leona", ["Tank", "Support"], 125], ["Lux", ["Mage", "Support"], 550],
      ["Yasuo", ["Fighter", "Assassin"], 175], ["Thresh", ["Support", "Fighter"], 450],
      ["LeeSin", ["Fighter", "Assassin"], 125], ["Malphite", ["Tank", "Fighter"], 125],
      ["Veigar", ["Mage"], 525], ["Urgot", ["Fighter", "Tank"], 350], ["Zed", ["Assassin"], 125],
    ];
    return {
      version: FALLBACK_VERSION,
      champs: names.map(([id, tags, range]) => ({ id, name: id, tags, range })),
    };
  }
}

export function lookup(champs: ChampInfo[]) {
  const map = new Map(champs.map((c) => [c.id.toLowerCase(), c]));
  return (c: string) => map.get(c.toLowerCase());
}

/** Version + champion ids, for the client (portraits and roulette animation). */
export async function ddArgs(): Promise<[string, string[], ChampInfo[]]> {
  const { version, champs } = await getChampions();
  return [version, champs.map((c) => c.id), champs];
}
