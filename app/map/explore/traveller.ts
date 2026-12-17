import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Explorer, Gesture } from "@/lib/voyage";
import { model } from "../model";
import { WORLD } from "../trail";
import { glider, idleMantle, mantle } from "./mantle";
import { HEIGHT, RUN, WALK, type Pose } from "./movement";
import { wingTrail } from "./trail";
import type { Surfaces } from "./surfaces";
import { dyes, travelClothes } from "./tailoring";
import { summoner } from "./summoner";
import type { Textures } from "./textures";

const ink = 0x12162c, navy = 0x243766, blue = 0x225891, teal = 0x06878c;
const hide = 0x763e2a, boot = 0x3e2730, gold = 0xe9a64a, trim = 0xffdc83;
const silk = 0xd84028, ember = 0xff833a, light = 0x88ffff;
const unit = HEIGHT/2;
const { smoothstep, lerp, damp, clamp } = THREE.MathUtils;
const ball = (x:number,y:number,z:number) => new THREE.SphereGeometry(1,16,12).scale(x,y,z);
const band = (a:number,b:number,h:number,depth=1) => new THREE.CylinderGeometry(a,b,h,16).scale(1,1,depth);
const ring = (r:number,w:number) => new THREE.TorusGeometry(r,w,7,32);
const gem = (x:number,y:number,z:number) => new THREE.OctahedronGeometry(1).scale(x,y,z);
const tube = (r:number, ...points:[number,number,number][]) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v))),16,r,6);

function hood(fabric: THREE.Material, glow: THREE.Material) {
  const m = model(), eyes = model();
  // The crown tapers and folds backwards above the collar.
  const cowl = new THREE.LatheGeometry([
    [0,-.157], [.179,-.157], [.204,-.102], [.197,.015],
    [.164,.12], [.106,.185], [.06,.21], [0,.222],
  ].map(([x,y])=>new THREE.Vector2(x,y)),24);
  const pos = cowl.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const y = pos.getY(i);
    pos.setZ(i, pos.getZ(i)*1.12 + smoothstep(y,.07,.23)*.115);
  }
  cowl.computeVertexNormals();
  m.add(cowl, navy, 0,0,0);
  m.add(ball(.165,.173,.1), ink, 0,-.025,-.155);
  m.add(ring(.175,.021).scale(.98,1.04,1).rotateX(-.11),gold,0,-.018,-.165);
  m.add(ring(.168,.009).scale(.97,1.03,1).rotateX(-.11),trim,0,-.018,-.181);
  m.add(gem(.041,.093,.027), gold, 0,.116,-.192);
  eyes.add(gem(.019,.046,.014), light, 0,.12,-.213);
  for (const s of [-1,1]) {
    eyes.add(ball(.019,.047,.016).rotateZ(-s*.18), light, s*.065,-.022,-.249);
    m.add(tube(.007,[s*.16,.01,-.14],[s*.14,.143,.01],[s*.106,.168,.13],[s*.13,.09,.179],[s*.17,-.09,.135]),gold,0,0,0);
    m.add(band(.063,.064,.044).rotateZ(Math.PI/2),gold,s*.189,-.036,-.007);
    m.add(band(.044,.045,.045).rotateZ(Math.PI/2),teal,s*.199,-.036,-.007);
    m.add(gem(.024,.125,.043).rotateX(.62),trim,s*.19,.043,.058);
    m.add(tube(.008,[s*.155,-.05,-.178],[s*.107,-.078,-.219],[0,-.113,-.233]),gold,0,0,0);
  }
  m.add(tube(.012,[0,.15,-.15],[0,.204,.004],[0,.22,.11],[0,.094,.226],[0,-.08,.229]),blue,0,0,0);
  const head = m.finish(fabric);
  head.add(eyes.finish(glow));
  head.position.y = .827;
  return head;
}

