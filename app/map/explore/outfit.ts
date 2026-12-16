import { MathUtils } from "three";
import type { Bone, Costume, Rect, Row } from "./costume";

// Half widths in the footwear strip, from knee to sole. Keep the edges
// inside each silhouette as the shaft curves in towards the ankle.
type Profile=[y:number,halfWidth:number][];
type Section=[height:number,halfWidth:number,depth:number,dx:number,dz:number];
const heels:Profile=[[38,104],[165,115],[195,90],[411,69],[617,53],[665,56],[740,62],[915,81],[983,84]];
const wraps:Profile=[[39,87],[116,100],[228,85],[422,65],[567,53],[609,57],[715,64],[883,76],[983,84]];
const greaves:Profile=[[35,78],[119,116],[207,98],[340,86],[510,65],[606,63],[693,70],[916,85],[984,87]];
const pelts:Profile=[[46,106],[159,110],[209,95],[305,99],[377,73],[543,66],[611,80],[670,75],[736,76],[923,91],[983,93]];

export function boots(c:Costume,stance:number,trousers:Rect,heel:Rect) {
  const {root,axis,feet,id,loft}=c;
  const x=axis+stance, y=feet-530;
  const armoured=id==="Leona", winter=id==="Udyr";
  const profile=armoured?greaves:winter?pelts:id==="Yone"?wraps:heels;
  const width=winter?1.32:armoured?1.09:1;
  function inset(v:number,u:number,f:number):[number,number,[number,number,number,"boot"]] {
    const j=Math.max(1,profile.findIndex(p=>p[0]>=v));
    const [top,l]=profile[j-1], [bottom,r]=profile[j];
    const radius=MathUtils.lerp(l,r,MathUtils.clamp((v-top)/(bottom-top),0,1));
    return [heel[0]+(heel[2]-heel[0])*(.5+.47*u),heel[1]+(heel[3]-heel[1])*v/984,
      [128+radius*u,v,MathUtils.smoothstep(f,-.49,.18),"boot"]];
  }
  for(const mirror of [false,true]) {
    const z=(mirror?-50:48)*(winter?.48:1);
    loft(root,"cloth",[
      [y-526,axis-12,axis+190,116,0],[y-415,axis-6,axis+220,127,7],
      [y-296,x-141,x+71,112,z*.47],[y-146,x-94,x+53,81,z*.81],
      [y-61,x-89,x+59,73,z],[y-12,x-88,x+62,84,z+18],
      [y+51,x-74,x+57,65,z+15],
    ],{patch:trousers,mirror,folds:.046});
    // Each row gives the shaft height, half-width, depth, then the
    // horizontal and fore-aft offsets of its centre.
    function sections(rows:Section[]):Row[] {
      return rows.map(([h,w,d,dx,dz])=>[h+y,x+dx-w*width,x+dx+w*width,d*width,z+dz]);
    }
    const kind=armoured?"gold":"hide";
    loft(root,kind,sections([
      [-59,88,97,-14,8],[-46,101,110,-12,12],[-28,99,109,-10,11],
      [43,97,103,-9,4],[55,101,108,-8,2],[63,89,95,-8,3],
      [111,87,102,-7,-5],[153,82,96,-5,-11],[265,69,75,0,-6],
      [320,62,69,0,1],[336,67,76,0,4],[356,64,69,0,6],[369,65,73,0,8],
      [381,71,79,0,11],[416,65,73,0,16],[452,60,67,0,21],
    ]),{mirror,folds:.016,refine:2,shape:(p,u,f)=>{
      if(armoured) p.z+=f>0?21*(1-Math.abs(u)):0;
      if(winter && p.y<y+43) p.y+=9*Math.sin(29*u+f*10);
    },project:(p,u,f)=>inset(43+1.49*(p.y-y+59),u,f)});
    loft(root,kind,sections([
      [377,62,70,0,11],[397,69,79,0,21],[426,72,98,1,39],
      [455,77,133,2,68],[474,81,151,3,78],[493,81,153,3,79],[515,79,151,3,81],
    ]),{mirror,project:(p,u,f)=>inset(709+(p.y-y-377)*1.71,u,f)});
    loft(root,"hide",sections([[507,81,153,3,80],[514,83,155,3,80],[530,83,155,3,80]]),
      {mirror,project:(p,u,f)=>inset(953+(p.y-y-507)*1.27,u,f)});
  }
}

/** Wrist, palm, four individually curved fingers and an opposing thumb. */
export function hand(c:Costume,arm:Bone,mirror:boolean,x:number,y:number,z:number,scale:number,
  patch:Rect,kind:"skin"|"hide"|"steel"|"gold"="hide") {
  const {loft,curl}=c;
  const rows:Row[]=[[0,-34,33,39],[39,-48,42,51],[84,-52,48,54],[127,-41,40,47]];
  loft(arm,kind,rows.map(([h,l,r,d])=>[y+h*scale,x+l*scale,x+r*scale,d*scale,z]),{mirror,patch});
  for(let i=0;i<4;i++) {
    const u=x+(-31+i*20)*scale, h=(98-12*Math.abs(i-1))*scale;
    curl(arm,kind,patch,15*scale,8*scale,[
      [u,y+104*scale,z+31*scale-i*18*scale],[u+4*scale,y+117*scale+h*.5,z+32*scale-i*17*scale],
      [u+21*scale,y+115*scale+h*.84,z+23*scale-i*16*scale],[u+44*scale,y+115*scale+h,z+10*scale-i*15*scale],
    ],mirror);
  }
  curl(arm,kind,patch,24*scale,11*scale,[
    [x+22*scale,y+61*scale,z+28*scale],[x+56*scale,y+93*scale,z+39*scale],
    [x+69*scale,y+141*scale,z+42*scale],[x+62*scale,y+153*scale,z+38*scale],
  ],mirror);
}

export function cape(c:Costume,spread:number) {
  const {body,grid,axis,feet}=c;
  grid(body,"velvet",64,24,(s,t)=>{
    const u=s*2-1;
    const x=axis+u*(256+spread*t);
    const y=497+(feet-601)*t-82*t*u*u+22*Math.sin(16*u)*t;
    const z=-163-256*t+119*u*u+Math.sin(21*u+.9*t)*(21+45*t);
    return [x,y,z,78,1340,[386-u*(86+189*t),308+t*710,1,"back"]];
  });
}
