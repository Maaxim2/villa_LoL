import * as THREE from "three";
import { mulberry32 } from "../terrain";
import type { Textures } from "./textures";

// Shared by the directional light, sky disc and its reflection in the sea.
const sun = new THREE.Vector3(-920,890,410), moon = new THREE.Vector3(730,890,410);
export const lightPosition = (night:boolean) => night ? moon : sun;

// Upper hemisphere of the Kloofendal sky. Its photographed sun is at
// u=.602, elevation 38°. Rotate the panorama with the actual light and
// match the elevation without moving the horizon or the zenith.
export const skySample = `
  uniform sampler2D cloudPhoto;
  // Match hill silhouettes, open water and the sky at the far plane.
  // Haze is warmer looking into the sun than looking out to sea.
  vec3 horizonColor(vec3 ray,vec3 source) {
    float glow=pow(max(0.,dot(ray.xz,normalize(source.xz))),3.);
    vec3 day=vec3(.367,.543,.69)+vec3(.352,.105,.006)*glow;
    return mix(day,vec3(.018,.048,.098)+vec3(.027,.046,.078)*glow,night);
  }
  vec3 cloudsAt(vec3 ray,vec3 source,float lod) {
    float u=.602+(atan(ray.z,ray.x)-atan(source.z,source.x))*.159155;
    float v=.63662*asin(clamp(ray.y,0.,1.));
    float shift=.63662*asin(normalize(source).y)-.425;
    v-=shift*sin(v*3.141593);
    vec3 day=textureLod(cloudPhoto,vec2(u,v),lod).rgb;
    vec3 dark=day*vec3(.042,.071,.129);
    return mix(day,dark,night);
  }
`;

/** The atlas never sees the horizon. At eye level the dome follows the
 * camera, with layered clouds, a moonlit star field or a low afternoon sun. */
export function horizon(textures:Textures) {
  const photo=textures.get("sky");
  const rng = mulberry32(147);
  const field = new THREE.DataTexture(Uint8Array.from({ length: 256**2 }, () => rng()*256),256,256,THREE.RedFormat);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.minFilter = field.magFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  const uniforms = { field: {value:field}, night: {value:0}, time: {value:0}, source: {value:sun},
    cloudPhoto:{value:photo},ready:{value:false} };
  const unbind=textures.whenReady("sky",()=>{ uniforms.ready.value=true; });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite:false, uniforms,
    vertexShader:`
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform float night, time;
      uniform vec3 source;
      uniform sampler2D field;
      uniform bool ready;
      ${skySample}
      float noiseAt(vec2 p) { return texture2D(field,p/256.).r; }
      float layers(vec2 p) {
        return noiseAt(p)*.49 + noiseAt(p*2.08)*.26 + noiseAt(p*4.32)*.15
          + noiseAt(p*9.03)*.068 + noiseAt(p*19.)*.032;
      }
      float stars(vec2 p) {
        vec2 cell = floor(p);
        float light = noiseAt(cell+.5);
        vec2 d = fract(p)-.2-.6*vec2(noiseAt(cell+9.5),noiseAt(cell+76.5));
        float r = length(d);
        float flare = max(0.,1.-r*2.)*max(0.,1.-min(abs(d.x),abs(d.y))*25.);
        return smoothstep(.91,1.,light)*(exp(-r*r*144.) + flare*.36);
      }
      void main() {
        vec3 ray = normalize(direction);
        float y = max(ray.y,0.);
        vec3 horizon=horizonColor(ray,source);
        vec3 middle = mix(vec3(.142,.405,.738),vec3(.006,.019,.073),night);
        vec3 zenith = mix(vec3(.023,.12,.38),vec3(.001,.003,.021),night);
        vec3 sky = mix(horizon,middle,1.-exp(-y*6.));
        sky = mix(sky,zenith,smoothstep(.03,.94,y));
        if(ready) sky=mix(sky,cloudsAt(ray,source,0.),mix(.91,.67,night));
        float d = distance(ray,normalize(source));
        vec3 light = mix(vec3(1.,.51,.18),vec3(.33,.64,1.),night);
        sky += (.106/(.048+10.*d*d)+.096*exp(-2.*d))*light*mix(1.,.28,night);
        vec2 p = ray.xz/(.12+y);
        if (night>.5) {
          vec2 coords = ray.xz/(1.+y);
          sky += (stars(coords*134.)+.42*stars(coords*293.))*smoothstep(.03,.22,y)*vec3(.73,.88,1.);
          float aurora = exp(-abs(ray.y-.42-.19*ray.x)*11.) * layers(coords*13.);
          sky += vec3(.02,.076,.118)*aurora;
        }
        float disc = 1.-smoothstep(.018,.021,d);
        sky += disc*mix(vec3(1.7,1.52,1.08), vec3(.57,.74,.91)*(.62+layers(ray.xy*110.)), night);
        vec2 cloudUV = p*vec2(4.35,7.4)+vec2(time*.021,-time*.013);
        float density = layers(cloudUV)+.23*layers(cloudUV*2.3);
        float cover = smoothstep(.55,.89,density)*smoothstep(.01,.13,y);
        vec3 clouds = mix(vec3(.81,.8,.76),vec3(.023,.047,.096),night);
        clouds *= 1.26 - .64*smoothstep(.55,.89,density);
        clouds += light*exp(-d*3.)*mix(.48,.12,night);
        sky = mix(sky,clouds,cover*(ready?.096:.88));
        gl_FragColor = vec4(mix(horizon,sky,smoothstep(.0,.062,y)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1600,32,18),material);
  dome.frustumCulled = false;
  // Let opaque waves and vessels reject hidden sky fragments first.
  dome.renderOrder = 1;
  return {
    dome,photo,
    update(camera: THREE.Camera, night: boolean, time: number) {
      dome.position.copy(camera.position);
      uniforms.source.value = lightPosition(night);
      uniforms.night.value = Number(night);
      uniforms.time.value = time;
    },
    dispose() { unbind(); field.dispose(); },
  };
}
