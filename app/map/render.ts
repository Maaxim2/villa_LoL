/** Volumetric atlas. X/Z keep the illustration’s orientation. */
import * as THREE from "three";
import { CELL, GRID, PAD, SPAN, groundY, mulberry32, noise, peaks, type Terrain } from "./terrain";
import { lands, WORLD } from "./trail";
import { runningWater, streams } from "./water";
import { atmosphere } from "./atmosphere";
import { leafyCrown, palmFronds, rockSpur } from "./groves";

export const toScene = (t: Terrain, x: number, y: number, up = 0) =>
  new THREE.Vector3(x - WORLD.w/2, groundY(t, x, y) + up, y - WORLD.h/2);

const greens = [0x7d8d47, 0x54825d, 0x78914b, 0x712f2c, 0x838856, 0xd9e4ed];
const cliffs = [0x756451, 0x5b6874, 0x656868, 0x392937, 0x6a6052, 0x586884];

/** Seamless multi-scale stone grain for close-ups, mipmapped in the overview. */
function rockTexture() {
  const size = 512, rng = mulberry32(39);
  const channel = new Uint8Array(size*size);
  for (let i=0; i<channel.length; i++) {
    const x = (i%size)/size, y = Math.floor(i/size)/size;
    const octave = (k: number) => {
      const row = (v: number) => noise(x*k,v)*(1-x) + noise((x-1)*k,v)*x;
      return row(y*k)*(1-y) + row((y-1)*k)*y;
    };
    const broad=octave(9), split=octave(30), fine=octave(96);
    const seam=1-THREE.MathUtils.smoothstep(Math.abs(broad+split*.27+fine*.06),.008,.07);
    channel[i] = THREE.MathUtils.clamp(198 + 43*broad + 49*split + 42*fine + 54*(rng()-.5) - 46*seam,55,255);
  }
  const rgba = new Uint8Array(size*size*4);
  channel.forEach((value,i) => {
    rgba.fill(value,i*4,i*4+3);
    rgba[i*4+3] = 255;
  });
  const tex = new THREE.DataTexture(rgba,size,size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function islands(t: Terrain, rock: THREE.Texture, shade: Float32Array) {
  const geometry = new THREE.PlaneGeometry(SPAN.w, SPAN.h, GRID.w-1, GRID.h-1);
  geometry.rotateX(-Math.PI/2);
  const pos = geometry.attributes.position;
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count*3), 3);
  const color = new THREE.Color();
  const sand = new THREE.Color(0xe4c89e), kelp = new THREE.Color(0x295449);
  const faces: number[] = [];
  for (let i=0; i<pos.count; i++) {
    const h = t.height[i], z = t.zone[i];
    pos.setY(i, h);
    const x = (i%GRID.w)*CELL-PAD, y = Math.floor(i/GRID.w)*CELL-PAD;
    // Cull the underwater triangles, keeping one row below the waterline.
    if (x !== -PAD && y !== -PAD && Math.max(h,t.height[i-1],t.height[i-GRID.w],t.height[i-GRID.w-1]) > 0) {
      faces.push(i-GRID.w-1,i-1,i-GRID.w, i-1,i,i-GRID.w);
    }
    if (h < -12) continue;
    const slope = Math.hypot(t.height[i+1]-t.height[i-1], t.height[i+GRID.w]-t.height[i-GRID.w])/(2*CELL);
    const v = noise(x/32,y/32), grain = noise(x/11,y/11);
    geometry.attributes.uv.setXY(i, (x + h*.43)/136, (y + h*.59)/136);
    color.set(cliffs[z]);
    if (z !== 5) {
      const turf = 1 - THREE.MathUtils.smoothstep(slope - v*.34,.28,1);
      color.lerp(new THREE.Color(greens[z]),turf);
      if (z !== 3 && h < 12) {
        // A broken tide line. Sand collects on shelving beaches, kelp on rock.
        const low=1-THREE.MathUtils.smoothstep(h-v*4,1,10);
        const rock=THREE.MathUtils.smoothstep(slope+grain*.78,.55,2.1);
        color.lerp(sand,low*(1-rock)*.84).lerp(kelp,low*rock*.53);
      }
    } else {
      const snow = THREE.MathUtils.smoothstep(h,7,44) * (1-THREE.MathUtils.smoothstep(slope - v*.38,1.52,3.54));
      color.lerp(new THREE.Color(0xf4f3ff),snow).multiplyScalar(1.38);
    }
    if (z === 3 && h > 12) {
      const flow = Math.abs(noise(x/57, y/63) + .13*noise(x/13, y/12));
      color.set(flow < .065 ? 0xff7629 : flow < .16 ? 0x992d21 : slope < .96 ? 0x64313c : 0x382c3b);
    }
    // Bake local occlusion from neighbouring ridges into the vertex colours.
    let occlusion = 0;
    for (const step of [2,-2,2*GRID.w,-2*GRID.w,6,-6,6*GRID.w,-6*GRID.w]) {
      occlusion += THREE.MathUtils.clamp((t.height[i+step]-h)/22,0,1);
    }
    const strata = Math.sin(h*.45+v*2+grain*.55)*Math.min(.16,slope*.13);
    const wet=1-THREE.MathUtils.smoothstep(h+grain*3,1,6);
    color.multiplyScalar(1-.38*wet);
    color.multiplyScalar((1.32 + v*.35 + grain*.22 + strata)*(1-occlusion*.086));
    color.multiplyScalar(1 - shade[i]);
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  geometry.setIndex(faces);
  geometry.setAttribute("color",colors);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,map:rock,bumpMap:rock,bumpScale:1.35}));
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

