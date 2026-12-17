import { CubicInterpolant, MathUtils } from "three";
import type { Costume, Row } from "./costume";
import { face } from "./portrait";
import { front, metalwork, shift, type Metalwork, type Point } from "./metalwork";
import { undercarriage } from "./undercarriage";

function cuirass(c:Costume,m:Metalwork) {
  const {body,axis}=c;
  const {loft,plate,lathe,strut,stud,tube}=m;
  // A recessed grinder is only visible through the gaps between the
  // stationary, vertical teeth. The plates below it move with the torso.
  loft(body,"hide",[[455,-284,284,251],[555,-328,328,301],[817,-330,330,319],[910,-371,371,319]]);
  const grinder=c.pivot(body,axis,656,242);
  grinder.node.name="grinder";
  c.gestures.push((t,talking)=>{ grinder.node.rotation.z=.035*Math.sin(t*2.2)+(talking ? .19 : 0); });
  lathe(grinder.parts,"steel",[0,656,240],front,[[0,185],[49,182],[68,149],[68,0]],22);
  for(let i=0;i<16;i++) {
    const a=2*Math.PI*i/16;
    const tooth=(r:number,h:number):Point=>[r*Math.sin(a),656+r*Math.cos(a),h];
    strut(grinder.parts,"bronze",tooth(64,306),tooth(156,296),11,19,6);
  }
  for(let i=-6;i<=6;i++) {
    const a=i*.194,x=Math.sin(a),z=Math.cos(a);
    const top=526+49*x*x, bottom=836-46*x*x;
    const bar=(h:number,r:number):Point=>[r*x,h,r*z];
    strut(body,"steel",bar(top,322),bar(bottom,352),26,29,8);
    strut(body,"nickel",bar(top,344),bar(bottom,372),16,21,8);
  }
  // Wrap the belly with an angular skirt. Both front leaves of the
  // armour meet on a reinforced, pointed keel, below the curved grille.
  loft(body,"bronze",[[725,-338,338,303],[848,-413,413,379],
    [979,-433,433,397],[1137,-390,390,386],[1230,-311,311,314]],18);
  for(const s of [-1,1]) {
    const at=(x:number,y:number,z:number):Point=>[x*s,y,z];
    const border=[at(12,795,419),at(161,765,390),at(324,692,269),at(387,811,269),
      at(410,1006,251),at(321,1124,336),at(15,1203,450)];
    plate(body,"bronze",border,at(27,-5,49),.092);
    plate(body,"bronze",[at(327,698,255),at(391,703,32),at(439,906,7),
      at(417,1043,40),at(340,1111,313),at(404,988,251)],at(34,0,9),.16);
    tube(body,"bronze",28,25,at(0,787,440),at(160,753,413),at(331,677,284),at(392,694,55));
    tube(body,"nickel",9,6,at(0,771,450),at(160,735,423),at(333,665,297));
    tube(body,"steel",23,16,at(8,1194,474),at(252,1146,409),at(337,1112,355),at(426,1028,222));
    const badge=(x:number,y:number,h=0)=>at(x,y,476-.29*x+(y-820)*.084+h);
    const rhombus=[badge(170,827),badge(241,933),badge(176,1061),badge(111,946)];
    plate(body,"hide",rhombus,at(6,0,14));
    const t=badge(175,849,22),u=badge(178,1036,22), ridge=badge(168,936,74);
    for(const dir of [-1,1]) {
      const edge=badge(175+dir*52,938,22);
      plate(body,"bronze",[t,edge,ridge],at(2,0,7));
      plate(body,"bronze",[u,edge,ridge],at(2,0,7));
    }
    for(const [x,y,z] of [[73,854,463],[82,1110,481],[313,812,366],[335,1028,363]]) {
      stud(body,at(x,y,z),at(.37,0,1),17);
    }
    plate(body,"nickel",[at(0,792,457),at(30,796,455),at(24,1182,501),at(0,1221,518)],at(4,0,15));
  }
  plate(body,"bronze",[[-106,1169,496],[0,1203,515],[106,1169,496],[79,1256,466],
    [0,1325,413],[-79,1256,466]],[0,4,36]);
  plate(body,"nickel",[[-22,1200,546],[0,1192,553],[22,1200,546],[0,1329,457]],[0,0,18]);
}

