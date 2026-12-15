import * as THREE from "three";
import { type Sculpt, type V } from "./sculpt";

type Section = [height:number, width:number, depth:number];
const shapes:Record<"slender"|"broad"|"heavy",Section[]>={
  slender:[[1.01,.176,.141],[1.22,.161,.115],[1.32,.19,.121],[1.49,.252,.132],
    [1.552,.236,.119],[1.616,.087,.085],[1.728,.073,.069]],
  broad:[[1.013,.248,.18],[1.21,.227,.157],[1.34,.278,.154],[1.505,.341,.174],
    [1.562,.333,.161],[1.662,.123,.123],[1.752,.11,.094]],
  heavy:[[.69,.325,.267],[.966,.362,.313],[1.12,.412,.322],[1.293,.49,.314],
    [1.367,.453,.291],[1.482,.193,.18],[1.544,.138,.149]],
};
const bell=(n:number)=>Math.exp(-n*n);

/** Shape the chest, abdomen, collarbones and neck in a single surface.
 * Clothes and painted markings can follow points on that same surface. */
export function torso(body:Sculpt,skin:number,build:keyof typeof shapes) {
  const sections=shapes[build], base=sections[0][0], top=sections.at(-1)![0];
  const heavy=build==="heavy", size=heavy ? 1.52 : build==="slender" ? .75 : 1;
  const rows=60, cols=60, geometry=new THREE.PlaneGeometry(1,1,cols,rows);
  const p=geometry.attributes.position, tints:number[]=[];
  function section(y:number) {
    const j=sections.findIndex(([level],i)=>i>0 && level>=y);
    if(j<0) return sections.at(-1)!;
    const [low,w,d]=sections[j-1], [high,W,D]=sections[j];
    const t=(y-low)/(high-low);
    return [y,w+(W-w)*t,d+(D-d)*t];
  }
  function point(a:number,y:number,offset=0):V {
    const [,w,d]=section(y), front=Math.cos(a), x=Math.sin(a)*w;
    const u=Math.abs(x)/size, v=heavy ? y+.176 : y;
    const chest=.061*bell((u-.119)/.117)*bell((v-1.465-.19*u)/.086);
    const sternum=-.019*bell(u/.022)*bell((v-1.359)/.223);
    const rib=.023*bell((u-.181)/.047)*bell((v-1.319+.57*u)/.119);
    const abdomen=(.012+.006*Math.cos((v-1.15)*72))*bell((u-.074)/.078)*bell((v-1.226)/.143);
    const collar=.016*bell((v-1.565-.17*u)/.014)*bell((u-.11)/.099);
    const muscle=front>0 ? chest+sternum+collar+(heavy?0:rib+abdomen) : .014*bell((u-.16)/.079);
    return [x+offset*Math.sin(a),y,front*(d+offset+size*muscle)];
  }
  for(let i=0;i<p.count;i++) {
    const a=2*Math.PI*(i%(cols+1))/cols, y=top-(top-base)*Math.floor(i/(cols+1))/rows;
    const [x,,z]=point(a,y);
    p.setXYZ(i,x,y,z);
    const v=heavy ? y+.176 : y;
    const fade=1-.19*bell((v-1.374-.13*Math.abs(x))/.032)-.29*bell((v-1.693)/.081)-.12*bell(x/.027);
    tints.push(fade,fade*.99,fade*.96);
  }
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(tints,3));
  geometry.computeVertexNormals();
  body.add(geometry,skin,0,0,0);
  return point;
}

export function wraps(body:Sculpt,point:ReturnType<typeof torso>) {
  for(let j=0;j<6;j++) {
    const g=new THREE.PlaneGeometry(1,1,60,4),p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const a=i%61/60*2*Math.PI, t=Math.floor(i/61)/4;
      const y=1.207+j*.044+.091*Math.sin(a-.21)+.012*Math.sin(2*a+.41*j)-t*.053;
      p.setXYZ(i,...point(a,y,.012+t*.009+.003*Math.sin(3*a+1.6*j)));
    }
    g.computeVertexNormals();
    body.add(g,[0xb19f8f,0xe0d5c5,0xcabfaf][j%3],0,0,0);
  }
}
