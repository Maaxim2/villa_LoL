import * as THREE from "three";
import { beamAt, deckAt, HALF_LENGTH, HELM, SECTIONS } from "@/lib/deck";
import { model } from "./model";
import { addLantern } from "./lanterns";

type Model=ReturnType<typeof model>;
type Point=[number,number,number];
const oak=0x77412c,walnut=0x422329,tar=0x251d25,gunmetal=0x364253;
const brass=0xc27a31,gilt=0xffce70,turquoise=0x0c5d63,midnight=0x13374c,red=0xb42738;
const up=new THREE.Vector3(0,1,0);

function spar(m:Model,color:number,a:Point,b:Point,r:number,tip=r,sides=7) {
  const p=new THREE.Vector3(...a),d=new THREE.Vector3(...b).sub(p);
  const g=new THREE.CylinderGeometry(tip,r,d.length(),sides);
  p.addScaledVector(d,.5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d.normalize()));
  m.add(g,color,p.x,p.y,p.z);
}

function panel(cols:number,rows:number,point:(u:number,v:number)=>Point) {
  const g=new THREE.PlaneGeometry(1,1,cols,rows);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) p.setXYZ(i,...point(i%(cols+1)/cols,Math.floor(i/(cols+1))/rows));
  g.computeVertexNormals();
  return g;
}

function rail(m:Model,color:number,points:Point[],r:number) {
  const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  m.add(new THREE.TubeGeometry(path,points.length*2,r,6,false),color,0,0,0);
}