function harness(c:Costume,m:Metalwork) {
  const {body}=c;
  const {loft,tube,plate,strut,stud}=m;
  // A high, folded gorget and the asymmetric leather shoulder harness.
  loft(body,"pallor",[[89,-81,77,69,166],[167,-117,143,89,143],[242,-123,321,108,58],
    [336,-121,316,113,37],[418,-135,218,122,17],[487,-106,189,87,10]]);
  loft(body,"hide",[[53,-73,79,71,-9],[73,-119,130,128,1],[148,-181,199,193,23],
    [230,-272,232,228,13],[285,-329,221,228,27],[381,-320,227,247,20],
    [478,-305,254,276,12],[513,-264,271,280,17],[556,-285,286,267,16]],23);
  for(let i=0;i<4;i++) {
    const y=86+i*32;
    tube(body,"hide",23,20,[-212,y+75,121],[-122,y+77,223],[22,y+101,250],
      [145,y+43,188],[177+i*13,y+15,63],[116+i*14,y-4,-75]);
  }
  tube(body,"hide",33,29,[149,126,108],[205,197,135],[241,269,121],
    [239,354,141],[215,417,193],[169,484,238]);
  tube(body,"steel",7,11,[169,139,112],[224,197,144],[263,267,125],
    [262,357,146],[231,432,206],[193,483,243]);
  for(const s of [-1,1]) {
    tube(body,"steel",21,15,[-s*12,527,337],[s*156,536,306],[s*273,564,223],[s*329,612,31]);
    tube(body,"hide",37,33,[-s*13,496,313],[s*173,513,270],[s*269,539,197],[s*322,597,45]);
  }
  // Broad bandolier on the gun side with individual rectangular links.
  const belt=(u:number,t:number):Point=>[-306+99*t+u*78,138+291*t+u*8,117+206*t-80*(t-.55)**2];
  plate(body,"hide",[belt(-1,0),belt(1,0),belt(1,1),belt(-1,1)],[0,0,19]);
  for(let i=0;i<7;i++) {
    const t=i/7,b=(i+.87)/7;
    const at=(u:number,v:number)=>shift(belt(u,v),front,17);
    plate(body,i===1 || i===5?"bronze":"steel",[at(-.77,t),at(.77,t),at(.77,b),at(-.77,b)],[0,-5,24]);
    for(const s of [-1,1]) stud(body,shift(at(.56*s,(t+b)/2),front,24),front,6);
  }
  for(const s of [-1,1]) {
    strut(body,"bronze",belt(.98*s,0),belt(.98*s,1),15,17,7);
    for(const t of [.1,.91]) stud(body,shift(belt(.93*s,t),front,9),front,11);
  }
}

