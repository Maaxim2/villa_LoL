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
