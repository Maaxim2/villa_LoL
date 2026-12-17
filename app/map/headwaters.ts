// Each line starts at the centre of a spring. The distances to its lip
// and from there to the sea follow the southward course of the stream.
export type Stream = {
  x:number; z:number; level:number; radius:number; breadth:number; lip:number; reach:number; width:number; bend:number;
};
export const streams:readonly Stream[]=[
  {x:389, z:401, level:54, radius:13, breadth:1.04, lip:29, reach:36, width:19, bend:-6},
  {x:451, z:383, level:44, radius:12, breadth:.74, lip:24, reach:37, width:16, bend:4},
  {x:601, z:651, level:37, radius:12, breadth:.83, lip:29, reach:35, width:15, bend:-4},
  {x:799, z:705, level:40, radius:13, breadth:.96, lip:25, reach:26, width:18, bend:5},
  {x:912, z:620, level:35, radius:15, breadth:1, lip:32, reach:40, width:21, bend:-7},
  {x:1303,z:613, level:48, radius:14, breadth:.79, lip:25, reach:36, width:20, bend:6},
  {x:1351,z:249, level:66, radius:16, breadth:.9, lip:20, reach:40, width:26, bend:3},
  // Outer coves, from the sheltered southern beaches to the glacial shelf.
  {x:-418,z:1262,level:45,radius:14,breadth:1.04,lip:29,reach:41,width:21,bend:5},
  {x:-238,z:-90,level:91,radius:17,breadth:.92,lip:24,reach:49,width:26,bend:4},
  {x:918,z:1298,level:65,radius:14,breadth:1.1,lip:26,reach:40,width:20,bend:-5},
  {x:1798,z:922,level:53,radius:13,breadth:.87,lip:23,reach:45,width:17,bend:3},
  {x:1898,z:-294,level:64,radius:16,breadth:.9,lip:24,reach:41,width:25,bend:-4},
];

const smooth=(t:number)=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const ripple=(s:Stream,d:number)=>s.breadth*(1+.085*Math.cos(d*.47+s.x)+.059*Math.sin(d*.27+s.z));

// Keep the outlet's downward velocity through the lip. Four map units
// represent one metre, so gravity contributes 19.62 units per second²
// to the quadratic term of the trajectory.
export function discharge(s:Stream) {
  const drop=s.level*.09, lipLevel=s.level-drop;
  const descent=(.012+drop/s.lip)*s.reach;
  return {drop,lipLevel,descent,seconds:Math.sqrt((lipLevel-descent)/19.62)};
}

/** The terrain, vegetation and animated sheet share one cross section.
 * The pond narrows into a brook before opening up at the brink. */
export function course(s:Stream,d:number) {
  const approach=Math.max(0,Math.min(1,d/s.lip)), fall=Math.max(0,(d-s.lip)/s.reach);
  const x=s.x+s.bend*(smooth(approach)+fall*.37)+
    (1-smooth(Math.abs(d)/s.radius))*.34*s.bend*Math.sin(d*.27);
  const pond=s.radius*Math.sqrt(Math.max(0,1-(d/s.radius)**2))*ripple(s,d);
  const brook=s.width*(.29+.21*smooth((approach-.52)*2.1)+.09*fall);
  const half=d<0 ? pond : Math.max(pond,brook);
  // A slight gradient in the spring, rapids approaching the brink, then
  // constant horizontal velocity with gravity acting on the vertical axis.
  const {drop,lipLevel,descent}=discharge(s);
  const level=fall>0 ? (1-fall)*(lipLevel+(lipLevel-descent)*fall) :
    s.level-.012*(d-s.lip)-drop*approach*approach*(2-approach);
  return {x,level,half,fall};
}

/** The spring wells up near the rocky head of the pond, off the axis
 * of the outlet. Foam rings and the little jets use the same vent. */
export function spring(s:Stream) {
  const d=-s.radius*.48;
  const {x,level,half}=course(s,d);
  return {x:x-Math.sign(s.bend)*half*.19,z:s.z+d,level};
}

export function bankDistance(s:Stream,x:number,d:number) {
  const c=course(s,d), dx=Math.abs(x-c.x);
  return d<0 ? Math.hypot(dx/ripple(s,d),d)-s.radius : dx-c.half;
}

export function inStream(x:number,z:number,margin:number) {
  return streams.some(s=>Math.abs(x-s.x)<s.radius+12+margin &&
    z>=s.z-s.radius-margin && z<=s.z+s.lip+s.reach+margin && bankDistance(s,x,z-s.z)<margin);
}

/** Cut out a shallow bed, retain the raised outer rim, and undercut the
 * cliff behind the falling water. Never fill in the sea at the impact. */
export function riverBed(s:Stream,x:number,z:number,original:number) {
  const d=z-s.z, {level,fall}=course(s,d);
  const edge=bankDistance(s,x,d);
  // Keep the outside of an asymmetric pool elevated all around the vent,
  // including the narrow side where the ground may already be a cliff.
  const rim=Math.min(edge,Math.hypot(x-s.x,d)-s.radius);
  const blend=(1-smooth((rim-8)/6))*(1-smooth((fall-.82)/.32));
  if(!blend) return original;
  const bed=level+Math.min(2.6,Math.max(-3.3,(edge+.35)*.72));
  const ledge=bed+(Math.min(original,Math.max(-8,level-4-16*fall))-bed)*smooth(fall*5);
  return original+(ledge-original)*blend;
}
