import type { Bone, Costume, Row } from "./costume";
import { face } from "./portrait";
import { hand } from "./outfit";

type Patch=[number,number,number,number];
const iron:Patch=[205,230,336,285],copper:Patch=[184,306,358,374],black:Patch=[210,414,279,465];
const green:Patch=[611,708,640,832];

/** Six independently braced hydraulic legs. The centre of the chassis
 * sits above the hip ring, with all six soles on the same plane. */
function chassis(c:Costume) {
  const {root,axis:x,loft,curl,grid}=c;
  loft(root,"steel",[[984,x-371,x+371,342],[1024,x-475,x+475,463],[1183,x-465,x+465,457],
    [1280,x-405,x+405,402],[1341,x-293,x+293,292]],{patch:black});
  for(const [h,r] of [[1004,475],[1167,480],[1268,439]]) {
    loft(root,"steel",[[h,x-r,x+r,r],[h+45,x-r,x+r,r]],{patch:copper,segments:24});
  }
  for(let i=0;i<6;i++) {
    const a=(i+.5)*Math.PI/3, dx=Math.sin(a),dz=Math.cos(a);
    const at=(d:number,y:number):[number,number,number]=>[x+dx*d,y,dz*d];
    const column=(patch:Patch,data:[number,number,number][],inset?:[number,number,number])=>{
      const rows:Row[]=data.map(([d,y,r])=>[y,x+dx*d-r,x+dx*d+r,r,dz*d]);
      const start=rows[0][0],height=rows.at(-1)![0]-start;
      loft(root,"steel",rows,{patch,segments:15,refine:2,
        project:inset?(p,u,f)=>{
          // Rotate the seam towards the body on each of the six limbs.
          const across=dz*u-dx*f,forward=dx*u+dz*f;
          const v=(p.y-start)/height;
          return [patch[0]+(patch[2]-patch[0])*(.5+.5*across),patch[1]+(patch[3]-patch[1])*v,
            [128+across*inset[2],inset[0]+inset[1]*v,Math.min(1,Math.max(0,.64+forward*1.9)),"boot"]];
        }:undefined});
    };
    column(black,[[775,1059,143],[693,1177,156],[316,1382,149]]);
    column(iron,[[801,951,38],[804,979,106],[807,1032,151],[817,1117,168],[817,1215,114]],[12,265,104]);
    column(copper,[[827,1171,152],[852,1244,155]],[286,62,90]);
    column(iron,[[849,1235,138],[895,1460,123],[961,1611,106],[1005,1728,83]],[348,331,68]);
    column(copper,[[933,1515,137],[965,1582,138]],[584,79,64]);
    column(black,[[1012,1652,106],[1034,1685,133],[1060,1758,145],[1071,1825,175]],[686,300,78]);
    column(iron,[[1062,1781,169],[1069,1825,181]],[949,39,88]);
    for(const side of [-1,1]) {
      const tube=(d:number,y:number):[number,number,number]=>[x+dx*d+dz*side*93,y,dz*d-dx*side*93];
      curl(root,"steel",copper,17,14,[tube(947,1211),tube(982,1378),tube(1023,1541)]);
    }
    curl(root,"hide",black,49,32,[at(364,1030),at(523,902),at(692,926),at(813,1044)]);
    curl(root,"light",green,23,19,[at(458,946),at(565,929),at(712,965)]);
    grid(root,"light",32,10,(s,t)=>{
      const h=s*Math.PI*2, r=Math.min(1,t*1.25), u=Math.cos(h)*r, v=Math.sin(h)*r;
      const d=1011+21*Math.exp(-(((t-.55)/.12)**2))-96*t**10;
      return [x+dx*d+dz*87*u,1094+v*95,dz*d-dx*87*u,262+u*44,932+66*v,
        [128+86*u,160+92*v,1,"boot"]];
    },false,true);
  }
}

