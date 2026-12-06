import { getChampions } from "./ddragon";
import { kvGet, kvSet } from "./store";

/**
 * The most played item builds per champion, from OP.GG's public MCP server
 * (https://mcp-api.op.gg/mcp, tool lol_get_champion_analysis), cached per patch.
 */
export interface Build {
  /** Stable id: the core item ids joined by "-". */
  id: string;
  /** Core items, in buy order (Data Dragon item ids). */
  items: number[];
  /** Share of games using this build, when known. */
  pickRate?: number;
}

const MCP = "https://mcp-api.op.gg/mcp";
const TOOL = "lol_get_champion_analysis";

type Rpc = { result?: any; error?: any };

async function mcpSession() {
  let session: string | undefined;
  let id = 0;
  const post = async (body: object) => {
    const r = await fetch(MCP, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(session ? { "mcp-session-id": session } : {}) },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    session ??= r.headers.get("mcp-session-id") ?? undefined;
    const text = await r.text();
    if (!r.ok) throw new Error(`OP.GG ${r.status}: ${text.slice(0, 200)}`);
    if (!text.trim()) return {} as Rpc;
    // Streamable HTTP can answer with an SSE stream: keep the last data line.
    const json = text.trim().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).pop() ?? "{}";
    return JSON.parse(json) as Rpc;
  };
  const call = async (method: string, params: object) => {
    const msg = await post({ jsonrpc: "2.0", id: ++id, method, params });
    if (msg.error) throw new Error(`OP.GG ${method}: ${JSON.stringify(msg.error).slice(0, 200)}`);
    return msg.result;
  };
  await call("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "villa-lol", version: "1.0.0" } });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" }).catch(() => undefined);
  return call;
}

/** Raw answer of the stats server, to check its format (Réglages debug). */
export async function probeBuilds(champ: string, args?: object) {
  const call = await mcpSession();
  const tools = await call("tools/list", {});
  const tool = tools.tools?.find((t: any) => t.name === TOOL);
  const res = args ? await call("tools/call", { name: TOOL, arguments: args }) : undefined;
  return { schema: tool?.inputSchema, description: tool?.description, champ, res };
}

/* ------------------------------------------------------------------ */
/* Items                                                               */
/* ------------------------------------------------------------------ */

export interface ItemInfo {
  id: number;
  name: string;
  tags: string[];
  gold: number;
}

let itemCache: { version: string; items: Map<number, ItemInfo> } | undefined;