function coat() {
  const m = model();
  m.add(band(.268,.164,.4,.7),navy,0,.309,0);
  m.add(ball(.255,.163,.162),blue,0,.486,0);
  m.add(band(.176,.241,.272,.76),navy,0,.014,0);
  m.add(band(.235,.244,.029,.76),gold,0,-.112,0);
  m.add(band(.191,.204,.092,.82),hide,0,.09,0);
  m.beam(gold,0,.093,-.159,.115,.08,.029);
  m.beam(ink,0,.093,-.171,.085,.055,.013);
  m.add(gem(.033,.035,.01),trim,0,.093,-.18);
  m.add(tube(.035,[-.195,.556,-.096],[0,.358,-.155],[.17,.155,-.067]),hide,0,0,0);
  m.add(tube(.035,[.195,.556,-.096],[0,.358,-.155],[-.17,.155,-.067]),hide,0,0,0);
  m.add(gem(.076,.097,.03),gold,0,.36,-.188);
  m.add(gem(.043,.061,.024),light,0,.36,-.21);
  for (const s of [-1,1]) {
    m.add(ball(.061,.108,.086),hide,s*.215,.022,-.012);
    m.add(band(.055,.058,.015,1.5),gold,s*.218,.028,-.012);
    m.add(tube(.014,[s*.07,-.119,-.175],[s*.065,.124,-.159],[s*.225,.545,-.072]),gold,0,0,0);
  }
  // Multiple asymmetric turns of a saffron scarf.
  for (let i=0; i<3; i++)
    m.add(ring(.219 - i*.009,.046).scale(1,.93,1).rotateX(1.48).rotateZ(.15-i*.124),[0x932331,silk,ember][i],0,.56+i*.05,-.008);
  return m.geometry();
}

function compass(fabric: THREE.Material, glow: THREE.Material) {
  const m = model(), lamp = model();
  m.add(band(.126,.143,.062).rotateX(Math.PI/2),boot,0,0,-.036);
  m.add(band(.123,.127,.02).rotateX(Math.PI/2),ink,0,0,0);
  for (const r of [.13,.093]) m.add(ring(r,.011),gold,0,0,.008);
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4;
    m.add(gem(.022, i%2 ? .038 : .067,.018).rotateZ(-a),trim,.094*Math.sin(a),.094*Math.cos(a),.026);
  }
  lamp.add(gem(.053,.081,.049),light,0,0,.038);
  const mount = m.finish(fabric);
  mount.add(lamp.finish(glow));
  mount.position.set(0,.492,.279);
  return mount;
}

function limbShapes(side: number) {
  const a=model(), b=model(), thigh=model(), shin=model(), shoe=model();
  a.add(band(.087,.073,.301), navy,0,-.14,0);
  a.add(ball(.132,.126,.159),gold,0,0,0);
  a.add(ball(.137,.118,.165),teal,0,.021,0);
  a.add(band(.109,.15,.058,1.17),gold,0,.066,0);
  a.add(ball(.111,.055,.125),navy,0,.101,0);
  a.add(gem(.031,.078,.049),trim,side*.132,.018,0);
  for (const y of [-.126,-.17,-.255]) a.add(band(.088,.09,.022),gold,0,y,0);
  b.add(ball(.085,.091,.087),boot,0,0,0);
  b.add(band(.103,.061,.238),hide,0,-.135,0);
  for (let i=0;i<3;i++) {
    const r = .102 - .012*i;
    b.add(band(r,r*.85,.066),i===1 ? teal : gold,0,-.09-i*.059,0);
  }
  b.add(ball(.078,.106,.066),boot,0,-.32,0);
  b.add(ball(.038,.058,.044),boot,-side*.044,-.297,-.04);
  b.add(band(.076,.076,.027),trim,0,-.252,0);
  thigh.add(band(.113,.084,.409),ink,0,-.185,0);
  thigh.add(ball(.113,.128,.116),navy,0,-.055,0);
  thigh.add(band(.107,.1,.041),hide,0,-.215,0);
  shin.add(ball(.095,.107,.099),boot,0,0,0);
  shin.add(band(.098,.072,.406),hide,0,-.221,0);
  shin.add(band(.111,.097,.11),boot,0,-.111,0);
  shin.add(gem(.085,.147,.045), gold,0,-.026,-.088);
  for (const y of [-.07,-.164,-.339]) shin.add(band(.105,.103,.025),gold,0,y,0);
  shoe.add(ball(.093,.082,.177),boot,0,-.041,-.052);
  shoe.add(ball(.095,.039,.183),ink,0,-.09,-.056);
  shoe.add(band(.095,.097,.061),hide,0,.013,0);
  shoe.add(ball(.093,.057,.091),gold,0,-.051,-.162);
  return [a,b,thigh,shin,shoe].map(part=>part.geometry());
}

/** One indexed suit shared by all players. The pieces are authored in
 * their own joint space. A single weight of one keeps their rigid poses
 * and the original local fabric UVs, including in the shadow pass. */
