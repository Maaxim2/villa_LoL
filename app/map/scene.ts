/**
 * The 2.5D villa map: the baked terrain painting draped over its real relief, seen at an angle
 * like a model on a table. Static lighting (baked), a camera that drifts very slowly,
 * a few small buildings. Player pins are HTML, placed every frame through `project`.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { paintTerrain } from "./render";
import { addLandmarks } from "./landmarks";
import { addSpots, type Spot3D, type Spots } from "./spots3d";
import { boxUV, mat, skyEnv, tileOf, waveNormals, type MatKind } from "./materials";
import { BEACONS, buildTerrain, CELL, GRID, HAMLET_T, RELIEF, routeAt, bridge, VILLA, WORLD, type Terrain } from "./terrain";

/** Vertical exaggeration on screen (world px per height unit). */
export const LIFT = RELIEF * 0.36;
const BASE = 26; // thickness of the model's base under sea level

export function heightLerp(t: Terrain, x: number, y: number) {
  const gx = Math.min(GRID.w - 1.001, Math.max(0, x / CELL - 0.5));
  const gy = Math.min(GRID.h - 1.001, Math.max(0, y / CELL - 0.5));
  const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
  const H = t.height, w = GRID.w;
  const a = H[iy * w + ix], b = H[iy * w + ix + 1], c = H[(iy + 1) * w + ix], d = H[(iy + 1) * w + ix + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
/** Screen elevation of the ground (sea is flat). */
export const groundY = (t: Terrain, x: number, y: number) => Math.max(0, heightLerp(t, x, y)) * LIFT;
/** World (map px) to scene coordinates: the map is centred on the origin, north = -z. */
export const toScene = (t: Terrain, x: number, y: number, up = 0) => new THREE.Vector3(x - WORLD.w / 2, groundY(t, x, y) + up, y - WORLD.h / 2);

export interface MapScene {
  /** Screen position (css px) of a map point, `up` scene units above the ground; visible = in front of the camera. */
  project(x: number, y: number, up?: number): { x: number; y: number; visible: boolean };
  setSize(w: number, h: number): void;
  /** Easter egg under a screen point (css px), if any. */
  pick(x: number, y: number): string | undefined;
  /** Back to the starting view. */
  home(): void;
  /** Centre the camera on a map point. */
  focus(x: number, y: number): void;
  setNight(night: boolean): void;
  setBeacons(lit: boolean[]): void;
  /** Places on the road: champions met and mode places. Tapping one picks "spot:<id>". */
  setSpots(list: Spot3D[]): void;
  /** Returns true when a new frame was drawn. */
  render(time: number): boolean;
  dispose(): void;
}

function roofHouse(w: number, d: number, h: number, roof: THREE.Material, wall: THREE.Material) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
  body.position.y = h / 2;
  g.add(body);
  const rg = new THREE.CylinderGeometry(0.01, w * 0.62, h * 0.7, 4, 1);
  rg.rotateY(Math.PI / 4);
  rg.scale(1, 1, d / w);
  const r = new THREE.Mesh(rg, roof);
  r.position.y = h + h * 0.35;
  g.add(r);
  return g;
}

export function createMapScene(canvas: HTMLCanvasElement, night: boolean, dpr: number): MapScene {
  const terrain = buildTerrain();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // nothing moves: shadows are drawn once
  renderer.shadowMap.needsUpdate = true;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.6, 5, 9000);

  /* ---------- terrain mesh ---------- */
  const SEG_X = small ? 320 : 480, SEG_Z = small ? 200 : 300;
  const geo = new THREE.PlaneGeometry(WORLD.w, WORLD.h, SEG_X, SEG_Z);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + WORLD.w / 2, z = pos.getZ(i) + WORLD.h / 2;
    pos.setY(i, groundY(terrain, x, z));
  }
  geo.computeVertexNormals();
  const texFor = (n: boolean) => {
    const img = paintTerrain(Math.min(small ? 2048 : 3072, renderer.capabilities.maxTextureSize), n);
    const tex = img ? new THREE.CanvasTexture(img) : undefined;
    if (tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
    }
    return tex;
  };
  const textures: Record<string, THREE.Texture | undefined> = {};
  const getTex = (n: boolean) => (textures[n ? "n" : "d"] ??= texFor(n));
  const tmat = new THREE.MeshBasicMaterial({ map: getTex(night) ?? null, color: getTex(night) ? 0xffffff : 0x6b7a5a });
  tmat.toneMapped = false;
  const ground = new THREE.Mesh(geo, tmat);
  scene.add(ground);
  // Buildings cast real shadows on the (baked) ground through a shadow-only copy of it.
  const shadowCatcher = new THREE.Mesh(geo, new THREE.ShadowMaterial({ opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  /* ---------- sea: a moving, reflective surface over the painted water ---------- */
  const waves = waveNormals();
  waves.repeat.set(14, 9);
  const waves2 = waves.clone();
  waves2.repeat.set(5, 3.2);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.w, WORLD.h),
    new THREE.MeshPhysicalMaterial({ color: 0x0f3a4a, transparent: true, opacity: 0.38, roughness: 0.06, metalness: 0, normalMap: waves, normalScale: new THREE.Vector2(0.35, 0.35), clearcoat: 1, clearcoatRoughness: 0.08, clearcoatNormalMap: waves2, clearcoatNormalScale: new THREE.Vector2(0.25, 0.25), depthWrite: false }),
  );
  sea.rotateX(-Math.PI / 2);
  sea.position.y = 0.25;
  sea.renderOrder = 1;
  scene.add(sea);

  /* ---------- the model's base (cut edges like a relief model) ---------- */
  const edgeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const skirt = (pts: [number, number][]) => {
    const verts: number[] = [];
    const cols: number[] = [];
    const gold = new THREE.Color(night ? 0x8a7650 : 0xc9a560), top = new THREE.Color(night ? 0x2b2219 : 0x4a3424), low = new THREE.Color(night ? 0x151110 : 0x231912);
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const ay = groundY(terrain, ax, az), by = groundY(terrain, bx, bz);
      const rim = 3.5;
      const quads = [
        [[ax, ay, az, gold], [bx, by, bz, gold], [ax, ay - rim, az, gold], [bx, by, bz, gold], [bx, by - rim, bz, gold], [ax, ay - rim, az, gold]],
        [[ax, ay - rim, az, top], [bx, by - rim, bz, top], [ax, -BASE, az, low], [bx, by - rim, bz, top], [bx, -BASE, bz, low], [ax, -BASE, az, low]],
      ] as const;
      for (const quad of quads) for (const [x, y, z, c] of quad) {
        verts.push(x - WORLD.w / 2, y, z - WORLD.h / 2);
        cols.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    const sk = new THREE.Mesh(g, edgeMat);
    sk.userData.noShadow = true;
    return sk;
  };
  const step = 8;
  const south: [number, number][] = [], north: [number, number][] = [], west: [number, number][] = [], east: [number, number][] = [];
  for (let x = 0; x <= WORLD.w; x += step) { south.push([x, WORLD.h - 0.5]); north.push([x, 0.5]); }
  for (let z = 0; z <= WORLD.h; z += step) { west.push([0.5, z]); east.push([WORLD.w - 0.5, z]); }
  for (const s of [south, north, west, east]) scene.add(skirt(s));
  // sea surface on the cut edge (water is flat at 0)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.w * 1.25, WORLD.h * 1.3),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.0 }),
  );
  shadowPlane.rotateX(-Math.PI / 2);
  shadowPlane.position.y = -BASE - 1;
  scene.add(shadowPlane);

  /* ---------- buildings ---------- */
  const wall = mat("stucco");
  const wallStone = mat("stone");
  const roofTerra = mat("roofTerra");
  const roofSlate = mat("roofSlate");
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, emissive: 0xffc977, emissiveIntensity: 0, roughness: 0.3 });
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
  sun.position.set(-900, 620, -330);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -1100; sc.right = 1100; sc.top = 900; sc.bottom = -900; sc.near = 10; sc.far = 3200;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  sun.shadow.radius = 3;
  const hemi = new THREE.HemisphereLight(0xdfe6ee, 0x7a7660, 0.6);
  scene.add(sun, sun.target, hemi);
  const envs: Record<string, THREE.Texture> = {};
  const envFor = (n: boolean) => (envs[n ? "n" : "d"] ??= skyEnv(renderer, n));

  const place = (o: THREE.Object3D, x: number, y: number, rot = 0) => {
    o.position.copy(toScene(terrain, x, y));
    o.rotation.y = rot;
    scene.add(o);
    return o;
  };
  // The villa: main house, wing, pool on a terrace
  const villa = new THREE.Group();
  const main = roofHouse(30, 18, 11, roofTerra, wall);
  const wing = roofHouse(16, 14, 8, roofTerra, wall);
  wing.position.set(20, 0, 10);
  const pool = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 10), new THREE.MeshPhysicalMaterial({ color: 0x2fb2c8, roughness: 0.05, clearcoat: 1, normalMap: waves, normalScale: new THREE.Vector2(0.2, 0.2) }));
  pool.position.set(-4, 0.4, 20);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 18), mat("wood"));
  // palm trees around the pool
  const palm = (x: number, z: number, h: number, lean: number) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, h, 6), new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 1 }));
    trunk.position.y = h / 2;
    g.add(trunk);
    const leafM = new THREE.MeshStandardMaterial({ color: 0x3f6a2c, roughness: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 7), leafM);
      leaf.position.set(0, h, 0);
      leaf.rotation.set(-1.1, (i / 7) * Math.PI * 2, 0, "YXZ");
      leaf.translateY(3);
      g.add(leaf);
    }
    g.rotation.z = lean;
    g.position.set(x, 0, z);
    return g;
  };
  villa.add(palm(-22, 24, 11, 0.12), palm(14, 26, 9, -0.15), palm(-26, 8, 12, 0.05));
  deck.position.set(-4, 0.2, 20);
  const lights: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const wdw = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3), windowMat);
    wdw.position.set(-10 + i * 6.5, 5.5, 9.05);
    lights.push(wdw);
    villa.add(wdw);
  }
  villa.add(main, wing, deck, pool);
  place(villa, VILLA[0], VILLA[1], 0.25);

  // Hamlet along the road
  const ham = routeAt(HAMLET_T);
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 11; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 16 + rnd() * 34;
    const side = i % 2 ? 1 : -1;
    const x = ham.x + ham.nx * side * (14 + rnd() * 26) + Math.cos(a) * r * 0.4;
    const y = ham.y + ham.ny * side * (14 + rnd() * 26) + Math.sin(a) * r * 0.4;
    const hs = roofHouse(8 + rnd() * 6, 6 + rnd() * 4, 5 + rnd() * 2, rnd() > 0.3 ? roofTerra : roofSlate, rnd() > 0.5 ? wall : wallStone);
    place(hs, x, y, Math.atan2(ham.ny, ham.nx) + (rnd() - 0.5) * 0.4);
  }

  // Bridge over the river
  const br = new THREE.Group();
  const deckB = new THREE.Mesh(new THREE.BoxGeometry(30, 1.4, 9), wallStone);
  deckB.position.y = 1.5;
  const railA = new THREE.Mesh(new THREE.BoxGeometry(30, 1.8, 1), wallStone);
  railA.position.set(0, 3, 4);
  const railB = railA.clone();
  railB.position.z = -4;
  br.add(deckB, railA, railB);
  const bt = routeAt(bridge.t);
  place(br, bt.x, bt.y, -Math.atan2(-bt.nx, bt.ny));

  // Beacons: stone towers, a fire when lit
  const fires: THREE.Mesh[] = [];
  for (const [bx, by] of BEACONS) {
    const tower = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 8.5, 28, 10), wallStone);
    body.position.y = 14;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 3.5, 10), wallStone);
    crown.position.y = 29;
    const fire = new THREE.Mesh(new THREE.SphereGeometry(5, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0 }));
    fire.position.y = 34;
    fires.push(fire);
    tower.add(body, crown, fire);
    place(tower, bx, by);
  }

  const marks = addLandmarks(scene, place);
  // Textures at their real scale, shadows on every building
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m === ground || m === shadowCatcher || m === sea || m.userData.noShadow) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const ms = m.material as THREE.MeshStandardMaterial;
    const kind = (["stone", "whiteStone", "darkStone", "sandstone", "jade", "roofTerra", "roofBlue", "roofSlate", "roofRed", "wood", "stucco", "brass", "gold", "crimson", "cloth"] as MatKind[]).find((k) => mat(k) === ms);
    if (kind) boxUV(m.geometry, tileOf(kind));
  });
  ground.castShadow = false;
  shadowCatcher.castShadow = false;

  /* ---------- camera: free orbit (drag to turn, pinch / wheel to zoom, two fingers / right click to move) ---------- */
  let W = 1, Hh = 1;
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 160;
  controls.maxDistance = 2600;
  controls.minPolarAngle = THREE.MathUtils.degToRad(8);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(76);
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  controls.rotateSpeed = 0.55;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.target.set(0, 40, 20);
  let userMoved = false;
  controls.addEventListener("start", () => { userMoved = true; });
  const home = () => {
    const aspect = W / Hh;
    const tilt = THREE.MathUtils.degToRad(44);
    controls.target.set(0, 40, 20);
    if (aspect < 0.9) {
      // Portrait phone: look from the west, so the road climbs from the bottom (villa) to the top (summit).
      camera.fov = 46;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const dist = Math.min(2600, Math.max((WORLD.h * 0.55) / (Math.tan(halfFov) * aspect), (WORLD.w * 0.5) / Math.tan(halfFov)));
      controls.target.set(60, 40, 70);
      camera.position.set(60 - dist * Math.cos(tilt), 40 + dist * Math.sin(tilt), 70);
    } else {
      camera.fov = 34;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const dist = Math.min(2600, Math.max((WORLD.w * 0.55) / (Math.tan(halfFov) * aspect), (WORLD.h * 0.6) / Math.tan(halfFov)));
      camera.position.set(0, 40 + dist * Math.sin(tilt), 20 + dist * Math.cos(tilt));
    }
    camera.updateProjectionMatrix();
    controls.update();
  };
  const clampTarget = () => {
    const t = controls.target;
    t.x = Math.max(-WORLD.w / 2, Math.min(WORLD.w / 2, t.x));
    t.z = Math.max(-WORLD.h / 2, Math.min(WORLD.h / 2, t.z));
    t.y = Math.max(0, Math.min(200, t.y));
  };
  let started = false;
  /** Draw only when something changed: an idle map costs nothing. */
  let dirty = true;
  let spots: Spots | undefined;
  controls.addEventListener("change", () => { dirty = true; });
  const frame = (time: number) => {
    if (!started) { started = true; home(); }
    // A very slow drift until the user takes the camera.
    clampTarget();
    if (controls.update()) dirty = true;
  };

  const applyNight = (n: boolean) => {
    dirty = true;
    renderer.shadowMap.needsUpdate = true;
    const tex = getTex(n);
    if (tex) tmat.map = tex;
    tmat.needsUpdate = true;
    sun.color.set(n ? 0x9fb3d9 : 0xffe2b8);
    sun.intensity = n ? 0.9 : 2.6;
    scene.environment = envFor(n);
    scene.environmentIntensity = n ? 0.35 : 0.9;
    scene.fog = new THREE.FogExp2(n ? 0x141a24 : 0xc9d3dc, n ? 0.00022 : 0.00016);
    sea.material.color.set(n ? 0x0a1a26 : 0x0f3a4a);
    if (n) sun.position.set(600, 700, -580); else sun.position.set(-900, 620, -330);
    hemi.intensity = n ? 0.25 : 0.6;
    windowMat.emissiveIntensity = n ? 1.4 : 0;
    marks.nightLights.forEach((m) => {
      const mm = m.material as THREE.MeshStandardMaterial;
      if (mm.emissiveIntensity !== undefined) mm.emissiveIntensity = mm.userData.base ??= mm.emissiveIntensity, mm.emissiveIntensity = n ? Math.max(1.2, mm.userData.base) : mm.userData.base;
    });
  };
  applyNight(night);

  return {
    project(x, y, up = 0) {
      const v = toScene(terrain, x, y, up).project(camera);
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * Hh, visible: v.z < 1 };
    },
    setSize(w, h) {
      W = Math.max(1, w);
      Hh = Math.max(1, h);
      renderer.setSize(W, Hh, false);
      dirty = true;
      const wasPortrait = camera.aspect < 0.9;
      camera.aspect = W / Hh;
      camera.updateProjectionMatrix();
      if (started && !userMoved && wasPortrait !== camera.aspect < 0.9) home();
    },
    pick(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / Hh) * 2 + 1), camera);
      const hit = ray.intersectObjects([...marks.hits, ...(spots?.hits ?? [])], false)[0];
      return hit?.object.userData.egg as string | undefined;
    },
    home() {
      userMoved = false;
      home();
    },
    focus(x, y) {
      const p = toScene(terrain, x, y);
      const off = camera.position.clone().sub(controls.target);
      off.setLength(Math.min(off.length(), 700));
      controls.target.copy(p);
      camera.position.copy(p).add(off);
      userMoved = true;
      controls.update();
    },
    setNight: applyNight,
    setBeacons(lit) {
      dirty = true;
      fires.forEach((f, i) => {
        (f.material as THREE.MeshBasicMaterial).opacity = lit[i] ? 1 : 0;
      });
    },
    setSpots(list) {
      if (spots) {
        scene.remove(spots.group);
        spots.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      }
      spots = addSpots(scene, place, list, () => { dirty = true; });
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    },
    render(time) {
      frame(time);
      if (!dirty) return false;
      dirty = false;
      // Champion statues always face the camera (turning on the vertical axis only).
      for (const b of spots?.billboards ?? []) {
        const w = b.getWorldPosition(new THREE.Vector3());
        b.rotation.y = Math.atan2(camera.position.x - w.x, camera.position.z - w.z) - (b.parent?.rotation.y ?? 0);
      }
      renderer.render(scene, camera);
      return true;
    },
    dispose() {
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      Object.values(textures).forEach((t) => t?.dispose());
      renderer.dispose();
    },
  };
}
