"use client";
/**
 * "La carte de la villa": every player's journey on one 2.5D relief map.
 * Each player walks the road from the villa to the summit as they earn XP;
 * the three beacons light up with the team's collection milestones.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BEACONS, bridge, REGIONS, routeAt, VILLA } from "./terrain";
import { EGGS } from "./landmarks";
import type { MapScene } from "./scene";
import "./map.css";

export interface MapPlayer {
  puuid: string;
  name: string;
  avatar?: string;
  xp: number;
  level: number;
  cards: number;
  bestChamp?: { id: string; name: string; level: number };
  mvps: number;
  me?: boolean;
}

/** XP to reach level L (level 1 = 0). */
export const xpForLevel = (L: number) => {
  let s = 0;
  for (let l = 1; l < L; l++) s += 300 + 100 * (l - 1);
  return s;
};
/** The summit is this level. */
export const SUMMIT = 10;
const XP_MAX = xpForLevel(SUMMIT);
export const xpToT = (xp: number) => Math.min(1, xp / XP_MAX);

const STAGES: { level: number; name: string }[] = [
  { level: 1, name: "La Villa" },
  { level: 5, name: "Le Pont" },
  { level: SUMMIT, name: "Le Sommet" },
];
const EGG_KEY = "villa:eggs";

export function VillaMap({ players, dex, milestones, night }: {
  players: MapPlayer[];
  dex: number;
  milestones: { n: number; label: string; done: boolean }[];
  night: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<MapScene | undefined>(undefined);
  const pins = useRef<(HTMLElement | null)[]>([]);
  const marks = useRef<(HTMLElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string>();
  const [egg, setEgg] = useState<string>();
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => { try { setFound(JSON.parse(localStorage.getItem(EGG_KEY) || "[]")); } catch { /* private mode */ } }, []);
  const down = useRef<{ x: number; y: number }>(undefined);
  const tapEgg = (cx: number, cy: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const id = sceneRef.current?.pick(cx - r.left, cy - r.top);
    if (!id) return;
    setEgg(id);
    setOpen(undefined);
    setFound((f) => {
      if (f.includes(id)) return f;
      const next = [...f, id];
      try { localStorage.setItem(EGG_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  };

  // Where each player stands, fanned out when several share a spot.
  const placed = useMemo(() => {
    const sorted = [...players].sort((a, b) => a.xp - b.xp);
    const out: { p: MapPlayer; x: number; y: number; t: number }[] = [];
    let group: number[] = [];
    const flush = () => {
      group.forEach((idx, k) => {
        const o = out[idx];
        const r = routeAt(o.t);
        const side = (k - (group.length - 1) / 2) * 48;
        o.x = r.x + r.nx * side;
        o.y = r.y + r.ny * side;
      });
      group = [];
    };
    sorted.forEach((p, i) => {
      const t = xpToT(p.xp);
      const r = routeAt(t);
      out.push({ p, x: r.x, y: r.y, t });
      if (group.length && Math.abs(out[group[group.length - 1]].t - t) > 0.045) flush();
      group.push(i);
    });
    flush();
    return out;
  }, [players]);

  // Fixed things to label on the map
  const labels = useMemo(() => {
    const L: { key: string; x: number; y: number; up: number; text: string; sub?: string; kind: string; lit?: boolean }[] = [];
    for (const s of STAGES) {
      const at = s.level === 1 ? { x: VILLA[0], y: VILLA[1] } : s.name === "Le Pont" ? routeAt(bridge.t) : routeAt(xpToT(xpForLevel(s.level)));
      L.push({ key: s.name, x: at.x, y: at.y, up: 0, text: s.name, kind: "place" });
    }
    for (const r of REGIONS) L.push({ key: r.id, x: r.label?.[0] ?? r.x, y: r.label?.[1] ?? r.y, up: 60, text: r.name, kind: "region" });
    for (let l = 2; l <= SUMMIT; l++) {
      const r = routeAt(xpToT(xpForLevel(l)));
      L.push({ key: `lv${l}`, x: r.x, y: r.y, up: 0, text: String(l), kind: "level" });
    }
    milestones.slice(0, BEACONS.length).forEach((m, i) => {
      L.push({ key: `b${i}`, x: BEACONS[i][0], y: BEACONS[i][1], up: 30, text: `Phare des ${m.n}`, sub: m.label, kind: "beacon", lit: m.done });
    });
    return L;
  }, [milestones]);

  useEffect(() => {
    let raf = 0, alive = true, visible = true;
    let sc: MapScene | undefined;
    const el = wrap.current!;
    (async () => {
      try {
        const { createMapScene } = await import("./scene");
        if (!alive) return;
        sc = createMapScene(canvas.current!, night, Math.min(2, window.devicePixelRatio || 1));
        sceneRef.current = sc;
        const r = el.getBoundingClientRect();
        sc.setSize(r.width, r.height);
        setReady(true);
        const loop = (time: number) => {
          raf = requestAnimationFrame(loop);
          if (!visible || document.hidden || !sc) return;
          sc.render(time);
          placedRef.current.forEach((o, i) => {
            const pin = pins.current[i];
            if (!pin) return;
            const s = sc!.project(o.x, o.y, 0);
            pin.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
            pin.style.visibility = s.visible ? "" : "hidden";
          });
          labelsRef.current.forEach((l, i) => {
            const m = marks.current[i];
            if (!m) return;
            const s = sc!.project(l.x, l.y, l.up);
            m.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
            m.style.visibility = s.visible ? "" : "hidden";
          });
        };
        raf = requestAnimationFrame(loop);
      } catch {
        setFailed(true);
      }
    })();
    const ro = new ResizeObserver(([e]) => sc?.setSize(e.contentRect.width, e.contentRect.height));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      sc?.dispose();
      sceneRef.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const placedRef = useRef(placed);
  placedRef.current = placed;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  useEffect(() => { sceneRef.current?.setNight(night); }, [night, ready]);
  useEffect(() => { sceneRef.current?.setBeacons(milestones.map((m) => m.done)); }, [milestones, ready]);

  const openP = placed.find((o) => o.p.puuid === open)?.p;
  const leader = [...players].sort((a, b) => b.xp - a.xp)[0];

  return (
    <div className={`vmap ${night ? "night" : "day"}`}>
      <div
        ref={wrap}
        className="vmap-stage"
        onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={(e) => {
          const d = down.current;
          down.current = undefined;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) tapEgg(e.clientX, e.clientY);
        }}
      >
        <canvas ref={canvas} className={ready ? "on" : ""} />
        {!ready && !failed && <div className="vmap-wait">Chargement de la carte…</div>}
        {failed && <div className="vmap-wait">Ton appareil ne peut pas afficher la carte en relief.</div>}
        <div className={`vmap-layer ${ready ? "on" : ""}`}>
          {labels.map((l, i) => (
            <div key={l.key} ref={(n) => { marks.current[i] = n; }} className={`vmap-mark ${l.kind} ${l.lit ? "lit" : ""}`}>
              {l.kind === "level" ? <span className="lv">{l.text}</span> : (
                <span className="tag"><b>{l.text}</b>{l.sub && <small>{l.sub}</small>}</span>
              )}
            </div>
          ))}
          {placed.map((o, i) => (
            <button
              key={o.p.puuid}
              ref={(n) => { pins.current[i] = n; }}
              className={`vmap-pin ${o.p.me ? "me" : ""} ${leader?.puuid === o.p.puuid && o.p.xp > 0 ? "lead" : ""}`}
              onClick={() => {
                setOpen(open === o.p.puuid ? undefined : o.p.puuid);
                if (open !== o.p.puuid) sceneRef.current?.focus(o.x, o.y);
              }}
              aria-label={`${o.p.name}, niveau ${o.p.level}`}
            >
              <span className="stem" />
              <span className="head">{o.p.avatar ? <img src={o.p.avatar} alt="" draggable={false} /> : <i>{o.p.name.slice(0, 1)}</i>}</span>
              <span className="name">{o.p.name}<em>Niv. {o.p.level}</em></span>
            </button>
          ))}
        </div>
        {ready && (
          <div className="vmap-tools">
            <button className="btn ghost small" onClick={() => sceneRef.current?.home()}>Vue d'ensemble</button>
            {placed.some((o) => o.p.me) && (
              <button className="btn ghost small" onClick={() => { const o = placed.find((q) => q.p.me)!; sceneRef.current?.focus(o.x, o.y); }}>Moi</button>
            )}
          </div>
        )}
        <div className="vmap-legend">
          <b>Collection de la villa</b>
          <span>{dex} champions</span>
          <span className="eggs">Secrets trouvés : {found.length} / {EGGS.length}</span>
          <div className="vmap-beacons">
            {milestones.map((m) => <i key={m.n} className={m.done ? "lit" : ""} title={m.label}>{m.n}</i>)}
          </div>
        </div>
      </div>
      {egg && (() => {
        const e = EGGS.find((x) => x.id === egg)!;
        return (
          <div className="vmap-card egg">
            <div className="row spread">
              <b>{e.title}</b>
              <button className="btn ghost small" onClick={() => setEgg(undefined)}>Fermer</button>
            </div>
            <p className="muted">{e.text}</p>
            <p className="eggs">Secret {found.indexOf(e.id) + 1} sur {EGGS.length}</p>
          </div>
        );
      })()}
      {openP && (
        <div className="vmap-card">
          <div className="row spread">
            <b>{openP.name}</b>
            <button className="btn ghost small" onClick={() => setOpen(undefined)}>Fermer</button>
          </div>
          <div className="vmap-stats">
            <span><b>{openP.level}</b> niveau</span>
            <span><b>{openP.xp}</b> XP</span>
            <span><b>{openP.cards}</b> cartes</span>
            <span><b>{openP.mvps}</b> MVP</span>
          </div>
          <p className="muted">
            {openP.level >= SUMMIT ? "Au sommet !" : `Encore ${xpForLevel(openP.level + 1) - openP.xp} XP avant le niveau ${openP.level + 1}, ${Math.max(0, XP_MAX - openP.xp)} XP avant le sommet.`}
            {openP.bestChamp && <> Meilleur champion : <b>{openP.bestChamp.name}</b> (niveau {openP.bestChamp.level}).</>}
          </p>
        </div>
      )}
    </div>
  );
}
