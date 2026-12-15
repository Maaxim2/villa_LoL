import * as THREE from "three";
import { fullScreen, rayLighting } from "./rayTracing";
import { refractionField, underwater } from "./explore/underwater";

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
  const shader = new THREE.ShaderMaterial({
    uniforms:{
      terrain:{value:view.texture}, distances:{value:view.depthTexture},
      units:{value:1}, range:{value:1}, perspectiveNear:{value:0}, night:{value:0},
      tracing:{value:false}, lighting:{value:rays.texture},
      undersea:{value:false},seconds:{value:0},inverseLens:{value:new THREE.Vector2()},refraction,
    },
    depthFunc:THREE.AlwaysDepth,
    vertexShader:fullScreen,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D terrain;
      uniform sampler2D distances;
      uniform float units;
      uniform float range;
      uniform float perspectiveNear;
      uniform float night;
      uniform bool undersea, tracing;
      uniform sampler2D lighting;
      ${underwater}
      float depth(float z) {
        if(perspectiveNear==0.) return z*range;
        return perspectiveNear*(range+perspectiveNear)/(perspectiveNear+(1.-z)*range);
      }
      // Denoise the reduced-resolution rays without smearing a bright
      // window onto an unrelated surface at a different depth.
      vec4 resolveLight(float eye,float width,vec2 texel) {
        vec4 sum=textureLod(lighting,at,0.)*1.6;
        float weight=1.6;
        vec2 stepDir=vec2(1.,0.);
        for(int i=0;i<9;i++){
          vec2 offset=stepDir*(1.9+.43*float(i));
          vec2 uv=at+texel*offset;
          float delta=abs(depth(textureLod(distances,uv,0.).x)-eye);
          float w=1.-smoothstep(.0,width*18.+.45,delta);
          sum+=textureLod(lighting,uv,0.)*w;
          weight+=w;
          stepDir=mat2(-.737,.676,-.676,-.737)*stepDir;
        }
        return sum/weight;
      }
      void main(){
        float z = texture2D(distances,at).x;
        gl_FragDepth=z;
        if(z>=1. && !undersea) {gl_FragColor=vec4(0.);return;}
        vec3 c = textureLod(terrain,at,0.).rgb;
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
          vec4 bounce=resolveLight(eye,width,texel);
          vec3 warmth=mix(vec3(1.09,1.,.92),vec3(.75,.91,1.14),night);
          vec3 indirect=bounce.rgb*(.145+.83*sqrt(c))*warmth;
          c=c*mix(.28,1.,bounce.a)+indirect;
        }
        // Keep the illustration's blue shadows and warm pools of window light.
        vec3 radiance = textureLod(terrain,at,2.4).rgb*.54+textureLod(terrain,at,4.).rgb*.46;
        float warmth = smoothstep(.075,.48,radiance.r-radiance.b*.84);
        c += radiance*warmth*vec3(.69,.46,.24);
        float luma = dot(c,vec3(.21,.72,.07));
        c = mix(vec3(luma),c,1.14);
        c = max(vec3(.0),c*vec3(1.05,1.08,1.18)) + vec3(.002,.005,.016)*(1.-smoothstep(.0,.14,luma));
        if (undersea) {
          c=waterLight(c,eye);
        } else if (perspectiveNear>0.) {
          vec3 haze = mix(vec3(.472,.629,.772),vec3(.071,.151,.278),night);
          c = mix(c,haze,1.-exp(-max(0.,eye-64.)*mix(.00109,.00152,night)));
        }
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2,2),shader);
  screen.frustumCulled=false;
  return {
    texture:view.texture,
    depth:view.depthTexture!,
    setTracing(on:boolean){ shader.uniforms.tracing.value=on; },
    setSize() {
      const size=renderer.getDrawingBufferSize(new THREE.Vector2());
      view.setSize(size.width,size.height);
    },
    draw(world:THREE.Scene,effects:THREE.Scene,camera:THREE.OrthographicCamera | THREE.PerspectiveCamera,
      changed:boolean,night:boolean,sun:THREE.Vector3,undersea=false,seconds=0) {
      shader.uniforms.seconds.value=seconds;
      shader.uniforms.undersea.value=undersea;
      if (undersea) refraction.value ??= refractionField();
      if(changed) {
        renderer.setRenderTarget(view);
        renderer.render(world,camera);
        if(shader.uniforms.tracing.value) rays.draw(renderer,camera,sun);
        renderer.setRenderTarget(null);
        shader.uniforms.inverseLens.value.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
        shader.uniforms.units.value = 2/(camera.projectionMatrix.elements[5]*view.height);
        shader.uniforms.perspectiveNear.value = camera instanceof THREE.PerspectiveCamera ? camera.near : 0;
        shader.uniforms.night.value = Number(night);
        shader.uniforms.range.value = camera.far-camera.near;
      }
      renderer.render(screen,camera);
      renderer.autoClear=false;
      renderer.render(effects,camera);
      renderer.autoClear=true;
    },
    dispose() {
      rays.dispose();
      refraction.value?.dispose();
      view.dispose();
      screen.geometry.dispose();
      shader.dispose();
    },
  };
}
