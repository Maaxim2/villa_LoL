import { capitals, type Capital } from "../../lib/geography";
import { squares, summit } from "./trail";

// Choose a level above the shipping lane once, then grade both banks to
// the same deck the renderer, stairs and fast travel use.
type Bridge = readonly [x:number, z:number, endX:number, endZ:number, spans:number, deck:number];
export const bridges = {
  demacia: [363,692,588,604,5,61],
  piltover: [885,573,1126,532,5,58],
  targon: [989,281,1149,247,4,46],
  industrial: [1461,681,1710,681,6,50],
  fjord: [771,1022,813,1131,3,42],
} as const satisfies Record<string,Bridge>;

// Each arcade sits on its own step, clear of the stream to the east.
export const refuges = [
  {dx:-98, dz:54, level:71, rise:23},
  {dx:-41, dz:-4, level:86, rise:24},
  {dx:39, dz:-40, level:102, rise:27, principal:true},
];

// Each group faces its own street. The offsets are local to the square,
// which stays open for travellers, encounter markers and the camera.
type Plot = [across: number, along: number, size: number];
type Quarter = { region: Capital; x: number; z: number; angle: number; plots: Plot[] };
const quarters: Quarter[] = [
  // The old wharves, the smugglers' tavern and the lighthouse fishing coves.
  {region:"bilgewater",...squares.quais,angle:-.13,plots:[[-49,-17,13],[-20,-25,10],[14,-30,14],[47,-17,12],[-40,18,11],[37,15,12]]},
  {region:"bilgewater",x:12,z:757,angle:.4,plots:[[-23,-10,13],[13,-24,16],[44,-20,10]]},
  {region:"bilgewater",...squares.taverne,angle:-.48,plots:[[-35,-21,10],[-5,-28,13],[26,-20,11],[38,16,9]]},
  // The lantern temple by the twin falls and two villages in the valleys.
  {region:"ionia",x:335,z:371,angle:.34,plots:[[-53,-3,11],[-28,-16,9],[31,-19,10],[-42,33,12]]},
  {region:"ionia",x:-355,z:76,angle:-.57,plots:[[-31,-8,10],[4,-26,14],[38,-14,10]]},
  {region:"ionia",...squares.temple,angle:.41,plots:[[-30,-14,11],[1,-28,11],[30,-24,9],[42,6,9]]},
  // Watch towers on the salt road, then farms beyond the southern pass.
  {region:"demacia",x:906,z:460,angle:.5,plots:[[-23,-5,9],[24,-9,10]]},
  {region:"demacia",x:740,z:919,angle:-.29,plots:[[-33,3,11],[-22,-26,9],[22,-6,9],[32,24,10]]},
  {region:"demacia",x:925,z:1520,angle:.08,plots:[[-43,-12,9],[-10,-24,14],[17,-20,9],[41,-9,10]]},
  {region:"demacia",...squares.remparts,angle:0,plots:[[-42,-17,11],[42,-17,11],[-64,8,8],[64,8,8]]},
  // The arena, the eastern foundries and the road to the craters.
  {region:"noxus",...squares.arene,angle:.25,plots:[[-40,-26,10],[0,-38,12],[39,-20,10],[-37,9,9],[38,16,11]]},
  {region:"noxus",x:788,z:222,angle:-.2,plots:[[-41,-8,14],[-16,-24,11],[15,-21,12],[42,-12,10]]},
  {region:"noxus",x:747,z:-399,angle:-.53,plots:[[-38,-16,10],[-5,-18,14],[31,-21,12]]},
  // Piltover's shipyard, clockmakers' colony and offshore workshop.
  {region:"piltover",x:1463,z:615,angle:-.11,plots:[[-38,-14,13],[-10,-27,9],[22,-19,12],[40,4,10]]},
  {region:"piltover",x:1569,z:942,angle:.39,plots:[[-43,-12,11],[-10,-24,14],[21,-19,10],[39,13,9]]},
  {region:"piltover",x:1524,z:1242,angle:-.35,plots:[[-54,1,11],[-30,-23,10],[4,-33,14],[35,-26,11],[48,7,9]]},
  {region:"piltover",...squares.atelier,angle:.14,plots:[[-23,-8,9],[1,-18,11],[27,-5,9]]},
  // A line of refuges from the lower snowline to the pilgrim village.
  {region:"targon",x:1319,z:190,angle:-.11,plots:[[-46,4,11],[-21,-15,9],[12,-20,13],[39,-9,10]]},
  {region:"targon",x:1987,z:116,angle:.55,plots:[[-24,-10,9],[4,-23,12],[27,-13,9]]},
  {region:"targon",...squares.sanctuaire,angle:-.32,plots:[[-24,-11,11],[5,-20,9],[26,-8,8]]},
];

