import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { model } from "../model";
import { harbourFront, mulberry32 } from "../terrain";
import { lands, WORLD } from "../trail";

type Batch=ReturnType<typeof model>;
const tau=Math.PI*2;
const brass=0xcb8945, iron=0x392c2b, oak=0xaa643f;

/** Fittings on the existing quay, above the walkable deck. Batch them by
 * material and keep them separate from the solids used by the camera. */
export function quayside() {
  const rand=mulberry32(977), group=new THREE.Group();
  const timber=model(), tackle=model(), goods=model(), cloth=model();
  const ropes:THREE.BufferGeometry[]=[];
  const frame=new THREE.Matrix4(), position=new THREE.Vector3();
  function place(batch:Batch,paint:number,shape:THREE.BufferGeometry,x:number,y:number,z:number) {
    position.set(x,y,z).applyMatrix4(frame);
    shape.rotateY(yaw);
    batch.add(shape,paint,position.x,position.y,position.z);
  }
  let yaw=0;
  function anchor(x:number,z:number,a=0) {
    yaw=a;
    frame.makeRotationY(a).setPosition(x,0,z);
  }
  function box(batch:Batch,color:number,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0) {
    place(batch,color,new THREE.BoxGeometry(w,h,d).rotateZ(tilt),x,y,z);
  }
  function loop(batch:Batch,color:number,x:number,y:number,z:number,r:number,width:number,tilt=Math.PI/2) {
    place(batch,color,new THREE.TorusGeometry(r,width,5,24).rotateX(tilt),x,y,z);
  }
  // Keep the length and circumference coordinates when batching the
  // ropes. A whole number of turns closes the braid at each loop seam.
  function braid(geometry:THREE.BufferGeometry, length:number, radius:number) {
    const uv=geometry.attributes.uv, turns=Math.round(length/(radius*4.6));
    for(let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)*turns);
    ropes.push(geometry.applyMatrix4(frame));
  }
  function coil(x:number,y:number,z:number,r:number,width:number,tilt=Math.PI/2) {
    const ring=new THREE.TorusGeometry(r,width,7,r>1?28:20).rotateX(tilt).translate(x,y,z);
    braid(ring,tau*r,width);
  }
  function cord(radius:number,...points:[number,number,number][]) {
    const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    braid(new THREE.TubeGeometry(path,16,radius,6),path.getLength(),radius);
  }
  function crate(x:number,side:number) {
    for(const s of [-1,1]) {
      const px=x+s*1.78;
      box(tackle,iron,px,10.3,0,.24,3.98,5.75);
      for(const h of [8.68,11.96]) {
        box(timber,oak,x,h,s*2.83,4.14,.36,.19);
        box(timber,oak,x+2*s,h,0,.22,.35,5.83);
        for(const z of [-2.97,2.97]) box(tackle,iron,px,h,z,.16,.16,.16);
      }
      box(timber,0x985436,x,10.32,s*2.86,4.36,.41,.19,.68*side);
      box(timber,oak,px,12.58,0,.24,1.1,5.57);
      for(const h of [12.49,12.98]) box(timber,0xcf8e53,x,h,s*2.69,3.78,.31,.21);
      box(tackle,brass,px,12.58,2.85,.21,1.13,.14);
    }
    // Individual fruit in two layers. Leave a gap around the canopy post.
    const fruit=side>0?[0xdd7a16,0xed9c16,0xe76710]:[0xad2316,0xc84123,0xa21315];
    for(let i=0;i<5;i++) for(let j=0;j<3;j++) {
      if(i===2 && j===1) continue;
      const X=x+(j-1)*.94, Z=(i-2)*.94;
      for(let k=0;k<2;k++) {
        const px=X+rand()*.31-.12, pz=Z+rand()*.29-.12, y=12.59+k*.69+rand()*.14;
        const r=.39+rand()*.14;
        place(goods,fruit[Math.floor(rand()*3)],new THREE.SphereGeometry(r,9,6).scale(1,.94,1),px,y,pz);
        if(k && rand()>.37) {
          place(goods,0x496a25,new THREE.SphereGeometry(1,6,4).scale(.12,.052,.25).rotateX(.46),px,y+r,pz+.12);
        }
      }
    }
  }
  for(const x of [26,68,109]) {
    anchor(x,harbourFront(x),x>66?.54:0);
    for(const side of [-1,1]) {
      const px=side*6.6;
      crate(px,side);
      for(let j=0;j<4;j++) coil(px,15.77+j*.21,0,.706,.109);
      place(timber,oak,new THREE.BoxGeometry(.47,.48,11.94).rotateX(.24),px,16.48,0);
      box(timber,oak,px-side*1.43,15.23,0,3.9,.26,.33,side*.73);
      cord(.074,[px,16.34,0],[px,14.31,2.88],[px,15.14,5.7]);
      place(tackle,brass,new THREE.BoxGeometry(.51,.52,.33).rotateX(.24),px,15.1,5.71);
    }
    box(timber,0x80412c,0,15.66,5.69,17.49,.31,.32);
    // Scalloped edge of the striped canvas, stitched to the front rail.
    for(let i=-3;i<=3;i++) {
      const paint=i%2?0xefe2c4:x===68?0x183e66:0xa52431;
      const flap=new THREE.PlaneGeometry(2.51,1.43,12,4),p=flap.attributes.position;
      for(let v=0;v<p.count;v++) {
        const u=p.getX(v)/1.255,t=.5-p.getY(v)/1.43;
        p.setXYZ(v,u*1.255,p.getY(v)-t*.51*Math.sqrt(Math.max(0,1-u*u)),
          .16*t+.079*Math.cos(7*u)*t);
      }
      flap.computeVertexNormals();
      place(cloth,paint,flap,i*2.5,15.1,5.96);
    }
    cord(.071,[-6.6,16.1,0],[-3,14.44,1],[0,13.89,1.39],[3,14.44,1],[6.6,16.1,0]);
    for(let i=-3;i<=3;i++) {
      const h=13.89+i*i*.137;
      const x=i*1.62,z=1.39-i*i*.086;
      cord(.047,[x,h,z],[x,h-.43,z],[x,h-.94,z+.05]);
      place(tackle,i%2?brass:0x35817c,new THREE.SphereGeometry(.41,10,7),x,h-.91,z);
      coil(x,h-.91,z,.42,.056);
    }
  }
  for(const [x,count] of [[47,14],[92,19]]) {
    for(const dx of [-13,-9,10]) {
      anchor(x+dx,harbourFront(x+dx));
      for(const h of [9.28,12.08]) for(let i=0;i<14;i++) {
        const a=tau*i/14;
        place(tackle,0x9f8270,new THREE.IcosahedronGeometry(.098),2.1*Math.cos(a),h,2.1*Math.sin(a));
      }
      loop(tackle,iron,0,12.77,0,1.92,.109);
      for(let i=0;i<3;i++) coil(0,10.24+i*.2,0,2.02,.105);
    }
    // Two pairs of countersunk iron fastenings per board.
    for(let i=0;i<count;i++) {
      anchor(x,harbourFront(x)+6+i*2.7);
      for(const side of [-1,1]) for(const end of [-1,1]) {
        const px=side*(3.52+rand()*.16),pz=end*(.69+rand()*.09);
        place(tackle,0x76513b,new THREE.CylinderGeometry(.093,.124,.046,8),px,8.312,pz);
      }
    }
    for(let i=3;i<count;i+=5) for(const side of [-1,1]) {
      anchor(x+5*side,harbourFront(x)+6+i*2.7);
      const lamp=i===count-1;
      for(let j=0;j<(lamp?5:3);j++) coil(0,(lamp?13.51:8.43)+j*.207,0,1.37,.115);
      for(let j=0;j<10;j++) {
        const a=j*tau/10;
        place(tackle,0x502d19,new THREE.IcosahedronGeometry(.094),1.48*Math.sin(a),9.59,1.48*Math.cos(a));
      }
      if(!lamp) continue;
      loop(tackle,iron,0,10.21,0,1.42,.139);
      loop(tackle,brass,0,14.74,0,1.43,.148);
      for(let j=0;j<5;j++) coil(-side*1.48,10.89,0,.94-j*.059,.098,0);
      for(const h of [15.07,15.93,19.92]) loop(tackle,brass,0,h,0,h>19?1.82:1.51,.068);
      for(let j=0;j<12;j++) {
        const a=tau*j/12;
        place(tackle,brass,new THREE.IcosahedronGeometry(.088),1.51*Math.sin(a),15.46,1.51*Math.cos(a));
      }
      for(let j=0;j<10;j++) {
        const a=tau*j/10;
        const rib=new THREE.CylinderGeometry(.041,.062,2.48,6).rotateX(-Math.PI/4).rotateY(a);
        place(tackle,brass,rib,Math.sin(a),20.80,Math.cos(a));
      }
      place(tackle,brass,new THREE.SphereGeometry(.31,10,7),0,22.17,0);
    }
  }
  const rigging=new THREE.Mesh(mergeGeometries(ropes),new THREE.MeshStandardMaterial());
  for(const geo of ropes) geo.dispose();
  rigging.userData.finish="rope";
  rigging.name="ornament";
  rigging.receiveShadow=rigging.castShadow=true;
  group.add(rigging);
  for(const [finish,batch] of [["carving",timber],["tackle",tackle],["produce",goods],["valance",cloth]] as const) {
    const part=batch.finish();
    part.userData.finish=finish;
    part.name="ornament";
    part.castShadow=part.receiveShadow=true;
    group.add(part);
  }
  group.position.set(lands[0].x-WORLD.w/2,0,lands[0].y-WORLD.h/2);
  return group;
}
