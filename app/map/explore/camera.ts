import * as THREE from "three";
import { WORLD } from "../trail";
import { GLIDE_HEIGHT, HEIGHT, RUN, SUBMERGED, type Pose } from "./movement";
import type { Neighbour } from "./residents";
import type { Surfaces } from "./surfaces";
import type { Navigation, Sailing } from "./sailing";
import type { Airship } from "./airship";

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
// Almost vertical when pinned flush against a cliff. Leave a tiny horizontal
// component so lookAt still has a well-defined compass bearing.
const overhead = Math.PI/2 - .0001;

/** A spring arm with a swept clearance test. Pull in immediately in front
 * of a wall, then ease out once the traveller has rounded the corner. */
export function followCamera(surface: Surfaces, coast=surface) {
  const camera = new THREE.PerspectiveCamera(57, 1, .32, 2450);
  const target = new THREE.Vector3(), eye = new THREE.Vector3(), lastTarget = new THREE.Vector3();
  let arm = 0, distance = 0, targetY = 0, flying = 0, clearancePitch = 0;
  let sidePanel=false, reframe=false, screenHeight=0;
  function resize(w: number, h: number) {
    camera.aspect = w / h;
    sidePanel=h<=540 && w/h>=4/3;
    screenHeight=h;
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
    // See the full width of the six legs from slightly above. The
    // dialogue sits beside this figure on wide screens, below otherwise.
    const mech=n.id==="Urgot";
    const offset=sidePanel ? .235 : mech && camera.aspect>=1.5 ? .167 : 0;
    const below=mech && !offset ? clamp(113/screenHeight,.11,.21) : 0;
    const h=n.height, focus=n.id==="Veigar" ? .57-portrait*.223 : mech ? .36
      : .715-portrait*(n.id==="Leona"?.254:.152);
    const framing=n.id==="Veigar" ? .57+portrait*.33 : mech ? .727/(1-2*below)
      : .418+portrait*(n.id==="Leona"?.29:.237);
    // The staff and sun disc stick out towards the lens. Give those
    // silhouettes a horizontal margin on particularly narrow phones.
    const span=n.id==="Veigar"?.498:n.id==="Leona"?.477:0;
    const fit=Math.max(framing,mech ? .815/(camera.aspect*(1-2*offset)) : Math.min(1.23,span/camera.aspect));
    // On a narrow display widen the field of view, keeping the camera
    // on the foundry floor's side of the overhead walkways.
    const fov=mech ? Math.atan(fit/2.06)*360/Math.PI : 39+portrait*16;
    const size=h/Math.tan(fov*Math.PI/360);
    target.set(n.x-WORLD.w/2,n.y+focus*h,n.z-WORLD.h/2);
    const y=mech ? target.y+size*fit*.463 : n.y+h*(n.id==="Veigar"?.68:.82);
    if (reset || reframe || camera.fov!==fov) frameSpeaker(p,n,y,size*(fit+.085));
    const reach=Math.min(room,size*(fit+.085*intro));
    eye.set(target.x+reach*Math.sin(bearing),y,target.z+reach*Math.cos(bearing));
    const changed=reset || reframe || camera.fov!==fov || !!camera.view?.enabled!==!!(offset || below) ||
      !camera.position.equals(eye) || !lastTarget.equals(target);
    if (changed) {
      reframe=false;
      lastTarget.copy(target);
      camera.fov=fov;
      // Shift the lens for the side-by-side dialogue on a short screen.
      // Keep the face straight on and preserve its vertical field of view.
      if (offset || below) camera.setViewOffset(camera.aspect,1,camera.aspect*offset,below,camera.aspect,1);
      else camera.clearViewOffset();
      camera.position.copy(eye);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    }
    return changed;
  }
  /** Follow the ship's centre of mass, independent of the helmsman's
   * rolling deck. Lift the boom over a headland or viaduct behind it. */
  function chase(p:Pose,boat:Navigation,dt:number,reset:boolean,portrait:number) {
    const fov=55+portrait*10+smoothstep(Math.abs(boat.knots),8,31)*5;
    const lensChanged=reset || reframe || Math.abs(camera.fov-fov)>.02;
    if(lensChanged) {
      reframe=false;
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
    const cross=Math.abs(Math.sin(p.yaw-boat.heading));
    const desired=p.distance*(1+portrait*(.09+.66*cross));
    distance=reset?desired:damp(distance,desired,8,dt);
    if(Math.abs(distance-desired)<.01) distance=desired;
    target.set(boat.x-WORLD.w/2,26,boat.z-WORLD.h/2);
    let pitch=p.pitch;
    // Protect both quarters at the waterline, not just the middle mast.
    // Solve the sightline from the near edge of the hull to the orbiting
    // eye. Leave room for palms growing on the lip of an island.
    const extent=14+33*Math.abs(Math.cos(p.yaw-boat.heading));
    const reach=distance*Math.cos(p.pitch);
    for(let d=12;d<=reach+3;d+=4) {
      const span=d>extent ? 14*(reach-d)/Math.max(1,reach-extent) : 0;
      const edge=Math.min(extent,d*.86);
      for(let j=span>1?-1:0;j<=(span>1?1:0);j++) {
        const x=boat.x-sin*d+cos*j*span,z=boat.z+cos*d+sin*j*span;
        const {floor,land}=coast(x,z,Infinity,1,false,true);
        if(floor<=0) continue;
        const h=Math.max(floor+5,land+25);
        const gap=d-edge;
        const correction=(edge*h+target.y*gap)/(distance*Math.hypot(gap,h));
        pitch=Math.max(pitch,Math.atan2(h,gap)-Math.asin(Math.min(1,correction)));
      }
    }
    clearancePitch=reset?pitch:Math.max(pitch,damp(clearancePitch,pitch,6,dt));
    if(Math.abs(clearancePitch-pitch)<.0001) clearancePitch=pitch;
    eye.set(-sin*Math.cos(clearancePitch),Math.sin(clearancePitch),cos*Math.cos(clearancePitch));
    eye.multiplyScalar(distance).add(target);
    const changed=lensChanged || !camera.position.equals(eye) || !lastTarget.equals(target);
    if(changed) {
      camera.position.copy(eye);
      camera.lookAt(target);
      lastTarget.copy(target);
      camera.updateMatrixWorld();
    }
    return changed;
  }
  function bow(p:Pose,ship:Sailing,reset:boolean,portrait:number) {
    // Just ahead of the foremast, below the jib. Follow the deck's heave
    // while keeping the horizon steady when the ship heels into a turn.
    const at=ship.onDeck({x:10.45,z:-1.4,facing:0});
    const fov=clamp(71+(p.distance-156)*.24+portrait*14,48,98);
    const lensChanged=reset || reframe || camera.fov!==fov;
    if(lensChanged) {
      reframe=false;
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    eye.set(at.x-WORLD.w/2,at.y+9.3,at.z-WORLD.h/2);
    target.set(Math.sin(p.yaw)*Math.cos(p.pitch),-Math.sin(p.pitch),-Math.cos(p.yaw)*Math.cos(p.pitch)).add(eye);
    const changed=lensChanged || !camera.position.equals(eye) || !lastTarget.equals(target);
    if(changed) {
      camera.position.copy(eye);
      camera.lookAt(target);
      lastTarget.copy(target);
      camera.updateMatrixWorld();
    }
    return changed;
  }
  function airborne(p:Pose,airship:Airship,dt:number,reset:boolean,portrait:number) {
    const {flight:f,cabin}=airship;
    const fov=cabin ? clamp(74+(p.distance-112)*.3+portrait*11,58,98) : 56+portrait*11;
    const lensChanged=reset || reframe || camera.fov!==fov;
    if(lensChanged) {
      reframe=false;
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
    if(cabin) {
      // Look out from the nose of the gondola, keeping the horizon level
      // as the airship banks. The pilot can look out of either side.
      eye.set(f.x-WORLD.w/2+13*Math.sin(f.heading),f.y-17,f.z-WORLD.h/2-13*Math.cos(f.heading));
      target.set(sin*Math.cos(p.pitch),-Math.sin(p.pitch),-cos*Math.cos(p.pitch)).add(eye);
    } else {
      const side=Math.abs(Math.sin(p.yaw-f.heading));
      const reach=p.distance*(1+portrait*(.15+.66*side));
      distance=reset ? reach : damp(distance,reach,7,dt);
      if(Math.abs(distance-reach)<.01) distance=reach;
      target.set(f.x-WORLD.w/2,f.y+3,f.z-WORLD.h/2);
      let pitch=p.pitch;
      for(let d=20;d<distance+10;d+=10) {
        const roof=airship.skyline(f.x-sin*d,f.z+cos*d);
        pitch=Math.max(pitch,Math.atan2(roof+18-target.y,d));
      }
      clearancePitch=reset ? pitch : Math.max(pitch,damp(clearancePitch,pitch,5,dt));
      if(Math.abs(clearancePitch-pitch)<.0001) clearancePitch=pitch;
      eye.set(-sin*Math.cos(clearancePitch),Math.sin(clearancePitch),cos*Math.cos(clearancePitch));
      eye.multiplyScalar(distance).add(target);
    }
    const changed=lensChanged || !camera.position.equals(eye) || !lastTarget.equals(target);
    if(changed) {
      camera.position.copy(eye);
      camera.lookAt(target);
      lastTarget.copy(target);
      camera.updateMatrixWorld();
    }
    return changed;
  }
  function update(p: Pose, dt: number, animate: boolean, reset: boolean, speaker?:Neighbour, vehicle?:Sailing|Airship) {
    const portrait = 1 - smoothstep(camera.aspect, .52, 1.15);
    if (speaker) return converse(p,speaker,dt,animate,reset,portrait);
    if (camera.view?.enabled) camera.clearViewOffset();
    if(vehicle && "flight" in vehicle) return airborne(p,vehicle,dt,reset,portrait);
    if(vehicle) return vehicle.bowView ? bow(p,vehicle,reset,portrait) : chase(p,vehicle.boat,dt,reset,portrait);
    const immersion=p.swimming ? smoothstep(-p.bodyY,-GLIDE_HEIGHT,-SUBMERGED) : 0;
    const intro = animate && !p.indoors ? (1-immersion)*(1-smoothstep(p.age,0,1.12)) : 0;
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
    const airLevel=lerp(.69,p.indoors ? 1.18 : .98,smoothstep(distance,14,p.indoors?23:25));
    const level=lerp(airLevel,.7,immersion);
    const focus = Math.min(ceiling-1.15,p.bodyY + HEIGHT * level);
    targetY = reset ? focus : clamp(damp(targetY, focus, 14, dt), focus - 1.5, Math.min(ceiling-.9,focus+1.4));
    if (Math.abs(focus - targetY) < .002) targetY = focus;
    target.set(p.x - WORLD.w/2, targetY, p.z - WORLD.h/2);
    const yaw = p.yaw + intro * .24;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // Sample along the boom, not just at the eye: a ridge or arch can
    // hide the character even when the camera itself is in the clear.
    // Level the boom as the shoulders cross the waves, then restore the
    // requested pitch as there is room. Water is traversable along the
    // entire boom: treating it as a roof collapsed the arm for one frame.
    // Keep the entire lens clear of wave crests when gliding, including
    // at a low, upward-looking angle. The same margin covers troughs below.
    const margin=4.8;
    const waterline=Math.asin(clamp((-targetY-margin)/reach,0,1));
    const airPitch=Math.min(overhead,Math.max(p.pitch+intro*.32+flying*.15,
      Math.asin(clamp(((p.indoors ? 2 : margin)-targetY)/reach,-1,1))));
    const basePitch=lerp(airPitch,Math.min(p.pitch,waterline),immersion);
    const low = p.bodyY + HEIGHT*.21;
    function clearance(pitch: number) {
      const up = Math.sin(pitch), back = Math.cos(pitch);
      eye.set(-sin * back, up, cos * back);
      // Protect the lower body as well as the head when cresting steps.
      for (let d = 1; d <= reach + 1; d += 1) {
        const y = targetY + up * d;
        const bottom = lerp(low,targetY,d/reach) + up*d;
        const s = surface(p.x + eye.x*d, p.z + eye.z*d, y + .4, .55, p.swimming);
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
    const maximum = lerp(overhead,waterline,immersion);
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
