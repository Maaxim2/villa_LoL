import * as THREE from "three";
import { figure, gold, indigo, ink, leather, rim, sculpt, steel, type V } from "./sculpt";
import { portrait } from "./wardrobe";
import { torso } from "./anatomy";

export function sorcerer() {
  const f=figure(),{lower,body,face,trim,light}=f;
  const night=0x100c27, iris=0x6641a9, purple=0xad46ec, goldLeaf=0xffc054;
  for(const s of [-1,1]) {
    lower.oval(night,s*.154,.102,.049,.112,.098,.173);
    lower.gem(gold,s*.164,.136,.167,.089,.111,.066);
  }
  lower.profile(indigo,[[.114,.394,.273],[.249,.357,.251],[.611,.199,.17],[.688,.224,.19]],.065);
  lower.profile(gold,[[.121,.398,.281],[.168,.39,.273]],.065);
  body.profile(iris,[[.267,.298,.256],[.592,.204,.188],[.803,.284,.227]],.064);
  body.gem(night,0,.457,.249,.132,.276,.055);
  trim.gem(gold,0,.478,.29,.07,.155,.029);
  light.gem(purple,0,.478,.317,.045,.112,.02);
  body.oval(night,0,.801,0,.277,.243,.241);
  face.oval(0x070619,0,.002,0,.242,.206,.239);
  // A bent, pleated velvet crown and a wide undulating brim.
  face.profile(indigo,[[.107,.369,.322],[.194,.307,.283],[.389,.217,.196,-.019],
    [.589,.151,.113,-.121],[.695,.128,.097,-.242],[.676,.072,.062,-.367],[.546,.007,.004,-.489]],.063);
  for(const [color,y,r] of [[gold,.066,.551],[iris,.09,.534],[indigo,.103,.515]]) {
    const brim=new THREE.CylinderGeometry(r*.63,r,.061,48).scale(1,1,.76);
    const p=brim.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i);
      p.setY(i,p.getY(i)+.33*x*x-.114*x+.039*Math.sin(10*z));
    }
    brim.computeVertexNormals();
    face.add(brim,color,0,y,0);
  }
  face.profile(0x342137,[[.139,.389,.326],[.241,.305,.296]],.036);
  face.profile(goldLeaf,[[.248,.32,.298],[.27,.303,.277]],.036);
  face.gem(gold,0,.219,.328,.109,.177,.052);
  face.gem(purple,0,.219,.378,.06,.113,.029);
  face.gem(gold,-.492,.525,0,.048,.077,.049);
  const eyes=sculpt();
  for(const s of [-1,1]) {
    eyes.oval(0xffaa0c,s*.084,-.014,.226,.034,.061,.022,-s*.44);
    eyes.oval(0xffed70,s*.084,-.018,.244,.017,.041,.013,-s*.44);
    face.gem(rim,s*.174,.208,.273,.031,.067,.028);
    body.rod(iris,[s*.208,.729,.052],[s*.373,.526,.154],.101,.154);
    trim.oval(gold,s*.259,.713,.04,.143,.123,.163);
    trim.oval(night,s*.246,.754,.04,.151,.114,.166);
    trim.gem(goldLeaf,s*.29,.838,.048,.055,.16,.069,-s*.51);
    trim.rod(steel,[s*.343,.534,.142],[s*.383,.573,.234],.134,.129);
    for(let j=0;j<3;j++) {
      const x=s*(.306+j*.068);
      trim.rod(0x342344,[x,.584,.232],[x,.551,.332],.041,.039);
      trim.gem(rim,x,.51,.352,.039,.096,.023,-s*.24);
    }
  }
  eyes.finish(f.head,f.materials.glow);
  const x=-.444,z=.332;
  trim.rod(0x392239,[x,.054,z],[x,1.012,z],.031,.044);
  for(const y of [.109,.715,.942,1.026]) trim.rod(gold,[x,y,z],[x,y+.035,z],.054);
  trim.ring(gold,x,1.206,z,.175,.033);
  for(const s of [-1,1]) trim.gem(gold,x+s*.134,1.321,z,.051,.172,.037,-s*.26);
  const orb=sculpt();
  orb.gem(purple,0,0,0,.105,.16,.112);
  orb.gem(0xffb8ff,0,0,.107,.041,.084,.013);
  const gem=orb.finish(f.upper,f.materials.glow);
  f.gestures.push(t=>{gem.rotation.y=t*1.14;gem.position.set(x,1.21+.034*Math.sin(t*2.7),z)});
  return f.complete(.987,.018);
}

