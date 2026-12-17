// Local +X is the bow, +Z is starboard. Use the same dimensions for the
// model, the moving support under each traveller and proximity on the server.
export const SHIP_SCALE=2.3, HALF_LENGTH=20.5, HELM=-15, SECTIONS=64;
export const beamAt=(x:number)=>6*(1-(x/HALF_LENGTH)**4*(x>0 ? .994 : .33));
export function withinDeck(x:number,z:number) {
  return Math.abs(x)<=HALF_LENGTH+.03 && Math.abs(z)<=beamAt(x)+.04;
}

const smooth=(t:number)=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const levels=Array.from({length:SECTIONS+1},(_,i)=>{
  const x=(i/SECTIONS*2-1)*HALF_LENGTH;
  return 5.1+2.9*smooth((-x-7)/5)+1.85*smooth((x-11.5)/(HALF_LENGTH-11.5));
});

export function deckAt(x:number) {
  // Match the triangles between stations exactly. Even a small difference
  // here would make idle feet creep down a slope with every roll.
  const at=Math.min(SECTIONS,Math.max(0,(x/HALF_LENGTH+1)*SECTIONS/2));
  const i=Math.min(SECTIONS-1,Math.floor(at));
  return levels[i]+(levels[i+1]-levels[i])*(at-i);
}