/** One draw call per shape, including the groves, rocky spurs and port. */
function scenery(scene: THREE.Scene, t: Terrain) {
  const rng = mulberry32(126);
  // A soft contact shadow at the foot of each instance anchors it to the terrain
  // even when a tree or a window is smaller than the sun's shadow-map texel.
  const shade = new Float32Array(t.height.length);
  const contact = (x: number,y: number,r: number) => {
    const u = (x+PAD)/CELL, v = (y+PAD)/CELL, radius = r/CELL;
    for (let b=Math.floor(v-radius); b<=v+radius; b++) {
      for (let a=Math.floor(u-radius); a<=u+radius; a++) {
        const i = b*GRID.w+a;
        const f = Math.max(0,1-((u-a)**2+(v-b)**2)/(radius*radius));
        shade[i] = Math.max(shade[i],f*f*.67);
      }
    }
  };
  const shapes = {
    stone:new THREE.DodecahedronGeometry(1), spur:rockSpur(), leaves:leafyCrown(), palm:palmFronds(),
    crown: new THREE.IcosahedronGeometry(1, 1), pine: new THREE.ConeGeometry(1,1,7),
    trunk: new THREE.CylinderGeometry(.68,1,1,6),
  };
  // Give the treetops uneven silhouettes. Identical vertices get the same displacement.
  for (const shape of [shapes.crown, shapes.stone]) {
    const p = shape.attributes.position;
    for (let i=0; i<p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = .97 + noise(3*x+y,4*z-y)*.34;
      p.setXYZ(i,x*k,y*k,z*k);
    }
    shape.computeVertexNormals();
  }
  type Shape = keyof typeof shapes;
  const batches = new Map<Shape, [THREE.Matrix4, number][]>();
  const obj = new THREE.Object3D();
  function add(shape: Shape, x: number, y: number, h: number, w: number, height: number, d: number, color: number, yaw = 0) {
    if (shape==="trunk") contact(x,y,height*.98+3);
    obj.position.set(x-WORLD.w/2, h, y-WORLD.h/2);
    obj.scale.set(w,height,d);
    obj.rotation.y = yaw;
    obj.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push([obj.matrix.clone(), color]);
  }
  for (let y=6; y<WORLD.h; y+=8) for (let x=6; x<WORLD.w; x+=8) {
    const X = x+rng()*10, Y = y+rng()*10;
    const h = groundY(t,X,Y);
    if (streams.some(([sx,sy,w]) => X>sx-9 && X<sx+w+9 && Y>sy-35 && Y<sy+57)) continue;
    if (h < 1 || lands.some(l=>l.id !== "targon" && Math.hypot(l.x-X,l.y-Y)<(l.id === "ionia" ? 54 : 73))) continue;
    const z = t.zone[Math.round((Y+PAD)/CELL)*GRID.w+Math.round((X+PAD)/CELL)];
    if (z===0 && X>230 && X<351 && Y>772 && Y<846) continue;
    const r = 2+rng()*5;
    if (h < 16 || Math.abs(groundY(t,X+6,Y)-h)>6 || z===3 || h>92) {
      if(rng()<.45) {
        const spire=h>7 && z!==3 && h<89 && rng()<.67;
        const size=r*(spire?1.67:1);
        add(spire?"spur":"stone",X,Y,h-size*.56,size,size*(1.1+rng()*(spire?1.23:.86)),size*.88,z===5 && h>54?0xb8cfe1:cliffs[z],rng()*6);
      }
      continue;
    }
    if (rng() > (z===4 ? .39 : .76) || noise(X/44,Y/40)<-.44) continue;
    if(z===0 && rng()<.35) {
      const height=r*3.9+7;
      add("trunk",X,Y,h+height*.43,r*.2,height*1.15,r*.2,0x68472d);
      add("palm",X,Y,h+height,2*r+4,2*r+5,2*r+4,rng()>.57?0x8db235:0x669539,rng()*6);
      continue;
    }
    const H = r*(1.7+rng()*.98);
    add("trunk",X,Y,h+H*.26,r*.14,H*.98,r*.14,0x44332a);
    if (z === 5 || (z === 2 && rng()<.74) || (z===4 && rng()<.6)) {
      const shade = rng()>.48;
      for(let j=0; j<3; j++) {
        const w = r*(.92-j*.21);
        const leaf = z===5 ? [0x193442,0x456372,0xc0d9e3] : shade ? [0x103e36,0x1d5646,0x38613f] : [0x183f29,0x375934,0x6a8147];
        add("pine",X,Y,h+H*(.86+.39*j),w,H*1.14,w,leaf[j],rng()*3);
      }
    } else {
      const cherry = z===1 && Y>205 && rng()<.88;
      const palette = cherry ? [0x78234a,0xc34570,0xec7e9e,0xffc7cf] : [0x083b36,0x1e623b,0x578929,0xb7af38];
      const tint = Math.floor(rng()*2);
      for (let j=0; j<3; j++) {
        const a = j*2.1, size = r*(cherry ? 1.35 : 1.14);
        const dx=X+Math.cos(a)*size*.62, dy=Y+Math.sin(a)*size*.62;
        const top=h+H*(.74+j*.17), height=size*(cherry?.56:.78);
        const yaw=rng()*6;
        add("crown",dx,dy,top,size*.85,height*.8,size*.85,palette[tint+j],yaw);
        add("leaves",dx,dy,top,size,height,size,palette[tint+j],yaw);
      }
    }
  }
  for (const l of lands) {
    if (l.id !== "targon") contact(l.x,l.y,l.id === "ionia" ? 65 : 106);
  }
  for (const [shape,batch] of batches) {
    const leaf = shape==="leaves" || shape==="palm";
    const material = new THREE.MeshStandardMaterial({
      flatShading:true, vertexColors:leaf, roughness:.96, side:leaf?THREE.DoubleSide:THREE.FrontSide,
    });
    const mesh = new THREE.InstancedMesh(shapes[shape],material,batch.length);
    batch.forEach(([matrix,color],i)=>{ mesh.setMatrixAt(i,matrix); mesh.setColorAt(i,new THREE.Color(color)); });
    mesh.receiveShadow = true;
    mesh.castShadow = !leaf;
    scene.add(mesh);
  }
  return shade;
}

