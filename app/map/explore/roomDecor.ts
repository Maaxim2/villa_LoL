import * as THREE from "three";
import { tau, type Atelier, type Finish } from "../architecture";
import { model } from "../model";
import { mulberry32 } from "../terrain";

const gold=0xf5bd63, brass=0xb87839;
const ring=(r:number,w:number)=>new THREE.TorusGeometry(r,w,6,56);
const gem=(x:number,y:number,z:number)=>new THREE.OctahedronGeometry(1).scale(x,y,z);
const ball=(r:number)=>new THREE.SphereGeometry(r,16,10);

/** Radial tracery. The panels catch light between the inner and outer
 * mouldings, with a different stained-glass palette in each hall. */
export function roseWindow(glass:number) {
  const rim=model(), panes=model();
  for(const [r,w] of [[10,.66],[9.1,.19],[7.35,.17],[3.3,.28],[2.81,.12]]) {
    rim.add(ring(r,w),gold,0,0,.4);
  }
  panes.add(new THREE.CircleGeometry(10,48),glass,0,0,0);
  for(let i=0;i<16;i++) {
    const a=i*tau/16, x=Math.sin(a),y=Math.cos(a);
    rim.beam(brass,5.9*x,5.9*y,.28,.22,6.6,.33,-a);
    const b=a+Math.PI/16,u=Math.sin(b),v=Math.cos(b);
    const w=i%2 ? 1.06 : .8;
    panes.add(gem(w,2.38,.26).rotateZ(-b),i%2?0xffdc93:0xfffae4,6.1*u,6.1*v,.28);
    rim.add(gem(.63,1,.62).rotateZ(-a),gold,9.85*x,9.85*y,.64);
    if(!(i%2)) rim.add(gem(.58,2.56,.68).rotateZ(-a),gold,2.27*x,2.27*y,.49);
  }
  rim.add(ball(1.52),gold,0,0,.51);
  panes.add(ball(1.18),0xfff9d1,0,0,1.14);
  const window=rim.finish();
  window.userData.finish="chased";
  window.add(panes.finish(new THREE.MeshBasicMaterial({vertexColors:true})));
  return window;
}

export function blossomTree() {
  const m=model(), rand=mulberry32(55);
  const flowers=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({roughness:.92}),14*6);
  flowers.userData.scenery="leaves";
  flowers.receiveShadow=true;
  const spray=new THREE.Object3D();
  const trunk=new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1,0,0),new THREE.Vector3(1,6,1),new THREE.Vector3(-1,13,-1),new THREE.Vector3(3,19,0),
  ]);
  m.add(new THREE.TubeGeometry(trunk,24,1.23,9),0x652535,0,0,0);
  for(let i=0;i<14;i++){
    const a=i*2.39, r=8+rand()*6;
    const tip=new THREE.Vector3(r*Math.cos(a),13+rand()*8,r*Math.sin(a)*.78);
    const base=trunk.getPoint(.23+.52*rand());
    const bough=new THREE.CatmullRomCurve3([base,base.clone().lerp(tip,.68).add(new THREE.Vector3(0,-1.62,0)),tip]);
    m.add(new THREE.TubeGeometry(bough,12,.56,6),0x662337,0,0,0);
    for(let k=0;k<6;k++) {
      const col=[0xf87192,0xffccd0,0xfa4771,0xfaaaae][k%4];
      const size=2.3+rand()*1.7;
      spray.scale.set(size,.79*size,size);
      spray.position.set(tip.x+(rand()-.5)*6,tip.y+rand()*3,tip.z+(rand()-.5)*6);
      spray.rotation.set(rand()-.5,a,rand()-.5);
      spray.updateMatrix();
      flowers.setMatrixAt(i*6+k,spray.matrix);
      flowers.setColorAt(i*6+k,new THREE.Color(col));
      const stem=new THREE.LineCurve3(tip,spray.position);
      m.add(new THREE.TubeGeometry(stem,1,.16,5),0x652535,0,0,0);
    }
  }
  const tree=m.finish();
  tree.userData.finish="cherry";
  tree.add(flowers);
  return tree;
}