function exhaust(c:Costume,m:Metalwork) {
  const {body,axis}=c;
  const {tube,plate,strut,stud,lathe}=m;
  // Follow the engraved vents on the back of the source model. The
  // blades sit inside a stepped rim with a cap over the central shaft.
  c.loft(body,"steel",[[154,axis-111,axis+111,78,-105],[273,axis-198,axis+198,116,-152],
    [496,axis-244,axis+244,136,-196],[702,axis-231,axis+231,139,-204],
    [961,axis-286,axis+286,141,-248],[1113,axis-260,axis+260,121,-267]],
    {patch:[205,251,326,321],back:[241,181,607,843],segments:26,refine:3});
  const rear:Point=[0,0,-1], hub:Point=[0,575,-325];
  for(const [y,z,w] of [[218,-234,67],[294,-286,78],[373,-310,93],
    [756,-352,101],[839,-377,107],[922,-396,115],[1005,-396,112]]) {
    plate(body,"steel",[[-w,y-41,z],[w,y-41,z],[w*.88,y+33,z-14],[0,y+54,z-25],
      [-w*.88,y+33,z-14]],[0,2,-31]);
    for(const s of [-1,1]) stud(body,[s*(w-22),y-6,z-40],rear,11);
  }
  lathe(body,"steel",hub,rear,[[-93,159],[-16,186],[32,183],[52,165],[52,131],[19,121]],18);
  lathe(body,"bronze",hub,rear,[[26,185],[42,180],[58,159],[58,141],[49,134]],18);
  lathe(body,"hide",hub,rear,[[7,143],[27,141],[27,0]],18);
  for(let i=0;i<12;i++) {
    const a=2*Math.PI*i/12;
    const radial=(r:number,angle:number,z:number):Point=>[r*Math.sin(a+angle),575+r*Math.cos(a+angle),-325-z];
    strut(body,"chem",radial(49,0,29),radial(128,0,29),7,12,6);
    plate(body,"steel",[radial(41,.1,41),radial(135,.15,36),radial(135,.43,32),radial(51,.33,39)],
      [0,0,-15]);
    if(i%2===0) stud(body,radial(155,0,57),rear,12);
  }
  lathe(body,"nickel",hub,rear,[[22,43],[46,51],[65,39],[65,0]],12);
  lathe(body,"steel",hub,rear,[[58,28],[78,27],[82,21],[82,0]],8);
  for(const s of [-1,1]) {
    tube(body,"steel",48,41,[s*211,342,-68],[s*310,531,-153],[s*313,765,-241],[s*215,867,-322]);
    tube(body,"bronze",38,39,[s*243,838,-298],[s*322,858,-296],[s*351,963,-226],[s*259,1065,-284]);
    const upper:Point=[s*157,367,-276], lower:Point=[s*169,806,-321];
    tube(body,"chem",14,16,upper,[s*188,404,-336],[s*234,512,-348],
      [s*229,658,-364],[s*193,767,-371],lower);
    for(const joint of [upper,lower]) {
      lathe(body,"steel",joint,rear,[[-68,56],[8,56],[27,42],[31,22],[31,0]],12);
      lathe(body,"bronze",joint,rear,[[9,57],[19,56],[24,49]],12);
    }
  }
}

function respirator(c:Costume,m:Metalwork) {
  const {head,body,gestures}=c;
  const {tube,stud,plate,lathe}=m;
  face(c,[
    [27,625,629,4],[33,591,663,35],[49,568,686,63],[76,545,709,89],
    [114,532,722,101],[146,530,724,106],[162,531,723,108],[198,541,713,106],
    [228,552,702,89,6],[277,568,686,74,16],[302,614,640,15,44],
  ],43,251,205,true,[366,53,478,188]);
  const neck=head.parent!;
  neck.name="respirator";
  neck.position.z=.19;
  neck.position.y+=.045;
  neck.scale.set(.89,.926,.91);
  neck.rotation.x=-.082;
  gestures.push(()=>{
    neck.rotation.y*=.53;
    neck.rotation.x=neck.rotation.x*.74-.082;
    neck.rotation.z*=.65;
  });
  const mask:Row[]=[[186,-19,19,21,111],[201,-63,63,38,103],[223,-83,83,56,86],
    [259,-69,69,55,96],[292,-52,52,48,94],[310,-32,32,29,79]];
  m.loft(head,"hide",mask);
  for(const s of [-1,1]) {
    const at=(x:number,y:number,z:number):Point=>[s*x,y,z];
    // Eyelids, brows and a tight cheek guard, with no round face lamp.
    tube(head,"hide",3,6,at(18,161,111),at(44,158,96),at(68,151,79));
    lathe(head,"chem",at(43,165,86),front,[[0,4.4],[5,4.6],[7,2],[8,0]],10);
    tube(head,"steel",13,18,at(92,154,6),at(93,189,49),at(76,217,97),at(39,225,137));
    plate(head,"steel",[at(0,187,139),at(78,211,107),at(92,191,65),
      at(77,263,82),at(41,287,145),at(0,255,162)],at(5,1,16));
    stud(head,at(64,230,141),front,9);
    lathe(head,"steel",at(83,211,52),at(1,0,0),[[0,38],[20,35],[28,29],[28,0]],12);
    stud(head,at(110,211,52),at(1,0,0),15);
  }
  lathe(head,"hide",[0,250,138],[0,.58,1],[[-14,54],[18,68],[44,63],[46,0]],10);
  // Three independent lines come out of the jaw and cross the chest
  // together before feeding into the port under the bare arm.
  const coupling:Point=[367,633,193], socket:Point=[-.36,-.23,1];
  lathe(body,"steel",coupling,socket,[[-98,77],[-42,85],[-11,94],[34,94],[44,81],[44,0]],12);
  lathe(body,"bronze",coupling,socket,[[2,95],[18,96],[28,86]],12);
  lathe(body,"hide",coupling,socket,[[35,65],[54,69],[61,60],[61,0]],12);
  for(const i of [-1,0,1]) {
    const off=i*32;
    tube(body,"chem",14.7,14.4,[off,208,341],[off+1,250,366],[off+23,335,378-i*8],
      [104+off,437-i*17,371-i*9],[221+off*.62,527-i*27,345-i*9],
      [312+i*8,603-i*29,282-i*7],[359+i*3,629-i*29,225-i*7]);
    lathe(head,"steel",[36*i,272,159],[0,1,.49],[[-11,19],[15,20],[23,21],[34,19],[35,14]],12);
    lathe(head,"nickel",[36*i,272,159],[0,1,.49],[[24,21],[28,21],[31,19]],12);
    lathe(body,"steel",[346+i*4,621-i*29,241-i*7],[-.81,-.43,1],
      [[-18,20],[14,20],[28,18],[31,14]],10);
  }
  // Only the three front lines follow the mask. Their far ends and the
  // two rear lines in the same batch stay fixed to the chassis.
  m.flex(body,"chem",neck,p=>p.z>0 ? MathUtils.smoothstep(p.y,1.26,1.575) : 0);
}