function hull(timber:Model,metal:Model,light:Model) {
  // Curved sections narrow below the waterline. The planking climbs to
  // the quarterdeck at the stern and closes around the beak at the bow.
  const sections=[[-3.4,.07],[-2.8,.46],[-1.45,.78],[.3,.96],[1.8,1.02],[3.6,1.03],[4.4,1.015],[5.1,1]];
  const planks=[tar,walnut,0x552c25,oak,0x6d3225,midnight,turquoise];
  for(const s of [-1,1]) {
    const side=(x:number,i:number):Point=>[x,sections[i][0]+(deckAt(x)-5.1)*i/7,s*beamAt(x)*sections[i][1]];
    for(let i=0;i<sections.length-1;i++) {
      timber.add(panel(40,1,(u,v)=>side((2*u-1)*HALF_LENGTH,i+v)),planks[i],0,0,0);
      if(i>=3) {
        const row=Array.from({length:21},(_,j)=>side((j/10-1)*HALF_LENGTH,i));
        rail(i===3||i===5?metal:timber,i===3?brass:i===5?gilt:walnut,row,i===5 ? .12 : .082);
      }
    }
    const line=(x:number,above:number):Point=>[x,deckAt(x)+above,s*beamAt(x)];
    for(const h of [0,.62,1.34]) {
      const points=Array.from({length:29},(_,i)=>line((i/14-1)*HALF_LENGTH,h));
      rail(h===1.34?metal:timber,h===1.34?gilt:walnut,points,h===.62 ? .075 : .125);
    }
    for(let i=0;i<=24;i++) {
      const x=HALF_LENGTH*(i/12-1);
      spar(timber,i%3?oak:midnight,line(x,0),line(x,1.36),i%3 ? .092 : .17);
      if(i%3===0) spar(metal,brass,line(x,1.25),line(x,1.54),.22,.16);
    }
    // Gunports sit below the main deck. Each muzzle has a black bore
    // inset into its brass lip and a shutter hinged above the port.
    for(let i=0;i<8;i++) {
      const x=-12.3+i*3.65, y=2.84+(deckAt(x)-5.1)*.65,z=s*beamAt(x)*1.045;
      timber.beam(tar,x,y,z,1.93,1.48,.27);
      timber.add(new THREE.BoxGeometry(2.12,.15,1.01).rotateX(-s*.34),turquoise,x,y+.93,z+s*.24);
      for(const d of [-1,1]) metal.beam(brass,x+d*.98,y,z+s*.14,.12,1.63,.19);
      spar(metal,gunmetal,[x,y,z],[x,y,z+s*1.14],.45,.34,12);
      spar(metal,brass,[x,y,z+s*1.01],[x,y,z+s*1.23],.4,.4,12);
      spar(metal,0x0d1117,[x,y,z+s*1.22],[x,y,z+s*1.25],.26,.26,12);
    }
    for(const x of [-18.9,-17.35,-15.8]) {
      const z=beamAt(x)*s;
      timber.beam(midnight,x,6.34,z,1.56,2.4,.53);
      light.beam(0xffcd6c,x,6.24,z+s*.33,1.14,1.38,.13);
      for(const k of [-.61,0,.61]) metal.beam(brass,x+k,6.24,z+s*.46,.083,1.63,.16);
      metal.beam(brass,x,6.24,z+s*.46,1.3,.084,.14);
    }
    // Swept stem rails and gilt figurehead below the bowsprit.
    rail(metal,gilt,[line(13,.3),[18,6.54,3.8*s],[21.5,6.5,1.3*s],[23.3,8.34,.4*s]],.16);
    rail(timber,turquoise,[[14,3.73,5*s],[19,4.62,2*s],[22,5.75,.79*s],[23.3,8.34,.4*s]],.38);
    for(let i=0;i<4;i++) {
      spar(metal,brass,[21.9+i*.27,6.1+i*.36,s*.63],[20+i*.43,7.33+i*.29,s*(2.1-.23*i)],.34,.05);
    }
    // Stowed anchors follow the taper of the bow, clear of the gunports.
    const hook=(d:number,y:number):Point=>[16+d,y,s*(beamAt(16+d)+.55)];
    spar(metal,gunmetal,hook(0,1.67),hook(0,5.29),.18,.13);
    spar(timber,walnut,hook(-1.06,4.55),hook(1.06,4.55),.17);
    metal.add(new THREE.TorusGeometry(.36,.09,6,14).rotateY(s*.49),brass,...hook(0,5.51));
    for (const d of [-1,1]) {
      rail(metal,gunmetal,[hook(0,1.79),hook(.89*d,2.06),hook(1.37*d,2.71)],.145);
      spar(metal,brass,hook(1.28*d,2.52),hook(1.33*d,3.21),.34,.022,4);
    }
    rail(timber,tar,[hook(0,5.65),line(15.76,1.38),[14.11,5.77,s*.72]],.077);
  }
  timber.beam(walnut,0,-3.39,0,41,.31,.9);
  timber.beam(midnight,-20.56,4.55,0,.47,6.94,8.32);
  timber.beam(walnut,-20.63,.34,0,.49,2.49,6.87);
  timber.beam(tar,-21.03,.04,0,1.22,7.67,.61);
  for(const y of [2.4,4.6,5.12,7.45,8.04,9.33]) metal.beam(y>5?gilt:brass,-20.88,y,0,.4,.18,8.94);
  for(let i=-3;i<=3;i++) {
    const z=i*1.15;
    light.beam(0xffdc87,-20.91,6.29,z,.16,1.7,.91);
    metal.beam(brass,-21.03,6.29,z,.11,1.76,.075);
    metal.beam(brass,-21.03,6.29,z,.11,.08,1.08);
    timber.beam(turquoise,-20.6,8.65,z,.22,1.33,.16);
  }
  for(const side of [-1,1]) {
    rail(metal,gilt,[[-21,4.74,0],[-21,3.31,side*1.56],[-21,4.16,side*3.27],[-21,3.63,side*3.94]],.09);
  }
  metal.add(new THREE.OctahedronGeometry(1).scale(.31,1.17,.73),gilt,-21.11,4.22,0);
  spar(timber,oak,[16.2,6.33,0],[27.2,10.48,0],.42,.19,10);
  for(const x of [19,22,25,26.8]) spar(metal,gilt,[x,6.33+(x-16.2)*.377,0],[x+.23,6.42+(x-16.2)*.377,0],.41);
}