export function orrery() {
  const m=model(),core=model();
  for(let i=0;i<4;i++) {
    const a=i*.89,r=5.1+1.31*i;
    m.add(ring(r,.19).rotateX(a).rotateY(a*.68),gold,0,0,0);
    m.add(ball(.84),brass,r*Math.cos(a*.68),0,-r*Math.sin(a*.68));
    for(let j=0;j<20;j++){
      const b=j*tau/20;
      const pos=new THREE.Vector3(Math.cos(b)*r,Math.sin(b)*r,0)
        .applyAxisAngle(new THREE.Vector3(1,0,0),a).applyAxisAngle(new THREE.Vector3(0,1,0),a*.68);
      m.add(ball(.131),0xffde81,pos.x,pos.y,pos.z);
    }
  }
  core.add(gem(3.2,6.6,3.2),0x5efbff,0,0,0);
  core.add(gem(2.92,5.49,2.92).rotateY(.78),0x1bafff,0,0,0);
  const device=m.finish();
  device.userData.finish="chased";
  device.add(core.finish(new THREE.MeshBasicMaterial({vertexColors:true})));
  return device;
}

export function helm() {
  const wheel=model();
  for(const r of [1.32,6.7,7.36]) wheel.add(ring(r,.33),gold,0,0,.6);
  for(let i=0;i<12;i++){
    const a=i*tau/12,x=Math.sin(a),y=Math.cos(a);
    wheel.beam(0xbd6f28,x*4.6,y*4.6,.47,.47,8.7,.58,-a);
    wheel.add(ball(.53),gold,x*8.9,y*8.9,.45);
  }
  wheel.add(gem(1.1,1.6,1),0x74e1d3,0,0,1);
  const steering=wheel.finish();
  steering.userData.finish="carving";
  return steering;
}

export function gear(radius:number,teeth:number) {
  const wheel=model();
  for(const size of [1.71,radius-.58,radius]) wheel.add(ring(size,.42),brass,0,0,0);
  for(let i=0;i<teeth;i++) {
    const a=i*tau/teeth,x=Math.sin(a),y=Math.cos(a);
    wheel.beam(gold,x*(radius+.47),y*(radius+.47),0,radius*Math.PI/teeth,1.44,.94,-a);
    if(i%3===0) wheel.beam(brass,x*radius*.5,y*radius*.5,0,.84,radius,.81,-a);
  }
  wheel.add(gem(1.34,1.34,1.11),0x6ee5ef,0,0,0);
  const cog=wheel.finish();
  cog.userData.finish="chased";
  return cog;
}

export function starMap(w:number,h:number) {
  const sky=model(),rand=mulberry32(102);
  const screen=new THREE.PlaneGeometry(w*2,h,20,16);
  const p=screen.attributes.position, colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i);
    const cloud=Math.exp(-.071*(y-5*Math.sin(x*.117))**2)*(.54+rand()*.46);
    colors.push(.009+.062*cloud,.014+.136*cloud,.067+.36*cloud);
  }
  screen.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  sky.add(screen,0xffffff,0,0,0);
  for(let i=0;i<329;i++) {
    const r=.036+rand()**5*.23;
    sky.add(gem(r,r*2,r),i%4?0xa9d9ff:0xffe39e,(rand()-.5)*w*2,(rand()-.5)*h,.24);
  }
  for(let i=0;i<5;i++){
    let x=(rand()-.6)*w*1.6,y=(rand()-.5)*h*.72;
    for(let j=0;j<5;j++) {
      const dx=3.12+rand()*2.2,dy=(rand()-.5)*8;
      sky.beam(0x5ca7ff,x+dx/2,y+dy/2,.32,Math.hypot(dx,dy),.076,.08,Math.atan2(dy,dx));
      sky.add(gem(.36,.63,.24),0xffecb2,x,y,.43);
      x+=dx;
      y+=dy;
    }
  }
  return sky.finish(new THREE.MeshBasicMaterial({vertexColors:true}));
}

