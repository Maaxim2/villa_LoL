import * as THREE from "three";
import { crimson, figure, gold, ink, ivory, jade, leather, rim, steel, type V } from "./sculpt";
import { arm, belt, boots, locks, portrait } from "./wardrobe";
import { torso, wraps } from "./anatomy";

const tan=0xeaa071, scarlet=0xe4461e, auburn=0xa11c12, navy=0x20344d;

export function captain() {
  const f=figure(), {face,lower,body,trim,light}=f;
  boots(lower,navy,leather,gold,.152);
  portrait(f,tan,auburn,0x12858c);
  locks(f,auburn,scarlet,.81);
  // A tricorn with a turned-up rim, a tall central crest and a gold braid.
  for(const [w,h,c] of [[1,.13,navy],[1.018,.14,gold],[1.013,.16,navy]]) {
    const brim=new THREE.CylinderGeometry(.358*w,.35*w,.028,48).scale(1,1,.76);
    const p=brim.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),a=Math.atan2(x,z);
      const lift=.062*Math.cos(a*3)+.04*Math.sin(a);
      p.setY(i,p.getY(i)+lift*Math.hypot(x,z)/.35);
    }
    brim.computeVertexNormals();
    face.add(brim,c,0,h,0);
  }
  face.profile(navy,[[.09,.178,.169],[.231,.154,.144],[.281,.113,.121],[.287,0,0]]);
  face.profile(crimson,[[.154,.181,.17],[.208,.166,.155]]);
  for(const s of [-1,1]) {
    face.strand(navy,.058,.021,[0,.228,.201],[s*.14,.12,.19],[s*.29,.092,.075],[s*.357,.183,-.01]);
    face.strand(gold,.016,.009,[0,.272,.227],[s*.14,.164,.215],[s*.29,.12,.091],[s*.363,.21,-.01]);
    for(let i=0;i<3;i++) {
      const gap=(i-1)*.025;
      face.strand([scarlet,auburn,0xee6937][i],.023,.001,[s*.134,-.049,.011],[s*(.147+gap),-.208,.147+gap],
        [s*(.211+gap),-.33,.188],[s*(.164-gap),-.465,.223],[s*.232,-.582+gap,.182],[s*(.2-gap),-.641,.155]);
    }
    face.ring(gold,s*.14,-.098,.023,.03,.008);
  }
  face.gem(gold,0,.225,.257,.069,.089,.023);
  face.gem(jade,0,.225,.276,.035,.057,.014);
  face.strand(crimson,.025,.002,[-.144,.156,0],[-.182,.334,-.04],[-.364,.363,-.11],[-.45,.284,-.15]);
  face.strand(rim,.008,.001,[-.166,.164,.01],[-.211,.313,-.05],[-.365,.355,-.092]);

  body.profile(tan,[[1.5,.143,.089],[1.62,.061,.067],[1.74,.071,.074]]);
  body.profile(navy,[[.86,.236,.174],[1.016,.218,.153],[1.23,.149,.106],[1.48,.225,.146],[1.559,.219,.12],[1.59,.094,.084]]);
  body.profile(ivory,[[1.24,.146,.119],[1.434,.209,.163],[1.52,.213,.141],[1.59,.082,.086]]);
  body.profile(leather,[[1.002,.214,.153],[1.217,.169,.123],[1.39,.202,.16]]);
  belt(trim,1.078,.214,.156);
  for(const s of [-1,1]) {
    body.strand(navy,.089,.024,[s*.184,1.528,.06],[s*.169,1.334,.089],[s*.157,1.131,.097],
      [s*.242,.863,.048],[s*.32,.624,-.136],[s*.358,.514,-.307]);
    trim.strand(gold,.018,.012,[s*.168,1.564,.124],[s*.122,1.408,.155],[s*.135,1.176,.126],
      [s*.217,.904,.115],[s*.294,.64,-.101],[s*.359,.509,-.287]);
    for(let j=0;j<4;j++) {
      const y=1.18+j*.059,z=.135+j*.007;
      trim.oval(rim,s*.068,y,z,.014,.014,.013);
      if (j<3) body.strand(0xad7951,.0046,.0032,[s*.065,y,z],[0,y+.024,z+.013],[-s*.065,y+.059,z+.008]);
    }
    body.oval(navy,s*.245,1.515,0,.109,.098,.125);
    trim.oval(gold,s*.241,1.575,0,.134,.045,.147);
    for(let j=0;j<6;j++) trim.rod(gold,[s*.346,1.559,(j-2.5)*.032],[s*.352,1.46,(j-2.5)*.037],.009);
  }
  arm(f,1,[.361,1.249,-.044],[.223,1.07,.129],navy,leather,.073,.023);
  arm(f,-1,[-.285,1.218,.06],[-.263,1.004,.243],navy,leather,.072,.16);
  trim.strand(gold,.006,.006,[-.102,1.594,.065],[-.077,1.54,.135],[0,1.475,.174],[.077,1.54,.135],[.102,1.594,.065]);
  light.gem(jade,0,1.462,.185,.021,.045,.016);
  return f.complete(1.789);
}

