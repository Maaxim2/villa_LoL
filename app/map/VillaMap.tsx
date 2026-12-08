"use client";
/**
 * "La carte de la villa": every player's journey on one 2.5D relief map.
 * Each player walks the road from the villa to the summit as their Elo climbs;
 * the three beacons light up with the team's collection milestones.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BEACONS, bridge, REGIONS, routeAt, VILLA } from "./terrain";
import { EGGS } from "./landmarks";
import type { MapScene } from "./scene";
import { RankEmblem } from "../hextech";
import { ELO_BASE, ELO_SUMMIT, eloGain, eloToT, RANKS, rankOf } from "@/lib/elo";
import "./map.css";

export interface MapPlayer {
  puuid: string;
  name: string;
  avatar?: string;
  elo: number;
  cards: number;
  bestChamp?: { id: string; name: string; level: number };
  mvps: number;
  me?: boolean;
  /** Region id where the player stands, and the map events running for their next games. */
  region?: string;
  /** Map places already reached. */
  seen?: string[];
}

/** A place on the road: a champion met, or a place that sets the next game's mode. */
export interface MapSpotInfo { id: string; elo: number; kind: "champion" | "mode"; name: string; text: string; champ?: string; mode?: string; modeLabel?: string }

/** Where a place stands: beside the road at its Elo, alternating sides. */
function spotXY(elo: number, i: number) {
  const r = routeAt(eloToT(elo));
  const side = i % 2 ? -1 : 1;
  return { x: r.x + r.nx * 34 * side, y: r.y + r.ny * 34 * side };
}

/** Small glyph of a place, so each kind is told apart at a glance. */
function SpotGlyph({ s }: { s: MapSpotInfo }) {
  const k = s.kind === "champion" ? "champion" : s.mode ?? "mode";
  const paths: Record<string, React.ReactNode> = {
    champion: <><circle cx="8" cy="5.5" r="3" /><path d="M2.5 15c.6-3.6 2.8-5.6 5.5-5.6s4.9 2 5.5 5.6z" /></>,
    theme: <><rect x="4.5" y="4" width="7" height="9" rx="3" /><path d="M8 1v3M6 14h4" stroke="currentColor" strokeWidth="1.4" /></>,
    draft: <path d="M2 3l5 5-5 5M14 3l-5 5 5 5" fill="none" stroke="currentColor" strokeWidth="2" />,
    contracts: <><rect x="3" y="3" width="10" height="10" rx="1.5" /><circle cx="8" cy="11" r="2" fill="#7a1414" /></>,
    roulette: <><path d="M2 7h12v7H2z" /><path d="M2 7c0-3 2.5-4.5 6-4.5S14 4 14 7z" opacity=".7" /><path d="M8 8.5l1.5 2-1.5 2-1.5-2z" fill="#0e3a40" /></>,
  };
  return <svg className={`glyph ${k}`} viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>{paths[k] ?? paths.roulette}</svg>;
}
/** A region's capture rule: champions native to it, Elo range where the road crosses it (`to` excluded). */
export interface RegionInfo { name: string; bonus: number; from?: number; to?: number; champs: string[] }


const EGG_KEY = "villa:eggs";
const LIGHT_KEY = "villa:mapLight";
const SEEN_KEY = "villa:mapSeen";
const WALK_MS = 3200;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

