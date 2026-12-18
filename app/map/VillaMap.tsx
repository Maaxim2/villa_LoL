"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BEACONS } from "./terrain";
import { lands, position } from "./trail";
import type { MapScene } from "./scene";
import { Icon, RankEmblem } from "../hextech";
import { pausePageAnimations } from "../pageAnimations";
import { ELO_BASE, ELO_SUMMIT, eloGain, eloToT, RANKS, rankOf } from "@/lib/elo";
import type { PublicState } from "@/lib/state";
import type { EggId } from "@/lib/eggs";
import "./map.css";
import { EncounterMarker } from "./Encounter";
import { encounterSize } from "./framing";
import { Cameo, ExplorerHud, RayButton, SummonIcon } from "./explore/ExplorerHud";
import { RegionTitle } from "./explore/RegionTitle";
import { residentPin, residents } from "./explore/residents";
import type { Exploration } from "./explore/experience";
import type { TreasureHunt } from "./explore/Treasures";
import type { Explorer } from "@/lib/voyage";

export interface MapPlayer extends Explorer {
  avatar?: string;
  elo: number;
  cards: number;
  bestChamp?: { id: string; name: string; level: number };
  mvps: number;
  me?: boolean;
  region?: keyof PublicState["regions"];
  hunt?: keyof PublicState["regions"];
  seen?: string[];
}

type Props = {
  players: MapPlayer[];
  state: PublicState;
  night: boolean;
  selected: string;
  followed?: string;
  focus?: { x: number; y: number; encounter?:boolean };
  onHome: () => void;
  onLand: (id: string) => void;
  onSpot: (id: string) => void;
  onEgg: (id: EggId) => void;
  boarding: boolean;
  onBoarded: () => void;
  hunt: TreasureHunt;
  onFollow: (id: string) => void;
  onAtlas: () => void;
};

const LIGHT_KEY = "villa:mapLight";
const SEEN_KEY = "villa:mapSeen";
const WALK_MS = 3200;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

// Projected labels use different anchors. Account for the badge height
// and the portrait without measuring the DOM while the camera is moving.
function labelSize(kind:"region" | "rank" | "resident",text:string,compact:boolean) {
  if(kind==="rank") return {w:compact ? 31 : 43, gap:56, offset:-26};
  const w=compact ? text.length*3.25+8 : text.length*4.65+25;
  if(kind==="resident") return {w:w+14, gap:compact ? 39 : 52, offset:0};
  return {w, gap:compact ? 27 : 38, offset:compact ? 18 : 24};
}