const villages = quarters.map(({region,x,z,angle,plots}) => ({
  x,z, houses:plots.map(([dx,dz,size]) => ({
    region, size,
    x:x+dx*Math.cos(angle)+dz*Math.sin(angle),
    z:z+dz*Math.cos(angle)-dx*Math.sin(angle),
    yaw:angle+Math.atan2(-dx,-dz)*.78,
  })),
}));
export const houses = villages.flatMap(q=>q.houses);

type Point = [x: number, z: number];
// The bends skirt the footprints, bridge parapets and steep banks.
export const roads: Point[][] = [
  // Bilgewater · the two quays and the lighthouse road
  [[-150,823],[-144,820],[-121,804],[-114,802],[-91,802],[-40,804],[8,764],[12,757],[36,780],[116,784],
    [200,772],[225,740],[240,768],[252,776],[274,779],[326,729],[363,692]],
  [[274,779],[274,859]],
  [[-236,836],[-288,872],[-400,976],[-404,1000],[-324,1112],[-340,1160],[-340,1176],[-304,1202],
    [-236,1228],[-179,1236]],
  // Ionia · lantern valley, then the northern passes
  [[-227,310],[-120,316],[-8,328],[12,312],[132,336],[180,320],[304,348],[335,371],[376,390]],
  [[-227,310],[-215,349]],
  [[-227,310],[-240,324],[-272,296],[-304,164],[-344,120],[-356,108],[-355,76]],
  [[-356,108],[-332,112],[-296,92],[-276,64],[-276,32],[-296,0],[-297,-18],[-272,-44],[-216,-52],[-168,-100],
    [-160,-128],[-156,-188],[-170,-201]],
  [[-156,-172],[-100,-136],[-68,-167]],
  // Demacia · both banks of the fjord
  [[728,620],[824,544],[864,528],[863,509],[858,493],[862,471],[868,452],[884,448],[906,460]],
  [[885,573],[816,596],[728,620],[740,648],[728,736],[720,768],[732,812],[748,876],[740,919],[744,976],
    [772,996],[771,1022]],
  [[813,1131],[800,1164],[775,1193],[768,1204],[760,1248],[732,1284],[736,1340],[732,1356],[708,1372],
    [620,1376],[596,1396],[579,1405]],
  [[775,1193],[792,1176],[872,1120],[916,1128],[931,1140],[963,1146],[1028,1152],[1068,1192],[1076,1212],
    [1085,1217],[1148,1284],[1164,1312],[1152,1352],[1156,1380],[1128,1420],[1116,1440],[1084,1448],
    [1048,1444],[992,1464],[972,1484],[984,1512],[964,1524],[925,1520]],
  // Noxus · the arena and the ash pass
  [[529,-114],[518,-57],[536,-72],[593,-84],[640,-28],[680,16],[736,16],[760,12],[784,-8],[796,28],
    [784,76],[792,92],[828,104],[836,200],[848,224],[836,236],[812,232],[788,222]],
  [[812,232],[900,268],[932,268],[940,260],[944,244],[958,237],[969,263],[978,282],[989,281]],
  [[631,-142],[636,-152],[644,-204],[712,-260],[724,-328],[747,-399],[780,-368],[820,-376],[848,-388],
    [880,-392],[918,-413],[969,-430],[971,-456],[958,-456]],
  // Piltover · the shipyards and the clockmakers’ coast
  [[1184,548],[1322,532],[1356,596],[1428,616],[1463,615],[1452,672],[1461,681]],
  [[1769,717],[1776,716],[1843,797],[1820,832],[1836,870],[1788,888],[1672,896],[1644,916],[1626,916],
    [1569,942],[1536,976],[1504,976],[1468,1020],[1433,1044],[1428,1072],[1500,1160],[1516,1204],
    [1524,1242],[1544,1280],[1549,1306]],
  // Targon · follow the ridge up to the sanctuary
  [[1149,247],[1176,256],[1208,260],[1236,248],[1319,190],[1364,204],[1380,188],[1396,200],[1444,168],
    [1460,164],[1480,168],[1528,140],[1602,152],[1640,161],[1668,132],[1612,80],[1608,40],[1584,-16],
    [1652,-96],[1688,-108],[1679,-137]],
  [[1679,-137],[1668,-152],[1680,-172],[1716,-208],[1720,-220],[1776,-236],[1820,-254],[1822,-277],
    [1820,-308],[1823,-345],[1816,-348],[1820,-372],[1786,-403]],
  [[1820,-308],[1855,-304],[1855,-336]],
];

