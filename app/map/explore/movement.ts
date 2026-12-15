import { MathUtils } from "three";
import { lands, WORLD } from "../trail";
import { bridges, PAD } from "../terrain";
import type { Surfaces } from "./surfaces";

export const HEIGHT = 8;
export const WALK = 18, RUN = 38;
const MAX_ALTITUDE = 400;
const RADIUS = 1.15, STEP = 1.85;
export const GLIDE_HEIGHT = 2.7;
const { clamp, damp } = MathUtils;
// The far side of the northern peak and a few rocks extend beyond the
// illustrated atlas. Let the traveller circle them, including from the sea.
const shore = PAD * .75;
export const limits = { west:-shore, north:-shore, east:WORLD.w+shore, south:WORLD.h+shore };

// Arrive on an open stretch of the actual road or quay, facing the city.
// Yaw is clockwise from north, as on the compass.
type Arrival = [x:number, z:number, yaw:number, pitch:number];
function onBridge(id: keyof typeof bridges, t:number, pitch:number): Arrival {
  const [x,z,x2,z2] = bridges[id];
  return [x+t*(x2-x),z+t*(z2-z),Math.atan2(x2-x,z-z2),pitch];
}
const arrivals: Record<string, Arrival> = {
  bilgewater: [274, 862, 0, -.045],
  ionia: [294, 419, 1.41, -.065],
  demacia: onBridge("demacia",.51,-.14),
  noxus: [735, 300 + 25*Math.cos(.88), 1.24, -.09],
  piltover: onBridge("piltover",.53,-.193),
  targon: [1317,235,-.01,-.33],
};

export function nearestLand(x: number, z: number) {
  const distance = (l: typeof lands[number]) => (l.x - x)**2 + (l.y - z)**2;
  return lands.reduce((a, b) => distance(a) < distance(b) ? a : b);
}

