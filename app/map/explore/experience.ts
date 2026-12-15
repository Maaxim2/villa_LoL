import * as THREE from "three";
import { CELL, GRID, PAD, type Terrain } from "../terrain";
import { lands } from "../trail";
import { buildSurfaces } from "./surfaces";
import { createMovement, GLIDE_HEIGHT, nearestLand, type Movement, type Pose } from "./movement";
import { followCamera } from "./camera";
import { horizon } from "./sky";
import { summoning } from "./summoning";
import { traveller } from "./traveller";
import { sceneryVisibility } from "./visibility";

export type Exploration = Pick<Movement, "pose" | "input" | "look" | "zoom" | "stop"> & {
  arrive(region: string): void;
  region(): typeof lands[number]["id"];
  suspended: boolean;
  onFrame?: (pose: Pose) => void;
};

/** Created on first invocation only. The original orbit camera, zoom and
 * target remain untouched for the return to the relief map. */
export function createExploration(terrain: Terrain, scene: THREE.Scene, effects: THREE.Scene, small: boolean, galleon: THREE.Group) {
  const surface = buildSurfaces(terrain,scene,galleon);
  const scenery = sceneryVisibility(scene,small);
  const movement = createMovement(surface), rig = followCamera(surface);
  const sky = horizon(), hero = traveller(surface), spell = summoning(surface);
  const group = new THREE.Group();
  group.add(sky.dome,hero.group,spell.group);
  effects.add(group);
  let reset = true, resized = false, previous = 0, clock = 0;
  let settled = false, suspended = false;
  const player: Exploration = {
    pose:movement.pose, input:movement.input,
    look(yaw,pitch) { movement.look(yaw,pitch); settled = false; },
    zoom(factor) { movement.zoom(factor); settled = false; },
    stop() { movement.stop(); settled = false; },
    get suspended() { return suspended; },
    set suspended(value) {
      suspended = value;
      previous = 0;
      settled = false;
    },
    region() {
      const {x,z} = movement.pose;
      const i = Math.round((z+PAD)/CELL)*GRID.w + Math.round((x+PAD)/CELL);
      // Outlying islands belong to their own region, even when a different
      // capital is closer. On a bridge or a pier use the nearest capital.
      return terrain.height[i] > 0 ? lands[terrain.zone[i]].id : nearestLand(x,z).id;
    },
    arrive(region) {
      movement.summon(region);
      reset = true;
      player.suspended = false;
    },
  };
  // Avoid running the cloth simulation, camera sweep and collision queries
  // between ambient frames, especially when reduced motion is enabled.
  function idle(time: number, animate: boolean) {
    const i = movement.input;
    if (reset || resized || !settled || i.forward || i.right || i.jump || i.held || i.turn || i.tilt) return false;
    if (!animate) previous = time;
    return true;
  }
  function update(time: number, animate: boolean, night: boolean) {
    const dt = previous && !player.suspended ? Math.max(0, Math.min(.15,(time-previous)/1000)) : 0;
    previous = time;
    const p = movement.pose;
    const moving = !!(p.speed || p.vy || p.landing > .001 || Math.abs(p.bank) > .001);
    if (animate) clock += dt;
    movement.advance(dt);
    const changed = rig.update(p,dt,animate,reset);
    if (changed || resized) scenery.update(rig.camera,p);
    resized = false;
    const posing = hero.animate(p,dt,clock,rig.camera,animate);
    spell.update(p,clock,animate);
    sky.update(rig.camera,night,clock);
    if (changed || moving) player.onFrame?.(p);
    reset = false;
    settled = (p.grounded || (p.water && p.y<=GLIDE_HEIGHT)) && !changed && !moving && !posing && !p.vx && !p.vz && !p.vy;
    return { changed, moving: moving || posing };
  }
  function hide() {
    group.visible = false;
    player.stop();
    player.onFrame = undefined;
    scenery.restore();
  }
  function show(region: string) {
    group.visible = true;
    player.arrive(region);
    return player;
  }
  return {
    player, show, hide, idle, update, camera: rig.camera,
    resize(w:number,h:number) { rig.resize(w,h); resized = true; },
    dispose() { sky.dispose(); hero.dispose(); },
  };
}