export function VillaMap({ players, state, night: themeNight, selected, followed, focus, onHome, onLand, onSpot, onEgg, boarding, onBoarded, hunt, onFollow, onAtlas }: Props) {
  const { teamMilestones: milestones, mapSpots: spots, regions } = state;
  const [light, setLight] = useState<"auto" | "day" | "night">("auto");
  useEffect(() => { try { const v = localStorage.getItem(LIGHT_KEY); if (v === "day" || v === "night") setLight(v); } catch { /* private mode */ } }, []);
  const night = light === "auto" ? themeNight : light === "night";
  const toggleLight = () => {
    const next = night ? "day" : "night";
    setLight(next);
    try { localStorage.setItem(LIGHT_KEY, next); } catch { /* private mode */ }
  };
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const route = useRef<SVGGElement>(null);
  const progress = useRef<SVGPolylineElement>(null);
  const sceneRef = useRef<MapScene | undefined>(undefined);
  const pins = useRef<(HTMLElement | null)[]>([]);
  const marks = useRef<(HTMLElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const [tracing,setTracing] = useState(false);
  useEffect(() => { sceneRef.current?.setTracing(tracing); }, [tracing,ready]);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [explorer, setExplorer] = useState<Exploration>();
  const [preparing, setPreparing] = useState(false);
  const summonButton = useRef<HTMLButtonElement>(null);
  const leave = () => {
    sceneRef.current?.leaveExploration();
    setPreparing(false);
    setExplorer(undefined);
    requestAnimationFrame(()=>summonButton.current?.focus({preventScroll:true}));
  };
  const [motion, setMotion] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setMotion(!preference.matches);
    preference.addEventListener("change",change);
    return () => preference.removeEventListener("change",change);
  }, []);
  useEffect(() => { sceneRef.current?.setMotion(motion); }, [motion,ready]);
  const motionLabel = motion ? "Suspendre les animations de la carte" : "Animer la carte";
  const expandButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded && !explorer) return;
    const resume = pausePageAnimations();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat || document.querySelector("dialog[open]")) return;
      if (explorer) { leave(); return; }
      setExpanded(false);
      expandButton.current?.focus();
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      resume();
    };
  }, [expanded,explorer]);
  const [layer, setLayer] = useState<"region" | "resident" | "rank" | "event" | "none">(()=>{
    const marks=new URLSearchParams(location.search).get("reperes");
    return marks==="etapes" ? "event" : marks==="champions" ? "resident" : "region";
  });
  const changeLayer = (value:typeof layer) => {
    setLayer(value);
    if(value==="resident") {
      onHome();
      sceneRef.current?.home();
    }
    const url=new URL(location.href);
    url.searchParams.delete("rencontre");
    if(value==="event") url.searchParams.set("reperes","etapes");
    else if(value==="resident") url.searchParams.set("reperes","champions");
    else url.searchParams.delete("reperes");
    history.replaceState(history.state,"",url);
  };
  const [open, setOpen] = useState<string>();
  const down = useRef<{ x: number; y: number }>(undefined);
  const summon = useCallback((destination:string)=>{
    const scene=sceneRef.current;
    if(!scene) return;
    setOpen(undefined);
    down.current=undefined;
    setPreparing(true);
    setExplorer(scene.summon(destination,()=>setPreparing(false)));
  },[]);
  // The discovery modal also opens from the 2D chart. Wait for the
  // relief scene to be ready and consume the boarding request once.
  useEffect(()=>{
    if(!boarding || !ready || explorer) return;
    summon("galleon");
    onBoarded();
  },[boarding,ready,explorer,summon,onBoarded]);

  const placed = useMemo(() => {
    const sorted = [...players].sort((a,b) => a.elo - b.elo);
    return sorted.map((p,i) => {
      const t = eloToT(p.elo);
      // Fan out the heads only. The foot of each pin stays on the route.
      const close = sorted.map((q,j) => Math.abs(eloToT(q.elo)-t) < .02 ? j : -1).filter(j => j>=0);
      const side = (close.indexOf(i) - (close.length-1)/2) * Math.min(37,130/close.length);
      return { p, ...position(p.elo), t, side };
    });
  }, [players]);

  const watched = players.find(p=>p.puuid===followed) ?? players.find(p=>p.me);
  const labels = useMemo(() => [
    ...lands.map(l => ({ ...l, up: 0, text: regions[l.id].name.replace(" et ", " & "), kind: "region" as const })),
    ...residents.map(person=>{
      const {x,z}=residentPin(person);
      return {x,y:z,up:9,person,id:person.id,text:person.name,kind:"resident" as const};
    }),
    ...spots.map(sp => ({ ...position(sp.elo), elo: sp.elo, id: sp.id, spot:sp, up: sp.kind === "champion" ? 9 : 28,
      text: sp.champ ? state.champList.find(c=>c.id===sp.champ)?.name ?? sp.champ : sp.modeLabel ?? sp.name,
      kind: "event" as const })),
    ...RANKS.slice(1).map(r => ({ ...position(r.from), elo: r.from, id: r.id, up: 12, text: r.name, kind: "rank" as const })),
    ...milestones.slice(0,BEACONS.length).map((m,i) => ({
      x: BEACONS[i][0], y: BEACONS[i][1], up: 38, id: "b"+i, text: "Phare des "+m.n, kind: "beacon" as const,
    })),
  ], [milestones, spots, regions, state.champList]);

  const walk = useRef(new Map<string, { from: number; to: number; start: number }>());
  const placedRef = useRef(placed);
  const labelsRef = useRef(labels);
  const layerRef=useRef(layer);
  const eloRef = useRef(ELO_BASE);
  const layoutDirty = useRef(true);
  useEffect(() => {
    placedRef.current = placed;
    labelsRef.current = labels;
    eloRef.current = placed.find(o => o.p.puuid === followed)?.p.elo ?? ELO_BASE;
    layoutDirty.current = true;
  }, [placed, labels, followed]);

  useEffect(() => {
    let raf = 0, alive = true, visible = true;
    let sc: MapScene | undefined;
    const el = wrap.current!;
    const surface = canvas.current!;
    // Use the same CSS dimensions as the markers, including on the first
    // frame. ResizeObserver's fractional widths can differ by one pixel.
    let width=0, height=0;
    const resize = () => {
      width=el.clientWidth;
      height=el.clientHeight;
      sc?.setSize(width,height);
    };
    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || !sc) return;
      const changed = sc.render(time) || layoutDirty.current;
      layoutDirty.current = false;
      const layer=layerRef.current;
      if (layer==="none" || overlay.current?.hidden ||
        (!changed && (layer!=="region" || !walk.current.size))) return;
      const compact = width <= 580;
      const zoom=sc.magnification;
      const diameter=encounterSize(zoom,width,height,layerRef.current==="region");
      el.style.setProperty("--portrait",diameter+"px");
      el.classList.toggle("close-up",zoom>=1.55);
      const heads: {x:number; y:number}[] = [];
      if (layer==="region") placedRef.current.forEach((o, i) => {
        const pin = pins.current[i];
        if (!pin) return;
        let x = o.x, y = o.y, elo = o.p.elo;
        const w = walk.current.get(o.p.puuid);
        if (w) {
          const k = Math.min(1, Math.max(0, (time - w.start) / WALK_MS));
          const t = w.from + (w.to - w.from) * ease(k);
          elo = ELO_BASE+t*(ELO_SUMMIT-ELO_BASE);
          ({x,y} = position(elo));
          pin.classList.toggle("walking", k > 0 && k < 1);
          if (k >= 1) walk.current.delete(o.p.puuid);
        }
        const s = sc!.project(x, y, 0, elo);
        pin.style.visibility = s.visible ? "" : "hidden";
        if (!s.visible) return;
        pin.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`;
        const below = s.y < (compact ? 50 : 85);
        pin.classList.toggle("peak",below);
        heads.push({x:s.x+o.side, y:s.y+(below ? 1 : -1)*(compact ? 33 : 47)});
      });
      // Regions precede encounters. Reserve their visible bounds so a seal
      // does not cover a city name as the view rotates or shrinks.
      const labelBounds: {x:number; y:number; w:number}[] = [];
      labelsRef.current.forEach((l, i) => {
        if (l.kind!==layer && !(layer==="event" && l.kind==="beacon") &&
          !(layer==="region" && l.kind==="event" && l.spot.champ)) return;
        const m = marks.current[i];
        if (!m) return;
        const s = sc!.project(l.x, l.y, l.up, l.kind === "rank" ? l.elo : undefined);
        m.style.visibility = s.visible ? "" : "hidden";
        if (!s.visible) return;
        // Use the nearest free space above or below a portrait. This also
        // handles two groups on either side of the same capital on phones.
        let x=s.x, y = s.y;
        if(l.kind==="event" && l.spot.champ) {
          const radius=diameter/2;
          const margin=Math.max(radius+4,compact?39:55);
          x=Math.min(width-margin,Math.max(margin,x));
          const below=y<diameter+24;
          const cy=y+(below?1:-1)*(radius+(compact?6:14));
          const blocked=labelBounds.some(b=>Math.abs(b.x-x)<b.w+radius && Math.abs(b.y-cy)<radius+17);
          const nearPlayer=heads.some(h=>Math.abs(h.x-x)<radius+22 && Math.abs(h.y-cy)<radius+34);
          m.classList.toggle("below",below);
          m.classList.toggle("crowded",zoom<1.55 && (nearPlayer || (blocked && compact)));
          m.classList.toggle("lift",blocked && !compact && !below && y>diameter+80);
          if(below) y=Math.max(2,Math.min(y,height-diameter-62));
          else y=Math.min(y,height-50);
        }
        if (l.kind === "region" || l.kind === "rank" || l.kind === "resident") {
          const {w,gap,offset}=labelSize(l.kind,l.text,compact);
          if(x>0 && x<width) x=Math.max(w,Math.min(width-w,x));
          // Leave space for the summon button and the bottom controls.
          const margin=l.kind==="resident" ? 54 : 0;
          const center = y+offset;
          const min=gap/2+margin, max=height-min;
          const nearby = [
            ...heads.filter(h=>Math.abs(h.x-x)<w+(compact?15:23)).map(h=>({y:h.y,gap:compact?26:36})),
            ...labelBounds.filter(b=>Math.abs(b.x-x)<w+b.w+3).map(b=>({y:b.y,gap})),
          ];
          const offsets = [0,min-center,max-center,...nearby.flatMap(h => [h.y-center-h.gap, h.y-center+h.gap])];
          const best = offsets.sort((a,b) => Math.abs(a)-Math.abs(b)).find(d =>
            center+d >= min-.01 && center+d <= max+.01 &&
            nearby.every(h => Math.abs(h.y-center-d) >= h.gap-.01));
          y += best ?? 0;
          labelBounds.push({x,y:center+(best??0),w});
        }
        m.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      });
      if (!changed || layer==="resident") return;
      const points = sc.projectTrail(eloRef.current);
      for (const path of route.current!.children) path.setAttribute("points",points.path);
      progress.current!.setAttribute("points",points.progress);
    };
    (async () => {
      try {
        const { createMapScene } = await import("./scene");
        if (!alive) return;
        sc = createMapScene(surface, night);
        sceneRef.current = sc;
        resize();
        setReady(true);
        raf = requestAnimationFrame(loop);
      } catch {
        setFailed(true);
      }
    })();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    // Moving the window to another display can change the pixel density
    // without changing the map's CSS dimensions.
    let density: MediaQueryList;
    const watchDensity = () => {
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      density.addEventListener("change", watchDensity, { once: true });
      resize();
    };
    watchDensity();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    const lost = () => {
      setPreparing(false);
      setExplorer(undefined);
      setExpanded(false);
      setFailed(true);
      setReady(false);
      cancelAnimationFrame(raf);
    };
    // The projected HTML buttons sit above the canvas. Forward a wheel or
    // trackpad pinch over a portrait to the same orbit controls, at its foot.
    const overPortrait=(event:WheelEvent)=>{
      const pin=(event.target as Element).closest(".vmap-mark.encounter");
      if (!pin) return;
      event.preventDefault();
      const p=pin.getBoundingClientRect();
      surface.dispatchEvent(new WheelEvent("wheel",{
        clientX:p.x,clientY:p.y,deltaY:event.deltaY,deltaMode:event.deltaMode,
        ctrlKey:event.ctrlKey,cancelable:true,
      }));
    };
    el.addEventListener("wheel",overPortrait,{passive:false});
    // A pinch may start on a marker and end over the sea. Let OrbitControls
    // see both fingers, keeping the original button as the single-tap target.
    const pointerTypes=["pointerdown","pointermove","pointerup","pointercancel"] as const;
    const touchMarker=(e:PointerEvent)=>{
      if(e.pointerType!=="touch" || e.target===surface) return;
      const marker=(e.target as Element).closest("button");
      if(!marker?.closest(".vmap-layer")) return;
      down.current=undefined;
      surface.dispatchEvent(new PointerEvent(e.type,{
        pointerId:e.pointerId,pointerType:e.pointerType,isPrimary:e.isPrimary,
        clientX:e.clientX,clientY:e.clientY,button:e.button,buttons:e.buttons,
      }));
      if(e.type==="pointerdown") marker.setPointerCapture(e.pointerId);
    };
    for (const type of pointerTypes) el.addEventListener(type,touchMarker);
    surface.addEventListener("webglcontextlost", lost);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener("wheel",overPortrait);
      for (const type of pointerTypes) el.removeEventListener(type,touchMarker);
      surface.removeEventListener("webglcontextlost",lost);
      density.removeEventListener("change", watchDensity);
      ro.disconnect();
      io.disconnect();
      sc?.dispose();
      sceneRef.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shownT = useRef(new Map<string, number>());
  const [gains, setGains] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!ready) return; // start walking once the map is on screen
    let seen: Record<string, number> = {};
    const seenKey = state.weekend.id === 1 ? SEEN_KEY : SEEN_KEY + ":" + state.weekend.id;
    try { seen = JSON.parse(localStorage.getItem(seenKey) || "{}"); } catch { /* private mode */ }
    const current = new Set(placed.map(o => o.p.puuid));
    for (const id of walk.current.keys()) if (!current.has(id)) walk.current.delete(id);
    const now = performance.now();
    const g: Record<string, number> = {};
    placed.forEach((o, i) => {
      const id = o.p.puuid;
      // Older visits stored XP: anything below the base Elo is read as XP.
      const prev = shownT.current.has(id) ? undefined : seen[id] != null && seen[id] < ELO_BASE ? ELO_BASE + eloGain(seen[id]) : seen[id];
      const from = shownT.current.get(id) ?? (prev != null ? eloToT(prev) : o.t);
      if (o.t > from + 0.0005 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        walk.current.set(id, { from, to: o.t, start: now + 1600 + i * 400 });
        const before = prev ?? Math.round(ELO_BASE + from * (ELO_SUMMIT - ELO_BASE));
        if (o.p.elo > before) g[id] = o.p.elo - before;
      }
      shownT.current.set(id, o.t);
      seen[id] = o.p.elo;
    });
    try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch { /* private mode */ }
    if (Object.keys(g).length) {
      setGains(g);
      const t = setTimeout(() => setGains({}), 9000);
      return () => clearTimeout(t);
    }
  }, [placed, ready, state.weekend.id]);

  useEffect(() => { sceneRef.current?.setNight(night); }, [night, ready]);
  useEffect(() => { sceneRef.current?.setBeacons(milestones.map((m) => m.done)); }, [milestones, ready]);
  const spotKey = spots.map((s) => `${s.id}:${s.elo}:${s.champ ?? s.mode}`).join("|");
  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setSpots(spots.map(s => ({ ...s, ...position(s.elo) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotKey, ready]);
  useEffect(() => {
    if (ready && focus) {
      if(focus.encounter) setLayer("event");
      else changeLayer("region");
      sceneRef.current?.focus(focus.x, focus.y, focus.encounter);
    }
  }, [focus,ready]);

  useEffect(() => {
    layerRef.current=layer;
    layoutDirty.current=true;
    sceneRef.current?.setLandscape(layer === "none" || layer === "resident");
    if (layer !== "region") setOpen(undefined);
  }, [layer,ready]);

  const openP = placed.find(o => o.p.puuid === open)?.p;
  const destination=focus && !focus.encounter
    ? lands.find(l=>l.id===selected && l.x===focus.x && l.y===focus.y) : undefined;
  return (
    <div className="vmap" data-expanded={expanded || !!explorer} role="region" aria-label="Carte en relief">
      <div ref={wrap} className="vmap-stage" data-motion={motion}>
        <canvas ref={canvas} aria-label={explorer ? "Exploration à la troisième personne" : "Archipel en relief"}
          tabIndex={explorer ? -1 : undefined} className={ready ? "on" : ""}
          onPointerDown={(e) => { down.current = !explorer && e.isPrimary ? { x:e.clientX, y:e.clientY } : undefined; }}
          onPointerUp={(e) => {
            const d = down.current;
            down.current = undefined;
            if (!d || Math.hypot(e.clientX-d.x,e.clientY-d.y) >= 6) return;
            const r = e.currentTarget.getBoundingClientRect();
            const id = sceneRef.current?.pick(e.clientX-r.left,e.clientY-r.top);
            setOpen(undefined);
            if (id?.startsWith("spot:")) onSpot(id.slice(5));
            else if (id) onEgg(id as EggId);
          }}
        />
        {!ready && <div className="vmap-wait">{failed ? <>
          Relief 3D indisponible sur cet appareil.
          <button className="btn ghost" onClick={onAtlas}>Retour à l’atlas</button>
        </> : "Préparation du relief…"}</div>}
        <div ref={overlay} hidden={!!explorer} className={`vmap-layer layer-${layer} ${ready ? "on" : ""}`}>
          <svg className="trail" aria-hidden="true">
            <g ref={route}>
              <polyline stroke="#081328" strokeWidth="5" opacity=".58"/>
              <polyline stroke="#ffdf97" strokeDasharray="1 9" strokeWidth="3.3"/>
            </g>
            <polyline ref={progress} stroke="#6bffea" strokeWidth="3.4"/>
          </svg>
          {labels.map((l,i) => (
            <div key={l.kind+l.id} ref={n=>{marks.current[i]=n;}} className={`vmap-mark ${l.kind}${l.kind==="event" && l.spot.champ ? " encounter" : ""}`}>
              {l.kind === "rank" ? <span className="tag"><RankEmblem id={l.id} size={29} />{l.text}</span>
                : l.kind === "beacon" ? <span className="tag">{l.text}</span>
                : l.kind === "resident" ? <button className="tag" title={l.person.place}
                    aria-label={`Rejoindre ${l.text} · ${l.person.place}`} onClick={()=>summon(l.id)}>
                    <Cameo person={l.person}/>{l.text}
                  </button>
                : l.kind==="event" && l.spot.champ ?
                  <button className="encounter-hit" aria-label={`Rencontre · ${l.text} · ${l.elo} Elo`}
                    onClick={()=>{ setOpen(undefined); onSpot(l.id); }}>
                    <EncounterMarker spot={l.spot} label={l.text} done={!!watched?.seen?.includes(l.id)} />
                  </button>
                : <button className="tag" aria-label={l.text} aria-pressed={l.kind === "region" ? selected === l.id : undefined}
                    onClick={() => { setOpen(undefined); if (l.kind === "region") onLand(l.id); else onSpot(l.id); }}>
                    {l.kind === "region" ? <><Icon name={l.icon} size={15} />{l.text}</>
                      : <><span>{l.text}</span><small>{l.elo}</small></>}
                  </button>}
            </div>
          ))}
          {placed.map(({p,side}, i) => (
            <button key={p.puuid} ref={n=>{pins.current[i]=n;}} className={`vmap-pin ${p.puuid===followed ? "me" : ""}`}
              style={{"--spread":side+"px"} as React.CSSProperties}
              onClick={() => { setOpen(p.puuid === open ? undefined : p.puuid); if (p.puuid !== open) onFollow(p.puuid); }}
              aria-label={`${p.name}, ${p.elo} Elo, ${rankOf(p.elo).label}`}>
              <span className="stem" />
              <span className="head">{p.avatar ? <img src={p.avatar} alt="" draggable={false}/> : <i>{p.name.slice(0,1)}</i>}</span>
              <span className="name">{p.name}<em>{p.elo} Elo</em></span>
              {gains[p.puuid] ? <span className="gain">+{gains[p.puuid]} Elo</span> : null}
            </button>
          ))}
        </div>
        {ready && <RegionTitle region={destination?.id} hidden={!!explorer || layer!=="region"}/>}
        {ready && explorer && preparing && <div className="vmap-wait">
          <span role="status">Préparation de l’exploration…</span>
          <button className="btn ghost" onClick={leave}>Annuler</button>
        </div>}
        {ready && explorer && !preparing && <ExplorerHud player={explorer} canvas={canvas.current!} hunt={hunt}
          roster={players} version={state.ddVersion}
          name={id=>regions[id].name.replace(" et ", " & ")} night={night} motion={motion}
          tracing={tracing} changeTracing={()=>setTracing(!tracing)}
          changeLight={toggleLight} changeMotion={()=>setMotion(!motion)} leave={leave}/>}
        {ready && !explorer && <button className="vmap-summon" ref={summonButton}
          aria-label="Invoquer un personnage" title="Explorer à la troisième personne"
          onClick={()=>summon(selected)}>
          <SummonIcon/> Invoquer<span>un personnage</span>
        </button>}
        {ready && !explorer && <button className="vmap-expand" ref={expandButton} aria-pressed={expanded}
          aria-label={expanded ? "Réduire la carte" : "Agrandir la carte"} title={expanded ? "Réduire la carte (Échap)" : "Agrandir la carte"}
          onClick={() => setExpanded(!expanded)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={expanded ? "M9 3V9H3M15 3V9H21M9 21V15H3M15 21V15H21" : "M3 9V3H9M21 9V3H15M3 15V21H9M21 15V21H15"} />
          </svg>
          <span>{expanded ? "Réduire" : "Agrandir"}</span>
        </button>}
        {ready && !explorer && <div className="vmap-tools">
          <select className="layer-select" aria-label="Repères en relief" value={layer} onChange={(e) => changeLayer(e.target.value as typeof layer)}>
            <option value="region">Régions</option>
            <option value="resident">Champions</option>
            <option value="rank">Rangs</option>
            <option value="event">Étapes</option>
            <option value="none">Paysage</option>
          </select>
          <button onClick={toggleLight}>{night ? "Jour" : "Nuit"}</button>
          <RayButton active={tracing} toggle={()=>setTracing(!tracing)}/>
          <button className="water-motion" aria-label={motionLabel} title={motionLabel} onClick={() => setMotion(!motion)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={motion ? "M3 2h3v12H3zm7 0h3v12h-3z" : "M3 1l11 7-11 7z"} />
            </svg>
            <span>{motion ? "Pause" : "Animer"}</span>
          </button>
          <div className="vmap-nav">
            <button aria-label="Zoom avant" onClick={()=>sceneRef.current?.zoom(1.35)}>+</button>
            <button aria-label="Zoom arrière" onClick={()=>sceneRef.current?.zoom(1/1.35)}>−</button>
            <button aria-label="Vue d'ensemble" title="Vue d'ensemble" onClick={() => { setOpen(undefined); onHome(); sceneRef.current?.home(); }}><Icon name="target" size={18}/></button>
            {placed.some(o=>o.p.me) && <button onClick={()=>onFollow(placed.find(o=>o.p.me)!.p.puuid)}>Moi</button>}
          </div>
        </div>}
      </div>
      {openP && (
        <div className="vmap-card">
          <div className="row spread">
            <b>{openP.name}</b>
            <button className="btn ghost small" onClick={() => setOpen(undefined)}>Fermer</button>
          </div>
          <div className="vmap-stats">
            <span><b>{openP.elo}</b> Elo</span>
            <span className="rk"><RankEmblem id={rankOf(openP.elo).id} size={30} /><b>{rankOf(openP.elo).label}</b></span>
            <span><b>{openP.cards}</b> cartes</span>
            <span><b>{openP.mvps}</b> MVP</span>
          </div>
          <p className="muted">
            {(() => {
              if (openP.elo >= ELO_SUMMIT) return "Au sommet !";
              const nx = rankOf(openP.elo).next;
              return `${nx ? `Encore ${nx.at - openP.elo} Elo avant ${nx.name}, ` : ""}${ELO_SUMMIT - openP.elo} Elo avant le sommet.`;
            })()}
            {openP.bestChamp && <> Meilleur champion : <b>{openP.bestChamp.name}</b> (maîtrise {openP.bestChamp.level}).</>}
          </p>
          {openP.region && <p className="reward">Capture ×{state.rules.regionBonus} sur les champions de {regions[openP.hunt ?? openP.region].name}.</p>}
          {(() => {
            const next = spots.find((sp) => sp.elo > openP.elo && !openP.seen?.includes(sp.id) && !state.mapModes.includes(sp.id));
            return next ? <p className="ev">Prochain lieu : <b>{next.kind === "champion" ? `${next.champ} (${next.name})` : next.name}</b> à {next.elo} Elo.</p> : null;
          })()}
        </div>
      )}
    </div>
  );
}
