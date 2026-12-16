import * as THREE from "three";
import { lampBudget, lampRange, type TravellerLighting } from "./lanterns";
import { travellerOcclusion, travellerShadow } from "./travellerShadow";
import { rayScale } from "./explore/renderBudget";

// Secondary rays in view space. Project each segment into the opaque depth
// buffer, then bisect the first crossing. Reject depth discontinuities so
// that a foreground silhouette cannot paint a streak across a distant wall.
export const screenRays = `
  uniform mat4 projectionMatrix;
  uniform sampler2D distances;
  float eyeDistance(float depth) {
    float z=depth*2.-1.;
    return (projectionMatrix[3].z-z*projectionMatrix[3].w)/(projectionMatrix[2].z-z*projectionMatrix[2].w);
  }
  vec3 traceRay(vec3 origin,vec3 direction,float reach,float tolerance) {
    vec4 start=projectionMatrix*vec4(origin,1.);
    vec4 stepClip=projectionMatrix*vec4(direction,0.);
    float last=0.;
    for(int i=1;i<=RAY_STEPS;i++) {
      float t=float(i)/float(RAY_STEPS);
      float d=(.22+.78*t)*t*reach;
      vec4 clip=start+stepClip*d;
      if(clip.w<=0. || clip.z < -clip.w) break;
      vec2 uv=clip.xy/clip.w*.5+.5;
      if(any(greaterThan(abs(uv-.5),vec2(.5)))) break;
      float gap=-(origin.z+direction.z*d)-eyeDistance(textureLod(distances,uv,0.).x);
      if(gap>0.) {
        if(gap<tolerance+(d-last)*1.8) {
          float hi=d;
          for(int j=0;j<3;j++) {
            float mid=(last+hi)*.5;
            vec4 p=start+stepClip*mid;
            vec2 q=.5+.5*p.xy/p.w;
            float diff=-(origin.z+direction.z*mid)-eyeDistance(textureLod(distances,q,0.).x);
            if(diff>0.) { hi=mid; uv=q; gap=diff; }
            else last=mid;
          }
          vec2 border=min(uv,1.-uv);
          float weight=smoothstep(.0,.046,min(border.x,border.y))*(1.-smoothstep(.38,1.,hi/reach));
          return vec3(uv,weight*(1.-smoothstep(tolerance,tolerance*2.,gap)));
        }
        break;
      }
      last=d;
    }
    return vec3(0.);
  }
`;

export const fullScreen = `
  varying vec2 at;
  void main() {
    at=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

export const localLighting = `
  uniform int lampCount;
  uniform vec3 lampPositions[LAMP_COUNT], lampColors[LAMP_COUNT];
  ${travellerOcclusion}
  vec3 lanternLight(vec3 p,vec3 n,float bias) {
    const float range=${lampRange.toFixed(1)};
    vec3 result=vec3(0.);
    for(int i=0;i<LAMP_COUNT;i++) {
      if(i>=lampCount) break;
      vec3 toLamp=lampPositions[i]-p;
      float d2=dot(toLamp,toLamp);
      if(d2>=range*range || dot(n,toLamp)<=0.) continue;
      float d=sqrt(d2);
      vec3 dir=toLamp/d;
      // Stop short of the glass itself. Missing off-screen depth should
      // never switch off a lamp behind the player.
      float blocked=traceRay(p,dir,max(.1,d-2.),bias).z;
      float visible=(1.-.84*blocked)*(1.-.93*travellerShade(p,i+1));
      float fade=1.-smoothstep(6.,range,d);
      result+=lampColors[i]*dot(n,dir)*visible*fade*224./(d2+42.);
    }
    return result;
  }
