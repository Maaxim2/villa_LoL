import { getChampions } from "./ddragon";
import { kvGet, kvSet } from "./store";

/**
 * Item builds and rune pages played at least MIN_PLAY times this patch, from OP.GG's public MCP
 * server (https://mcp-api.op.gg/mcp, tool lol_get_champion_analysis), cached per patch.
 */
export interface Build {
  /** Stable id: the core item ids joined by "-", then "~" and the rune page id when there is one. */
  id: string;
  /** Core items, in buy order (Data Dragon item ids). */
  items: number[];
  /** Share of games using this build, when known. */
  pickRate?: number;
  /** Games played with these items this patch, when known. */
  play?: number;
  /** Rune page that goes with it (the main page of the role these items come from). */
  runes?: RunePage;
}

/** A rune page. Ids are Data Dragon rune ids (runesReforged.json); names come from OP.GG in French. */
export interface RunePage {
  id: string;
  play: number;
  primaryStyle: number;
  primaryName?: string;
  /** Keystone first. */
  primary: number[];
  primaryNames?: string[];
  secondaryStyle: number;
  secondaryName?: string;
  secondary: number[];
  secondaryNames?: string[];
  shards: number[];
  shardNames?: string[];
}

/** A build or rune page must have been played at least this many times this patch. */
export const MIN_PLAY = 10;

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
const FIELDS = [
  "data.core_items.{ids[],pick_rate,play}",
  "data.fourth_items[].{ids[],pick_rate,play}",
  "data.fifth_items[].{ids[],pick_rate,play}",
  "data.sixth_items[].{ids[],pick_rate,play}",
  "data.runes.{id,play,primary_page_id,primary_page_name,primary_rune_ids[],primary_rune_names[],secondary_page_id,secondary_page_name,secondary_rune_ids[],secondary_rune_names[],stat_mod_ids[],stat_mod_names[]}",
];

/* ------------------------------------------------------------------ */
/* OP.GG compact text                                                  */
/* ------------------------------------------------------------------ */

/**
 * OP.GG answers in a compact text: "class X: field1,field2" headers, then one expression
 * such as LolGetChampionAnalysis(Data(CoreItems([3118,4645,3157],29211,0.13))).
 * Returns it as plain objects, with the field names of the headers.
 */
export function parseCompact(text: string): unknown {
  const classes = new Map<string, string[]>();
  const body: string[] = [];
  for (const line of text.split("\n")) {
    const h = line.match(/^class (\w+):\s*(.*)$/);
    if (h) classes.set(h[1], h[2].split(",").map((x) => x.trim()).filter(Boolean));
    else if (line.trim()) body.push(line);
  }
  const src = body.join("\n");
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const value = (): unknown => {
    ws();
    const c = src[i];
    if (c === "[") {
      i++;
      const out: unknown[] = [];
      for (;;) {
        ws();
        if (src[i] === "]") { i++; return out; }
        out.push(value());
        ws();
        if (src[i] === ",") i++;
        else if (src[i] === "]") { i++; return out; }
        else throw new Error(`OP.GG: ']' attendu en ${i}`);
      }
    }
    if (c === "'" || c === '"') {
      i++;
      let s = "";
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\" && i + 1 < src.length) { s += src[i + 1]; i += 2; } else s += src[i++];
      }
      i++;
      return s;
    }
    const tok = src.slice(i).match(/^[\w.+-]+/)?.[0];
    if (!tok) throw new Error(`OP.GG: valeur illisible en ${i}`);
    i += tok.length;
    ws();
    if (src[i] === "(") {
      i++;
      const args: unknown[] = [];
      for (;;) {
        ws();
        if (src[i] === ")") { i++; break; }
        args.push(value());
        ws();
        if (src[i] === ",") i++;
        else if (src[i] === ")") { i++; break; }
        else throw new Error(`OP.GG: ')' attendu en ${i}`);
      }
      const fields = classes.get(tok) ?? args.map((_, k) => String(k));
      return Object.fromEntries(fields.map((f, k) => [f, args[k]]));
    }
    if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(tok)) return Number(tok);
    if (tok === "None" || tok === "null") return null;
    if (tok === "True" || tok === "true") return true;
    if (tok === "False" || tok === "false") return false;
    return tok;
  };
  return value();
}

