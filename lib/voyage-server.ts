import { kvGet, presenceStore } from "./store";
import type { State } from "./types";
import { canHighFive, guestExplorers, NEARBY_RANGE, separation, VISIT_TTL, type Companion, type Visit } from "./voyage";

type Frame = Visit & { at: number };
const prefix = "villa:voyage:";
const local = new Map<string, Frame>();
let roster: { ids: string[]; until: number } | undefined;

async function participants(now: number, joining: boolean) {
  // Keep only identifiers. Do not fetch the game history or Riot data on
  // every step, and refresh immediately when someone joins the map.
  if (!roster || joining || now >= roster.until) {
    const state = await kvGet<State>("villa:state");
    const players = state?.players.length ? state.players : guestExplorers;
    roster = { ids: players.map(p => p.puuid), until: now + VISIT_TTL };
  }
  return roster.ids;
}

// Keep a short tombstone after leaving. A delayed request from a closed
// tab must not bring its character back or evict the new owner of the slot.
const exchangeRedis = `
local old = redis.call("GET", KEYS[1])
if old then
  local a, b = cjson.decode(old), cjson.decode(ARGV[1])
  if a.session == b.session then
    if not a.pose or a.seq >= b.seq then return {0} end
  elseif a.pose then return {0} end
end
redis.call("SET", KEYS[1], ARGV[1], "PX", ARGV[2])
local result = {1}
for i = 2, #KEYS do
  local v = redis.call("GET", KEYS[i])
  if v then table.insert(result, v) end
end
return result`;

/** One replaceable slot per player. Updating one slot never rewrites the
 * other players' positions or the permanent villa state. */
async function exchange(frame: Frame, ids: string[]): Promise<Frame[] | undefined> {
  const { sql, redis } = await presenceStore();
  const key = prefix + frame.me;
  const json = JSON.stringify(frame);
  if (sql) {
    const [row] = await sql`
      WITH accepted AS (
        INSERT INTO villa_kv (key, value, expires_at)
        VALUES (${key}, ${json}::jsonb, now() + ${VISIT_TTL} * interval '1 millisecond')
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at
        WHERE villa_kv.expires_at <= now() OR
          CASE WHEN villa_kv.value->>'session' = ${frame.session}
            THEN villa_kv.value ? 'pose' AND (villa_kv.value->>'seq')::bigint < ${frame.seq}
            ELSE NOT (villa_kv.value ? 'pose') END
        RETURNING key
      ), expired AS (
        DELETE FROM villa_kv WHERE key LIKE 'villa:voyage:%' AND key <> ${key}
          AND expires_at <= now() AND ${frame.seq === 1}
      )
      SELECT EXISTS(SELECT FROM accepted) AS ok,
        COALESCE(jsonb_agg(value), '[]'::jsonb) AS frames
      FROM villa_kv WHERE key LIKE 'villa:voyage:%' AND key <> ${key} AND expires_at > now()`;
    return row.ok ? row.frames as Frame[] : undefined;
  }
  if (redis) {
    const keys = [key, ...ids.filter(id => id !== frame.me).map(id => prefix + id)];
    const [ok, ...peers] = await redis.eval<[string, number], [number, ...(string | Frame)[]]>(
      exchangeRedis, keys, [json, VISIT_TTL]);
    return ok ? peers.map(p => typeof p === "string" ? JSON.parse(p) as Frame : p) : undefined;
  }
  // A single local Next server needs no file or database for live positions.
  for (const [id, old] of local) if (frame.at - old.at >= VISIT_TTL) local.delete(id);
  const old = local.get(frame.me);
  if (old && (old.session === frame.session ? !old.pose || old.seq >= frame.seq : old.pose)) return;
  local.set(frame.me, frame);
  return Array.from(local.values());
}

export async function publishVisit(visit: Visit, now = Date.now()) {
  const ids = await participants(now, visit.seq === 1);
  if (!ids.includes(visit.me) || (visit.signal?.to && !ids.includes(visit.signal.to))) return "unknown";
  const frames = await exchange({ ...visit, at: now }, ids);
  if (!frames) return "occupied";
  const peers: Companion[] = [];
  if (!visit.pose) return peers;
  for (const { me, pose, at, signal } of frames) {
    const age = Math.max(0, now - at);
    if (!pose || age >= VISIT_TTL || me === visit.me || !ids.includes(me)) continue;
    const peer: Companion = { puuid: me, pose };
    if (signal && signal.remaining > age) {
      // Only a live, reciprocal request can trigger a paired animation.
      // A late response cannot answer the next offer to the same person.
      const local=visit.signal;
      const deliver=signal.kind==="invite" ? signal.to===visit.me :
        signal.kind==="highFive" || signal.kind==="clap" ?
          signal.to===visit.me && canHighFive(visit.pose,pose) &&
          (signal.kind==="highFive" || (local?.kind==="highFive" || local?.kind==="clap") &&
            local.id===signal.id && local.to===me) :
          separation(visit.pose,pose)<=NEARBY_RANGE;
      if(deliver) peer.signal = { ...signal, remaining: signal.remaining - age };
    }
    peers.push(peer);
  }
  return peers;
}
