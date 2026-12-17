import { MOTION_INTERVAL, NEARBY_RANGE, separation, signals, type Companion, type Signal, type Visit, type VoyagePose } from "@/lib/voyage";

export type LinkStatus = "connecting" | "online" | "offline" | "occupied" | "unknown";
const endpoint = "/api/voyage";
const headers = { "Content-Type": "application/json" };
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, "0")).join("");

function moved(a: VoyagePose | undefined, b: VoyagePose) {
  return !a || a.space !== b.space || a.stance !== b.stance || a.ship?.knots!==b.ship?.knots ||
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > .04 || Math.abs(a.facing - b.facing) > .02;
}

/** One outstanding request at a time. Exchange only poses and the current
 * short-lived reaction. Slow down when alone or still, wake on interaction. */
export function connectVoyage(me: string, locate: () => VoyagePose,
  receive: (status: LinkStatus, peers: Companion[]) => void) {
  let session = "", seq = 0, failures = 0;
  let previous: VoyagePose | undefined, peers: Companion[] = [];
  let pending: AbortController | undefined, urgent = false;
  let active: Signal | undefined, until = 0, speechOrigin: VoyagePose | undefined;
  let movingUntil = 0;
  let timer: ReturnType<typeof setTimeout>;
  function schedule(ms: number) {
    clearTimeout(timer);
    if (session) timer = setTimeout(pulse, ms);
  }
  async function pulse() {
    if (pending || !session) return;
    const request = pending = new AbortController();
    const timeout = setTimeout(() => request.abort(), 5200);
    urgent = false;
    const pose = locate(), start = performance.now();
    const remaining = Math.ceil(until - start);
    const frame: Visit = { me, session, seq: ++seq, pose };
    if (speechOrigin && separation(speechOrigin, pose) > NEARBY_RANGE) active = undefined;
    if (active && remaining > 0) frame.signal = { ...active, remaining };
    let delay = 2200;
    try {
      const r = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(frame),
        signal: request.signal, cache: "no-store" });
      if (request !== pending) return;
      if (r.status === 403 || r.status === 409) {
        receive(r.status === 409 ? "occupied" : "unknown", []);
        delay = 4000;
        return;
      }
      if (!r.ok) throw new Error("Unreachable");
      const next = await r.json() as Companion[];
      if (request !== pending) return;
      const moving = moved(previous, pose) || next.some(n => moved(peers.find(p => p.puuid === n.puuid)?.pose, n.pose));
      // Clients sample at slightly different times. One duplicate pose
      // in the middle of a run shouldn't switch back to the idle interval.
      if (moving) movingUntil = start + 3 * MOTION_INTERVAL;
      delay = !next.length ? 2200 : start < movingUntil ? MOTION_INTERVAL : 780;
      failures = 0;
      previous = pose;
      peers = next;
      receive("online", peers);
    } catch {
      if (pending !== request) return;
      delay = Math.min(8000, 900 * 2 ** failures++);
      receive("offline", []);
    } finally {
      clearTimeout(timeout);
      if (request === pending) {
        pending = undefined;
        schedule(urgent ? 0 : Math.max(100, delay - (performance.now() - start)));
      }
    }
  }
  function leave() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
    if (session && seq) {
      const body = JSON.stringify({ me, session, seq: ++seq, leave: true });
      void fetch(endpoint, { method: "POST", headers, body, keepalive: true }).catch(() => {});
    }
    session = "";
    peers = [];
    active = previous = speechOrigin = undefined;
  }
  function resume() {
    if (document.hidden) { leave(); return; }
    if (session) return;
    session = randomId();
    seq = failures = 0;
    receive("connecting", []);
    schedule(0);
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", resume);
  resume();
  return {
    send(kind: Signal["kind"], text?: string, to?: string, replyTo?:string) {
      const remaining = signals[kind].duration;
      until = performance.now() + remaining;
      speechOrigin = kind === "say" ? locate() : undefined;
      active = { id: replyTo ?? randomId(), kind, text, to, remaining };
      if (pending) urgent = true;
      else schedule(0);
      return active;
    },
    wake() {
      if (pending) urgent = true;
      else schedule(0);
    },
    close() {
      leave();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
    },
  };
}
