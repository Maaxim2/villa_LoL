import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildArchipelago, toScene } from "./render";
import { addLandmarks } from "./landmarks";
import { addSpots, type Spot3D, type Spots } from "./spots3d";
import { boxUV, mat, skyEnv, tileOf, type MatKind } from "./materials";
import { BEACONS, SPAN, buildTerrain, routeElevation } from "./terrain";
import { lands, summit as peak, WORLD } from "./trail";
import { frameAtlas, ORBIT_RADIUS, stabiliseOrbit, trailProjection } from "./framing";
import { backdrop } from "./backdrop";
import { atlasBatches, atlasGroves } from "./atlasBatches";
import { harbourTraffic } from "./traffic";
import { createExploration, type Exploration } from "./explore/experience";
import { lightPosition } from "./explore/sky";
import { shadowSpan, snapShadow } from "./explore/sunlight";
import { atlasRatio, drawTimer, renderBudget, resolutionPlan } from "./explore/renderBudget";

export interface MapScene {
  /** Screen position (css px) of a map point, `up` scene units above the ground; visible = in front of the camera. */
  project(x: number, y: number, up?: number, elo?: number): { x: number; y: number; visible: boolean };
  projectTrail(elo:number): { path:string; progress:string };
  setSize(w: number, h: number): void;
  /** Easter egg under a screen point (css px), if any. */
  pick(x: number, y: number): string | undefined;
  /** Back to the starting view. */
  home(): void;
  zoom(factor: number): void;
  readonly magnification:number;
  /** Centre the camera on a map point. */
  focus(x: number, y: number, encounter?:boolean): void;
  setNight(night: boolean): void;
  setTracing(on:boolean): void;
  setLandscape(hide: boolean): void;
  setBeacons(lit: boolean[]): void;
  /** Places on the road: champions met and mode places. Tapping one picks "spot:<id>". */
  setSpots(list: Spot3D[]): void;
  setMotion(enabled:boolean): void;
  summon(region: string, ready:()=>void): Exploration;
  leaveExploration(): void;
  /** True when the projected HTML markers need a layout update. */
  render(time: number): boolean;
  dispose(): void;
}

