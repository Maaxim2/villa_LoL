import * as THREE from "three";
import type { Explorer } from "@/lib/voyage";
import { model } from "../model";
import type { dyes } from "./tailoring";

const tau = Math.PI * 2;
const gold = 0xffc369, ivory = 0xffebb2, ink = 0x101931;
const size = 40;
const ring = (radius: number, tube: number) => new THREE.TorusGeometry(radius, tube, 7, 40);
const prism = (w: number, h: number, d: number) => new THREE.OctahedronGeometry(1).scale(w, h, d);
const ball = (w: number, h: number, d: number) => new THREE.SphereGeometry(1, 24, 16).scale(w, h, d);
const jewel = (hue: number, brightness: number) => new THREE.Color().setHSL(hue, .74, brightness, THREE.SRGBColorSpace);

export function portraitURL(profile: Explorer, version: string) {
  if (profile.profileIcon == null) return;
  return `/api/art?kind=profile&id=${profile.profileIcon}&v=${encodeURIComponent(version)}`;
}

/** Saturated half-tones carry the palette. Ignore the black vignette and
 * white highlights. Monochrome and missing portraits get stable colours. */
export function livery(seed: string, pixels?: Uint8ClampedArray) {
  let hash = 2166136261;
  for (const c of seed) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  let hue = hash % 360 / 360;
  const weights = new Float32Array(24);
  const color = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  if (pixels) for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    color.setRGB(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255).getHSL(hsl);
    if (hsl.l < .1 || hsl.l > .9 || hsl.s < .14) continue;
    weights[Math.round(hsl.h * 24) % 24] += hsl.s * (1 - 1.8 * Math.abs(.5 - hsl.l));
  }
  const high = Math.max(...weights);
  if (high > 0) hue = weights.indexOf(high) / 24;
  const second = weights.map((w, i) => (Math.cos(tau * (i / 24 - hue)) > .45 ? 0 : w));
  const accent = high && Math.max(...second) > high * .09
    ? second.indexOf(Math.max(...second)) / 24 : hue < .15 || hue > .86 ? .11 : .48;
  return { main: jewel(hue, .42), trim: jewel(accent, .66), crest: hash % 4 };
}

/** Sculpt a convex mask from the profile's luminance, with the original
 * portrait UVs following the relief. The edges disappear under a raised rim. */
