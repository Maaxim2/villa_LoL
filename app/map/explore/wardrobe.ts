import * as THREE from "three";
import { crimson, gold, ink, ivory, leather, rim, sculpt, type Figure, type Sculpt, type V } from "./sculpt";

/** Sculpt the nose, orbital recesses and cheekbones into the same skin
 * surface. Vertex tint softens the hairline and the underside of the jaw. */
function complexion(broad:boolean) {
  const shape=new THREE.SphereGeometry(1,60,44);
  const p=shape.attributes.position, colours=[];
  const bell=(x:number,y:number)=>Math.exp(-x*x-y*y);
  for(let i=0;i<p.count;i++) {
    const y=.017+p.getY(i)*.171, jaw=1-THREE.MathUtils.smoothstep(y,-.148,-.032);
    const x=p.getX(i)*(broad?.14:.127)*(1-jaw*(broad?-.13:.04)), u=Math.abs(x);
    const front=Math.max(0,p.getZ(i));
    const cheek=bell((u-.065)/.038,(y+.038)/.031);
    const socket=bell((u-.052)/.027,y/.019);
    const forehead=bell((u-.05)/.048,(y-.035)/.023);
    const nose=.029*bell(x/.016,(y+.041)/.014)+.024*bell(x/.012,(y+.014)/.044);
    const lip=.011*bell(x/.039,(y+.083)/.023);
    const z=p.getZ(i)*.121+jaw*.044+front*(nose+lip+.01*cheek-.011*socket+.007*forehead);
    p.setXYZ(i,x,y,z);
    const underNose=bell(x/.023,(y+.056)/.007);
    const shade=(.78+.22*front)*(1-socket*.61-jaw*.14-underNose*.37-.21*THREE.MathUtils.smoothstep(y,.035,.15));
    colours.push(shade,shade*(1-cheek*.22),shade*(1-cheek*.21));
  }
  shape.setAttribute("color",new THREE.Float32BufferAttribute(colours,3));
  shape.computeVertexNormals();
  return shape;
}

export function portrait({face,head,gestures,materials}:Figure,skin:number,hair:number,eyes:number,broad=false,lips=0x9c3234) {
  face.add(complexion(broad),skin,0,0,0);
  const gaze=sculpt();
  for(const s of [-1,1]) {
    const x=s*.05, size=broad?.8:1;
    face.oval(skin,s*.118,-.022,-.005,.023,.042,.024);
    face.oval(0x753827,s*.124,-.022,.013,.012,.024,.009);
    gaze.oval(ink,x,.003,.106,.031,.011*size,.009,s*.14);
    gaze.oval(ivory,x,.001,.108,.027,.009*size,.009,s*.14);
    gaze.oval(eyes,x,.001,.116,.01*size,.01*size,.005);
    gaze.oval(ink,x,.001,.12,.005,.007*size,.002);
    gaze.oval(0xffffff,x-.003,.005,.123,.0029,.0026,.002);
    if (!broad) gaze.strand(ink,.003,.001,[s*.025,.004,.117],[s*.051,.012,.116],[s*.072,.009,.108],[s*.086,.014,.098]);
    face.strand(hair,broad?.009:.006,.001,[s*.017,broad?.023:.03,.127],[s*.061,.043,.115],[s*.096,.031,.085]);
    face.oval(0x784132,s*.009,-.052,.139,.005,.002,.003);
    if (!broad) {
      face.strand(lips,.005,.001,[0,-.08,.129],[s*.011,-.078,.129],[s*.023,-.081,.125],[s*.034,-.078,.116]);
      face.strand(0x592634,.0028,.001,[0,-.084,.13],[s*.019,-.084,.126],[s*.034,-.079,.116]);
    }
  }
  if (!broad) {
    face.oval(lips,0,-.089,.125,.024,.005,.0046);
    face.oval(0xda8567,-.003,-.088,.129,.009,.0015,.0011);
  }
  const lids=gaze.finish(head,materials.fabric);
  gestures.push(t=>{
    const cycle=((t%4.73)+4.73)%4.73;
    lids.scale.y=.07+.93*THREE.MathUtils.smoothstep(Math.abs(cycle-2.27),.014,.107);
  });
}

export function locks({face}:Figure,hair:number,highlight:number,length:number) {
  face.oval(hair,0,.064,-.048,.143,.138,.151);
  face.oval(hair,0,-.079,-.108,.164,.198,.096);
  for(const s of [-1,1]) {
    // Layering lighter locks above the dark mass gives a centre parting.
    for(let i=0;i<5;i++) {
      const t=i*.25, x=s*(.12+t*.07);
      const bend=.046*Math.cos(1.6*i);
      const tip=length*(1-.18*Math.sin(i*2.7));
      face.strand(i%2?hair:highlight,.048,.002,[s*.038,.131,-.027-i*.017],
        [x,.029,-.05-i*.029],[x+s*.033,-.18,-.087-i*.044],
        [x+s*(.069+bend),-.42*tip,-.22-i*.043],[x+s*.023,-.74*tip,-.29-i*.044],
        [x+s*(.12+bend),-tip,-.28-i*.051]);
    }
    for(let i=0;i<3;i++) {
      const gap=.012*i;
      face.strand(i===1?hair:highlight,.023-.005*i,.001,[.013*s,.164,.066+gap],[s*.111,.101+gap,.075],
        [(.129-gap)*s,-.012,.045+gap],[s*(.125+gap),-.127,.075+gap],[s*(.162-gap),-.244-.05*i,.066]);
    }
  }
}