// One byte per terrain vertex. 1 reserves a footprint. Higher values
// describe the road surface, including its soft, irregular verge.
export function layStreets(height: Float32Array, width: number, cell: number, pad: number) {
  const streets = new Uint8Array(height.length);
  const index = (x:number,z:number) => Math.round((z+pad)/cell)*width+Math.round((x+pad)/cell);
  function visit(x:number,z:number,w:number,h:number,paint:(i:number,dx:number,dz:number)=>void) {
    for(let row=Math.ceil((z-h+pad)/cell);row*cell<=z+h+pad;row++)
      for(let col=Math.ceil((x-w+pad)/cell);col*cell<=x+w+pad;col++)
        paint(row*width+col,col*cell-pad-x,row*cell-pad-z);
  }
  function terrace(x:number,z:number,w:number,h:number,y:number,blend:number) {
    visit(x,z,w+blend,h+blend,(i,dx,dz)=>{
      const d=Math.hypot(Math.max(0,Math.abs(dx)-w*.68),Math.max(0,Math.abs(dz)-h*.68))-.32*Math.min(w,h);
      if(d<4) streets[i]=1;
      const verge=blend*(.8+.1*Math.sin((x+dx)/17)+.1*Math.cos((z+dz)/12));
      const t=Math.max(0,Math.min(1,d/verge));
      height[i]=y+(height[i]-y)*t*t*(3-2*t);
    });
  }
  const {bilgewater:b,ionia:i,demacia:d,noxus:n,piltover:p,targon:t}=capitals;
  terrace(b.x,b.z-6,139,82,33,39);
  terrace(i.x+22,i.z+6,103,63,57,38);
  terrace(i.x+20,i.z+70,32,31,57,27);
  terrace(d.x,d.z+8,112,97,54,38);
  terrace(d.x-67,d.z+110,26,38,54,46);
  terrace(n.x,n.z+17,102,87,56,48);
  terrace(n.x-19,n.z+95,34,41,56,39);
  // The eastern bank supports the lift. The two valleys open towards
  // the strait and the fjord beneath the centre arches.
  visit(1640,681,87,48,(k,dx,dz)=>{
    const r=Math.hypot(Math.max(0,Math.abs(dx)-39),dz);
    height[k]=Math.min(height[k],17+r*.91);
  });
  visit(1584,682,74,108,(k,dx,dz)=>{
    height[k]=Math.min(height[k],Math.hypot(dx,Math.max(0,-dz-13,dz-58))*1.12-28);
  });
  visit(789,1075,96,59,(k,dx,dz)=>{
    height[k]=Math.min(height[k],Math.hypot(Math.max(0,-dx-51,dx-16),dz)*1.27-19);
  });
  terrace(p.x,p.z,117,77,50,45);
  terrace(t.x-21,t.z+7,60,66,86,26);
  for(const {dx,dz,level} of refuges) terrace(t.x+dx,t.z+dz,43,20,level,21);
  terrace(summit.x,summit.z,24,24,height[index(summit.x,summit.z)],37);
  terrace(squares.remparts.x,squares.remparts.z,65,33,78,33);
  for(const q of villages) {
    const level=Math.max(15,height[index(q.x,q.z)]);
    terrace(q.x,q.z,26,18,level,17);
    for(const {x,z,size} of q.houses) {
      // Houses facing the same square step up the hill in small tiers.
      const rise=Math.max(0,Math.hypot(x-q.x,z-q.z)-size-14)*.3;
      const y=Math.min(level+rise,Math.max(level-rise,13,height[index(x,z)]));
      terrace(x,z,size+3,size+3,y,14);
    }
  }
  for(const [x,z,u,v,,deck] of Object.values(bridges)) {
    const length=Math.hypot(u-x,v-z);
    for(const sign of [-1,1]) {
      const startX=sign===1 ? x : u, startZ=sign===1 ? z : v;
      visit(startX,startZ,48,48,(k,dx,dz)=>{
        const along=sign*(dx*(u-x)+dz*(v-z))/length;
        const side=Math.abs(dx*(v-z)-dz*(u-x))/length;
        const d=Math.hypot(Math.max(0,side-8),Math.max(0,along-4,-along-12));
        const t=Math.min(1,d/30);
        height[k]+=(deck-.3-height[k])*(1-t*t*(3-2*t));
        if(side<11 && Math.abs(along)<36) streets[k]=side<6 ? 200 : 1;
      });
    }
  }
  // Survey the path at terrain resolution. Smooth the profile along the
  // road so a bend follows the ridge instead of climbing every rock.
  const cuttings=new Map<number,{distance:number; level:number; weight:number}>();
  for(const road of roads) {
    const path:{x:number; z:number; y:number; fixed:boolean}[]=[];
    for(let j=1;j<road.length;j++) {
      const [x,z]=road[j-1], dx=road[j][0]-x, dz=road[j][1]-z;
      const n=Math.ceil(Math.hypot(dx,dz)/cell);
      for(let m=j===1?0:1;m<=n;m++) {
        const u=x+dx*m/n,v=z+dz*m/n;
        const k=index(u,v);
        path.push({x:u,z:v,y:height[k],fixed:!!streets[k]});
      }
    }
    for(const direction of [1,-1]) {
      const first=direction===1 ? 0 : path.length-1;
      for(let j=first+direction;path[j];j+=direction) {
        if (path[j].fixed) continue;
        const previous=path[j-direction].y;
        path[j].y=previous+Math.max(-cell*.83,Math.min(cell*.83,(path[j].y-previous)*.2));
      }
    }
    // Blend nearby samples so bends have a continuous surface. At a
    // narrow isthmus, carry just the centre of the trail over tidal gaps.
    for(const {x,z,y} of path) {
      visit(x,z,16,16,(k,u,v)=>{
        const distance=Math.hypot(u,v);
        if(distance>=16 || (height[k]<3 && distance>6)) return;
        const weight=(16-distance)**2;
        const c=cuttings.get(k);
        if(c) {
          c.distance=Math.min(c.distance,distance);
          c.level+=y*weight;
          c.weight+=weight;
        } else cuttings.set(k,{distance,level:y*weight,weight});
      });
    }
  }
  for(const [k,{distance,level,weight}] of cuttings) {
    // Foundation and bridge heights take precedence over the paving.
    if(!streets[k]) {
      const mix=Math.min(1,(16-distance)/10);
      height[k]+=Math.max(-46,Math.min(46,level/weight-height[k]))*mix*mix*(3-2*mix);
    }
    const verge=9+Math.cos((k%width+Math.floor(k/width))*cell*.19);
    streets[k]=Math.max(streets[k],Math.min(255,(verge-distance)*45));
  }
  return streets;
}
