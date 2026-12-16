import * as THREE from "three";
import { GRID, SPAN, groundY, mulberry32, noise, type Terrain } from "./terrain";
import { WORLD } from "./trail";
import { localLighting, screenRays } from "./rayTracing";
import type { LocalLightUniforms } from "./travellerShadow";
import { horizonColor, lightPosition, skySample } from "./explore/sky";

export const streams = [
  [352,427,21], [437,410,19], [595,676,17], [807,724,19],
  [888,642,24], [1292,646,22], [1330,260,32],
] as const;

// Periodic, bilinearly filtered noise. The frequencies and directions are
// independent, so ripples travel across the swell without sliding the shore.
function currents() {
  const size = 256;
  const rand = mulberry32(321);
  const texture = new THREE.DataTexture(Uint8Array.from({ length:size*size },()=>rand()*255),size,size,THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Two overlapping wave spectra, stored as XY slopes. Integer wave
 * numbers make every edge periodic. Build once when walking onto the
 * map, then the GPU can advect the two bands at different speeds. */
function waveSlopes() {
  const n=256,rand=mulberry32(318),data=new Float32Array(n*n*4);
  const wave=Float32Array.from({length:n},(_,i)=>Math.sin(i*2*Math.PI/n));
  for(let i=0;i<96;i++) {
    const band=i%2, frequency=(band?9:2)*6**rand();
    const angle=(rand()-.5)*2.34+band*.77;
    const x=Math.round(Math.sin(angle)*frequency), z=Math.round(Math.cos(angle)*frequency);
    const phase=Math.floor(rand()*n), amplitude=(.015+.043*rand())/frequency;
    for(let b=0;b<n;b++) for(let a=0;a<n;a++) {
      const slope=wave[(phase+x*a+z*b)&255]*amplitude;
      const j=4*(b*n+a)+2*band;
      data[j]+=slope*x;
      data[j+1]+=slope*z;
    }
  }
  const texture=new THREE.DataTexture(Uint8Array.from(data,v=>THREE.MathUtils.clamp(128+v*127,0,255)),n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return texture;
}

const field = `
  uniform float elapsed;
  uniform float night;
  uniform sampler2D randomField;
  float swell(vec2 p) { return texture2D(randomField,(p+.5)/256.).r; }
`;

function ocean(t:Terrain, uniforms:ReturnType<typeof waterUniforms>, coast:THREE.Texture, depth:THREE.DepthTexture, lights:LocalLightUniforms) {
  const viewport=new THREE.Vector2();
  const depths = new THREE.DataTexture(Uint8Array.from(t.height, h => THREE.MathUtils.clamp(216+h*3,0,255)),GRID.w,GRID.h,THREE.RedFormat);
  depths.minFilter = depths.magFilter = THREE.LinearFilter;
  depths.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    defines:{RAY_STEPS:16,LAMP_COUNT:lights.lampColors.value.length},
    uniforms: {
      ...uniforms, ...lights, viewport:{value:viewport}, depths: { value:depths }, coast: { value:coast },
      distances:{value:depth}, tracing:{value:false}, source:{value:lightPosition(false)},
      cloudPhoto:{value:null}, waveField:{value:null},
      span: { value:new THREE.Vector2(SPAN.w,SPAN.h) },
    },
    vertexShader:`
      varying vec2 at;
      void main(){
        at = position.xy * vec2(1., -1.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      ${field}
      ${skySample}
      ${screenRays}
      ${localLighting}
      uniform bool tracing;
      uniform vec3 source;
      uniform sampler2D depths;
      uniform sampler2D coast;
      uniform sampler2D waveField;
      uniform vec2 span, viewport;
      varying vec2 at;
      void main(){
        vec2 p = (at*(1.-1./vec2(textureSize(depths,0))))/span+.5;
        float outside = length(max(abs(at)-span*.5,0.));
        float shelf = texture2D(depths,p).r * (1.-smoothstep(0.,60.,outside));
        float t = elapsed;
        vec2 wind = vec2(t*.54,-t*.43);
        float swellA = swell(at*vec2(.012,.029)+wind*.19);
        float swellB = swell(at*.046-wind*.31);
        vec2 uv = at*vec2(.081,.24) + swellA*2.35 + swellB*.67;
        float ripple = swell(uv+wind)*.53 + swell(uv*2.1-wind.yx*1.52)*.31
                     + swell(uv*5.+wind*2.)*.16;
        float d = shelf + (swellB-.5)*.056 + (ripple-.5)*.089;
        vec3 deep = mix(vec3(.002,.047,.107),vec3(.001,.013,.046),night);
        vec3 shallows = mix(vec3(.008,.53,.58),vec3(.002,.318,.43),night);
        vec3 sea = mix(deep,shallows,pow(clamp(d,0.,1.),2.46));
        sea *= .48 + swellA*.56 + swellB*.31 + (ripple-.5)*.45;
        // Wave fronts propagate up the bathymetry. Breakers linger in recesses.
        float foamNoise = swell(uv*2.8+wind*.78+ripple);
        float pulse = fract((.84-d)*6.+t*.41+swellA*.62);
        float breaker = (1.-smoothstep(.0,.21,abs(pulse-.5)))*smoothstep(.42,.8,d);
        float foam = smoothstep(.775,.858,d)*(.38+foamNoise)
          + breaker*(.15+foamNoise*.72)*smoothstep(.16,.62,swellB)
          + (1.-smoothstep(.0,.022,abs(d-.74)))*(.14+foamNoise*.32);
        sea += vec3(.54,.87,.96)*foam*mix(.92,.65,night)*(isOrthographic?1.:.34);
        vec2 slope = vec2(dFdx(ripple),dFdy(ripple));
        vec3 view = normalize(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z));
        float distanceToEye = 1. / gl_FragCoord.w;
        if (!isOrthographic) view = normalize(cameraPosition-vec3(at.x,0.,at.y));
        vec3 n = normalize(vec3(slope.x,1.,slope.y));
        if(!isOrthographic) {
          vec2 slow=texture2D(waveField,at/39.+wind*.068).rg-.5;
          vec2 fast=texture2D(waveField,at/23.-wind.yx*.039+slow*.035).ba-.5;
          vec2 gradient=slow*1.41+fast*.87+vec2(swellB-.5,ripple-.5)*.11;
          n=normalize(vec3(gradient.x,1.,gradient.y));
        }
        vec3 light = normalize(isOrthographic ? vec3(mix(-.43,.44,night),.8,-.94) : source);
        float spec = pow(max(0.,dot(n,normalize(light+view))),54.);
        float farSide = smoothstep(-580.,360.,-dot(at,view.xz));
        vec3 sky = mix(vec3(.68,.87,1.),vec3(.25,.58,.91),night);
        if(!isOrthographic) {
          sea *= mix(.83,.41,night);
          sky = mix(vec3(.39,.66,.92),vec3(.041,.125,.31),night);
        }
        sea += sky*(.003+farSide*farSide*.035)*(.38+ripple)*(.55+.98*spec);
        sea += sky*(.037 + .57*spec)*smoothstep(.62,.85,ripple+slope.y*.43);
        // Distorted, distance-faded reflections below the visible shoreline.
        vec2 screen = gl_FragCoord.xy / viewport;
        float scale = projectionMatrix[1][1]*.5/distanceToEye;
        float travel = (6.+(ripple+.21*foamNoise)*78.)*scale;
        vec2 lookup = screen+vec2((swellB+ripple-1.)*.15,1.)*travel;
        if(!isOrthographic) {
          float bottom=eyeDistance(textureLod(distances,screen,0.).x);
          float gap=max(0.,bottom-distanceToEye);
          float froth=(1.-smoothstep(.0,1.43,gap))*smoothstep(.12,.81,foamNoise+ripple*.5);
          vec3 reflected=reflect(-view,n);
          float fresnel=.026+.92*pow(1.-clamp(dot(n,view),0.,1.),4.);
          vec3 clouds=cloudsAt(reflected,source,2.4);
          sea=mix(sea,clouds,fresnel*(1.-min(1.,foam*.67)));
          sea+=vec3(.48,.73,.81)*froth*mix(.74,.37,night);
          travel=(1.74+min(7.,gap*.42))*scale;
          lookup=screen+vec2(n.x*1.1,1.+n.z*1.35)*travel;
        }
        if (tracing) {
          vec3 eye=(viewMatrix*vec4(at.x,.28,at.y,1.)).xyz;
          vec3 wave=isOrthographic?normalize(vec3(swellB-.5,6.8,ripple-.5)):n;
          if(!isOrthographic && distanceToEye<175.) {
            sea*=1.-.61*travellerShade(eye,0);
            sea+=lanternLight(eye,mat3(viewMatrix)*wave,.55)*(.055+.1*ripple)
              *(1.-smoothstep(115.,175.,distanceToEye));
          }
          // Beyond the harbour, fade the short-range reflection into the
          // reflected sky instead of marching rays all the way to the horizon.
          float nearWater=isOrthographic ? 1. : 1.-smoothstep(185.,415.,distanceToEye);
          if(nearWater>0.) {
            vec3 ray=mat3(viewMatrix)*reflect(-view,wave);
            vec3 hit=traceRay(eye,ray,clamp(115.+distanceToEye*.31,115.,465.),3.);
            if(hit.z>0.) {
              vec3 mirror=textureLod(coast,hit.xy,1.2).rgb;
              float fresnel=.27+.59*pow(1.-clamp(dot(wave,view),0.,1.),3.);
              sea=mix(sea,mirror,nearWater*hit.z*fresnel*(1.-smoothstep(.41,1.,foam)));
              sea+=mirror*nearWater*hit.z*max(0.,ripple-.38)*.5;
            }
          }
        } else {
          vec4 reflection=textureLod(coast,clamp(lookup,.0,1.),1.8);
          float weight=reflection.a*clamp(1.-travel/(scale*99.),0.,1.)*(1.-smoothstep(.92,1.,lookup.y));
          sea = mix(sea,reflection.rgb*.58,weight*.47);
          sea += reflection.rgb*weight*max(0.,ripple-.39)*1.5;
        }
        if (!isOrthographic) {
          vec3 horizon = ${horizonColor};
          // Short cross-waves only resolve near eye level. Their normals
          // break up reflections and the edge of the surf along the quays.
          vec2 crossUV = at*vec2(.57,1.43) + 1.6*ripple + swellA;
          float chop = swell(crossUV-wind*1.72)*.67 + swell(crossUV*2.85+wind*2.43)*.33;
          float local = 1.-smoothstep(42.,215.,distanceToEye);
          sea *= 1.+(chop-.5)*local*.76;
          sea += local*smoothstep(.71,.91,chop)*sky*(.16+.42*foam);
          vec3 reflected = reflect(-view,n);
          float shine = pow(max(0.,dot(light,reflected)),188.);
          sea += mix(vec3(1.,.72,.38),vec3(.23,.52,.86),night)*shine*1.84;
          sea = mix(sea,horizon,clamp(.12*pow(1.-view.y,4.)+smoothstep(370.,1830.,distanceToEye),0.,1.));
        }
        gl_FragColor = vec4(sea,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(12000,12000),material);
  // The water is drawn on the canvas, which can be sharper than the
  // cached coast. Keep foam, depth tests and reflections in screen space.
  sea.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(viewport);};
  sea.rotation.x = -Math.PI/2;
  return {sea,depths};
}

function waterUniforms() {
  return { elapsed:{value:0}, night:{value:0}, randomField:{value:currents()} };
}

export function runningWater(scene:THREE.Scene,t:Terrain, coast:THREE.Texture, depth:THREE.DepthTexture, lights:LocalLightUniforms) {
  const uniforms = waterUniforms();
  const { sea, depths } = ocean(t,uniforms,coast,depth,lights);
  let slopes:THREE.DataTexture|undefined;
  scene.add(sea);
  const fall = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`
      varying vec2 channel;
      void main(){
        channel = vec2(uv.x,1.-uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${field}
      varying vec2 channel;
      void main() {
        vec2 uv=channel;
        // A parcel of water accelerates from the crest. Advection follows
        // equal time, so lower streaks stretch instead of changing direction.
        float travel = sqrt(uv.y+.025)*1.16 - elapsed*.85;
        float u = uv.x + .019*swell(vec2(uv.x*4.,travel*5.));
        float ribbon = swell(vec2(u*19.,travel*6.));
        float details = swell(vec2(u*54.,travel*15.));
        float ribbons = ribbon*.58+details*.42;
        float foot = smoothstep(.68,1.,uv.y);
        float edge = smoothstep(.0,.13,min(uv.x,1.-uv.x));
        vec3 flow = mix(vec3(.009,.17,.265),vec3(.42,.94,1.),smoothstep(.05,.72,ribbons));
        flow = mix(flow,vec3(.91,.99,1.),smoothstep(.48,.84,ribbons+foot*.24));
        float opacity = smoothstep(.0,.16,uv.y)*edge*(.45+ribbons*.64+foot*.3);
        gl_FragColor=vec4(flow*mix(vec3(1.),vec3(.55,.79,1.),night),opacity);
        #include <colorspace_fragment>
      }`,
  });
  fall.forceSinglePass = true;
  const rand = mulberry32(43);
  const spray:number[] = [], motion:number[] = [];
  for(const [x,y,width] of streams) {
    const rows = 50, cols = width*2;
    const g = new THREE.PlaneGeometry(1,1,cols,rows);
    const pos = g.attributes.position;
    for(let i=0;i<=cols;i++) {
      const u=i/cols;
      const X = (d:number) => x + width*u + Math.sin(.14*d)*1.5;
      const height = (d:number) => groundY(t,X(d),y+d);
      let end=0;
      while(end<90 && height(end)>0) end++;
      for(let j=0;j<20;j++) {
        spray.push(X(end)-WORLD.w/2,.7,y+end+2-WORLD.h/2);
        motion.push(rand(),(rand()-.5)*8,rand()*8+2,rand()*11+.6);
      }
      // Work uphill from the plunge pool. Keep the surface above ridges
      // between terrain samples and let it clear ledges in a continuous sheet.
      let surface=0;
      for(let j=rows;j>=0;j--) {
        const v=j/rows, d=-34+(end+36)*v;
        const x0=X(d), z0=y+d+1.5;
        const lip=Math.max(height(d), groundY(t,x0-1,z0), groundY(t,x0+1,z0));
        const rough=(noise(u*8,v*6)*.46+1.85)*Math.min(1,(rows-j)*.3);
        surface=j===rows ? 0 : Math.max(lip+rough, surface+.035);
        pos.setXYZ(j*(cols+1)+i,x0-WORLD.w/2,surface,z0-WORLD.h/2);
      }
    }
    scene.add(new THREE.Mesh(g,fall));
  }
  const mist = new THREE.BufferGeometry();
  mist.setAttribute("position",new THREE.Float32BufferAttribute(spray,3));
  mist.setAttribute("motion",new THREE.Float32BufferAttribute(motion,4));
  const drops = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms,
    vertexShader:`
      uniform float elapsed;
      attribute vec4 motion;
      varying float opacity;
      void main(){
        float phase = fract(motion.x+elapsed*(2.5-.114*motion.z));
        vec3 p = position + vec3(phase*motion.y,4.*motion.z*phase*(1.-phase),phase*motion.w);
        opacity = (1.-phase*phase)*.72;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize = clamp(1.+projectionMatrix[1][1]*570./gl_Position.w,1.4,8.);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.76,.97,1.,opacity*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Points(mist,drops));
  return {
    setSky(photo:THREE.Texture) {
      sea.material.uniforms.cloudPhoto.value=photo;
      sea.material.uniforms.waveField.value=slopes??=waveSlopes();
    },
    setTracing(on:boolean) { sea.material.uniforms.tracing.value=on; },
    setNight(night:boolean) {
      uniforms.night.value = Number(night);
      sea.material.uniforms.source.value=lightPosition(night);
    },
    animate(seconds:number) { uniforms.elapsed.value = seconds; },
    dispose() { slopes?.dispose(); depths.dispose(); uniforms.randomField.value.dispose(); },
  };
}
