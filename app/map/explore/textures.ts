import * as THREE from "three";
import type { Champion } from "./residents";

export type Scan = "ashlar" | "limestone" | "slabs" | "cobbles" | "planks" | "slate" | "tiles"
  | "grass" | "snow" | "rock" | "sand" | "linen" | "damask" | "leather" | "rust" | "metal" | "bark" | "plaster";
type Sheet = Scan | `${Scan}-nr` | `npc/${Champion}` | "foliage" | "meadow" | "mantle" | "sky" | "wildlife";
export type Textures = ReturnType<typeof explorationTextures>;

/** One lifetime per map, including all its interiors. Never start a download
 * in the atlas. A late image must refresh even a motionless, cached view. */
export function explorationTextures(small:boolean, refresh:(geometryChanged:boolean)=>void) {
  const sheets=new Map<Sheet,THREE.Texture>();
  const pending=new Set<HTMLImageElement>();
  const bitmaps=new Set<ImageBitmap>();
  const listeners=new Map<Sheet,Set<()=>void>>();
  function get(name:Sheet) {
    const cached=sheets.get(name);
    if(cached) return cached;
    const detail=name.endsWith("-nr"), repeat=!name.startsWith("npc/") && !["foliage","meadow","mantle","wildlife"].includes(name);
    const texture=new THREE.Texture();
    texture.name=name;
    sheets.set(name,texture);
    if(repeat) texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    if(name==="sky") texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.anisotropy=small ? 2 : 4;
    if(!detail) texture.colorSpace=THREE.SRGBColorSpace;
    if(typeof Image==="undefined") return texture;

    // Flat normal and neutral albedo while decoding. Urgot uses the same
    // rig offline, so match the base skin tone before his cool tint.
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=1;
    const context=canvas.getContext("2d")!;
    context.fillStyle=detail ? "#8080b4" : name==="npc/Urgot" ? "#a08a7b" : "#b2b2b2";
    context.fillRect(0,0,1,1);
    texture.image=canvas;
    texture.needsUpdate=true;
    const image=new Image();
    pending.add(image);
    image.decoding="async";
    image.onload=async()=>{
      const resize=small && image.width>512;
      const width=Math.round(image.width/2),height=Math.round(image.height/2);
      let bitmap:ImageBitmap|undefined;
      // Decode, flip and downsample before the next WebGL texture upload.
      // Keep the canvas path for browsers without bitmap transformations.
      if(typeof createImageBitmap==="function") {
        try {
          bitmap=await createImageBitmap(image,{
            imageOrientation:"flipY",premultiplyAlpha:"none",colorSpaceConversion:"none",
            ...(resize ? {resizeWidth:width,resizeHeight:height} : {}),
          });
        } catch { /* The HTML image can still be uploaded directly. */ }
      }
      if(!pending.delete(image)) {
        bitmap?.close();
        return;
      }
      // Texture storage is immutable in WebGL2. Release the 1x1 allocation
      // before the renderer uploads the final dimensions.
      texture.dispose();
      if(bitmap) {
        bitmaps.add(bitmap);
        texture.image=bitmap;
        texture.flipY=false;
      } else if(resize) {
        canvas.width=width;
        canvas.height=height;
        context.drawImage(image,0,0,canvas.width,canvas.height);
      } else texture.image=image;
      texture.userData.ready=true;
      texture.needsUpdate=true;
      listeners.get(name)?.forEach(use=>use());
      listeners.delete(name);
      refresh(name==="foliage");
    };
    image.onerror=()=>{
      pending.delete(image);
      listeners.delete(name);
    };
    image.src=`/relief/${name}.webp`;
    return texture;
  }
  return {
    get,
    prime(renderer:THREE.WebGLRenderer) {
      // Spread the first uploads over frames. Never wait for the network:
      // late and failed images retain their ordinary fallback path.
      const start=performance.now();
      for(const texture of sheets.values()) {
        if(!texture.userData.ready || texture.userData.primed) continue;
        renderer.initTexture(texture);
        texture.userData.primed=true;
        if(performance.now()-start>4) return false;
      }
      return true;
    },
    whenReady(name:Sheet,use:()=>void) {
      if(get(name).userData.ready) use();
      else {
        if(!listeners.has(name)) listeners.set(name,new Set());
        listeners.get(name)!.add(use);
      }
      return ()=>listeners.get(name)?.delete(use);
    },
    dispose() {
      listeners.clear();
      for(const image of pending) image.onload=image.onerror=null;
      pending.clear();
      for(const texture of sheets.values()) texture.dispose();
      for(const bitmap of bitmaps) bitmap.close();
      bitmaps.clear();
      sheets.clear();
    },
  };
}

/** Normal XY and roughness share one linear texture. Reconstruct the
 * positive tangent-space Z component after filtering the microrelief. */
export function packedRelief(shader:THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader=shader.fragmentShader
    .replace("#include <roughnessmap_fragment>",`
      vec3 detail=texture2D(normalMap,vNormalMapUv).rgb;
      float roughnessFactor=clamp(roughness*(.21+1.12*detail.b),.19,1.);
    `)
    .replace("#include <normal_fragment_maps>",`
      vec2 slope=detail.rg*2.-1.;
      vec3 tangentNormal=vec3(slope*normalScale,sqrt(max(.05,1.-dot(slope,slope))));
      normal=normalize(tbn*tangentNormal);
    `);
}
