"use client";

/** The big moments: pentakill, end-of-game reveal, king's coronation, trophy ceremony, reactive crystal, live leaderboard. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dial, HexCore, reduceMotion, type CoreMode, type CoreTone } from "./hextech";
import { GoldText, HexFrame, champIcon, embers, loadingArt, sfx, sleep, splashArt, useFx } from "./fx";

/** Cancels an async sequence when the component re-runs or unmounts. */
function useRun(run: number, seq: (alive: () => boolean) => Promise<void> | void) {
  useEffect(() => {
    if (!run) return;
    let live = true;
    seq(() => live);
    return () => { live = false; };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
}

const center = (el: Element | null, root: Element | null) => {
  if (!el || !root) return { x: 0, y: 0 };
  const a = el.getBoundingClientRect(), b = root.getBoundingClientRect();
  return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
};

/** Artwork with a graceful fallback when Riot's CDN is unreachable. */
function Art({ src, className = "", alt = "" }: { src: string; className?: string; alt?: string }) {
  const [bad, setBad] = useState(false);
  return bad ? <div className={`art-fallback ${className}`} aria-hidden="true" /> : <img src={src} alt={alt} className={className} onError={() => setBad(true)} draggable={false} />;
}

/* ------------------------------------------------------------------ */
/* 1. Pentakill                                                         */
/* ------------------------------------------------------------------ */

export function PentaKill({ champ, champName, player, onClose }: { champ: string; champName: string; player: string; onClose: () => void }) {
  const { ref, fx } = useFx();
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState(0); // 0 charge, 1 impact, 2 title, 3 plaque, 4 leaving
  const [pips, setPips] = useState(0);
  const [core, setCore] = useState<CoreMode>("charge");

  useEffect(() => {
    let live = true;
    const go = async () => {
      sfx.charge();
      for (let i = 1; i <= 5; i++) {
        await sleep(150);
        if (!live) return;
        setPips(i);
        sfx.pip(i);
      }
      await sleep(250);
      if (!live) return;
      // Impact
      setCore("burst");
      setPhase(1);
      sfx.impact();
      const f = fx.current;
      if (f) {
        const c = { x: f.w / 2, y: f.h / 2 };
        f.ring({ ...c, max: Math.max(f.w, f.h) * 0.75, dur: 0.9, color: "rgba(150,245,255,1)", width: 10 });
        f.ring({ ...c, max: Math.max(f.w, f.h) * 0.5, dur: 1.2, color: "rgba(255,214,120,1)", width: 6 });
        f.rays({ ...c, dur: 3.2, len: Math.max(f.w, f.h) * 0.8, n: 18 });
        f.burst({ ...c, n: 90, speed: 18, color: "rgba(255,206,110,1)", life: 1.3, size: 12, gravity: 0.08 });
        f.burst({ ...c, n: 60, speed: 24, color: "rgba(120,240,255,1)", life: 0.9, size: 9, gravity: 0.02 });
        embers(f);
      }
      await sleep(320);
      if (!live) return;
      setPhase(2);
      for (let i = 0; i < 9; i++) setTimeout(() => live && sfx.slam(), reduceMotion() ? 0 : i * 65);
      await sleep(9 * 65 + 120);
      if (!live) return;
      const f2 = fx.current, t = center(title.current, root.current);
      if (f2 && title.current) {
        const w = title.current.getBoundingClientRect().width;
        for (let i = 0; i < 7; i++) f2.burst({ x: t.x - w / 2 + (w * i) / 6, y: t.y + 10, n: 14, speed: 9, color: "rgba(255,220,140,1)", life: 0.9, size: 8, angle: -Math.PI / 2, spread: 2.4 });
        f2.ring({ ...t, max: w * 0.7, dur: 0.7, color: "rgba(255,230,170,1)", width: 4 });
      }
      setPhase(3);
      await sleep(5200);
      if (!live) return;
      setPhase(4);
      await sleep(600);
      if (live) onClose();
    };
    go();
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (typeof document === "undefined") return null;
  return createPortal(
    <div ref={root} className={`penta p${phase}`} role="dialog" aria-label={`Pentakill de ${player} avec ${champName}`} onClick={onClose}>
      <div className="penta-dim" />
      <div className="penta-bars" />
      <div className="penta-band">
        <Art src={splashArt(champ)} className="penta-splash" />
        <Art src={splashArt(champ)} className="penta-splash ca ca-r" />
        <Art src={splashArt(champ)} className="penta-splash ca ca-c" />
        <div className="penta-grade" />
        <svg className="penta-edges" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="14" x2="100" y2="0" />
          <line x1="0" y1="100" x2="100" y2="86" />
        </svg>
        <div className="penta-sweep" />
      </div>
      <canvas ref={ref} className="fx-canvas" />
      <div className="penta-core"><HexCore size={220} mode={core} /></div>
      <div className="penta-pips" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < pips ? "on" : ""} />)}
      </div>
      <div className="penta-flash" />
      <div className="penta-title" ref={title}>
        {phase >= 2 && <GoldText text="PENTAKILL" slam step={0.065} />}
      </div>
      <div className="penta-plaque">
        <HexFrame draw={phase >= 3} />
        <b>{player}</b>
        <span>{champName} · 5 éliminations d&apos;affilée</span>
      </div>
      <div className="fx-hint">Touche pour fermer</div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* 2. End-of-game reveal                                                */
/* ------------------------------------------------------------------ */

export type RevealPlayer = { name: string; champ: string; champName: string; kda: string; mvp?: boolean; boulet?: boolean };

export function GameReveal({ players, win, gage, run }: { players: RevealPlayer[]; win: boolean; gage: string; run: number }) {
  const { ref, fx } = useFx();
  const stage = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(players.length);
  const [title, setTitle] = useState(true);
  const [mvp, setMvp] = useState(true);
  const [stamp, setStamp] = useState(true);
  const [showGage, setShowGage] = useState(true);

  useRun(run, async (alive) => {
    setFlipped(0); setTitle(false); setMvp(false); setStamp(false); setShowGage(false);
    await sleep(300);
    if (!alive()) return;
    setTitle(true);
    sfx.whoosh();
    await sleep(800);
    for (let i = 1; i <= players.length; i++) {
      if (!alive()) return;
      setFlipped(i);
      sfx.flip();
      await sleep(230);
    }
    await sleep(500);
    if (!alive()) return;
    setMvp(true);
    sfx.crown();
    const f = fx.current, m = center(stage.current?.querySelector(".rv-card.mvp") ?? null, stage.current);
    if (f) {
      f.rays({ ...m, dur: 3, len: 420, n: 16 });
      f.burst({ ...m, n: 70, speed: 11, life: 1.2, size: 10 });
      f.ring({ ...m, max: 220, dur: 0.8, color: "rgba(255,226,160,1)" });
    }
    await sleep(1300);
    if (!alive()) return;
    setStamp(true);
    sfx.stamp();
    const b = center(stage.current?.querySelector(".rv-card.boulet") ?? null, stage.current);
    f?.burst({ ...b, n: 26, speed: 7, life: 0.6, size: 9, color: "rgba(255,60,80,1)", gravity: 0.2 });
    await sleep(500);
    if (alive()) setShowGage(true);
  });

  const boulet = players.find((p) => p.boulet);
  return (
    <div ref={stage} className={`reveal-stage ${win ? "win" : "loss"}`}>
      <canvas ref={ref} className="fx-canvas" />
      <div className={`rv-title ${title ? "in" : ""}`}>
        <GoldText text={win ? "VICTOIRE" : "DÉFAITE"} tone={win ? "gold" : "blood"} key={`${run}-${title}`} />
      </div>
      <div className="rv-cards">
        {players.map((p, i) => (
          <div key={p.name} className={`rv-card ${i < flipped ? "flip" : ""} ${p.mvp ? "mvp" : ""} ${p.mvp && mvp ? "crowned" : ""} ${p.boulet ? "boulet" : ""} ${p.boulet && stamp ? "stamped" : ""}`}>
            <div className="rv-inner">
              <div className="rv-back"><HexCore size={70} /></div>
              <div className="rv-front">
                <Art src={loadingArt(p.champ)} className="rv-art" />
                <div className="rv-shade" />
                <div className="rv-sheen" />
                {p.mvp && <div className="rv-badge">MVP</div>}
                {p.boulet && (
                  <svg className="rv-stamp" viewBox="0 0 220 90" aria-label="Boulet">
                    <defs>
                      <filter id={`grunge-${i}`}>
                        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed={i + 3} result="n" />
                        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 1.7" result="m" />
                        <feComposite in="SourceGraphic" in2="m" operator="in" />
                      </filter>
                    </defs>
                    <g filter={`url(#grunge-${i})`}>
                      <rect x="8" y="8" width="204" height="74" rx="8" fill="none" stroke="#ff3b4f" strokeWidth="7" />
                      <text x="110" y="60" textAnchor="middle" fontFamily="Orbitron, sans-serif" fontWeight="900" fontSize="36" letterSpacing="4" fill="#ff3b4f">BOULET</text>
                    </g>
                  </svg>
                )}
                <div className="rv-info">
                  <b>{p.name}</b>
                  <span>{p.champName} · {p.kda}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className={`rv-gage ${showGage ? "in" : ""}`}>{boulet && <><b>{boulet.name}</b> {gage}</>}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. King's coronation                                                 */
/* ------------------------------------------------------------------ */

export function Coronation({ name, champ, kda, ddVersion, run }: { name: string; champ: string; kda: string; ddVersion: string; run: number }) {
  const { ref, fx } = useFx();
  const stage = useRef<HTMLDivElement>(null);
  const ava = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(3); // 0 idle, 1 vortex, 2 crown falling, 3 crowned

  useRun(run, async (alive) => {
    setStep(0);
    await sleep(150);
    if (!alive()) return;
    setStep(1);
    sfx.rise();
    const f = fx.current;
    const c = center(ava.current, stage.current);
    if (f) {
      let t = 0;
      f.emit(1.6, 0.016, (e) => {
        t += 0.016;
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * Math.PI * 2, R = 150 + Math.random() * 120 - t * 50;
          e.burst({ x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R * 0.8, n: 1, speed: 6 + t * 3, angle: a + Math.PI * 0.62, spread: 0.1, gravity: 0, drag: 0.97, life: 0.8, size: 6 + Math.random() * 5, color: Math.random() < 0.8 ? "rgba(255,206,110,1)" : "rgba(150,240,255,1)" });
        }
      });
    }
    await sleep(1400);
    if (!alive()) return;
    setStep(2);
    sfx.whoosh();
    await sleep(820);
    if (!alive()) return;
    setStep(3);
    sfx.crown();
    if (f) {
      f.ring({ ...c, max: 260, dur: 0.9, color: "rgba(255,226,160,1)", width: 8 });
      f.rays({ ...c, dur: 3.4, len: 380, n: 14 });
      f.burst({ x: c.x, y: c.y - 70, n: 60, speed: 9, life: 1.2, size: 9 });
    }
  });

  return (
    <div ref={stage} className={`king-stage s${step}`}>
      <Art src={splashArt(champ)} className="king-bg" />
      <canvas ref={ref} className="fx-canvas" />
      <div className="king-center">
        <div className="king-dial"><Dial size={230} /></div>
        <div className="king-ava" ref={ava}><Art src={champIcon(ddVersion, champ)} /></div>
        <svg className="king-crown" viewBox="0 0 160 100" aria-hidden="true">
          <defs>
            <linearGradient id="crownGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff6d6" />
              <stop offset=".35" stopColor="#f0cf7c" />
              <stop offset=".7" stopColor="#a8792a" />
              <stop offset="1" stopColor="#5e3f10" />
            </linearGradient>
            <linearGradient id="crownGlint" x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".5" stopColor="#fff" stopOpacity=".9" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
              <animateTransform attributeName="gradientTransform" type="translate" values="-1.2 0; 1.2 0; 1.2 0" dur="3s" repeatCount="indefinite" />
            </linearGradient>
            <radialGradient id="gemC"><stop offset="0" stopColor="#e9ffff" /><stop offset=".5" stopColor="#4ff0ff" /><stop offset="1" stopColor="#0a5d6e" /></radialGradient>
            <radialGradient id="gemV"><stop offset="0" stopColor="#f4e6ff" /><stop offset=".5" stopColor="#b07bff" /><stop offset="1" stopColor="#3d1a72" /></radialGradient>
          </defs>
          <path id="crownShape" d="M14 86 L8 30 L42 56 L60 18 L80 4 L100 18 L118 56 L152 30 L146 86 Z" fill="url(#crownGold)" stroke="#fff1c4" strokeWidth="1.5" />
          <path d="M14 86 L8 30 L42 56 L60 18 L80 4 L100 18 L118 56 L152 30 L146 86 Z" fill="url(#crownGlint)" style={{ mixBlendMode: "overlay" }} />
          <rect x="14" y="72" width="132" height="14" fill="#6e4a14" opacity=".55" />
          <path d="M20 79 H140" stroke="#ffe7a8" strokeWidth="1" strokeDasharray="2 5" />
          <circle cx="80" cy="56" r="10" fill="url(#gemC)" />
          <circle cx="44" cy="70" r="5.5" fill="url(#gemV)" />
          <circle cx="116" cy="70" r="5.5" fill="url(#gemV)" />
          <circle cx="8" cy="30" r="4" fill="#ffe7a8" />
          <circle cx="152" cy="30" r="4" fill="#ffe7a8" />
          <circle cx="80" cy="4" r="4.5" fill="#4ff0ff" />
        </svg>
      </div>
      <div className="king-caption">
        <GoldText text="ROI DE LA GAME" key={`${run}-${step === 3}`} />
        <span>{name} · KDA {kda} · impose un champion pour la prochaine game</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Trophy ceremony                                                   */
/* ------------------------------------------------------------------ */

export type Trophy = { label: string; winner: string; champ: string; votes: string };

export function Ceremony({ trophies, names, onClose }: { trophies: Trophy[]; names: string[]; onClose: () => void }) {
  const { ref, fx } = useFx();
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<"intro" | "roll" | "count" | "reveal">("intro");
  const [num, setNum] = useState("");
  const reel = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const T = trophies[i];
  const list = useRef<string[]>([]);

  const start = async () => {
    const me = ++run.current, alive = () => me === run.current;
    setPhase("roll");
    sfx.rise();
    // Reel: names spin fast, blur, then slow down on the winner.
    const pool = names.length ? names : [T.winner];
    const seq: string[] = [];
    for (let k = 0; k < 7; k++) seq.push(...[...pool].sort(() => Math.random() - 0.5));
    seq.push(T.winner);
    list.current = seq;
    setNum("");
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
    const el = reel.current;
    if (el) {
      const H = (el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 60, total = (seq.length - 1) * H, dur = reduceMotion() ? 0 : 3600;
      const t0 = performance.now();
      let lastIdx = 0;
      await new Promise<void>((done) => {
        const step = (t: number) => {
          if (!alive()) return done();
          const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 4), y = e * total;
          const speed = dur ? (4 * Math.pow(1 - k, 3) * total) / dur * 16 : 0;
          el.style.transform = `translateY(${-y}px)`;
          el.style.filter = `blur(${Math.min(7, speed * 0.12)}px)`;
          const idx = Math.floor(y / H);
          if (idx !== lastIdx) { lastIdx = idx; sfx.tick(); }
          if (k < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
    }
    if (!alive()) return;
    setPhase("count");
    for (const n of ["3", "2", "1"]) {
      setNum(n);
      sfx.count(n === "1");
      await sleep(850);
      if (!alive()) return;
    }
    setNum("");
    setPhase("reveal");
    sfx.impact();
    sfx.fanfare();
    const f = fx.current;
    if (f) {
      const c = { x: f.w / 2, y: f.h * 0.42 };
      f.ring({ ...c, max: Math.max(f.w, f.h) * 0.7, dur: 1, color: "rgba(255,226,160,1)", width: 10 });
      f.rays({ ...c, dur: 4.5, len: Math.max(f.w, f.h), n: 20 });
      f.shards({ x: f.w / 2, y: f.h * 0.55, n: 200, speed: 19 });
      setTimeout(() => f.shards({ x: f.w * 0.15, y: f.h, n: 70, speed: 20 }), reduceMotion() ? 0 : 350);
      setTimeout(() => f.shards({ x: f.w * 0.85, y: f.h, n: 70, speed: 20 }), reduceMotion() ? 0 : 500);
    }
  };
  const next = () => { run.current++; fx.current?.clear(); setPhase("intro"); setI((x) => (x + 1) % trophies.length); };
  useEffect(() => () => { run.current++; }, []);
  useLayoutEffect(() => { if (reel.current) { reel.current.style.transform = ""; reel.current.style.filter = ""; } }, [i]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={`cere ${phase}`} role="dialog" aria-label="Cérémonie des trophées">
      <Art src={splashArt(T.champ)} className="cere-bg" key={T.champ + i} />
      <div className="cere-beams" />
      <canvas ref={ref} className="fx-canvas" />
      <div className="cere-col">
        <div className="cere-kicker">Trophée {i + 1} / {trophies.length}</div>
        <div className="cere-label"><GoldText text={T.label} key={i} /></div>
        <div className="cere-trophy">
          <HexCore size={190} mode={phase === "roll" || phase === "count" ? "charge" : phase === "reveal" ? "burst" : "idle"} tone={phase === "reveal" ? "gold" : "cyan"} />
          <svg className="cere-pedestal" viewBox="0 0 200 70" aria-hidden="true">
            <defs><linearGradient id="ped" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe7a8" /><stop offset=".4" stopColor="#c09040" /><stop offset="1" stopColor="#4a3210" /></linearGradient></defs>
            <path d="M60 4 H140 L150 22 H50 Z" fill="url(#ped)" />
            <path d="M40 24 H160 L176 64 H24 Z" fill="url(#ped)" />
            <path d="M48 34 H152" stroke="#4ff0ff" strokeWidth="1.5" opacity=".8" />
          </svg>
          {num && <div className="cere-count" key={num}>{num}</div>}
        </div>
        <div className="cere-window" aria-live="polite">
          {phase === "reveal" ? (
            <div className="cere-winner" key="winner"><GoldText text={T.winner} slam step={0.05} /></div>
          ) : (
            <div className="cere-reel" ref={reel} key="reel">
              {(phase === "intro" ? ["?"] : list.current).map((n, k) => <div key={k}>{n}</div>)}
            </div>
          )}
        </div>
        <div className={`cere-votes ${phase === "reveal" ? "in" : ""}`}>{T.votes}</div>
        <div className="cere-actions">
          {phase === "intro" && <button className="btn" onClick={start}>Révéler</button>}
          {phase === "reveal" && <button className="btn" onClick={next}>{i < trophies.length - 1 ? "Trophée suivant" : "Recommencer"}</button>}
          <button className="btn ghost" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* 6. Reactive crystal                                                  */
/* ------------------------------------------------------------------ */

export type CrystalMood = "calm" | "sync" | "streak" | "lose";
const MOODS: Record<CrystalMood, { tone: CoreTone; energy: number; mode: CoreMode; label: string }> = {
  calm: { tone: "cyan", energy: 1, mode: "idle", label: "Calme : il respire lentement." },
  sync: { tone: "cyan", energy: 1.6, mode: "charge", label: "Synchro en cours : il s'emballe et crépite d'arcs électriques." },
  streak: { tone: "gold", energy: 1.4, mode: "idle", label: "Série de victoires : il passe à l'or et projette des braises." },
  lose: { tone: "red", energy: 0.4, mode: "idle", label: "Série de défaites : rouge sombre, il tourne au ralenti." },
};
export function ReactiveCrystal({ mood }: { mood: CrystalMood }) {
  const { ref, fx } = useFx();
  const M = MOODS[mood];
  useEffect(() => {
    const f = fx.current;
    if (!f) return;
    f.clear();
    if (mood === "streak") embers(f, "rgba(255,190,90,1)");
    if (mood === "sync") f.emit(60, 0.12, (e) => {
      const a = Math.random() * Math.PI * 2;
      e.burst({ x: e.w / 2 + Math.cos(a) * 90, y: e.h / 2 + Math.sin(a) * 70, n: 3, speed: 4, color: "rgba(150,245,255,1)", life: 0.5, size: 6, gravity: 0 });
    });
    if (mood === "lose") f.emit(60, 0.4, (e) => e.burst({ x: e.w / 2 + (Math.random() - 0.5) * 60, y: e.h / 2 + 40, n: 1, speed: 0.6, angle: Math.PI / 2, spread: 0.3, gravity: 0.02, life: 2, size: 5, color: "rgba(255,70,90,1)", stretch: false }));
  }, [mood, fx]);
  return (
    <div className={`crystal-stage ${mood}`}>
      <canvas ref={ref} className="fx-canvas" />
      <div className="crystal-dial"><Dial size={250} /></div>
      <HexCore size={210} tone={M.tone} energy={M.energy} mode={M.mode} />
      <p className="crystal-label">{M.label}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Live leaderboard                                                  */
/* ------------------------------------------------------------------ */

export type BoardRow = { id: string; name: string; points: number; img?: string };

export function LiveBoard({ rows: initial, run }: { rows: BoardRow[]; run: number }) {
  const [rows, setRows] = useState(() => initial.map((r) => ({ ...r })));
  const [shown, setShown] = useState<Record<string, number>>(() => Object.fromEntries(initial.map((r) => [r.id, r.points])));
  const [gain, setGain] = useState<Record<string, number>>({});
  const [up, setUp] = useState<Record<string, number>>({});
  const els = useRef(new Map<string, HTMLDivElement>());
  const first = useRef(new Map<string, number>());
  const { ref, fx } = useFx();
  const box = useRef<HTMLDivElement>(null);

  useRun(run, async (alive) => {
    const before = [...rows].sort((a, b) => b.points - a.points);
    const low = before.slice(2), hero = low[(Math.random() * low.length) | 0] ?? before[0];
    const g: Record<string, number> = {};
    for (const r of rows) g[r.id] = r.id === hero.id ? 14 + ((Math.random() * 8) | 0) : (Math.random() * 5) | 0;
    setGain(g);
    setUp({});
    const from = Object.fromEntries(rows.map((r) => [r.id, r.points])), t0 = performance.now(), dur = reduceMotion() ? 0 : 1100;
    await new Promise<void>((done) => {
      let ticks = 0;
      const step = (t: number) => {
        if (!alive()) return done();
        const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
        setShown(Object.fromEntries(rows.map((r) => [r.id, Math.round(from[r.id] + g[r.id] * e)])));
        if (++ticks % 4 === 0 && k < 1) sfx.tick();
        if (k < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    if (!alive()) return;
    first.current = new Map([...els.current].map(([id, el]) => [id, el.getBoundingClientRect().top]));
    const next = rows.map((r) => ({ ...r, points: r.points + g[r.id] }));
    const after = [...next].sort((a, b) => b.points - a.points);
    const moved: Record<string, number> = {};
    after.forEach((r, i) => { const d = before.findIndex((x) => x.id === r.id) - i; if (d > 0) moved[r.id] = d; });
    setRows(next);
    setUp(moved);
    if (Object.keys(moved).length) {
      sfx.whoosh();
      setTimeout(() => sfx.chest(), reduceMotion() ? 0 : 500);
    }
  });

  // FLIP: slide rows from their old place to the new one.
  useLayoutEffect(() => {
    if (!first.current.size) return;
    for (const [id, el] of els.current) {
      const old = first.current.get(id);
      if (old == null) continue;
      const dy = old - el.getBoundingClientRect().top;
      if (dy && !reduceMotion()) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 850, easing: "cubic-bezier(.2,.9,.2,1)" });
      if (dy > 0 && fx.current && box.current) {
        const c = center(el, box.current);
        setTimeout(() => fx.current?.burst({ x: c.x - 120, y: c.y, n: 30, speed: 6, life: 0.8, size: 8, angle: Math.PI, spread: 0.8 }), reduceMotion() ? 0 : 700);
      }
    }
    first.current = new Map();
  }, [rows, fx]);

  const sorted = [...rows].sort((a, b) => b.points - a.points);
  return (
    <div className="live-board" ref={box}>
      <canvas ref={ref} className="fx-canvas" />
      {sorted.map((r, i) => (
        <div key={r.id} ref={(el) => { if (el) els.current.set(r.id, el); }} className={`lb-live ${up[r.id] ? "up" : ""} ${i === 0 ? "first" : ""}`}>
          <div className="hexnum">{i + 1}</div>
          <div className="lb-live-ava">{r.img ? <Art src={r.img} /> : r.name[0]}</div>
          <div className="lb-live-name">{r.name}{up[r.id] ? <span className="lb-up">▲ {up[r.id]}</span> : null}</div>
          {gain[r.id] ? <span className="lb-gain" key={run}>+{gain[r.id]}</span> : null}
          <div className="lb-live-pts">{shown[r.id] ?? r.points}</div>
          <div className="lb-glint" />
        </div>
      ))}
    </div>
  );
}
