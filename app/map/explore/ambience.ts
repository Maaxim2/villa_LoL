import { MathUtils } from "three";
import { course, streams } from "../headwaters";
import { CELL, GRID, PAD, groundY, mulberry32, peaks, type Terrain } from "../terrain";
import { lands } from "../trail";
import type { Pose } from "./movement";
import type { Navigation } from "./sailing";

const { clamp, smoothstep }=MathUtils;
const preference="villa:explorationVolume";
const directions=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
const craters=peaks.filter(p=>p[4]);
const falls=streams.map(s=>{
  const d=s.lip+s.reach;
  return {x:course(s,d).x,z:s.z+d,height:s.level};
});

type Place="coast"|"room"|"zaun";
type Listener=Pick<Pose,"x"|"z"|"bodyY"|"yaw"|"speed"|"vy"|"flying">;

/** Source gains follow the actual terrain. Listen out towards both
 * the beach and the foot of the nearest waterfall, even from a pier. */
export function soundscape(t:Terrain,p:Listener,wet:number,place:Place,ship:Navigation,piloting=false) {
  const {x,z,yaw,bodyY:y}=p;
  const outside=place==="coast";
  const air=outside ? 1-wet : 0;
  const inland=outside && groundY(t,x,z)>0;
  const cell=Math.round((z+PAD)/CELL)*GRID.w+Math.round((x+PAD)/CELL);
  const region=inland ? lands[t.zone[cell]]?.id : undefined;
  const exposed=region==="targon" || region==="noxus";
  let distance=Infinity,pan=0;
  if(air>0 && y<145) {
    // Breakers live on the water's edge. From a boat look for land,
    // from a meadow look for water. Average the nearest bearings.
    for(const r of [12,26,44,68,96,132,162]) {
      let n=0,dx=0,dz=0;
      for(const [u,v] of directions) {
        if((groundY(t,x+u*r,z+v*r)>0)===inland) continue;
        dx+=u;
        dz+=v;
        n++;
      }
      if(n) {
        distance=Math.hypot(y,r);
        pan=(dx*Math.cos(yaw)+dz*Math.sin(yaw))/n*Math.min(.68,r/65);
        break;
      }
    }
  }
  let waterfall=0,fallPan=0;
  if(air>0) for(const f of falls) {
    const dx=f.x-x,dz=f.z-z;
    const range=Math.hypot(dx,dz,Math.max(0,y-f.height),Math.min(y,0));
    const gain=1-smoothstep(range,7,143);
    if(gain>waterfall) {
      waterfall=gain;
      fallPan=clamp((dx*Math.cos(yaw)+dz*Math.sin(yaw))/Math.max(12,range),-.9,.9);
    }
  }
  const shore=air*(1-smoothstep(distance,22,167));
  const sea=inland ? shore : air*(1-smoothstep(Math.abs(y),14,145));
  let rumble=0;
  if(air>0) for(const [cx,cz,r] of craters) {
    const distance=Math.hypot(x-cx,z-cz,y-groundY(t,cx,cz));
    rumble=Math.max(rumble,air*(1-smoothstep(distance,r*.28,r*2.15)));
  }
  const altitude=smoothstep(y,32,260);
  const rush=smoothstep(Math.hypot(p.speed,p.vy),6,82);
  const hull=air*(1-smoothstep(Math.hypot(x-ship.x,z-ship.z,y-12),40,102));
  return {
    shore,sea,pan,waterfall:air*waterfall,fallPan,hull,wake:hull*smoothstep(Math.abs(ship.knots),0,28),
    wind:air*((exposed?.34:.21)+.53*altitude+(p.flying?.36:.12)*rush),rumble,
    motor:piloting ? air*(.28+.72*smoothstep(Math.hypot(p.speed,p.vy),0,148)) : 0,
    woods:(exposed ? 0 : inland ? air-.7*shore : .3*shore)*(1-altitude),
    wet,stroke:wet*smoothstep(Math.hypot(p.speed,p.vy),0,39),
    room:Number(!outside),machinery:Number(place==="zaun"),
  };
}
type Mix=ReturnType<typeof soundscape>;

/** All sources are local. Long, independent noise bands carry the swell
 * and gusts. Short calls and bubbles use the audio clock, not the FPS. */
