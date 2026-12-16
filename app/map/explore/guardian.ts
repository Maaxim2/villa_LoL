import type { Costume } from "./costume";
import { face, mane } from "./portrait";
import { boots, cape, hand } from "./outfit";

const sunGold:[number,number,number,number]=[372,1142,430,1215];

function sunDisc(c:Costume) {
  const {grid,body,pivot,gestures}=c;
  const x=998,y=1114,z=287;
  const shield=pivot(body,x,y,z);
  // A convex front, a return lip and a closed back. The two sides of the
  // roundel share a half of the sheet, keeping both outer rims in focus.
  grid(shield.parts,"gold",112,33,(s,t)=>{
    const a=2*Math.PI*s, u=Math.cos(a)*t,v=Math.sin(a)*t;
    const bead=7*Math.cos(t*42)+23*Math.exp(-(((t-.89)/.03)**2));
    return [x+u*357,y+v*434,z+117*(1-t*t)+bead,970-240*Math.abs(u),1055+320*v];
  });
  grid(shield.parts,"hide",112,14,(s,t)=>{
    const a=2*Math.PI*s,u=Math.cos(a),v=Math.sin(a);
    const k=Math.min(1,t*1.29);
    return [x+u*357*k,y+v*434*k,z-51+35*(1-k*k)+t**7*56,436+u*k*59,1128+v*k*76];
  });
  for(let i=0;i<16;i++) {
    const a=i*Math.PI/8, r=i%2?.91:i%4?1.09:1.28;
    grid(shield.parts,"gold",8,15,(s,t)=>{
      const a2=2*Math.PI*s;
      const w=Math.sin(a2)*.084*(1-t), d=.32+t*(r-.32);
      const u=Math.cos(a)*d-Math.sin(a)*w,v=Math.sin(a)*d+Math.cos(a)*w;
      const ridge=117*(1-Math.min(1,d*d))+27*Math.cos(a2)*(1-t)+12;
      return [x+357*u,y+434*v,z+ridge,932+12*Math.sin(a2),898-240*t];
    });
  }
  grid(shield.parts,"light",26,9,(s,t)=>{
    const a=2*Math.PI*s,r=Math.min(1,t*1.35),u=Math.cos(a)*r,v=Math.sin(a)*r;
    return [x+79*u,y+101*v,z+181-94*t*t,972+39*u,1055+58*v];
  });
  gestures.push(t=>{
    shield.node.rotation.y=.35+.021*Math.sin(t*1.13);
    shield.node.rotation.x=-.088+.013*Math.cos(t*1.37);
  });
}

