"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicState } from "@/lib/state";

type Tab = "lb" | "defis" | "bingo" | "games" | "admin";
type Send = (type: string, extra?: Record<string, unknown>) => Promise<PublicState | undefined>;
type Match = PublicState["matches"][number];

/* ---------------------------------------------------------------- */
/* Small helpers                                                     */
/* ---------------------------------------------------------------- */

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

const DD = "https://ddragon.leagueoflegends.com/cdn";
const icon = (v: string, c: string) => `${DD}/${v}/img/champion/${c}.png`;
const loading = (c: string) => `${DD}/img/champion/loading/${c}_0.jpg`;
const splash = (c: string) => `${DD}/img/champion/splash/${c}_0.jpg`;

const ago = (t?: number) => {
  if (!t) return "jamais";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return `il y a ${Math.round(s / 3600)} h`;
};
const reduceMotion = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------------------------------------------------------------- */
/* Hextech pieces                                                    */
/* ---------------------------------------------------------------- */

function HexBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const still = reduceMotion();
    let raf = 0;
    const t0 = performance.now();
    const draw = (t: number) => {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const s = 22, hw = Math.sqrt(3) * s;
      for (let row = -1; row * s * 1.5 < h + s; row++) {
        for (let col = -1; col * hw < w + hw; col++) {
          const cx = col * hw + (row % 2 ? hw / 2 : 0), cy = row * s * 1.5;
          const pulse = still ? 0.3 : (Math.sin((t - t0) / 1100 + cx / 70 + cy / 110) + 1) / 2;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i + Math.PI / 6;
            ctx.lineTo(cx + s * 0.92 * Math.cos(a), cy + s * 0.92 * Math.sin(a));
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(79,240,255,${0.04 + pulse * 0.14})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas className="hexbg" ref={ref} aria-hidden="true" />;
}

/** Glass card with a holographic sheen that follows the finger. */
function Holo({ className = "", children, style }: { className?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
    if (!reduceMotion()) el.style.transform = `perspective(700px) rotateY(${(x - 0.5) * 10}deg) rotateX(${(0.5 - y) * 10}deg)`;
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };
  return (
    <div ref={ref} className={`holo ${className}`} style={style} onPointerMove={move} onPointerLeave={leave} onPointerUp={leave}>
      {children}
    </div>
  );
}

const ICONS: Record<Tab, React.ReactNode> = {
  lb: <path d="M7 4h10v4a5 5 0 0 1-10 0zM4 5h3v2a3 3 0 0 1-3-2zM20 5h-3v2a3 3 0 0 0 3-2zM12 13v4M8 20h8" />,
  defis: <><path d="M12 2 20.5 7v10L12 22 3.5 17V7z" /><circle cx="12" cy="12" r="3.2" /></>,
  bingo: <><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4z" /><path d="m14 16.5 2 2 4-4" /></>,
  games: <path d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4" />,
  admin: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
};

const TABS: { id: Tab; label: string }[] = [
  { id: "lb", label: "Rang" },
  { id: "defis", label: "Défis" },
  { id: "bingo", label: "Bingo" },
  { id: "games", label: "Games" },
  { id: "admin", label: "Réglages" },
];

/* ---------------------------------------------------------------- */
/* App shell                                                         */
/* ---------------------------------------------------------------- */

export default function Home() {
  const [state, setState] = useState<PublicState>();
  const [tab, setTab] = useState<Tab>("lb");
  const [me, setMeState] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<Match>();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setMeState(ls.get("villa:me"));
    setReady(true);
    const t = ls.get("villa:tab") as Tab | undefined;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);

  const setMe = (v: string) => {
    setMeState(v);
    ls.set("villa:me", v);
  };
  const go = (t: Tab) => {
    setTab(t);
    ls.set("villa:tab", t);
    window.scrollTo({ top: 0 });
  };

  // Show the end-of-game screen once per new game you played in.
  const checkNewGame = useCallback(
    (s: PublicState) => {
      const latest = s.matches[0];
      if (!latest || !me) return;
      const seen = ls.get("villa:seen");
      ls.set("villa:seen", latest.id);
      if (!seen || seen === latest.id) return;
      if (latest.tracked.some((t) => t.puuid === me)) setReveal(latest);
    },
    [me],
  );

  const load = useCallback(async () => {
    const r = await fetch(`/api/state${me ? `?me=${me}` : ""}`, { cache: "no-store" });
    if (!r.ok) return;
    const s: PublicState = await r.json();
    setState(s);
    checkNewGame(s);
  }, [me, checkNewGame]);

  useEffect(() => {
    if (!ready) return;
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load, ready]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(undefined), 4000);
    return () => clearTimeout(id);
  }, [msg]);

  const send: Send = async (type, extra = {}) => {
    setBusy(true);
    try {
      const r = await fetch("/api/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, me, password: ls.get("villa:admin"), ...extra }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, text: j.error ?? "Erreur" });
        return undefined;
      }
      setState(j);
      checkNewGame(j);
      return j as PublicState;
    } catch {
      setMsg({ ok: false, text: "Pas de réseau. Réessaie dans un instant." });
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const ctx = state && { state, me, send, busy, setMsg };

  return (
    <>
      <HexBackground />
      <div className="app">
        <header className="top">
          <div className="brand"><i />VILLA LOL</div>
          {state && state.players.length > 0 && (
            <select className="me" value={me ?? ""} onChange={(e) => setMe(e.target.value)} aria-label="Qui es-tu ?">
              <option value="">Qui es-tu ?</option>
              {state.players.map((p) => (
                <option key={p.puuid} value={p.puuid}>{p.gameName}</option>
              ))}
            </select>
          )}
        </header>

        {!ctx && <p className="muted" style={{ paddingTop: 40, textAlign: "center" }}>Chargement des cristaux…</p>}

        {ctx && (
          <>
            {ctx.state.lastSyncError && <div className="err">⚠ {ctx.state.lastSyncError}</div>}
            {ctx.state.players.length === 0 && tab !== "admin" && (
              <Holo className="gold">
                <h3>Bienvenue à la villa</h3>
                <p className="muted">Ajoute la clé Riot et les 5 invocateurs dans les réglages pour lancer le week-end.</p>
                <button className="btn gold" onClick={() => go("admin")}>Aller aux réglages</button>
              </Holo>
            )}
            {tab === "lb" && <Leaderboard {...ctx} />}
            {tab === "defis" && <Defis {...ctx} />}
            {tab === "bingo" && <Bingo {...ctx} />}
            {tab === "games" && <Games {...ctx} />}
            {tab === "admin" && <Admin {...ctx} />}
          </>
        )}

        {msg && <div className={`toast ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</div>}
      </div>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[t.id]}
            </svg>
            {t.label}
          </button>
        ))}
      </nav>

      {reveal && state && <Reveal match={reveal} state={state} me={me} onClose={() => setReveal(undefined)} />}
    </>
  );
}

interface Ctx {
  state: PublicState;
  me?: string;
  send: Send;
  busy: boolean;
  setMsg: (m: { ok: boolean; text: string }) => void;
}

const name = (s: PublicState, puuid?: string) => s.players.find((p) => p.puuid === puuid)?.gameName ?? "?";

/* ---------------------------------------------------------------- */
/* End-of-game reveal                                                */
/* ---------------------------------------------------------------- */

function Reveal({ match, state, me, onClose }: { match: Match; state: PublicState; me?: string; onClose: () => void }) {
  const mine = match.tracked.find((t) => t.puuid === me) ?? match.tracked[0];
  return (
    <div className="reveal" role="dialog" aria-modal="true" aria-label="Résultat de la game" onClick={onClose}>
      <div
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, backgroundImage: `url(${splash(mine.champion)})`, backgroundSize: "cover", backgroundPosition: "center 20%", opacity: 0.22, maskImage: "linear-gradient(180deg,#000 10%,transparent 70%)", WebkitMaskImage: "linear-gradient(180deg,#000 10%,transparent 70%)" }}
      />
      <div className="burst" />
      <div className="panel" onClick={(e) => e.stopPropagation()}>
        <div className="muted">{name(state, mine.puuid)} · {mine.champion} · <span className="kda">{mine.k}/{mine.d}/{mine.a}</span></div>
        <div className={`verdict ${mine.win ? "v" : "d"}`}>{mine.win ? "VICTOIRE" : "DÉFAITE"}</div>
        {match.mvp && (
          <Holo className="gold">
            <div className="muted">MVP de la game</div>
            <div style={{ fontFamily: "var(--f-title)", fontWeight: 900, fontSize: 22, color: "var(--gold-hi)" }}>{name(state, match.mvp)}</div>
          </Holo>
        )}
        {(match.notes.length > 0 || match.boulet) && (
          <Holo className="notes">
            {match.notes.map((n, i) => <div className="feed-note" key={i}>{n}</div>)}
            {match.boulet && (
              <div className="gage">Gage pour <b>{name(state, match.boulet)}</b> : {match.gage}</div>
            )}
          </Holo>
        )}
        <button className="btn" onClick={onClose}>Continuer</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Leaderboard                                                       */
/* ---------------------------------------------------------------- */

function Leaderboard({ state, send, busy }: Ctx) {
  const lb = state.leaderboard;
  const podium = [lb[1], lb[0], lb[2]].filter(Boolean);
  return (
    <>
      <div className="row spread" style={{ marginTop: 8 }}>
        <span className="muted">Synchro des games : {ago(state.lastSync)}</span>
        <button className="btn ghost" disabled={busy} onClick={() => send("sync")}>{busy ? "…" : "Synchro"}</button>
      </div>

      {lb.length > 0 && (
        <>
          <h2>Podium</h2>
          <div className="podium">
            {podium.map((p) => {
              const first = p === lb[0];
              return (
                <Holo key={p.puuid} className={`pod ${first ? "first gold" : ""}`}>
                  {p.lastChampion && <div className="portrait" style={{ backgroundImage: `url(${loading(p.lastChampion)})` }} />}
                  <div className="hexnum">{lb.indexOf(p) + 1}</div>
                  <b>{p.name}</b>
                  <div className="score">{p.points}</div>
                  <div className="sub">{p.wins}V · {p.mvps} MVP</div>
                </Holo>
              );
            })}
          </div>
        </>
      )}

      {lb.length > 0 && (
        <>
          <h2>Classement</h2>
          <Holo>
            {lb.map((p, i) => (
              <div className="lb-row" key={p.puuid}>
                <div className="hexnum">{i + 1}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 17 }}>{p.name}</div>
                  <div className="chips">
                    <span className="chip">{p.wins}/{p.games} victoires</span>
                    <span className="chip">{p.mvps} MVP</span>
                    <span className="chip">{p.boulets} boulet</span>
                    <span className="chip">bingo {p.bingo.count}/16</span>
                  </div>
                </div>
                <div className="pts">{p.points}</div>
              </div>
            ))}
          </Holo>
        </>
      )}

      <h2>Derniers points</h2>
      <Holo>
        {state.ledger.length === 0 && <p className="muted" style={{ margin: 0 }}>Les points apparaîtront après vos premières games.</p>}
        {state.ledger.slice(0, 15).map((e, i) => (
          <div key={i} className="ledger-row">
            <span><b>{name(state, e.puuid)}</b> <span className="muted">{e.label}</span></span>
            <span className="plus">+{e.points}</span>
          </div>
        ))}
      </Holo>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Challenges                                                        */
/* ---------------------------------------------------------------- */

function Chest({ state, me, send, busy }: Ctx) {
  const mine = state.players.find((p) => p.puuid === me);
  const [rolling, setRolling] = useState(false);
  const [shown, setShown] = useState<string>();
  const current = rolling ? shown : mine?.roulette?.key;

  const open = async () => {
    if (!mine || rolling || busy) return;
    setRolling(true);
    const pool = state.champions.length ? state.champions : ["Ahri", "Jinx", "Ekko", "Vi", "Jayce", "Viktor"];
    let stop = false;
    let n = 0;
    const tick = () => {
      if (stop) return;
      setShown(pool[Math.floor(Math.random() * pool.length)]);
      n++;
      setTimeout(tick, Math.min(260, 45 + n * 6));
    };
    if (!reduceMotion()) tick();
    const [res] = await Promise.all([send("roulette"), new Promise((r) => setTimeout(r, reduceMotion() ? 0 : 1800))]);
    stop = true;
    setShown(res?.players.find((p) => p.puuid === me)?.roulette?.key);
    setRolling(false);
  };

  return (
    <Holo className="crafting">
      <h3>Coffre hextech</h3>
      <p className="muted" style={{ margin: 0 }}>
        Un champion au hasard pour ta prochaine game. Joué = +{state.points.roulettePlayed}, gagné avec = +{state.points.rouletteWin} en plus.
      </p>
      <button className={`chest ${rolling ? "rolling" : current ? "locked" : ""}`} onClick={open} disabled={!mine} aria-label={current ? `Relancer le coffre (actuel : ${current})` : "Ouvrir le coffre"}>
        <div className="ring" />
        <div className="ring r2" />
        <div className="core" />
        {current && <div className="portrait" style={{ backgroundImage: `url(${icon(state.ddVersion, current)})` }} />}
      </button>
      <div className={`champ-name ${current && !rolling ? "lock" : ""}`}>{current ?? "???"}</div>
      <div className="muted">{!mine ? "Choisis qui tu es en haut pour ouvrir ton coffre." : current ? "Touche le coffre pour relancer." : "Touche le coffre pour l'ouvrir."}</div>
      {state.players.some((p) => p.roulette && p.puuid !== me) && (
        <div className="chips" style={{ justifyContent: "center" }}>
          {state.players.filter((p) => p.roulette && p.puuid !== me).map((p) => (
            <span className="chip" key={p.puuid}>{p.gameName} : {p.roulette!.key}</span>
          ))}
        </div>
      )}
    </Holo>
  );
}

function Defis(ctx: Ctx) {
  const { state, me, send, busy } = ctx;
  const mine = state.players.find((p) => p.puuid === me);
  const [shown, setShown] = useState(false);
  const [cat, setCat] = useState("");
  const [theme, setTheme] = useState("");
  const B = state.config.boss;
  const boss: [string, number, number][] = [
    ["Victoires", state.boss.wins, B.wins],
    ["Barons", state.boss.barons, B.barons],
    ["Dragons", state.boss.dragons, B.dragons],
    ["Kills", state.boss.kills, B.kills],
    ["Pentakills", state.boss.pentas, B.pentas],
  ];
  const P = state.points;

  return (
    <>
      <h2>Boss du week-end</h2>
      <Holo>
        <p className="muted" style={{ marginTop: 0 }}>Objectifs collectifs, toutes vos games confondues.</p>
        <div className="stack">
          {boss.map(([label, v, max]) => (
            <div key={label}>
              <div className="row spread"><span>{label}</span><span className="muted" style={{ fontVariantNumeric: "tabular-nums" }}>{v} / {max}{v >= max ? " ✓" : ""}</span></div>
              <div className="bar"><div style={{ width: `${Math.min(100, (v / Math.max(1, max)) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      </Holo>

      {!mine && <div className="err">Choisis qui tu es en haut à droite pour tes défis perso.</div>}

      <h2>Roulette</h2>
      <Chest {...ctx} />

      <h2>Contrat secret</h2>
      <Holo>
        <p className="muted" style={{ marginTop: 0 }}>Un objectif caché pour ta prochaine game, révélé à tous à la fin. Réussi = +{P.contract}.</p>
        {mine?.contract ? (
          <>
            <div className={`secret ${shown ? "shown" : ""}`} onClick={() => setShown(!shown)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setShown(!shown)}>
              <span>{mine.contract.label}</span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>Touche pour révéler ou cacher. Ne montre pas ton écran.</p>
          </>
        ) : (
          <button className="btn" disabled={!mine || busy} onClick={() => send("contract")}>Piocher un contrat</button>
        )}
        {state.players.some((p) => p.hasContract && p.puuid !== me) && (
          <div className="chips" style={{ marginTop: 10 }}>
            {state.players.filter((p) => p.hasContract && p.puuid !== me).map((p) => (
              <span className="chip" key={p.puuid}>{p.gameName} a un contrat</span>
            ))}
          </div>
        )}
      </Holo>

      <h2>Pari de la prochaine game</h2>
      <Holo>
        {state.bet ? (
          <>
            <h3>{state.bet.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>Bon pronostic = +{P.bet}. Résolu à la prochaine game jouée à 2 ou plus.</p>
            <div className="row wrap">
              {state.players.map((p) => (
                <button
                  key={p.puuid}
                  className={`chip-btn ${state.bet!.predictions[me ?? ""] === p.puuid ? "on" : ""}`}
                  disabled={!mine || busy}
                  onClick={() => send("predict", { target: p.puuid })}
                >
                  {p.gameName}
                </button>
              ))}
            </div>
            <p className="muted">Ont voté : {Object.keys(state.bet.predictions).map((v) => name(state, v)).join(", ") || "personne"}</p>
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelBet")}>Annuler le pari</button>
          </>
        ) : (
          <div className="row">
            <select className="field" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Type de pari">
              <option value="">Au hasard</option>
              {state.betCategories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <button className="btn" disabled={busy} onClick={() => send("newBet", { category: cat })}>Lancer</button>
          </div>
        )}
      </Holo>

      <h2>Thème de la prochaine game</h2>
      <Holo>
        {state.theme ? (
          <>
            <h3>{state.theme.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>Tous les joueurs de la villa dans la game doivent respecter le thème. Réussi = +{P.theme} chacun.</p>
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelTheme")}>Annuler le thème</button>
          </>
        ) : (
          <div className="row">
            <select className="field" value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Thème">
              <option value="">Au hasard</option>
              {state.themes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <button className="btn" disabled={busy} onClick={() => send("theme", { key: theme })}>Imposer</button>
          </div>
        )}
      </Holo>

      <h2>MVP et Boulet</h2>
      <Holo>
        <p className="muted" style={{ margin: 0 }}>
          Calculés à chaque game jouée à 2 ou plus (KDA, part des dégâts, vision, victoire). Le MVP prend +{P.mvp}, le Boulet
          reçoit un gage à faire à la villa. Victoire = +{P.win}, quadra = +{P.quadra}, penta = +{P.penta}.
        </p>
      </Holo>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Bingo                                                             */
/* ---------------------------------------------------------------- */

function Bingo({ state, me }: Ctx) {
  const [who, setWho] = useState(me);
  useEffect(() => setWho((w) => w ?? me ?? state.players[0]?.puuid), [me, state.players]);
  const p = state.players.find((x) => x.puuid === who);
  const P = state.points;
  return (
    <>
      <h2>Bingo</h2>
      <p className="muted" style={{ marginTop: -4 }}>
        Les cases se cochent toutes seules après chaque game. Case +{P.bingoCell}, ligne +{P.bingoLine}, carton plein +{P.bingoFull}.
      </p>
      <select className="field" value={who ?? ""} onChange={(e) => setWho(e.target.value)} style={{ marginBottom: 12 }} aria-label="Grille de">
        {state.players.map((x) => <option key={x.puuid} value={x.puuid}>{x.gameName}</option>)}
      </select>
      {p && (
        <Holo>
          <div className="grid4">
            {p.bingo.map((c) => (
              <div key={c.key} className={`cell ${c.done ? "done" : ""}`}>{c.label}</div>
            ))}
          </div>
          <div className="row spread" style={{ marginTop: 12 }}>
            <span className="muted">{p.bingoScore.count}/16 cases · {p.bingoScore.lines} ligne(s)</span>
            <span className="pts">{p.bingoScore.points} pts</span>
          </div>
        </Holo>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Games                                                             */
/* ---------------------------------------------------------------- */

function Games({ state }: Ctx) {
  return (
    <>
      <h2>Games du week-end</h2>
      {state.matches.length === 0 && <Holo><span className="muted">Aucune game depuis le début du week-end.</span></Holo>}
      <div className="stack">
        {state.matches.map((m) => (
          <Holo key={m.id}>
            <div className="row spread">
              <b style={{ letterSpacing: ".08em", textTransform: "uppercase", color: "var(--gold)" }}>{m.mode === "CLASSIC" ? "Faille" : m.mode}</b>
              <span className="muted">
                {new Date(m.start).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {Math.round(m.duration / 60)} min
              </span>
            </div>
            {m.tracked.map((t) => (
              <div key={t.puuid} className="row" style={{ marginTop: 10 }}>
                <img className="champ-img" src={icon(state.ddVersion, t.champion)} alt="" />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{name(state, t.puuid)}</b> <span className="muted">{t.champion}</span>
                  {m.mvp === t.puuid && <span className="chip" style={{ marginLeft: 6, color: "var(--gold-hi)", borderColor: "var(--gold)" }}>MVP</span>}
                  {m.boulet === t.puuid && <span className="chip" style={{ marginLeft: 6, color: "var(--chem)", borderColor: "var(--chem)" }}>Boulet</span>}
                </span>
                <span className={`kda ${t.win ? "win" : "lose"}`}>{t.k}/{t.d}/{t.a}</span>
              </div>
            ))}
            {m.notes.length > 0 && <div style={{ marginTop: 10 }}>{m.notes.map((n, i) => <div className="feed-note" key={i}>{n}</div>)}</div>}
            {m.boulet && <div className="gage">Gage pour <b>{name(state, m.boulet)}</b> : {m.gage}</div>}
          </Holo>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Settings                                                          */
/* ---------------------------------------------------------------- */

function Admin({ state, send, busy, setMsg }: Ctx) {
  const [key, setKey] = useState("");
  const [riotId, setRiotId] = useState("");
  const [pwd, setPwd] = useState(ls.get("villa:admin") ?? "");
  const [confirming, setConfirming] = useState<string>();
  const toLocal = (t: number) => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [start, setStart] = useState(toLocal(state.config.startTime));
  const c = state.config;
  const keyAge = c.keyUpdatedAt ? (Date.now() - c.keyUpdatedAt) / 3600_000 : undefined;

  return (
    <>
      <h2>Réglages</h2>
      <div className="stack">
        {!c.persistent && (
          <div className="err">
            Pas de base de données branchée : les données ne sont pas sauvegardées durablement. Sur Vercel, ajoute l&apos;intégration « Upstash for Redis » (voir le README).
          </div>
        )}

        {c.adminProtected && (
          <Holo>
            <h3>Mot de passe admin</h3>
            <div className="row">
              <input id="admin-pwd" className="field" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} aria-label="Mot de passe admin" />
              <button className="btn" onClick={() => { ls.set("villa:admin", pwd); setMsg({ ok: true, text: "Enregistré sur ce téléphone" }); }}>OK</button>
            </div>
          </Holo>
        )}

        <Holo>
          <h3>Clé API Riot</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            {c.hasKey
              ? c.keyFromEnv
                ? "Clé fournie par la configuration du serveur."
                : `Clé ajoutée ${ago(c.keyUpdatedAt)}.${keyAge !== undefined && keyAge > 20 ? " Elle expire bientôt (24 h)." : ""}`
              : "Aucune clé pour l'instant."}{" "}
            Une clé de dev expire au bout de 24 h : régénère-la sur{" "}
            <a href="https://developer.riotgames.com" target="_blank" rel="noreferrer">developer.riotgames.com</a> et colle-la ici.
          </p>
          <div className="row">
            <input id="riot-key" className="field" placeholder="RGAPI-…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Clé API Riot" />
            <button className="btn gold" disabled={busy || !key} onClick={async () => { if (await send("setKey", { key })) { setKey(""); setMsg({ ok: true, text: "Clé enregistrée" }); } }}>OK</button>
          </div>
        </Holo>

        <Holo>
          <h3>Invocateurs ({state.players.length}/5)</h3>
          {state.players.map((p) => (
            <div key={p.puuid} className="row spread" style={{ padding: "6px 0" }}>
              <span>{p.gameName}<span className="muted">#{p.tagLine}</span></span>
              {confirming === p.puuid ? (
                <span className="row">
                  <button className="btn gold" disabled={busy} onClick={() => { setConfirming(undefined); send("removePlayer", { puuid: p.puuid }); }}>Confirmer</button>
                  <button className="btn ghost" onClick={() => setConfirming(undefined)}>Non</button>
                </span>
              ) : (
                <button className="btn ghost" disabled={busy} onClick={() => setConfirming(p.puuid)}>Retirer</button>
              )}
            </div>
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <input id="riot-id" className="field" placeholder="Pseudo#EUW" value={riotId} onChange={(e) => setRiotId(e.target.value)} aria-label="Riot ID" />
            <button className="btn gold" disabled={busy || !riotId} onClick={async () => { if (await send("addPlayer", { riotId })) { setRiotId(""); setMsg({ ok: true, text: "Invocateur ajouté" }); } }}>Ajouter</button>
          </div>
        </Holo>

        <Holo>
          <h3>Serveur et début du week-end</h3>
          <label className="muted" htmlFor="region">Région Riot</label>
          <select id="region" className="field" value={c.regional} onChange={(e) => send("setConfig", { regional: e.target.value })}>
            <option value="europe">Europe (EUW, EUNE, TR, RU)</option>
            <option value="americas">Amériques (NA, BR, LAN, LAS)</option>
            <option value="asia">Asie (KR, JP)</option>
            <option value="sea">SEA / Océanie</option>
          </select>
          <label className="muted" htmlFor="start" style={{ display: "block", marginTop: 10 }}>Seules les games après cette date comptent</label>
          <div className="row">
            <input id="start" className="field" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            <button className="btn" disabled={busy} onClick={() => send("setConfig", { startTime: new Date(start).getTime() })}>OK</button>
          </div>
        </Holo>

        <Holo>
          <h3>Bingo</h3>
          {confirming === "bingo" ? (
            <div className="row wrap">
              <span className="muted">Les cases cochées seront perdues.</span>
              <button className="btn gold" disabled={busy} onClick={() => { setConfirming(undefined); send("newBingo"); }}>Confirmer</button>
              <button className="btn ghost" onClick={() => setConfirming(undefined)}>Annuler</button>
            </div>
          ) : (
            <button className="btn ghost" disabled={busy} onClick={() => setConfirming("bingo")}>Redistribuer les grilles</button>
          )}
        </Holo>
      </div>

      <p className="legal">
        Villa LoL n&apos;est pas approuvé par Riot Games et ne reflète pas l&apos;opinion de Riot Games ni de quiconque officiellement
        impliqué dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des
        marques commerciales ou déposées de Riot Games, Inc.
      </p>
    </>
  );
}