function fittings(group:THREE.Group,timber:Model,metal:Model,light:Model,cord:Model,contact:Model) {
  // Paired lanterns leave the wheel's view down the centre unobstructed.
  const warm=new THREE.Color(0xff9f49);
  for(const x of [-19.9,-11.6,12.4]) for(const s of [-1,1]) {
    const y=deckAt(x),z=s*(beamAt(x)-.27);
    addLantern(group,x,y+2.65,z,warm);
    spar(timber,walnut,[x,y,z],[x,y+2.2,z],.17);
    spar(light,0xffcb65,[x,y+2.13,z],[x,y+3.18,z],.4,.49,8);
    for(const j of [0,1,2,3]) {
      const a=j*Math.PI/2;
      spar(metal,brass,[x+.41*Math.sin(a),y+2.1,z+.41*Math.cos(a)],[x+.49*Math.sin(a),y+3.19,z+.49*Math.cos(a)],.052);
    }
    spar(metal,brass,[x,y+1.94,z],[x,y+2.17,z],.28,.53,8);
    spar(metal,gilt,[x,y+3.15,z],[x,y+3.63,z],.62,.08,8);
    spar(metal,brass,[x,y+2.58,z],[x,y+2.64,z],.47,.47,8);
    metal.add(new THREE.TorusGeometry(.117,.033,5,10),brass,x,y+3.72,z);
  }
  for(const s of [-1,1]) {
    for(const x of [-17,-9.6,1.5,5.2,14.4]) {
      const y=deckAt(x),z=s*(beamAt(x)-.94);
      spar(timber,oak,[x,y-.27,z],[x,y+1.36,z],.63,.58,12);
      contact.add(new THREE.CircleGeometry(.82,10).rotateX(-Math.PI/2),0,x,y+1.4,z);
      for(const h of [.11,.55,1.17]) spar(metal,gunmetal,[x,y+h,z],[x,y+h+.12,z],.66,.66,12);
      spar(timber,0xb17444,[x,y+1.36,z],[x,y+1.4,z],.54,.54,12);
    }
    for(let i=0;i<5;i++) {
      const x=-10.89+i*.67;
      timber.beam(0xb2794d,x,deckAt(x)+.05,3.14*s,.78,.26,2.26);
    }
  }
  // Cargo hatch, capstan and bollards.
  timber.beam(tar,3,5.105,0,3.1,.12,3);
  for(let i=-4;i<=4;i++) {
    timber.beam(oak,3+i*.36,5.2,0,.124,.091,3);
    timber.beam(oak,3,5.2,i*.36,3,.1,.132);
  }
  spar(timber,walnut,[14.1,5.33,0],[14.1,7.01,0],.79,.67,12);
  contact.add(new THREE.CircleGeometry(1.13,12).rotateX(-Math.PI/2),0,14.1,7.29,0);
  spar(metal,brass,[14.1,6.95,0],[14.1,7.25,0],.9,.92,12);
  for(const d of [-1,1]) {
    spar(timber,oak,[12.7,6.79,d*1.37],[15.5,6.79,-d*1.37],.088);
    for(const s of [-1,1]) spar(metal,gilt,[14.1+s*1.31,6.79,-s*d*1.28],[14.1+s*1.42,6.79,-s*d*1.39],.104,.1);
  }
  spar(metal,turquoise,[14.1,7.24,0],[14.1,7.29,0],.59,.55,24);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6,x=Math.cos(a),z=Math.sin(a);
    metal.add(new THREE.OctahedronGeometry(.068),gilt,14.1+x*.72,7.263,z*.72);
    if(i%3===0) spar(metal,gilt,[14.1,7.3,0],[14.1+x*.48,7.3,z*.48],.108,.008,4);
  }
  // Wind the hawser around the capstan and lay the slack on the deck.
  const rope=0xb68b53;
  for(let i=0;i<5;i++) {
    cord.add(new THREE.TorusGeometry(.773-i*.013,.067,5,24).rotateX(Math.PI/2),rope,14.1,5.98+i*.128,0);
    cord.add(new THREE.TorusGeometry(.41+i*.125,.068,5,22).rotateX(Math.PI/2),rope,11.01,5.17,2.1);
  }
  rail(cord,rope,[[14.2,5.97,.78],[13.2,5.66,.94],[11.6,5.21,1.15],[10.9,5.19,1.2]],.063);
  timber.beam(walnut,HELM+1.19,8.88,0,.47,1.88,.5);
  contact.beam(0,HELM+1,9.43,0,.86,2.86,2.65);
  spar(metal,brass,[HELM+.68,9.83,0],[HELM+1.64,9.83,0],.21);
}

