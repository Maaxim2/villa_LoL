import * as THREE from "three";
import type { Costume, Rect, Row } from "./costume";

const bell=(n:number)=>Math.exp(-n*n);

/** The eye line anchors each individual sculpt. Form the jaw, brow,
 * sockets, cheek bones, bridge of the nose, lips and chin in one surface. */
export function face(c:Costume,rows:Row[],eyeDistance:number,mouth:number,nose:number,blink=true,back?:Rect) {
  const {axis,eyes,loft,head,grid,gestures}=c;
  function relief(x:number,y:number) {
    const u=Math.abs(x-axis), v=y-eyes;
    return 12*bell((u-47)/39)*bell((v+23)/17)
      -10*bell((u-eyeDistance)/25)*bell(v/14)
      +11*bell((u-54)/27)*bell((v-27)/24)
      +22*bell(u/13)*bell((v-24)/40)
      +21*bell(u/15)*bell((y-nose+6)/13)
      +11*bell((u-15)/9)*bell((y-nose+2)/7)
      +9*bell(u/31)*bell((y-mouth)/17)
      +6*bell(u/32)*bell((y-mouth-26)/11);
  }
  loft(head,"skin",rows,{segments:48,refine:4,back,reverse:[axis-51,eyes+19,axis-31,eyes+52],
    shape(p,_,front) {
      if(front>0) p.z+=front*relief(p.x,p.y);
    }});
  if(!blink) return;
  // A pair of independently curved lids, sharing one bone. Trace their
  // surface on the face so the eyes stay aligned even in three-quarter views.
  const lids=c.pivot(head,axis,eyes-8);
  for(const sign of [-1,1]) {
    const cx=axis+sign*eyeDistance;
    grid(lids.parts,"skin",14,5,(s,t)=>{
      const x=cx+49*(s-.5);
      const y=eyes-10+t*20*Math.sin(s*Math.PI)**.62;
      const i=rows.findIndex(row=>row[0]>=y);
      const a=rows[i-1], b=rows[i], f=(y-a[0])/(b[0]-a[0]);
      const r=(a[2]-a[1]+(b[2]-b[1]-a[2]+a[1])*f)*.5;
      const front=Math.sqrt(Math.max(0,1-((x-axis)/r)**2));
      const z=THREE.MathUtils.lerp(a[4]??0,b[4]??0,f)+(a[3]+(b[3]-a[3])*f+relief(x,y))*front;
      return [x,y,z+1.6,x,eyes-16+t*6];
    });
  }
  gestures.push(t=>{
    const f=Math.abs((t%4.73+4.73)%4.73-2.27);
    lids.node.visible=f<.114;
    lids.node.scale.y=1-THREE.MathUtils.smoothstep(f,.017,.114);
  });
}

/** Dense base with long, individual tresses. Keep the hair behind the
 * shoulders, lifting just the tips into the wind. */
export function mane(c:Costume,swatch:Rect,length:number,width:number,back:Rect) {
  const {axis:x,eyes:y,loft,head,curl}=c;
  loft(head,"hair",[
    [y-150,x-12,x+12,21,-45],[y-133,x-84,x+84,72,-48],
    [y-90,x-117,x+117,107,-56],[y-27,x-125,x+125,105,-58],
    [y+91,x-141,x+141,78,-105],[y+198,x-width,x+width,78,-135],
    [y+length*.77,x-width,x+width,59,-195],[y+length*.94,x-width*.86,x+width*.86,19,-243],
    [y+length,x-width*.54,x+width*.54,1,-247],
  ],{patch:swatch,back,folds:.044,segments:24,refine:2});
  for(const mirror of [false,true]) for(let i=0;i<11;i++) {
    const u=i/10, a=2.4*i;
    const root=x+104-u*102, tip=length*(1+.085*Math.cos(a));
    const spread=width*(1-u*.91);
    const bend=Math.sin(a)*31;
    curl(head,"hair",swatch,19+7*Math.cos(a),.45,[
      [root,y-85,-47-99*u],[x+121-u*110,y+57,-74-u*111],
      [x+spread+37,y+184,-115-u*125],[x+spread+bend,y+.61*tip,-184-u*99],
      [x+spread-bend*.52,y+.85*tip,-210-u*106],[x+spread+1.4*bend,y+tip,-276-u*58],
    ],mirror);
  }
}
