"use client";
/**
 * Leaderboard as cinema strips: each player is a letterboxed shot of their champion, the champion cut out and
 * standing in front of its own blurred art, breaking out of the frame. On a sync a beam of light sweeps the
 * strips, points count up, and the rows slide to their new places; a player who climbs gets a gold light trace.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx } from "../fx";
import { RankEmblem, reduceMotion } from "../hextech";
import { holoArt, loadImage } from "./core";
import { loadCutout, type Cutout } from "./layers";

export type StripRow = { id: string; name: string; points: number; champ: string; champName?: string; /** Unit after the number ("Elo"). */ unit?: string; /** Rank id: its official emblem is shown beside the number. */ rank?: string };

const cache = new Map<string, Promise<Cutout | undefined>>();
const cutoutOf = (champ: string) => {
  if (!cache.has(champ)) cache.set(champ, loadImage(holoArt(champ)).then((img) => (img ? loadCutout(champ, img) : undefined)));
  return cache.get(champ)!;
};

function useCutouts(champs: string[]) {
  const [cuts, setCuts] = useState<Record<string, Cutout | null>>({});
  const key = champs.join();
  useEffect(() => {
    let alive = true;
    for (const c of new Set(champs)) cutoutOf(c).then((r) => alive && setCuts((m) => ({ ...m, [c]: r ?? null })));
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return cuts;
}

/** Soften the sides where the art's frame cut the champion off, so no straight edge shows. */
const fadeEdges = ({ edges: e }: Cutout) => [
  `linear-gradient(to top, transparent 0, #000 ${e.b ? 24 : 4}%)`,
  `linear-gradient(to right, ${e.l ? "transparent 0, #000 18%" : "#000 0"}, ${e.r ? "#000 82%, transparent 100%" : "#000 100%"})`,
  `linear-gradient(to bottom, transparent 0, #000 ${e.t ? 14 : 1}%)`,
].join(", ");

const two = (n: number) => String(n).padStart(2, "0");

/** Shows `rows`; when their points change, the beam sweeps, the points count up and the strips move to their new places. */
export function CinemaBoard({ rows: incoming }: { rows: StripRow[] }) {
  const [rows, setRows] = useState(() => incoming.map((r) => ({ ...r })));
  const [shown, setShown] = useState<Record<string, number>>(() => Object.fromEntries(incoming.map((r) => [r.id, r.points])));
  const [gain, setGain] = useState<Record<string, number>>({});
  const [up, setUp] = useState<Record<string, number>>({});
  const [sweep, setSweep] = useState(0);
  const els = useRef(new Map<string, HTMLDivElement>());
  const first = useRef(new Map<string, number>());
  const cuts = useCutouts(incoming.map((r) => r.champ));
  const sig = incoming.map((r) => `${r.id}:${r.points}`).join();

  useEffect(() => {
    const cur = new Map(rows.map((r) => [r.id, r]));
    // Players added or removed: show the new list as it is.
    if (incoming.length !== rows.length || incoming.some((r) => !cur.has(r.id))) {
      setRows(incoming.map((r) => ({ ...r })));
      setShown(Object.fromEntries(incoming.map((r) => [r.id, r.points])));
      return;
    }
    const g: Record<string, number> = Object.fromEntries(incoming.map((r) => [r.id, r.points - cur.get(r.id)!.points]));
    if (!Object.values(g).some((v) => v !== 0)) return;
    let alive = true;
    const rm = reduceMotion();
    const before = [...rows].sort((a, b) => b.points - a.points);
    setUp({});
    setGain({});
    setSweep((x) => x + 1);
    sfx.whoosh();
    // The beam crosses first, then the points count up, then the rows move.
    const t1 = setTimeout(() => {
      if (!alive) return;
      setGain(g);
      const from = Object.fromEntries(rows.map((r) => [r.id, r.points])), t0 = performance.now(), dur = rm ? 0 : 1300;
      let ticks = 0;
      const step = (t: number) => {
        if (!alive) return;
        const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
        setShown(Object.fromEntries(rows.map((r) => [r.id, Math.round(from[r.id] + g[r.id] * e)])));
        if (++ticks % 4 === 0 && k < 1) sfx.tick();
        if (k < 1) requestAnimationFrame(step);
        else {
          first.current = new Map([...els.current].map(([id, el]) => [id, el.getBoundingClientRect().top]));
          const next = incoming.map((r) => ({ ...r }));
          const after = [...next].sort((a, b) => b.points - a.points);
          const moved: Record<string, number> = {};
          after.forEach((r, i) => { const d = before.findIndex((x) => x.id === r.id) - i; if (d > 0) moved[r.id] = d; });
          setRows(next);
          setUp(moved);
          if (Object.keys(moved).length) setTimeout(() => alive && (after[0].id !== before[0].id ? sfx.crown() : sfx.chest()), rm ? 0 : 450);
        }
      };
      requestAnimationFrame(step);
    }, rm ? 0 : 700);
    return () => { alive = false; clearTimeout(t1); };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  // FLIP: each strip glides from its old place to its new one.
  useLayoutEffect(() => {
    if (!first.current.size) return;
    for (const [id, el] of els.current) {
      const old = first.current.get(id);
      if (old == null) continue;
      const dy = old - el.getBoundingClientRect().top;
      if (dy && !reduceMotion()) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 1100, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    first.current = new Map();
  }, [rows]);

  const info = new Map(incoming.map((r) => [r.id, r]));
  const sorted = [...rows].sort((a, b) => b.points - a.points).map((r) => ({ ...r, ...info.get(r.id), points: r.points }));
  return (
    <div className="cine-board">
      {sorted.map((r, i) => {
        const cut = cuts[r.champ];
        const sub = cut?.subject ?? { x: 0.5, y: 0.4 };
        return (
          <div key={r.id} ref={(el) => { if (el) els.current.set(r.id, el); }}
            className={`cb-strip ${i === 0 ? "lead" : ""} ${up[r.id] ? "up" : ""} ${cut ? "has-cut" : ""}`}
            style={{ ["--d" as string]: `${i * 0.09}s`, ["--z" as string]: String(i % 2) }}>
            <div className="cb-shot">
              <img className="cb-bg" src={holoArt(r.champ)} alt="" style={{ objectPosition: `${sub.x * 100}% ${sub.y * 100}%` }} />
              <div className="cb-shade" />
              {sweep > 0 && <div className="cb-beam" key={sweep} />}
              {up[r.id] ? <div className="cb-trace" key={`t${sweep}`} /> : null}
            </div>
            {cut && (
              <div className="cb-cut" style={{ aspectRatio: String(cut.aspect), ["--k" as string]: String(Math.min(1, 1.5 / cut.aspect)) }}>
                <img src={cut.url} alt="" style={{ WebkitMaskImage: fadeEdges(cut), maskImage: fadeEdges(cut) }} />
              </div>
            )}
            <div className="cb-rank">{two(i + 1)}</div>
            <div className="cb-who">
              <div className="cb-name">{r.name}</div>
              <div className="cb-champ">{r.champName ?? r.champ}{up[r.id] ? <span className="cb-up">+{up[r.id]} place{up[r.id] > 1 ? "s" : ""}</span> : null}</div>
            </div>
            <div className="cb-pts">
              {r.rank && <RankEmblem id={r.rank} size={i === 0 ? 58 : 46} className="cb-rank-emblem" />}
              {gain[r.id] ? <span className="cb-gain" key={sweep}>+{gain[r.id]}</span> : null}
              <b>{shown[r.id] ?? r.points}</b><small>{r.unit ?? "pts"}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}