function steeringWheel() {
  const m=model();
  for(const [r,w,tint] of [[.98,.108,oak],[.89,.041,gilt],[.27,.125,brass]]) {
    m.add(new THREE.TorusGeometry(r,w,8,40).rotateY(Math.PI/2),tint,0,0,0);
  }
  for(let j=0;j<10;j++) {
    const a=j*Math.PI/5,at=(r:number):Point=>[0,r*Math.cos(a),r*Math.sin(a)];
    spar(m,walnut,at(.2),at(1.37),.08,.055);
    spar(m,gilt,at(1.08),at(1.19),.092);
    m.add(new THREE.SphereGeometry(.098,7,5),j?brass:0x5fffe7,...at(1.37));
  }
  spar(m,turquoise,[-.17,0,0],[.17,0,0],.19);
  m.add(new THREE.OctahedronGeometry(.15),gilt,-.19,0,0);
  const wheel=m.finish();
  wheel.position.set(HELM+.85,9.83,0);
  wheel.name="wheel";
  wheel.userData.finish="chased";
  return wheel;
}

function squareSail(cloth:Model,x:number,top:number,w:number,h:number,plain:boolean) {
  // The head is laced to the yard. A fuller foot, reef points and narrow
  // vertical seams keep the linen readable in silhouette and on deck.
  const at=(u:number,v:number,offset=0):Point=>{
    const across=u*2-1;
    const z=across*w*(.55-.05*v);
    const belly=(1-.64*across**2)*Math.sin(Math.PI*(v*.82+.18));
    const billow=belly*(1.93+.073*Math.cos(u*22*Math.PI));
    return [x+.38+billow+offset,top-h*(1-v)-.48*(1-across**2)*(1-v),z];
  };
  const sail=panel(44,14,at);
  const shade=new THREE.Color(),tints=[];
  for(let j=0;j<=14;j++) for(let i=0;i<=44;i++) {
    const border=Math.min(i,44-i);
    shade.set(border<2 || j===0 ? red : border===2 || j===1 ? gilt :
      plain ? 0xf3dbb1 : i%4===0 ? 0x12626c : 0x168081);
    shade.multiplyScalar((i%4===0 ? .85 : 1)*(.76+.24*Math.sin(j/14*Math.PI)));
    tints.push(shade.r,shade.g,shade.b);
  }
  sail.setAttribute("color",new THREE.Float32BufferAttribute(tints,3));
  cloth.add(sail,0xffffff,0,0,0);
  for(const u of [0,1]) {
    rail(cloth,0xdeac63,Array.from({length:9},(_,j)=>at(u,j/8)),.048);
  }
  for(let i=0;i<11;i++) {
    const [X,Y,Z]=at((i+.5)/11,.28);
    spar(cloth,0x775039,[X-.08,Y,Z],[X-.14,Y-.43,Z+.08],.028);
  }
  // Appliqué follows the belly of both faces. The central compass rose
  // echoes the eight-point decoration on the traveller's cloak.
  if(plain) return;
  for(const sign of [-1,1]) {
    const stitch=(a:number,r:number)=>at(.5+Math.cos(a)*r*h/w,.54+Math.sin(a)*r,sign*.057);
    cloth.add(panel(48,1,(u,v)=>stitch(u*2*Math.PI,.216+.021*v)),gilt,0,0,0);
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4,length=i%2 ? .225 : .38;
      for(const d of [-1,1]) {
        cloth.add(panel(1,5,(u,v)=>{
          const dx=v*length,dy=d*u*(1-v)*.079;
          return at(.5+(dx*Math.cos(a)-dy*Math.sin(a))*h/w,.54+dx*Math.sin(a)+dy*Math.cos(a),sign*.089);
        }),d>0?0xffe6a3:0xe7953c,0,0,0);
      }
    }
  }
}