function createMixer(context:AudioContext) {
  const rand=mulberry32(73519);
  const master=context.createGain();
  master.gain.value=0;
  master.connect(context.destination);
  const air=context.createBiquadFilter();
  air.type="lowpass";
  air.frequency.value=18000;
  air.Q.value=-4;
  air.connect(master);
  const noise=context.createBuffer(2,Math.round(context.sampleRate*6.37),context.sampleRate);
  for(let i=0;i<2;i++) {
    const channel=noise.getChannelData(i);
    for(let j=0;j<channel.length;j++) channel[j]=rand()*2-1;
  }
  const now=()=>context.currentTime;
  function ease(param:AudioParam,target:number,seconds=.14) {
    param.setTargetAtTime(target,now(),seconds);
  }
  function source() {
    const node=context.createBufferSource();
    node.buffer=noise;
    node.loop=true;
    node.playbackRate.value=.85+rand()*.3;
    node.start(now(),rand()*noise.duration);
    return node;
  }
  function band(hz:number,q:number,rate:number,depth:number,output:AudioNode=air) {
    const filter=context.createBiquadFilter();
    filter.type="bandpass";
    filter.frequency.value=hz;
    filter.Q.value=q;
    const level=context.createGain(),mod=context.createGain(),pan=context.createStereoPanner();
    level.gain.value=0;
    source().connect(filter).connect(mod).connect(pan).connect(level).connect(output);
    // Two incommensurate slow oscillations avoid a metronomic loop.
    const oscillators=[rate,rate*.617].map(f=>{
      const wave=context.createOscillator(), amount=context.createGain();
      wave.frequency.value=f;
      amount.gain.value=depth*(f===rate?.64:.36);
      wave.connect(amount).connect(mod.gain);
      wave.start();
      return wave;
    });
    return (gain:number,balance=0,throttle?:number)=>{
      if(throttle!==undefined) {
        ease(filter.frequency,hz*(.51+.49*throttle));
        ease(oscillators[0].frequency,rate*throttle);
        ease(oscillators[1].frequency,rate*throttle*.617);
      }
      ease(level.gain,gain);
      ease(pan.pan,balance);
    };
  }
  const wind=band(386,.79,.073,.64), swell=band(146,.64,.162,.52);
  const surf=band(1020,.69,.172,.84), foam=band(3850,.81,.19,.92);
  const falls=band(1740,.57,.53,.26), timber=band(173,3.8,.33,.79);
  const depth=band(92,.84,.127,.29,master), current=band(428,1.52,.68,.59,master);
  const hall=band(241,1.15,.087,.35,master), steam=band(1560,1.9,.215,.91,master);
  const magma=band(71,1.68,.37,.87);
  const propellers=band(156,2.1,16.5,.84);
  let state:Mix|undefined, night=false, nextCall=0, nextBreath=0;
  function note(start:number,frequencies:number[],duration:number,gain:number,pan:number,output:AudioNode) {
    const tone=context.createOscillator(),level=context.createGain(),position=context.createStereoPanner();
    position.pan.value=pan;
    tone.frequency.setValueCurveAtTime(frequencies,start,duration);
    level.gain.setValueAtTime(0,start);
    level.gain.linearRampToValueAtTime(gain,start+duration*.13);
    level.gain.exponentialRampToValueAtTime(.0001,start+duration);
    tone.connect(level).connect(position).connect(output);
    tone.start(start);
    tone.stop(start+duration+.01);
  }
  function bubbles(count:number,gain:number,delay=0) {
    const start=now()+delay;
    for(let i=0;i<count;i++) {
      const f=230+rand()**2*1250;
      note(start+rand()*.49,[f,f*1.14,f*1.31],.034+rand()*.083,
        gain*(.18+.82*rand()),rand()-.5,master);
    }
  }
  // The displaced water arrives first. The sheet of spray and the
  // individual drops land later, on either side of the swimmer.
  function wash(start:number,from:number,to:number,attack:number,duration:number,gain:number,pan:number) {
    const burst=source(), filter=context.createBiquadFilter(), level=context.createGain();
    const position=context.createStereoPanner();
    position.pan.value=pan;
    burst.connect(filter).connect(level).connect(position).connect(master);
    filter.type="bandpass";
    filter.Q.value=.72;
    filter.frequency.setValueAtTime(from,start);
    filter.frequency.exponentialRampToValueAtTime(to,start+duration*.81);
    level.gain.value=0;
    level.gain.setValueAtTime(0,start);
    level.gain.linearRampToValueAtTime(gain,start+attack);
    level.gain.exponentialRampToValueAtTime(.001,start+duration);
    burst.stop(start+duration+.01);
  }
  function details() {
    if(!state || context.state!=="running") return;
    const {shore,woods,wet,stroke,hull}=state;
    const t=now();
    if(wet>.2 && t>=nextBreath) {
      nextBreath=t+1.7+rand()*2.9-stroke;
      bubbles(7+Math.floor(rand()*8),(.041+.014*stroke)*wet);
    }
    if(t<nextCall) return;
    nextCall=t+3.8+rand()*6.2;
    const pan=rand()*1.6-.8;
    if(hull>.6 && rand()<.52) {
      // Short groans of the rigging under load.
      for(const f of [117,233,355]) note(t,[f,f*1.11,f*.94,f*1.08],.95,.016*hull,pan,air);
    } else if(night && woods>.18) {
      for(let i=0;i<6;i++) note(t+i*.128,[3660,3980,3880],.083,woods*.009,pan,air);
    } else if(!night && shore>.46) {
      const f=670+rand()*185;
      for(let i=0;i<2;i++) note(t+i*.56,[f*.75,f*1.22,f*1.17,f,.72*f],.5,.034*shore,pan,air);
    } else if(!night && woods>.25) {
      const f=1580+rand()*680;
      for(let i=0;i<3;i++) note(t+i*.23,[f,f*(1.19+rand()*.5),.96*f],.14,.026*woods,pan,air);
    }
  }
  const interval=window.setInterval(details,400);
  return {
    context,
    level(volume:number) { ease(master.gain,.78*(volume/100)**1.5,.035); },
    mix(m:Mix,dark:boolean) {
      state=m;
      night=dark;
      ease(air.frequency,18000*Math.pow(.022,m.wet),.043);
      wind(.42*m.wind);
      propellers(m.motor ? .26+.32*m.motor : 0,0,m.motor);
      swell(.35*m.sea+.12*m.shore+.14*m.wake,m.pan*.35);
      surf(.1*m.shore+.023*m.sea+.08*m.wake,m.pan);
      foam(.035*m.shore+.007*m.sea+.037*m.wake,m.pan*.67);
      falls(.21*m.waterfall,m.fallPan);
      timber(m.hull*.22);
      magma(.85*m.rumble);
      depth(m.wet*.87);
      current(m.wet*.13+m.stroke*.29);
      hall(.12*m.room+.16*m.machinery);
      steam(.063*m.machinery);
    },
    splash(strength:number,emerging:boolean) {
      const t=now();
      wash(t,emerging?114:370,emerging?490:92,.054,.78,.76*strength,0);
      for(const side of [-1,1]) {
        const delay=side<0?.035:.078;
        const end=emerging ? 4100 : 280;
        wash(t+delay,1360+rand()*1380,end,.068+rand()*.046,.71,.18*strength,side*.57);
        wash(t+delay+.17,emerging?5100:830,end*.53,.11,.73,.081*strength,side*.77);
      }
      bubbles(emerging?9:24,.072*strength,emerging?.02:.17);
    },
    dispose() {
      window.clearInterval(interval);
      void context.close().catch(()=>{});
    },
  };
}

