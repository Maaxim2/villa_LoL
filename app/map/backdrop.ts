import * as THREE from "three";
import { fullScreen, rayLighting, screenRays } from "./rayTracing";
import { refractionField, underwater, waterline } from "./explore/underwater";
import { waveSlopes } from "./swell";
import { paving } from "./explore/paving";
import type { TravellerLighting } from "./lanterns";
import { travellerOcclusion } from "./travellerShadow";

type ReefPass = (draw:(effects:THREE.Scene)=>void)=>void;
type Frame = {
  changed:boolean; night:boolean; sun:THREE.Vector3; undersea?:boolean;
  immersion?:number; reefPass?:ReefPass;
  seconds:number; hero?:TravellerLighting; poseChanged:boolean; conversation?:boolean; underground?:boolean;
};

/** Cache opaque scenery in colour AND depth. On a stationary camera the
 * GPU can render the water against the cliffs without redrawing the cities.
 * The same buffer supplies the reflected shoreline and contact shading. */
export function backdrop(renderer: THREE.WebGLRenderer, small:boolean) {
  const view = new THREE.WebGLRenderTarget(1,1,{
    depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
    samples:small ? 0 : 4, colorSpace:THREE.SRGBColorSpace,
    generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter,
  });
  const rays=rayLighting(view,small);
  const refraction:{value:THREE.DataTexture|null}={value:null};
  const waveField:{value:THREE.DataTexture|null}={value:null};
  const shader = new THREE.ShaderMaterial({
    uniforms:{
      terrain:{value:view.texture}, distances:{value:view.depthTexture}, ...rays.localLights,
      units:{value:1}, range:{value:1}, perspectiveNear:{value:0}, night:{value:0},
      tracing:{value:false}, lighting:{value:rays.texture},
      underground:{value:false},undersea:{value:false},conversation:{value:false},
      seconds:{value:0},inverseLens:{value:new THREE.Vector2()},refraction,waveField,
      source:{value:new THREE.Vector3()},cloudPhoto:{value:null as THREE.Texture | null},
    },
    defines:{RAY_STEPS:small ? 7 : 12},
    depthFunc:THREE.AlwaysDepth,
    vertexShader:fullScreen,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D terrain;
      uniform float units;
      uniform float range;
      uniform float perspectiveNear;
      uniform float night;
      uniform bool undersea, tracing, conversation, underground;
      uniform sampler2D lighting;
      ${screenRays}
      ${travellerOcclusion}
      ${underwater}
      ${paving}
      float depth(float z) {
        if(perspectiveNear==0.) return z*range;
        return perspectiveNear*(range+perspectiveNear)/(perspectiveNear+(1.-z)*range);
      }
      // Denoise the reduced-resolution rays without smearing a bright
      // window onto an unrelated surface at a different depth.
      vec4 resolveLight(float eye,float width) {
        vec2 texel=1./vec2(textureSize(lighting,0));
        vec4 sum=textureLod(lighting,at,0.)*1.6;
        float weight=1.6;
        vec2 stepDir=vec2(1.,0.);
        for(int i=0;i<6;i++){
          vec2 offset=stepDir*(.84+.21*float(i));
          vec2 uv=at+texel*offset;
          float delta=abs(depth(textureLod(distances,uv,0.).x)-eye);
          float w=1.-smoothstep(.0,width*18.+.45,delta);
          sum+=textureLod(lighting,uv,0.)*w;
          weight+=w;
          stepDir=mat2(-.737,.676,-.676,-.737)*stepDir;
        }
        vec4 light=sum/weight;
        light.rgb=4.*light.rgb*light.rgb;
        return light;
      }
      void main(){
        float z = texture2D(distances,at).x;
        gl_FragDepth=z;
        if(z>=1. && !undersea && !conversation) {gl_FragColor=vec4(0.);return;}
        vec3 c = textureLod(terrain,at,0.).rgb;
        // Keep fine stone and timber grain legible after the canvas is
        // resampled. Limit local contrast to avoid halos around lamps.
        if(perspectiveNear>0. && !undersea && !conversation) {
          vec3 lumaWeights=vec3(.21,.72,.07);
          float here=dot(c,lumaWeights);
          float nearby=dot(textureLod(terrain,at,1.).rgb,lumaWeights);
          c*=1.+clamp(.42*(here-nearby)/(.035+here+nearby),-.09,.09);
        }
        // Darken tight creases where the surroundings are closer to the eye.
        // Opposed samples cancel the slope of an unobstructed planar surface.
        vec2 texel=1./vec2(textureSize(distances,0));
        float eye = depth(z);
        float width = perspectiveNear==0. ? units : units*eye;
        float shade=0.;
        vec2 dir=vec2(1.,0.);
        for(int i=0;i<6;i++) {
          float radius = 1.5 + float(i)*1.62;
          vec2 offset=texel*radius*dir;
          vec2 nearZ=vec2(textureLod(distances,at+offset,0.).r,textureLod(distances,at-offset,0.).r);
          vec2 gap=eye-vec2(depth(nearZ.x),depth(nearZ.y));
          vec2 occ=clamp(gap/(radius*width),-1.,1.)*(1.-smoothstep(8.,45.,abs(gap)));
          shade+=max(0.,occ.x+occ.y);
          dir=mat2(.362,.932,-.932,.362)*dir;
        }
        c *= 1.-min(.51,shade*.077);
        if(tracing) {
          vec4 bounce=resolveLight(eye,width);
          vec3 indirect=bounce.rgb*(.028+.52*sqrt(c));
          c=c*mix(.28,1.,bounce.a)+indirect;
        } else if(shadowCount>0 && eye<92.) {
          vec3 point=vec3((at*2.-1.)*inverseLens,-1.)*eye;
          float occlusion=travellerShade(point,0);
          c*=1.-occlusion*mix(vec3(.48,.44,.38),vec3(.39,.36,.33),night);
        }
        // Keep the illustration's blue shadows and warm pools of window light.
        bool exploring=perspectiveNear>0. && !undersea;
        vec3 radiance = textureLod(terrain,at,2.4).rgb*.54+textureLod(terrain,at,exploring ? 4.7 : 4.).rgb*.46;
        float warmth = smoothstep(.075,.48,radiance.r-radiance.b*.84);
        // Separate glowing windows from sunlit stone and timber.
        if(exploring) warmth=smoothstep(mix(.36,.03,night),mix(.87,.41,night),radiance.r)
          *smoothstep(mix(.2,.055,night),mix(.68,.35,night),radiance.r-radiance.b)*mix(.27,.84,night);
        c += radiance*warmth*vec3(.69,.46,.24);
        if(underground) {
          float glow=smoothstep(.046,.43,radiance.g-radiance.r*.7);
          c+=radiance*glow*vec3(.37,.45,.28);
          c=wetPaving(c,eye);
        }
        float luma = dot(c,vec3(.21,.72,.07));
        c = mix(vec3(luma),c,1.14);
        c = max(vec3(.0),c*vec3(1.05,1.08,1.18)) + vec3(.002,.005,.016)*(1.-smoothstep(.0,.14,luma))*(exploring?.52:1.);
        if (undersea) {
          c=waterLight(c,eye);
        } else if (perspectiveNear>0.) {
          // Roll off sunlit stone and coloured glass before sRGB clipping.
          float shoulder=mix(.72,.9,night);
          vec3 high=max(c-shoulder,0.);
          c-=high*high/(1.-shoulder+high);
          vec3 haze = mix(vec3(.248,.41,.58),vec3(.025,.055,.118),night);
          c = mix(c,haze,1.-exp(-max(0.,eye-125.)*mix(.00056,.00091,night)));
          if(eye>1230.) {
            vec3 d=vec3((at*2.-1.)*inverseLens,-1.);
            vec3 ray=normalize((vec4(d,0.)*viewMatrix).xyz);
            c=mix(c,horizonColor(ray,source),smoothstep(1230.,2310.,eye));
          }
        }
        // The animated speaker is drawn afterwards, in focus. The cached
        // mip chain gives distant lamps a soft circle of confusion.
        if(conversation) {
          vec3 bokeh=vec3(0.);
          vec2 offset=vec2(4.,0.);
          for(int i=0;i<7;i++) {
            bokeh+=textureLod(terrain,at+texel*offset,2.4).rgb;
            offset=mat2(.62349,.78183,-.78183,.62349)*offset;
          }
          c=mix(c,bokeh/7.,.94)*(.61-.78*dot(at-.5,at-.5));
        }
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2,2),shader);
  screen.frustumCulled=false;
  const reef=new THREE.WebGLRenderTarget(1,1,{colorSpace:THREE.SRGBColorSpace});
  const lens=new THREE.Mesh(screen.geometry,new THREE.ShaderMaterial({
    uniforms:{refraction,reef:{value:reef.texture},seconds:shader.uniforms.seconds,
      night:shader.uniforms.night,immersion:{value:0}},
    vertexShader:fullScreen,fragmentShader:waterline,
    transparent:true,depthWrite:false,depthTest:false,
  }));
  lens.frustumCulled=false;
  const preparedEffects=new WeakSet<THREE.Scene>();
  let atlasReady=false;
  function compile(world:THREE.Scene,effects:THREE.Scene,camera:THREE.Camera) {
    // Effects write to the sRGB canvas, scenery to the linear render target.
    // Queue all variants, including those currently behind the camera.
    renderer.compile(effects,camera);
    renderer.compile(screen,camera);
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(view);
      renderer.compile(world,camera);
      rays.prepare(renderer,camera);
    } finally { renderer.setRenderTarget(previous); }
  }
  function drawLayer(effects:THREE.Scene,camera:THREE.Camera,undersea:boolean) {
    shader.uniforms.undersea.value=undersea;
    renderer.render(screen,camera);
    renderer.autoClear=false;
    renderer.render(effects,camera);
    renderer.autoClear=true;
  }
  function sizeLens() {
    const ratio=Math.min(1,Math.sqrt((small ? 820000 : 1800000)/(view.width*view.height)));
    reef.setSize(Math.ceil(view.width*ratio),Math.ceil(view.height*ratio));
  }
  return {
    texture:view.texture,
    depth:view.depthTexture!,
    localLights:rays.localLights,
    seaLight(photo:THREE.Texture) {
      shader.uniforms.cloudPhoto.value=photo;
      return {caustics:refraction.value ??= refractionField(),slopes:waveField.value ??= waveSlopes()};
    },
    prepare(world:THREE.Scene,effects:THREE.Scene,camera:THREE.Camera,reefPass?:ReefPass) {
      if(preparedEffects.has(effects)) return;
      compile(world,effects,camera);
      if(reefPass) {
        // Warm both render-target colour spaces while the loading panel
        // is up. Nothing is built or linked at the first water crossing.
        sizeLens();
        renderer.compile(lens,camera);
        reefPass(layer=>{
          renderer.compile(layer,camera);
          const previous=renderer.getRenderTarget();
          try {
            renderer.setRenderTarget(reef);
            renderer.compile(screen,camera);
            renderer.compile(layer,camera);
          } finally { renderer.setRenderTarget(previous); }
          preparedEffects.add(layer);
        });
      }
      const gl=renderer.getContext(),parallel=gl.getExtension("KHR_parallel_shader_compile");
      const programs=renderer.info.programs?.slice() ?? [];
      // Poll from the existing animation loop so leaving the map cancels
      // preparation. Reading a program's layout before it is linked blocks
      // the main thread, including on the first turn towards a new district.
      return ()=>{
        const start=performance.now();
        while(programs.length) {
          const item=programs[programs.length-1];
          if(item.program) {
            if(parallel && !gl.getProgramParameter(item.program,parallel.COMPLETION_STATUS_KHR)) return false;
            item.getUniforms();
          }
          programs.pop();
          if(programs.length && performance.now()-start>6) return false;
        }
        return true;
      };
    },
    setTracing(on:boolean){ shader.uniforms.tracing.value=on; },
    setSize(width:number,height:number,atlas:boolean) {
      const samples=atlas && !small ? 4 : 0;
      if(view.samples!==samples && view.width===width && view.height===height) view.dispose();
      view.samples=samples;
      view.setSize(width,height);
    },
    draw(world:THREE.Scene,effects:THREE.Scene,camera:THREE.OrthographicCamera | THREE.PerspectiveCamera,
      {changed,night,sun,undersea=false,immersion=0,reefPass,seconds,hero,poseChanged,conversation=false,underground=false}:Frame) {
      shader.uniforms.seconds.value=seconds;
      shader.uniforms.conversation.value=conversation;
      shader.uniforms.underground.value=underground;
      shader.uniforms.source.value.copy(sun);
      if (undersea || underground) refraction.value ??= refractionField();
      if(changed) {
        if(camera instanceof THREE.OrthographicCamera ? !atlasReady : !preparedEffects.has(effects)) {
          // A resident or the cutout foliage can finish decoding during
          // preparation. Batch those last variants before drawing as well.
          compile(world,effects,camera);
          if(camera instanceof THREE.OrthographicCamera) atlasReady=true;
          else preparedEffects.add(effects);
        }
        renderer.setRenderTarget(view);
        renderer.render(world,camera);
        shader.uniforms.inverseLens.value.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
        shader.uniforms.units.value = 2/(camera.projectionMatrix.elements[5]*view.height);
        shader.uniforms.perspectiveNear.value = camera instanceof THREE.PerspectiveCamera ? camera.near : 0;
        shader.uniforms.night.value = Number(night);
        shader.uniforms.range.value = camera.far-camera.near;
      }
      // When the camera settles before a landing or wing fold, refresh
      // the silhouette without redrawing the entire archipelago.
      if(changed || (poseChanged && !undersea)) {
        if(shader.uniforms.tracing.value) rays.draw(renderer,camera,sun,undersea ? undefined : hero);
        else rays.cast(renderer,camera,sun,undersea ? undefined : hero,false);
      }
      // Both views use the same camera, cached depth, and animated pose.
      // Only the few frames at the interface need a second effects pass.
      const crossing=immersion>0 && immersion<1;
      if(crossing && reefPass) {
        sizeLens();
        renderer.setRenderTarget(reef);
        reefPass(layer=>drawLayer(layer,camera,true));
      }
      renderer.setRenderTarget(null);
      drawLayer(effects,camera,undersea);
      if(crossing && reefPass) {
        lens.material.uniforms.immersion.value=immersion;
        renderer.autoClear=false;
        renderer.render(lens,camera);
        renderer.autoClear=true;
      }
    },
    dispose() {
      rays.dispose();
      reef.dispose();
      lens.material.dispose();
      refraction.value?.dispose();
      waveField.value?.dispose();
      view.dispose();
      screen.geometry.dispose();
      shader.dispose();
    },
  };
}
