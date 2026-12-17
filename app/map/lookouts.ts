import * as THREE from "three";
import { atelier, tau, type Finish } from "./architecture";
import { capes } from "./capes";
import { groundY, type Terrain } from "./terrain";
import { WORLD } from "./trail";

/** Distant silhouettes double as navigational references. Build in local
 * coordinates so the same instanced arches are walkable at ground level. */
export function addLookouts(scene:THREE.Scene, terrain:Terrain, lights:THREE.Mesh[]) {
  for(const site of capes) {
    const {put,drum,lantern,arcade,cupola,finish}=atelier(lights);
    const warm=site.id==="beacon" || site.id==="gates" || site.id==="brazier";
    const stone:Finish=site.id==="brazier"?"slate":site.id==="gates"?"jade":"limestone";
    const metal:Finish=site.id==="brazier"?"iron":"brass";
    const glass:Finish=site.id==="brazier"?"fire":warm?"amber":"ice";
    for(let i=0;i<14;i++) {
      put("wall",stone,0,-.52,8+i*4.4,9,.68,4.15);
      if(i%4) continue;
      for(const s of [-1,1]) {
        const x=s*7,z=8+i*4.4;
        drum(metal,x,-.3,z,1.35,1.2);
        drum(stone,x,.9,z,.8,2.4);
        lantern(glass,x,3.3,z,.72,1.55);
        put("spire",metal,x,4.85,z,2.7,1.6,2.7);
      }
    }
    for(let i=0;i<3;i++) drum(stone,0,i*.53-.25,0,23-1.6*i,.8);
    if(site.id==="beacon") {
      for(let i=0;i<5;i++) {
        const r=14-i*1.1;
        put("taper",i%2?"red":"ivory",0,i*9+1,0,r*2,9,r*2);
        drum("brass",0,i*9+1,0,r+.12,.7);
      }
      drum("slate",0,46,0,13,2);
      arcade(0,48,0,8.5,12,"iron","amber",12);
      cupola(0,61,0,10,"navy");
      for(let i=0;i<20;i++) {
        const a=i*tau/20;
        drum("iron",12.5*Math.sin(a),48,12.5*Math.cos(a),.28,4);
        put("wall","brass",12.5*Math.sin(a),52,12.5*Math.cos(a),4.1,.42,.4,a);
      }
    } else if(site.id==="gates") {
      for(const z of [-17,0,17]) {
        for(const x of [-11,11]) {
          drum("plum",x,1,z,1.55,20);
          for(const y of [1.6,4,16,19]) drum("brass",x,y,z,1.8,.72);
          lantern("amber",x*.65,14,z,1,3);
        }
        put("wall","plum",0,17,z,31,1.5,2);
        put("wall","brass",0,20,z,35,.76,4);
        put("eaves","jade",0,20.6,z,37,8,13);
        put("roofTrim","gold",0,20.6,z,37,8,13);
      }
    } else if(site.id==="rampart" || site.id==="brazier") {
      put("arch",stone,0,1.4,0,27,29,9);
      for(const x of [-17,17]) {
        drum(stone,x,0,0,7.3,36);
        for(const y of [3,20,33]) drum(metal,x,y,0,7.75,1.3);
        if(warm) {
          put("flare","iron",x,35,0,17,5,17);
          lantern("fire",x,40,0,6,1.4);
          for(let j=0;j<7;j++) put("jewel","fire",x+4*Math.sin(j),40,3*Math.cos(j),4,6+j,4);
        } else {
          arcade(x,35,0,7.4,9,"limestone","ice",8);
          put("spire","navy",x,45,0,19,21,19);
          put("spire","gold",x,62,0,5,7,5);
        }
      }
      for(let i=-3;i<=3;i++) put("wall",stone,i*3.5,30.4,0,2.3,2,9);
      put("jewel",glass,0,23,5,5,10,3);
    } else if(site.id==="orrery") {
      drum("brass",0,1.5,0,12,2);
      drum("navy",0,3.5,0,9,7);
      drum("gold",0,10.5,0,11,1);
      for(let i=0;i<4;i++) put("hoop","brass",0,12+i*2,0,46-4*i,46-4*i,34,i*.75,i*.19);
      for(let i=0;i<24;i++) {
        const a=tau*i/24;
        put("wall","gold",22*Math.cos(a),34+22*Math.sin(a),0,3,1.2,3,0,0,a);
      }
      put("jewel","ice",0,27,0,11,17,11);
      put("wheel","glass",0,27,0,16,16,12,.32,1.2);
    } else {
      for(let i=0;i<9;i++) {
        const a=(i-4)*.59, x=18*Math.sin(a), z=-18*Math.cos(a);
        const h=23+32*(1-Math.abs(i-4)/4);
        drum("slate",x,1,z,3.8,h*.47);
        drum("gold",x,h*.47,z,4.2,2);
        put("jewel","ice",x,h*.27+3,z,9,h,9);
      }
      put("hoop","gold",0,8,0,31,31,29);
      put("jewel","ice",0,18,0,6,11,6);
    }
    const group=finish();
    group.rotation.y=site.angle;
    group.position.set(site.x-WORLD.w/2,groundY(terrain,site.x,site.z),site.z-WORLD.h/2);
    scene.add(group);
  }
}