export function boots(m:Sculpt,cloth:number,boot:number,cuff:number,stance=.16) {
  for(const s of [-1,1]) {
    const x=s*stance, z=s*.059;
    const knee:V=[x*.84,.566,z+.022];
    m.rod(cloth,[s*.102,1.08,0],knee,.111,.077);
    m.oval(cloth,knee[0],knee[1],knee[2],.081,.082,.08);
    m.rod(boot,[x,.096,z],knee,.061,.092);
    m.rod(boot,[x*.94,.34,z],[x*.86,.516,z+.02],.085,.103);
    m.rod(cuff,[x*.86,.496,z+.02],[x*.86,.534,z+.02],.104,.108);
    m.oval(boot,x,.084,z+.045,.081,.072,.149);
    m.oval(ink,x,.032,z+.049,.084,.032,.151);
    m.rod(cuff,[x,.136,z],[x,.171,z],.081,.077);
    m.gem(cuff,x*.84,.51,z+.114,.049,.091,.021);
  }
}

/** Two joined segments per arm. The shoulder stays pinned as the hand
 * rises or settles during a conversation. Props move with the fingers. */
export function arm(f:Figure,s:number,elbow:V,wrist:V,sleeve:number,glove:number,thickness=.078,amplitude=.13,wrapped=false) {
  const m=sculpt(), shoulder:V=[s*.233,1.52,0];
  const section=(paint:number,from:V,to:V,radii:number[])=>{
    const v=new THREE.Vector3(...from), d=new THREE.Vector3(...to).sub(v);
    const points=radii.map((r,i)=>new THREE.Vector2(thickness*r,d.length()*i/(radii.length-1)));
    const part=new THREE.LatheGeometry(points,16);
    part.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
    m.add(part,paint,...from);
  };
  m.oval(sleeve,...shoulder,thickness*1.11,thickness*.92,thickness*1.18);
  section(sleeve,shoulder,elbow,[1.09,1.08,.96,1.04,.97,.85,.76]);
  m.oval(sleeve,...elbow,thickness*.83,thickness*.85,thickness*.85);
  section(glove,elbow,wrist,[1.04,1.1,1.01,.92,.78,.7,.71]);
  const a=new THREE.Vector3(...elbow), b=new THREE.Vector3(...wrist);
  const at=(t:number):V=>a.clone().lerp(b,t).toArray();
  for (const t of [.1,.8]) m.rod(gold,at(t),at(t+.075),thickness*(1.245-t*.43));
  if (wrapped) {
    const high=new THREE.Vector3(...shoulder);
    const wrap=(t:number):V=>high.clone().lerp(a,t).toArray();
    for(let j=0;j<6;j++) {
      const t=.123*j+.18;
      const r=thickness*(1.205-t*.23);
      m.rod(j%2?0xc1ac95:0xe9dfce,wrap(t),wrap(t+.121),r*.985,r);
    }
    for(let j=0;j<4;j++) {
      const t=.19+j*.132;
      m.rod(j%2?0x3e3245:0x493733,at(t),at(t+.093),thickness*(1.257-t*.48));
    }
  }
  const [x,y,z]=wrist;
  m.oval(glove,x,y,z,thickness*.8,thickness,thickness*.91);
  for(let j=0;j<4;j++) {
    const X=x+(j-1.5)*thickness*.36;
    m.oval(glove,X,y-thickness*.46,z+thickness*.58,thickness*.21,thickness*(.75-j*.058),thickness*.45,.09*s);
  }
  m.oval(glove,x-.047*s,y+.008,z+.028,.026,.046,.039,s*.38);
  const mesh=m.finish(f.upper,f.materials.fabric,shoulder);
  f.gestures.push((time,engaged)=>{
    mesh.rotation.x=Math.sin(time*1.8+s)*.018-(engaged?amplitude*(.62+.38*Math.sin(time*2.1)):0);
  });
}

export function belt(m:Sculpt,y:number,width:number,depth:number,colour=leather) {
  m.profile(colour,[[y-.048,width+.008,depth],[y+.044,width,depth]]);
  m.profile(gold,[[y+.028,width+.004,depth+.003],[y+.044,width+.004,depth+.003]]);
  m.beam(gold,0,y,depth,.132,.093,.026);
  m.beam(ink,0,y,depth+.014,.102,.069,.021);
  m.gem(rim,0,y,depth+.037,.026,.032,.012);
}

export function cloak(m:Sculpt,paint:number=crimson,trim=gold) {
  for(const [color,y,h] of [[paint,.14,1.43],[trim,.159,.033]]) {
    const cloth=new THREE.PlaneGeometry(1,1,24,10);
    const p=cloth.attributes.position;
    for(let i=0;i<p.count;i++) {
      const u=p.getX(i),v=y+(p.getY(i)+.5)*h,t=(1.57-v)/1.43;
      const hem=t*(.21*u*u+.035*Math.cos(14*u));
      p.setXYZ(i,u*(.48+.65*t),v+hem,-.114-t*.36+(.037+.046*t)*Math.sin(25*u)+.2*u*u+(color===paint?0:-.01));
    }
    cloth.computeVertexNormals();
    m.add(cloth,color,0,0,0);
  }
}
