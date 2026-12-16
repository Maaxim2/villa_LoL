import * as THREE from "three";
import { model } from "../model";
import { mulberry32 } from "../terrain";
import { black, brass, iron } from "./ironwork";
import { canal } from "./zaunStreets";

function ventilator() {
  const part=model();
  const blade=new THREE.Shape();
  blade.moveTo(0,2);
  blade.quadraticCurveTo(-3,6,0,15.1);
  blade.quadraticCurveTo(3,16,6.6,13.7);
  blade.quadraticCurveTo(.83,8,1.67,1);
  blade.closePath();
  const casting=new THREE.ExtrudeGeometry(blade,{depth:.44,curveSegments:6,bevelEnabled:false});
  for(let i=0;i<9;i++) part.add(casting.clone().rotateY(.18).rotateZ(i*Math.PI*2/9),iron,0,0,0);
  casting.dispose();
  for(const [color,r,z] of [[black,4,.43],[brass,3.8,1.22],[iron,3.37,1.92],[brass,1.31,2.38]]) {
    part.add(new THREE.CylinderGeometry(r,r,.94,24).rotateX(Math.PI/2),color,0,0,z);
  }
  const rotor=part.finish();
  rotor.userData.finish="tackle";
  rotor.position.set(0,35,-95.12);
  return rotor;
}

function runoff(seconds:{value:number}) {
  const water=new THREE.Mesh(new THREE.PlaneGeometry(108,canal.south-canal.north).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      uniforms:{seconds},
      vertexShader:`
        varying vec3 p;
        void main() {
          p=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 p;
        uniform float seconds;
        void main() {
          vec2 uv=p.xz;
          float ripples=sin(uv.x*1.72+sin(uv.y*1.36)+seconds*2.);
          float r=sin(uv.y*5.7+ripples+.4*sin(uv.x*5.-seconds*4.)-seconds*1.75);
          float lamp=exp(-abs(abs(uv.x+r*1.3)-10.)*.56);
          float foam=smoothstep(.86,1.,r)*smoothstep(.0,.8,ripples);
          vec3 colour=mix(vec3(.006,.061,.055),vec3(.11,.41,.13),.44+.36*ripples);
          colour+=vec3(.45,.87,.21)*(lamp*(.46+.33*r)+foam*.37+.39*smoothstep(7.,9.,abs(uv.y)));
          gl_FragColor=vec4(colour,1.);
          #include <colorspace_fragment>
        }`,
    }));
  water.position.set(0,canal.level,(canal.north+canal.south)/2);
  return water;
}

/** Soft particles expand with height. Keep them out of the cached depth
 * pass so the steam can move even while the player stands still. */
function vapour(seconds:{value:number},small:boolean) {
  const rng=mulberry32(3754), points:number[]=[], seeds:number[]=[];
  const vents=[
    [-14,2,-23],[15,2,-20],[36,2,-26],[-39,2,-19],
    [-25,13,-86],[26,13,-88],[-11,14,-94],[9,14,-93],
    [-31,20,37],[32,20,68],[-34,33,12],[30,44,-49],
  ];
  for (const [x,y,z] of vents) {
    for(let i=0;i<(small?9:16);i++) {
      points.push(x,y,z);
      seeds.push(rng(),rng(),rng());
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setAttribute("seed",new THREE.Float32BufferAttribute(seeds,3));
  const clouds=new THREE.Points(g,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{seconds},
    vertexShader:`
      attribute vec3 seed;
      uniform float seconds;
      varying float strength,phase;
      void main(){
        float t=fract(seed.y+seconds*(.053+seed.z*.047));
        phase=seed.x*29.+t*4.;
        vec3 puff=position+vec3((sin(phase)+seed.x-.45)*(1.+5.*t),
          t*(position.y<3.?12.:25.),cos(phase)*(1.+t*2.7));
        vec4 eye=modelViewMatrix*vec4(puff,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((2000.+t*7400.)/-eye.z,4.,165.);
        strength=sin(t*3.14159)*.188*smoothstep(5.,21.,-eye.z);
      }`,
    fragmentShader:`
      varying float strength,phase;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float falloff=max(0.,1.-dot(p,p));
        float wisp=.7+.3*sin(7.*p.x+phase+sin(9.*p.y-phase));
        gl_FragColor=vec4(.28,.65,.38,strength*falloff*falloff*wisp);
        #include <colorspace_fragment>
      }`,
  }));
  clouds.frustumCulled=false;
  return clouds;
}

export function zaunEffects(effects:THREE.Scene,small:boolean) {
  const seconds={value:0}, rotor=ventilator();
  effects.add(rotor,runoff(seconds),vapour(seconds,small));
  return (time:number,layer=effects)=>{
    if(rotor.parent!==layer) layer.add(rotor);
    rotor.rotation.z=time*.55;
    seconds.value=time;
  };
}
