import * as THREE from "three";
import { crimson, figure, gold, indigo, ink, ivory, jade, leather, rim, sculpt, steel, type V } from "./sculpt";
import { arm, belt, boots, cloak, locks, portrait } from "./wardrobe";
import { torso } from "./anatomy";

export function solarGuardian() {
  const f=figure(), {body,lower,face,trim,light}=f;
  boots(lower,indigo,0xb47438,gold);
  cloak(body,0x73223c);
  portrait(f,0xd18c60,leather,0x915c24);
  locks(f,0x802812,0xc44a1a,.94);
  for(const s of [-1,1]) {
    face.strand(gold,.024,.002,[0,.049,.128],[s*.093,.091,.092],[s*.15,.124,.061],[s*.176,.246,.048]);
    face.gem(rim,s*.116,.094,.084,.026,.072,.013,-s*.44);
    face.gem(gold,s*.128,-.021,.067,.029,.114,.03);
    body.oval(crimson,s*.204,1.547,-.033,.135,.12,.171);
    arm(f,s,[s*.328,1.237,.035],[s*.372,1.101,.272],indigo,gold,.083,0);
    // Three overlapping, fluted scales and a raised ridge over each arm.
    for(let i=0;i<3;i++) {
      const x=s*(.308-.019*i), y=1.469+i*.064;
      trim.oval(i%2?0xb7611f:gold,x,y,0,.148,.098,.194,s*.24);
      trim.oval(rim,x,y+.012,-.004,.151,.078,.199,s*.24);
    }
    trim.gem(gold,s*.326,1.636,0,.098,.208,.151,-s*.48);
    trim.gem(0xffedb5,s*.324,1.619,.117,.027,.154,.061,-s*.48);
    trim.gem(gold,s*.195,.961,.103,.08,.249,.073,s*.32);
    lower.gem(gold,s*.135,.461,s*.059+.099,.088,.2,.04);
    lower.gem(rim,s*.137,.47,s*.059+.129,.04,.143,.018);
  }
  face.gem(gold,0,.132,.136,.051,.124,.025);
  face.gem(0xffdd66,0,.115,.155,.029,.054,.021);
  body.profile(indigo,[[.83,.24,.163],[1.09,.191,.157],[1.29,.17,.13],[1.487,.258,.167],[1.614,.108,.098],[1.704,.081,.087]]);
  trim.profile(gold,[[1.088,.209,.154],[1.188,.164,.139],[1.268,.181,.144],[1.435,.253,.193],[1.54,.249,.151],[1.607,.113,.108]]);
  for(let i=0;i<3;i++) {
    const y=1.173+i*.086;
    for(const s of [-1,1]) trim.strand(rim,.018,.009,[0,y-.062,.18],[s*.133,y+.008,.144],[s*.182,y+.106,.107]);
  }
  belt(trim,1.079,.209,.178);
  trim.gem(rim,0,1.497,.188,.098,.13,.033);
  light.gem(0xffac2a,0,1.489,.218,.048,.077,.021);
  // A convex sun disc, with filigree spokes and a ring of triangular rays.
  const shield=sculpt(),enamel=sculpt(), center=new THREE.Group();
  center.position.set(.451,1.032,.349);
  center.rotation.y=.36;
  f.upper.add(center);
  shield.oval(0x753820,0,0,0,.39,.448,.119);
  shield.oval(gold,0,0,.045,.367,.429,.117);
  shield.disk(ink,0,0,.088,.308,.112);
  for(const r of [.194,.29,.344]) shield.ring(rim,0,0,.153,r,.019);
  for(let i=0;i<16;i++) {
    const a=i*Math.PI/8, s=Math.sin(a), c=Math.cos(a);
    const length=i%2?.13:i%4?.207:i%8?.243:.398;
    shield.gem(i%2?0xb9581f:gold,.338*s,.338*c,.114,.072,length,.046,-a);
    shield.gem(rim,.33*s,.33*c,.164,.025,length*.88,.013,-a);
    shield.gem(gold,.152*s,.152*c,.193,.025,.113,.026,-a);
  }
  shield.oval(0xc87a20,0,0,.176,.129,.129,.061);
  enamel.oval(0xffdd68,0,0,.211,.106,.106,.047);
  shield.finish(center,f.materials.metal);
  enamel.finish(center,f.materials.glow);
  trim.rod(gold,[-.372,.75,.274],[-.372,1.293,.274],.037);
  trim.gem(rim,-.372,1.303,.274,.061,.092,.057);
  trim.gem(gold,-.372,.887,.274,.188,.064,.043);
  trim.gem(gold,-.372,.501,.274,.074,.468,.043);
  light.gem(ivory,-.372,.522,.312,.019,.369,.012);
  return f.complete(1.81);
}