export function createMapScene(canvas: HTMLCanvasElement, night: boolean): MapScene {
  const terrain = buildTerrain();
  const elevation = routeElevation(terrain);
  const route = trailProjection(elevation);
  const view = new THREE.Matrix4();
  let dpr=window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr <= 1.25, alpha: true, powerPreference: "high-performance" });
  const gl=renderer.getContext();
  const timer=drawTimer(gl);
  const maxSide=Math.min(renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // Water and spray do not cast shadows.
  renderer.shadowMap.needsUpdate = true;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,8000);
  const cached = backdrop(renderer,small);
  const water = buildArchipelago(scene,terrain,cached.texture,cached.depth,cached.localLights);
  let moving = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previous = 0, elapsed = 0;
  const interval = 1000/(small ? 22 : 30);
  const wallStone = mat("stone");
  const place = (o: THREE.Object3D, x: number, y: number, turn = 0) => {
    o.position.copy(toScene(terrain, x, y));
    o.rotation.y = turn;
    scene.add(o);
    return o;
  };
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
  sun.position.set(-900, 620, -330);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  const hemi = new THREE.HemisphereLight(0xe2efff, 0xafa1aa, 0.6);
  scene.add(sun, sun.target, hemi);
  const envs: Record<string, THREE.Texture> = {};
  const envFor = (n: boolean) => (envs[n ? "n" : "d"] ??= skyEnv(renderer, n));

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

  const marks = addLandmarks(scene, place, terrain);
  marks.nightLights.push(...water.bridgeLights);
  // Match the texture scale of repeated architectural materials.
  const materials = new Map((["stone","whiteStone","darkStone","roofBlue","roofRed","wood","stucco","brass","gold","crimson","cloth"] as MatKind[])
    .map((kind) => [mat(kind), tileOf(kind)]));
  scene.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || !materials.has(m.material)) return;
    m.castShadow = m.receiveShadow = true;
    if (!(m instanceof THREE.InstancedMesh)) boxUV(m.geometry, materials.get(m.material)!);
  });

  // The hero receives the cached shadows of buildings and terrain. Only
  // the opaque world renders this map, before the animated layer is drawn.
  const key=sun.clone();
  key.shadow=sun.shadow;
  key.target=sun.target;
  const sky=hemi.clone();
  water.effects.add(key,sky);
  const traffic=harbourTraffic(water.effects,marks.galleon);
  const atlas=atlasBatches(scene);
  const groves=atlasGroves(scene);
  traffic.animate(0);
  water.animate(0);

  let width = 1, height = 1, dirty = true;
  let spots: Spots | undefined;
  let stops:ReturnType<typeof atlasBatches> | undefined;
  let landscape = false;
  let exploring = false;
  let tracing = false;
  function budgets() {
    const plan=resolutionPlan(width,height,dpr,small,maxSide);
    return {normal:renderBudget(plan),rays:renderBudget(plan)};
  }
  let quality=budgets();
  const budget=()=>tracing ? quality.rays : quality.normal;
  function resizeBuffer() {
    const scenery=exploring ? budget().ratio : atlasRatio(width,height,dpr);
    const foreground=exploring ? budget().foreground : scenery;
    if(renderer.getPixelRatio()!==foreground || canvas.width!==Math.floor(width*foreground) ||
      canvas.height!==Math.floor(height*foreground)) renderer.setDrawingBufferSize(width,height,foreground);
    // Exploration already samples the whole scene at the chosen density.
    // Reserve the extra multisample target for the fixed-resolution atlas.
    cached.setSize(Math.max(1,Math.floor(width*scenery)),Math.max(1,Math.floor(height*scenery)),!exploring);
    dirty=true;
  }
  // The reef and the coast share one world, but their casters differ.
  let lastEffects = water.effects;
  let tour: ReturnType<typeof createExploration> | undefined;
  let preparing:{poll:()=>boolean; ready:()=>void}|undefined;
  const summit = toScene(terrain,peak.x,peak.z,82).y;
  let overview = true;
  let frame = frameAtlas(width,height,summit);
  const controls = new OrbitControls(camera, canvas);
  type Flight = {
    from: THREE.Vector3; to: THREE.Vector3;
    offset: THREE.Vector3; pitch: number; endPitch: number;
    zoom: number; endZoom: number; start: number;
  };
  let flight: Flight | undefined;
  const takeControl = () => { overview = false; flight = undefined; };
  controls.addEventListener("start",takeControl);
  controls.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  controls.dampingFactor = .12;
  controls.minPolarAngle = .09;
  controls.maxPolarAngle = 1.28;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  controls.minZoom = .8;
  controls.maxZoom = 15;
  controls.rotateSpeed = .52;
  controls.addEventListener("change", () => { dirty = true; });
  const home = () => {
    // Drop any inertial rotation before restoring the atlas orientation.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    overview = true;
    flight = undefined;
    controls.target.set(0,frame.centreHeight,frame.centreZ);
    camera.position.copy(controls.target).add(new THREE.Vector3(0,ORBIT_RADIUS*frame.sin,ORBIT_RADIUS*frame.cos));
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
    controls.enableDamping = damping;
    dirty = true;
  };
  home();

  const removeSpots = () => {
    if (!spots) return;
    stops?.dispose();
    scene.remove(spots.group);
    spots.group.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      if (!materials.has(o.material)) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
  };

  // Orbiting the hero should never move the sun's shadow map.
  const span=shadowSpan(small);
  const centreShadow = (at?:THREE.Vector3) => {
    const target=sun.target.position;
    if(at && target.distanceToSquared(at)<(span*.23)**2) return;
    if(at) snapShadow(target,at,lightPosition(night),2*span/sun.shadow.mapSize.x);
    else target.set(0,0,0);
    sun.position.copy(lightPosition(night)).add(target);
    key.position.copy(sun.position);
    renderer.shadowMap.needsUpdate=true;
  };
  const applyNight = (n: boolean) => {
    night = n;
    dirty = true;
    centreShadow();
    sc.right=exploring?span:SPAN.w/2+48;
    sc.top=exploring?span:SPAN.h/2;
    sc.bottom=-sc.top;
    sc.left=-sc.right;
    sc.near=exploring?915:10;
    sc.far=exploring?1780:3200;
    sc.updateProjectionMatrix();
    sun.shadow.bias=exploring?-.00008:-.0004;
    sun.shadow.normalBias=exploring?.127:.6;
    sun.shadow.radius=exploring?1.7:2.2;
    water.setNight(n);
    scene.environment = envFor(n);
    water.effects.environment=exploring?scene.environment:null;
    water.effects.environmentIntensity=n?.45:.31;
    // At ground level the sky, snow and masonry fill the frame. Leave room
    // for the local lights and keep the overview's brighter illustration.
    if (exploring) {
      sun.color.set(n ? 0xa2c2ff : 0xffe6c7);
      sun.intensity = n ? .76 : 2.04;
      hemi.color.set(n ? 0x98baff : 0xe2efff);
      hemi.groundColor.set(n ? 0x786886 : 0xafa1aa);
      hemi.intensity = n ? .4 : .69;
      scene.environmentIntensity = n ? .29 : .3;
    } else {
      sun.color.set(n ? 0xe6e1ff : 0xffdfb8);
      sun.intensity = n ? 2.43 : 2.59;
      hemi.color.set(0xe2efff);
      hemi.groundColor.set(0xafa1aa);
      hemi.intensity = n ? .79 : 1.05;
      scene.environmentIntensity = n ? .38 : .51;
    }
    key.color.copy(sun.color);
    key.intensity=sun.intensity;
    key.castShadow=exploring;
    sky.color.copy(hemi.color);
    sky.groundColor.copy(hemi.groundColor);
    sky.intensity=hemi.intensity+(exploring ? .32 : .5);
    marks.nightLights.forEach((m) => {
      const mm = m.material as THREE.MeshStandardMaterial;
      const dayIntensity = mm.userData.base ??= mm.emissiveIntensity;
      mm.emissiveIntensity = n ? Math.max(1.2, dayIntensity) : dayIntensity * (exploring ? .34 : 1);
    });
  };
  applyNight(night);

  return {
    project(x, y, up = 0, elo) {
      const v = toScene(terrain,x,y,up);
      if (elo !== undefined) v.y = elevation(elo) + up;
      v.applyMatrix4(view);
      return { x: (v.x+1)*width/2, y: (1-v.y)*height/2, visible: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
    },
    projectTrail(elo) { return route(view,width,height,elo); },
    setSize(w,h) {
      w=Math.max(1,w);
      h=Math.max(1,h);
      const density=window.devicePixelRatio || 1;
      if(width===w && height===h && dpr===density) return;
      width=w;
      height=h;
      dpr=density;
      quality=budgets();
      tour?.resize(width,height);
      frame = frameAtlas(width,height,summit);
      const pixel = frame.unitsPerPixel;
      if (overview) home();
      camera.right = width*pixel/2;
      camera.left = -camera.right;
      camera.top = height*pixel/2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      resizeBuffer();
      dirty = true;
    },
    pick(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
      const hit = ray.intersectObjects([...marks.hits, ...(landscape ? [] : spots?.hits ?? [])], false)[0];
      return hit?.object.userData.egg as string | undefined;
    },
    home,
    get magnification(){ return camera.zoom; },
    zoom(factor) {
      takeControl();
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      dirty = true;
    },
    focus(x, y, encounter=false) {
      overview = false;
      const region = lands.find(l => l.x === x && l.y === y)?.id;
      const to = toScene(terrain,x,y,region === "targon" ? 74 : region === "bilgewater" ? 9 : 25);
      const offset = camera.position.clone().sub(controls.target);
      const pitch = controls.getPolarAngle();
      // Approach the façades from the current bearing. Following a player
      // along the trail should preserve the viewing angle they chose.
      const endPitch = region ? (region === "targon" ? .79 : 1.01) : pitch;
      const fit = Math.min(width/522,height/393)*frame.unitsPerPixel;
      flight = {
        from: controls.target.clone(), to, offset, pitch, endPitch, zoom: camera.zoom,
        endZoom: encounter ? 6.3 : THREE.MathUtils.clamp(fit,2.65,8), start:performance.now(),
      };
      dirty = true;
    },
    setNight: applyNight,
    setTracing(on) {
      tracing = on;
      budget().reset();
      resizeBuffer();
      water.setTracing(on);
      cached.setTracing(on);
      dirty = true;
    },
    setLandscape(hide) {
      if (landscape === hide) return;
      landscape = hide;
      if (spots) spots.group.visible = !hide && !exploring;
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    },
    setBeacons(lit) {
      dirty = true;
      fires.forEach((f, i) => {
        (f.material as THREE.MeshBasicMaterial).opacity = lit[i] ? 1 : 0;
      });
    },
    setSpots(list) {
      removeSpots();
      spots = addSpots(scene, place, list);
      stops=atlasBatches(spots.group);
      stops.show(true);
      spots.group.visible = !landscape && !exploring;
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    },
    setMotion(enabled) {
      moving = enabled;
      previous = 0;
      dirty = true;
    },
    summon(region,ready) {
      if (spots) spots.group.visible = false;
      atlas.show(false);
      groves();
      tour ??= createExploration(terrain,scene,water.effects,small,marks.galleon,geometryChanged=>{
        if(!exploring) return;
        dirty=true;
        // The new canopy changes the sun's depth map even at rest.
        if(geometryChanged) renderer.shadowMap.needsUpdate=true;
      },traffic.vessels);
      exploring = true;
      budget().reset();
      resizeBuffer();
      controls.enabled = false;
      flight = undefined;
      tour.resize(width,height);
      water.setZoom(3);
      water.setSky(tour.skyPhoto,cached.seaLight(tour.skyPhoto));
      const player=tour.show(region);
      applyNight(night);
      const poll=cached.prepare(tour.world,tour.effects,tour.camera,tour.reefPass);
      if(poll) preparing={poll,ready};
      else ready();
      return player;
    },
    leaveExploration() {
      preparing=undefined;
      tour?.hide();
      water.setSky();
      exploring = false;
      resizeBuffer();
      controls.enabled = true;
      if (spots) spots.group.visible = !landscape;
      applyNight(night);
    },
    render(time) {
      if(preparing) {
        const uploaded=tour?.prime(renderer);
        if(!preparing.poll() || !uploaded) return false;
        preparing.ready();
        preparing=undefined;
      }
      const active = exploring ? tour : undefined;
      const skipAmbient = !moving || time-previous < interval-1;
      let poseChanged=false,measure=false;
      if (active) {
        if (!dirty && (active.player.suspended || (skipAmbient && active.idle(time,moving)))) {
          budget().frame(time,false);
          return false;
        }
        const step = active.update(time,moving,night,tracing);
        if(step.splash) water.splash(active.player.pose.x,active.player.pose.z,active.seconds,step.splash);
        const navigating=step.changed && !active.player.suspended && !active.player.speaker;
        const plan=budget();
        if(plan.frame(time,navigating,timer?.read(time))) resizeBuffer();
        measure=navigating && plan.measuring;
        dirty ||= step.changed;
        poseChanged=step.moving;
        if (!dirty && !step.moving && skipAmbient) return false;
      } else if (flight) {
        const {from,to,offset,pitch,endPitch,zoom,endZoom,start} = flight;
        const t = controls.enableDamping ? THREE.MathUtils.smoothstep(time,start,start+650) : 1;
        const target = new THREE.Vector3().lerpVectors(from,to,t);
        const angle = THREE.MathUtils.lerp(pitch,endPitch,t);
        camera.position.setFromSphericalCoords(offset.length(),angle,Math.atan2(offset.x,offset.z)).add(target);
        controls.target.copy(target);
        camera.zoom = THREE.MathUtils.lerp(zoom,endZoom,t);
        camera.updateProjectionMatrix();
        dirty = true;
        if (t === 1) flight = undefined;
      }
      if (!active) controls.update();
      if (!active && dirty) {
        atlas.show(camera.zoom<1.6);
        stabiliseOrbit(camera.position,controls.target,camera.zoom,frame);
        camera.updateMatrixWorld();
        view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        // The entire forest still casts into the atlas shadow map.
        groves(camera.zoom>1.2 && !renderer.shadowMap.needsUpdate ? view : undefined);
        water.setZoom(camera.zoom);
      }
      if (!active && !dirty && skipAmbient) return false;
      const changed = dirty;
      dirty = false;
      if(changed) water.fadeLights(active?.camera.position,active?.player.speaker && !active.player.inside?scene:undefined);
      const world=active?.world ?? scene;
      const effects=active?.effects ?? water.effects;
      const outside=world===scene && !active?.submerged;
      if (moving) {
        if (previous) elapsed += Math.min(time-previous,130)/1000;
        previous = time;
      }
      const seconds=active?.seconds ?? elapsed;
      if(outside && (moving || changed)) water.animate(seconds);
      if(outside && (moving || changed || poseChanged)) {
        traffic.animate(seconds,active?.flock,active?.player.airship.flight);
        water.wake(active?.player.ship.boat);
      }
      if(effects!==lastEffects) {
        renderer.shadowMap.needsUpdate=true;
        lastEffects=effects;
      }
      if(active && changed && world===scene) {
        centreShadow(active.shadowFocus);
        active.prepareScenery(renderer.shadowMap.needsUpdate);
      }
      const timing=measure && timer?.begin(time);
      try {
        cached.draw(world,effects,active?.camera ?? camera,{
          changed,night,sun:active?.sun ?? lightPosition(night),undersea:active?.submerged,seconds,
          immersion:active?.immersion,reefPass:active?.reefPass,
          hero:active?.lighting,poseChanged,conversation:!!active?.player.speaker,
          underground:active?.player.inside?.lift,
        });
      } finally {
        if(timing) timer!.end();
      }
      return !active && changed;
    },
    dispose() {
      controls.dispose();
      timer?.dispose();
      tour?.dispose();
      atlas.dispose();
      removeSpots();
      for (const layer of [scene,water.effects]) layer.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) {
          o.geometry.dispose();
          if (o instanceof THREE.InstancedMesh) o.dispose();
          o.material.dispose();
        }
      });
      sun.shadow.dispose();
      water.dispose();
      cached.dispose();
      Object.values(envs).forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}