/** Finished Summoner's Rift items (legendaries), from Data Dragon. */
export async function getItems(): Promise<Map<number, ItemInfo>> {
  const { version } = await getChampions();
  if (itemCache?.version === version) return itemCache.items;
  const json = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/fr_FR/item.json`, { next: { revalidate: 86400 } }).then((r) => r.json());
  const items = new Map<number, ItemInfo>();
  for (const [id, it] of Object.entries(json.data as Record<string, any>)) {
    const finished = !it.into?.length && it.gold?.purchasable && it.maps?.["11"] && (it.gold?.total ?? 0) >= 2200 && !it.requiredChampion && !it.requiredAlly;
    if (finished && !(it.tags ?? []).some((t: string) => t === "Consumable" || t === "Trinket")) {
      items.set(Number(id), { id: Number(id), name: it.name, tags: it.tags ?? [], gold: it.gold.total });
    }
  }
  itemCache = { version, items };
  return items;
}

const buildOf = (items: number[], pickRate?: number): Build => ({ id: items.join("-"), items, ...(pickRate != null ? { pickRate } : {}) });

/** Reads item builds in whatever shape the stats server answers: runs of 3+ finished item ids. */
export function parseBuilds(raw: unknown, legendary: Set<number>, max = 5): Build[] {
  const text = typeof raw === "string" ? raw : JSON.stringify(raw);
  const out: Build[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/\[\s*\d{4,6}(?:\s*,\s*\d{4,6}){2,}\s*\]/g)) {
    const ids = m[0].match(/\d+/g)!.map(Number).filter((x) => legendary.has(x));
    if (ids.length < 3) continue;
    const core = ids.slice(0, 3);
    const key = [...core].sort().join("-");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(buildOf(core));
    if (out.length >= max) break;
  }
  return out;
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");

/** OP.GG champion keys are UPPER_SNAKE_CASE names: "Lee Sin" -> LEE_SIN, "Kai'Sa" -> KAISA. */
export function opggChampion(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['.]/g, "").split("&")[0].trim().replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();
}

const POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const FIELDS = ["data.core_items.{ids[],pick_rate,play}", "data.fourth_items[].{ids[],pick_rate,play}", "data.fifth_items[].{ids[],pick_rate,play}"];

/** Text of an MCP tool result, parsed as JSON when it is JSON. */
function resultData(res: any): unknown {
  const text = (res?.content ?? []).map((c: any) => c.text ?? "").join("\n");
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Item id lists of a field (core_items, fourth_items...), in the order the server gives them. */
export function idLists(data: unknown, field: string): { ids: number[]; play: number }[] {
  if (data && typeof data === "object") {
    const d = (data as any).data ?? data;
    const v = d?.[field];
    const arr = Array.isArray(v) ? v : v ? [v] : [];
    return arr.map((x: any) => ({ ids: (x.ids ?? []).map(Number), play: Number(x.play ?? 0) })).filter((x) => x.ids.length);
  }
  // OP.GG's compact text: "class CoreItems: ids,play,pick_rate" then "CoreItems([3118,4645,3157],29211,0.13)".
  const text = String(data);
  const cls = field.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  const header = text.match(new RegExp(`class ${cls}:\\s*([\\w,\\s]+?)\\n`));
  const fields = header ? header[1].split(",").map((x) => x.trim()) : ["ids", "play", "pick_rate"];
  const out: { ids: number[]; play: number }[] = [];
  for (const m of text.matchAll(new RegExp(`${cls}\\(([^()]*)\\)`, "g"))) {
    const args = [...m[1].matchAll(/\[[^\]]*\]|[^,]+/g)].map((x) => x[0].trim());
    const ids = (args[fields.indexOf("ids")] ?? "").match(/\d+/g)?.map(Number) ?? [];
    const play = Number(args[fields.indexOf("play")] ?? 0) || 0;
    if (ids.length) out.push({ ids, play });
  }
  return out;
}

async function fromOpgg(champ: string, champName: string, legendary: Set<number>): Promise<Build[]> {
  const call = await mcpSession();
  const ask = async (position: string, champion: string) =>
    resultData(await call("tools/call", { name: TOOL, arguments: { game_mode: "ranked", champion, position, desired_output_fields: FIELDS, client_app: "VillaLoL/1.0" } }));
  // The champion key: from its French display name first, then from its Data Dragon id.
  const keys = [...new Set([opggChampion(champName), opggChampion(champ.replace(/([a-z])([A-Z])/g, "$1 $2")), champ.toUpperCase()])];
  const perPos: { pos: string; core?: { ids: number[]; play: number }; next: { ids: number[]; play: number }[] }[] = [];
  for (const key of keys) {
    for (const pos of POSITIONS) {
      const data = await ask(pos, key).catch(() => undefined);
      if (data == null) continue;
      const core = idLists(data, "core_items")[0];
      if (core) perPos.push({ pos, core, next: [...idLists(data, "fourth_items"), ...idLists(data, "fifth_items")] });
    }
    if (perPos.length) break;
  }
  if (!perPos.length) return [];
  perPos.sort((a, b) => (b.core!.play ?? 0) - (a.core!.play ?? 0));
  const top = perPos[0].core!.play || 1;
  const legend = (ids: number[]) => ids.filter((x) => legendary.has(x));
  const out: Build[] = [];
  const seen = new Set<string>();
  const push = (ids: number[]) => {
    const core = legend(ids).slice(0, 3);
    const key = [...core].sort().join("-");
    if (core.length === 3 && !seen.has(key)) {
      seen.add(key);
      out.push(buildOf(core));
    }
  };
  // 1. The core build of each position the champion is really played in.
  for (const p of perPos) if ((p.core!.play || top) >= top * 0.1) push(p.core!.ids);
  // 2. Variants of the main core: its first two items plus a popular next item.
  const main = legend(perPos[0].core!.ids);
  for (const n of perPos[0].next) {
    if (out.length >= 5) break;
    const extra = legend(n.ids).find((x) => !main.slice(0, 2).includes(x));
    if (extra && main.length >= 2) push([main[0], main[1], extra]);
  }
  return out.slice(0, 5);
}

/** Five typical builds from Data Dragon when the stats server does not answer, by champion class. */
export function fallbackBuilds(champ: string, tags: string[], items: Map<number, ItemInfo>): Build[] {
  const has = (it: ItemInfo, ...t: string[]) => t.some((x) => it.tags.includes(x));
  const cls = tags[0] ?? "Fighter";
  const fits = (it: ItemInfo) => {
    switch (cls) {
      case "Mage": return has(it, "SpellDamage");
      case "Marksman": return has(it, "CriticalStrike", "AttackSpeed") && has(it, "Damage", "CriticalStrike");
      case "Assassin": return has(it, "Damage") && !has(it, "CriticalStrike") && !has(it, "SpellDamage");
      case "Tank": return has(it, "Health") && has(it, "Armor", "SpellBlock") && !has(it, "Damage", "SpellDamage");
      case "Support": return has(it, "ManaRegen", "Aura", "Active") && !has(it, "CriticalStrike");
      default: return has(it, "Damage") && has(it, "Health");
    }
  };
  let pool = [...items.values()].filter(fits).map((x) => x.id).sort((a, b) => a - b);
  if (pool.length < 4) pool = [...items.keys()].sort((a, b) => a - b);
  // Same builds for a champion every time: seed from its id.
  let seed = [...champ].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out: Build[] = [];
  const seen = new Set<string>();
  for (let tries = 0; out.length < 5 && tries < 200; tries++) {
    const p = [...pool];
    const core: number[] = [];
    while (core.length < 3 && p.length) core.push(p.splice(Math.floor(rnd() * p.length), 1)[0]);
    const key = [...core].sort().join("-");
    if (core.length === 3 && !seen.has(key)) {
      seen.add(key);
      out.push(buildOf(core));
    }
  }
  return out;
}

export interface ChampBuilds {
  champ: string;
  version: string;
  source: "opgg" | "ddragon";
  builds: Build[];
}

/** Top 5 builds of a champion, cached per patch. */
export async function getBuilds(champ: string): Promise<ChampBuilds> {
  const { version, champs } = await getChampions();
  const key = `villa:builds:${version}:${champ.toLowerCase()}`;
  const cached = await kvGet<ChampBuilds>(key).catch(() => undefined);
  if (cached?.builds.length) return cached;
  const items = await getItems();
  const info = champs.find((c) => c.id.toLowerCase() === champ.toLowerCase());
  let builds: Build[] = [];
  let source: ChampBuilds["source"] = "opgg";
  try {
    builds = await fromOpgg(info?.id ?? champ, info?.name ?? champ, new Set(items.keys()));
  } catch {
    builds = [];
  }
  if (!builds.length) {
    source = "ddragon";
    builds = fallbackBuilds(info?.id ?? champ, info?.tags ?? [], items);
  }
  const out: ChampBuilds = { champ: info?.id ?? champ, version, source, builds };
  // Only real stats are cached: a fallback is retried next time.
  if (source === "opgg" && builds.length) await kvSet(key, out).catch(() => undefined);
  return out;
}

/** A build is respected when its core items are in the final inventory (2 of 3 for games under 25 min). */
export function buildRespected(build: Build, finalItems: number[], durationSec: number) {
  const have = build.items.filter((x) => finalItems.includes(x)).length;
  return have >= (durationSec < 25 * 60 ? 2 : 3);
}
