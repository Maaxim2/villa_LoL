import * as THREE from "three";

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

/** Trace a direct visibility ray and four cosine-weighted diffuse rays.
 * Store incoming radiance in RGB and visibility in A. The extra pass and
 * its buffer are used only on demand, and only when the scenery changes. */
export function rayLighting(view:THREE.WebGLRenderTarget, small:boolean) {
  const buffer=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const light={value:new THREE.Vector3()};
  const material=new THREE.ShaderMaterial({
    uniforms:{distances:{value:view.depthTexture},terrain:{value:view.texture},light},
    depthTest:false,depthWrite:false,
    defines:{RAY_STEPS:small ? 8 : 13},
    vertexShader:fullScreen,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D terrain;
      uniform vec3 light;
      ${screenRays}
      vec3 pos(vec2 uv) {
        float z=eyeDistance(textureLod(distances,uv,0.).r);
        vec2 xy=(uv*2.-1.)/vec2(projectionMatrix[0].x,projectionMatrix[1].y);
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
        float sky=1.-.139*closed;
        float visibility=sky*(1.-.63*sun)*(.81+.19*diffuse);
        vec3 skyLight=vec3(.041,.062,.1)*sky;
        vec3 sunLight=vec3(.32,.213,.088)*diffuse*(1.-sun);
        gl_FragColor=vec4(incoming*.25+skyLight+sunLight,visibility);
      }`,
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  return {
    texture:buffer.texture,
    draw(renderer:THREE.WebGLRenderer,camera:THREE.Camera,sun:THREE.Vector3) {
      const ratio=small ? .34 : .53;
      buffer.setSize(Math.ceil(view.width*ratio),Math.ceil(view.height*ratio));
      light.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      renderer.setRenderTarget(buffer);
      renderer.render(quad,camera);
    },
    dispose() {
      buffer.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
