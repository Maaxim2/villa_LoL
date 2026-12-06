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

async function fromOpgg(champ: string, champName: string, legendary: Set<number>): Promise<Build[]> {
  const call = await mcpSession();
  const tools = await call("tools/list", {});
  const tool = tools.tools?.find((t: any) => t.name === TOOL);
  const props: Record<string, any> = tool?.inputSchema?.properties ?? {};
  const required: string[] = tool?.inputSchema?.required ?? [];
  const args: Record<string, unknown> = {};
  for (const [k, def] of Object.entries(props)) {
    const options: string[] | undefined = def.enum ?? def.items?.enum;
    if (/champion/i.test(k)) {
      args[k] = options?.find((o) => norm(o) === norm(champ) || norm(o) === norm(champName)) ?? norm(champ);
    } else if (/position|lane|role/i.test(k)) {
      const any = options?.find((o) => /^(none|all|any)$/i.test(o));
      if (any) args[k] = any;
      else if (required.includes(k)) args[k] = options?.[0] ?? "mid";
    } else if (/desired_output_fields/i.test(k)) {
      if (required.includes(k)) args[k] = ["data"];
    } else if (required.includes(k) && options?.length) {
      args[k] = options[0];
    }
  }
  const res = await call("tools/call", { name: TOOL, arguments: args });
  return parseBuilds(res, legendary);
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
  if (builds.length) await kvSet(key, out).catch(() => undefined);
  return out;
}

/** A build is respected when its core items are in the final inventory (2 of 3 for games under 25 min). */
export function buildRespected(build: Build, finalItems: number[], durationSec: number) {
  const have = build.items.filter((x) => finalItems.includes(x)).length;
  return have >= (durationSec < 25 * 60 ? 2 : 3);
}