const sides=[-1,1];
export function travellerModels(textures:Textures) {
  const parts=[coat(),...sides.flatMap(limbShapes)];
  parts.forEach((g,bone)=>{
    const n=g.attributes.position.count;
    const indices=new Uint8Array(4*n), weights=new Uint8Array(4*n);
    for(let i=0;i<n;i++) {
      indices[i*4]=bone;
      weights[i*4]=255;
    }
    g.setAttribute("skinIndex",new THREE.BufferAttribute(indices,4));
    g.setAttribute("skinWeight",new THREE.BufferAttribute(weights,4,true));
  });
  const suit=mergeGeometries(parts);
  const fabric=travelClothes(textures,dyes());
  const glow=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  const cowl=hood(fabric,glow), back=compass(fabric,glow), {wing,end}=glider();
  const idle=idleMantle();
  const shared=new Set<THREE.BufferGeometry | THREE.Material>([suit,idle.geometry]);
  for(const part of [cowl,back,wing]) part.traverse(o=>{
    if(o instanceof THREE.Mesh) { shared.add(o.geometry); shared.add(o.material); }
  });
  return {suit,cowl,back,wing,end,idle,shared,dispose(){shared.forEach(resource=>resource.dispose());}};
}
export type TravellerModels=ReturnType<typeof travellerModels>;

function limbs(parent: THREE.Object3D, chest: THREE.Object3D, side:number) {
  const upper=new THREE.Bone(), forearm=new THREE.Bone();
  upper.position.set(side*.277,.502,0);
  forearm.position.y=-.294;
  upper.add(forearm);
  chest.add(upper);
  const hip=new THREE.Bone(), knee=new THREE.Bone(), ankle=new THREE.Bone();
  hip.position.x = side*.122;
  knee.position.y = ankle.position.y = -.425;
  hip.add(knee);
  knee.add(ankle);
  parent.add(hip);
  return { side, upper, forearm, hip, knee, ankle, lift:0, z:0, level:0, pitch:0 };
}

type Leg = ReturnType<typeof limbs>;

/** Place the heel and toe on the actual slope or stair below each foot.
 * The swing phase shortens into a running stride, lifting the heel. */
function plant(leg: Leg, p: Pose, surface: Surfaces, pace:number, run:number, dt:number) {
  const cycle = (p.stride / (2*Math.PI) + (leg.side > 0 ? .5 : 0)) % 1;
  const contact = .42 - .17*run;
  const swing = clamp((cycle-contact)/(1-contact),0,1);
  const length = (.97+.09*run)*pace;
  leg.z = length*(swing ? .5 - smoothstep(swing,0,1) : cycle/contact - .5);
  leg.lift = Math.sin(swing*Math.PI)*pace;
  let lift = 0, pitch = 0;
  if (p.grounded) {
    const sin = Math.sin(p.facing), cos = Math.cos(p.facing), side = leg.side*.155*unit;
    const x = p.x + side*cos - leg.z*unit*sin, z = p.z + side*sin + leg.z*unit*cos;
    const height = (d:number) => clamp(surface(x+d*sin,z-d*cos,p.y+HEIGHT).floor-p.bodyY,-1.2,1.2);
    const toe = height(.64), heel = height(-.32);
    lift = (toe+heel)/(2*unit);
    pitch = clamp(Math.atan2(toe-heel,.96),-.38,.38);
  }
  leg.level = p.age===0 ? lift : damp(leg.level,lift,32,dt);
  leg.pitch = p.age===0 ? pitch : damp(leg.pitch,pitch,22,dt);
  const ankle = .13 + leg.level + leg.lift*(.22+.24*run);
  return ankle + Math.sqrt(.85**2 - leg.z**2);
}

/** Two equal links solve the knee from the planted ankle. */
function stride(leg: Leg, pace:number, run:number, hipHeight:number, slope:number, air:number, fly:number) {
  const { side, hip, knee, ankle, upper, forearm, z, lift } = leg;
  const h = hipHeight - .13 - leg.level - lift*(.22+.24*run);
  const bend = Math.acos(clamp(Math.hypot(z,h)/.85, 0, 1));
  const angle = Math.atan2(-z,h);
  hip.rotation.x = lerp(angle+bend, .52+side*.48-fly*.56, air);
  knee.rotation.x = lerp(-2*bend, -.95-side*.37+fly*.32, air);
  ankle.rotation.x = lerp(bend-angle-lift*.69+leg.pitch*(1-lift), -.5, air);
  ankle.rotation.z = slope*(1-lift)*(1-air);
  hip.rotation.z = side*(.039+.12*air);
  upper.rotation.x = lerp(-.18 + z*1.41 - .31*run, -.43, air);
  upper.rotation.z = side*(.15 + pace*.07 + .5*air + .62*fly);
  forearm.rotation.set(lerp(.35 + .84*pace + run*.13, .27, air), 0, 0);
}