export function machinist() {
  const f=figure(),{lower,body,trim,face,light}=f;
  const pale=0xa79975, acid=0xb3ff52, bronze=0x9c5e33, iron=0x3c4740, dark=0x1b2523;
  // Six load-bearing, jointed legs around a low, circular chassis.
  for(let i=0;i<6;i++) {
    const a=(i+.5)*Math.PI/3, dx=Math.sin(a),dz=Math.cos(a);
    const at=(d:number,y:number):V=>[dx*d,y,dz*d];
    const hip=at(.347,.517), knee=at(.81,.784), ankle=at(1.002,.154);
    lower.rod(dark,hip,knee,.174,.132,8);
    lower.rod(steel,knee,ankle,.119,.078,8);
    lower.rod(iron,at(.83,.69),at(.956,.32),.157,.126,7);
    lower.rod(bronze,at(.845,.676),at(.87,.615),.164,.165,7);
    lower.rod(bronze,at(.943,.383),at(.965,.304),.137,.139,7);
    lower.oval(iron,...knee,.17,.154,.181);
    lower.rod(ink,at(.923,.798),at(.987,.8),.117);
    lower.rod(bronze,at(.987,.8),at(1.021,.8),.083,.076,8);
    lower.rod(dark,at(.993,.205),at(1.064,.038),.114,.139,7);
    lower.rod(iron,at(1.061,.077),at(1.063,.004),.147,.165,7);
    lower.strand(leather,.052,.041,at(.371,.814),at(.639,.944),at(.858,.844));
    light.rod(acid,at(.555,.794),at(.728,.891),.035);
    light.rod(acid,at(1.019,.8),at(1.029,.8),.042);
  }
  lower.profile(iron,[[.307,.223,.223],[.328,.421,.421],[.53,.533,.532],[.808,.422,.422],[.822,.331,.331]]);
  for(const y of [.406,.586,.795]) lower.ring(bronze,0,y,0,.456,.045,Math.PI/2);
  lower.ring(dark,0,.351,0,.361,.071,Math.PI/2);
  torso(body,pale,"heavy");
  trim.profile(iron,[[.663,.429,.397],[.784,.457,.399],[.949,.345,.317]]);
  trim.disk(dark,0,.932,.322,.269,.171);
  for(const r of [.246,.189]) trim.ring(bronze,0,.932,.419,r,.034);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    trim.disk(steel,.24*Math.sin(a),.932+.24*Math.cos(a),.451,.013,.012);
  }
  light.disk(acid,0,.932,.425,.17,.025);
  for(let i=-2;i<=2;i++) trim.beam(iron,.065*i,.932,.454,.022,.315,.03);
  portrait(f,pale,0x443020,0xa7fa72,true);
  for(const s of [-1,1]) {
    trim.oval(iron,s*.503,1.312,0,.236,.241,.287);
    trim.oval(bronze,s*.513,1.386,.021,.235,.198,.293);
    trim.oval(dark,s*.508,1.443,.019,.212,.172,.279);
    for(let j=0;j<3;j++) trim.gem(steel,s*(.42+.1*j),1.566,.093,.069,.154,.076,-s*.33);
    for(let i=0;i<2;i++) {
      const x=s*(.281+i*.143);
      trim.rod(iron,[x,.997,-.25],[x,1.75-i*.17,-.364],.119);
      light.rod(acid,[x,1.408,-.317],[x,1.696-i*.18,-.368],.124);
      trim.rod(bronze,[x,1.673-i*.18,-.363],[x,1.759-i*.18,-.37],.143);
    }
    const a:V=[s*.105,1.426,.301],b:V=[s*.337,1.234,.384],c:V=[s*.502,1.046,.208];
    trim.strand(dark,.061,.053,a,b,c);
    light.strand(acid,.015,.013,[a[0],a[1],a[2]+.051],[b[0],b[1],b[2]+.051],[c[0],c[1],c[2]+.051]);
    const elbow:V=[s*.598,1.065,.169], hand:V=[s*.557,.885,.52];
    body.rod(s<0?pale:iron,[s*.52,1.296,.005],elbow,.148,.106);
    trim.rod(dark,elbow,hand,.137,.159,8);
    for(let i=0;i<3;i++) {
      const y=1.023-i*.051,z=.244+i*.092;
      trim.rod(bronze,[s*.586,y,z],[s*.579,y-.016,z+.041],.151+i*.009);
    }
    for(let i=-1;i<=1;i++) {
      const x=s*.561+i*.089;
      trim.strand(steel,.054,.014,[x,.929,.54],[x,.913,.68],[x,.803,.697],[x,.749,.627]);
    }
    face.gem(iron,s*.101,-.048,.082,.046,.085,.037);
    face.strand(0x4c4334,.011,.002,[s*.017,.026,.129],[s*.07,.04,.109],[s*.112,.038,.071]);
    face.strand(0x877b5d,.0019,.0006,[s*.014,.052,.125],[s*.043,.061,.116],[s*.085,.054,.096]);
    face.disk(bronze,s*.107,-.028,.116,.016,.018);
  }
  face.strand(0x6a4830,.004,.0005,[.079,.115,.049],[.062,.083,.101],[.047,.063,.112],[.029,.026,.127]);
  face.oval(dark,0,-.093,.106,.112,.083,.074);
  for(let j=-2;j<=2;j++) face.beam(acid,j*.03,-.093,.177,.013,.087,.017);
  face.ring(bronze,0,-.089,.154,.078,.012);
  f.head.position.z=.169;
  f.head.scale.setScalar(1.29);
  return f.complete(1.565,.014);
}
