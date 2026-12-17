import type { Costume } from "./costume";
import { down, type Metalwork, type Point } from "./metalwork";

// Shared by the shoe geometry and the contact shadows on the paving.
export const footAngles=[.747,1.64,2.53].flatMap(a=>[a,-a]);
export const footReach=1364;

/** Each leg has two pinned links under the knee, a high armoured hood
 * and a pointed shoe. The six shoes share the same contact plane. */
function leg(c:Costume,m:Metalwork,a:number) {
  const part=c.root, {lathe,plate,strut,join,tube,stud}=m;
  const dx=Math.sin(a),dz=Math.cos(a);
  const out:Point=[dx,0,dz],across:Point=[dz,0,-dx];
  const at=(d:number,y:number,u=0):Point=>[dx*d+dz*u,y,dz*d-dx*u];
  const pin=(d:number,y:number,r:number)=>{
    const centre=at(d,y);
    lathe(part,"hide",centre,across,[[-155,0],[-155,r],[-117,r+13],[117,r+13],[155,r],[155,0]]);
    for(const s of [-1,1]) {
      const axle=at(0,0,s);
      lathe(part,"steel",centre,axle,[[104,r+3],[117,r+16],[150,r+10],[164,r-4],[164,0]],16);
      lathe(part,"nickel",centre,axle,[[153,r*.61],[168,r*.63],[173,r*.54],[173,0]],12);
      lathe(part,"hide",centre,axle,[[164,r*.57],[178,r*.5],[180,0]],12);
      lathe(part,"steel",centre,axle,[[175,r*.32],[184,r*.33],[190,r*.245],[190,0]],6);
    }
  };

  // Triangulated linkage. The gap below the hip lets the rear pair read
  // through the chassis when seen from ground level.
  strut(part,"steel",at(295,1293),at(663,1425),137,126);
  strut(part,"hide",at(639,1440),at(1015,1146),145,173);
  for(const s of [-1,1]) {
    const plane=(d:number,h:number)=>at(d,h,s*105);
    const panel=[plane(395,1217),plane(681,1280),plane(964,1022),plane(1043,1236),plane(699,1539),plane(532,1490)];
    plate(part,"steel",panel,at(0,0,s*38));
    strut(part,"nickel",at(481,1423,130*s),at(694,1500,130*s),24);
    strut(part,"steel",at(472,1408,130*s),at(605,1463,130*s),42);
    strut(part,"steel",at(625,1480,136*s),at(990,1167,136*s),38,27);
  }
  pin(467,1316,102);
  pin(677,1417,119);
  pin(942,1179,128);
  pin(1132,1396,113);

  // Exposed hydraulic pistons either side of the shank.
  strut(part,"hide",at(1033,1164),at(1276,1630),155,89);
  for(const s of [-1,1]) {
    strut(part,"nickel",at(1086,1276,s*109),at(1287,1667,s*89),27,21);
    strut(part,"steel",at(1086,1276,s*109),at(1200,1488,s*99),51,42);
    strut(part,"bronze",at(1170,1431,s*101),at(1193,1479,s*100),48);
  }
  const cuff=at(1123,1320);
  lathe(part,"steel",cuff,[dx*.37,1,dz*.37],
    [[-139,146],[-97,178],[-73,181],[-46,157],[88,156],[107,162],[133,162],[157,139]],12);

  // A green return line loops over the inside of the knee and enters
  // the piston socket. Its path is visible past the rim in profile.
  tube(part,"hide",46,42,at(459,1201,-85),at(615,1070,-138),at(800,1080,-146),at(974,1241,-135));
  tube(part,"chem",16,18,at(905,1269,-90),at(868,1317,-181),at(779,1235,-202),at(769,1009,-131),
    at(832,923,0),at(803,1007,144),at(844,1211,184),at(975,1274,104));
  for(const s of [-1,1]) {
    const p=s===1 ? at(927,1267,146) : at(858,1309,-163);
    lathe(part,"steel",p,at(-1,-.38,s*.39),[[-91,42],[2,39],[27,32],[41,19]],9);
  }

  // Hollow, ridged bronze shell. Transverse stations carry separate
  // bevels at the rim and a raised triangular crest on the upper surface.
  const stations=[
    [795,1088,136,68],[829,993,172,137],[893,918,210,210],[1002,898,248,255],
    [1112,927,259,249],[1212,996,233,193],[1262,1077,190,135],[1269,1112,175,97],
  ];
  const shell=stations.map(([d,y,r,h])=>[
    at(d,y+h,-r*.91),at(d,y+h*.63,-r),at(d,y+h*.28,-r*.79),at(d,y+17,-r*.31),
    at(d,y,0),at(d,y+17,r*.31),at(d,y+h*.28,r*.79),at(d,y+h*.63,r),at(d,y+h,r*.91),
  ]);
  join(part,"bronze",shell);
  const edges=(index:number)=>shell.map(row=>row[index]);
  for(const s of [-1,1]) {
    tube(part,"steel",21,16,...edges(s===1?8:0));
    tube(part,"bronze",13,9,...edges(s===1?7:1));
    stud(part,at(1109,1074,257*s),at(0,0,s),15);
    stud(part,at(1210,1117,233*s),at(0,0,s),13);
  }
  plate(part,"bronze",shell[0],at(-21,0));
  plate(part,"bronze",shell.at(-1)!,at(18,0));
  plate(part,"steel",[at(1284,1146,-123),at(1284,1116),at(1284,1146,123),at(1284,1226,123),
    at(1284,1261),at(1284,1226,-123)],at(19,0));
  for(let i=-2;i<=2;i++) {
    const y=1143+Math.abs(i)*10;
    strut(part,"hide",at(1305,y,38*i),at(1305,1244-Math.abs(i)*13,38*i),10,9,6);
  }
  plate(part,"bronze",[at(865,954,-121),at(852,923),at(865,954,121),at(1005,932,111),
    at(1190,988),at(1005,932,-111)],at(9,-48));
  for(const s of [-1,1]) {
    tube(part,"nickel",9,4,at(880,909,s*104),at(982,886,s*101),at(1177,938));
  }
  stud(part,at(949,883),[0,-1,0],18);

  // Angular, tapered shoe with the original engraved boot insert under
  // a folded toe plate. Each plate has a ridgeline and four recessed pins.
  const shin=[[1415,1180,120],[1494,1233,146],[1647,1291,113],[1773,1348,79],[1825,footReach,58]];
  c.loft(part,"steel",shin.map(([y,d,r])=>[y,c.axis+dx*d-r,c.axis+dx*d+r,r,dz*d]),
    {segments:12,refine:2,project:(p,u,v)=>{
      const side=dz*u-dx*v;
      return [220+56*side,310+(p.y-1400)*.13,[128+99*side,669+311*(p.y-1415)/410,1,"boot"]];
    }});
  for(const s of [-1,1]) {
    const side=(d:number,h:number,u:number)=>at(d,h,s*u);
    const border=[side(1355,1466,0),side(1327,1418,142),side(1250,1519,155),side(1345,1727,101),
      side(1435,1811,48),side(1454,1806,0)];
    plate(part,"bronze",border,side(49,-7,14),.12);
    tube(part,"nickel",11,8,side(1389,1459,0),side(1371,1436,127),side(1340,1456,161));
    for(const h of [1491,1616,1723]) stud(part,side(1396+(h-1491)*.27,h,58),out,10);
    plate(part,"steel",[side(1165,1526,114),side(1260,1490,142),side(1350,1713,96),
      side(1302,1810,63),side(1274,1663,111)],side(4,0,29));
  }
}

export function undercarriage(c:Costume,m:Metalwork) {
  const {root}=c;
  m.lathe(root,"hide",[0,0,0],down,[[982,350],[1071,428],[1273,424],[1370,351],[1422,227],[1422,0]],24);
  for(const [h,r] of [[1098,431],[1267,432],[1351,362]]) {
    m.lathe(root,"steel",[0,h,0],down,[[-27,r-11],[-16,r+17],[9,r+17],[27,r-13]],24);
  }
  for(const angle of footAngles) leg(c,m,angle);
}