// Stone viaducts follow the crossings painted between the islands.
function viaduct(scene: THREE.Scene, t: Terrain, x: number, y: number, x2: number, y2: number, spans: number) {
  const start = toScene(t,x,y), end = toScene(t,x2,y2);
  const length = Math.hypot(x2-x,y2-y);
  const deck = Math.max(38,start.y,end.y)+4;
  const radius = length/spans/2;
  const shape = new THREE.Shape();
  shape.moveTo(0,deck);
  shape.lineTo(0,-2);
  for (let i=0; i<spans; i++) {
    const centre = radius*(2*i+1);
    shape.lineTo(centre-radius+3,-2);
    shape.lineTo(centre-radius+3,deck-radius-5);
    shape.absarc(centre,deck-radius-5,radius-3,Math.PI,0,true);
    shape.lineTo(centre+radius-3,-2);
  }
  shape.lineTo(length,-2);
  shape.lineTo(length,deck);
  shape.closePath();
  const g = new THREE.Group();
  const bridge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {depth:15,bevelEnabled:false,curveSegments:8}),new THREE.MeshStandardMaterial({color:0x95836f}));
  bridge.position.z = -7.5;
  bridge.castShadow = bridge.receiveShadow = true;
  g.add(bridge);
  const rail = new THREE.MeshStandardMaterial({color:0xe9c786});
  const pier = new THREE.MeshStandardMaterial({color:0xb8a489});
  const lamp = new THREE.MeshStandardMaterial({color:0xffdd9d, emissive:0xff9f35});
  const parapets = new THREE.InstancedMesh(new THREE.BoxGeometry(4,deck+6,3),pier,(spans+1)*2);
  const lanterns = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.25,1.35,3,6),lamp,(spans+1)*2);
  // Cut blocks fan around each opening, with a deeper central keystone.
  const count=13;
  const paving=Math.ceil(length/5);
  const stone=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.89}),spans*count*2+paving*3);
  const block=new THREE.Object3D(), tint=new THREE.Color(), rand=mulberry32(x);
  let index=0;
  function setBlock(colour:number) {
    block.updateMatrix();
    stone.setMatrixAt(index,block.matrix);
    stone.setColorAt(index++,tint.setHex(colour).multiplyScalar(.78+rand()*.33));
  }
  for(let i=0;i<paving;i++) for(const lane of [-1,0,1]) {
    block.position.set((i+.5)*length/paving,deck+.11,lane*3.86);
    block.scale.set(length/paving-.18,.35,3.76);
    setBlock(0xb4987e);
  }
  let k = 0;
  for (const z of [-7,7]) {
    for(let i=0;i<spans;i++) for(let j=0;j<count;j++){
      const a=(j+.5)*Math.PI/count, key=j===6;
      block.position.set(radius*(2*i+1)+Math.cos(a)*(radius-2),deck-radius-5+Math.sin(a)*(radius-2),z*1.1);
      block.rotation.z=a;
      block.scale.set(key?4:2.6,(radius-2)*Math.PI/count*.95,key?2.16:1.45);
      setBlock(key?0xf9d693:0xd9bf9f);
    }
    const wall = new THREE.Mesh(new THREE.BoxGeometry(length,4,2.4),rail);
    wall.position.set(length/2,deck+1,z);
    g.add(wall);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(length,1.3,2.4),rail);
    cornice.position.set(length/2,deck-4,z*1.07);
    g.add(cornice);
    for(let i=0; i<=spans; i++) {
      const px=length*i/spans;
      parapets.setMatrixAt(k,new THREE.Matrix4().makeTranslation(px,deck/2+2,z*1.07));
      lanterns.setMatrixAt(k,new THREE.Matrix4().makeTranslation(px,deck+6.5,z*1.07));
      k++;
    }
  }
  parapets.castShadow = parapets.receiveShadow = true;
  stone.receiveShadow=true;
  g.add(parapets,lanterns,stone);
  g.position.set(start.x,0,start.z);
  g.rotation.y = -Math.atan2(y2-y,x2-x);
  scene.add(g);
}

