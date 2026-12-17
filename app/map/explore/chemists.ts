import * as THREE from "three";
import { figure, gold, indigo, rim, sculpt, steel } from "./sculpt";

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