export function spiritWalker() {
  const f=figure(),{face,body,lower,light,trim}=f;
  const skin=0xbc704e, hide=0x6a4838, fur=0x9badb4, snow=0xd7e9e9, beard=0x302725;
  boots(lower,0x42353a,hide,0x8e7155,.214);
  lower.profile(hide,[[.614,.312,.221],[.946,.271,.195],[1.087,.227,.162]],.085);
  lower.gem(0x28455a,0,.769,.23,.186,.292,.061);
  lower.gem(snow,0,.743,.282,.076,.166,.014);
  lower.gem(0x17394a,0,.743,.298,.05,.109,.016);
  belt(trim,1.046,.272,.211,leather);
  portrait(f,skin,beard,0x53e6ff,true);
  face.oval(beard,0,.084,-.062,.159,.133,.178);
  face.oval(beard,0,.211,-.125,.089,.092,.104);
  face.oval(beard,0,-.116,.061,.141,.129,.104);
  for (let j=-4;j<=4;j++) {
    const x=j*.027;
    face.strand(j%2?beard:hide,.035,.002,[x,-.084,.097],[x*1.1,-.162,.159],[x*.75,-.319+.025*Math.abs(j),.177]);
  }
  for(const s of [-1,1]) {
    face.strand(beard,.024,.003,[s*.106,.018,.059],[s*.135,-.073,.07],[s*.085,-.226,.115]);
    face.strand(beard,.022,.001,[0,-.068,.141],[s*.06,-.069,.162],[s*.118,-.134,.135]);
    face.gem(0x97f7fa,s*.052,.003,.121,.023,.005,.006,s*.19);
    face.strand(0x285e6b,.009,.006,[s*.071,-.014,.102],[s*.082,-.042,.095],[s*.074,-.07,.091]);
  }
  const chest=torso(body,skin,"broad");
  for(const s of [-1,1]) {
    const rune=(a:number,y:number)=>chest(s*a,y,.004);
    for(let j=0;j<2;j++) {
      const shift=j*.065;
      body.strand(0x1d626c,.013,.002,rune(.765,1.55-shift),rune(.5,1.514-shift),
        rune(.266,1.486-shift),rune(.204,1.46-shift),rune(.405,1.428-shift));
    }
    body.oval(fur,s*.293,1.57,-.031,.201,.166,.208);
    for(let j=0;j<32;j++) {
      const a=s*(j-15.5)*.151,x=s*.273+.163*Math.sin(a),z=.161*Math.cos(a)-.036;
      const h=1.62+.051*Math.sin(j*2.84), w=.038+.012*Math.sin(j*1.63);
      body.strand([fur,snow,0x748c9a,0xb1c3c4][j%4],w,.001,[x-s*.05,h+.057,z-.026],[x,h+.034,z+.014],
        [x+s*.069,h-.078,z+.061],[x+s*(.094+.055*Math.sin(j)),h-.257+.086*Math.cos(j*2.7),z+.086]);
    }
    trim.strand(leather,.027,.023,[s*.228,1.61,.14],[s*.153,1.39,.222],[0,1.283,.209]);
    for(let j=1;j<=6;j++) {
      const t=j/6;
      trim.oval(j%2?ivory:0x5b4530,s*t*.198,1.272+t*t*.223,.221,.027,.029,.028);
    }
    const elbow:V=[s*.413,1.233,.073], fist:V=[s*.385,.977,.229];
    body.rod(skin,[s*.303,1.531,0],elbow,.136,.106);
    body.oval(skin,s*.377,1.363,.06,.133,.171,.143,s*.173);
    body.rod(hide,elbow,fist,.129,.092);
    body.oval(skin,...fist,.113,.128,.112);
    for(let i=0;i<3;i++) {
      const y=1.142-i*.058,z=.122+i*.032;
      trim.rod(i===1?steel:leather,[s*.407,y,z],[s*.406,y-.029,z+.018],.126-i*.006);
      light.gem(jade,s*.413,y,z+.124,.031,.044,.023);
    }
    for(let i=0;i<3;i++) {
      const x=s*(.235+i*.086);
      body.rod(fur,[x,1.611,-.124],[x+s*.11,1.825-i*.053,-.183],.057,.011,7);
    }
  }
  trim.gem(steel,0,1.264,.219,.069,.134,.022);
  light.gem(jade,0,1.264,.241,.036,.074,.014);
  f.head.scale.setScalar(1.084);
  const energy=sculpt();
  for(const s of [-1,1]) for(let i=0;i<3;i++) {
    const x=s*(.329+i*.057);
    energy.strand(i===1?snow:jade,.015,.001,[x,.917,.324],[x+s*.015,.88,.347],[x,.799,.313]);
  }
  const claws=energy.finish(f.upper,f.materials.glow);
  f.gestures.push(t=>{claws.position.y=.019*Math.cos(3*t)});
  return f.complete(1.827,.014);
}