export function chains(w:number,h:number,d:number) {
  const chain=model();
  for (const z of [-d*.52,d*.04]) for(const side of [-1,1]) {
    for(let i=0;i<24;i++) {
      const t=i/23,x=(.15+t*.77)*w*side,y=h*(1-.334*Math.sin(t*Math.PI));
      const a=Math.atan2(-.334*h*Math.PI*Math.cos(t*Math.PI),.77*w);
      const link=new THREE.TorusGeometry(.61,.146,4,12).scale(1.64,.96,1).rotateX(i%2?1.14:0).rotateZ(side*a);
      chain.add(link,0x88564a,x,y,z);
    }
  }
  const links=chain.finish();
  links.userData.finish="tackle";
  return links;
}

export function hangingLantern({drum,put,lantern}:Atelier,x:number,y:number,z:number,roof:number,tone:Finish) {
  drum("brass",x,y+3.1,z,.1,roof-y-3);
  lantern(tone,x,y,z,1.47,3.41);
  for(const f of [0,3.28]) {
    drum("iron",x,y+f,z,1.63,.32);
    drum("gold",x,y+f+.16,z,1.7,.12);
  }
  for(let i=0;i<8;i++) drum("brass",x+Math.cos(i*tau/8)*1.47,y,z+Math.sin(i*tau/8)*1.47,.085,3.48);
  put("jewel","gold",x,y-1.6,z,.82,1.91,.82);
}

export function bookshelf({put,drum}:Atelier,x:number,z:number,levels:number) {
  const rand=mulberry32(125+x), colors:Finish[]=["plum","navy","red","jade","timber","glass"];
  put("wall","timber",x,0,z,14,levels*3.6+1,1);
  for(const s of [-1,1]) put("wall","timber",x+s*7,0,z+1,.64,levels*3.6+1.3,3.8);
  for(let row=0;row<=levels;row++) {
    put("wall","timber",x,row*3.6,z+1,14.4,.51,3.73);
    if(row===levels) break;
    for(let j=-5;j<=5;j++) {
      if(rand()<.21) continue;
      const X=x+j*1.17,y=.5+row*3.6;
      if(rand()>.36){
        const h=1.68+rand()*1.23;
        put("wall",colors[Math.floor(rand()*colors.length)],X,y,z+1.53,1.02,h,1.72);
        put("wall","brass",X,y+.41,z+2.42,1.04,.17,.1);
      } else {
        drum(rand()<.5?"glass":"amber",X,y,z+1.55,.47,1.55);
        drum("brass",X,y+1.55,z+1.55,.26,.56);
      }
    }
  }
}

export function roundTable(town:Atelier,x:number,z:number,r:number,tea=false) {
  const {drum,put}=town;
  const h=tea?2.31:4.03;
  drum("timber",x,0,z,r*.61,.48);
  drum("timber",x,.4,z,1.17,h-.3);
  drum("brass",x,h-.32,z,r*.94,.34);
  drum("timber",x,h,z,r,.57);
  drum("gold",x,h+.43,z,r+.06,.096);
  for(let i=0;i<3;i++) {
    const a=tau*i/3+.1,X=Math.cos(a),Z=Math.sin(a);
    drum(tea?"plum":"timber",x+X*(r+2),0,z+Z*(r+2),1.81,tea?.76:2.31);
    drum("brass",x+X*(r+2),tea?.64:1.88,z+Z*(r+2),1.85,.19);
    drum("ivory",x+X*r*.65,h+.6,z+Z*r*.65,.84,.16);
    drum(tea?"glass":"brass",x+X*r*.65,h+.75,z+Z*r*.65,.53,.9);
  }
  drum("ivory",x,h+.56,z,.42,1.65);
  put("jewel","fire",x,h+2.22,z,.44,1,.44);
}
