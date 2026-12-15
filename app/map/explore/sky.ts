import * as THREE from "three";
import { mulberry32 } from "../terrain";

/** The atlas never sees the horizon. At eye level the dome follows the
 * camera, with layered clouds, a moonlit star field or a low afternoon sun. */
export function horizon() {
  const rng = mulberry32(147);
  const field = new THREE.DataTexture(Uint8Array.from({ length: 256**2 }, () => rng()*256),256,256,THREE.RedFormat);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.minFilter = field.magFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  const uniforms = { field: {value:field}, night: {value:0}, time: {value:0} };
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
      uniform sampler2D field;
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
        vec3 horizon = mix(vec3(.94,.724,.512),vec3(.118,.216,.337),night);
        vec3 middle = mix(vec3(.28,.586,.889),vec3(.016,.052,.149),night);
        vec3 zenith = mix(vec3(.035,.186,.52),vec3(.002,.006,.035),night);
        vec3 sky = mix(horizon,middle,1.-exp(-y*6.));
        sky = mix(sky,zenith,smoothstep(.03,.94,y));
        vec3 source = normalize(vec3(mix(-.51,.42,night),.286,-1.));
        float d = distance(ray,source);
        vec3 light = mix(vec3(1.,.51,.18),vec3(.33,.64,1.),night);
        sky += (.14/(.048+10.*d*d)+.18*exp(-2.*d))*light;
        vec2 p = ray.xz/(.12+y);
        if (night>.5) {
          vec2 coords = ray.xz/(1.+y);
          sky += (stars(coords*134.)+.42*stars(coords*293.))*smoothstep(.03,.22,y)*vec3(.73,.88,1.);
          float aurora = exp(-abs(ray.y-.42-.19*ray.x)*11.) * layers(coords*13.);
          sky += vec3(.034,.12,.17)*aurora;
        }
        float disc = 1.-smoothstep(.043,.045,d);
        sky += disc*mix(vec3(1.7,1.52,1.08), vec3(.57,.74,.91)*(.62+layers(ray.xy*110.)), night);
        vec2 cloudUV = p*vec2(4.35,7.4)+vec2(time*.021,-time*.013);
        float density = layers(cloudUV)+.23*layers(cloudUV*2.3);
        float cover = smoothstep(.55,.89,density)*smoothstep(.01,.13,y);
        vec3 clouds = mix(vec3(1.,.88,.8),vec3(.062,.134,.249),night);
        clouds *= 1.26 - .64*smoothstep(.55,.89,density);
        clouds += light*exp(-d*3.)*.63;
        sky = mix(sky,clouds,cover*.88);
        gl_FragColor = vec4(mix(horizon,sky,smoothstep(0.,.09,y)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1600,32,18),material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return {
    dome,
    update(camera: THREE.Camera, night: boolean, time: number) {
      dome.position.copy(camera.position);
      uniforms.night.value = Number(night);
      uniforms.time.value = time;
    },
    dispose: () => field.dispose(),
  };
}
