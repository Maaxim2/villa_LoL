/** Keep an isolated GPU stall from turning into one large camera or
 * collision step. Recover the elapsed time over subsequent frames. */
export function motionStep() {
  let previous=0,pending=0;
  return (elapsed:number)=>{
    if(elapsed<=0) {
      previous=pending=0;
      return 0;
    }
    // At a sustained low frame rate allow the full simulation step.
    // Never queue more than 100 ms or replay time spent in a hidden tab.
    const dt=Math.min(.15,elapsed);
    const limit=Math.max(.05,previous*2);
    const step=Math.min(.15,limit,dt+Math.min(pending,dt*.2));
    pending=elapsed>.5 ? 0 : Math.min(.1,Math.max(0,pending+dt-step));
    previous=dt;
    return step;
  };
}

/** Measure only intervals between moving frames. The ambient loop is
 * intentionally slower and must not affect the rendering budget. */
export function renderBudget() {
  // The first step also drops multisampling on the opaque world, keeping
  // most of the linear resolution for faces, textiles and lettering.
  const scale=[1,.92,.78,.65];
  let tier=0,last=0,elapsed=0,samples=0,late=0,fast=0;
  function reset() {
    last=elapsed=samples=late=fast=0;
  }
  function frame(time:number,moving:boolean) {
    const gap=time-last;
    if(!moving || !last || gap>500 || gap<=0) {
      // Keep time already measured on short walks. Skip the pause and
      // the first frame back so neither counts towards recovery.
      last=moving ? time : 0;
      return false;
    }
    last=time;
    // Bound the weight of an isolated stall without ignoring a machine
    // that actually takes more than 150 ms for every frame.
    const dt=Math.min(80,gap);
    samples++;
    elapsed+=dt;
    if(dt>20) late++;
    if(elapsed<850 || samples<12) return false;

    const mean=elapsed/samples;
    // At 60 Hz a missed refresh every fifth frame already means 50 fps.
    const slow=(late>samples*.3 && mean>18) || (late>samples*.16 && mean>19);
    // Leave ample headroom before increasing the workload. Avoid alternating
    // allocations when one direction is much more expensive than the other.
    // On a display capped at 60 Hz a healthy frame still takes 16.7 ms.
    // Recover more cautiously there than on a high-refresh display.
    fast=mean<17.5 && late<samples*.045 ? fast+elapsed*(mean<13?1:.35) : 0;
    samples=elapsed=late=0;
    if(slow && tier<scale.length-1) tier++;
    else if(fast>6500 && tier>0) tier--;
    else return false;
    reset();
    return true;
  }
  return {frame,reset,get scale(){return scale[tier];}};
}

/** Keep the atlas and the HTML overlay independent of the 3D budget. */
export function pixelRatio(w:number,h:number,dpr:number,scale:number) {
  const native=Math.min(dpr,Math.sqrt(3000000/(w*h)));
  const floor=Math.min(native,Math.sqrt(810000/(w*h)),1);
  return Math.max(floor,native*scale);
}

export function rayScale(width:number,height:number,small:boolean) {
  // Secondary light is reconstructed against the original depth buffer.
  return Math.min(small?.32:.44,Math.sqrt((small?110000:320000)/(width*height)));
}
