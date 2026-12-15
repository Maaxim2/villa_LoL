import * as THREE from "three";
import { mulberry32 } from "../terrain";
import { WORLD } from "../trail";
import type { Pose } from "./movement";
import type { Surfaces } from "./surfaces";

/** Rings on the ground, ascending sparks and the contact shadow. The latter
 * doubles as a ripple when skimming the sea. No dynamic shadow-map pass. */
export function summoning(surface: Surfaces) {
  const group = new THREE.Group();
  const uniforms = {
    age: {value:0}, time: {value:0}, height: {value:0}, water: {value:0},
  };
  const ground = new THREE.PlaneGeometry(17,17,12,12).rotateX(-Math.PI/2);
  const vertices = ground.getAttribute("position") as THREE.BufferAttribute;
  vertices.setUsage(THREE.DynamicDrawUsage);
  const plane = new THREE.Mesh(ground, new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,
    vertexShader:`
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 at;
      uniform float age, height, time, water;
      float line(float d, float thickness){
        return 1.-smoothstep(thickness,thickness+.01,abs(d));
      }
      void main(){
        float r=length(at);
        float a=atan(at.y,at.x);
        float f=1.-smoothstep(.48,1.42,age);
        float t=r*(1.+.29*f);
        float dial=line(t-.81,.012)+line(t-.88,.007)+line(t-.58,.005);
        dial+=line(t-.736,.055)*step(.89,cos(36.*(a+age*.64)));
        dial+=line(t-.45-.14*cos(8.*a-3.*age),.005);
        float shade=exp(-19.*r*r)*.73*exp(-.073*height);
        float wave=fract(time*.94-r*2.);
        float foam=water*exp(-height*.1)*(1.-r)*(.14+line(wave-.5,.046))*.65;
        float energy=f*(dial+.45*exp(-2.*r*r)) + foam;
        vec3 hue=mix(vec3(.08,.98,1.),vec3(1.,.68,.22),step(.79,t)*f);
        gl_FragColor=vec4(mix(vec3(.002,.006,.026),hue,smoothstep(.02,.23,energy)),
                         clamp(shade+energy,0.,1.));
        #include <colorspace_fragment>
      }`,
  }));
  let lastX = NaN, lastZ = NaN, lastFloor = NaN;
  const rand = mulberry32(844), seeds = [];
  for (let i=0; i<114; i++) seeds.push(rand(),rand(),rand());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(seeds,3));
  const sparks = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float age;
      varying vec3 colour;
      varying float strength;
      void main(){
        float progress=clamp((age-position.x*.36)*.84,0.,1.);
        float a=position.z*6.283+progress*(2.+position.x*3.);
        float d=2.2+position.y*4.4-1.6*progress;
        vec3 p=vec3(cos(a)*d,progress*(8.+position.y*9.),sin(a)*d);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((100.+position.x*174.)/gl_Position.w,1.,22.);
        colour=mix(vec3(.09,.98,1.),vec3(1.,.68,.17),step(.45,position.x));
        strength=sin(progress*3.14159);
      }`,
    fragmentShader:`
      varying vec3 colour;
      varying float strength;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        float glow=exp(-13.*length(p))+.78*exp(-10.*(p.x+p.y));
        gl_FragColor=vec4(colour,strength*glow*2.);
        #include <colorspace_fragment>
      }`,
  }));
  sparks.frustumCulled = false;
  group.add(plane,sparks);
  function update(p: Pose, time: number, motion: boolean) {
    group.position.set(p.x - WORLD.w/2,p.floor+.08,p.z - WORLD.h/2);
    uniforms.age.value = motion ? p.age : 2;
    uniforms.time.value = time;
    uniforms.height.value = p.y-p.floor;
    uniforms.water.value = Number(p.water);
    sparks.visible = motion && p.age < 1.6;
    plane.visible = p.y-p.floor < 46;
    if (!plane.visible || (lastX===p.x && lastZ===p.z && lastFloor===p.floor)) return;
    if (p.water && lastFloor===0) return;
    // Drape the contact shadow over individual terrain triangles instead of
    // projecting a flat disc through a curved slope or a stair tread.
    for (let i=0;i<vertices.count;i++) {
      const x = p.x + vertices.getX(i), z = p.z + vertices.getZ(i);
      const h = p.water ? 0 : surface(x,z,p.floor+2).floor-p.floor;
      // Do not bend the glyph up a barrel or down over the edge of a quay.
      vertices.setY(i,Math.abs(h) < 1.8 ? h : 0);
    }
    vertices.needsUpdate = true;
    lastX = p.x; lastZ = p.z; lastFloor = p.floor;
  }
  return { group, update };
}
