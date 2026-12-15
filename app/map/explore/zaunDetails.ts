import { mulberry32 } from "../terrain";
import { acid, black, brass, iron, mint, rust, violet, warm, type Ironwork } from "./ironwork";

const paint=0xe1b050, timber=0x77412b;

/** Salvaged fittings share the street's instanced geometry. Nothing here
 * extends into the walking space between the counter and the canal. */
export function workshop(kit:Ironwork) {
  const {box,pipe,drum,ring,orb}=kit;
  // A double sided enamel sign hanging clear of the street, above Veigar.
  const x=-30.7,y=22.5,z=17.31;
  pipe(rust,.39,[-46,28,z],[x+5,28,z]);
  pipe(iron,.29,[-46,36,z],[x-3,28,z]);
  for(const s of [-1,1]) {
    const X=x+2.35*s;
    drum(brass,X,y+3.06,z,.17,2.52);
    ring(iron,X,27.8,z,.61);
  }
  pipe(black,4.18,[x,y,z-.32],[x,y,z+.32]);
  for(const d of [-.39,.39]) {
    ring(brass,x,y,z+d,4.04);
    ring(violet,x,y,z+d,3.54,true);
    const Z=z+d*1.39;
    for(const s of [-1,1]) {
      pipe(violet,.16,[x+s*.63,y+2.32,Z],[x+s*.63,y+.54,Z],true);
      pipe(violet,.16,[x+s*.63,y+.54,Z],[x+s*2.15,y-1.91,Z],true);
    }
    for(const [w,h] of [[.98,2.32],[2.12,-1.92]]) box(violet,x,y+h,Z,2*w,.34,.29,true);
    for(let i=0;i<4;i++) box(0xc15bef,x,y-1.68+.26*i,Z,3.52-i*.36,.29,.26,true);
    orb(warm,x-.39,y-.32,Z,.24,true);
    orb(warm,x+.17,y+.52,Z,.16,true);
  }

  // Patchwork plates and a trussed girder carry the overhead crossing.
  for(const side of [-1,1]) {
    const Z=side>0?-38.36:-52.64;
    const start=side>0?-35: -25;
    for(let i=0;i<10;i++) {
      const X=start+3+6*i;
      box(i%4?iron:rust,X,24.98,Z,5.86,2.22,.25);
      for(const dx of [-2.46,2.46]) for(const h of [24.32,25.64]) box(brass,X+dx,h,Z+side*.17,.26,.26,.18);
      pipe(i%2?rust:brass,.18,[X-2.95,21.13,Z],[X+2.95,23.41,Z]);
      pipe(iron,.21,[X+2.95,21.13,Z],[X-2.95,23.41,Z]);
    }
    box(iron,start+30,20.87,Z,60.5,.57,.84);
    box(brass,start+30,23.59,Z,60.5,.31,.76);
  }
  for(const s of [-1,1]) {
    // Overflow pipes leave mineral stains down the canal walls.
    for(const z of [-11.9,-30.1]) {
      const X=12.52*s, sign=z>-21?-1:1;
      box(rust,X,4,z,3.1,3.6,.57);
      pipe(iron,1.34,[X,4,z],[X,4,z+sign*2]);
      pipe(brass,1.42,[X,4,z+sign*1.71],[X,4,z+sign*2.08]);
      pipe(black,1.07,[X,4,z+sign*2.09],[X,4,z+sign*2.14]);
      pipe(mint,.12,[X,3.04,z+sign*2.18],[X,2,z+sign*2.18],true);
    }
  }
}

/** Merchants stand behind the counters. Their dark aprons, copper masks
 * and goggles pick up the colour of the glass on the shelves. */
export function merchant(kit:Ironwork,x:number,y:number,z:number,color:number) {
  const {box,pipe,drum,orb}=kit, s=Math.sign(x), X=x+s*3.71;
  const apron=color===violet?0x523648:0x155454, skin=color===acid?0x944c2e:0xc78766;
  const head=y+7.61;
  drum(apron,X,y,z,.89,6.37);
  orb(apron,X,y+6.04,z,1.06,false,1.01);
  box(timber,X-.88*s,y+5.33,z,.29,2.16,1.67);
  drum(skin,X,y+6.54,z,.37,1.05);
  orb(skin,X,head,z,.66,false,.88);
  drum(black,X,head+.21,z,.71,.22);
  drum(color===acid?rust:iron,X,head+.38,z,.81,.24);
  orb(color===acid?rust:iron,X,head+.58,z,.69,false,.47);
  orb(black,X-s*.51,head-.22,z,.44,false,.47);
  for(const d of [-1,1]) {
    const Z=z+d*.29;
    pipe(brass,.279,[X-s*.37,head+.11,Z],[X-s*.766,head+.11,Z]);
    pipe(color,.206,[X-s*.76,head+.11,Z],[X-s*.8,head+.11,Z],true);
    pipe(iron,.19,[X-s*.48,head-.26,Z],[X-s*.93,head-.26,Z]);
    const elbow:[number,number,number]=[X-s*.49,y+5.38,z+1.23*d];
    const hand:[number,number,number]=[X-s*1.94,y+5.25+.28*d,z+.94*d];
    pipe(apron,.42,[X,y+6.39,z+.87*d],elbow);
    orb(apron,...elbow,.41);
    pipe(timber,.34,elbow,hand);
    orb(iron,...hand,.38);
  }
}

/** Drains set into the flagstones, metal bindings along the unloading
 * platform and small scraps washed up beside the kerbs. */
export function gutters({box,pipe}:Ironwork) {
  const rand=mulberry32(4001);
  for(const s of [-1,1]) {
    for(const z of [1,22,-39,-82]) {
      const x=s*8.01;
      box(rust,x,6.041,z,2.17,.085,6.3);
      box(0x0b1215,x,6.092,z,1.79,.037,5.97);
      for(let j=-5;j<=5;j++) box(iron,x,6.132,z+j*.51,1.97,.1,.23);
    }
    for(const z of [9,-62]) {
      const length=z>0?41:63;
      for(const offset of [1.01,-1.01]) box(iron,s*8.01+offset,6.031,z,.21,.067,length);
    }
    for(const x of [6.9,14.4]) {
      box(black,x*s,20.052,80,.72,.095,36);
      box(iron,x*s,20.11,80,.52,.056,36);
      for(let i=0;i<9;i++) box(brass,x*s,20.153,63+4*i,.19,.04,.24);
    }
    // Remnants of the yellow safety markings on the landing.
    box(black,s*11.6,20.088,63,16.9,.13,1.74);
    for(let j=0;j<9;j++) {
      const x=s*(4.4+j*1.84);
      if(rand()<.18) continue;
      for(let i=0;i<4;i++) box(paint,x+s*i*.22,20.163,62.38+i*.39,.82,.04,.39);
    }
    for(let i=0;i<64;i++) {
      const x=s*(11.2+rand()*12), z=rand()>.42?-34-54*rand():-9+36*rand();
      box([0x50342b,0x65706a,0x887355,0xc1aa77][i%4],x,6.073,z,
        .15+.74*rand(),.063,.17+.39*rand(),false,rand()*6.28,rand()*.16);
    }
    for(const z of [-12,-30]) for(let i=0;i<3;i++) {
      const x=10.4*s;
      pipe(i?iron:rust,.28,[x,4.05+.71*i,z],[x,4.05+.71*i,-21]);
    }
  }
}