export function buildArchipelago(scene: THREE.Scene,t: Terrain, coast: THREE.Texture) {
  const effects = new THREE.Scene();
  const water = runningWater(effects,t,coast);
  const rock = rockTexture();
  const shade = scenery(scene,t);
  scene.add(islands(t,rock,shade));
  viaduct(scene,t,363,692,588,604,5);
  viaduct(scene,t,885,573,1126,532,5);
  viaduct(scene,t,989,281,1149,247,4);

  // Tube UVs run downhill. Let darker patches of cooling crust travel
  // with the molten rock, slowing and breaking up near the base.
  const lava = new THREE.MeshBasicMaterial({color:0xff7129});
  const current=new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 st;
      void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`
      uniform float time;
      varying vec2 st;
      void main(){
        float s=st.x*(1.+.45*st.x);
        float p=s*48.-time*2.7;
        float f=sin(p+cos(st.y*6.283)*.92)+.43*sin(2.76*p+time*.6)+.28*cos(6.7*p);
        float heat=smoothstep(-1.6,1.1,f+.7-st.x);
        vec3 fire=mix(vec3(.33,.018,.009),vec3(1.,.19,.014),heat);
        gl_FragColor=vec4(mix(fire,vec3(1.,.63,.105),pow(heat,6.)*(1.-st.x*.83)),1.);
        #include <colorspace_fragment>
      }`
  });
  for (const [x,y,r,,crater] of peaks) {
    if (!crater) continue;
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(crater,crater+6,10,16),lava);
    pool.position.copy(toScene(t,x,y,-5));
    scene.add(pool);
    for(let i=0; i<7; i++) {
      const points: THREE.Vector3[] = [];
      for(let d=0; d<r+26; d+=3) {
        const a = i*.9 + noise(d/30,i)*.14;
        points.push(toScene(t,x+Math.cos(a)*d,y+Math.sin(a)*d,2));
      }
      effects.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),40,1.33,5),current));
    }
  }

  // Soft, local pools of light, without a post-processing pass on mobile.
  const halo = document.createElement("canvas");
  halo.width = halo.height = 128;
  const ctx = halo.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,"#fff");
  gradient.addColorStop(.21,"#ffffff76");
  gradient.addColorStop(.56,"#ffffff26");
  gradient.addColorStop(1,"#ffffff00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  const texture = new THREE.CanvasTexture(halo);
  // Backlit banks of sea mist and distant volcanic plumes. The texture and
  // sprite materials are shared and never require a second rendering pass.
  const mistSize = 192;
  const pixels = new Uint8Array(mistSize*mistSize*4).fill(255);
  for (let i=0; i<mistSize*mistSize; i++) {
    const u = (i%mistSize)/mistSize-.5, v = Math.floor(i/mistSize)/mistSize-.5;
    const density = .62 + noise(u*5,v*5)*.49 + noise(u*11,v*11)*.23 + noise(u*35,v*35)*.12;
    const fade = Math.max(0,1-4*(u*u+v*v));
    pixels[i*4+3] = THREE.MathUtils.clamp(255*density*fade*fade,0,255);
  }
  const mist = new THREE.DataTexture(pixels,mistSize,mistSize);
  mist.magFilter = mist.minFilter = THREE.LinearFilter;
  mist.needsUpdate = true;
  const spray = new THREE.SpriteMaterial({map:mist,depthWrite:false,transparent:true});
  const haze = spray.clone();
  const sky=atmosphere(effects,t,mist);
  const cloud = (x:number,y:number,h:number,w:number,d:number, m=spray) => {
    const bank = new THREE.Sprite(m);
    bank.position.set(x-WORLD.w/2,h,y-WORLD.h/2);
    bank.scale.set(w,d,1);
    effects.add(bank);
  };
  for (const [x,y,w] of [[-98,124,453],[105,-72,526],[635,-58,554],[970,42,270],[1680,386,540],
    [54,973,428],[476,1096,665],[1292,980,425],[1565,894,496],[640,368,148],[960,709,135],[608,240,126],[983,282,172],
    [1068,113,282],[1411,175,145],[290,506,157],[808,739,108],[1286,673,116]]) {
    cloud(x,y,54,w,w*.43,haze);
    cloud(x+56,y+33,38,w*.67,w*.29,haze);
  }
  for(const [x,y,h] of [[1217,228,39],[1279,165,36],[1370,212,37]]) {
    cloud(x,y,h+groundY(t,x,y),52,17);
  }

  const lights = new THREE.Group();
  effects.add(lights);
  const glow = (x: number,y: number,up: number,size: number,color: number) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map:texture, color, blending:THREE.AdditiveBlending, transparent:true, depthWrite:false,
    }));
    s.position.copy(toScene(t,x,y,up));
    s.scale.setScalar(size);
    lights.add(s);
  };
  for(const [x,y] of [[1217,228],[1279,165],[1370,212]]) glow(x,y+5,18,47,0xffba57);
  glow(1315,22,63,97,0xffda84);
  glow(1256,537,141,96,0x37edff);
  glow(1256,537,154,42,0x58f8ff);
  for(const [x,y,h,r] of [[1210,566,58,43],[1264,601,33,40],[1290,591,65,56],
    [1141,536,32,29],[1369,537,34,41],[731,602,51,60],[695,575,78,56],[775,582,52,43],
    [320,397,24,64],[340,400,72,48],[269,835,18,26],[317,820,18,34]]) glow(x,y,h,r,0xff9835);
  for(const [x,y,h] of [[815,228,121],[782,248,81],[846,243,79],[755,256,47],[878,254,45],
    [730,279,12],[888,312,9],[843,262,36],[784,267,32],[770,312,16]]) glow(x,y,h,65,0xff4610);
  glow(335,397,70,95,0xff964d);
  glow(927,164,9,147,0xff5e15);
  glow(707,158,9,114,0xff5023);
  glow(814,257,14,132,0xff5014);
  glow(731,611,63,90,0xffb345);
  glow(1268,593,39,68,0xffb934);
  for (const [x,y] of [[121,759],[170,733],[214,697],[244,756],[302,713],[343,753],[159,795],[282,774]]) {
    glow(x,y,13,48,0xff9621);
  }
  return {
    effects,
    animate(seconds:number){
      current.uniforms.time.value=seconds;
      water.animate(seconds);
      sky.animate(seconds);
    },
    setZoom(zoom:number) {
      haze.opacity = .39*(1-THREE.MathUtils.smoothstep(zoom,1,1.9));
      haze.visible = haze.opacity>0;
    },
    setNight(n: boolean) {
      water.setNight(n);
      lights.visible = n;
      spray.color.set(n ? 0x7d99bd : 0xe9f8ff);
      spray.opacity = n ? .54 : .51;
      haze.color.copy(spray.color);
    },
    dispose() {
      texture.dispose();
      mist.dispose();
      sky.dispose();
      spray.dispose();
      haze.dispose();
      water.dispose();
      rock.dispose();
      lights.children.forEach(s => (s as THREE.Sprite).material.dispose());
    },
  };
}
