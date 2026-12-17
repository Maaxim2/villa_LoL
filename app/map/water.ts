import * as THREE from "three";
import { GRID, SPAN, mulberry32, type Terrain } from "./terrain";
import { course, discharge, spring, streams } from "./headwaters";
import { WORLD } from "./trail";
import { localLighting, screenRays } from "./rayTracing";
import type { LocalLightUniforms } from "./travellerShadow";
import { lightPosition, skySample } from "./explore/sky";
import { oceanGrid, surfaceWaves, waveHeight } from "./swell";
import { oceanLight, oceanVertex } from "./ocean";
import type { Navigation } from "./explore/sailing";

export { streams } from "./headwaters";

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
      cloudPhoto:{value:null}, waveField:{value:null}, caustics:{value:null},
      impact:{value:new THREE.Vector4()},splash:{value:0},ship:{value:new THREE.Vector4()},
      span: { value:new THREE.Vector2(SPAN.w,SPAN.h) },
    },
    vertexShader:oceanVertex,
    fragmentShader:`
      ${field}
      ${skySample}
      ${screenRays}
      ${localLighting}
      uniform bool tracing;
      uniform vec3 source;
      uniform sampler2D depths;
      uniform sampler2D coast;
      uniform vec2 span, viewport;
      varying vec2 at;
      ${oceanLight}
      void main(){
        vec2 p = (at*(1.-1./vec2(textureSize(depths,0))))/span+.5;
        float outside = length(max(abs(at)-span*.5,0.));
        float shelf = texture2D(depths,p).r * (1.-smoothstep(0.,60.,outside));
        if(!isOrthographic) {
          gl_FragColor=vec4(oceanColor(shelf),1.);
          #include <colorspace_fragment>
          return;
        }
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
        sea += vec3(.54,.87,.96)*foam*mix(.92,.65,night);
        vec2 slope = vec2(dFdx(ripple),dFdy(ripple));
        vec3 view = normalize(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z));
        vec3 n = normalize(vec3(slope.x,1.,slope.y));
        vec3 light = normalize(vec3(mix(-.43,.44,night),.8,-.94));
        float spec = pow(max(0.,dot(n,normalize(light+view))),54.);
        float farSide = smoothstep(-580.,360.,-dot(at,view.xz));
        vec3 sky = mix(vec3(.68,.87,1.),vec3(.25,.58,.91),night);
        sea += sky*(.003+farSide*farSide*.035)*(.38+ripple)*(.55+.98*spec);
        sea += sky*(.037 + .57*spec)*smoothstep(.62,.85,ripple+slope.y*.43);
        // Distorted, distance-faded reflections below the visible shoreline.
        vec2 screen = gl_FragCoord.xy / viewport;
        float scale = projectionMatrix[1][1]*.5;
        float travel = (6.+(ripple+.21*foamNoise)*78.)*scale;
        vec2 lookup = screen+vec2((swellB+ripple-1.)*.15,1.)*travel;
        if (tracing) {
          vec3 eye=(viewMatrix*vec4(at.x,.28,at.y,1.)).xyz;
          vec3 normalSea=normalize(vec3(swellB-.5,6.8,ripple-.5));
          vec3 ray=mat3(viewMatrix)*reflect(-view,normalSea);
          vec3 hit=traceRay(eye,ray,115.31,3.);
          if(hit.z>0.) {
            vec3 mirror=textureLod(coast,hit.xy,1.2).rgb;
            float fresnel=.27+.59*pow(1.-clamp(dot(normalSea,view),0.,1.),3.);
            sea=mix(sea,mirror,hit.z*fresnel*(1.-smoothstep(.41,1.,foam)));
            sea+=mirror*hit.z*max(0.,ripple-.38)*.5;
          }
        } else {
          vec4 reflection=textureLod(coast,clamp(lookup,.0,1.),1.8);
          float weight=reflection.a*clamp(1.-travel/(scale*99.),0.,1.)*(1.-smoothstep(.92,1.,lookup.y));
          sea = mix(sea,reflection.rgb*.58,weight*.47);
          sea += reflection.rgb*weight*max(0.,ripple-.39)*1.5;
        }
        gl_FragColor = vec4(sea,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(12000,12000),material);
  sea.name="ocean";
  sea.frustumCulled=false;
  // The water is drawn on the canvas, which can be sharper than the
  // cached coast. Keep foam, depth tests and reflections in screen space.
  sea.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(viewport);};
  sea.rotation.x = -Math.PI/2;
  return {sea,depths};
}

function waterUniforms() {
  return { elapsed:{value:0}, night:{value:0}, randomField:{value:currents()} };
}

/** Both sides of the bow wave and the aerated wash behind the rudder
 * share the sea's noise and light. The outside wake fans out in a turn. */
function shipWake(scene:THREE.Scene,uniforms:ReturnType<typeof waterUniforms>) {
  const surface=new THREE.PlaneGeometry(208,170,86,70).rotateX(-Math.PI/2).translate(-54,.12,0);
  const strength={value:0},turn={value:0};
  const foam=new THREE.Mesh(surface,new THREE.ShaderMaterial({
    uniforms:{...uniforms,strength,turn},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 at;
      uniform float elapsed;
      ${surfaceWaves}
      void main(){
        at=vec2(46.-position.x,position.z);
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        p.y+=seaState(p.xz,elapsed).x*(1.-smoothstep(100.,390.,distance(p.xz,cameraPosition.xz)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      ${field}
      varying vec2 at;
      uniform float strength,turn;
      void main(){
        float aft=at.x;
        float trail=smoothstep(42.,192.,aft);
        float side=at.y+turn*trail*24.;
        float speed=.37+strength*.63;
        vec2 current=vec2(aft-elapsed*speed*30.,side);
        float wave=swell(current*vec2(.086,.2));
        float chop=swell(current*.53+wave*3.2)*.64+swell(current*1.52-elapsed*1.4)*.36;
        float dist=abs(side)+(wave-.5)*5.+(chop-.5)*3.;
        float peak=3.+min(13.,aft*.52)+max(0.,aft-25.)*(.142+strength*.094);
        float gap=abs(dist-peak);
        float crest=1.-smoothstep(.2,3.8+aft*.046,gap);
        float ripple=.5+.5*sin(aft*.53-dist*.91+wave*4.-elapsed*3.6);
        float fan=(1.-smoothstep(0.,18.,gap))*smoothstep(12.,32.,aft)*ripple;
        float churn=smoothstep(62.,89.,aft)*(1.-smoothstep(2.,11.+trail*15.,dist));
        float fade=smoothstep(-1.,8.,aft)*(1.-smoothstep(48.+strength*46.,128.+strength*73.,aft));
        float froth=(.74*crest+.42*fan+.69*churn)*fade;
        float flecks=smoothstep(.35,.8,chop)*.92+.19;
        vec3 mist=mix(vec3(.35,.88,.95),vec3(.97,1.,1.),chop);
        gl_FragColor=vec4(mist*(1.-night*.55),min(.9,froth*flecks*strength*1.48));
        #include <colorspace_fragment>
      }`
  }));
  foam.name="sillage";
  foam.visible=false;
  scene.add(foam);
  return (boat?:Navigation)=>{
    foam.visible=!!boat && Math.abs(boat.knots)>.1;
    if(!boat || !foam.visible) return;
    foam.position.set(boat.x-WORLD.w/2,0,boat.z-WORLD.h/2);
    foam.rotation.y=Math.PI/2-boat.heading+(boat.knots<0?Math.PI:0);
    strength.value=Math.sqrt(Math.min(1,Math.abs(boat.knots)/24));
    turn.value=boat.rudder;
  };
}

