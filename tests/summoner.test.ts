import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { livery, reliefMask, summoner } from "../app/map/explore/summoner";
import { dyes } from "../app/map/explore/tailoring";

function swatch(r: number, g: number, b: number) {
  const pixels = new Uint8ClampedArray(40 * 40 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([r, g, b, 255], i);
  return pixels;
}

describe("3D summoner portraits", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("uses the colours of the selected icon and keeps a stable fallback for a missing portrait", () => {
    const red = livery("13", swatch(220, 32, 32));
    const blue = livery("13", swatch(32, 32, 220));
    expect(red.main.r).toBeGreaterThan(red.main.b);
    expect(blue.main.b).toBeGreaterThan(blue.main.r);
    expect(blue.crest).toBe(red.crest);
    expect(livery("13", swatch(10, 10, 10))).toEqual(livery("13"));
    expect(livery("13")).not.toEqual(livery("8"));
  });

  it("models a convex, outward facing surface with extra depth for light pixels", () => {
    const dark = reliefMask(swatch(0, 0, 0)), bright = reliefMask(swatch(255, 255, 255));
    const { position, normal, uv } = bright.attributes;
    expect(position.getZ(0)).toBeGreaterThan(dark.attributes.position.getZ(0));
    expect(position.getZ(position.count - 1)).toBeCloseTo(0);
    expect(normal.getZ(0)).toBeCloseTo(1);
    expect([uv.getX(0), uv.getY(0)]).toEqual([.5, .5]);
    expect(Array.from(normal.array).every(Number.isFinite)).toBe(true);
    dark.dispose();
    bright.dispose();
  });

  it("shows a readable portrait on each side, ignores late downloads and frees the shared texture once", () => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal("Image", class {
      constructor() { images.push(this as unknown as HTMLImageElement); }
    });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({
      drawImage: vi.fn(), getImageData: () => ({ data: swatch(100, 34, 207) }),
    }) }) });
    const head = new THREE.Group(), chest = new THREE.Group(), compass = new THREE.Group();
    const dye = dyes();
    const gear = summoner(head, chest, compass, dye, vi.fn());
    const profile = { puuid: "a", name: "Ambre", profileIcon: 0 };
    gear.set(profile, "15.6.1");
    const stale = images[0].onload!.bind(images[0]);
    gear.set({ ...profile, profileIcon: 8 }, "15.6.1");
    stale(new Event("load"));
    expect(head.getObjectByName("summoner-portrait")).toBeUndefined();
    expect(images[1].src).toBe("/api/art?kind=profile&id=8&v=15.6.1");
    const helmet=head.getObjectByName("summoner-helm") as THREE.Mesh;
    const geometry=helmet.geometry;
    const fallback=geometry.attributes.color.array.slice();
    expect(geometry.drawRange.count).toBe(Infinity);
    images[1].onload!(new Event("load"));
    expect(head.getObjectByName("summoner-helm")).toBe(helmet);
    expect(helmet.geometry).toBe(geometry);
    expect(geometry.drawRange.count).toBeLessThan(geometry.index!.count);
    expect(geometry.attributes.color.array.some((v,i)=>v!==fallback[i])).toBe(true);
    gear.fit(0, 0, 0);
    const face = head.getObjectByName("summoner-portrait") as THREE.Mesh;
    const back = chest.getObjectByName("summoner-portrait") as THREE.Mesh;
    expect(face.getWorldDirection(new THREE.Vector3()).z).toBeCloseTo(-1);
    expect(back.getWorldDirection(new THREE.Vector3()).z).toBeGreaterThan(.9);
    expect(back.material).toBe(face.material);
    expect(compass.visible).toBe(false);
    const dispose = vi.spyOn((face.material as THREE.MeshStandardMaterial).map!, "dispose");
    gear.set(undefined, "15.6.1");
    expect(compass.visible).toBe(true);
    expect(dye.enabled.value).toBe(false);
    expect(head.children).toHaveLength(0);
    expect(chest.children).toHaveLength(0);
    gear.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });
});
