import { MathUtils } from "three";
import { lands } from "../trail";
import { bridges } from "../terrain";
import { capitals, limits } from "../../../lib/geography";
import { approachCape, capes } from "../capes";
import type { Surfaces } from "./surfaces";

export const HEIGHT = 8;
export const WALK = 18, RUN = 38;
const MAX_ALTITUDE = 400;
const RADIUS = 1.15, STEP = 1.85;
export const GLIDE_HEIGHT = 2.7;
export const SUBMERGED = -HEIGHT - 2;
const { clamp, damp, lerp, smoothstep } = MathUtils;
export { limits };

// Arrive on an open stretch of the actual road or quay, facing the city.
// Yaw is clockwise from north, as on the compass.
type Arrival = [x:number, z:number, yaw:number, pitch:number];
function onBridge(id: keyof typeof bridges, t:number, pitch:number): Arrival {
  const [x,z,x2,z2] = bridges[id];
  return [x+t*(x2-x),z+t*(z2-z),Math.atan2(x2-x,z-z2),pitch];
}
const arrivals: Record<string, Arrival> = {
  bilgewater: [capitals.bilgewater.x+47, capitals.bilgewater.z+120, 0, -.045],
  ionia: [capitals.ionia.x+24, capitals.ionia.z+88, -.27, -.26],
  demacia: [capitals.demacia.x-69, capitals.demacia.z+115, .35, -.31],
  noxus: [capitals.noxus.x-21, capitals.noxus.z+115, .18, -.19],
  piltover: onBridge("industrial",.57,-.193),
  targon: [capitals.targon.x+2, capitals.targon.z+61, -.01, -.33],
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
    turn: 0, tilt: 0, dive: false,
  };
  const p = {
    x: 0, z: 0, y: 0, floor: 0, bodyY: 0, vx: 0, vz: 0, vy: 0, speed: 0,
    yaw: 0, pitch: 0, facing: 0, distance: 25, stride: 0, bank: 0,
    grounded: true, flying: false, water: false, swimming: false, indoors: false,
    canDive: false, blockedAbove: false, landing: 0, age: 0,
  };
  let heldTime = 0, airTime = 0, diving = false;
  function stop() {
    input.forward = input.right = input.turn = input.tilt = 0;
    input.jump = input.held = input.sprint = input.descend = input.dive = false;
    heldTime = p.speed = p.vx = p.vz = 0;
  }
  function place(x:number, z:number, yaw:number, pitch:number, mode:"shore"|"room"|"sea"="shore", y?:number) {
    stop();
    Object.assign(p,{x,z,yaw,pitch});
    p.indoors = mode === "room";
    p.swimming = mode === "sea";
    p.floor = surface(x,z,y === undefined ? Infinity : y+HEIGHT,RADIUS,p.swimming).floor;
    p.y = p.bodyY = Math.max(y ?? p.floor,p.floor);
    p.facing = p.yaw;
    p.grounded = !p.swimming;
    p.water = p.swimming;
    p.flying = p.canDive = p.blockedAbove = diving = false;
    p.age = p.stride = p.bank = p.vy = p.landing = airTime = 0;
    p.distance = p.indoors ? 23 : 25;
  }
  function summon(region: string) {
    const site=capes.find(site=>site.id===region);
    if(site) {
      const {x,z}=approachCape(site);
      return place(x,z,-site.angle,site.pitch);
    }
    place(...(arrivals[region] ?? arrivals.bilgewater));
    if(region==="ionia") p.distance=29;
  }
  function look(yaw: number, pitch: number) {
    p.yaw += yaw;
    p.pitch = clamp(p.pitch + pitch, p.swimming ? -1.12 : -.46, 1.28);
  }
  function zoom(factor: number) {
    p.distance = clamp(p.distance * factor, 14, 58);
  }

  function step(dt: number) {
    p.age += dt;
    look(input.turn * dt * 2.3, input.tilt * dt * 1.6);
    heldTime = input.held ? heldTime + dt : 0;
    if (input.jump && !p.swimming && (p.grounded || p.water || airTime < .1)) {
      p.vy = 39;
      p.grounded = false;
    }
    input.jump = false;
    const rising = input.held && !p.indoors && !p.swimming && (heldTime >= .18 || p.flying);
    if (rising) {
      p.grounded = false;
      p.flying = true;
    }

    const speed = p.swimming ? (input.sprint ? 48 : 22) : p.flying ? (input.sprint ? 94 : 51) : (input.sprint ? RUN : WALK);
    const magnitude = Math.max(1, Math.hypot(input.right, input.forward));
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const vx = (input.right*cos + input.forward*sin) * speed / magnitude;
    const vz = (input.right*sin - input.forward*cos) * speed / magnitude;
    const drag = p.swimming ? 6 : p.flying ? 8 : 15;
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
      const s = surface(nx, nz, p.y + HEIGHT, RADIUS, p.swimming);
      if (s.floor > p.y + STEP && s.floor > s.land) return;
      // Check the whole opening before stepping up. Otherwise the next
      // query would start inside an arch and put the player on its roof.
      if ((p.swimming ? s.floor : s.floor || GLIDE_HEIGHT) + HEIGHT > s.ceiling + .001) return;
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

    let s = surface(p.x, p.z, p.y + HEIGHT, RADIUS, p.swimming);
    p.canDive = false;
    if (s.floor === 0 && !p.swimming && !rising && p.y <= GLIDE_HEIGHT + .6) {
      const bed = surface(p.x,p.z,p.y+HEIGHT,RADIUS,true);
      p.canDive = bed.floor <= SUBMERGED;
      if (p.canDive && input.dive) {
        s = bed;
        p.swimming = diving = true;
        p.flying = p.grounded = p.canDive = false;
        // Fold the glider before accelerating into the water. Keep any
        // downward momentum from the approach, including a running dive.
        p.vy = clamp(p.vy,-17,0);
      }
    }
    input.dive = false;
    p.floor = s.floor;
    p.water = s.floor <= 0;
    p.blockedAbove = false;
    if (p.swimming) {
      // A tap takes the whole body through the surface. At depth, neutral
      // buoyancy lets go of the controls without drifting back up.
      if (p.y <= SUBMERGED || input.held) diving = false;
      const up = input.held || (s.land>SUBMERGED && s.floor===s.land) ||
        (!diving && !input.descend && p.y > SUBMERGED+.2);
      const vertical = up ? 1 : input.descend || diving ? -1 : 0;
      // Displacing the surface slows the first stroke in both directions.
      // At depth the swimmer regains full thrust and neutral buoyancy.
      const thrust=lerp(input.sprint ? 19 : up ? 16 : 14, input.sprint ? 40 : 25, smoothstep(-p.y,5,15));
      p.vy = damp(p.vy,vertical*thrust,7,dt);
      if (Math.abs(p.vy)<.04) p.vy = 0;
      const covered = s.ceiling < HEIGHT+GLIDE_HEIGHT;
      const top = covered ? Math.min(s.ceiling-HEIGHT,Math.max(SUBMERGED,s.floor)) : s.ceiling-HEIGHT;
      p.y = clamp(p.y + p.vy*dt,s.floor,top);
      p.blockedAbove = covered && p.y===top;
      if ((p.y===top && p.vy>0) || (p.y===s.floor && p.vy<0)) p.vy = 0;
      p.stride += dt*(1.9 + p.speed*.135 + Math.abs(p.vy)*.055);
      if (p.y >= GLIDE_HEIGHT || s.floor > 0) {
        // A shelving beach carries the swimmer out. A low pier, on the
        // other hand, must keep them below its deck until they swim clear.
        p.swimming = diving = false;
        p.floor = Math.max(0,s.floor);
        p.flying = p.water;
        p.grounded = !p.water;
        p.y = p.water ? GLIDE_HEIGHT : p.floor;
        p.vy = p.water && input.held ? Math.max(0,p.vy) : 0;
      }
    } else {
      advanceOnLand(dt, s, rising, !!(vx || vz));
    }
    airTime = p.grounded ? 0 : airTime + dt;
    // Take the edge off individual stair treads without sinking into slopes.
    p.bodyY = clamp(damp(p.bodyY, p.y, 26, dt), p.y - .38, p.y + .75);
    if (Math.abs(p.bodyY - p.y) < .001) p.bodyY = p.y;
  }

  function advanceOnLand(dt:number,s:ReturnType<Surfaces>,rising:boolean,moving:boolean) {
    const ground = p.water ? GLIDE_HEIGHT : s.floor;
    if (p.water || p.y - ground > STEP) p.grounded = false;
    if (p.water || (!p.indoors && p.y - ground > 10 && p.vy < 0)) p.flying = true;
    if (p.flying) {
      const sink = input.descend ? 68 : moving ? 13 : 29;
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
  }
  function advance(seconds: number) {
    // Limit both the catch-up after a suspended tab and the distance per
    // collision test. Even a boosted flight cannot skip a railing.
    const elapsed = clamp(seconds, 0, .15);
    const count = Math.ceil(elapsed * 120);
    for (let i = 0; i < count; i++) step(elapsed / count);
  }
  return { pose: p, input, summon, place, advance, look, zoom, stop };
}

export type Movement = ReturnType<typeof createMovement>;
export type Pose = Movement["pose"];