function bareArm(c:Costume,m:Metalwork) {
  const arm=c.sleeve(c.axis+315,256,15,.082);
  arm.parent!.name="bare-arm";
  arm.parent!.position.x+=.028;
  arm.parent!.scale.set(1,.874,.82);
  // A single continuous volume from the deltoid through the elbow to
  // the metacarpals. The wrist turns inwards as the forearm comes forward.
  const profile:Row[]=[
    [160,251,282,13,38],[166,219,342,59,38],[191,184,409,93,38],
    [226,177,451,119,38],[271,179,478,127,41],[305,202,487,120,51],
    [340,257,506,114,58],[368,290,541,127,67],[403,323,585,147,77],
    [441,363,623,139,88],[470,418,652,116,94],[497,468,671,96,116],
    [528,479,690,120,158],[569,463,697,157,211],[614,467,664,151,272],
    [658,475,643,132,331],[699,479,616,102,378],[734,472,596,82,415],
    [765,468,588,72,448],[788,459,586,73,472],[819,444,583,85,494],
    [849,442,568,86,515],[872,447,548,76,523],[885,467,522,52,527],
  ];
  const contour=new CubicInterpolant(profile.map(row=>row[0]),profile.flatMap(row=>row.slice(1)),4);
  const rings:Row[]=Array.from({length:64},(_,i)=>{
    const y=160+725*i/63;
    const [l,r,d,z]=contour.evaluate(y);
    return [y,c.axis+l,c.axis+r,d,z];
  });
  c.loft(arm,"pallor",rings,{
    segments:24,project:(p,u,v)=>[635+97*u+17*v,451+51*Math.sin(p.y*.022+u*.44)],
    shape:(p,u,v)=>{
      const bump=(x:number,y:number)=>Math.exp(-x*x-y*y)*Math.max(0,v);
      // The biceps and the two tendons at the wrist are sculpted into
      // the surface, so there is no seam where the elbow folds.
      p.z+=42*bump((u-.21)/.62,(p.y-263)/69)-27*bump((u+.12)/.56,(p.y-336)/29);
      p.z+=46*bump((u+.24)/.54,(p.y-399)/73)-15*bump((u+.12)/.58,(p.y-485)/29);
      p.z+=31*bump((u-.38)/.43,(p.y-563)/89)+13*bump((u-.13)/.16,(p.y-685)/108)
        +12*bump((u+.32)/.14,(p.y-728)/86);
      for(const finger of [-.54,-.22,.13,.43])
        p.z+=8*bump((u-finger)/.105,(p.y-819)/52);
    },
  });
  // Stagger the knuckles in depth, fanning the tips toward the hip.
  for(let i=0;i<4;i++) {
    const x=459+i*29,z=584-i*33,len=[89,115,106,82][i];
    m.tube(arm,"pallor",20,12,[x+7,840,z-24],[x+5,875,z-8],[x-3,877+len*.48,z+3],
      [x-22,877+len*.84,z-2],[x-42,875+len,z-17]);
    m.strut(arm,"pallor",[x-39,873+len,z-15],[x-49,879+len,z-23],13,4,8);
  }
  m.tube(arm,"pallor",32,14,[484,798,512],[447,818,553],[421,844,571],
    [393,873,567],[390,889,551],[394,893,542]);
}

