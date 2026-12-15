import * as THREE from "three";

/** Leave a brief thread of light behind a wingtip. Sampling by distance
 * keeps the ribbon smooth through turns at different frame rates. */
export function wingTrail(wing: THREE.Object3D, tip: THREE.Vector3) {
  const steps = 20, spacing = .8;
  const geometry = new THREE.PlaneGeometry(1,1,1,steps);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  const strength = {value:0};
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: {strength}, transparent:true, depthWrite:false, side:THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 along;
      void main(){
        along = uv;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 along;
      uniform float strength;
      void main(){
        float edge = abs(along.x*2.-1.);
        float core = exp(-edge*edge*75.);
        float halo = exp(-edge*edge*4.);
        gl_FragColor = vec4(.19+core*.48,.86,1.,strength*along.y*along.y*(core*.57+halo*.23));
        #include <colorspace_fragment>
      }`,
  }));
  mesh.material.forceSinglePass = true;
  mesh.frustumCulled = false;
  const samples = Array.from({length:steps+1},()=>new THREE.Vector3());
  const eye = new THREE.Vector3(), width = new THREE.Vector3(), cursor = new THREE.Vector3();
  function update(camera: THREE.Camera, intensity: number) {
    strength.value = intensity;
    if (intensity < .01) { mesh.visible = false; return; }
    wing.localToWorld(cursor.copy(tip));
    if (!mesh.visible) for (const point of samples) point.copy(cursor);
    mesh.visible = true;
    samples[0].copy(cursor);
    const gap = cursor.distanceTo(samples[1]);
    if (gap > spacing) {
      const count = Math.min(steps,Math.floor(gap/spacing));
      for (let j=steps; j>count; j--) samples[j].copy(samples[j-count]);
      for (let j=1; j<=count; j++) samples[j].lerpVectors(cursor,samples[count+1] ?? samples[steps],j*spacing/gap);
    }
    for (let j=0; j<=steps; j++) {
      const point = samples[j];
      eye.subVectors(camera.position,point);
      width.subVectors(samples[Math.min(steps,j+1)],samples[Math.max(0,j-1)]).cross(eye).setLength(.31-j*.009);
      position.setXYZ(j*2,point.x-width.x,point.y-width.y,point.z-width.z);
      position.setXYZ(j*2+1,point.x+width.x,point.y+width.y,point.z+width.z);
    }
    position.needsUpdate = true;
  }
  mesh.visible = false;
  return {mesh,update};
}