function rig(group:THREE.Group,timber:Model,metal:Model,cord:Model,cloth:Model) {
  for(const x of [-4.6,8.5]) {
    const y=deckAt(x),top=x<0?33.6:28.2, length=top-y;
    const mast=new THREE.Mesh(new THREE.CylinderGeometry(.23,.57,length,14),
      new THREE.MeshStandardMaterial({color:oak}));
    mast.position.set(x,y+length/2-.07,0);
    mast.name="deck";
    mast.userData.finish="timber";
    group.add(mast);
    for(const level of [y+.09,y+.64,y+1.6,top-12.14,top-11,top-2,top-.24]) {
      const r=.66-.308*(level-y)/length;
      spar(metal,brass,[x,level,0],[x,level+.23,0],r,r,12);
    }
    for(const lower of [false,true]) {
      const h=x<0?(lower?9.6:7):(lower?7.2:5.7);
      const width=(x<0?17.2:14.4)*(lower?1:.76),high=top-(lower?12:3.37);
      spar(timber,walnut,[x+.38,high,-width*.553],[x+.38,high,width*.553],.18,.18,10);
      squareSail(cloth,x,high,width,h,!lower || x>0);
      for(const s of [-1,1]) {
        spar(metal,gilt,[x+.38,high,width*.511*s],[x+.38,high,width*.555*s],.226,.15);
        spar(cord,tar,[x,high+2.42,0],[x+.38,high,width*.49*s],.049);
        spar(cord,tar,[x+.38,high,width*.51*s],[x-3.1,deckAt(x-3.1)+.63,s*5.31],.036);
      }
    }
    // Ratlines taper up each pair of shrouds to the fighting top.
    for(const s of [-1,1]) {
      const at=(u:number,v:number):Point=>[x-1.11+.78*v+u*(1.93-1.4*v),y+(top-y-11.48)*v,s*(5.78-4.77*v)];
      for(const offset of [-1,0,1]) spar(cord,tar,at(offset,0),at(offset,1),.064);
      for(let j=1;j<=14;j++) spar(cord,walnut,at(-1,j/15),at(1,j/15),.037,.037,4);
    }
    spar(timber,walnut,[x,top-11.97,0],[x,top-11.13,0],.83,1.52,12);
    spar(metal,brass,[x,top-11.14,0],[x,top-10.93,0],1.61,1.59,12);
    metal.add(new THREE.OctahedronGeometry(.47).scale(1,1.72,1),gilt,x,top+.21,0);
    cloth.add(panel(16,3,(u,v)=>[x-u*(x<0?6.6:4.7),top-.2-v*2.35-u*.42+.21*Math.sin(u*6),.61*Math.sin(u*9)]),
      red,0,0,0);
  }
  for(const s of [-1,1]) rail(cord,tar,[[-19.8,9.5,3.8*s],[-12.6,19.7,1.93*s],[-4.6,32,0]],.064);
  rail(cord,tar,[[-4.6,32.6,0],[2.5,29.3,0],[8.5,27.1,0]],.061);
  spar(cord,tar,[8.5,27.1,0],[26.8,10.36,0],.068);
  const jib=(u:number,v:number):Point=>[11.9+u*13.9*(1-v),10.32+v*13.44+u*.36*(1-v),
    (1-v)*(.43+1.66*Math.sin(u*Math.PI))];
  cloth.add(panel(20,12,jib),0xfaf0ca,0,0,0);
  // Sew the foot and lace the leading edge to the forestay.
  rail(cloth,0xcf9758,Array.from({length:21},(_,i)=>jib(i/20,0)),.064);
  for(const side of [0,1]) rail(cloth,0xc1894e,[jib(side,0),jib(side,.5),jib(side,1)],.057);
  for(let i=0;i<12;i++) {
    const at=jib(1,i/12);
    spar(cord,walnut,at,[at[0]+.23,27.1-(at[0]-8.27)*16.74/18.3,0],.045);
  }
  spar(cord,walnut,jib(1,0),[26.83,10.36,0],.069);
  for(const s of [-1,1]) rail(cord,tar,[jib(0,0),[9,7.89,2.77*s],[6.4,6.37,5.45*s]],.064);
}

