import * as THREE from "three";
import { WORLD } from "../trail";
import { HEIGHT, RUN, type Pose } from "./movement";
import type { Neighbour } from "./residents";
import type { Surfaces } from "./surfaces";

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
// Almost vertical when pinned flush against a cliff. Leave a tiny horizontal
// component so lookAt still has a well-defined compass bearing.
const overhead = Math.PI/2 - .0001;

/** A spring arm with a swept clearance test. Pull in immediately in front
 * of a wall, then ease out once the traveller has rounded the corner. */
export function followCamera(surface: Surfaces) {
  const camera = new THREE.PerspectiveCamera(57, 1, .32, 2450);
  const target = new THREE.Vector3(), eye = new THREE.Vector3(), lastTarget = new THREE.Vector3();
  let arm = 0, distance = 0, targetY = 0, flying = 0, clearancePitch = 0;
  let sidePanel=false, reframe=false;
  function resize(w: number, h: number) {
    camera.aspect = w / h;
    sidePanel=h<=540 && w/h>=4/3;
    reframe=true;
    camera.updateProjectionMatrix();
  }
  let conversationAge=0, bearing=0, room=0;
  // Someone approaching from the side can have a wall just behind them.
  // Pick a clear line once, so the lens never switches sides mid-shot.
  function frameSpeaker(p:Pose,n:Neighbour,y:number,distance:number) {
    const facing=Math.atan2(p.x-n.x,p.z-n.z)+.17;
    room=0;
    for (const delta of [0,-.28,.28,-.56,.56,-.88,.88,-1.23,1.23,-1.6,1.6,n.angle-facing]) {
      const yaw=facing+delta, dx=Math.sin(yaw), dz=Math.cos(yaw);
      let reach=distance;
      for (let d=n.radius+1;d<=distance;d+=.5) {
        if (surface(n.x+dx*d,n.z+dz*d,y+.36,.42).floor>y-.36) {
          reach=Math.max(n.radius+1,d-.86);
          break;
        }
      }
      if (reach>room) { room=reach; bearing=yaw; }
      if (reach>=distance*.94) break;
    }
  }
  // Look back along the clear approach, at face height. Keep the lower
  // part of the frame free for subtitles, including in portrait mode.
  function converse(p:Pose,n:Neighbour,dt:number,animate:boolean,reset:boolean,portrait:number) {
    conversationAge=reset ? 0 : conversationAge+dt;
    const intro=animate ? 1-smoothstep(conversationAge,0,.42) : 0;
    const h=n.height, focus=n.id==="Veigar" ? .57-portrait*.223 : n.id==="Urgot" ? .681-portrait*.132
      : .715-portrait*(n.id==="Leona"?.254:.152);
    const fov=39+portrait*16;
    const framing=n.id==="Veigar" ? .57+portrait*.33 : n.id==="Urgot" ? .51+portrait*.42
      : .418+portrait*(n.id==="Leona"?.29:.237);
    // The staff and sun disc stick out towards the lens. Give those
    // silhouettes a horizontal margin on particularly narrow phones.
    const span=n.id==="Veigar"?.498:n.id==="Leona"?.477:0;
    const fit=Math.max(framing,Math.min(1.23,span/camera.aspect));
    const size=h/Math.tan(fov*Math.PI/360);
    target.set(n.x-WORLD.w/2,n.y+focus*h,n.z-WORLD.h/2);
    const y=n.y+h*(n.id==="Veigar"?.68:.82);
    if (reset || reframe || camera.fov!==fov) frameSpeaker(p,n,y,size*(fit+.085));
    const reach=Math.min(room,size*(fit+.085*intro));
    eye.set(target.x+reach*Math.sin(bearing),y,target.z+reach*Math.cos(bearing));
    const changed=reset || reframe || camera.fov!==fov || !!camera.view?.enabled!==sidePanel ||
      !camera.position.equals(eye) || !lastTarget.equals(target);
    if (changed) {
      reframe=false;
      lastTarget.copy(target);
      camera.fov=fov;
      // Shift the lens for the side-by-side dialogue on a short screen.
      // Keep the face straight on and preserve its vertical field of view.
      if (sidePanel) camera.setViewOffset(camera.aspect,1,camera.aspect*.235,0,camera.aspect,1);
      else camera.clearViewOffset();
      camera.position.copy(eye);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    }
    return changed;
  }
  function update(p: Pose, dt: number, animate: boolean, reset: boolean, speaker?:Neighbour) {
    const portrait = 1 - smoothstep(camera.aspect, .52, 1.15);
    if (speaker) return converse(p,speaker,dt,animate,reset,portrait);
    if (camera.view?.enabled) camera.clearViewOffset();
    const intro = animate && !p.indoors && !p.swimming ? 1 - smoothstep(p.age, 0, 1.12) : 0;
    flying = reset ? 0 : damp(flying, p.flying ? 1 : 0, 5, dt);
    // Let the background cache settle after landing instead of tracking
    // invisible sub-pixel changes for several more seconds.
    if(Math.abs(flying-Number(p.flying))<.0004) flying=Number(p.flying);
    const fov = 56 + 12 * portrait + (animate ? 4 * smoothstep(p.speed, RUN*.7, 75) : 0);
    const lensChanged = Math.abs(fov - camera.fov) > .01;
    if (lensChanged) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // At default zoom both tips of the glider fit inside a portrait screen.
    const wingDistance = 13.2 / (Math.tan(fov*Math.PI/360) * camera.aspect);
    const flyingScale = clamp(wingDistance/25,1.26,2.1);
    const desired = p.distance * lerp(1 + .15 * portrait,flyingScale,flying);
    distance = reset ? desired : damp(distance, desired, 11, dt);
    if (Math.abs(distance - desired) < .01) distance = desired;
    const reach = distance + 19 * intro;
    const ceiling = surface(p.x,p.z,p.y+HEIGHT,.55,p.swimming).ceiling;
    const covered = Number.isFinite(ceiling);
    const level=p.swimming ? .7 : lerp(.69,p.indoors ? 1.18 : .98,smoothstep(distance,14,p.indoors?23:25));
    const focus = Math.min(ceiling-1.15,p.bodyY + HEIGHT * level);
    targetY = reset ? focus : clamp(damp(targetY, focus, 14, dt), focus - 1.5, Math.min(ceiling-.9,focus+1.4));
    if (Math.abs(focus - targetY) < .002) targetY = focus;
    target.set(p.x - WORLD.w/2, targetY, p.z - WORLD.h/2);
    const yaw = p.yaw + intro * .24;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // Sample along the boom, not just at the eye: a ridge or arch can
    // hide the character even when the camera itself is in the clear.
    // Keep both the camera and the swimmer on the same side of the
    // waterline, even with a long boom or a steep downward look.
    const waterline = Math.asin(clamp(Math.max(0,-targetY-1)/reach,0,1));
    const basePitch = p.swimming ? Math.min(p.pitch,waterline) :
      Math.min(overhead,Math.max(p.pitch + intro*.32 + flying*.15, Math.asin(clamp((2 - targetY)/reach, -1, 1))));
    const low = p.bodyY + HEIGHT*.21;
    function clearance(pitch: number) {
      const up = Math.sin(pitch), back = Math.cos(pitch);
      eye.set(-sin * back, up, cos * back);
      // Protect the lower body as well as the head when cresting steps.
      for (let d = 1; d <= reach + 1; d += 1) {
        const y = targetY + up * d;
        const bottom = lerp(low,targetY,d/reach) + up*d;
        const s = surface(p.x + eye.x*d, p.z + eye.z*d, y + .4, .55, p.swimming);
        if (p.swimming && targetY<0 && y>-.45) return Math.max(0,d-1.3);
        if (s.floor > bottom - .35) return Math.max(0, d - 1.3);
      }
      return reach;
    }
    const need = Math.min(17,reach*.72);
    let pitch = basePitch, free = clearance(pitch);
    function tryAngle(candidate: number) {
      const gap = clearance(candidate);
      if (gap > free) { free = gap; pitch = candidate; }
    }
    // Under a gallery or an overhang, a higher camera can end up *above*
    // the roof. Try the horizontal and lower sightlines first.
    if (covered && free < need) {
      for (let a=Math.min(0,basePitch); a>=-.46 && free<need; a-=.055) tryAngle(a);
    }
    const maximum = p.swimming ? waterline : overhead;
    for (let a=basePitch; free < need && a<maximum;) {
      a = Math.min(maximum,a+.065);
      tryAngle(a);
    }
    // Climb out of collision immediately, settle gently as the ridge recedes.
    clearancePitch = reset ? 0 : damp(clearancePitch,0,9,dt);
    if (Math.abs(clearancePitch) < .001) clearancePitch = 0;
    if (Math.abs(pitch-basePitch)<Math.abs(clearancePitch)) {
      const eased = clamp(basePitch+clearancePitch,p.swimming ? -1.12 : -.46,maximum);
      const gap = clearance(eased);
      if (gap >= Math.min(free,need)) { pitch = eased; free = gap; }
    }
    clearancePitch = pitch-basePitch;
    arm = reset || free < arm ? free : damp(arm, free, 7, dt);
    if (Math.abs(free - arm) < .01) arm = free;
    eye.set(-sin*Math.cos(pitch),Math.sin(pitch),cos*Math.cos(pitch));
    eye.multiplyScalar(Math.max(arm, covered ? .45 : 4)).add(target);
    if (p.swimming && targetY<0) eye.y = Math.min(eye.y,-.35);
    target.y = lerp(p.bodyY+HEIGHT*.55, targetY, smoothstep(arm,6,22));
    const changed = reset || lensChanged || !camera.position.equals(eye) || !lastTarget.equals(target);
    lastTarget.copy(target);
    camera.position.copy(eye);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return changed;
  }
  return { camera, resize, update, get bearing() { return bearing; } };
}