// Sweep the hands outwards, pull them back under the shoulders and
// streamline them again. Offset the kick at the knee and the ankle.
function stroke(leg:Leg, phase:number, effort:number, swim:number) {
  const { side, upper, forearm, hip, knee, ankle } = leg;
  const pull = .5 - .5*Math.cos(phase);
  const recovery = Math.max(0,-Math.sin(phase));
  const kick = 2*phase + (side===1 ? Math.PI : 0);
  const swing = lerp(1.03+.34*Math.cos(phase),2.92-2.37*pull,effort);
  upper.rotation.z = lerp(upper.rotation.z,side*swing,swim);
  upper.rotation.x = lerp(upper.rotation.x,.16+.78*recovery,swim);
  forearm.rotation.x = lerp(forearm.rotation.x,.18+.57*pull+.95*recovery,swim);
  hip.rotation.z = lerp(hip.rotation.z,side*(.21-.115*effort),swim);
  hip.rotation.x = lerp(hip.rotation.x,.13+(.12+.22*effort)*Math.sin(kick),swim);
  knee.rotation.x = lerp(knee.rotation.x,-.14-(.17+.12*effort)*(1+Math.cos(kick-.5)),swim);
  ankle.rotation.x = lerp(ankle.rotation.x,-.79+.15*Math.sin(kick-1),swim);
}