/** Rigid fittings share one draw per finish. Feet, shadows and the camera
 * only raycast the two masts and a single simplified contact mesh. */
export function buildGalleon(lights:THREE.Mesh[]) {
  const group=new THREE.Group(),deck=model(),timber=model(),metal=model(),cloth=model(),cord=model(),light=model();
  group.name="galion";
  hull(timber,metal,light);
  const planking=(u:number,v:number):Point=>{
    const x=(u*2-1)*HALF_LENGTH;
    return [x,deckAt(x),beamAt(x)*(2*v-1)];
  };
  for(let i=0;i<24;i++) {
    const board=panel(SECTIONS,1,(u,v)=>planking(u,(i+v)/24));
    deck.add(board,[0xb17449,0xc38958,0xb87e52,0xc58651,0xb77848][i%5],0,0,0);
  }
  const contact=model();
  contact.add(panel(SECTIONS,1,planking),0,0,0,0);
  // The rail follows the sheer of the hull. Its inner margin keeps a
  // running character on board but leaves enough headroom to jump over it.
  for(const s of [-1,1]) {
    contact.add(panel(SECTIONS,1,(u,v)=>{
      const x=(u*2-1)*HALF_LENGTH;
      return [x,deckAt(x)+1.42,s*Math.max(0,beamAt(x)-.48*v)];
    }),0,0,0,0);
  }
  contact.beam(0,-HALF_LENGTH+.2,8.7,0,.4,1.4,8);
  fittings(group,timber,metal,light,cord,contact);
  rig(group,timber,metal,cord,cloth);
  const floor=deck.finish();
  const walkable=contact.finish(floor.material);
  walkable.name="deck";
  walkable.visible=false;
  floor.userData.finish="carving";
  const glass=light.finish(new THREE.MeshStandardMaterial({
    color:0xffcb76,emissive:0xff932d,emissiveIntensity:.41,roughness:.29,
  }));
  lights.push(glass);
  const sails=cloth.finish();
  sails.name="sails";
  sails.userData.finish="rigging";
  const p=sails.geometry.attributes.position,wind=p.clone();
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i),z=p.getZ(i);
    wind.setXYZ(i,x+.21*Math.sin(y*.75+z*.51),y+.08*Math.sin(z*1.41),z+.16*Math.cos(x*1.6+y));
  }
  sails.geometry.morphAttributes.position=[wind];
  sails.updateMorphTargets();
  for(const [batch,finish] of [[timber,"carving"],[metal,"chased"],[cord,"rigging"]] as const) {
    const mesh=batch.finish();
    mesh.userData.finish=finish;
    group.add(mesh);
  }
  group.add(floor,walkable,glass,sails,steeringWheel());
  return group;
}

export function trimSails(group:THREE.Group,seconds:number,rudder:number) {
  const wheel=group.getObjectByName("wheel");
  if(wheel) wheel.rotation.x=rudder*1.84;
  const sails=group.getObjectByName("sails") as THREE.Mesh | undefined;
  if(sails?.morphTargetInfluences) sails.morphTargetInfluences[0]=.5+.45*Math.sin(seconds*2.34);
}
