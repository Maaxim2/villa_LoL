import * as THREE from "three";
import { CELL, GRID, PAD, SPAN, type Terrain } from "../terrain";
import { WORLD } from "../trail";
import { roofHeight, soffitHeight } from "../pagoda";

// Physics uses the atlas coordinates (x east, z south) and world heights.
// Interpolate the actual two triangles of each cell, including the shoreline.
export function terrainHeight(t: Terrain, x: number, z: number, submerged = false) {
  const u = THREE.MathUtils.clamp((x + PAD) / CELL, 0, GRID.w - 1.001);
  const v = THREE.MathUtils.clamp((z + PAD) / CELL, 0, GRID.h - 1.001);
  const i = Math.floor(v) * GRID.w + Math.floor(u);
  const a = u % 1, b = v % 1, h = t.height;
  const level = a + b <= 1
    ? h[i] * (1 - a - b) + h[i + 1] * a + h[i + GRID.w] * b
    : h[i + GRID.w + 1] * (a + b - 1) + h[i + 1] * (1 - b) + h[i + GRID.w] * (1 - a);
  return submerged ? level : Math.max(0,level);
}

type Solid = {
  x: number; z: number; halfX: number; halfZ: number; bottom: number; top: number;
  cos: number; sin: number; shape: string; spans?: number;
};

const bucketSize = 20;
const columns = Math.ceil(SPAN.w / bucketSize);
const bucket = (p: number) => Math.floor((p + PAD) / bucketSize);
const decoration = new Set(["leaves", "palm", "crown", "trunk", "pine", "rib", "hoop", "wheel", "ornament"]);
const rounded = new Set(["round", "taper", "flare", "stone", "spur", "spire", "dome"]);

/** Build a small spatial index from the scenery's own transforms. A move only
 * tests nearby solids, never raycasts every tree or every house in a city. */
export function buildSurfaces(terrain: Terrain | number, world: THREE.Object3D, galleon?: THREE.Group) {
  const cells: Solid[][] = [];
  const transform = new THREE.Matrix4(), centre = new THREE.Vector3(), size = new THREE.Vector3();
  function add(mesh: THREE.Mesh, matrix: THREE.Matrix4) {
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    bounds.getCenter(centre).applyMatrix4(matrix);
    bounds.getSize(size);
    const m = matrix.elements;
    const sx = Math.hypot(m[0], m[2]), sz = Math.hypot(m[8], m[10]);
    const halfX = size.x * sx / 2, halfZ = size.z * sz / 2, h = size.y * Math.abs(m[5]);
    // Exclude the decorative trim, cables and tilted handrails.
    if (h < .3 || Math.min(halfX, halfZ) < .48 || Math.abs(m[1]) + Math.abs(m[9]) > .01) return;
    const shape = mesh.name || (geometry instanceof THREE.CylinderGeometry ? "round" : "wall");
    const solid: Solid = {
      x: centre.x + WORLD.w/2, z: centre.z + WORLD.h/2, halfX, halfZ,
      bottom: centre.y - h/2, top: centre.y + h/2,
      cos: m[0] / sx, sin: m[2] / sx, shape, spans: mesh.userData.spans,
    };
    const rx = Math.abs(solid.cos)*halfX + Math.abs(solid.sin)*halfZ + 2;
    const rz = Math.abs(solid.sin)*halfX + Math.abs(solid.cos)*halfZ + 2;
    for (let j = bucket(solid.z-rz); j <= bucket(solid.z+rz); j++) {
      for (let i = bucket(solid.x-rx); i <= bucket(solid.x+rx); i++) {
        (cells[j*columns + i] ??= []).push(solid);
      }
    }
  }
  world.updateMatrixWorld(true);
  world.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh) || o.parent === galleon || !o.material.visible || decoration.has(o.name) || o.userData.decorative) return;
    if (o.userData.terrain || (o.geometry instanceof THREE.PlaneGeometry && o.name !== "eaves") || o.geometry instanceof THREE.TorusGeometry) return;
    if (o instanceof THREE.InstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, transform);
        add(o, transform.premultiply(o.matrixWorld));
      }
    } else add(o, o.matrixWorld);
  });

  // The moving ship rolls and pitches. Only sample its deck when close
  // enough to board, using the exact current hull instead of an oversized box.
  const deck = galleon?.children.filter(o=>o.name==="deck");
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const hits: THREE.Intersection[] = [];

  // Query both sides of an opening. It is possible to land on a bridge,
  // walk across it, or glide through the arch below it.
  function sample(x: number, z: number, head: number, radius = 0, submerged = false, ignoreShip=false) {
    const land = typeof terrain === "number" ? terrain : terrainHeight(terrain,x,z,submerged);
    let floor = land, ceiling = Infinity;
    if (!ignoreShip && deck && galleon) {
      const X = x-WORLD.w/2, Z = z-WORLD.h/2;
      if ((X-galleon.position.x)**2 + (Z-galleon.position.z)**2 < 54**2) {
        ray.ray.origin.set(X,120,Z);
        hits.length = 0;
        ray.intersectObjects(deck,false,hits);
        if (hits.length) {
          const keel = galleon.position.y - 3.5*galleon.scale.y;
          if (head < keel) ceiling = keel;
          else floor = Math.max(floor,hits[0].point.y);
        }
      }
    }
    const nearby = cells[bucket(z)*columns + bucket(x)];
    if (nearby) for (const s of nearby) {
      const dx = x - s.x, dz = z - s.z;
      const u = Math.abs(dx*s.cos + dz*s.sin), v = Math.abs(dz*s.cos - dx*s.sin);
      if (u > s.halfX + radius || v > s.halfZ + radius) continue;
      let bottom = s.bottom, top = s.top;
      const height = top - bottom;
      if (rounded.has(s.shape)) {
        const r2 = (u / (s.halfX + radius)) ** 2 + (v / (s.halfZ + radius)) ** 2;
        if (r2 > 1) continue;
        if (s.shape === "spire") top -= height * Math.sqrt(r2);
        if (s.shape === "dome" || s.shape === "stone") top = bottom + height * Math.sqrt(1 - r2);
        if (s.shape === "spur") top -= height * Math.max(0, Math.sqrt(r2) - .45);
      } else if (s.shape === "roof" || s.shape === "eaves") {
        const a = Math.min(1,u/s.halfX), b = Math.min(1,v/s.halfZ);
        if(s.shape==="eaves") {
          top=bottom+height*roofHeight(a,b);
          bottom+=height*soffitHeight(a,b);
        } else top=bottom+height*Math.min(1,(1-Math.max(a,b))*1.2);
      } else if (s.shape === "arch" && u + radius < .78 * s.halfX) {
        bottom += height * (.51 + .39 * Math.sqrt(1 - ((u + radius) / (.78 * s.halfX)) ** 2));
      } else if (s.spans) {
        const r = s.halfX / s.spans;
        const d = Math.abs(((u + s.halfX) % (2*r)) - r) + radius;
        if (d < r - 3) bottom = top - r - 5 + Math.sqrt((r - 3) ** 2 - d ** 2);
      }
      if (bottom >= head - .001) ceiling = Math.min(ceiling, bottom);
      else floor = Math.max(floor, top);
    }
    return { floor, ceiling, land };
  }
  return sample;
}

export type Surfaces = ReturnType<typeof buildSurfaces>;
