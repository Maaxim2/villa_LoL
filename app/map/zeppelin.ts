import * as THREE from "three";
import { model, spar } from "./model";

const gold=0xffc15b,bronze=0xad622a,navy=0x103044,teal=0x08777e,blue=0x10556a;
const tau=2*Math.PI;
type Batch=ReturnType<typeof model>;

function hoop(m:Batch,color:number,x:number,y:number,z:number,r:number,width:number) {
  m.add(new THREE.TorusGeometry(r,width,6,36).rotateY(Math.PI/2),color,x,y,z);
}

function envelope(silk:Batch,metal:Batch,glass:Batch) {
  // Gores are cut along the long axis. Pinch the cloth at each seam
  // so light catches the individual panels even in the chase view.
  for(let i=0;i<16;i++) {
    const panel=new THREE.SphereGeometry(1,4,36,(i-.5)*tau/16,tau/16);
    const p=panel.attributes.position;
    for(let k=0;k<p.count;k++) {
      const r=12+.17*Math.sin(k%5*Math.PI/4);
      p.setXYZ(k,-34*p.getY(k),r*p.getX(k),r*p.getZ(k));
    }
    panel.computeVertexNormals();
    silk.add(panel,i%4===0 ? navy : i%2 ? 0xf3d397 : 0xe9b86a,0,0,0);
  }
  for(const x of [-30,-24,-14,0,14,24,30]) {
    const r=12*Math.sqrt(1-x*x/1156);
    hoop(metal,bronze,x,0,0,r,.53);
    hoop(metal,gold,x,0,0,r+.39,.21);
  }
  for(const side of [-1,1]) {
    const tip=side*33;
    metal.add(new THREE.SphereGeometry(1,24,14).scale(2.6,4.7,4.7),navy,tip,0,0);
    hoop(metal,gold,tip+side*1.1,0,0,4.16,.33);
    hoop(metal,gold,tip+side*2.35,0,0,2,.29);
    for(let i=0;i<8;i++) {
      const a=i*tau/8;
      metal.add(new THREE.ConeGeometry(.54,2.4,4).rotateZ(.55*side).translate(.05*side,2.95,0)
        .rotateX(a),gold,tip+side*1.85,0,0);
    }
    glass.add(new THREE.OctahedronGeometry(1.85),0x51efff,tip+side*2.6,0,0);
  }
  // Swept stabilisers with an enamel insert and a brass leading edge.
  for(let i=0;i<4;i++) {
    const a=i*tau/4;
    const fin=(colour:number,depth:number,points:number[][])=>{
      const outline=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
      const shape=new THREE.ExtrudeGeometry(outline,{depth,bevelEnabled:false});
      metal.add(shape.translate(0,0,-depth/2).rotateX(a),colour,0,0,0);
    };
    fin(gold,.78,[[-15,8],[-26,15],[-34,15.7],[-31,10],[-33,3]]);
    fin(blue,.86,[[-17,8.5],[-26,14.4],[-33,15],[-30.4,10],[-32,4]]);
    fin(teal,.93,[[-21,9],[-27,13.3],[-31,14],[-29,10],[-30,6]]);
    fin(gold,1,[[-23,9.7],[-29.7,13.4],[-28.2,11.3]]);
  }
}

function propeller() {
  const rotor=model();
  for(let i=0;i<4;i++) {
    const angle=i*tau/4;
    rotor.add(new THREE.SphereGeometry(1,10,6).scale(.17,2.05,.51)
      .rotateY(.47).translate(0,2.22,0).rotateX(angle),navy,0,0,0);
    rotor.add(new THREE.BoxGeometry(.29,.39,.69).rotateY(.47).translate(0,3.8,0).rotateX(angle),gold,0,0,0);
  }
  rotor.add(new THREE.SphereGeometry(.89,12,8),gold,0,0,0);
  const mesh=rotor.finish();
  mesh.userData.finish="chased";
  return mesh;
}

/** One rigid assembly in the effects layer. Only the twin propellers
 * move relative to it, both on their own local longitudinal axes. */
export function zeppelin() {
  const silk=model(),metal=model(),glass=model();
  envelope(silk,metal,glass);
  metal.add(new THREE.SphereGeometry(1,24,12).scale(13.5,4,4.15),navy,0,-18,0);
  metal.beam(gold,0,-16,0,24,.75,7.3);
  metal.beam(bronze,0,-20,0,22,.55,6.8);
  const rotors=[propeller()];
  rotors.push(rotors[0].clone());
  for(const s of [-1,1]) {
    for(const x of [-15,0,15]) {
      spar(metal,bronze,[x,-5,s*9.5],[x*.68,-16,s*3.35],.21);
      spar(metal,gold,[x,-6,s*9.3],[x*.4,-16,s*3.35],.084);
    }
    for(let i=-3;i<=3;i++) {
      const x=i*2.8,z=s*Math.sqrt(1-x*x/182)*4;
      metal.beam(gold,x,-18,z,2.35,2.85,.56);
      glass.beam(0xffcd6b,x,-18,z*1.09,1.77,2.24,.39);
    }
    const z=s*20;
    for(const x of [-15,-5]) {
      spar(metal,bronze,[x,-4,s*6],[-10,-6,z],.65);
      spar(metal,gold,[x*.6,-16,s*3],[-10,-6,z],.28);
    }
    spar(metal,blue,[-14,-6,z],[-5,-6,z],2.65,1.8,18);
    for(const x of [-13,-9,-6]) hoop(metal,gold,x,-6,z,2.7-(x+14)*.095,.27);
    hoop(metal,bronze,-15,-6,z,4.65,.43);
    hoop(metal,gold,-15.27,-6,z,4.65,.26);
    for(let i=0;i<3;i++) {
      const a=tau*i/3;
      spar(metal,gold,[-12,-6,z],[-14.72,-6+4.57*Math.cos(a),z+4.57*Math.sin(a)],.18);
    }
    rotors[s===1?0:1].position.set(-15.27,-6,z);
  }
  const ship=silk.finish(),body=metal.finish();
  ship.name="dirigeable";
  ship.userData.finish="rigging";
  body.userData.finish="chased";
  const lights=glass.finish(new THREE.MeshStandardMaterial({vertexColors:true,emissive:0x245d65,roughness:.24}));
  ship.add(body,lights,...rotors);
  return {ship,rotors};
}
