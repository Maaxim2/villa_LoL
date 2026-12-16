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

/** The atlas has its own, fixed budget. Its markers use CSS coordinates. */
export function atlasRatio(w:number,h:number,dpr:number) {
  return Math.min(1.75,dpr,Math.sqrt(3000000/(w*h)));
}

/** Ratios are per CSS pixel. Always include a 1:1 display step if it fits.
 * Start near 1440p at most, then let measured frame times earn extra detail.
 * Phones can use their physical pixels but never supersample them. */
export function resolutionPlan(w:number,h:number,dpr:number,small:boolean,maxSide:number) {
  const fit=(pixels:number)=>Math.sqrt(pixels/(w*h));
  const ceiling=Math.min(dpr*(small?1:2),fit(small?2400000:3840*2160),maxSide/Math.max(w,h));
  const native=Math.min(dpr,ceiling);
  const floor=Math.min(native,Math.max(Math.min(fit(810000),1),Math.min(native,fit(3000000))*.65));
  const target=Math.min(ceiling,small?2:dpr*1.25,fit(small?1500000:2560*1440));
  // Prefer meaningful sizes (display, start and limits) to a nearby
  // fractional step. Don't reallocate two nearly identical buffers.
  const levels=[native];
  const steps=[.4,.48,.5625,2/3,.75,.875,1.125,1.25,1.4,1.6,1.8];
  for(const ratio of [ceiling,target,floor,...steps.map(step=>native*step)]) {
    if(ratio<floor || ratio>ceiling || levels.some(r=>Math.abs(r-ratio)<ratio*.04)) continue;
    levels.push(ratio);
  }
  levels.sort((a,b)=>a-b);
  const initial=levels.reduce((best,r,i)=>Math.abs(r-target)<Math.abs(levels[best]-target)?i:best,0);
  return {levels,initial,native};
}

/** Measure only intervals between moving frames. The ambient loop is
 * intentionally slower and must not affect the rendering budget. */
export function renderBudget({levels,initial,native}:ReturnType<typeof resolutionPlan>) {
  const display=Math.min(levels[initial],native);
  let tier=initial,last=0,elapsed=0,samples=0,late=0,stalls=0,fast=0;
  let sinceRaise=Infinity,retry=0;
  let wasSlow=false;
  function reset() {
    last=elapsed=samples=late=stalls=fast=0;
    wasSlow=false;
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
    if(dt>32) stalls++;
    if(elapsed<850 || samples<12) return false;

    const mean=elapsed/samples,missed=late/samples;
    sinceRaise+=elapsed;
    retry=Math.max(0,retry-elapsed);
    // Drop surplus pixels first. Go below native only for sustained
    // misses, with a larger step when the game is already below 35 fps.
    const extra=tier>initial && levels[tier]>native;
    const slow=mean>(extra?17.8:19) || (missed>.16 && mean>(levels[tier]>native?17:18));
    // Resizing the drawing buffer can itself stall a frame. Confirm a
    // brief slowdown in a second window unless almost every frame is late.
    const reduce=slow && (wasSlow || mean>28 || missed>.85);
    wasSlow=slow;
    // On high-refresh displays, short and long intervals can alternate
    // even above 70 fps. Count the long tail before blocking recovery.
    const stable=(mean<17.5 && missed<.055) || (mean<15.5 && stalls<samples*.045);
    const spare=mean<12 && missed<.17 && stalls<samples*.025;
    const restoring=levels[tier]<native || tier<initial;
    // At 60 or 75 Hz vsync can mask spare capacity. Allow a cautious
    // probe after 10.5 seconds of motion without a single late frame.
    const gain=restoring || spare ? elapsed : mean<17 && !late ? elapsed*.4 : 0;
    fast=stable && gain ? fast+gain : 0;
    samples=elapsed=late=stalls=0;
    if(reduce && tier>0) {
      // If a promotion immediately fails, wait before trying it again.
      if(sinceRaise<3500) retry=15000;
      sinceRaise=Infinity;
      tier=Math.max(0,tier-(mean>28?2:1));
    } else if(tier<levels.length-1 && !retry && fast>=(restoring?2400:4200)) {
      tier++;
      sinceRaise=0;
    } else return false;
    reset();
    return true;
  }
  return {
    frame,reset,
    get ratio(){return levels[tier];},
    // Preserve faces, the player's silhouette and moving effects at the
    // display resolution during a moderate drop in scenery resolution.
    get foreground(){
      const ratio=levels[tier];
      return tier>0 && ratio>=display*.75 ? Math.max(display,ratio) : ratio;
    },
  };
}

export function rayScale(width:number,height:number,small:boolean) {
  // Secondary light is reconstructed against the original depth buffer.
  return Math.min(small?.32:.44,Math.sqrt((small?110000:320000)/(width*height)));
}