export function traveller(surface: Surfaces, textures:Textures, models:TravellerModels, refresh: () => void) {
  const dye = dyes(), fabric = travelClothes(textures, dye);
  // Isolate the animated silhouette for the light cameras. The additive
  // trails and summoning effects stay out of the depth pass.
  const root = new THREE.Scene(), hips = new THREE.Group(), chest = new THREE.Bone();
  const head = new THREE.Group(), cowl = models.cowl.clone(), back = models.back.clone();
  head.position.copy(cowl.position);
  cowl.position.set(0,0,0);
  head.add(cowl);
  root.scale.setScalar(unit);
  root.add(hips);
  hips.add(chest);
  chest.add(head,back);
  const cape = mantle(chest,textures,dye,models.idle);
  const identity = summoner(head,chest,back,dye,refresh);
  const legs = sides.map(s=>limbs(hips,chest,s));
  const bones=[chest,...legs.flatMap(l=>[l.upper,l.forearm,l.hip,l.knee,l.ankle])];
  const suit=new THREE.SkinnedMesh(models.suit,fabric);
  const skeleton=new THREE.Skeleton(bones,bones.map(()=>new THREE.Matrix4()));
  suit.bind(skeleton,new THREE.Matrix4());
  suit.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),2);
  root.add(suit);
  const right=models.wing.clone(), left=models.wing.clone(), end=models.end;
  const wings = [left,right];
  chest.add(left,right);
  root.traverse(o=>{ if (o instanceof THREE.Mesh) o.receiveShadow=true; });
  const trails = wings.map(wing=>wingTrail(wing,end));
  const group = new THREE.Group();
  group.add(root,...trails.map(t=>t.mesh));
  let flight = 0, air = 0, swim = 0;
  function animate(p: Pose, dt: number, time: number, camera: THREE.Camera, motion: boolean, gesture?: Gesture, piloting=false) {
    if (p.age === 0) {
      flight = 0;
      air = swim = Number(p.swimming);
    }
    const pace = smoothstep(p.speed,0,WALK*.94), run = smoothstep(p.speed,WALK,RUN);
    const wave = Math.sin(p.stride)*pace, idle = Math.sin(time*2.7)*(1-pace);
    flight = damp(flight, p.flying ? 1 : 0, 8, dt);
    air = damp(air, p.grounded ? 0 : 1, 16, dt);
    swim = damp(swim, Number(p.swimming), 10, dt);
    const effort = smoothstep(Math.hypot(p.speed,p.vy),0,21);
    const phase = p.stride;
    const leftReach = plant(legs[0],p,surface,pace,run,dt);
    const rightReach = plant(legs[1],p,surface,pace,run,dt);
    const slope = clamp(Math.atan2(legs[1].level-legs[0].level,.31),-.36,.36);
    const bob = .941 - pace*(.042+.048*Math.cos(p.stride*2-.82))*(1-air) - .132*p.landing;
    const hipHeight = lerp(Math.max(bob-.105,Math.min(bob,leftReach,rightReach)),bob,air);
    root.position.set(p.x - WORLD.w/2, p.bodyY, p.z - WORLD.h/2);
    root.rotation.y = -p.facing;
    hips.position.y = hipHeight + flight*.037*Math.sin(time*3.6) + swim*(.07+.048*Math.sin(phase));
    hips.rotation.x = swim*(-.64-.68*effort+.44*clamp(p.vy/25,-1,1)+.07*Math.sin(phase));
    hips.rotation.z = -.25*p.bank - wave*.026 + .082*swim*Math.sin(phase);
    chest.rotation.set((-.019 - pace*(.101+.14*run) - flight*.107 + idle*.016)*(1-swim), wave*.117*(1-air), 0);
    head.rotation.set(-chest.rotation.x*.74 + idle*.036 + swim*.56, .13*Math.sin(time*1.2)*(1-pace), .034*wave);
    back.rotation.z = time*.156;
    for (const leg of legs) {
      stride(leg,pace,run,hipHeight,slope,air,flight);
      if (swim>.001) stroke(leg,phase,effort,swim);
    }
    // Poses start from the current gait on each frame. The hands stay on
    // the glider while airborne, and swimming keeps priority over a dance.
    if (piloting) {
      chest.rotation.x=-.11;
      for (const {upper,forearm,side} of legs) {
        upper.rotation.set(.85,0,side*.13);
        forearm.rotation.set(.88,0,-side*.1);
      }
    } else if (gesture && air < .05) {
      const t = motion ? time : .45;
      if (gesture === "wave") {
        const { upper, forearm } = legs[1];
        upper.rotation.set(.15, 0, 2.37);
        forearm.rotation.set(.13, 0, .66 + .53 * Math.sin(t * 9));
        head.rotation.z -= .11;
      } else if (gesture === "clap") {
        const { upper, forearm } = legs[1];
        chest.rotation.y=.17;
        head.rotation.x=-.14;
        upper.rotation.set(1.71,0,.06);
        forearm.rotation.set(.82+.09*Math.sin(t*7),0,-.29);
      } else if (gesture === "cheer") {
        for (const { upper, forearm, side } of legs) {
          upper.rotation.set(1.09, 0, side * .14);
          forearm.rotation.set(.36, 0, -side * (.72 + .26 * Math.cos(t * 14)));
        }
      } else {
        const beat = Math.sin(t * 5.2);
        hips.position.y += .055 * (1 - Math.cos(10.4 * t));
        chest.rotation.y += beat * .43;
        chest.rotation.z = .19 * beat;
        head.rotation.z -= .22 * beat;
        for (const { upper, forearm, side } of legs) {
          upper.rotation.set(.35, 0, side * 1.48 + beat * .7);
          forearm.rotation.set(.7, 0, side * .79);
        }
      }
    }
    cape.flutter(time,pace,flight,p.bank,swim);
    identity.fit(pace,flight,swim);
    for (let i=0; i<2; i++) {
      const wing = wings[i], side = i*2-1;
      wing.visible = flight > .01;
      wing.position.set(.079*side,.483,.212);
      wing.scale.set(side*flight,flight,flight);
      wing.rotation.set(.16,-side*.92*(1-flight),side*(.087*Math.sin(time*4)+.034+p.vy*.002));
      trails[i].update(camera,motion ? smoothstep(flight,.76,1)*smoothstep(p.speed,18,62) : 0);
    }
    return Math.abs(flight-Number(p.flying))>.002 || Math.abs(air-Number(!p.grounded))>.002 || Math.abs(swim-Number(p.swimming))>.002;
  }
  return {
    group, body:root, animate,
    hand(out:THREE.Vector3) { return legs[1].forearm.localToWorld(out.set(0,-.35,0)); },
    customise(profile: Explorer | undefined, version: string) {
      cowl.visible = !profile;
      identity.set(profile, version);
    },
    dispose() {
      group.removeFromParent();
      identity.dispose();
      cape.dispose();
      skeleton.dispose();
      const owned = new Set<THREE.BufferGeometry | THREE.Material>();
      group.traverse(o => {
        if (o instanceof THREE.Mesh) { owned.add(o.geometry); owned.add(o.material); }
      });
      owned.forEach(resource => { if (!models.shared.has(resource)) resource.dispose(); });
    },
  };
}