/** The rune page of an OP.GG answer (JSON or compact text). */
export function runePage(data: unknown): RunePage | undefined {
  if (typeof data === "string") {
    try {
      data = parseCompact(data);
    } catch {
      return undefined;
    }
  }
  const d = (data as any)?.data ?? data;
  const r = Array.isArray(d?.runes) ? d.runes[0] : d?.runes;
  const nums = (x: unknown) => (Array.isArray(x) ? x.map(Number).filter((n) => Number.isFinite(n)) : []);
  const strs = (x: unknown) => (Array.isArray(x) ? x.map(String) : undefined);
  if (!r || !nums(r.primary_rune_ids).length) return undefined;
  const primary = nums(r.primary_rune_ids), secondary = nums(r.secondary_rune_ids), shards = nums(r.stat_mod_ids);
  return {
    id: String(r.id ?? [...primary, ...secondary, ...shards].join("-")),
    play: Number(r.play ?? 0) || 0,
    primaryStyle: Number(r.primary_page_id ?? 0),
    primaryName: r.primary_page_name ?? undefined,
    primary,
    primaryNames: strs(r.primary_rune_names),
    secondaryStyle: Number(r.secondary_page_id ?? 0),
    secondaryName: r.secondary_page_name ?? undefined,
    secondary,
    secondaryNames: strs(r.secondary_rune_names),
    shards,
    shardNames: strs(r.stat_mod_names),
  };
}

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
  if (typeof data === "string") {
    try {
      data = parseCompact(data);
    } catch {
      return idListsLoose(data as string, field);
    }
  }
  if (data && typeof data === "object") {
    const d = (data as any).data ?? data;
    const v = d?.[field];
    const arr = Array.isArray(v) ? v : v ? [v] : [];
    return arr.map((x: any) => ({ ids: (x.ids ?? []).map(Number), play: Number(x.play ?? 0) })).filter((x) => x.ids.length);
  }
  return [];
}

/** Last resort for compact text the parser could not read: regex on "CoreItems(...)". */
function idListsLoose(data: string, field: string): { ids: number[]; play: number }[] {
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

/** What OP.GG says about one position of a champion. */
export interface PositionStats {
  pos: string;
  core?: { ids: number[]; play: number };
  next: { ids: number[]; play: number }[];
  runes?: RunePage;
}

/**
 * Every build played at least MIN_PLAY times: the core of each position, and its variants
 * (two core items + a 4th/5th/6th item played that often). Each one comes with the main
 * rune page of its position, when that page was played that often too.
 */
export function buildPool(perPos: PositionStats[], legendary: Set<number>, min = MIN_PLAY): Build[] {
  const out: Build[] = [];
  const seen = new Set<string>();
  const legend = (ids: number[]) => ids.filter((x) => legendary.has(x));
  for (const p of perPos) {
    if (!p.core || p.core.play < min) continue;
    const runes = p.runes && p.runes.play >= min ? p.runes : undefined;
    const push = (ids: number[], play: number) => {
      const core = legend(ids).slice(0, 3);
      if (core.length < 3) return;
      const key = [...core].sort().join("-") + (runes ? `~${runes.id}` : "");
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ id: core.join("-") + (runes ? `~${runes.id}` : ""), items: core, play, ...(runes ? { runes } : {}) });
    };
    const main = legend(p.core.ids);
    push(main, p.core.play);
    if (main.length < 3) continue;
    for (const n of p.next) {
      if (n.play < min) continue;
      for (const extra of legend(n.ids)) {
        if (main.includes(extra)) continue;
        push([main[0], main[1], extra], n.play);
        push([main[0], main[2], extra], n.play);
      }
    }
  }
  return out;
}

async function fromOpgg(champ: string, champName: string, legendary: Set<number>): Promise<Build[]> {
  const call = await mcpSession();
  const ask = async (position: string, champion: string) =>
    resultData(await call("tools/call", { name: TOOL, arguments: { game_mode: "ranked", champion, position, lang: "fr_FR", desired_output_fields: FIELDS, client_app: "VillaLoL/1.0" } }));
  // The champion key: from its French display name first, then from its Data Dragon id.
  const keys = [...new Set([opggChampion(champName), opggChampion(champ.replace(/([a-z])([A-Z])/g, "$1 $2")), champ.toUpperCase()])];
  const perPos: PositionStats[] = [];
  for (const key of keys) {
    for (const pos of POSITIONS) {
      const data = await ask(pos, key).catch(() => undefined);
      if (data == null) continue;
      const parsed = typeof data === "string" ? (() => { try { return parseCompact(data); } catch { return data; } })() : data;
      const core = idLists(parsed, "core_items")[0];
      if (core) perPos.push({ pos, core, next: ["fourth_items", "fifth_items", "sixth_items"].flatMap((f) => idLists(parsed, f)), runes: runePage(parsed) });
    }
    if (perPos.length) break;
  }
  perPos.sort((a, b) => (b.core!.play ?? 0) - (a.core!.play ?? 0));
  return buildPool(perPos, legendary);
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

/** Builds of a champion played 10+ times this patch, cached per patch. */
export async function getBuilds(champ: string): Promise<ChampBuilds> {
  const { version, champs } = await getChampions();
  // v2: whole pool of builds played 10+ times, with runes.
  const key = `villa:builds2:${version}:${champ.toLowerCase()}`;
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

export { buildRespected } from "./collection";