export function directionDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function createMovement(surface: Surfaces) {
  const input = {
    forward: 0, right: 0, sprint: false, jump: false, held: false, descend: false,
    turn: 0, tilt: 0,
  };
  const p = {
    x: 0, z: 0, y: 0, floor: 0, bodyY: 0, vx: 0, vz: 0, vy: 0, speed: 0,
    yaw: 0, pitch: 0, facing: 0, distance: 25, stride: 0, bank: 0,
    grounded: true, flying: false, water: false, landing: 0, age: 0,
  };
  let heldTime = 0, airTime = 0;
  function stop() {
    input.forward = input.right = input.turn = input.tilt = 0;
    input.jump = input.held = input.sprint = input.descend = false;
    heldTime = p.speed = p.vx = p.vz = 0;
  }
  function summon(region: string) {
    stop();
    [p.x, p.z, p.yaw, p.pitch] = arrivals[region] ?? arrivals.bilgewater;
    p.floor = surface(p.x, p.z, Infinity).floor;
    p.y = p.bodyY = p.floor;
    p.facing = p.yaw;
    p.grounded = true;
    p.flying = p.water = false;
    p.age = p.stride = p.bank = p.vy = p.landing = airTime = 0;
    p.distance = 25;
  }
  function look(yaw: number, pitch: number) {
    p.yaw += yaw;
    p.pitch = clamp(p.pitch + pitch, -.46, 1.28);
  }
  function zoom(factor: number) {
    p.distance = clamp(p.distance * factor, 14, 58);
  }

  function step(dt: number) {
    p.age += dt;
    look(input.turn * dt * 2.3, input.tilt * dt * 1.6);
    heldTime = input.held ? heldTime + dt : 0;
    if (input.jump && (p.grounded || p.water || airTime < .1)) {
      p.vy = 39;
      p.grounded = false;
    }
    input.jump = false;
    const rising = input.held && (heldTime >= .18 || p.flying);
    if (rising) {
      p.grounded = false;
      p.flying = true;
    }

    const speed = p.flying ? (input.sprint ? 94 : 51) : (input.sprint ? RUN : WALK);
    const magnitude = Math.max(1, Math.hypot(input.right, input.forward));
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const vx = (input.right*cos + input.forward*sin) * speed / magnitude;
    const vz = (input.right*sin - input.forward*cos) * speed / magnitude;
    const drag = p.flying ? 8 : 15;
    p.vx = damp(p.vx, vx, drag, dt);
    p.vz = damp(p.vz, vz, drag, dt);
    if (Math.hypot(p.vx, p.vz) < .04) p.vx = p.vz = 0;
    const turn = vx || vz ? directionDelta(p.facing, Math.atan2(vx, -vz))
      : p.vx || p.vz ? directionDelta(p.facing, Math.atan2(p.vx, -p.vz)) : 0;
    p.facing += turn * (1 - Math.exp(-dt * (p.flying ? 9 : 16)));
    p.bank = damp(p.bank, clamp(turn, -1, 1), 8, dt);

    const x = p.x, z = p.z;
    // Slide along façades. A steep natural slope slows the traveller, but
    // never prevents reaching a mountain top or coming ashore.
    const move = (dx: number, dz: number) => {
      if (!dx && !dz) return;
      const nx = clamp(p.x + dx, limits.west, limits.east), nz = clamp(p.z + dz, limits.north, limits.south);
      const s = surface(nx, nz, p.y + HEIGHT, RADIUS);
      if (s.floor > p.y + STEP && s.floor > s.land) return;
      // Check the whole opening before stepping up. Otherwise the next
      // query would start inside an arch and put the player on its roof.
      if ((s.floor || GLIDE_HEIGHT) + HEIGHT > s.ceiling + .001) return;
      const rise = Math.max(0, s.land - p.y);
      const k = rise > 0 ? Math.min(1, speed * dt / rise) : 1;
      p.x += (nx - p.x)*k;
      p.z += (nz - p.z)*k;
    };
    move(p.vx * dt, 0);
    move(0, p.vz * dt);
    const travel = Math.hypot(p.x - x, p.z - z);
    p.speed = damp(p.speed, travel / dt, 24, dt);
    if (p.speed < .04) p.speed = 0;
    if (p.grounded) p.stride += travel * Math.PI / (5 + 2.6 * clamp((p.speed-WALK)/(RUN-WALK), 0, 1));

    const s = surface(p.x, p.z, p.y + HEIGHT, RADIUS);
    p.floor = s.floor;
    p.water = s.floor === 0;
    const ground = p.water ? GLIDE_HEIGHT : s.floor;
    if (p.water || p.y - ground > STEP) p.grounded = false;
    if (p.water || (p.y - ground > 10 && p.vy < 0)) p.flying = true;
    if (p.flying) {
      const sink = input.descend ? 68 : (vx || vz) ? 13 : 29;
      p.vy = damp(p.vy, rising ? 59 : -sink, 7.5, dt);
    } else if (!p.grounded) p.vy -= 96 * dt;
    p.y += p.vy * dt;
    const limit = Math.min(MAX_ALTITUDE, s.ceiling - HEIGHT);
    if (p.y > limit) { p.y = limit; p.vy = Math.min(0, p.vy); }
    p.landing = damp(p.landing, 0, 10, dt);
    if (p.grounded || p.y <= ground) {
      if (!p.water && !p.grounded && !rising) p.landing = clamp(-p.vy / 38,0,1);
      p.y = ground;
      p.vy = rising ? Math.max(0,p.vy) : 0;
      p.flying = p.water || rising;
      p.grounded = !p.flying;
    }
    airTime = p.grounded ? 0 : airTime + dt;
    // Take the edge off individual stair treads without sinking into slopes.
    p.bodyY = clamp(damp(p.bodyY, p.y, 26, dt), p.y - .38, p.y + .75);
    if (Math.abs(p.bodyY - p.y) < .001) p.bodyY = p.y;
  }
  function advance(seconds: number) {
    // Limit both the catch-up after a suspended tab and the distance per
    // collision test. Even a boosted flight cannot skip a railing.
    const elapsed = clamp(seconds, 0, .15);
    const count = Math.ceil(elapsed * 120);
    for (let i = 0; i < count; i++) step(elapsed / count);
  }
  return { pose: p, input, summon, advance, look, zoom, stop };
}

export type Movement = ReturnType<typeof createMovement>;
export type Pose = Movement["pose"];