export function VillaMap({ players, dex, milestones, night: themeNight, eggs, eggRewards, onEgg, spots = [], regions = {} }: {
  players: MapPlayer[];
  dex: number;
  milestones: { n: number; label: string; done: boolean }[];
  night: boolean;
  /** Secrets the current player already found (server side); undefined = nobody picked. */
  eggs?: string[];
  eggRewards?: { xp: number; buildAt: number; modeAt: number };
  /** Claims a secret's reward for the current player. */
  onEgg?: (id: string) => Promise<unknown>;
  spots?: readonly MapSpotInfo[];
  regions?: Record<string, RegionInfo>;
}) {
  // Day or night: follows the theme, unless the player picks one on the map.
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
  const sceneRef = useRef<MapScene | undefined>(undefined);
  const pins = useRef<(HTMLElement | null)[]>([]);
  const marks = useRef<(HTMLElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string>();
  const [info, setInfo] = useState<{ kind: "spot" | "region"; id: string }>();
  const [egg, setEgg] = useState<{ id: string; reward?: string }>();
  const [localFound, setLocalFound] = useState<string[]>([]);
  useEffect(() => { try { setLocalFound(JSON.parse(localStorage.getItem(EGG_KEY) || "[]")); } catch { /* private mode */ } }, []);
  const found = eggs ?? localFound;
  const R = eggRewards ?? { xp: 30, buildAt: 5, modeAt: EGGS.length };
  const down = useRef<{ x: number; y: number }>(undefined);
  const tapEgg = (cx: number, cy: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const id = sceneRef.current?.pick(cx - r.left, cy - r.top);
    if (!id) return;
    setOpen(undefined);
    setInfo(undefined);
    if (id.startsWith("spot:")) { setEgg(undefined); setInfo({ kind: "spot", id: id.slice(5) }); return; }
    if (found.includes(id)) { setEgg({ id, reward: "Déjà trouvé." }); return; }
    const n = found.length + 1;
    let reward: string;
    if (eggs && onEgg) {
      const bonus = n === R.modeAt ? " et un jeton « Choix du mode »" : n === R.buildAt ? " et un plan de stuff" : "";
      reward = `+${eloGain(R.xp)} Elo${bonus} !`;
      onEgg(id).catch(() => setEgg({ id, reward: "La récompense n'a pas pu être enregistrée." }));
    } else {
      reward = "Choisis qui tu es pour gagner la récompense.";
      const next = [...localFound, id];
      setLocalFound(next);
      try { localStorage.setItem(EGG_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    }
    setEgg({ id, reward });
  };

  // Where each player stands, fanned out when several share a spot.
  const placed = useMemo(() => {
    const sorted = [...players].sort((a, b) => a.elo - b.elo);
    const out: { p: MapPlayer; x: number; y: number; t: number; side: number }[] = [];
    let group: number[] = [];
    const flush = () => {
      group.forEach((idx, k) => {
        const o = out[idx];
        const r = routeAt(o.t);
        const side = (k - (group.length - 1) / 2) * 48;
        o.x = r.x + r.nx * side;
        o.y = r.y + r.ny * side;
        o.side = side;
      });
      group = [];
    };
    sorted.forEach((p, i) => {
      const t = eloToT(p.elo);
      const r = routeAt(t);
      out.push({ p, x: r.x, y: r.y, t, side: 0 });
      if (group.length && Math.abs(out[group[group.length - 1]].t - t) > 0.045) flush();
      group.push(i);
    });
    flush();
    return out;
  }, [players]);

  // Fixed things to label on the map
  const labels = useMemo(() => {
    const L: { key: string; x: number; y: number; up: number; text: string; sub?: string; kind: string; lit?: boolean }[] = [];
    L.push({ key: "La Villa", x: VILLA[0], y: VILLA[1], up: 0, text: "La Villa", kind: "place" });
    const pont = routeAt(bridge.t);
    L.push({ key: "Le Pont", x: pont.x, y: pont.y, up: 0, text: "Le Pont", kind: "place" });
    for (const r of REGIONS) L.push({ key: r.id, x: r.label?.[0] ?? r.x, y: r.label?.[1] ?? r.y, up: 60, text: r.name, kind: "region" });
    spots.forEach((sp, i) => {
      const p = spotXY(sp.elo, i);
      L.push({ key: `ev:${sp.id}`, x: p.x, y: p.y, up: sp.kind === "champion" ? 76 : 22, text: sp.kind === "champion" ? sp.champ ?? sp.name : sp.modeLabel ?? sp.name, sub: sp.name, kind: "event" });
    });
    // Rank milestones along the road (Bronze at 1000 Elo, Argent at 1200...).
    for (const rk of RANKS.slice(1)) {
      const r = routeAt(eloToT(rk.from));
      L.push({ key: `rk:${rk.id}`, x: r.x, y: r.y, up: 0, text: rk.name, sub: String(rk.from), kind: `rank rk-${rk.id}` });
    }
    milestones.slice(0, BEACONS.length).forEach((m, i) => {
      L.push({ key: `b${i}`, x: BEACONS[i][0], y: BEACONS[i][1], up: 30, text: `Phare des ${m.n}`, sub: m.label, kind: "beacon", lit: m.done });
    });
    return L;
  }, [milestones, spots]);

  useEffect(() => {
    let raf = 0, alive = true, visible = true;
    let sc: MapScene | undefined;
    const el = wrap.current!;
    (async () => {
      try {
        const { createMapScene } = await import("./scene");
        if (!alive) return;
        sc = createMapScene(canvas.current!, night, Math.min(1.5, window.devicePixelRatio || 1));
        sceneRef.current = sc;
        const r = el.getBoundingClientRect();
        sc.setSize(r.width, r.height);
        setReady(true);
        const loop = (time: number) => {
          raf = requestAnimationFrame(loop);
          if (!visible || document.hidden || !sc) return;
          const walking = walk.current.size > 0;
          if (!sc.render(time) && !layoutDirty.current && !walking) return;
          layoutDirty.current = false;
          const now = performance.now();
          placedRef.current.forEach((o, i) => {
            const pin = pins.current[i];
            if (!pin) return;
            let x = o.x, y = o.y;
            const w = walk.current.get(o.p.puuid);
            if (w) {
              const k = Math.min(1, Math.max(0, (now - w.start) / WALK_MS));
              const r = routeAt(w.from + (w.to - w.from) * ease(k));
              x = r.x + r.nx * o.side;
              y = r.y + r.ny * o.side;
              pin.classList.toggle("walking", k > 0 && k < 1);
              if (k >= 1) walk.current.delete(o.p.puuid);
            }
            const s = sc!.project(x, y, 0);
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
  const layoutDirty = useRef(true);
  useEffect(() => { layoutDirty.current = true; }, [placed, labels]);

  // Pins walk along the road when a player gains XP, also since your last visit.
  const walk = useRef(new Map<string, { from: number; to: number; start: number }>());
  const shownT = useRef(new Map<string, number>());
  const [gains, setGains] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!ready) return; // start walking once the map is on screen
    let seen: Record<string, number> = {};
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); } catch { /* private mode */ }
    const now = performance.now();
    const g: Record<string, number> = {};
    placed.forEach((o, i) => {
      const id = o.p.puuid;
      // Older visits stored XP: anything below the base Elo is read as XP.
      const prev = shownT.current.has(id) ? undefined : seen[id] != null && seen[id] < ELO_BASE ? ELO_BASE + eloGain(seen[id]) : seen[id];
      const from = shownT.current.get(id) ?? (prev != null ? eloToT(prev) : o.t);
      if (o.t > from + 0.0005) {
        walk.current.set(id, { from, to: o.t, start: now + 1600 + i * 400 });
        const before = prev ?? Math.round(ELO_BASE + from * (ELO_SUMMIT - ELO_BASE));
        if (o.p.elo > before) g[id] = o.p.elo - before;
      }
      shownT.current.set(id, o.t);
      seen[id] = o.p.elo;
    });
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* private mode */ }
    if (Object.keys(g).length) {
      setGains(g);
      const t = setTimeout(() => setGains({}), 9000);
      return () => clearTimeout(t);
    }
  }, [placed, ready]);

  useEffect(() => { sceneRef.current?.setNight(night); }, [night, ready]);
  useEffect(() => { sceneRef.current?.setBeacons(milestones.map((m) => m.done)); }, [milestones, ready]);
  const spotKey = spots.map((s) => `${s.id}:${s.champ ?? s.mode}`).join("|");
  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setSpots(spots.map((s, i) => ({ id: s.id, ...spotXY(s.elo, i), kind: s.kind, mode: s.mode, champ: s.champ })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotKey, ready]);

  const openP = placed.find((o) => o.p.puuid === open)?.p;
  const leader = [...players].sort((a, b) => b.elo - a.elo)[0];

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
              {l.kind.startsWith("rank") ? <><RankEmblem id={l.key.slice(3)} size={34} className="road-emblem" /><span className="lv"><b>{l.text}</b><small>{l.sub}</small></span></>
              : l.kind === "event" || (l.kind === "region" && regions[l.key]) ? (
                <button
                  className="tag"
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={() => {
                    const id = l.kind === "event" ? l.key.slice(3) : l.key;
                    setOpen(undefined);
                    setEgg(undefined);
                    setInfo(info?.id === id ? undefined : { kind: l.kind === "event" ? "spot" : "region", id });
                  }}
                >
                  {l.kind === "event" && (() => { const sp = spots.find((x) => `ev:${x.id}` === l.key); return sp ? <SpotGlyph s={sp} /> : null; })()}
                  <b>{l.text}</b>{l.sub && <small>{l.sub}</small>}
                </button>
              ) : (
                <span className="tag"><b>{l.text}</b>{l.sub && <small>{l.sub}</small>}</span>
              )}
            </div>
          ))}
          {placed.map((o, i) => (
            <button
              key={o.p.puuid}
              ref={(n) => { pins.current[i] = n; }}
              className={`vmap-pin ${o.p.me ? "me" : ""} ${leader?.puuid === o.p.puuid && o.p.elo > ELO_BASE ? "lead" : ""}`}
              onClick={() => {
                setInfo(undefined);
                setOpen(open === o.p.puuid ? undefined : o.p.puuid);
                if (open !== o.p.puuid) sceneRef.current?.focus(o.x, o.y);
              }}
              aria-label={`${o.p.name}, ${o.p.elo} Elo, ${rankOf(o.p.elo).label}`}
            >
              <span className="stem" />
              <span className="head">{o.p.avatar ? <img src={o.p.avatar} alt="" draggable={false} /> : <i>{o.p.name.slice(0, 1)}</i>}</span>
              <span className="name">{o.p.name}<em>{o.p.elo} Elo</em></span>
              {gains[o.p.puuid] ? <span className="gain">+{gains[o.p.puuid]} Elo</span> : null}
            </button>
          ))}
        </div>
        {ready && (
          <div className="vmap-tools">
            <button className="btn ghost small" onClick={toggleLight}>{night ? "Jour" : "Nuit"}</button>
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
          <span className="eggs-hint">+{eloGain(R.xp)} Elo par secret, un plan de stuff à {R.buildAt}, un choix du mode à {R.modeAt}</span>
          <div className="vmap-beacons">
            {milestones.map((m) => <i key={m.n} className={m.done ? "lit" : ""} title={m.label}>{m.n}</i>)}
          </div>
        </div>
      </div>
      {egg && (() => {
        const e = EGGS.find((x) => x.id === egg.id)!;
        return (
          <div className="vmap-card egg">
            <div className="row spread">
              <b>{e.title}</b>
              <button className="btn ghost small" onClick={() => setEgg(undefined)}>Fermer</button>
            </div>
            <p className="muted">{e.text}</p>
            {egg.reward && <p className="reward">{egg.reward}</p>}
            <p className="eggs">Secrets trouvés : {Math.max(found.length, found.includes(e.id) ? found.length : found.length + 1)} sur {EGGS.length}</p>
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
          {openP.region && regions[openP.region] && <p className="reward">En {regions[openP.region].name} : chances de capture ×{regions[openP.region].bonus} sur ses champions.</p>}
          {(() => {
            const next = spots.find((sp) => sp.elo > openP.elo && !openP.seen?.includes(sp.id));
            return next ? <p className="ev">Prochain lieu : <b>{next.kind === "champion" ? `${next.champ} (${next.name})` : next.name}</b> à {next.elo} Elo.</p> : null;
          })()}
        </div>
      )}
      {info?.kind === "spot" && (() => {
        const sp = spots.find((x) => x.id === info.id);
        if (!sp) return null;
        const past = players.filter((p) => p.seen?.includes(sp.id) || p.elo >= sp.elo);
        return (
          <div className={`vmap-card event ${sp.kind === "champion" ? "champion" : sp.mode}`}>
            <div className="row spread">
              <b><SpotGlyph s={sp} /> {sp.kind === "champion" ? sp.champ : sp.name}</b>
              <button className="btn ghost small" onClick={() => setInfo(undefined)}>Fermer</button>
            </div>
            <p className="muted">{sp.kind === "champion" ? `${sp.name}, ` : `${sp.modeLabel}, `}à {sp.elo} Elo. Se déclenche une fois pour chaque joueur qui l'atteint.</p>
            <p className="reward">{sp.text}</p>
            {past.length > 0 && <p className="muted">Déjà passé : {past.map((p) => p.name).join(", ")}.</p>}
          </div>
        );
      })()}
      {info?.kind === "region" && (() => {
        const r = regions[info.id];
        if (!r) return null;
        const here = players.filter((p) => p.region === info.id);
        return (
          <div className="vmap-card event">
            <div className="row spread">
              <b>{r.name}</b>
              <button className="btn ghost small" onClick={() => setInfo(undefined)}>Fermer</button>
            </div>
            <p className="muted">
              {r.from != null
                ? `La route la traverse ${r.to != null ? `de ${r.from} à ${r.to} Elo` : `à partir de ${r.from} Elo`}. Tant que tu y es, chaque kill ou assist sur un de ses champions a ${r.bonus} fois plus de chances de le capturer.`
                : "La route ne passe pas par ici : ses champions se capturent aux chances normales."}
            </p>
            {here.length > 0 && <p className="ev">Ici en ce moment : {here.map((p) => p.name).join(", ")}.</p>}
            <p className="champs">{r.champs.join(" · ")}</p>
          </div>
        );
      })()}
    </div>
  );
}
