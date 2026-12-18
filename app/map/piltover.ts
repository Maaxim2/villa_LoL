import * as THREE from "three";
import { atelier, tau } from "./architecture";

/** Circular glasshouses climb the quay to the armillary observatory. */
export function observatory(nightLights: THREE.Mesh[]) {
  const { put, drum, arcade, cupola, building, finish } = atelier(nightLights);
  function engine(x:number,y:number,z:number,r:number) {
    put("round","shadow",x,y-1.5,z,2*r,3,2*r,0,Math.PI/2);
    for(const k of [.31,.96]) put("wheel","gold",x,y-r*k,z+3,r*2*k,r*2*k,r*.78);
    for(let i=0;i<18;i++) {
      const a=i*tau/18;
      put("wall","brass",x+r*Math.sin(a),y+r*Math.cos(a)-r*.095,z+3,r*.14,r*.19,2.4,0,0,-a);
      if (i%2===0) put("wall","brass",x+r*.57*Math.sin(a),y+r*.57*Math.cos(a)-r*.34,z+2,r*.082,r*.68,2,0,0,-a);
    }
    put("jewel","gold",x,y-r*.18,z+3,r*.4,r*.36,4);
  }
  function pavilion(x:number,z:number,r:number,h:number) {
    building("piltover",x,23.5,z,r*1.14);
    drum("slate",x,-32,z,r*1.14,33);
    const floors = Math.max(1,Math.round(h/12)), step = h/floors;
    for (let j=0;j<floors;j++) {
      drum("brass",x,j*step,z,r*1.15,1.3);
      arcade(x,j*step+1,z,r,step-1,"brick","amber",14);
    }
    drum("brass",x,h,z,r*1.24,2.6);
    arcade(x,h+2,z,r*.96,r*.94,"brass","amber");
    cupola(x,h+r*.94+3,z,r*1.09,"glass");
  }
  // Foundations are sunk into the cliffs, at different elevations on each side.
  drum("slate",0,-36,-3,69,55);
  drum("brick",0,16,-3,70,6);
  drum("brass",0,22,-3,71,1.5);
  pavilion(41,9,30,38);
  // Keep the curved street from the freight stairs to the observatory
  // between the western glasshouse and the southern pavilion.
  pavilion(-42,6,14,25);
  pavilion(3,50,16,14);
  pavilion(-69,-19,15,28);
  pavilion(64,-28,14,32);
  pavilion(-92,46,11,6);
  pavilion(76,29,12,6);
  for (const [x,z,r,h] of [[-90,-11,6,56],[-48,-35,7,82],[39,-36,6,98],[77,-6,8,89],[67,32,5,45],[-67,49,5,43],[-32,51,4,36]]) {
    put("taper","brick",x,-19,z,r*2,h+19,r*2);
    for (const v of [.34,.65,.88,1]) drum("brass",x,h*v-2,z,r*1.15,2);
    for(let i=0;i<6;i++) {
      const a=i*tau/6;
      drum("gold",x+r*.95*Math.sin(a),0,z+r*.95*Math.cos(a),.58,h);
    }
    arcade(x,h,z,r,11,"brass","amber",8);
    cupola(x,h+11,z,r*1.32,"navy");
  }
  engine(48,31,48,20);
  engine(15,9,70,12.4);
  // Raised conduits between the pumping stations.
  for(const s of [-1,1]) {
    for(let j=0;j<3;j++) {
      put("arch","brick",s*(49+j*18),-16,-7,18,45,11);
      put("arch","brass",s*(49+j*18),-16,-1,18,45,1.3);
      put("wall","gold",s*(49+j*18),29,-6,18,1.6,13);
    }
    for(let j=0;j<3;j++) {
      const size=[15,32,20][j];
      put("jewel","ice",s*(66+j*6),0,46+4*(j%2),size*.29,size,size*.29,0,0,(1-j)*.28);
    }
  }
  // Central observatory, nested brass ribs and resonator.
  building("piltover",0,23.5,-8,21,{principal:true});
  drum("brick",0,21,-8,19,31);
  arcade(0,51,-8,19,36,"brass","ice",12);
  for(const y of [25,47,50,87,91,105]) drum("gold",0,y,-8,22,1.65);
  arcade(0,92,-8,20,13,"brass","amber");
  for(let i=0;i<12;i++) {
    const a=i*tau/12;
    put("wall","brass",20*Math.sin(a),23,-8+20*Math.cos(a),2.1,83,2.1,a);
  }
  cupola(0,106,-8,20,"glass");
  put("jewel","ice",0,117,-8,19,51,19);
  // Rotating rings above this crystal belong to the moving scene.
  return finish();
}
