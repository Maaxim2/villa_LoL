/** Volumetric atlas. X/Z keep the illustration’s orientation. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CELL, GRID, PAD, SPAN, bridges, groundY, mulberry32, noise, peaks, type Terrain } from "./terrain";
import { lands, summit, WORLD } from "./trail";
import { houses, refuges } from "./districts";
import { runningWater } from "./water";
import { capes, clearing } from "./capes";
import { addLookouts } from "./lookouts";
import { capitals, limits } from "../../lib/geography";
import { course, inStream, streams } from "./headwaters";
import { atmosphere } from "./atmosphere";
import { leafyCrown, palmFronds, pineBoughs, rockSpur, springPlants } from "./groves";
import { model } from "./model";
import { addLantern } from "./lanterns";
import type { LocalLightUniforms } from "./travellerShadow";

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
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function islands(t: Terrain, rock: THREE.Texture, shade: Float32Array) {
  // Contiguous draw ranges let both the camera and the shadow frustum
  // reject whole uplands. Adjacent tiles share vertices and their normals.
  const tileSize=80;
  const tiles:{start:number;count:number;bounds:THREE.Box3}[]=[];
  const faces:number[]=[];
  const vertices=new Int32Array(t.height.length).fill(-1);
  let count=0;
  function vertex(i:number) {
    if(vertices[i]<0) vertices[i]=count++;
    return vertices[i];
  }
  const corner=new THREE.Vector3();
  for(let row=1;row<GRID.h;row+=tileSize) for(let col=1;col<GRID.w;col+=tileSize) {
    const start=faces.length, bounds=new THREE.Box3();
    const right=Math.min(GRID.w,col+tileSize), bottom=Math.min(GRID.h,row+tileSize);
    for(let j=row;j<bottom;j++) for(let i=col;i<right;i++) {
      const c=j*GRID.w+i,b=c-1,d=c-GRID.w,a=d-1;
      const high=Math.max(t.height[a],t.height[b],t.height[c],t.height[d]);
      if(high<=0) continue;
      const low=Math.min(t.height[a],t.height[b],t.height[c],t.height[d]);
      const x=i*CELL-SPAN.w/2,z=j*CELL-SPAN.h/2;
      bounds.expandByPoint(corner.set(x-CELL,low,z-CELL));
      bounds.expandByPoint(corner.set(x,high,z));
      faces.push(vertex(a),vertex(b),vertex(d),vertex(b),vertex(c),vertex(d));
    }
    if(faces.length>start) tiles.push({start,count:faces.length-start,bounds});
  }
  const geometry=new THREE.BufferGeometry();
  const pos=new THREE.BufferAttribute(new Float32Array(count*3),3);
  const uv=new THREE.BufferAttribute(new Float32Array(count*2),2);
  const colors = new THREE.BufferAttribute(new Float32Array(count*3), 3);
  const groundCover = new THREE.BufferAttribute(new Uint8Array(count*3),3,true);
  const color = new THREE.Color();
  const turfColors=greens.map(v=>new THREE.Color(v)), snowColor=new THREE.Color(0xf4f3ff);
  const sand = new THREE.Color(0xe4c89e), kelp = new THREE.Color(0x295449);
  const paving = [0xe4b575,0xd19c7a,0xd1bb93,0x95614c,0xc0a480,0x8097ad].map(c=>new THREE.Color(c));
  for (let i=0; i<vertices.length; i++) {
    const k=vertices[i];
    if(k<0) continue;
    const h = t.height[i], z = t.zone[i];
    const x = (i%GRID.w)*CELL-PAD, y = Math.floor(i/GRID.w)*CELL-PAD;
    pos.setXYZ(k,x-WORLD.w/2,h,y-WORLD.h/2);
    uv.setXY(k,(x+h*.43)/136,(y+h*.59)/136);
    if (h < -12) continue;
    const slope = Math.hypot(t.height[i+1]-t.height[i-1], t.height[i+GRID.w]-t.height[i-GRID.w])/(2*CELL);
    const v = noise(x/32,y/32), grain = noise(x/11,y/11);
    color.set(cliffs[z]);
    if (z !== 5) {
      const turf = 1 - THREE.MathUtils.smoothstep(slope - v*.34,.28,1);
      if (z!==3) groundCover.setX(k,turf);
      color.lerp(turfColors[z],turf);
      if (z !== 3 && h < 12) {
        // A broken tide line. Sand collects on shelving beaches, kelp on rock.
        const low=1-THREE.MathUtils.smoothstep(h-v*4,1,10);
        const rock=THREE.MathUtils.smoothstep(slope+grain*.78,.55,2.1);
        groundCover.setXY(k,turf*(1-low),low*(1-rock));
        color.lerp(sand,low*(1-rock)*.84).lerp(kelp,low*rock*.53);
      }
    } else {
      const snow = THREE.MathUtils.smoothstep(h,7,44) * (1-THREE.MathUtils.smoothstep(slope - v*.38,1.52,3.54));
      groundCover.setZ(k,snow);
      color.lerp(snowColor,snow).multiplyScalar(1.38);
    }
    if (z === 3 && h > 12) {
      const flow = Math.abs(noise(x/57, y/63) + .13*noise(x/13, y/12));
      color.set(flow < .065 ? 0xff7629 : flow < .16 ? 0x992d21 : slope < .96 ? 0x64313c : 0x382c3b);
    }
    const road = (t.streets?.[i] ?? 0)/255;
    if(road>.01) {
      const mix=road*(.85+grain*.14)*(1-THREE.MathUtils.smoothstep(slope,.7,1.6));
      color.lerp(paving[z],mix);
      groundCover.setXYZ(k,groundCover.getX(k)*(1-mix),mix*.7,groundCover.getZ(k)*(1-mix));
    }
    if(inStream(x,y,1.5)) {
      groundCover.setXYZ(k,0,0,0);
      color.set(0x45646b);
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
    colors.setXYZ(k, color.r, color.g, color.b);
  }
  geometry.setIndex(faces);
  geometry.setAttribute("position",pos);
  geometry.setAttribute("uv",uv);
  geometry.setAttribute("color",colors);
  geometry.setAttribute("groundCover",groundCover);
  geometry.computeVertexNormals();
  const ground=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91,map:rock,bumpMap:rock,bumpScale:.42});
  // Blend three projections on the cliffs so that a near-vertical slope
  // retains fine stone grain. Mipmaps filter this detail out in the atlas.
  ground.onBeforeCompile=shader=>{
    const varying="varying vec3 cliffPosition, cliffBlend;\n";
    shader.vertexShader=varying+shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      cliffPosition=position/21.;
      vec3 weights=pow(abs(normal),vec3(4.));
      cliffBlend=weights/max(.001,dot(weights,vec3(1.)));
      vBumpMapUv*=4.8;
    `);
    shader.fragmentShader=varying+shader.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      vec3 grain=vec3(texture2D(map,cliffPosition.zy).r,texture2D(map,cliffPosition.xz).r,texture2D(map,cliffPosition.xy).r);
      float detail=dot(grain,cliffBlend)-.77;
      diffuseColor.rgb*=max(.41,1.+detail*1.04);
    `);
  };
  return tiles.map(({start,count,bounds})=>{
    const tile=new THREE.BufferGeometry();
    tile.setIndex(geometry.index);
    for(const [name,attribute] of Object.entries(geometry.attributes)) tile.setAttribute(name,attribute);
    tile.setDrawRange(start,count);
    tile.boundingBox=bounds;
    tile.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
    const mesh=new THREE.Mesh(tile,ground);
    mesh.userData.terrain=true;
    mesh.receiveShadow=mesh.castShadow=true;
    return mesh;
  });
}

/** One draw call per shape, including the groves, rocky spurs and port. */
function scenery(scene: THREE.Scene, t: Terrain) {
  const crossings = Object.values(bridges).map(([x,z,x2,z2])=>{
    const length = Math.hypot(x2-x,z2-z);
    const ux = (x2-x)/length, uz = (z2-z)/length;
    return (X:number,Z:number,margin=0) => {
      const d = THREE.MathUtils.clamp((X-x)*ux+(Z-z)*uz,-16,length+26);
      return (X-x-ux*d)**2+(Z-z-uz*d)**2 < (13+margin)**2;
    };
  });
  let clearRoad = false;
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
    crown: new THREE.IcosahedronGeometry(1, 1), pine: pineBoughs(),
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
  const batches = new Map<Shape, [THREE.Matrix4, number, THREE.Vector4 | undefined][]>();
  let root: THREE.Vector4 | undefined;
  const obj = new THREE.Object3D();
  function add(shape: Shape, x: number, y: number, h: number, w: number, height: number, d: number, color: number, yaw = 0) {
    if (clearRoad) return;
    // Leave room to glide out of both sides of each arch. The tilted
    // outcrops can extend well beyond their centre on the shoreline.
    if ((shape==="spur" || shape==="stone") && crossings.some(near=>near(x,y,9+w*1.4))) return;
    if (shape==="trunk") contact(x,y,height*.98+3);
    obj.position.set(x-WORLD.w/2, h, y-WORLD.h/2);
    obj.scale.set(w,height,d);
    obj.rotation.y = yaw;
    obj.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push([obj.matrix.clone(), color, root]);
  }
  // Use one spacing across the whole archipelago. A local seed keeps
  // clearing a new street from reshuffling rocks on a distant coast.
  for(let y=limits.north;y<limits.south;y+=11) {
    for(let x=limits.west;x<limits.east;x+=11) plant(x,y);
  }
  function plant(x:number,y:number) {
    const rng=mulberry32((y+PAD)*SPAN.w+x+PAD);
    const X = x+rng()*10, Y = y+rng()*10;
    root = undefined;
    const cell = Math.round((Y+PAD)/CELL)*GRID.w+Math.round((X+PAD)/CELL);
    if(t.streets?.[cell]) return;
    clearRoad = crossings.some(isNear => isNear(X,Y));
    const h = groundY(t,X,Y);
    if (h < 1 || inStream(X,Y,9)) return;
    if (capes.some(c=>Math.abs(X-c.x)<110 && Math.abs(Y-c.z)<110 && clearing(c,X,Y)<3)) return;
    if (lands.some(l=>l.id !== "targon" && Math.hypot(l.x-X,l.y-Y)<(l.id === "ionia" ? 54 : 73))) return;
    const z = t.zone[cell];
    const r = 2+rng()*5;
    if (h < 16 || Math.abs(groundY(t,X+6,Y)-h)>6 || z===3 || h>92) {
      if(rng()<.45) {
        const spire=h>7 && z!==3 && h<89 && rng()<.67;
        const size=r*(spire?1.67:1);
        // Keep shallow slipways open at both Bilgewater harbours.
        if(z===0 && h<18 && (!groundY(t,X+size,Y) || !groundY(t,X-size,Y) ||
          !groundY(t,X,Y+size) || !groundY(t,X,Y-size))) return;
        add(spire?"spur":"stone",X,Y,h-size*.56,size,size*(1.1+rng()*(spire?1.23:.86)),size*.88,z===5 && h>54?0xb8cfe1:cliffs[z],rng()*6);
      }
      return;
    }
    if (rng() > (z===4 ? .39 : .76) || noise(X/44,Y/40)<-.44) return;
    if(z===0 && rng()<.35) {
      const height=r*3.9+7;
      root = new THREE.Vector4(X-WORLD.w/2,h,Y-WORLD.h/2,height+r);
      add("trunk",X,Y,h+height*.43,r*.2,height*1.15,r*.2,0x68472d);
      add("palm",X,Y,h+height,2*r+4,2*r+5,2*r+4,rng()>.57?0x8db235:0x669539,rng()*6);
      return;
    }
    const H = r*(1.7+rng()*.98);
    root = new THREE.Vector4(X-WORLD.w/2,h,Y-WORLD.h/2,H*2);
    add("trunk",X,Y,h+H*.26,r*.14,H*.98,r*.14,0x44332a);
    if (z === 5 || (z === 2 && rng()<.74) || (z===4 && rng()<.6)) {
      const shade = rng()>.48;
      for(let j=0; j<3; j++) {
        const w = r*(.92-j*.21);
        const leaf = z===5 ? [0x193442,0x456372,0xc0d9e3] : shade ? [0x103e36,0x1d5646,0x38613f] : [0x183f29,0x375934,0x6a8147];
        add("pine",X,Y,h+H*(.86+.39*j),w,H*1.14,w,leaf[j],rng()*3);
      }
    } else {
      const cherry = z===1 && rng()<.84;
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
  // Broken rims of wet rock leave the downhill outlet clear.
  clearRoad=false;
  root=undefined;
  const stone=mulberry32(374);
  for(const s of streams) {
    const cold=s.level>60;
    const slate=cold ? 0x9caec2 : 0x575766;
    // Larger outcrops at the head, tapering to cobbles along the outlet.
    for(let i=-2;i<=2;i++) {
      const r=2.3+stone()**2*2.8;
      const x=s.x+i*s.radius*s.breadth*.33,z=s.z-s.radius*(1-.05*i*i);
      add("stone",x,z,s.level+.52,r,r*(1.12+stone()*.79),r*.73,slate,stone()*6);
    }
    for(let i=0;i<26;i++) {
      const a=.52+i*(Math.PI-.96)/25, sign=i%2 ? 1 : -1;
      const r=1.2+stone()**2*3.4, d=-Math.cos(a)*(s.radius+r*.42);
      const bank=course(s,d);
      const x=bank.x+sign*(bank.half+r*.51), z=s.z+d;
      add("stone",x,z,groundY(t,x,z)-r*.39,r,r*(.63+stone()*.93),r*1.14,
        cold || i%3 ? slate : 0x5c7063,stone()*6);
    }
  }
  scene.add(springPlants());
  for(const house of houses) contact(house.x,house.z,house.size*1.7);
  for (const l of lands) {
    if (l.id !== "targon") contact(l.x,l.y,l.id === "ionia" ? 65 : 106);
  }
  for (const [shape,batch] of batches) {
    const leaf = shape==="leaves" || shape==="palm";
    const material = new THREE.MeshStandardMaterial({
      flatShading:true, vertexColors:leaf || shape==="pine", roughness:.96, side:leaf?THREE.DoubleSide:THREE.FrontSide,
    });
    const mesh = new THREE.InstancedMesh(shapes[shape],material,batch.length);
    mesh.name = shape;
    mesh.userData.scenery=shape;
    // Keep the pivot of each tree across the separate trunk and crown batches.
    // The follow camera can then clear the sightline without detaching leaves.
    if (batch[0][2]) mesh.userData.roots = batch.map(([, ,root])=>root);
    batch.forEach(([matrix,color],i)=>{ mesh.setMatrixAt(i,matrix); mesh.setColorAt(i,new THREE.Color(color)); });
    mesh.receiveShadow = true;
    mesh.castShadow = !leaf;
    scene.add(mesh);
  }
  return shade;
}

// A single instanced fitting for the six brass mullions, flared roof and finial.
function lanternCase() {
  const m = model(), bronze = 0x754028, gold = 0xe9b663, slate = 0x21394b;
  const band = (paint:number, y:number, top:number, base:number, height:number) =>
    m.add(new THREE.CylinderGeometry(top,base,height,6),paint,0,y,0);
  band(slate,-1.69,1.53,1.79,.4);
  band(gold,-1.51,1.54,1.56,.16);
  band(bronze,-1.35,1.39,1.51,.22);
  for (let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    m.add(new THREE.CylinderGeometry(.097,.117,2.77,6),bronze,1.29*Math.sin(a),0,1.29*Math.cos(a));
  }
  for(const s of [-1,1]) band(gold,s*1.14,1.39,1.39,.12);
  band(bronze,1.39,1.61,1.35,.27);
  band(gold,1.57,1.72,1.72,.12);
  band(slate,1.98,.44,1.73,.72);
  band(gold,2.4,.33,.51,.18);
  m.add(new THREE.OctahedronGeometry(.39).scale(.77,1.7,.77),gold,0,2.81,0);
  return m.finish();
}

// Stone viaducts follow the crossings painted between the islands.
function viaduct(scene: THREE.Scene, t: Terrain, rock: THREE.Texture, x: number, y: number, x2: number, y2: number, spans: number, deck:number) {
  const start = toScene(t,x,y);
  const length = Math.hypot(x2-x,y2-y);
  const radius = length/spans/2;
  const shape = new THREE.Shape();
  shape.moveTo(0,deck);
  const foundation=-80;
  shape.lineTo(0,foundation);
  for (let i=0; i<spans; i++) {
    const centre = radius*(2*i+1);
    shape.lineTo(centre-radius+3,foundation);
    shape.lineTo(centre-radius+3,deck-radius-5);
    shape.absarc(centre,deck-radius-5,radius-3,Math.PI,0,true);
    shape.lineTo(centre+radius-3,foundation);
  }
  shape.lineTo(length,foundation);
  shape.lineTo(length,deck);
  shape.closePath();
  const g = new THREE.Group();
  const bridge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {depth:15,bevelEnabled:false,curveSegments:8}),new THREE.MeshStandardMaterial({color:0x95836f}));
  bridge.name = "viaduct";
  bridge.userData.finish="stone";
  bridge.userData.spans = spans;
  bridge.position.z = -7.5;
  bridge.castShadow = bridge.receiveShadow = true;
  g.add(bridge);
  const rail = new THREE.MeshStandardMaterial({color:0xd9bf9f,map:rock});
  const pier = new THREE.MeshStandardMaterial({color:0xc2b39f,map:rock});
  const lamp = new THREE.MeshStandardMaterial({color:0xffe6a4, emissive:0xffa43a});
  const parapets = new THREE.InstancedMesh(new THREE.BoxGeometry(4,deck+6,3),pier,(spans+1)*2);
  parapets.userData.finish="limestone";
  const lanterns = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.25,1.32,3,6),lamp,(spans+1)*2);
  lanterns.userData.finish="bridgeLamp";
  const fitting = lanternCase();
  const fittings = new THREE.InstancedMesh(fitting.geometry,fitting.material,lanterns.count);
  fittings.name = "ornament";
  fittings.userData.finish="chased";
  const trim = model();
  // Cut blocks fan around each opening, with a deeper central keystone.
  const count=13;
  const paving=Math.ceil(length/5);
  const tile = new THREE.BoxGeometry();
  const uv = tile.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*.27,uv.getY(i)*.2);
  const stone=new THREE.InstancedMesh(tile,new THREE.MeshStandardMaterial({
    roughness:.89, map:rock, bumpMap:rock, bumpScale:.12,
  }),spans*count*2+paving*3);
  const block=new THREE.Object3D(), tint=new THREE.Color(), rand=mulberry32(x);
  stone.userData.finish="flagstones";
  let index=0;
  function setBlock(colour:number) {
    block.updateMatrix();
    stone.setMatrixAt(index,block.matrix);
    stone.setColorAt(index++,tint.setHex(colour).multiplyScalar(.78+rand()*.33));
  }
  for(let i=0;i<paving;i++) for(const lane of [-1,0,1]) {
    block.position.set((i+.5)*length/paving,deck+.11,lane*3.86);
    block.scale.set(length/paving-.07,.35,3.8);
    setBlock(lane===0 ? 0xd9bb95 : 0xbfa990);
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
    const wallGeo = new THREE.BoxGeometry(length,4,2.4);
    const wallUV = wallGeo.attributes.uv;
    for (let i=0;i<wallUV.count;i++) wallUV.setXY(i,wallUV.getX(i)*length/18,wallUV.getY(i)*.3);
    const wall = new THREE.Mesh(wallGeo,rail);
    wall.userData.finish="limestone";
    wall.position.set(length/2,deck+1,z);
    g.add(wall);
    trim.beam(0xe4c18c,length/2,deck-4,z*1.07,length,1.3,2.4);
    trim.beam(0x865236,length/2,deck+2.86,z,length,.32,2.71);
    trim.beam(0xeac37d,length/2,deck+3.1,z,length,.22,2.92);
    trim.beam(0x715048,length/2,deck+.48,z,length,.45,2.66);
    trim.beam(0xe2ba75,length/2,deck+.32,z*.72,length,.08,.23);
    for(let i=1;i<paving;i++) {
      trim.beam(0xa28668,i*length/paving,deck+1.79,z,.34,2.24,2.56);
    }
    for(let i=0; i<=spans; i++) {
      const px=length*i/spans;
      parapets.setMatrixAt(k,new THREE.Matrix4().makeTranslation(px,deck/2+2,z*1.07));
      const mount=new THREE.Matrix4().makeTranslation(px,deck+6.5,z*1.07);
      lanterns.setMatrixAt(k,mount);
      fittings.setMatrixAt(k,mount);
      addLantern(g,px,deck+6.5,z*1.07,lamp.emissive);
      k++;
    }
  }
  parapets.castShadow = parapets.receiveShadow = true;
  stone.receiveShadow=true;
  const mouldings = trim.finish();
  mouldings.name = "ornament";
  mouldings.userData.finish="chased";
  g.add(parapets,lanterns,fittings,stone,mouldings);
  g.position.set(start.x,0,start.z);
  g.rotation.y = -Math.atan2(y2-y,x2-x);
  scene.add(g);
  return lanterns;
}