export function ambience(t:Terrain) {
  let mixer:ReturnType<typeof createMixer>|undefined;
  let volume=55, last=-Infinity, active=false;
  let latest:Mix|undefined, dark=false;
  const Audio=typeof window!=="undefined"
    ? window.AudioContext ?? (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
    : undefined;
  const supported=!!Audio;
  if(supported) try {
    const stored=localStorage.getItem(preference);
    if(stored!==null && Number.isFinite(+stored)) volume=clamp(+stored,0,100);
  } catch { /* The preference still works for this visit. */ }
  function resume() {
    if(!Audio || !active || !volume || document.hidden) return;
    if(!mixer) {
      let context:AudioContext|undefined;
      try {
        context=new Audio();
        mixer=createMixer(context);
        mixer.level(volume);
        if(latest) mixer.mix(latest,dark);
        last=-Infinity;
      } catch {
        void context?.close().catch(()=>{});
        return;
      }
    }
    if(mixer.context.state!=="running") void mixer.context.resume().catch(()=>{});
  }
  function visibility() {
    if(document.hidden) void mixer?.context.suspend().catch(()=>{});
    else resume();
  }
  function silence() {
    mixer?.dispose();
    mixer=undefined;
  }
  return {
    supported,
    get volume() { return volume; },
    setVolume(value:number) {
      volume=clamp(value,0,100);
      try { localStorage.setItem(preference,String(volume)); } catch {}
      if(!volume) silence();
      else if(mixer) mixer.level(volume);
      else resume();
    },
    open() {
      if(!supported || active) return;
      active=true;
      document.addEventListener("visibilitychange",visibility);
      // Boarding can originate in the 2D chart before WebGL is ready.
      // Retry on a trusted input if autoplay was blocked.
      window.addEventListener("pointerdown",resume);
      window.addEventListener("keydown",resume);
      resume();
    },
    update(p:Pose,wet:number,place:Place,ship:Navigation,night:boolean,splash:number,piloting=false) {
      if(!active) return;
      if(splash) mixer?.splash(splash,p.vy>0);
      const time=performance.now()/1000;
      if(latest && latest.wet===wet && night===dark && time-last<.09 && latest.room===Number(place!=="coast")) return;
      last=time;
      dark=night;
      latest=soundscape(t,p,wet,place,ship,piloting);
      mixer?.mix(latest,night);
    },
    close() {
      if(!active) return;
      active=false;
      latest=undefined;
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pointerdown",resume);
      window.removeEventListener("keydown",resume);
      silence();
    },
  };
}