export function reliefMask(pixels: Uint8ClampedArray) {
  const rings = 20, segments = 48;
  const points: number[] = [], indices: number[] = [], uv: number[] = [];
  function vertex(x: number, y: number, r: number) {
    const u = .5 + x * .49, v = .5 + y * .49;
    const i = 4 * (Math.floor(u * size) + Math.floor((1 - v) * size) * size);
    const value = (pixels[i] * .3 + pixels[i + 1] * .6 + pixels[i + 2] * .1) / 255;
    const depth = Math.sqrt(1 - r * r);
    points.push(x, y, depth * (.38 + .068 * value));
    uv.push(u, v);
  }
  vertex(0, 0, 0);
  for (let ring = 1; ring <= rings; ring++) {
    const r = Math.sin(Math.PI * .5 * ring / rings);
    for (let j = 0; j < segments; j++) {
      const a = j * tau / segments;
      vertex(r * Math.cos(a), r * Math.sin(a), r);
      const start = (ring - 1) * segments + 1;
      const b = start + j, c = start + (j + 1) % segments;
      if (ring === 1) indices.push(0, b, c);
      else indices.push(b - segments, b, c, b - segments, c, c - segments);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Build each of the four silhouettes once. The templates are CPU data
// only, with no references to profiles or uploaded textures.
const shapes=new Map<number,ReturnType<typeof ornamentShape>>();
function ornamentShape(crest:number) {
  const helm = model(), badge = model();
  // Pure blue and green mark the two dye channels in the template.
  const main=0x0000ff, trim=0x00ff00;
  helm.add(ball(.298, .296, .291), main, 0, .04, 0);
  helm.add(ring(.277, .029), gold, 0, .043, -.21);
  helm.add(ring(.26, .009), ivory, 0, .043, -.232);
  helm.add(ring(.27, .018).rotateY(Math.PI / 2), gold, 0, .049, .026);
  // Follow the curvature of the helmet around to the small clasp at the
  // nape. Both the front and the chase camera see the icon's second dye.
  helm.add(prism(.069, .103, .034), gold, 0, .034, .297);
  helm.add(prism(.041, .072, .023), trim, 0, .034, .318);
  helm.add(prism(.052, .064, .032), gold, 0, .318, -.232);
  helm.add(prism(.029, .042, .019), trim, 0, .318, -.257);
  for (const s of [-1, 1]) {
    for (const stripe of [-1, 1]) {
      const arc = Array.from({ length: 10 }, (_, i) => {
        const a = i / 9 * 1.53, b = -.04 + stripe * (.135 + .32 * Math.sin(a * 1.8));
        return new THREE.Vector3(s * .299 * Math.cos(b) * Math.sin(a), .04 + .297 * Math.sin(b),
          .293 * Math.cos(b) * Math.cos(a));
      });
      helm.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 16, .008, 5), gold, 0, 0, 0);
    }
    helm.add(prism(.038, .073, .026), gold, s * .277, .043, -.218);
    helm.add(prism(.025, .049, .017), trim, s * .283, .043, -.241);
    helm.add(ball(.067, .105, .094), gold, s * .277, .057, -.021);
    helm.add(prism(.047, .084, .067), trim, s * .311, .055, -.026);
    if (crest === 0) {
      // Twin swept ears with a contrasting inner facet.
      helm.add(new THREE.ConeGeometry(.156, .34, 4).rotateZ(-s * .5), main, s * .206, .313, .016);
      helm.add(prism(.074, .161, .052).rotateZ(-s * .5), trim, s * .208, .312, -.066);
    } else if (crest === 1) {
      for (let i = 0; i < 3; i++)
        helm.add(prism(.06, .204 - i * .036, .037).rotateZ(-s * (.4 + i * .4)),
          i === 1 ? trim : gold, s * (.301 + i * .028), .201 - .056 * i, .015);
    } else if (crest === 2) {
      const points = [[.2, .14, .03], [.337, .193, .023], [.377, .334, .006], [.299, .418, -.041]];
      helm.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x,y,z]) =>
        new THREE.Vector3(s * x, y, z))), 10, .047, 8), gold, 0, 0, 0);
      helm.add(prism(.053, .098, .049).rotateZ(s * .53), trim, s * .289, .426, -.038);
    } else {
      for (let i = 0; i < 2; i++)
        helm.add(prism(.078, .184 - .042 * i, .083).rotateZ(-s * (.37 + i * .27)), i ? trim : gold,
          s * (.127 + i * .107), .326 - i * .082, 0);
    }
    badge.add(prism(.054, .129, .028).rotateZ(-s * .68), gold, s * .232, .113, 0);
    badge.add(prism(.029, .091, .019).rotateZ(-s * .68), trim, s * .232, .113, .026);
  }
  helm.add(prism(.072, crest === 3 ? .168 : .078, .059), trim, 0, .335, -.028);
  badge.add(ball(.137, .142, .086), gold, 0, 0, -.048);
  badge.add(ball(.244, .244, .066), ink, 0, 0, 0);
  badge.add(ring(.225, .02), gold, 0, 0, .039);
  badge.add(ring(.211, .006), ivory, 0, 0, .056);
  badge.add(prism(.048, .093, .032), trim, 0, -.227, .014);
  // The fallback face is the tail of the same index buffer. Stop drawing
  // it when the portrait arrives without rebuilding the metalwork.
  const headCount=helm.count, backCount=badge.count;
  helm.add(ball(.255, .249, .103), ink, 0, .038, -.204);
  for (const s of [-1, 1]) {
    helm.add(ball(.037, .076, .023).rotateZ(-s * .17), 0xfffbd7, s * .091, .016, -.302);
    badge.add(prism(.047, .158, .031).rotateZ(s * .785), trim, 0, 0, .065);
  }
  for (const angle of [0, Math.PI / 2]) badge.add(prism(.049, .194, .041).rotateZ(angle), gold, 0, 0, .087);
  badge.add(prism(.05, .081, .024), trim, 0, 0, .141);
  function part(geometry:THREE.BufferGeometry,count:number) {
    const colors=geometry.attributes.color;
    const body:number[]=[], border:number[]=[];
    for(let i=0;i<colors.count;i++) {
      if(colors.getX(i)!==0) continue;
      if(colors.getZ(i)===1) body.push(i);
      if(colors.getY(i)===1) border.push(i);
    }
    return {geometry,count,body,border};
  }
  return [part(helm.geometry(),headCount),part(badge.geometry(),backCount)];
}