export function runningWater(scene:THREE.Scene,t:Terrain, coast:THREE.Texture, depth:THREE.DepthTexture, lights:LocalLightUniforms) {
  const uniforms = waterUniforms();
  const { sea, depths } = ocean(t,uniforms,coast,depth,lights);
  const overview=sea.geometry;
  let grid:THREE.PlaneGeometry|undefined;
  scene.add(sea);
  const fall = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`
      uniform float elapsed;
      attribute vec4 flow;
      varying vec4 channel;
      varying vec3 world;
      varying float across;
      void main(){
        across=uv.x;
        channel=flow;
        world=position;
        float ripples=sin(flow.y*4.8-elapsed*6.2+uv.x*22.)*.06;
        world.y+=ripples*(1.-smoothstep(.0,.08,flow.x));
        world.y+=(.18+.08*sin(elapsed*6.))* (1.-smoothstep(.0,3.8,flow.z));
        // Break the curtain into slightly staggered, windblown strands.
        float falling=smoothstep(.0,.65,flow.x);
        float curl=sin(uv.x*27.+.7*position.x)+.31*sin(uv.x*61.+elapsed+flow.y);
        world.z+=(curl*.91-2.7*pow(abs(uv.x*2.-1.),3.))*falling;
        world.x+=.34*sin(flow.y*14.-elapsed*8.+uv.x*8.)*falling;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${field}
      varying vec4 channel;
      varying vec3 world;
      varying float across;
      void main() {
        float drop=max(0.,channel.x), brink=smoothstep(-.21,.09,channel.x);
        float edge=min(across,1.-across);
        float travel=channel.y-elapsed;
        // Quiet headwater with a radial upwelling and reflected sky.
        vec2 st=world.xz*.78+vec2(.09,-.22)*elapsed;
        float ripple=swell(st*1.8)*.48+swell(st*.57+vec2(.3,.4)*elapsed)*.52;
        float ring=sin(channel.z*3.2-elapsed*4.+ripple*4.)*.5+.5;
        float froth=(.25+.81*ring)*(1.-smoothstep(.58,5.6,channel.z));
        froth+=.47*smoothstep(.83,1.,ring)*(1.-smoothstep(2.,9.,channel.z))*ripple;
        float nearBank=1.-smoothstep(.0,.23,edge);
        float fresnel=pow(1.-abs(normalize(cameraPosition-world).y),3.);
        vec3 spring=mix(vec3(.003,.071,.112),vec3(.046,.51,.44),ripple*.58+nearBank*.37);
        spring=mix(spring,vec3(.51,.81,.94),fresnel*.68+smoothstep(.73,.97,ripple)*.48);
        spring+=vec3(.32,.68,.67)*froth;
        // Use flight time for advection. A fixed interval stretches as
        // water falls faster, unlike a texture sliding down a flat ramp.
        float eddy=swell(vec2(across*12.,travel*8.6));
        float u=across+.025*(swell(vec2(across*6.,travel*2.))-.5)+.013*drop*(eddy-.5);
        float folds=swell(vec2(u*15.,travel*2.8));
        float vein=swell(vec2(u*48.,travel*5.+folds*.63));
        float grain=swell(vec2(u*105.,travel*23.+eddy));
        float beads=swell(vec2(u*154.,travel*71.)+folds*3.);
        float rip=swell(vec2(u*26.,channel.y*.43));
        float tongue=.31*folds+.26*vein+.17*grain+.16*rip+.1*eddy;
        float foot=smoothstep(.57,1.,drop);
        float lace=smoothstep(.49,.81,tongue+.16*foot+.07*nearBank+.18*(beads-.5));
        vec3 curtain=mix(vec3(.016,.16,.245),vec3(.31,.77,.89),smoothstep(.2,.62,tongue));
        curtain=mix(curtain,vec3(.94,1.,1.),min(1.,lace+.25*foot));
        float rapid=channel.w*(1.-brink)*smoothstep(.42,.82,tongue+.11*nearBank);
        vec3 col=mix(spring,curtain,brink)+vec3(.43,.58,.6)*rapid;
        float veil=smoothstep(.0,.085,edge+.057*(grain-.52))
          *smoothstep(.085+.25*foot,.38+.18*foot,tongue+.09*drop*(beads-.5));
        float alpha=mix(.76-.25*nearBank+.16*fresnel,veil*(.69+lace*.34)+foot*.15,brink);
        gl_FragColor=vec4(col*mix(vec3(1.),vec3(.31,.53,.76),night),min(1.,alpha));
        #include <colorspace_fragment>
      }`,
  });
  fall.forceSinglePass = true;
  const rand = mulberry32(43);
  const spray:number[] = [], motion:number[] = [];
  const foam=new THREE.InstancedMesh(new THREE.CircleGeometry(1,38),new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`
      varying vec2 at;
      void main() {
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${field}
      varying vec2 at;
      void main() {
        float r=length(at);
        vec2 rad=at/max(.001,r);
        float breakup=swell(21.*at-2.7*elapsed*rad)*.45+swell(9.*at-elapsed*rad)*.55;
        float wave=.5+.5*sin(r*34.-elapsed*5.4+5.*breakup);
        float fizz=smoothstep(.36,.86,breakup+.23*wave);
        float a=(1.-smoothstep(.12,1.,r))*(fizz+.68*(1.-smoothstep(.28,.65,r)));
        gl_FragColor=vec4(mix(vec3(.64,.95,.99),vec3(.18,.38,.58),night),min(1.,a));
        #include <colorspace_fragment>
      }`,
  }),streams.length);
  foam.material.forceSinglePass=true;
  foam.name="plungePools";
  scene.add(foam);
  for(const [index,s] of streams.entries()) {
    // One continuous grid from the flooded bowl to the surface of the
    // sea. Overscan the stream banks so the terrain cuts the shoreline.
    const rows=68,cols=36,edge=32;
    const lip=course(s,s.lip),source=spring(s);
    const {seconds,descent}=discharge(s);
    const g=new THREE.PlaneGeometry(1,1,cols,rows);
    const pos=g.attributes.position, flow=new THREE.BufferAttribute(new Float32Array(pos.count*4),4);
    for(let j=0;j<=rows;j++) {
      const d=j<=edge ? (s.lip+s.radius+2)*j/edge-s.radius-2 : s.lip+s.reach*(j-edge)/(rows-edge);
      const {x,level,half,fall}=course(s,d);
      const v=(d-s.lip)/s.lip;
      const travel=(v<0 ? v*s.lip/s.reach*(1-v*1.14) : fall)*seconds+index*7.31;
      for(let i=0;i<=cols;i++) {
        const k=j*(cols+1)+i,u=i/cols;
        const extent=half+1.5*(1-THREE.MathUtils.smoothstep(v,-.2,.11));
        const X=x+(2*u-1)*extent;
        pos.setXYZ(k,X-WORLD.w/2,level,s.z+d-WORLD.h/2);
        flow.setXYZW(k,v<0?v:fall,travel,Math.hypot(X-source.x,s.z+d-source.z),THREE.MathUtils.smoothstep(v,-.83,-.06));
      }
    }
    g.setAttribute("flow",flow);
    const sheet=new THREE.Mesh(g,fall);
    sheet.name="waterfall";
    scene.add(sheet);
    const end=s.lip+s.reach, impact=course(s,end);
    const px=impact.x-WORLD.w/2,pz=s.z+end-WORLD.h/2;
    foam.setMatrixAt(index,new THREE.Matrix4().makeRotationX(-Math.PI/2)
      .scale(new THREE.Vector3(s.width*1.19,s.width*.87,1)).setPosition(px,.17,pz+2));
    // Short, radial jets disturb the surface where groundwater emerges.
    for(let i=0;i<42;i++) {
      const a=rand()*Math.PI*2,r=rand()*1.14,reach=.6+rand()*1.26;
      spray.push(source.x-WORLD.w/2+r*Math.cos(a),source.level+.09,source.z-WORLD.h/2+r*Math.sin(a));
      motion.push(rand()*.88,Math.cos(a)*reach,.18+rand()**2*.72,Math.sin(a)*reach);
    }
    // A few detached rivulets and droplets in front of the main curtain.
    // A negative seed selects free fall in the shared particle pass.
    for(let j=0;j<s.width*18;j++) {
      const offset=(rand()*2-1)*lip.half;
      spray.push(lip.x+offset-WORLD.w/2,lip.level,s.z+s.lip-WORLD.h/2);
      motion.push(-seconds,impact.x-lip.x+offset*.22+(rand()-.5)*3,descent,s.reach+rand()**2*4);
    }
    for(let j=0;j<s.width*31;j++) {
      spray.push(px+(rand()-.5)*impact.half*1.9,.26,pz+(rand()-.5)*3);
      motion.push(rand(),(rand()-.5)*13,rand()**2*7+.7,rand()*12-1);
    }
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
        float haze=step(.90,motion.x);
        bool falling=motion.x<0.;
        float rate=falling ? -1./motion.x : (2.5-.114*motion.z)*mix(1.,.36,haze);
        float phase=fract((falling ? position.x*7.33 : motion.x*71.)+elapsed*rate);
        float rise=falling ? -phase*(motion.z+19.62*motion.x*motion.x*phase) : 4.*motion.z*phase*(1.-phase);
        vec3 p = position + vec3(phase*motion.y,rise,phase*motion.w);
        opacity = falling ? smoothstep(.16,.91,phase)*.69 : mix((1.-phase*phase)*.72,.092*sin(phase*3.14159),haze);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize = clamp(1.+projectionMatrix[1][1]*mix(falling?96.:175.,3200.,haze)/gl_Position.w,1.3,mix(6.,91.,haze));
      }`,
    fragmentShader:`
      varying float opacity;
      uniform float night;
      void main(){
        gl_FragColor=vec4(mix(vec3(.76,.97,1.),vec3(.26,.46,.64),night),
          opacity*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5))));
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Points(mist,drops));
  // A short crown of spray. Use the same impact centre, clock and
  // strength as the expanding wave front, including on resurfacing.
  const {impact,splash}=sea.material.uniforms;
  const beads=new THREE.BufferGeometry();
  beads.setAttribute("position",new THREE.Float32BufferAttribute(Array.from({length:3*224},()=>rand()),3));
  const plume=new THREE.Points(beads,new THREE.ShaderMaterial({
    uniforms:{...uniforms,impact,splash},transparent:true,depthWrite:false,
    vertexShader:`
      uniform vec4 impact;
      uniform float elapsed,splash;
      varying float opacity;
      void main(){
        float age=elapsed-impact.w-.12*position.z;
        float angle=position.x*6.283185;
        float speed=(6.+12.*position.y)*splash;
        float radius=1.5+position.z+age*(2.+6.*position.z);
        float h=age*(speed-19.62*age);
        vec3 p=impact.xyz+vec3(radius*cos(angle),h,radius*sin(angle));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((72.+155.*position.z)*splash/gl_Position.w,1.,11.);
        opacity=smoothstep(.0,.08,age)*(1.-smoothstep(.17,.88,age))*(.32+.51*position.y);
      }`,
    fragmentShader:`
      uniform float night;
      varying float opacity;
      void main(){
        vec2 point=(gl_PointCoord-.5)*vec2(1.48,1.);
        gl_FragColor=vec4(mix(vec3(.82,.98,1.),vec3(.29,.57,.84),night),
          opacity*(1.-smoothstep(.0,.5,length(point))));
        #include <colorspace_fragment>
      }`,
  }));
  plume.name="embruns";
  plume.frustumCulled=plume.visible=false;
  scene.add(plume);
  const wake=shipWake(scene,uniforms);
  return {
    wake(boat?:Navigation) {
      const hull=sea.material.uniforms.ship.value;
      if(boat) hull.set(boat.x-WORLD.w/2,boat.z-WORLD.h/2,Math.sin(boat.heading),-Math.cos(boat.heading));
      else hull.set(0,0,0,0);
      wake(boat);
    },
    setSky(photo?:THREE.Texture, light?:{caustics:THREE.Texture;slopes:THREE.Texture}) {
      sea.geometry=photo ? (grid??=oceanGrid()) : overview;
      splash.value=0;
      plume.visible=false;
      if(!photo || !light) return;
      sea.material.uniforms.cloudPhoto.value=photo;
      sea.material.uniforms.caustics.value=light.caustics;
      sea.material.uniforms.waveField.value=light.slopes;
    },
    splash(x:number,z:number,seconds:number,strength:number) {
      const u=x-WORLD.w/2,v=z-WORLD.h/2;
      impact.value.set(u,waveHeight(u,v,seconds),v,seconds);
      splash.value=strength;
    },
    setTracing(on:boolean) { sea.material.uniforms.tracing.value=on; },
    setNight(night:boolean) {
      uniforms.night.value = Number(night);
      sea.material.uniforms.source.value=lightPosition(night);
    },
    animate(seconds:number) {
      uniforms.elapsed.value=seconds;
      plume.visible=splash.value>0 && seconds-impact.value.w<1;
    },
    dispose() {
      if(sea.geometry!==overview) overview.dispose();
      if(sea.geometry!==grid) grid?.dispose();
      depths.dispose();
      uniforms.randomField.value.dispose();
    },
  };
}