export function buildIslands(scene: THREE.Scene, t: Terrain, rock: THREE.Texture, lights:THREE.Mesh[] = []) {
  const shade = scenery(scene,t);
  scene.add(...islands(t,rock,shade));
  addLookouts(scene,t,lights);
  return Object.values(bridges).map(([x,z,x2,z2,count,deck])=>viaduct(scene,t,rock,x,z,x2,z2,count,deck));
}

export function buildArchipelago(scene: THREE.Scene,t: Terrain, coast: THREE.Texture, depth:THREE.DepthTexture, localLights:LocalLightUniforms) {
  const effects = new THREE.Scene();
  const water = runningWater(effects,t,coast,depth,localLights);
  const rock = rockTexture();
  const lightsAtSea:THREE.Mesh[]=[];
  const bridgeLights=buildIslands(scene,t,rock,lightsAtSea);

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
    const flows:THREE.BufferGeometry[]=[];
    for(let i=0; i<7; i++) {
      const points: THREE.Vector3[] = [];
      for(let d=0; d<r+26; d+=3) {
        const a = i*.9 + noise(d/30,i)*.14;
        points.push(toScene(t,x+Math.cos(a)*d,y+Math.sin(a)*d,2));
      }
      flows.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),40,1.33,5));
    }
    effects.add(new THREE.Mesh(mergeGeometries(flows),current));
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
  // Backlit banks of sea mist and distant volcanic plumes share a texture.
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
  const haze = new THREE.MeshBasicMaterial({map:mist,depthWrite:false,transparent:true});
  haze.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>",`
      vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
      mvPosition.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
      gl_Position=projectionMatrix*mvPosition;
    `);
  };
  const sky=atmosphere(effects,t,mist);
  const banks=[[-98,124,453],[105,-72,526],[635,-58,554],[970,42,270],[1680,386,540],
    [54,973,428],[476,1096,665],[1292,980,425],[1565,894,496],[640,368,148],[960,709,135],[608,240,126],[983,282,172],
    [1068,113,282],[1411,175,145],[290,506,157],[808,739,108],[1286,673,116]];
  const clouds=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),haze,banks.length*2);
  banks.forEach(([x,y,w],i)=>{
    clouds.setMatrixAt(i*2,new THREE.Matrix4().makeScale(w,w*.43,1).setPosition(x-WORLD.w/2,54,y-WORLD.h/2));
    clouds.setMatrixAt(i*2+1,new THREE.Matrix4().makeScale(w*.67,w*.29,1).setPosition(x+56-WORLD.w/2,38,y+33-WORLD.h/2));
  });
  effects.add(clouds);
  for(const [x,y,h] of [[1217,228,39],[1279,165,36],[1370,212,37]]) {
    const bank=new THREE.Sprite(spray);
    bank.position.set(x-WORLD.w/2,h+groundY(t,x,y),y-WORLD.h/2);
    bank.scale.set(52,17,1);
    effects.add(bank);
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
  const {bilgewater:b,ionia:i,demacia:d,noxus:n,piltover:p,targon}=capitals;
  glow(summit.x,summit.z,63,97,0xffda84);
  glow(p.x,p.z,141,96,0x37edff);
  glow(p.x,p.z,154,42,0x58f8ff);
  for(const [x,y,h,r] of [[-46,29,58,43],[8,64,33,40],[34,54,65,56],
    [-115,-1,32,29],[113,0,34,41]]) glow(p.x+x,p.z+y,h,r,0xff9835);
  for(const [x,y,h] of [[1,18,121],[-32,38,81],[32,33,79],[-59,46,47],[64,44,45]])
    glow(n.x+x,n.z+y,h,65,0xff4610);
  glow(n.x,n.z+47,14,132,0xff5014);
  for(const [x,y,r,,crater] of peaks) if(crater) glow(x,y,9,r*1.6,0xff5e15);
  glow(i.x,i.z+26,70,95,0xff964d);
  glow(i.x+85,i.z+1,36,55,0xff9835);
  glow(d.x,d.z+45,63,90,0xffb345);
  for(const {dx,dz} of refuges) glow(targon.x+dx,targon.z+dz,18,47,0xffba57);
  for (const [x,z] of [[-106,17],[-57,-9],[-13,-45],[17,14],[75,-29],[100,11],[42,93],[90,78]])
    glow(b.x+x,b.z+z,13,48,0xff9621);
  for(const {x,z,region,size} of houses) if(size>=11)
    glow(x,z,16,42,region==="noxus"?0xff4610:0xffa54a);
  return {
    effects, bridgeLights:[...bridgeLights,...lightsAtSea],
    fadeLights(eye?:THREE.Vector3,background?:THREE.Scene) {
      // Occlusion of a distant halo must be blurred with the branches
      // in front of it. Otherwise their silhouettes cut into the bokeh.
      const layer=background??effects;
      if(lights.parent!==layer) layer.add(lights);
      for (const lamp of lights.children) {
        const material=(lamp as THREE.Sprite).material;
        material.opacity=eye ? THREE.MathUtils.smoothstep(lamp.position.distanceTo(eye),27,95) : 1;
      }
    },
    setTracing:water.setTracing, setSky:water.setSky, wake:water.wake, splash:water.splash,
    animate(seconds:number){
      current.uniforms.time.value=seconds;
      water.animate(seconds);
      sky.animate(seconds);
    },
    setZoom(zoom:number) {
      haze.opacity = .39*(1-THREE.MathUtils.smoothstep(zoom,1,1.9));
      clouds.visible = haze.opacity>0;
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
      spray.dispose();
      water.dispose();
      rock.dispose();
      lights.children.forEach(s => (s as THREE.Sprite).material.dispose());
    },
  };
}