export function fitMachinist(c:Costume) {
  const {head,body,loft,curl,grid}=c;
  chassis(c);
  face(c,[
    [27,625,629,4],[33,591,663,35],[49,568,686,63],[76,545,709,89],
    [114,532,722,101],[146,530,724,106],[162,531,723,108],[198,541,713,106],
    [228,552,702,89,6],[277,568,686,74,16],[302,614,640,15,44],
  ],43,251,205,true,[366,53,478,188]);
  // Lean the head forward out of the collar, leaving the rearmost
  // section of the respirator nested in the neck.
  head.position.z+=.22;
  loft(body,"skin",[[126,579,675,89,157],[201,540,714,145,112],[254,499,755,178,67],
    [272,449,805,202,41],[328,421,833,238,38],[397,356,898,267,36],
    [453,315,939,289,37],[501,317,937,281,25],[570,356,898,259,22],
    [701,334,920,302],[877,328,926,322],[1002,326,928,307]],
  {segments:40,refine:4,back:[207,113,643,850],shape:(p,_,f)=>{
    if(f>0) p.z+=f*37*Math.exp(-(((Math.abs(p.x-627)-119)/89)**2+((p.y-462)/54)**2));
  },project:p=>{
    // Keep the rim under the projecting chamber. Its bright core must
    // only appear once, including at a grazing angle.
    const dx=p.x-627,dy=p.y-737,r=Math.hypot(dx,dy);
    if(r<199) return [627+dx*199/Math.max(r,1),737+dy*199/Math.max(r,1)];
    if(p.y<398) return [627+dx*.46,405+(p.y-398)*.133];
    if(p.y<583) return [627+dx*(.46+(p.y-398)*.00292),405+(p.y-398)*.962];
    return [p.x,p.y];
  }});
  loft(body,"hide",[[950,312,942,344],[1021,256,998,386],[1157,253,1001,395],
    [1201,283,971,367]],{back:[199,818,661,980],segments:26});

  // The cast frame and radial vent follow the curve of the spine.
  loft(body,"steel",[[237,549,705,76,-87],[353,474,780,116,-155],
    [506,391,863,123,-176],[688,375,879,126,-199],
    [851,388,866,138,-215],[1026,349,905,135,-210]],
    {patch:iron,back:[241,181,607,843],segments:28,refine:2});
  grid(body,"light",64,21,(s,t)=>{
    const a=2*Math.PI*s,r=Math.min(1,t*1.17);
    const u=r*Math.cos(a), v=r*Math.sin(a);
    const z=-338-26*v-27*Math.cos(9*r)+116*t**10;
    return [627-u*143,529+v*143,z,259,380,[427+111*u,427+111*v,1,"back"]];
  },false,true);

  // Raised circular grilles, brass rims and luminous cores. Trace the
  // individual metal bars in depth in front of the light chamber.
  function furnace(part:Bone,cy:number,rx:number,ry:number,z:number,depth:number,bars:number[],w:number) {
    grid(part,"light",64,21,(s,t)=>{
      const a=s*2*Math.PI, u=Math.cos(a)*t, v=Math.sin(a)*t;
      const raised=depth*(.51+.43*Math.exp(-(((t-.79)/.14)**2)));
      return [627+u*rx,cy+v*ry,z+raised,627+u*rx,cy+v*ry];
    },false,true);
    for(const x of bars) {
      const height=ry*Math.sqrt(.68**2-((x-627)/rx)**2), face=z+.52*depth;
      loft(part,"steel",[[cy-height,x-w,x+w,w,face],[cy+height,x-w,x+w,w,face]],
        {patch:[x-w*.72,cy-height*.7,x+w*.72,cy+height*.7],segments:5});
    }
    grid(part,"steel",64,11,(s,t)=>{
      const a=s*2*Math.PI, r=1-.06*t+.042*Math.cos(5*Math.PI*t);
      return [627+r*rx*Math.cos(a),cy+r*ry*Math.sin(a),z+depth*.52-t*rx*.95,
        210+127*s,305+t*63];
    },false,true);
  }
  furnace(head,283,91,88,121,52,[583,609,637,663],7);
  furnace(body,737,226,222,326,119,[538,598,657,717],11.7);
  for(const mirror of [false,true]) {
    loft(head,"steel",[[163,516,527,8,2],[199,499,540,36,23],[248,495,554,48,31],
      [302,519,569,54,49],[331,544,572,26,71]],{mirror,reverse:[503,210,535,265]});
    const arm=c.sleeve(mirror?982:272,344,0,.048);
    loft(arm,"steel",[[188,254,301,43],[204,208,345,93],[251,160,397,143],
      [287,130,422,161],[348,105,428,173],[429,114,411,164],[477,134,321,121],
      [498,201,282,102]],{mirror,back:[622,182,766,413],segments:24,refine:2});
    for(const [x,y,base,h] of [[159,111,190,218],[227,99,247,193],[298,101,328,192]]) {
      loft(arm,"steel",[[y,x-1,x+1,1,7],[h,base-26,base+24,24,17],[h+19,base-32,base+27,33,20],
        [h+55,base-14,base+22,22,17]],
        {mirror,segments:5});
    }
    loft(arm,"skin",[[431,185,304,87],[503,142,277,99],[568,113,258,94,5],
      [649,80,209,71,41]],{mirror,back:[651,403,738,480]});
    loft(arm,"steel",[[532,109,164,45,19],[607,61,198,103,27],[649,47,238,113,38],
      [808,33,198,91,73],[884,27,178,78,97],[949,31,168,75,111]],{mirror,back:[664,493,750,743,17]});
    for(const [x,y,r,z] of [[145,614,92,32],[130,704,95,58],[112,791,88,73],[102,871,82,94]]) {
      loft(arm,"steel",[[y,x-r,x+r,r+13,z],[y+12,x-r-6,x+r+3,r+19,z+3],
        [y+37,x-r-9,x+r,r+19,z+7],[y+43,x-r-4,x+r-4,r+12,z+8]],{mirror,reverse:copper});
    }
    hand(c,arm,mirror,102,903,123,1.27,[69,937,128,1008],"steel");
    loft(body,"light",[[91,420,480,34,-172],[104,390,511,60,-172],[149,399,501,53,-172],
      [336,397,505,55,-172]],{mirror,back:[527,102,611,315]});
    loft(body,"steel",[[92,394,512,66,-172],[135,385,517,68,-172]],{mirror,back:[521,111,615,148]});
    loft(body,"steel",[[288,385,517,69,-172],[337,383,519,68,-172],[353,404,498,49,-172]],
      {mirror,patch:copper,back:[524,276,620,333]});
    curl(body,"steel",copper,36,32,[[449,326,-179],[450,411,-185],[483,442,-186],[523,447,-189]],mirror);
    curl(body,"steel",copper,39,29,[[360,735,-142],[401,741,-254],[492,730,-305],[536,646,-303]],mirror);
    curl(body,"steel",iron,47,38,[[336,841,-143],[374,821,-266],[450,840,-280],[484,930,-302]],mirror);
    c.sweep(body,"light",[
      [562,304,326,38],[521,338,339,52],[495,363,342,58],[481,374,343,46],
      [403,450,318,44],[352,524,278,44],[345,536,267,52],[329,557,242,51],
      [324,574,226,40],[300,627,194,41],[295,645,189,48],[290,666,183,42],[270,755,166,35],
    ],mirror);
    c.sweep(body,"steel",[
      [269,734,165,33],[301,759,243,48],[341,786,288,39],[382,830,302,39],
      [400,880,309,41],[405,905,312,51],[409,934,309,44],[410,958,295,51],[413,1001,237,42],
    ],mirror);
  }
}
