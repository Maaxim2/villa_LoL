/** Simultaneous explorers. A location in a room always carries the actual
 * door, since several buildings use the same local floor plan. */
export const guestExplorers = [
  { puuid: "guest-amber", name: "Ambre" }, { puuid: "guest-jade", name: "Jade" },
  { puuid: "guest-dawn", name: "Aurore" }, { puuid: "guest-mist", name: "Brume" },
];
export const VISIT_TTL = 12_000;
export const MESSAGE_LIMIT = 72;
export const MOTION_INTERVAL = 310;
export const NEARBY_RANGE = 140;
export const DANCE_RANGE = 22;
export const signals = {
  wave: { label: "Saluer", text: "Salut !", duration: 4200 },
  cheer: { label: "Applaudir", text: "Bravo !", duration: 4200 },
  dance: { label: "Danser", text: "On danse ?", duration: 10_000 },
  say: { label: "Envoyer", text: "", duration: 8000 },
  invite: { label: "Inviter", text: "Rejoins-moi !", duration: 15_000 },
};
export type Gesture = "wave" | "cheer" | "dance";
export type Signal = { id: string; kind: keyof typeof signals; text?: string; to?: string; remaining: number };
export type VoyagePose = {
  x: number; y: number; z: number; facing: number;
  region: string; space: string; stance: "ground" | "air" | "flight" | "swim";
};
export type Visit = { me: string; session: string; seq: number; pose?: VoyagePose; signal?: Signal };
export type Companion = { puuid: string; pose: VoyagePose; signal?: Signal };
export type Explorer = { puuid: string; name: string; profileIcon?: number; tagLine?: string };

export function separation(a: VoyagePose, b: VoyagePose) {
  return a.space === b.space ? Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) : Infinity;
}

const regions = ["bilgewater", "demacia", "noxus", "ionia", "piltover", "targon"];
function between(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}

/** Rebuild the packet from an allow-list. A client cannot attach a name,
 * image URL, game rewards, or an arbitrary lifetime to their character. */
export function parseVisit(raw: unknown): Visit | undefined {
  const v = raw as Partial<Visit> & { leave?: boolean };
  if (!v || typeof v.me !== "string" || !v.me || v.me.length > 150 ||
      typeof v.session !== "string" || !/^[a-zA-Z0-9_-]{12,64}$/.test(v.session) ||
      typeof v.seq !== "number" || !Number.isSafeInteger(v.seq) || v.seq < 1) return;
  const visit: Visit = { me: v.me, session: v.session, seq: v.seq };
  if (v.leave === true) return visit;
  if (!v.pose) return;
  const { x, y, z, facing, region, space, stance } = v.pose;
  if (!between(x, -108, 1644) || !between(z, -108, 1132) || !between(y, -200, 400) ||
      !between(facing, -Math.PI - .001, Math.PI + .001) || !regions.includes(region) ||
      typeof space !== "string" || !/^(?:land|sea|zaun|door-\d{1,5}-\d{1,5})$/.test(space) ||
      !["ground", "flight", "air", "swim"].includes(stance) ||
      (stance === "swim") !== (space === "sea") || (stance === "flight" && space !== "land")) return;
  visit.pose = { x, y, z, facing, region, space, stance };
  if (v.signal) {
    const { id, kind, remaining, text, to } = v.signal;
    if (typeof id !== "string" || !/^[a-z0-9_-]{1,48}$/i.test(id) ||
        typeof kind !== "string" || !Object.hasOwn(signals, kind) ||
        !between(remaining, 1, signals[kind].duration)) return;
    const signal: Signal = { id, kind, remaining };
    if (kind === "say") {
      if (typeof text !== "string" || text.length > MESSAGE_LIMIT) return;
      signal.text = text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
      if (!signal.text) return;
    } else if (kind === "invite") {
      if (typeof to !== "string" || !to || to === v.me) return;
      signal.to = to;
    }
    visit.signal = signal;
  }
  return visit;
}
