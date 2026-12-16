import type { Costume } from "./costume";

export function fitSorcerer(c:Costume) {
  const {root,head,body,loft,curl,grid,pivot,gestures}=c;
  const bronze:[number,number,number,number]=[407,676,494,694];
  const steel:[number,number,number,number]=[421,617,476,659];
  for(const mirror of [false,true]) {
    loft(root,"hide",[[1119,428,587,79],[1219,423,584,94,14],
      [1256,421,582,119,42],[1288,410,590,137,53],[1314,412,588,136,54]],
      {mirror,patch:[588,553,628,576]});
    loft(root,"steel",[[1295,411,589,138,55],[1301,406,594,141,56],[1320,408,592,139,56]],
      {mirror,patch:[423,613,487,658]});
    loft(root,"gold",[[1283,412,588,138,54],[1298,407,593,141,56]],{mirror,patch:bronze});
    loft(root,"gold",[[1201,499,501,2,114],[1240,467,533,21,142],[1295,495,505,4,191]],
      {mirror,patch:[535,288,549,333],segments:5});
  }
  loft(root,"velvet",[[817,531,757,116],[892,492,796,147],[939,472,816,157],
    [1096,391,897,202],[1173,362,926,224],[1216,376,912,226]],
    {back:[234,594,572,976],folds:.066,segments:44,refine:3});
  loft(body,"velvet",[[529,516,772,111],[615,459,829,146],[692,461,827,142],
    [802,478,810,139],[885,497,791,129],[913,486,802,144]],{back:[311,359,493,607],segments:26,folds:.057});
  loft(body,"velvet",[[517,497,791,153],[532,487,801,164],[550,479,809,170],
    [573,479,809,163],[616,503,785,157],[677,632,656,21,152]],
    {back:[319,330,483,423],refine:2,segments:30});
  loft(body,"hide",[[853,493,795,171],[891,497,791,164]],{back:[300,591,504,620]});
  loft(body,"light",[[735,648,650,2,162],[854,597,707,46,161],[948,649,651,4,161]],{segments:6});
  loft(head,"light",[[337,591,697,71],[409,502,786,131],[463,495,793,149],
    [499,498,790,146],[529,505,783,128],[555,572,716,88]],{reverse:[623,469,662,532],segments:34,refine:3,
      project:(p,u)=>[644+145*u,Math.max(459-17*u*u,Math.min(531,p.y))]});

  // The crown bends back over the lifting brim. Pleats converge towards
  // its weighted tip, above a broad band and three separate gemstones.
  loft(head,"velvet",[[9,453,496,15,-26],[25,405,551,48,-31],[57,401,631,101,-23],
    [103,422,675,135,-14],[134,467,704,142,-6],[205,472,770,182],
    [277,454,824,202],[354,423,865,212]],
    {back:[364,31,499,209,-66],segments:36,refine:3,folds:.043});
  c.sweep(head,"velvet",[[489,54,-38,42],[435,57,-31,47],[377,73,-25,38],
    [331,105,-19,27],[300,147,-21,14],[282,192,-26,1]]);
  loft(head,"hide",[[259,477,811,204],[280,435,853,219],[295,432,856,222],
    [337,423,865,233],[349,419,869,229]],{back:[271,185,532,249],segments:32});
  // The rolled rim is continuous all around the brim. Let the lining
  // curl down at the sides without shading the eyes at walking height.
  grid(head,"velvet",96,22,(s,t)=>{
    const a=s*2*Math.PI, u=Math.sin(a), front=Math.cos(a);
    const k=Math.min(1,2.2*Math.min(t,1-t));
    const lining=Math.max(0,Math.min(1,(t*22-10)*.5));
    const radius=202+158*k+5*Math.sin(Math.PI*lining)-85*lining*(1-k), x=644+u*radius;
    const edge=445-89*u*u-19*u+13*Math.sin(3*u+.2)+32*u**14;
    const y=347+(edge-347)*k-12*k*(1-front)+lining*(14+62*Math.sin(Math.PI*k)*u*u)-17*k;
    const z=front*(199+k*107-90*lining*(1-k));
    if(t>.55) return [x,y,z,393+43*u,427+23*(1-k)];
    return [x,y,z,644+(x-644)*.93,350+k*(edge-357)+lining*9,
      [400-(121+k*98)*u,250+k*(79-45*u*u),Math.max(0,Math.min(1,.5-front*2)),"back"]];
  },false,true);
  loft(head,"gold",[[192,641,644,2,209],[295,583,706,43,222],[401,643,646,2,276]],{segments:6});
  loft(head,"light",[[224,642,644,1,239],[293,605,685,29,245],[364,644,646,1,274]],{segments:4});
  const left=c.sleeve(446,617,0,.087);
  for(const mirror of [false,true]) {
    loft(head,"gold",[[274,536,538,2,192],[309,517,554,23,198],[351,535,537,1,206]],{mirror,segments:5});
    const arm=mirror?c.sleeve(842,617,0,.121):left;
    loft(arm,"gold",[[532,394,396,1,-8],[581,408,476,38,-11],[627,422,481,31,-13]],{mirror,segments:5});
    loft(arm,"steel",[[578,455,474,37],[591,422,500,67],[630,384,515,87],[668,375,527,96],
      [693,364,526,103],[704,384,509,91]],{mirror,back:[492,390,569,483,20],segments:20});
    loft(arm,"velvet",[[685,400,456,71],[721,362,456,86,19],[796,291,474,106,38],
      [846,260,478,128,59],[893,276,467,114,62],[927,334,454,61,72]],{mirror,back:[505,480,572,668,51],folds:.041});
    loft(arm,"steel",[[834,343,374,37,144],[863,323,386,47,158],[917,302,382,61,164],
      [949,293,376,61,167],[986,292,356,46,163]],{mirror,reverse:steel});
    if(!mirror) {
      for(let i=0;i<4;i++) {
        const y=915+i*25;
        curl(arm,"steel",[319,946,354,1015],19,14,[[335,y,195],[300,y+4,226],[270,y+4,224],[251,y+6,194]]);
        curl(arm,"gold",bronze,14,1,[[251,y+6,194],[256,y+6,173],[277,y+9,158]]);
      }
      curl(arm,"steel",steel,17,9,[[324,945,176],[292,898,166],[257,902,183]]);
    } else for(const [x,y,tip] of [[291,945,318],[320,930,341],[353,938,369],[386,941,388]]) {
      curl(arm,"steel",[319,946,354,1015],22,11,[[x,y,191],[x-3,987,205],[x+2,1027,192]],mirror);
      curl(arm,"gold",bronze,14,1,[[x+2,1022,194],[x+9,1057,184],[tip,1086,168]],mirror);
    }
  }

  // Parent the grip to the moving gauntlet and tilt about the palm.
  const staff=pivot(left,217,945,193);
  staff.node.position.x+=.063;
  loft(staff.parts,"velvet",[[410,198,236,21,193],[1196,202,232,18,193]]);
  for(const y of [439,492,657,1047,1127,1171]) {
    loft(staff.parts,"gold",[[y-17,196,238,24,193],[y,187,247,31,193],[y+18,192,242,25,193]],{patch:bronze});
  }
  grid(staff.parts,"gold",64,10,(s,t)=>{
    const a=2*Math.PI*s,b=2*Math.PI*t, r=109+16*Math.cos(b);
    const x=217+r*Math.sin(a), y=301+r*Math.cos(a);
    return [x,y,193+18*Math.sin(b),217-Math.abs(x-217),y];
  });
  loft(staff.parts,"gold",[[97,218,220,1,193],[145,189,249,31,193],[191,209,229,13,193]],{segments:5});
  for(const side of [-1,1]) {
    const x=217+side*111,base=217+side*85;
    loft(staff.parts,"gold",[[148,x-1,x+1,1,193],[224,base-21,base+21,22,193],
      [248,base-17,base+17,19,193]],{patch:bronze,segments:5});
  }
  loft(staff.parts,"gold",[[1172,196,238,23,193],[1205,193,241,24,193],[1237,216,218,1,193]],{segments:6});
  const gem=pivot(staff.parts,217,299,193);
  loft(gem.parts,"light",[[233,216,218,1,193],[301,170,264,44,193],[371,216,218,1,193]],{segments:4});
  gestures.push((t,talking)=>{
    gem.node.rotation.y=t*1.14;
    gem.node.position.y=(c.feet-299)*.001+.009*Math.sin(t*2.7);
    staff.node.rotation.z=.076+.013*Math.sin(t*1.8)+(talking?.027:0);
  });
}
