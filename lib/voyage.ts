import { deckAt, HELM, SHIP_SCALE, withinDeck } from "./deck";
import { limits } from "./geography";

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
export const MAX_KNOTS = 31, MAX_ASTERN = 9;
/** Only the last helmsman publishes a mooring. A speed, including zero,
 * means the wheel is occupied. Passenger positions are local to the deck. */
export type ShipFix = { x:number; z:number; heading:number; knots?:number };
/** Height above the planks is only needed when standing on a fitting. */
export type DeckPosition = { x:number; z:number; facing:number; lift?:number };
export const signals = {
  wave: { label: "Saluer", text: "Salut !", duration: 4200 },
  cheer: { label: "Applaudir", text: "Bravo !", duration: 4200 },
  dance: { label: "Danser", text: "On danse ?", duration: 10_000 },
  highFive: { label: "Tope là !", text: "Tope là ?", duration: 10_000 },
  clap: { label: "Taper dans la main", text: "Tope là !", duration: 3600 },
  say: { label: "Envoyer", text: "", duration: 8000 },
  invite: { label: "Inviter", text: "Rejoins-moi !", duration: 15_000 },
};
export type Gesture = "wave" | "cheer" | "dance" | "clap";
export type Signal = { id: string; kind: keyof typeof signals; text?: string; to?: string; remaining: number };
export type VoyagePose = {
  x: number; y: number; z: number; facing: number;
  region: string; space: string; stance: "ground" | "air" | "flight" | "swim";
  ship?:ShipFix; deck?:DeckPosition;
};
export type Visit = { me: string; session: string; seq: number; pose?: VoyagePose; signal?: Signal };
export type Companion = { puuid: string; pose: VoyagePose; signal?: Signal };
export type Explorer = { puuid: string; name: string; profileIcon?: number; tagLine?: string };

function heightDifference(a:VoyagePose,b:VoyagePose) {
  if(a.deck && b.deck) {
    const height=(d:DeckPosition)=>deckAt(d.x)+(d.lift??0);
    return (height(a.deck)-height(b.deck))*SHIP_SCALE;
  }
  return a.y-b.y;
}

export function separation(a: VoyagePose, b: VoyagePose) {
  if(a.space!==b.space) return Infinity;
  // Two samples of the same voyage can be more than a ship's beam apart
  // at full speed. Measure between the passengers, independent of the sea.
  if(a.deck && b.deck) return Math.hypot((a.deck.x-b.deck.x)*SHIP_SCALE,
    (a.deck.z-b.deck.z)*SHIP_SCALE,heightDifference(a,b));
  return Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y);
}

export function canHighFive(a: VoyagePose, b: VoyagePose) {
  return a.stance==="ground" && b.stance==="ground" && a.ship?.knots===undefined && b.ship?.knots===undefined &&
    !!a.deck===!!b.deck && Math.abs(heightDifference(a,b))<4 && separation(a,b)<=DANCE_RANGE;
}

const regions = ["bilgewater", "demacia", "noxus", "ionia", "piltover", "targon"];
function between(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}

function onChart(x:number, z:number) {
  return between(x,limits.west,limits.east) && between(z,limits.north,limits.south);
}

function validSpace(space:string) {
  if(space==="land" || space==="sea" || space==="zaun") return true;
  // Door addresses are signed world coordinates in tenths of a map unit.
  const door=/^door-(-?\d{1,5})-(-?\d{1,5})$/.exec(space);
  return !!door && onChart(Number(door[1])/10, Number(door[2])/10);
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
  if (!onChart(x,z) || !between(y, -200, 400) ||
      !between(facing, -Math.PI - .001, Math.PI + .001) || !regions.includes(region) ||
      typeof space !== "string" || !validSpace(space) ||
      !["ground", "flight", "air", "swim"].includes(stance) ||
      (stance === "swim") !== (space === "sea") || (stance === "flight" && space !== "land")) return;
  visit.pose = { x, y, z, facing, region, space, stance };
  if(v.pose.deck!==undefined) {
    const d=v.pose.deck;
    if(!d || space!=="land" || stance!=="ground" || !Number.isFinite(d.x) || !Number.isFinite(d.z) ||
      !withinDeck(d.x,d.z) || !between(d.facing,-Math.PI,Math.PI)) return;
    visit.pose.deck={x:d.x,z:d.z,facing:d.facing};
    if(d.lift!==undefined) {
      if(!between(d.lift,0,3)) return;
      visit.pose.deck.lift=d.lift;
    }
  }
  if(v.pose.ship!==undefined) {
    const s=v.pose.ship;
    if(!s || !onChart(s.x,s.z) ||
      !between(s.heading,-Math.PI,Math.PI)) return;
    const fix:ShipFix={x:s.x,z:s.z,heading:s.heading};
    if(s.knots!==undefined) {
      const {deck}=visit.pose;
      if(!deck || deck.lift || Math.hypot(deck.x-HELM,deck.z)>.1 || !between(s.knots,-MAX_ASTERN,MAX_KNOTS) ||
        Math.hypot(s.x+Math.sin(s.heading)*HELM*SHIP_SCALE-x,s.z-Math.cos(s.heading)*HELM*SHIP_SCALE-z)>3 ||
        !between(y,5,28)) return;
      fix.knots=s.knots;
    }
    visit.pose.ship=fix;
  }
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
    } else if (kind === "invite" || kind === "highFive" || kind === "clap") {
      if (typeof to !== "string" || !to || to.length > 150 || to === v.me) return;
      signal.to = to;
    }
    visit.signal = signal;
  }
  return visit;
}