export function wanderer() {
  const f=figure(),{lower,body,face,trim,light}=f;
  const skin=0xd9a68c,coal=0x202031;
  boots(lower,coal,ink,steel,.188);
  portrait(f,skin,ink,crimson,false,0x865047);
  locks(f,ink,0x34304a,1.25);
  // The pointed half mask follows the brow and splits at the cheek bones.
  for(const s of [-1,1]) {
    face.strand(crimson,.049,.004,[s*.021,.075,.112],[s*.101,.128,.071],[s*.184,.236,.048],[s*.166,.36,.076]);
    face.strand(0xee4938,.012,.002,[s*.014,.067,.16],[s*.1,.13,.118],[s*.169,.232,.082],[s*.166,.352,.082]);
    face.gem(crimson,s*.069,.053,.131,.12,.069,.038,s*.37);
    face.gem(0x631832,s*.093,-.012,.108,.042,.082,.028,-s*.31);
    face.gem(ink,s*.059,.01,.149,.068,.025,.021,s*.24);
    face.gem(0xff9a5a,s*.06,.014,.172,.037,.008,.006,s*.24);
    face.strand(ink,.031,.003,[s*.004,.132,.093],[s*.028,.108,.15],[s*.035,.039,.183]);
  }
  face.gem(crimson,0,.064,.148,.055,.134,.036);
  face.gem(0xef6552,0,.069,.184,.011,.085,.011);
  face.strand(ink,.061,.001,[0,.117,-.092],[-.104,.237,-.148],[-.244,.256,-.216],[-.398,.164,-.38]);
  wraps(body,torso(body,skin,"slender"));
  for(const s of [-1,1]) {
    body.oval(skin,s*.187,1.505,-.014,.102,.071,.091);
    const wrist:V=s<0 ? [-.154,1.115,.212] : [.323,1.008,.16];
    arm(f,s,[s*.334,1.266,.048],wrist,skin,coal,.077,.077,true);
    for(let j=0;j<3;j++) {
      const flow=1+j*.29;
      lower.strand(j===1?crimson:coal,.098,.011,[s*.111,1.058,-.064],[s*.197,.789,-.087*j],
        [s*.251*flow,.481,-.16*j],[s*.407*flow,.182+.062*j,-.268*j]);
    }
    // Long, inlaid scabbards, crossed behind the sash.
    const tip:V=[-s*.773,.204,-.46], mouth:V=[s*.211,1.079,-.152];
    trim.rod(s>0?crimson:coal,tip,mouth,.031,.055,7);
    trim.rod(steel,mouth,[s*.482,1.358,-.094],.036);
    trim.rod(gold,[s*.137,1.168,-.144],[s*.291,.995,-.151],.024);
    trim.gem(rim,s*.488,1.366,-.092,.047,.061,.044);
  }
  belt(body,1.067,.224,.172,crimson);
  for(let i=0;i<4;i++) {
    const y=1.03+.032*i;
    body.strand(i%2?0x842128:crimson,.026,.018,[-.203,y,.087],[.039,y-.059,.187],[.226,y+.031,.098]);
  }
  trim.disk(gold,.14,1.03,.175,.064,.025);
  light.gem(0xff6452,.14,1.03,.192,.032,.048,.014);
  return f.complete(1.82);
}