function weapon(c:Costume,m:Metalwork) {
  const arm=c.sleeve(c.axis-308,274,13,.065);
  arm.parent!.name="gun-arm";
  arm.parent!.position.y-=.042;
  arm.parent!.scale.set(.947,.97,.97);
  const {plate,strut,lathe,stud,tube,join}=m;
  // Toothed armoured drum over the shoulder, on a transverse axle.
  const centre:Point=[-563,271,21], left:Point=[-1,0,0];
  lathe(arm,"hide",[-260,302,0],left,[[0,157],[98,173],[248,156],[268,0]],18);
  for(let i=0;i<5;i++) {
    lathe(arm,"steel",[-327-i*27,302,0],left,[[0,169],[6,181],[14,181],[18,155]],16);
  }
  lathe(arm,"steel",centre,left,[[-132,0],[-132,191],[-104,217],[113,225],[155,188],[155,0]],24);
  for(const s of [-1,1]) {
    const axis:Point=[s,0,0];
    lathe(arm,"hide",centre,axis,[[123,151],[143,186],[160,177],[160,0]],24);
    lathe(arm,"steel",centre,axis,[[150,134],[166,146],[182,132],[182,96],[170,87]],18);
    lathe(arm,"bronze",centre,axis,[[158,71],[181,69],[186,53],[186,0]],12);
    stud(arm,shift(centre,axis,183),axis,37);
  }
  for(let i=0;i<20;i++) {
    const a=2*Math.PI*i/20;
    const tread=(x:number,r:number,b:number):Point=>[centre[0]+x,centre[1]-r*Math.cos(a+b),centre[2]+r*Math.sin(a+b)];
    for(const s of [-1,1]) {
      const base=s===1 ? 2 : -99;
      plate(arm,"steel",[tread(base,216,-.132),tread(base+92,216,-.132),
        tread(base+90,216,.142),tread(base-2,216,.142)],[0,-26*Math.cos(a),26*Math.sin(a)],.16);
      strut(arm,"nickel",tread(base+11,241,.11*s),tread(base+83,241,.014*s),3,5,6);
    }
    if(i%2===0) {
      stud(arm,tread(-162,155,0),left,11);
      stud(arm,tread(-55,242,-.03),[0,-Math.cos(a),Math.sin(a)],9);
    }
  }
  strut(arm,"steel",[-571,269,66],[-733,511,154],138,157);
  tube(arm,"hide",39,44,[-353,378,0],[-418,507,89],[-576,537,163],[-715,411,194]);
  tube(arm,"chem",19,23,[-432,351,57],[-400,451,194],[-542,463,276],[-659,383,182]);

  const hub:Point=[-721,449,138], gun=c.pivot(arm,c.axis+hub[0],hub[1],hub[2]);
  gun.node.rotation.order="YXZ";
  gun.node.rotation.y=.031;
  gun.node.scale.set(.89,.94,1.08);
  const rotor=c.pivot(gun.parts,c.axis+hub[0],hub[1],hub[2]);
  rotor.node.name="rotor";
  c.gestures.push((t,talking)=>{
    gun.node.rotation.x=.514+.023*Math.sin(t*1.52)-(talking ? .058 : 0);
    rotor.node.rotation.z=.12*Math.sin(t*.85)+.43*Math.max(0,Math.sin(t*1.69))**3;
  });

  // Squared receiver with a deep, octagonal barrel shroud. The slide and
  // the lower exhaust flutes stay fixed while the inner breech turns.
  const part=gun.parts;
  const at=(x:number,y:number,d:number):Point=>[hub[0]+x,hub[1]+y,hub[2]+d];
  const shell=(d:number,w:number,h:number)=>[at(-w*.67,-h,d),at(w*.67,-h,d),at(w,-h*.64,d),
    at(w,h*.71,d),at(w*.67,h,d),at(-w*.67,h,d),at(-w,h*.71,d),at(-w,-h*.64,d)];
  join(part,"steel",[shell(-204,102,121),shell(-138,174,175),shell(29,198,181),shell(172,159,153),
    shell(359,146,136),shell(394,130,130)]);
  plate(part,"steel",shell(-201,108,124),[0,0,-15]);
  for(const [z,r] of [[-89,207],[81,194],[293,165],[351,165]]) {
    join(part,"hide",[shell(z-18,r-26,r-32),shell(z-13,r,r-11),shell(z+17,r,r-11),shell(z+24,r-15,r-31)]);
  }
  for(const s of [-1,1]) {
    const rail=(x:number,y:number,z:number)=>at(x*s,y,z);
    plate(part,"steel",[rail(168,-96,-125),rail(157,-118,175),rail(142,-70,346),
      rail(142,112,372),rail(133,247,299),rail(168,165,-111)], [41*s,2,0]);
    strut(part,"nickel",rail(184,-104,39),rail(173,-83,266),13,10);
    strut(part,"bronze",rail(101,-193,31),rail(93,-185,357),9,7);
    for(const z of [-71,49,169,299]) stud(part,rail(202,96,z),[-s,0,0],14);
    plate(part,"steel",[rail(118,39,332),rail(153,76,377),rail(158,169,398),rail(122,294,370),
      rail(104,235,279)], [s*19,3,14]);
  }
  for(const z of [65,199,342]) for(const s of [-1,1])
    stud(part,at(s*138,-136,z),[s,-1,0],11);
  plate(part,"steel",[at(-98,-149,18),at(98,-149,18),at(90,-141,370),at(-90,-141,370)],[0,-57,0]);
  for(let i=0;i<5;i++) strut(part,"hide",at(-67,-202,75+52*i),at(67,-202,75+52*i),9,10,6);
  strut(part,"hide",at(0,103,-103),at(0,204,315),136,124);
  plate(part,"hide",[at(-127,71,364),at(127,71,364),at(112,232,364),at(-112,232,364)], [0,0,38]);
  for(let i=-2;i<=2;i++) {
    const x=i*43;
    plate(part,"steel",[at(x-17,93,399),at(x+17,93,399),at(x+13,224,398),
      at(x,269,389),at(x-12,239,390)],[0,2,31]);
  }
  join(part,"steel",[shell(374,157,150),shell(417,155,149),shell(434,144,139),shell(434,98,97)]);
  join(part,"hide",[shell(434,99,98),shell(356,91,91)]);
  join(part,"nickel",[shell(427,146,142),shell(436,140,136),shell(436,134,131)]);
  lathe(rotor.parts,"hide",hub,front,[[349,109],[370,101],[370,0]],18);
  lathe(rotor.parts,"steel",hub,front,[[367,72],[391,69],[401,56],[397,41],[369,36]],12);
  for(let i=0;i<6;i++) {
    const x=Math.sin(i*Math.PI/3)*78,y=Math.cos(i*Math.PI/3)*78;
    strut(rotor.parts,"steel",at(x,y,367),at(x,y,397),11,7,6);
  }
}

export function fitMachinist(c:Costume) {
  const m=metalwork(c);
  const spine=c.body.parent!;
  c.gestures.push(t=>{
    spine.rotation.x=.083+.009*Math.sin(t*2.35);
    spine.rotation.y+=.142;
  });
  undercarriage(c,m);
  cuirass(c,m);
  harness(c,m);
  exhaust(c,m);
  respirator(c,m);
  bareArm(c,m);
  weapon(c,m);
}