export function fitGuardian(c:Costume) {
  const {head,body,root,loft,curl}=c;
  boots(c,168,[492,1142,531,1406],[339,1151,406,1230]);
  cape(c,292);
  face(c,[
    [110,534,554,23],[141,478,610,83],[183,459,629,99],
    [227,456,632,109],[253,455,633,108],[283,458,630,104,4],
    [322,465,623,99,8],[350,470,618,88,16],[372,485,603,81,20],
    [403,513,575,37,51],[409,541,547,4,70],
  ],43,353,320);
  const hair:[number,number,number,number]=[376,333,416,436];
  mane(c,hair,715,191,[322,73,453,371]);
  loft(head,"hair",[[64,532,556,21,-21],[79,487,601,71,-23],
    [109,444,644,101,-22],[167,415,673,119,-26],[203,418,670,111,-32]],{back:[324,56,446,175]});
  for(const mirror of [false,true]) {
    loft(head,"hair",[[115,457,480,24,16],[165,423,460,43,43],
      [210,403,447,52,32],[293,376,434,68,-9],[368,359,449,72,-35],
      [454,328,442,61,-85],[518,343,424,32,-109]],{mirror,reverse:hair,folds:.045});
    for(let i=0;i<7;i++) {
      const t=i/6;
      const bend=13*Math.cos(i*4);
      curl(head,"hair",hair,11,1,[[531-62*t,71+35*t*t,48-35*t],[471-37*t,122+22*t,85],[429-17*t,202,52],
        [389-28*t+bend,304,19],[410-40*t-bend,382,18+bend],[358-30*t,450,-9],[342+25*t,581,-42]],mirror);
    }
    loft(head,"gold",[[39,373,375,1,0],[83,379,385,6,16],[124,379,399,11,45],
      [154,390,434,23,60],[179,423,450,22,73]],{mirror,segments:7});
    loft(head,"gold",[[167,461,476,21,91],[180,449,510,23,98],[197,455,543,25,103],
      [226,530,545,15,113]],{mirror,shape:(p,u)=>{p.z+=u*14;}});
    loft(head,"gold",[[206,444,446,2,59],[284,423,452,21,72],[383,444,446,1,72]],{mirror,segments:5});
  }
  loft(head,"gold",[[13,542,544,1,101],[126,501,586,37,111],[245,543,545,2,126]],{segments:6});
  loft(head,"light",[[98,543,545,1,145],[138,523,565,18,144],[199,543,545,1,142]],{segments:4});
  loft(body,"skin",[[333,478,610,72],[429,480,608,74],[477,470,618,76]]);
  loft(body,"cloth",[[411,472,616,86],[464,462,626,89],[488,427,661,111],
    [505,337,751,128],[581,319,769,144],[750,355,733,149],
    [889,395,693,118],[1038,340,748,147]],{reverse:[502,1203,537,1431]});
  loft(body,"gold",[[498,541,547,4,142],[529,430,658,82,91],
    [552,398,690,115,66],[625,364,724,173,47],[697,353,735,183,38],
    [750,361,727,167,28],[802,377,711,149,24],[866,389,699,139,17],[917,486,602,66,95],[951,548,553,2,155]],
    {reverse:sunGold,refine:3,segments:36,shape:(p,u,f)=>{if(f>0) p.z+=f*24*Math.exp(-(((Math.abs(u)-.56)/.32)**2+((p.y-693)/65)**2));}});
  loft(body,"light",[[559,548,550,1,213],[619,510,585,32,220],[686,548,550,2,225]],{segments:5});
  loft(body,"hide",[[991,332,756,162],[1016,329,759,176],[1078,318,770,185]],{reverse:[367,1005,410,1040]});
  loft(body,"gold",[[1005,501,614,17,178],[1088,501,614,15,188]]);
  for(const mirror of [false,true]) {
    const arm=c.sleeve(mirror?801:287,530,0,mirror?.009:.033);
    loft(arm,"cloth",[[534,236,300,63],[630,203,330,89],[765,214,311,66],[843,206,282,66,17],
      [894,173,275,68,31],[964,159,236,54,64]],{mirror,reverse:[240,743,294,818],folds:.027});
    loft(arm,"gold",[[319,219,221,2,2],[383,218,263,32,1],[438,217,310,64],
      [483,195,355,106],[505,186,371,125],[554,218,369,141]],{mirror,back:[527,251,584,307]});
    for(let i=0;i<3;i++) {
      const dy=i*57,dx=-13*i;
      loft(arm,"gold",[[460+dy,211+dx,333+dx,110],[502+dy,186+dx,372+dx,144],
        [541+dy,176+dx,366+dx,159],[569+dy,213+dx,335+dx,129]],
        {mirror,back:[518,276+34*i,589,327+34*i],shape:(p,u)=>{p.y+=u*23;}});
    }
    const lift=mirror?112:0;
    loft(arm,"gold",[[889,159,204,36,45],[925,149,253,73,53],[984,137,242,65,68+lift*.36],
      [1116,111,193,51,101+lift*.86],[1173,102,181,54,116+lift],[1199,114,168,43,122+lift]],
      {mirror,back:[579,512,619,688,54]});
    hand(c,arm,mirror,143,1188,126+lift,.95,[117,1231,157,1281],"gold");
    loft(root,"gold",[[1018,345,444,89,22],[1105,316,467,104,48],[1232,290,442,91,49],
      [1291,291,380,52,84],[1420,289,294,4,103]],{mirror,reverse:sunGold});
  }
  loft(root,"cloth",[[1062,336,752,152],[1203,323,765,174],[1410,299,789,174],[1690,269,819,152]],
    {patch:[437,1148,646,1410],folds:.076,refine:5,segments:38});
  sunDisc(c);
  // Preserve the long golden silhouette at the hand opposite the shield.
  loft(body,"gold",[[1038,139,141,2,182],[1086,112,168,23,181],[1132,122,158,17,182],
    [1340,121,159,17,182],[1391,49,231,20,179],[1413,101,179,19,179],
    [1944,139,141,1,191]],{patch:sunGold,segments:5});
}