`;

/** Trace a direct visibility ray and four cosine-weighted diffuse rays.
 * Store incoming radiance in RGB and visibility in A. The extra pass and
 * its buffer are used only on demand, and only when the scenery changes. */
export function rayLighting(view:THREE.WebGLRenderTarget, small:boolean) {
  const buffer=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const light={value:new THREE.Vector3()};
  const shadows=travellerShadow(small);
  const material=new THREE.ShaderMaterial({
    uniforms:{distances:{value:view.depthTexture},terrain:{value:view.texture},light,...shadows.uniforms},
    depthTest:false,depthWrite:false,
    defines:{RAY_STEPS:small ? 8 : 13, LAMP_COUNT:lampBudget(small)},
    vertexShader:fullScreen,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D terrain;
      uniform vec3 light;
      ${screenRays}
      ${localLighting}
      vec3 pos(vec2 uv) {
        float z=eyeDistance(textureLod(distances,uv,0.).r);
        vec2 xy=(uv*2.-1.+projectionMatrix[2].xy)/vec2(projectionMatrix[0].x,projectionMatrix[1].y);
        return vec3(xy*(isOrthographic?1.:z),-z);
      }
      void main() {
        if(textureLod(distances,at,0.).r>=1.) {gl_FragColor=vec4(0.,0.,0.,1.);return;}
        vec3 p=pos(at);
        vec2 unit=1./vec2(textureSize(distances,0));
        vec3 a=p-pos(at-vec2(unit.x,0.)), b=pos(at+vec2(unit.x,0.))-p;
        vec3 u=p-pos(at-vec2(0.,unit.y)), v=pos(at+vec2(0.,unit.y))-p;
        vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(u.z)<abs(v.z)?u:v));
        float pixel=unit.y*2.*(isOrthographic?1.:-p.z)/projectionMatrix[1].y;
        float offset=clamp(pixel*.86,.064,1.67);
        vec3 origin=p+n*offset;
        float reach=clamp(pixel*112.,13.,94.);
        float diffuse=max(0.,dot(n,light));
        float sun=diffuse>.015?traceRay(origin,light,reach*1.76,offset*3.).z:0.;
        vec3 tangent=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0)));
        vec3 bitangent=cross(n,tangent);
        vec3 incoming=vec3(0.);
        float closed=0.;
        // A fixed sampling pattern keeps still shots and reduced-motion mode
        // free of temporal noise. Each hit supplies a single colour bounce.
        for(int i=0;i<4;i++) {
          float angle=1.570796*float(i)+.51;
          vec3 dir=normalize(tangent*cos(angle)+bitangent*sin(angle)+n*.65);
          vec3 hit=traceRay(origin,dir,reach,offset*3.);
          closed+=hit.z;
          incoming+=textureLod(terrain,hit.xy,1.7).rgb*hit.z;
        }
        // The colour buffer already contains the direct sun/moon and sky.
        // Only bounce radiance actually received from another surface.
        float visibility=(1.-.139*closed)*(1.-.58*sun);
        if(diffuse>0.) visibility*=1.-.85*travellerShade(p,0)*smoothstep(.0,.32,diffuse);
        // Pack a wider range into the 8-bit target without clipping pools
        // where several lanterns overlap, retaining precision in the dark.
        vec3 radiance=incoming*.25+lanternLight(origin,n,offset*3.);
        gl_FragColor=vec4(.5*sqrt(radiance),visibility);
      }`,
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  return {
    texture:buffer.texture,
    localLights:shadows.uniforms,
    cast:shadows.draw,
    prepare(renderer:THREE.WebGLRenderer,camera:THREE.Camera) {
      renderer.compile(quad,camera);
    },
    draw(renderer:THREE.WebGLRenderer,camera:THREE.Camera,sun:THREE.Vector3,hero?:TravellerLighting) {
      const ratio=rayScale(view.width,view.height,small);
      buffer.setSize(Math.ceil(view.width*ratio),Math.ceil(view.height*ratio));
      light.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      shadows.draw(renderer,camera,sun,hero);
      renderer.setRenderTarget(buffer);
      renderer.render(quad,camera);
    },
    dispose() {
      shadows.dispose();
      buffer.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