/** Prime one crest per preparation frame, alongside the texture uploads. */
export function primeOrnaments() {
  for(let i=0;i<4;i++) if(!shapes.has(i)) {
    shapes.set(i,ornamentShape(i));
    break;
  }
  return shapes.size===4;
}

function ornaments(crest:number) {
  if(!shapes.has(crest)) shapes.set(crest,ornamentShape(crest));
  const parts=shapes.get(crest)!;
  const meshes=parts.map(({geometry})=>new THREE.Mesh(geometry.clone(),
    new THREE.MeshStandardMaterial({vertexColors:true,roughness:.66,side:THREE.DoubleSide})));
  const [head,back]=meshes;
  head.name="summoner-helm";
  back.name="summoner-crest";
  function paint(palette:ReturnType<typeof livery>,portrait:boolean) {
    const main=new THREE.Color(palette.main.getHex()), trim=new THREE.Color(palette.trim.getHex());
    parts.forEach(({body,border,count},i)=>{
      const {geometry}=meshes[i], colors=geometry.attributes.color;
      for(const v of body) colors.setXYZ(v,main.r,main.g,main.b);
      for(const v of border) colors.setXYZ(v,trim.r,trim.g,trim.b);
      colors.needsUpdate=true;
      geometry.setDrawRange(0,portrait?count:Infinity);
    });
  }
  return {head,back,paint};
}

/** One lifetime per traveller. The same geometry and portrait texture
 * serve the face and the back of the cloak, including while gliding. */
export function summoner(head: THREE.Object3D, chest: THREE.Object3D, compass: THREE.Object3D,
  dye: ReturnType<typeof dyes>, refresh: () => void) {
  let key = "", pending: HTMLImageElement | undefined;
  let gear: ReturnType<typeof ornaments> | undefined;
  let portrait: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
  function clear() {
    if (pending) pending.onload = pending.onerror = null;
    pending = undefined;
    if (gear) for (const mesh of [gear.head, gear.back]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    gear = undefined;
    portrait?.geometry.dispose();
    portrait?.material.map?.dispose();
    portrait?.material.dispose();
    portrait = undefined;
  }
  function dress(profile: Explorer, image?: HTMLImageElement, pixels?: Uint8ClampedArray) {
    const palette = livery(String(profile.profileIcon ?? profile.puuid), pixels);
    dye.main.copy(palette.main);
    dye.trim.copy(palette.trim);
    if(!gear) {
      gear=ornaments(palette.crest);
      head.add(gear.head);
      chest.add(gear.back);
    }
    gear.paint(palette,!!pixels);
    if (image && pixels) {
      const map = new THREE.Texture(image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      map.needsUpdate = true;
      portrait = new THREE.Mesh(reliefMask(pixels), new THREE.MeshStandardMaterial({
        map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .37, roughness: .8,
      }));
      portrait.name = "summoner-portrait";
      portrait.rotation.y = Math.PI;
      portrait.scale.setScalar(.266);
      portrait.position.set(0, .043, -.222);
      gear.head.add(portrait);
      const shield = portrait.clone();
      // Copying the half-turn can also rotate the X and Z Euler axes.
      // The back of the cloak needs the original, outward-facing normal.
      shield.quaternion.identity();
      shield.position.set(0, 0, .058);
      shield.scale.set(.217, .217, .114);
      gear.back.add(shield);
    }
    refresh();
  }
  return {
    set(profile: Explorer | undefined, version: string) {
      const src = profile && portraitURL(profile, version);
      const next = profile ? profile.puuid + "/" + (src ?? "") : "";
      if (key === next) return;
      key = next;
      dye.enabled.value = !!profile;
      compass.visible = !profile;
      clear();
      if (!profile) { refresh(); return; }
      dress(profile);
      if (!src || typeof Image === "undefined") return;
      const image = pending = new Image();
      image.decoding = "async";
      image.onload = () => {
        if (image !== pending) return;
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const context = c.getContext("2d");
        if (!context) return;
        context.drawImage(image, 0, 0, size, size);
        pending=undefined;
        image.onload=image.onerror=null;
        dress(profile, image, context.getImageData(0, 0, size, size).data);
      };
      image.onerror = () => { if (pending === image) pending = undefined; };
      image.src = src;
    },
    fit(pace: number, flight: number, swim: number) {
      if (!gear) return;
      const tilt = .26 + .18 * pace + .14 * flight + .31 * swim;
      gear.back.rotation.x = -tilt;
      gear.back.position.set(0, .324, .254 + .235 * Math.sin(tilt));
    },
    dispose: clear,
  };
}
