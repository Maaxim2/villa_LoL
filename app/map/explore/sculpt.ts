import * as THREE from "three";
import { model } from "../model";

export type V=[number,number,number];
export type Sculpt=ReturnType<typeof sculpt>;

const axis=new THREE.Vector3(0,1,0);

/** The effects layer has no environment map. Give the figures a soft
 * reflected sky, a warm bounce and a narrow highlight on polished edges. */
export function sculptureMaterials() {
  function surface(roughness:number,metalness:number) {
    const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness,metalness,side:THREE.DoubleSide});
    m.onBeforeCompile=shader=>{
      shader.vertexShader="varying vec3 grainPos;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        grainPos=position;
      `);
      shader.fragmentShader="varying vec3 grainPos;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        vec3 viewDir=normalize(vViewPosition);
        float rim=pow(1.-clamp(dot(normal,viewDir),0.,1.),3.);
        vec3 bounce=normalize(vec3(-.84,.57,.65));
        float key=clamp(dot(normal,bounce)*.8+.2,0.,1.);
        vec3 ambient=vec3(.088,.09,.13)+vec3(.83,.64,.45)*key
          +vec3(.06,.17,.22)*max(0.,dot(normal,vec3(.78,.32,.34)));
        float glint=max(0.,dot(normal,normalize(bounce+viewDir)));
        float sheen=pow(glint,mix(58.,16.,roughnessFactor));
        vec3 grit=fract(grainPos*vec3(134.37,367.65,186.21));
        grit+=dot(grit,grit.yzx+17.15);
        float grain=fract((grit.x+grit.y)*grit.z);
        outgoingLight+=diffuseColor.rgb*ambient+vec3(.94,.74,.5)*sheen*(.046+.83*metalnessFactor);
        outgoingLight*=.92+.15*grain;
        outgoingLight+=vec3(.12,.22,.29)*rim;
        #include <opaque_fragment>
      `);
    };
    return m;
  }
  return {
    fabric:surface(.69,.04), metal:surface(.31,.41),
    glow:new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),
  };
}

export function sculpt() {
  const shape=model();
  const add=shape.add;
  function oval(c:number,x:number,y:number,z:number,rx:number,ry:number,rz:number,tilt=0) {
    add(new THREE.SphereGeometry(1,14,10).scale(rx,ry,rz).rotateZ(tilt),c,x,y,z);
  }
  function gem(c:number,x:number,y:number,z:number,rx:number,ry:number,rz:number,tilt=0) {
    add(new THREE.OctahedronGeometry(1).scale(rx,ry,rz).rotateZ(tilt),c,x,y,z);
  }
  function rod(c:number,a:V,b:V,r:number,tip=r,sides=12) {
    const from=new THREE.Vector3(...a),d=new THREE.Vector3(...b).sub(from);
    const mid=from.addScaledVector(d,.5);
    const s=new THREE.CylinderGeometry(tip,r,d.length(),sides);
    s.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis,d.normalize()));
    add(s,c,mid.x,mid.y,mid.z);
  }
  function ring(c:number,x:number,y:number,z:number,r:number,w:number,pitch=0,roll=0) {
    add(new THREE.TorusGeometry(r,w,6,24).rotateX(pitch).rotateZ(roll),c,x,y,z);
  }
  // An elliptical stack of sections, for fitted cloth, bent hats and faces.
  function profile(c:number,sections:[y:number,r:number,depth:number,x?:number,z?:number][],folds=0) {
    const n=28, g=new THREE.LatheGeometry(sections.map(([y,r])=>new THREE.Vector2(r,y)),n);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const [,r,d,x=0,z=0]=sections[i%sections.length];
      const a=Math.floor(i/sections.length)*Math.PI*2/n;
      const crease=1+folds*Math.sin(7*a+.66);
      p.setXYZ(i,x+Math.sin(a)*r*crease,p.getY(i),z+Math.cos(a)*d*crease);
    }
    g.computeVertexNormals();
    add(g,c,0,0,0);
  }
  // A swept lock of hair or fur, thick at the roots and tapered at the end.
  function strand(c:number,root:number,tip:number,...points:V[]) {
    const path=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
    const n=points.length*3, sides=6;
    const g=new THREE.TubeGeometry(path,n,1,sides);
    const p=g.attributes.position;
    for(let j=0;j<=n;j++) {
      const v=path.getPointAt(j/n), r=THREE.MathUtils.lerp(root,tip,(j/n)**1.35);
      for(let k=0;k<=sides;k++) {
        const i=j*(sides+1)+k;
        p.setXYZ(i,v.x+(p.getX(i)-v.x)*r,v.y+(p.getY(i)-v.y)*r,v.z+(p.getZ(i)-v.z)*r);
      }
    }
    g.computeVertexNormals();
    add(g,c,0,0,0);
  }
  function disk(c:number,x:number,y:number,z:number,r:number,h:number) {
    rod(c,[x,y,z-h/2],[x,y,z+h/2],r,r,28);
  }
  function finish(parent:THREE.Object3D,material:THREE.Material,pivot:V=[0,0,0]) {
    const mesh=shape.finish(material);
    mesh.geometry.translate(-pivot[0],-pivot[1],-pivot[2]);
    mesh.position.set(...pivot);
    parent.add(mesh);
    return mesh;
  }
  return {oval,gem,rod,ring,profile,strand,disk,beam:shape.beam,add,finish};
}

export const ink=0x171421, leather=0x522e29, gold=0xe6a24a, rim=0xffdb8a, ivory=0xffeed2;
export const steel=0x75849b, crimson=0xaf2534, indigo=0x302454, jade=0x36d6cb;

/** All figures face local +Z, with the soles of the feet on Y=0. */
export function figure() {
  const root=new THREE.Group(), upper=new THREE.Group(), head=new THREE.Group();
  root.add(upper);
  upper.add(head);
  const materials=sculptureMaterials();
  const lower=sculpt(), body=sculpt(), face=sculpt(), trim=sculpt(), light=sculpt();
  const gestures:((time:number,engaged:boolean)=>void)[]=[];
  function complete(eyeY:number,breath=.009) {
    lower.finish(root,materials.fabric);
    body.finish(upper,materials.fabric);
    trim.finish(upper,materials.metal);
    light.finish(upper,materials.glow);
    face.finish(head,materials.fabric);
    head.position.y=eyeY;
    function animate(time:number,turn:number,engaged:boolean) {
      upper.position.y=breath*(.5+.5*Math.sin(time*2.35));
      upper.rotation.y=.028*Math.sin(time*1.14)+turn*.29-.081;
      head.rotation.y=turn*.71+.081+.035*Math.sin(time*1.7);
      head.rotation.x=(engaged ? .047 : .025)*Math.sin(time*(engaged ? 3.11 : 1.75));
      head.rotation.z=.027*Math.sin(time*1.21)+(engaged ? .044 : 0);
      for(const move of gestures) move(time,engaged);
    }
    return {root,animate};
  }
  return {root,upper,head,lower,body,face,trim,light,materials,gestures,complete};
}
export type Figure=ReturnType<typeof figure>;
