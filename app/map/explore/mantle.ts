import * as THREE from "three";
import { model } from "../model";
import { mulberry32 } from "../terrain";
import { embroideredSilk, type dyes } from "./tailoring";
import type { Textures } from "./textures";

// Embroidered star chart. The cloth UVs stay fixed as the folds move.
function embroidery() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 768;
  const g = c.getContext("2d")!;
  const blue = g.createLinearGradient(0, 0, 0, c.height);
  blue.addColorStop(0, "#036675");
  blue.addColorStop(.35, "#087a90");
  blue.addColorStop(.82, "#183773");
  blue.addColorStop(1, "#0b183d");
  g.fillStyle = blue;
  g.fillRect(0, 0, c.width, c.height);
  g.translate(256, 0);
  const rand = mulberry32(136);
  for (let i=0; i<240; i++) {
    g.fillStyle = i % 4 ? "#5dffff6b" : "#c3fffcc4";
    const r = rand() * 2.4;
    g.fillRect(rand()*462-231, rand()*700, r, r);
  }
  const gold = "#ffc766", ivory = "#fff2bf";
  function line(color: string, w: number, ...points: number[]) {
    g.beginPath();
    for (let i=0; i<points.length; i+=2) g.lineTo(points[i], points[i+1]);
    g.strokeStyle = color;
    g.lineWidth = w;
    g.stroke();
  }
  function star(x:number, y:number, w:number, h:number, paint:string) {
    g.fillStyle = paint;
    g.beginPath();
    for (let i=0; i<8; i++) {
      const a = i * Math.PI/4, r = i%2 ? .27 : 1;
      g.lineTo(x + r*w*Math.sin(a), y + r*h*Math.cos(a));
    }
    g.fill();
  }
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    g.fillStyle = "#0e2146";
    g.fillRect(221, 0, 35, 768);
    line(gold, 12, 249,0, 249,766, -1,766);
    line(gold, 4, 223,0, 223,559, 143,684, 1,733);
    line(ivory, 2, 231,0, 231,590, 150,713, 0,750);
    line(gold, 6, 224,571, 224,729, 136,729, 224,604);
    line(gold, 3, 0,108, 155,300, 0,550);
    line("#b3fcff", 3, 0,171, 118,310, 0,476);
    for (let j=0; j<4; j++) {
      line("#ffd776", 5, 0,408-j*27, 149,275-j*24, 193,185-j*20);
      star(179, 420+j*58, 9-j, 19-j*2, gold);
    }
    star(191,701,13,22,ivory);
    g.restore();
  }
  for (const r of [71, 84, 99]) {
    g.beginPath();
    g.arc(0, 310, r, 0, Math.PI*2);
    g.strokeStyle = r === 84 ? ivory : gold;
    g.lineWidth = r === 84 ? 6 : 2;
    g.stroke();
  }
  star(0,310,127,162,gold);
  star(0,310,92,128,ivory);
  star(0,310,42,71,"#13708e");
  star(0,310,29,53,"#96ffff");
  star(0,569,21,41,gold);
  star(0,660,10,19,ivory);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function mantle(parent: THREE.Object3D,textures:Textures,dye:ReturnType<typeof dyes>) {
  const g = new THREE.PlaneGeometry(1, 1, 36, 24);
  const map = embroidery();
  const cloth = new THREE.Mesh(g, embroideredSilk(map,textures,dye));
  const cancel=textures.whenReady("mantle",()=>{
    cloth.material.map=textures.get("mantle");
  });
  cloth.frustumCulled = false;
  parent.add(cloth);
  const { position: pos, uv } = g.attributes;
  (pos as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  function flutter(time: number, pace: number, flight: number, turn: number, swim: number) {
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i) * 2 - 1, t = 1 - uv.getY(i);
      const fold = Math.cos(11*u + 1.8*t + .4*Math.sin(time*2 - t*3));
      const sway = Math.sin(time*3 - 4*t + u) * .045 + turn * .35;
      const w = .258 + t * (.168 + .094*flight);
      const lift = (.11 + pace*.22 + flight*.19 + swim*(.65-.49*pace)) * t;
      const ripple = Math.sin(8*t - time*(3 + 5*pace-2*swim) + u*2) * (.026 + pace*.048+swim*.047) * t;
      const hem = t * (1.157 - .15*Math.abs(u) + .032*fold);
      const x = w*u + sway*t*t;
      const y = .593 - hem * Math.cos(lift) + ripple*pace;
      const gathers = .012*Math.sin(19*u+3*t)*(1-t)**2;
      const z = .188 - u*u*.1 + t*.18 + hem*Math.sin(lift) + fold*(.023+.026*t) + gathers + ripple;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  return { flutter, dispose() { cancel(); map.dispose(); } };
}

/** Articulated brass spars and overlapping, faceted glass vanes. */
export function glider() {
  const frame = model(), glass = model();
  const end = new THREE.Vector3();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0,0), new THREE.Vector3(.5,.33,.04),
    new THREE.Vector3(1.13,.45,.05), new THREE.Vector3(1.75,.41,.13),
    new THREE.Vector3(2.42,.58,.34),
  ]);
  frame.add(new THREE.TubeGeometry(curve, 32, .036, 8), 0xffc664, 0,0,0);
  for (let i = 0; i < 10; i++) {
    const t = i/10, a = curve.getPoint(t), b = curve.getPoint(t+.1);
    const reach = .5 + Math.sin(t*Math.PI)*.49 - t*.25;
    const tip = new THREE.Vector3(b.x + reach*(.36+t*.35), b.y - reach*(1-t*.54), b.z + reach*.68);
    const ridge = a.clone().lerp(tip, .48);
    ridge.y += .098;
    const point = b.clone().lerp(tip, .65);
    point.x += .093;
    const blade = new THREE.BufferGeometry().setFromPoints([a, b, point, tip, ridge]);
    blade.setAttribute("color",new THREE.Float32BufferAttribute([
      .28,.47,.69,  .5,.74,.98,  .86,.95,1,  1.6,1.41,1.25,  1.04,1.1,1.14,
    ],3));
    blade.setIndex([0,1,4, 1,2,4, 2,3,4, 3,0,4]);
    blade.computeVertexNormals();
    glass.add(blade, [0x1771ab,0x26c4db,0x51eff4,0x81fff0][Math.floor(t*4)], 0,0,0);
    const edge = new THREE.CatmullRomCurve3([a,ridge,tip]);
    frame.add(new THREE.TubeGeometry(edge, 7, .014, 5), 0xffcd6e, 0,0,0);
    glass.add(new THREE.OctahedronGeometry(.035).scale(1,2,1), 0xfaffdf, tip.x,tip.y,tip.z);
    end.copy(tip);
  }
  const wing = frame.finish();
  wing.add(glass.finish(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  return { wing, end };
}
