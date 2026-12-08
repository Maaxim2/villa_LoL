"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { Ceremony } from "./fx-scenes";
import type { PublicState } from "@/lib/state";
import { HexDateTime, HexSelect } from "./controls";
import { CircuitBackground, useTheme } from "./theme";
import { Dial, Halo, HexCore, HexLoader, Icon, MiniCore, reduceMotion, type CoreMood, type IconName } from "./hextech";

type Tab = "lb" | "monde" | "defis" | "cartes" | "bingo" | "games" | "admin";
type Send = (type: string, extra?: Record<string, unknown>) => Promise<PublicState | undefined>;
type Match = PublicState["matches"][number];

// Cinematics (three.js), loaded only when needed. No sound in the app for now.
const CinemaPentakill = dynamic(() => import("./holo/cinema").then((m) => m.CinemaPentakill), { ssr: false });
const CinemaReveal = dynamic(() => import("./holo/poster").then((m) => m.CinemaReveal), { ssr: false });
const CinemaCoronation = dynamic(() => import("./holo/crowncine").then((m) => m.CinemaCoronation), { ssr: false });
const CinemaCeremony = dynamic(() => import("./holo/oscars").then((m) => m.CinemaCeremony), { ssr: false });
const VillaMap = dynamic(() => import("./map/VillaMap").then((m) => m.VillaMap), { ssr: false });
const CinemaBoard = dynamic(() => import("./holo/strips").then((m) => m.CinemaBoard), { ssr: false });
const webglOk = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };
const champLabel = (s: PublicState, id: string) => s.champList.find((c) => c.id === id)?.name ?? id;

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
const profileIcon = (v: string, id: number) => `${DD}/${v}/img/profileicon/${id}.png`;
/** Summoner icon, or the last champion played as a fallback. */
const avatar = (s: { ddVersion: string }, p: { profileIcon?: number; lastChampion?: string }) =>
  p.profileIcon != null ? profileIcon(s.ddVersion, p.profileIcon) : p.lastChampion ? loading(p.lastChampion) : undefined;
const splash = (c: string) => `${DD}/img/champion/splash/${c}_0.jpg`;

const ago = (t?: number) => {
  if (!t) return "jamais";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return `il y a ${Math.round(s / 3600)} h`;
};

/* ---------------------------------------------------------------- */
/* Hextech pieces                                                    */
/* ---------------------------------------------------------------- */

/** Glass card with a holographic sheen that follows the finger. */
function Holo({ className = "", children, style, tilt = false }: { className?: string; children: React.ReactNode; style?: React.CSSProperties; tilt?: boolean }) {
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
    <div
      ref={ref}
      className={`holo ${tilt ? "tilt" : "static"} ${className}`}
      style={style}
      onPointerMove={tilt ? move : undefined}
      onPointerLeave={tilt ? leave : undefined}
      onPointerUp={tilt ? leave : undefined}
    >
      {children}
    </div>
  );
}

const ICONS: Record<Tab, IconName> = { lb: "rank", monde: "map", defis: "challenge", cartes: "scroll", bingo: "bingo", games: "games", admin: "settings" };

const TABS: { id: Tab; label: string; long: string; hint: string }[] = [
  { id: "monde", label: "Monde", long: "La carte", hint: "La progression de toute la villa" },
  { id: "lb", label: "Rang", long: "Classement", hint: "Podium et points" },
  { id: "defis", label: "Défis", long: "Défis", hint: "Coffre, contrats, paris" },
  { id: "cartes", label: "Cartes", long: "Collection", hint: "Champions capturés et niveaux" },
  { id: "bingo", label: "Bingo", long: "Bingo", hint: "Grilles auto-cochées" },
  { id: "games", label: "Games", long: "Games", hint: "Historique du week-end" },
  { id: "admin", label: "Réglages", long: "Réglages", hint: "Clé Riot et joueurs" },
];

/* ---------------------------------------------------------------- */
/* App shell                                                         */
/* ---------------------------------------------------------------- */

export default function Home() {
  const [state, setState] = useState<PublicState>();
  // The map is the heart of the app: it is always the screen you land on.
  const [tab, setTab] = useState<Tab>("monde");
  const [me, setMeState] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reveal, setReveal] = useState<Match>();
  /** Cinematics still to play for the revealed game, in order; the summary panel comes after. */
  const [cine, setCine] = useState<("penta" | "poster" | "king")[]>([]);
  const [ready, setReady] = useState(false);
  const [minDelay, setMinDelay] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setMinDelay(true), reduceMotion() ? 0 : 1400);
    // Halo ripple on every button press
    const down = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest(".btn, .chip-btn");
      if (!b || reduceMotion()) return;
      const r = b.getBoundingClientRect();
      const sp = document.createElement("span");
      sp.className = "ripple";
      sp.style.left = `${e.clientX - r.left}px`;
      sp.style.top = `${e.clientY - r.top}px`;
      b.appendChild(sp);
      setTimeout(() => sp.remove(), 700);
    };
    document.addEventListener("pointerdown", down);
    return () => {
      clearTimeout(id);
      document.removeEventListener("pointerdown", down);
    };
  }, []);

  useEffect(() => {
    setMeState(ls.get("villa:me"));
    setReady(true);
  }, []);

  const setMe = (v: string) => {
    setMeState(v);
    ls.set("villa:me", v);
  };
  const go = (t: Tab) => {
    setTab(t);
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
      if (!latest.tracked.some((t) => t.puuid === me)) return;
      setReveal(latest);
      if (webglOk() && !reduceMotion()) {
        const q: ("penta" | "poster" | "king")[] = [];
        if (latest.tracked.some((t) => t.pentas)) q.push("penta");
        q.push("poster");
        if (s.king?.matchId === latest.id && !s.king.target) q.push("king");
        setCine(q);
      }
    },
    [me],
  );

  const load = useCallback(async () => {
    const r = await fetch(`/api/state${me ? `?me=${me}` : ""}`, { cache: "no-store" }).catch(() => undefined);
    setOffline(!r?.ok);
    if (!r?.ok) return;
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
    if (type === "sync") setSyncing(true);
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
      setSyncing(false);
    }
  };

  const ctx = state && { state, me, send, busy, setMsg };
  const streak = villaStreak(state?.matches ?? []);
  const mood: CoreMood = syncing ? "sync" : streak.n >= 2 ? (streak.win ? "streak" : "lose") : "calm";
  const [theme] = useTheme();
  const dark = theme === "dark";
  const moodLine = syncing ? "Synchro en cours" : streak.n >= 2 ? `${streak.n} ${streak.win ? "victoires" : "défaites"} d'affilée` : "Week-end de la Faille";

  return (
    <>
      <CircuitBackground mood={mood} />
      <div className="app">
        <header className="top">
          <div className="brand"><HexCore size={46} className="brand-core" mood={mood} dark={dark} />VILLA LOL</div>
          <div className="page-title">
            <span className="t-ico"><Icon name={ICONS[tab]} size={20} /></span>
            <div>
              <b>{TABS.find((t) => t.id === tab)!.long}</b>
              <small>{TABS.find((t) => t.id === tab)!.hint}</small>
            </div>
          </div>
          {state && state.players.length > 0 && (
            <HexSelect
              variant="me"
              label="Qui es-tu ?"
              placeholder="Qui es-tu ?"
              value={me ?? ""}
              onChange={setMe}
              options={state.players.map((p) => ({ value: p.puuid, label: p.gameName, hint: `#${p.tagLine}` }))}
            />
          )}
        </header>



        {ctx && (
          <div className="view" key={tab}>
            {ctx.state.lastSyncError && <div className="err">⚠ {ctx.state.lastSyncError}</div>}
            {ctx.state.players.length === 0 && tab !== "admin" && (
              <Holo className="gold">
                <h3>Bienvenue à la villa</h3>
                <p className="muted">Ajoute la clé Riot et les 5 invocateurs dans les réglages pour lancer le week-end.</p>
                <button className="btn gold" onClick={() => go("admin")}>Aller aux réglages</button>
              </Holo>
            )}
            {tab === "lb" && <Leaderboard {...ctx} />}
            {tab === "monde" && <WorldTab {...ctx} />}
            {tab === "defis" && <Defis {...ctx} />}
            {tab === "cartes" && <CollectionTab {...ctx} />}
            {tab === "bingo" && <Bingo {...ctx} />}
            {tab === "games" && <Games {...ctx} />}
            {tab === "admin" && <Admin {...ctx} />}
          </div>
        )}

        {msg && <div className={`toast ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</div>}
      </div>

      <nav className="tabs" aria-label="Navigation">
        <div className="side-brand" aria-hidden="true">
          <HexCore size={84} mood={mood} dark={dark} />
          <div className="brand">VILLA LOL</div>
          <small className={`mood-line ${mood}`}>{moodLine}</small>
        </div>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined}>
            <span className="nav-ico">
              <Icon name={ICONS[t.id]} />
              {tab === t.id && <Halo fire={t.id} />}
            </span>
            <span className="nav-txt">
              <span className="short">{t.label}</span>
              <span className="long">{t.long}</span>
              <small>{t.hint}</small>
            </span>
          </button>
        ))}
        {state && (
          <div className="side-foot">
            <div className="muted">Synchro des games</div>
            <div>{ago(state.lastSync)}</div>
            <button className="btn ghost" disabled={busy} onClick={() => send("sync")}>{busy ? <MiniCore /> : <Icon name="sync" size={18} />}Synchro</button>
          </div>
        )}
      </nav>

      {(!state || !minDelay) && <HexLoader label={offline ? "Serveur injoignable, nouvel essai" : undefined} />}
      {reveal && state && (cine.length
        ? <GameCinema kind={cine[0]} match={reveal} state={state} me={me} onClose={() => setCine((q) => q.slice(1))} />
        : <Reveal match={reveal} state={state} me={me} onClose={() => setReveal(undefined)} />)}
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

/** Appearance, per device: dark (matte circuit, default) or bright (glossy hextech). */
function ThemePicker() {
  const [theme, setTheme] = useTheme();
  return (
    <Holo>
      <h3>Apparence</h3>
      <p className="muted">Sur cet appareil uniquement.</p>
      <div className="row wrap" role="radiogroup" aria-label="Thème">
        {([["dark", "Dark", "Mat, circuit hextech"], ["bright", "Bright", "Hextech brillant"]] as const).map(([id, label, hint]) => (
          <button key={id} role="radio" aria-checked={theme === id} className={`chip-btn theme-opt ${theme === id ? "on" : ""}`} onClick={() => setTheme(id)}>
            <b>{label}</b> <small className="muted">{hint}</small>
          </button>
        ))}
      </div>
    </Holo>
  );
}

/** Where to get the Windows overlay, and the address to paste in it. */
function OverlaySetup() {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <Holo>
      <h3>Overlay en jeu</h3>
      <p className="muted">
        Petite appli Windows qui affiche tes défis par-dessus League (mode fenêtré sans bordure). Rien n'y est validé : la Synchro reste la référence.
      </p>
      <div className="row wrap">
        <a className="btn" href="https://github.com/Maaxim2/villa_LoL/releases/download/overlay/VillaLoL-Overlay.exe">Télécharger pour Windows</a>
        <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(origin)}>Copier l'adresse : {origin}</button>
      </div>
    </Holo>
  );
}

function Title({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  return (
    <h2>
      <span className="t-ico"><Icon name={icon} size={18} /></span>
      {children}
    </h2>
  );
}

const name = (s: PublicState, puuid?: string) => s.players.find((p) => p.puuid === puuid)?.gameName ?? "?";

/* ---------------------------------------------------------------- */
/* End-of-game reveal                                                */
/* ---------------------------------------------------------------- */

/** The cinematics of a new game: pentakill, movie poster, then the new king's coronation. */
function GameCinema({ kind, match, state, me, onClose }: { kind: "penta" | "poster" | "king"; match: Match; state: PublicState; me?: string; onClose: () => void }) {
  const mine = match.tracked.find((t) => t.puuid === me) ?? match.tracked[0];
  if (kind === "penta") {
    const p = match.tracked.find((t) => t.pentas) ?? mine;
    return <CinemaPentakill champ={p.champion} champName={champLabel(state, p.champion)} player={name(state, p.puuid)} onClose={onClose} />;
  }
  if (kind === "king" && state.king) {
    const k = match.tracked.find((t) => t.puuid === state.king!.puuid);
    return <CinemaCoronation champ={k?.champion ?? mine.champion} name={name(state, state.king.puuid)} kda={String(state.king.kda)} onClose={onClose} />;
  }
  const players = match.tracked.slice(0, 5).map((t) => ({
    name: name(state, t.puuid), champ: t.champion, champName: champLabel(state, t.champion), kda: `${t.k}/${t.d}/${t.a}`,
    mvp: t.puuid === match.mvp, boulet: match.tracked.length > 1 && t.puuid === match.boulet,
  }));
  return <CinemaReveal players={players} win={mine.win} gage={match.gage ?? ""} onClose={onClose} />;
}

function Reveal({ match, state, me, onClose }: { match: Match; state: PublicState; me?: string; onClose: () => void }) {
  const mine = match.tracked.find((t) => t.puuid === me) ?? match.tracked[0];
  return (
    <div className="reveal" role="dialog" aria-modal="true" aria-label="Résultat de la game" onClick={onClose}>
      <div
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, backgroundImage: `url(${splash(mine.champion)})`, backgroundSize: "cover", backgroundPosition: "center 20%", opacity: 0.22, maskImage: "linear-gradient(180deg,#000 10%,transparent 70%)", WebkitMaskImage: "linear-gradient(180deg,#000 10%,transparent 70%)" }}
      />
      <Halo fire={match.id} gold={mine.win} />
      <div className="panel" onClick={(e) => e.stopPropagation()}>
        <div className="reveal-core"><HexCore size={120} mode="charge" /></div>
        <div className="muted">{name(state, mine.puuid)} · {mine.champion} · <span className="kda">{mine.k}/{mine.d}/{mine.a}</span></div>
        <div className={`verdict ${mine.win ? "v" : "d"}`}>{mine.win ? "VICTOIRE" : "DÉFAITE"}</div>
        {match.mvp && (
          <Holo tilt className="gold">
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

function Birthday({ name }: { name: string }) {
  const [fire, setFire] = useState(0);
  useEffect(() => { setFire(Date.now()); }, []);
  return (
    <section className="blk bday-blk">
      <Holo className="gold bday" >
        <div className="bday-row" onClick={() => setFire(Date.now())}>
          <span className="bday-cake" aria-hidden="true">🎂<Halo fire={fire} gold /></span>
          <div>
            <b>Joyeux anniversaire {name} !</b>
            <div className="muted">Toute la villa fête ça ce week-end. GG et bon anniv !</div>
          </div>
        </div>
        <span className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</span>
      </Holo>
    </section>
  );
}

function Leaderboard({ state, send, busy, me }: Ctx) {
  const lb = state.leaderboard;
  const podium = [lb[1], lb[0], lb[2]].filter(Boolean);
  return (
    <div className="layout lb-layout">
      {state.players.filter((p) => p.birthday).map((p) => <Birthday key={p.puuid} name={p.gameName} />)}
      <div className="row spread sync-row" style={{ marginTop: 8 }}>
        <span className="muted">Synchro des games : {ago(state.lastSync)}</span>
        <button className="btn ghost" disabled={busy} onClick={() => send("sync")}>{busy ? <MiniCore /> : <Icon name="sync" size={18} />}Synchro</button>
      </div>

      {lb.length > 0 && (
        <section className="blk podium-blk">
          <Title icon="rank">Podium</Title>
          <div className="podium">
            {podium.map((p) => {
              const rank = lb.indexOf(p) + 1;
              return (
                <Holo tilt key={p.puuid} className={`pod ${rank === 1 ? "first gold" : ""}`}>
                  <div className="orb">
                    <svg className="orb-rings" viewBox="-50 -50 100 100" aria-hidden="true">
                      <circle r="46" pathLength="100" className="r1" />
                      <circle r="41" pathLength="100" className="r2" />
                    </svg>
                    <div className={`orb-img ${p.profileIcon != null ? "summoner" : ""}`} style={avatar(state, p) ? { backgroundImage: `url(${avatar(state, p)})` } : undefined} />
                    <span className="orb-rank">{rank}</span>
                  </div>
                  <b>{p.name}{p.birthday && <span className="cake" title="Anniversaire"> 🎂</span>}</b>
                  <div className="score">{p.points}</div>
                  <div className="sub">{p.wins}V · {p.mvps} MVP</div>
                </Holo>
              );
            })}
          </div>
        </section>
      )}

      {lb.length > 0 && (
        <section className="blk rank-blk">
          <Title icon="rank">Classement</Title>
          <RankStrips state={state} />
        </section>
      )}

      <section className="blk trophy-blk">
        <Title icon="star">Trophées du week-end</Title>
        <Trophies state={state} send={send} busy={busy} me={me} />
      </section>

      <section className="blk ledger-blk">
      <Title icon="bolt">Derniers points</Title>
      <Holo>
        {state.ledger.length === 0 && <p className="muted" style={{ margin: 0 }}>Les points apparaîtront après vos premières games.</p>}
        {state.ledger.slice(0, 15).map((e, i) => (
          <div key={i} className="ledger-row">
            <span><b>{name(state, e.puuid)}</b> <span className="muted">{e.label}</span></span>
            <span className="plus">+{e.points}</span>
          </div>
        ))}
      </Holo>
      </section>
    </div>
  );
}

/** The ranking as cinema strips (champion cut out of its splash); plain rows without WebGL helpers. */
function RankStrips({ state }: { state: PublicState }) {
  const rows = useMemo(() => state.leaderboard.map((p) => {
    const pl = state.players.find((x) => x.puuid === p.puuid);
    const champ = p.lastChampion ?? pl?.pool[0] ?? "Ezreal";
    return {
      id: p.puuid, name: p.name + (p.birthday ? " 🎂" : ""), points: p.points, champ,
      champName: `${p.lastChampion ? `${champLabel(state, champ)} · ` : ""}${p.wins}/${p.games} V · ${p.mvps} MVP`,
    };
  }), [state]);
  return <CinemaBoard rows={rows} />;
}

/** End-of-weekend awards, voted by everyone. */
function Trophies({ state, send, busy, me }: Pick<Ctx, "state" | "send" | "busy"> & { me?: string }) {
  const [open, setOpen] = useState<string>();
  const [show, setShow] = useState(false);
  const lastChamp = (puuid: string) => state.leaderboard.find((p) => p.puuid === puuid)?.lastChampion ?? state.players.find((p) => p.puuid === puuid)?.pool[0] ?? "Ezreal";
  // One screen per trophy that has votes: the leader wins (ties go to the first in the list).
  const ceremony = state.trophies.flatMap((t) => {
    const max = Math.max(0, ...Object.values(t.tally));
    const winner = Object.keys(t.tally).find((k) => t.tally[k] === max);
    if (!winner || !max) return [];
    return [{ label: t.label, winner: name(state, winner), champ: lastChamp(winner), votes: `${max} vote${max > 1 ? "s" : ""} sur ${t.voters}` }];
  });
  return (
    <Holo>
      <p className="muted" style={{ marginTop: 0 }}>Chacun vote pour chaque trophée, vous pouvez changer d&apos;avis jusqu&apos;à la fin. Remis dimanche soir !</p>
      {ceremony.length > 0 && <button className="btn" style={{ marginBottom: 12 }} onClick={() => setShow(true)}>Lancer la cérémonie</button>}
      {show && (webglOk() ? <CinemaCeremony trophies={ceremony} names={state.players.map((p) => p.gameName)} champs={state.players.map((p) => lastChamp(p.puuid))} onClose={() => setShow(false)} /> : <Ceremony trophies={ceremony} names={state.players.map((p) => p.gameName)} onClose={() => setShow(false)} />)}
      <div className="stack trophies">
        {state.trophies.map((t) => {
          const max = Math.max(0, ...Object.values(t.tally));
          const leaders = Object.keys(t.tally).filter((k) => t.tally[k] === max && max > 0);
          return (
            <div key={t.key} className="trophy">
              <button className="trophy-head" onClick={() => setOpen(open === t.key ? undefined : t.key)} aria-expanded={open === t.key}>
                <span className="trophy-ico">🏆</span>
                <span className="trophy-label">
                  <b>{t.label}</b>
                  <span className="muted">
                    {leaders.length ? `${leaders.map((l) => name(state, l)).join(" et ")} (${max} vote${max > 1 ? "s" : ""})` : "Pas encore de vote"}
                    {t.mine ? ` · ton vote : ${name(state, t.mine)}` : ""}
                  </span>
                </span>
                <svg className={`hx-chev ${open === t.key ? "open" : ""}`} viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
              </button>
              {open === t.key && (
                <div className="trophy-body">
                  {t.stat && <p className="muted" style={{ margin: "0 0 8px" }}>{t.stat}</p>}
                  <div className="row wrap">
                    {state.players.map((p) => (
                      <button key={p.puuid} className={`chip-btn ${t.mine === p.puuid ? "on" : ""}`} disabled={!me || busy} onClick={() => send("trophyVote", { key: t.key, target: p.puuid })}>
                        {p.gameName}{t.tally[p.puuid] ? ` · ${t.tally[p.puuid]}` : ""}
                      </button>
                    ))}
                  </div>
                  {!me && <p className="muted" style={{ marginBottom: 0 }}>Choisis qui tu es en haut pour voter.</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Holo>
  );
}

/* ---------------------------------------------------------------- */
/* Challenges                                                        */
/* ---------------------------------------------------------------- */

function Chest({ state, me, send, busy }: Ctx) {
  const mine = state.players.find((p) => p.puuid === me);
  const [phase, setPhase] = useState<"idle" | "charge" | "burst">("idle");
  const [shown, setShown] = useState<string>();
  const [halo, setHalo] = useState(0);
  const rolling = phase !== "idle";
  const current = rolling ? shown : mine?.roulette?.key;

  const rerolls = mine?.rerolls ?? 0;
  const locked = !!mine?.roulette && rerolls === 0;
  const open = async () => {
    if (!mine || rolling || busy || locked) return;
    setPhase("charge");
    setHalo(Date.now());
    const pool = mine.pool.length ? mine.pool : state.champions.length ? state.champions : ["Ahri", "Jinx", "Ekko", "Vi", "Jayce", "Viktor"];
    let stop = false;
    let n = 0;
    const tick = () => {
      if (stop) return;
      setShown(pool[Math.floor(Math.random() * pool.length)]);
      n++;
      setTimeout(tick, Math.min(240, 50 + n * 6));
    };
    if (!reduceMotion()) tick();
    const [res] = await Promise.all([send("roulette"), new Promise((r) => setTimeout(r, reduceMotion() ? 0 : 2000))]);
    stop = true;
    setShown(res?.players.find((p) => p.puuid === me)?.roulette?.key ?? mine.roulette?.key);
    setPhase("burst");
    setHalo(Date.now() + 1);
    setTimeout(() => setPhase("idle"), reduceMotion() ? 0 : 650);
  };

  const showPortrait = !!current && phase === "idle";
  const role = mine?.roulette?.role;
  const roleName = (r?: string) => (r ? state.roles[r] ?? r : "");
  return (
    <Holo tilt className="crafting">
      <h3>Coffre hextech</h3>
      <p className="muted" style={{ margin: 0 }}>
        {mine?.pool.length
          ? `Un de tes champions (${mine.pool.join(" ou ")}) et un poste au hasard pour ta prochaine game.`
          : "Un champion au hasard pour ta prochaine game."}{" "}
        Joué = +{state.points.roulettePlayed}, gagné avec = +{state.points.rouletteWin} en plus.
        {state.collectionOn && !mine?.pool.length && " Il compte pour ta collection, et une victoire avec lui capture sa carte (ou l'améliore si tu l'as déjà)."}
      </p>
      <button className={`chest ${phase} ${locked ? "locked" : ""}`} onClick={open} disabled={!mine || locked} aria-label={locked ? `Coffre fermé jusqu'à ta prochaine game (actuel : ${current})` : current ? `Relancer le coffre avec une relance (actuel : ${current})` : "Ouvrir le coffre"}>
        <Dial size={190} />
        {showPortrait ? (
          <div className="chest-portrait materialize" style={{ backgroundImage: `url(${loading(current!)})` }} />
        ) : (
          <HexCore size={150} mode={phase} />
        )}
        <Halo fire={halo} gold={phase === "burst"} />
      </button>
      <div className={`champ-name ${showPortrait ? "lock" : ""}`}>{current ?? "???"}</div>
      {showPortrait && role && <div className="role-tag"><Icon name="globe" size={14} />Poste : {roleName(role)}</div>}
      {showPortrait && state.collectionOn && !mine?.pool.length && (
        <div className="role-tag"><Icon name="scroll" size={14} />
          {mine?.collection?.cards.some((c) => c.champ.toLowerCase() === current!.toLowerCase()) ? "Déjà dans ta collection : gagne pour améliorer sa carte" : "Pas encore dans ta collection : gagne pour le capturer"}
        </div>
      )}
      <div className="muted">
        {!mine ? "Choisis qui tu es en haut pour ouvrir ton coffre."
          : !current ? "Touche le cristal pour ouvrir le coffre."
          : locked ? "Le coffre se rouvre après ta prochaine game."
          : `Touche le coffre pour utiliser une relance (${rerolls} restante${rerolls > 1 ? "s" : ""}).`}
      </div>
      {mine && (
        <div className="rerolls" aria-label={`${rerolls} relance${rerolls > 1 ? "s" : ""} sur ${state.rerollMax}`}>
          {Array.from({ length: state.rerollMax }, (_, i) => <i key={i} className={i < rerolls ? "on" : ""} />)}
          <span className="muted">Une relance en plus si tu es MVP, si tu gagnes avec ton champion du coffre ou si tu réussis ton contrat.</span>
        </div>
      )}
      {state.players.some((p) => p.roulette && p.puuid !== me) && (
        <div className="chips" style={{ justifyContent: "center" }}>
          {state.players.filter((p) => p.roulette && p.puuid !== me).map((p) => (
            <span className="chip" key={p.puuid}>{p.gameName} : {p.roulette!.key}{p.roulette!.role ? ` ${roleName(p.roulette!.role)}` : ""}</span>
          ))}
        </div>
      )}
    </Holo>
  );
}

/** Portraits of the champions that fit a theme, so everyone can pick a compatible one. */
function ThemeChamps({ state, themeKey, open: startOpen = false }: { state: PublicState; themeKey: string; open?: boolean }) {
  const t = state.themes.find((x) => x.key === themeKey);
  const [open, setOpen] = useState(startOpen);
  const [q, setQ] = useState("");
  if (!t) return null;
  const exempt = state.players.filter((p) => p.pool.length > 0);
  const waiver = exempt.length > 0 && (
    <p className="theme-waiver">
      <Icon name="crystal" size={14} />
      Dérogation : {exempt.map((p) => `${p.gameName} (${p.pool.join(" ou ")})`).join(", ")} compte comme valide.
    </p>
  );
  if (t.groups) return <>{t.hint && <p className="muted theme-hint">{t.hint}</p>}{waiver}<RegionGroups state={state} groups={t.groups} open={startOpen} /></>;
  if (t.champs.length === 0) return <>{t.hint && <p className="muted theme-hint">{t.hint}</p>}{waiver}</>;
  const norm = (s: string) => s.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();
  const list = q ? t.champs.filter((c) => norm(c.name).includes(norm(q))) : t.champs;
  return (
    <div className="theme-champs">
      {waiver}
      <button className="theme-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="users" size={16} />
        {t.champs.length} champions compatibles
        <svg className={`hx-chev ${open ? "open" : ""}`} viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      </button>
      {open && (
        <>
          {t.champs.length > 12 && (
            <input className="field theme-search" placeholder="Chercher un champion" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un champion" />
          )}
          <div className="champ-grid">
            {list.map((c) => (
              <div key={c.id} className="champ-cell" title={c.name}>
                <img src={icon(state.ddVersion, c.id)} alt="" loading="lazy" />
                <span>{c.name}</span>
              </div>
            ))}
            {list.length === 0 && <p className="muted" style={{ gridColumn: "1 / -1", margin: 0 }}>Aucun champion ne correspond.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** Mirror compo: one collapsible portrait grid per region. */
function RegionGroups({ state, groups, open: startOpen }: { state: PublicState; groups: { label: string; champs: { id: string; name: string }[] }[]; open: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [region, setRegion] = useState(groups[0]?.label ?? "");
  const g = groups.find((x) => x.label === region);
  return (
    <div className="theme-champs">
      <button className="theme-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="globe" size={16} />
        {groups.length} régions
        <svg className={`hx-chev ${open ? "open" : ""}`} viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      </button>
      {open && (
        <>
          <div className="region-tabs">
            {groups.map((x) => (
              <button key={x.label} className={`chip-btn ${x.label === region ? "on" : ""}`} onClick={() => setRegion(x.label)}>
                {x.label} <span className="muted">{x.champs.length}</span>
              </button>
            ))}
          </div>
          <div className="champ-grid">
            {g?.champs.map((c) => (
              <div key={c.id} className="champ-cell" title={c.name}>
                <img src={icon(state.ddVersion, c.id)} alt="" loading="lazy" />
                <span>{c.name}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Pick a champion: a fixed pool when there is one, every champion otherwise. */
function ChampPick({ state, pool, value, onChange, label }: { state: PublicState; pool?: string[]; value: string; onChange: (v: string) => void; label: string }) {
  const list = pool?.length ? state.champList.filter((c) => pool.includes(c.id)) : state.champList;
  return <HexSelect searchable={list.length > 8} label={label} value={value} onChange={onChange} placeholder="Champion" options={list.map((c) => ({ value: c.id, label: c.name, img: icon(state.ddVersion, c.id) }))} />;
}

function ReverseDraft({ state, me, send, busy }: Ctx) {
  const [choice, setChoice] = useState<Record<string, string>>({});
  const d = state.draft;
  const P = state.points;
  const fixed = state.players.filter((p) => p.pool.length);
  return (
    <Holo>
      <p className="muted" style={{ marginTop: 0 }}>
        Chacun choisit le champion d&apos;un autre pour sa prochaine game. Joué = +{P.draft}.
        {fixed.length > 0 && ` Personne ne choisit pour ${fixed.map((p) => p.gameName).join(", ")}, mais ${fixed.length > 1 ? "ils choisissent" : "il choisit"} pour quelqu'un.`}
      </p>
      {d ? (
        <>
          <div className="stack">
            {Object.entries(d.picks).map(([target, slot]) => {
              const mineToPick = slot.by === me;
              return (
                <div key={target} className={`draft-row ${mineToPick ? "mine" : ""}`}>
                  <div>
                    <b>{name(state, target)}</b>
                    <div className="muted">choisi par {name(state, slot.by)}{mineToPick ? " (toi)" : ""}</div>
                  </div>
                  {slot.champ && !mineToPick && <span className="draft-champ"><img src={icon(state.ddVersion, slot.champ)} alt="" />{state.champList.find((c) => c.id === slot.champ)?.name ?? slot.champ}</span>}
                  {!slot.champ && !mineToPick && <span className="muted">en attente</span>}
                  {mineToPick && (
                    <div className="row">
                      <ChampPick state={state} label={`Champion pour ${name(state, target)}`} value={choice[target] ?? slot.champ ?? ""} onChange={(v) => setChoice((c) => ({ ...c, [target]: v }))} />
                      <button className="btn" disabled={busy || !(choice[target] ?? slot.champ)} onClick={() => send("draftPick", { target, champ: choice[target] ?? slot.champ })}>{slot.champ ? "Changer" : "Valider"}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button className="btn ghost" disabled={busy} onClick={() => send("cancelDraft")} style={{ marginTop: 12 }}>Annuler la draft</button>
        </>
      ) : (
        <button className="btn" disabled={busy || state.players.length < 2} onClick={() => send("newDraft")}>Tirer qui choisit pour qui</button>
      )}
    </Holo>
  );
}

function KingChallenge({ state, me, send, busy }: Ctx) {
  const k = state.king;
  const [target, setTarget] = useState("");
  const [champ, setChamp] = useState("");
  const P = state.points;
  const tp = state.players.find((p) => p.puuid === target);
  return (
    <Holo className={k ? "gold" : ""}>
      <p className="muted" style={{ marginTop: 0 }}>
        Le meilleur KDA de chaque game jouée à 2 ou plus devient roi et impose un champion à un coéquipier pour la game suivante. Joué = +{P.king}.
      </p>
      {!k && <p style={{ margin: 0 }}>Pas encore de roi : il sera couronné après la prochaine game à plusieurs.</p>}
      {k && (
        <>
          <h3 className="king-name">👑 {name(state, k.puuid)} <span className="muted">KDA {k.kda}</span></h3>
          {k.target && k.champ ? (
            <div className="draft-row">
              <div><b>{name(state, k.target)}</b><div className="muted">doit jouer</div></div>
              <span className="draft-champ"><img src={icon(state.ddVersion, k.champ)} alt="" />{state.champList.find((c) => c.id === k.champ)?.name ?? k.champ}</span>
            </div>
          ) : k.puuid === me ? (
            <div className="stack">
              <div className="row wrap">
                {state.players.filter((p) => p.puuid !== me).map((p) => (
                  <button key={p.puuid} className={`chip-btn ${target === p.puuid ? "on" : ""}`} onClick={() => { setTarget(p.puuid); setChamp(""); }}>{p.gameName}</button>
                ))}
              </div>
              {tp && (
                <div className="row">
                  <ChampPick state={state} pool={tp.pool} label={`Champion imposé à ${tp.gameName}`} value={champ} onChange={setChamp} />
                  <button className="btn" disabled={busy || !champ} onClick={() => send("kingImpose", { target, champ })}>Imposer</button>
                </div>
              )}
            </div>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Le roi choisit sa victime…</p>
          )}
        </>
      )}
    </Holo>
  );
}

/** Splits a label in two balanced lines when it has several words. */
const twoLines = (t: string) => {
  const w = t.split(" ");
  if (w.length < 2) return [t];
  let best = 1;
  for (let i = 1; i < w.length; i++) if (Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length) < Math.abs(w.slice(0, best).join(" ").length - w.slice(best).join(" ").length)) best = i;
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
};

/** Pre-game draw: a wheel that picks what spices up the next game. */
function ActivityWheel({ state, send, busy }: Ctx) {
  const acts = state.activities;
  const n = acts.length, seg = 360 / n;
  const idx = (key?: string) => Math.max(0, acts.findIndex((a) => a.key === key));
  const rest = (key?: string) => 360 - (idx(key) * seg + seg / 2);
  const [rot, setRot] = useState(() => (state.activity ? rest(state.activity.key) : 0));
  const [spinning, setSpinning] = useState(false);
  const cur = state.activity;
  useEffect(() => {
    if (!spinning && cur) setRot((r) => r - (((r % 360) + 360) % 360) + rest(cur.key));
  }, [cur?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const spin = async () => {
    if (spinning || busy || cur) return;
    const res = await send("drawActivity");
    const a = res?.activity;
    if (!a) return;
    setSpinning(true);
    const base = rot - (((rot % 360) + 360) % 360);
    setRot(base + 360 * (reduceMotion() ? 0 : 6) + rest(a.key));
    setTimeout(() => setSpinning(false), reduceMotion() ? 0 : 4200);
  };

  const target: Record<string, string> = { theme: "theme-blk", draft: "draft-blk", bet: "bet-blk", roulette: "chest-blk", contracts: "contract-blk" };
  const R = 120;
  const pt = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  return (
    <Holo className="wheel-card">
      <p className="muted" style={{ marginTop: 0 }}>Avant de lancer la game, la roue choisit ce qui va la pimenter. Un seul tirage par game.</p>
      <div className="wheel-wrap">
        <span className="wheel-pointer" aria-hidden="true" />
        <svg className="wheel" viewBox="-130 -130 260 260" style={{ transform: `rotate(${rot}deg)`, transitionDuration: spinning ? "4s" : "0s" }} role="img" aria-label={cur ? `Tirage : ${cur.label}` : "Roue des activités"}>
          {acts.map((a, i) => {
            const [x0, y0] = pt(i * seg, R), [x1, y1] = pt((i + 1) * seg, R);
            const mid = i * seg + seg / 2;
            const on = !spinning && cur?.key === a.key;
            return (
              <g key={a.key} className={`wheel-seg ${i % 2 ? "b" : "a"} ${on ? "on" : ""}`}>
                <path d={`M0 0 L${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1} Z`} />
                <text transform={`rotate(${mid}) translate(0 ${-R * 0.6})`} textAnchor="middle">
                  {twoLines(a.label).map((l, k, all) => <tspan key={k} x="0" dy={k === 0 ? `${0.35 - (all.length - 1) * 0.55}em` : "1.1em"}>{l}</tspan>)}
                </text>
              </g>
            );
          })}
          <circle r="26" className="wheel-hub" />
        </svg>
      </div>
      {cur && !spinning ? (
        <div className="wheel-result">
          <b>{cur.label}{cur.detail ? ` : ${cur.detail}` : ""}</b>
          <span className="muted">{acts.find((a) => a.key === cur.key)?.hint} Nouveau tirage après la prochaine game.</span>
          <button className="btn ghost" onClick={() => document.querySelector(`.${target[cur.key]}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>Voir le défi</button>
        </div>
      ) : (
        <button className="btn" disabled={busy || spinning || !!cur || state.players.length < 2} onClick={spin}>{spinning ? "La roue tourne…" : "Lancer la roue"}</button>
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
    <div className="layout defis-layout">
      <section className="blk wheel-blk">
      <Title icon="crystal">Tirage de la prochaine game</Title>
      <ActivityWheel {...ctx} />
      </section>

      <section className="blk boss-blk">
      <Title icon="boss">Boss du week-end</Title>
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

      </section>
      {!mine && <div className="err wide">Choisis qui tu es (menu « Qui es-tu ? ») pour tes défis perso.</div>}

      <section className="blk chest-blk">
      <Title icon="crystal">Roulette</Title>
      <Chest {...ctx} />
      </section>

      <section className="blk contract-blk">
      <Title icon="eye">Contrat secret</Title>
      <Holo>
        <p className="muted" style={{ marginTop: 0 }}>Un objectif caché pour ta prochaine game, révélé à tous à la fin. Réussi = +{P.contract}.</p>
        {mine?.contract ? (
          <>
            <div className={`secret ${shown ? "shown" : ""}`} onClick={() => setShown(!shown)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setShown(!shown)}>
              <span>{mine.contract.label}</span>
            </div>
            <p className="muted">Touche pour révéler ou cacher. Ne montre pas ton écran.</p>
            <button className="btn ghost" disabled={busy} onClick={() => { setShown(false); send("resetContract"); }}>Réinitialiser le contrat</button>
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

      </section>
      <section className="blk bet-blk">
      <Title icon="coin">Pari de la prochaine game</Title>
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
            <HexSelect label="Type de pari" value={cat} onChange={setCat}
              options={[{ value: "", label: "Au hasard" }, ...state.betCategories.map((c) => ({ value: c.key, label: c.label }))]} />
            <button className="btn" disabled={busy} onClick={() => send("newBet", { category: cat })}>Lancer</button>
          </div>
        )}
      </Holo>

      </section>
      <section className="blk theme-blk">
      <Title icon="mask">Thème de la prochaine game</Title>
      <Holo>
        {state.theme ? (
          <>
            <h3>{state.theme.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>Tous les joueurs de la villa dans la game doivent respecter le thème. Réussi = +{P.theme} chacun.</p>
            {state.theme.loans && Object.keys(state.theme.loans).length > 0 && (
              <div className="theme-loans">
                <p className="small-note">Champion prêté pour ce thème (aucune carte qui colle dans la collection, il compte pour la collection) :</p>
                {Object.entries(state.theme.loans).map(([pu, ch]) => {
                  const pl = state.players.find((x) => x.puuid === pu);
                  const av = pl && avatar(state, pl);
                  return (
                    <div className="loan-row" key={pu}>
                      <span className="loan-who">
                        {av ? <img className="loan-av" src={av} alt="" /> : <span className="loan-av loan-initial">{name(state, pu).slice(0, 1)}</span>}
                        <b>{name(state, pu)}</b>
                      </span>
                      <span className="loan-arrow" aria-hidden>→</span>
                      <span className="draft-champ"><img src={icon(state.ddVersion, ch)} alt="" />{state.champList.find((c) => c.id === ch)?.name ?? ch}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <ThemeChamps state={state} themeKey={state.theme.key} open />
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelTheme")}>Annuler le thème</button>
          </>
        ) : (
          <>
            <div className="row">
              <HexSelect label="Thème" value={theme} onChange={setTheme}
                options={[{ value: "", label: "Au hasard" }, ...state.themes.map((t) => ({ value: t.key, label: t.label }))]} />
              <button className="btn" disabled={busy} onClick={() => send("theme", { key: theme })}>Imposer</button>
            </div>
            {theme && <ThemeChamps key={theme} state={state} themeKey={theme} />}
          </>
        )}
      </Holo>

      </section>
      <section className="blk draft-blk">
      <Title icon="users">Draft inversée</Title>
      <ReverseDraft {...ctx} />
      </section>

      <section className="blk king-blk">
      <Title icon="rank">Défi du roi</Title>
      <KingChallenge {...ctx} />
      </section>

      <section className="blk mvp-blk">
      <Title icon="star">MVP et Boulet</Title>
      <Holo>
        <p className="muted" style={{ margin: 0 }}>
          Calculés à chaque game jouée à 2 ou plus (KDA, part des dégâts, vision, victoire). Le MVP prend +{P.mvp}, le Boulet
          reçoit un gage à faire à la villa. Victoire = +{P.win}, quadra = +{P.quadra}, penta = +{P.penta}.
        </p>
      </Holo>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Collection                                                        */
/* ---------------------------------------------------------------- */

type RunePage = {
  id: string; play: number; primaryStyle: number; primaryName?: string; primary: number[]; primaryNames?: string[];
  secondaryStyle: number; secondaryName?: string; secondary: number[]; secondaryNames?: string[]; shards: number[]; shardNames?: string[];
};
type Build = { id: string; items: number[]; play?: number; runes?: RunePage };
const itemIcon = (v: string, id: number) => `${DD}/${v}/img/item/${id}.png`;
const ROLE_IDS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

/** Top builds of a champion, from /api/builds (cached per patch on the server). */
function useBuilds(champ?: string) {
  const [data, setData] = useState<{ champ: string; builds: Build[]; source?: string }>();
  useEffect(() => {
    if (!champ) return setData(undefined);
    let live = true;
    fetch(`/api/builds?champ=${encodeURIComponent(champ)}`).then((r) => r.json()).then((j) => live && setData({ champ, builds: j.builds ?? [], source: j.source })).catch(() => live && setData({ champ, builds: [] }));
    return () => { live = false; };
  }, [champ]);
  return data?.champ === champ ? data : undefined;
}

function BuildRow({ state, build, label }: { state: PublicState; build: Build; label?: string }) {
  const runes = useRunes(state.ddVersion);
  const ks = build.runes?.primary[0];
  return (
    <span className="build-row" title={label}>
      {ks != null && runes[ks] && <img className="ks" src={runes[ks].icon} alt={runes[ks].name} title={runes[ks].name} width={26} height={26} />}
      {build.items.map((id) => <img key={id} src={itemIcon(state.ddVersion, id)} alt="" width={26} height={26} />)}
    </span>
  );
}

/** Pick one of a champion's builds (items + runes), in a dropdown. */
function BuildChoice({ state, champ, value, onChange, exclude = [] }: { state: PublicState; champ?: string; value: string; onChange: (v: string) => void; exclude?: string[] }) {
  const b = useBuilds(champ);
  const names = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  if (!champ) return null;
  if (!b) return <p className="muted">Chargement des stuffs…</p>;
  const list = b.builds.filter((x) => !exclude.includes(x.id));
  if (!list.length) return <p className="muted">Aucun stuff pour ce champion.</p>;
  const sel = list.find((x) => x.id === value);
  return (
    <div className="stack">
      <HexSelect label="Stuff (facultatif)" placeholder="Stuff libre" value={value} onChange={onChange} searchable={list.length > 8}
        options={[{ value: "", label: "Stuff libre" }, ...list.map((x, i) => buildOption(state, x, i, names, runes))]} />
      {sel && <BuildRow state={state} build={sel} />}
      {b.source === "ddragon" && <small className="muted">Stuffs types (site de stats injoignable pour l'instant).</small>}
    </div>
  );
}

/** Impose a champion and/or role and/or build: MVP order on the boulet, or an imposition token. */
function ImposeForm({ state, send, busy, me, kind }: Ctx & { kind: "mvpOrder" | "impose" }) {
  const [target, setTarget] = useState("");
  const [champ, setChamp] = useState("");
  const [role, setRole] = useState("");
  const [build, setBuild] = useState("");
  const fixed = kind === "mvpOrder" ? state.mvpOrder?.target : undefined;
  const who = fixed ?? target;
  const pool = state.players.find((p) => p.puuid === who)?.pool;
  const submit = async () => {
    if (await send(kind, { target: who, champ, role, build })) { setChamp(""); setRole(""); setBuild(""); setTarget(""); }
  };
  return (
    <div className="stack">
      {!fixed && (
        <HexSelect label="Qui ?" placeholder="Choisis un joueur" value={target} onChange={setTarget}
          options={state.players.filter((p) => p.puuid !== me).map((p) => ({ value: p.puuid, label: p.gameName }))} />
      )}
      <ChampPick state={state} pool={pool} value={champ} onChange={(v) => { setChamp(v); setBuild(""); }} label="Champion (facultatif)" />
      <HexSelect label="Rôle (facultatif)" placeholder="Rôle" value={role} onChange={setRole}
        options={[{ value: "", label: "Libre" }, ...ROLE_IDS.map((r) => ({ value: r, label: state.roles[r] ?? r }))]} />
      {champ && <BuildChoice state={state} champ={champ} value={build} onChange={setBuild} />}
      <button className="btn gold" disabled={busy || !who || (!champ && !role)} onClick={submit}>Imposer</button>
    </div>
  );
}

function CardTile({ state, card, onOpen }: { state: PublicState; card: CardT; onOpen: () => void }) {
  const tier = state.rules.tiers[card.tier] ?? "";
  return (
    <button className={`card-tile tier-${card.tier}`} onClick={onOpen} aria-label={`${champLabel(state, card.champ)} : ouvrir la fiche`}>
      <div className="card-art" style={{ backgroundImage: `url(${loading(card.champ)})` }}>
        <span className="card-tier">{tier}</span>
        {card.from === "starter" && <span className="card-from">Départ</span>}
        <span className="card-lvl" aria-label={`Niveau ${card.level.level}`}><i>{card.level.level}</i></span>
      </div>
      <b>{champLabel(state, card.champ)}</b>
      <div className="card-builds">
        {card.builds.map((b) => <BuildRow key={b.id} state={state} build={b} />)}
        {!card.builds.length && <small className="muted">{card.pendingBuilds ? "Stuff tiré à la prochaine Synchro" : "Aucun stuff"}</small>}
      </div>
    </button>
  );
}

/** Item names (Data Dragon, French), loaded once. */
let itemNames: Promise<Record<string, string>> | undefined;
function useItemNames(version: string) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    itemNames ??= fetch(`${DD}/${version}/data/fr_FR/item.json`).then((r) => r.json()).then((j) => Object.fromEntries(Object.entries(j.data as Record<string, { name: string }>).map(([id, it]) => [id, it.name]))).catch(() => ({}));
    let live = true;
    itemNames.then((n) => live && setNames(n));
    return () => { live = false; };
  }, [version]);
  return names;
}

type RuneInfo = { name: string; icon: string };
let runeData: Promise<Record<number, RuneInfo>> | undefined;
/** Rune and rune-tree names and icons, in French, from Data Dragon (loaded once). */
function useRunes(version: string) {
  const [runes, setRunes] = useState<Record<number, RuneInfo>>({});
  useEffect(() => {
    runeData ??= fetch(`${DD}/${version}/data/fr_FR/runesReforged.json`).then((r) => r.json()).then((styles: any[]) => {
      const out: Record<number, RuneInfo> = {};
      for (const st of styles) {
        out[st.id] = { name: st.name, icon: `${DD}/img/${st.icon}` };
        for (const slot of st.slots ?? []) for (const r of slot.runes ?? []) out[r.id] = { name: r.name, icon: `${DD}/img/${r.icon}` };
      }
      return out;
    }).catch(() => ({}));
    let live = true;
    runeData.then((r) => live && setRunes(r));
    return () => { live = false; };
  }, [version]);
  return runes;
}

/** Stat shards have no icon in Data Dragon: their French names. */
const SHARDS: Record<number, string> = {
  5008: "Force adaptative", 5005: "Vitesse d'attaque", 5007: "Accélération de compétence", 5001: "PV croissants",
  5002: "Armure", 5003: "Résistance magique", 5010: "Vitesse de déplacement", 5011: "PV", 5013: "Ténacité",
};

/** Dropdown entry for a build: keystone + item names. */
function buildOption(state: PublicState, b: Build, i: number, names: Record<string, string>, runes: Record<number, RuneInfo>) {
  const ks = b.runes?.primary[0];
  const ksName = ks != null ? runes[ks]?.name ?? b.runes?.primaryNames?.[0] : undefined;
  return {
    value: b.id,
    label: `Stuff ${i + 1}${ksName ? ` · ${ksName}` : ""}`,
    hint: b.items.map((id) => names[id] ?? `Objet ${id}`).join(" / ") + (b.play ? ` · ${b.play.toLocaleString("fr-FR")} parties` : ""),
    img: ks != null && runes[ks] ? runes[ks].icon : itemIcon(state.ddVersion, b.items[0]),
  };
}

/** A rune page: both trees with their runes, then the stat shards. */
function RunesDetail({ page, runes }: { page: RunePage; runes: Record<number, RuneInfo> }) {
  const tree = (style: number, styleName: string | undefined, ids: number[], idNames: string[] | undefined, main: boolean) => (
    <div className="rune-tree">
      <span className="rune-style">
        {runes[style] && <img src={runes[style].icon} alt="" width={20} height={20} />}
        <b>{runes[style]?.name ?? styleName ?? "Runes"}</b>
      </span>
      <div className="rune-list">
        {ids.map((id, i) => (
          <span key={id} className={`rune ${main && i === 0 ? "keystone" : ""}`}>
            {runes[id] ? <img src={runes[id].icon} alt="" width={main && i === 0 ? 44 : 30} height={main && i === 0 ? 44 : 30} /> : <span className="rune-ph" />}
            <small>{runes[id]?.name ?? idNames?.[i] ?? `Rune ${id}`}</small>
          </span>
        ))}
      </div>
    </div>
  );
  return (
    <div className="runes-detail">
      {tree(page.primaryStyle, page.primaryName, page.primary, page.primaryNames, true)}
      {tree(page.secondaryStyle, page.secondaryName, page.secondary, page.secondaryNames, false)}
      {page.shards.length > 0 && (
        <div className="shards">{page.shards.map((id, i) => <span key={i} className="chip">{SHARDS[id] ?? page.shardNames?.[i] ?? `Fragment ${id}`}</span>)}</div>
      )}
    </div>
  );
}

/** Champion sheet: art, champion level, stats, unlocked builds in detail, builds left to unlock. */
function ChampSheet({ state, card, mine, plans, send, busy, onClose }: { state: PublicState; card: CardT; mine: boolean; plans: number; send: Send; busy: boolean; onClose: () => void }) {
  const names = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  const top = useBuilds(card.champ);
  const lv = card.level;
  const locked = (top?.builds ?? []).filter((b) => !card.builds.some((x) => x.id === b.id));
  const [selId, setSel] = useState(card.builds[0]?.id ?? "");
  const sel = card.builds.find((b) => b.id === selId) ?? card.builds[0];
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const BuildDetail = ({ b, lockedRow }: { b: Build; lockedRow?: boolean }) => (
    <div className={`build-detail ${lockedRow ? "locked" : ""}`}>
      {b.items.map((id) => (
        <span key={id} className="item">
          <img src={itemIcon(state.ddVersion, id)} alt="" width={36} height={36} />
          <small>{names[id] ?? `Objet ${id}`}</small>
        </span>
      ))}
    </div>
  );
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="hx-backdrop champ-backdrop" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Fiche de ${champLabel(state, card.champ)}`} className={`champ-sheet tier-${card.tier}`} onClick={(e) => e.stopPropagation()}>
        <div className="champ-hero" style={{ backgroundImage: `url(${splash(card.champ)})` }}>
          <button className="champ-close" onClick={onClose} aria-label="Fermer">×</button>
          <div className="champ-hero-txt">
            <span className="card-tier">{state.rules.tiers[card.tier]}</span>
            <h2>{champLabel(state, card.champ)}</h2>
            <small>{card.from === "starter" ? "Champion de départ" : card.from === "gift" ? "Carte offerte" : card.from === "team" ? "Récompense d'équipe" : "Capturé"}</small>
          </div>
        </div>
        <div className="champ-body">
          <div className="champ-level">
            <span className="champ-lvl-badge" aria-label={`Niveau ${lv.level}`}><i>{lv.level}</i></span>
            <div style={{ flex: 1 }}>
              <div className="row spread"><b>Niveau de champion {lv.level}{lv.max ? " (max)" : ""}</b><span className="muted">{lv.max ? `${card.xp ?? 0} XP` : `${lv.into} / ${lv.need} XP`}</span></div>
              <div className="bar"><div style={{ width: lv.max ? "100%" : `${(lv.into / Math.max(1, lv.need)) * 100}%` }} /></div>
            </div>
          </div>
          <div className="champ-stats">
            <span><b>{card.games ?? 0}</b><small>Parties</small></span>
            <span><b>{card.wins ?? 0}</b><small>Victoires</small></span>
            <span><b>{card.kills ?? 0}</b><small>Kills</small></span>
            <span><b>{card.builds.length}</b><small>Stuffs</small></span>
          </div>

          <h4>Runes et stuffs débloqués ({card.builds.length})</h4>
          {card.builds.length ? (
            <>
              <HexSelect label="Stuff débloqué" value={sel?.id ?? ""} onChange={setSel}
                options={card.builds.map((b, i) => buildOption(state, b, i, names, runes))} />
              {sel && (
                <div className="build-full">
                  <BuildDetail b={sel} />
                  {sel.runes ? <RunesDetail page={sel.runes} runes={runes} /> : <p className="muted small-note">Pas de runes avec ce stuff (débloqué avant l'ajout des runes) : runes libres.</p>}
                </div>
              )}
            </>
          ) : <p className="muted">{card.pendingBuilds ? "Ton stuff sera tiré à la prochaine Synchro." : "Aucun stuff pour l'instant."}</p>}
          <p className="muted small-note">Finir la partie avec les 3 objets d'un de ces stuffs (2 si elle dure moins de 25 min) et sa rune principale rapporte +{state.rules.xp.build} XP.</p>

          {top && (
            <>
              <h4>À débloquer</h4>
              <p className="muted small-note" style={{ marginTop: 0 }}>
                {locked.length
                  ? `${locked.length} stuff${locked.length > 1 ? "s" : ""} (objets + runes) joué${locked.length > 1 ? "s" : ""} au moins 10 fois ce patch, tiré${locked.length > 1 ? "s" : ""} au hasard à chaque capture ou plan.`
                  : "Tous les stuffs joués au moins 10 fois ce patch sont débloqués."}
                {top.source === "ddragon" && " Stuffs types pour l'instant : le site de stats ne répond pas."}
              </p>
              {mine && plans > 0 && locked.length > 0 && (
                <button className="btn small" disabled={busy} onClick={() => send("useBuildPlan", { champ: card.champ })}>Débloquer un stuff au hasard (1 plan)</button>
              )}
              {mine && !plans && locked.length > 0 && <p className="muted small-note">Monte de niveau pour gagner des plans de stuff, ou recapture ce champion.</p>}
            </>
          )}
          {!top && <p className="muted">Chargement des stuffs les plus joués…</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
type CardT = NonNullable<PublicState["players"][number]["collection"]>["cards"][number];

/** "Choix du mode" token: launch one of the app's game modes for the next game. */
function ModeChoice({ state, send, busy }: Ctx) {
  const [theme, setTheme] = useState("");
  return (
    <div className="mode-choice">
      <p className="muted" style={{ marginTop: 0 }}>Choisis le mode de la prochaine game : il est lancé tout de suite pour toute la villa.</p>
      {state.rules.modes.map((m) => (
        <div key={m.key} className="mode-row">
          <div><b>{m.label}</b><div className="muted small-note">{m.hint}</div></div>
          {m.key === "theme" && (
            <HexSelect label="Thème" value={theme} onChange={setTheme}
              options={[{ value: "", label: "Au hasard" }, ...state.themes.map((t) => ({ value: t.key, label: t.label }))]} />
          )}
          <button className="btn small" disabled={busy || (m.key === "draft" && !!state.draft) || (m.key === "bet" && !!state.bet)}
            onClick={() => send("useMode", { mode: m.key, theme: m.key === "theme" ? theme : undefined })}>Lancer</button>
        </div>
      ))}
    </div>
  );
}

/** "Monde": every player's journey from the villa to the summit, on one 3D relief map. */
function WorldTab({ state, me, send }: Ctx) {
  const [theme] = useTheme();
  const [gl, setGl] = useState(true);
  useEffect(() => setGl(webglOk()), []);
  const players = useMemo(() => state.players.map((p) => {
    const col = p.collection;
    const best = [...(col?.cards ?? [])].sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0))[0];
    return {
      puuid: p.puuid,
      name: p.gameName,
      avatar: avatar(state, { profileIcon: p.profileIcon, lastChampion: state.leaderboard.find((r) => r.puuid === p.puuid)?.lastChampion }),
      xp: col?.xp ?? 0,
      level: col?.level ?? 1,
      cards: (col?.cards.length ?? 0) + (col?.gifts.length ?? 0),
      mvps: col?.mvps ?? 0,
      bestChamp: best && (best.xp ?? 0) > 0 ? { id: best.champ, name: champLabel(state, best.champ), level: best.level.level } : undefined,
      me: p.puuid === me,
      region: col?.region,
      seen: col?.spots,
    };
  }), [state, me]);
  const regions = useMemo(
    () => Object.fromEntries(Object.entries(state.regions).map(([id, r]) => [id, { ...r, champs: r.champs.map((c) => champLabel(state, c)) }])),
    [state],
  );
  return (
    <div className="layout">
      <section className="blk wide">
        {gl ? (
          <VillaMap
            players={players}
            dex={state.teamDex.length}
            milestones={state.teamMilestones}
            night={theme === "dark"}
            eggs={me ? state.players.find((p) => p.puuid === me)?.collection?.eggs ?? [] : undefined}
            eggRewards={state.eggRewards}
            onEgg={(id) => send("findEgg", { egg: id })}
            spots={state.mapSpots}
            regions={regions}
          />
        ) : (
          <div className="err">Ton appareil ne peut pas afficher la carte en 3D.</div>
        )}
        <p className="muted" style={{ marginTop: 10 }}>
          Chacun monte de la villa jusqu'au sommet du Mont Targon (niveau 13, environ 40 games) en gagnant de l'XP ; les pions avancent quand vous progressez.
          La région où se trouve ton pion double tes chances de capturer ses champions (clique sur son nom pour la liste). Sur la route, tu croises des
          champions (leur stuff le plus joué t'est imposé à la game suivante) et des lieux qui fixent le mode de la game suivante pour toute la villa. Les phares s'allument quand la collection de la villa
          atteint {state.teamMilestones.map((m) => m.n).join(", ")} champions. Des secrets sont cachés sur la carte : clique dessus pour gagner de l'XP. Fais glisser pour tourner, pince ou molette pour zoomer, deux doigts pour te déplacer.
        </p>
      </section>
    </div>
  );
}

function CollectionTab(ctx: Ctx) {
  const { state, me, send, busy } = ctx;
  const mine = state.players.find((p) => p.puuid === me);
  const col = mine?.collection;
  const [sheet, setSheet] = useState<{ puuid: string; champ: string }>();
  const [gift, setGift] = useState({ champ: "", target: "" });
  const R = state.rules;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const isPool = !!mine?.pool.length;
  const nameOf = (puuid?: string) => name(state, puuid);

  if (!state.collectionOn) {
    return (
      <div className="layout">
        <Holo className="gold">
          <h3>Collection de champions</h3>
          <p className="muted">
            Chacun reçoit un champion au hasard. Tu ne progresses (points, XP, captures) qu'en jouant un champion de ta collection,
            ou celui qu'on t'impose. Chaque kill a {pct(R.capture.kill)} de chances de capturer le champion tué ({pct(R.capture.assist)} sur une assist),
            avec une capture garantie après {R.capture.pity} kills sans rien.
          </p>
          <button className="btn gold" disabled={busy} onClick={() => send("startCollection")}>Lancer la collection (tirer les champions de départ)</button>
        </Holo>
      </div>
    );
  }

  return (
    <div className="layout coll-layout">
      {state.mode && (
        <Holo className="gold wide">
          <div className="row spread">
            <span><b>{nameOf(state.mode.by)}</b> impose le mode : <b>{state.mode.mode}</b></span>
            <button className="btn ghost small" disabled={busy} onClick={() => send("clearMode")}>Terminé</button>
          </div>
        </Holo>
      )}

      {!mine ? <div className="err wide">Choisis qui tu es (menu « Qui es-tu ? ») pour voir ta collection.</div> : (
        <section className="blk">
          <Title icon="star">Mon niveau</Title>
          <Holo>
            <div className="row spread">
              <span className="lvl">Niveau <b>{col?.level ?? 1}</b></span>
              <span className="muted">{col?.into ?? 0} / {col?.need ?? 300} XP</span>
            </div>
            <div className="bar"><div style={{ width: `${((col?.into ?? 0) / (col?.need ?? 300)) * 100}%` }} /></div>
            <div className="chips" style={{ marginTop: 10 }}>
              <span className="chip">Plans de stuff : {col?.tokens.build ?? 0}</span>
              <span className="chip">Impositions : {col?.tokens.impose ?? 0}</span>
              <span className="chip">Choix du mode : {col?.tokens.mode ?? 0}</span>
              <span className="chip">MVP : {col?.mvps ?? 0}</span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              Chaque niveau donne un plan de stuff (débloque un stuff sur le champion de ton choix), tous les {R.imposeEvery} niveaux un jeton d'imposition,
              tous les {R.modeEvery} MVP un choix du mode. XP : partie {R.xp.game}, victoire {R.xp.win}, kill {R.xp.kill}, assist {R.xp.assist},
              capture {R.xp.capture}, stuff de la carte respecté {R.xp.build}, MVP {R.xp.mvp}.
            </p>
            {!isPool && (
              <p className="muted" style={{ marginBottom: 0 }}>Prochaine capture garantie dans {Math.max(1, R.capture.pity - (col?.pity ?? 0))} kill(s).</p>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              Bonus de capture : ×{R.regionBonus} sur les champions de la région où tu es sur la carte
              {col?.region && state.regions[col.region] ? <> (en ce moment <b>{state.regions[col.region].name}</b>)</> : null}, et sur tes séries de kills sans mourir
              {" "}({R.streaks.map((x) => `${x.at} kills ×${String(x.mult).replace(".", ",")}`).join(", ")}).
            </p>
            {(() => {
              const next = state.mapSpots.find((sp) => !col?.spots.includes(sp.id) && sp.level > (col?.level ?? 1));
              return next ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Prochain lieu sur la carte : <b>{next.name}</b> au niveau {next.level}. {next.text}
                </p>
              ) : null;
            })()}
          </Holo>
        </section>
      )}

      {state.mvpOrder?.by === me && (
        <section className="blk">
          <Title icon="rank">Ordre du MVP</Title>
          <Holo className="gold">
            <p className="muted" style={{ marginTop: 0 }}>Tu as été MVP : choisis le champion, le rôle et éventuellement le stuff de {nameOf(state.mvpOrder!.target)} pour sa prochaine partie.</p>
            <ImposeForm {...ctx} kind="mvpOrder" />
          </Holo>
        </section>
      )}
      {!!col?.tokens.impose && (
        <section className="blk">
          <Title icon="chain">Imposer</Title>
          <Holo><ImposeForm {...ctx} kind="impose" /></Holo>
        </section>
      )}
      {!!col?.tokens.mode && (
        <section className="blk">
          <Title icon="games">Choix du mode</Title>
          <Holo>
            <ModeChoice {...ctx} />
          </Holo>
        </section>
      )}

      {state.imposed.length > 0 && (
        <section className="blk">
          <Title icon="scroll">Impositions pour la prochaine partie</Title>
          <Holo>
            {state.imposed.map((x) => (
              <div key={x.id} className="ledger-row">
                <span>
                  <b>{nameOf(x.target)}</b>{" "}
                  <span className="muted">
                    {x.reason === "map"
                      ? `stuff le plus joué de ${x.from ?? "la rencontre"}, quel que soit le champion`
                      : <>{[x.champ && champLabel(state, x.champ), x.role && (state.roles[x.role] ?? x.role)].filter(Boolean).join(", ")} (par {nameOf(x.by)}{x.reason === "mvp" ? ", MVP" : ""})</>}
                  </span>
                  {x.build && <> <BuildRow state={state} build={x.build} /></>}
                </span>
                <button className="btn ghost small" disabled={busy} onClick={() => send("cancelImpose", { id: x.id })}>Retirer</button>
              </div>
            ))}
            <p className="muted" style={{ marginBottom: 0 }}>Un champion imposé compte même s'il n'est pas dans ta collection.</p>
          </Holo>
        </section>
      )}

      {mine && isPool && (
        <section className="blk">
          <Title icon="bolt">Objectifs par rôle</Title>
          <Holo>
            <p className="muted" style={{ marginTop: 0 }}>Avec {mine.pool.join(" et ")}, tu progresses en atteignant ces objectifs selon le rôle joué : +{R.xp.goal} XP chacun.</p>
            <div className="goal-table">
              <span /><b>Dégâts/min</b><b>CS/min</b><b>Morts max</b><b>Vision/min</b>
              {Object.entries(R.roleGoals).map(([r, g]) => (
                <Fragment key={r}><b>{state.roles[r] ?? r}</b><span>{g.dmg}</span><span>{g.cs}</span><span>{g.deaths}</span><span>{g.vision}</span></Fragment>
              ))}
            </div>
            {!!col?.gifts.length && (
              <div className="stack" style={{ marginTop: 12 }}>
                <b>Cartes à offrir</b>
                <div className="row wrap">
                  {col.gifts.map((g, i) => (
                    <button key={g + i} className={`chip-btn ${gift.champ === g ? "on" : ""}`} onClick={() => setGift({ ...gift, champ: g })}>
                      <img src={icon(state.ddVersion, g)} alt="" width={22} height={22} style={{ borderRadius: "50%" }} /> {champLabel(state, g)}
                    </button>
                  ))}
                </div>
                <div className="row">
                  <HexSelect label="À qui ?" placeholder="Coéquipier" value={gift.target} onChange={(v) => setGift({ ...gift, target: v })}
                    options={state.players.filter((p) => p.puuid !== me && !p.pool.length).map((p) => ({ value: p.puuid, label: p.gameName }))} />
                  <button className="btn" disabled={busy || !gift.champ || !gift.target} onClick={async () => { if (await send("giftCard", gift)) setGift({ champ: "", target: "" }); }}>Offrir</button>
                </div>
              </div>
            )}
          </Holo>
        </section>
      )}

      {mine && (
        <section className="blk wide">
          <Title icon="scroll">Ma collection ({col?.cards.length ?? 0})</Title>
          {!col?.cards.length ? (
            <Holo><button className="btn gold" disabled={busy} onClick={() => send("drawStarter")}>{isPool ? "Créer mes cartes" : "Tirer mon champion de départ"}</button></Holo>
          ) : (
            <div className="card-grid">
              {col!.cards.map((c) => (
                <CardTile key={c.champ} state={state} card={c} onOpen={() => setSheet({ puuid: mine.puuid, champ: c.champ })} />
              ))}
            </div>
          )}
          {mine.allowed && mine.allowed.length > (col?.cards.length ?? 0) && (
            <p className="muted">Pour la prochaine partie, tu peux aussi jouer : {mine.allowed.filter((a) => !col?.cards.some((c) => c.champ === a)).map((a) => champLabel(state, a)).join(", ")}.</p>
          )}
        </section>
      )}

      {sheet && (() => {
        const owner = state.players.find((p) => p.puuid === sheet.puuid);
        const card = owner?.collection?.cards.find((c) => c.champ === sheet.champ);
        return card ? <ChampSheet state={state} card={card} mine={owner!.puuid === me} plans={owner!.puuid === me ? col?.tokens.build ?? 0 : 0} send={send} busy={busy} onClose={() => setSheet(undefined)} /> : null;
      })()}

      <section className="blk wide">
        <Title icon="users">Collection de la villa ({state.teamDex.length})</Title>
        <Holo>
          <div className="stack">
            {state.teamMilestones.map((m) => (
              <div key={m.n}>
                <div className="row spread"><span>{m.n} champions : {m.label}</span><span className="muted">{m.done ? "✓" : `${Math.min(state.teamDex.length, m.n)} / ${m.n}`}</span></div>
                <div className="bar"><div style={{ width: `${Math.min(100, (state.teamDex.length / m.n) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="dex">
            {state.teamDex.map((c) => <img key={c} src={icon(state.ddVersion, c)} alt={champLabel(state, c)} title={champLabel(state, c)} width={36} height={36} />)}
          </div>
          <div className="stack" style={{ marginTop: 12 }}>
            {state.players.filter((p) => p.puuid !== me).map((p) => (
              <div key={p.puuid} className="ledger-row">
                <span><b>{p.gameName}</b> <span className="muted">niveau {p.collection?.level ?? 1}</span></span>
                <span className="mini-dex">
                  {p.pool.length ? <span className="muted">Pool : {p.pool.join(", ")}</span>
                    : (p.collection?.cards ?? []).map((c) => (
                      <button key={c.champ} className="mini-card" onClick={() => setSheet({ puuid: p.puuid, champ: c.champ })} aria-label={`Fiche de ${champLabel(state, c.champ)}`}>
                        <img src={icon(state.ddVersion, c.champ)} alt="" title={`${champLabel(state, c.champ)} (${R.tiers[c.tier]}, niveau ${c.level.level})`} width={26} height={26} className={`tier-${c.tier}`} />
                      </button>
                    ))}
                </span>
              </div>
            ))}
          </div>
        </Holo>
      </section>
    </div>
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
    <div className="layout bingo-layout">
      <section className="blk bingo-main">
      <Title icon="bingo">Bingo</Title>
      <p className="muted" style={{ marginTop: -4 }}>
        Les cases se cochent toutes seules après chaque game. Case +{P.bingoCell}, ligne +{P.bingoLine}, carton plein +{P.bingoFull}.
      </p>
      <div className="bingo-pick">
        <HexSelect label="Grille de" value={who ?? ""} onChange={setWho}
          options={state.players.map((x) => ({ value: x.puuid, label: x.gameName }))} />
      </div>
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
      </section>
      <section className="blk bingo-side">
        <Title icon="rank">Cartons</Title>
        <Holo>
          {[...state.players].sort((x, y) => y.bingoScore.points - x.bingoScore.points).map((x) => (
            <button key={x.puuid} className={`bingo-who ${x.puuid === who ? "on" : ""}`} onClick={() => setWho(x.puuid)}>
              <span>{x.gameName}</span>
              <span className="bar"><div style={{ width: `${(x.bingoScore.count / 16) * 100}%` }} /></span>
              <b>{x.bingoScore.points}</b>
            </button>
          ))}
        </Holo>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Games                                                             */
/* ---------------------------------------------------------------- */

function Games({ state }: Ctx) {
  const [open, setOpen] = useState<string>();
  // Oldest first: the weekend reads from top to bottom, game 1 first.
  const games = useMemo(() => [...state.matches].sort((a, b) => a.start - b.start), [state.matches]);
  const days = useMemo(() => {
    const out: { key: string; label: string; games: { m: Match; n: number }[] }[] = [];
    games.forEach((m, i) => {
      const d = new Date(m.start);
      const key = d.toDateString();
      let day = out.find((x) => x.key === key);
      if (!day) out.push((day = { key, label: d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }), games: [] }));
      day.games.push({ m, n: i + 1 });
    });
    return out;
  }, [games]);
  const wins = games.filter((m) => gameResult(m) === "win").length;
  const losses = games.filter((m) => gameResult(m) === "lose").length;
  const minutes = Math.round(games.reduce((n, m) => n + m.duration, 0) / 60);
  const sel = games.findIndex((m) => m.id === open);
  return (
    <>
      <Title icon="games">Historique des games</Title>
      {games.length === 0 && <Holo><span className="muted">Aucune game depuis le début du week-end.</span></Holo>}
      {games.length > 0 && (
        <div className="gh-summary">
          <span><b>{games.length}</b><small>Games</small></span>
          <span><b className="win">{wins}</b><small>Victoires</small></span>
          <span><b className="lose">{losses}</b><small>Défaites</small></span>
          <span><b>{Math.floor(minutes / 60)}h{String(minutes % 60).padStart(2, "0")}</b><small>De jeu</small></span>
        </div>
      )}
      {days.map((day) => (
        <section key={day.key} className="gh-day">
          <h3 className="gh-day-title">{day.label}</h3>
          <ol className="gh-timeline">
            {day.games.map(({ m, n }) => <GameRow key={m.id} state={state} m={m} n={n} onOpen={() => setOpen(m.id)} />)}
          </ol>
        </section>
      ))}
      {sel >= 0 && <GameSheet state={state} m={games[sel]} n={sel + 1} onClose={() => setOpen(undefined)} />}
    </>
  );
}

const ROLE_FR: Record<string, string> = { TOP: "Haut", JUNGLE: "Jungle", MIDDLE: "Milieu", BOTTOM: "Bas", UTILITY: "Support" };
const modeLabel = (mode: string) => (mode === "CLASSIC" ? "Faille de l'invocateur" : mode === "ARAM" ? "ARAM" : mode === "CHERRY" ? "Arena" : mode.charAt(0) + mode.slice(1).toLowerCase());
const hhmm = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const mins = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const kNum = (n?: number) => (n == null ? "–" : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}k` : String(n));
/** Result of the game for the villa: all our players won, all lost, or we played against each other. */
function gameResult(m: Match): "win" | "lose" | "split" {
  if (m.tracked.every((t) => t.win)) return "win";
  if (m.tracked.every((t) => !t.win)) return "lose";
  return "split";
}
const RESULT_LABEL = { win: "Victoire", lose: "Défaite", split: "Villa contre villa" };

function GameRow({ state, m, n, onOpen }: { state: PublicState; m: Match; n: number; onOpen: () => void }) {
  const res = gameResult(m);
  const caps = m.tracked.reduce((x, t) => x + (t.captures?.length ?? 0), 0);
  const pentas = m.tracked.filter((t) => t.pentas);
  return (
    <li className={`gh-item ${res}`}>
      <span className="gh-node" aria-hidden />
      <button className="gh-card" onClick={onOpen} aria-label={`Game ${n}, ${RESULT_LABEL[res]}, voir le détail`}>
        <div className="gh-head">
          <span className="gh-num">Game {n}</span>
          <span className={`gh-res ${res}`}>{RESULT_LABEL[res]}</span>
          <span className="gh-meta">{hhmm(m.start)} · {Math.round(m.duration / 60)} min · {modeLabel(m.mode)}</span>
        </div>
        <div className="gh-players">
          {m.tracked.map((t) => (
            <span key={t.puuid} className={`gh-p ${t.win ? "w" : "l"}`}>
              <img className="champ-img" src={icon(state.ddVersion, t.champion)} alt={champLabel(state, t.champion)} />
              <span className="gh-p-txt">
                <b>{name(state, t.puuid)}{m.mvp === t.puuid && <span className="gh-mvp">MVP</span>}</b>
                <span className="kda">{t.k}/{t.d}/{t.a}</span>
              </span>
            </span>
          ))}
        </div>
        {(caps > 0 || pentas.length > 0) && (
          <div className="gh-foot">
            {pentas.map((t) => <span key={t.puuid} className="gh-tag penta">Pentakill · {name(state, t.puuid)}</span>)}
            {caps > 0 && <span className="gh-tag cap">{caps} capture{caps > 1 ? "s" : ""}</span>}
          </div>
        )}
        <span className="gh-more" aria-hidden>Détail ›</span>
      </button>
    </li>
  );
}

const CAPTURE_LABEL = { new: "Nouvelle carte", upgrade: "Carte améliorée", gift: "Carte à offrir" };

function GameSheet({ state, m, n, onClose }: { state: PublicState; m: Match; n: number; onClose: () => void }) {
  const names = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const res = gameResult(m);
  const star = m.tracked.find((t) => t.puuid === m.mvp) ?? m.tracked[0];
  const hasDetail = m.tracked.some((t) => t.items);
  // Both teams, villa players and the others together.
  const teams = m.others
    ? [100, 200].map((team) => {
        const ours = m.tracked.filter((t) => t.team === team).map((t) => ({ champion: t.champion, k: t.k, d: t.d, a: t.a, win: t.win, who: name(state, t.puuid) }));
        const rest = m.others!.filter((o) => o.team === team).map((o) => ({ ...o, who: undefined as string | undefined }));
        const all = [...ours, ...rest];
        return { team, all, kills: all.reduce((x, p) => x + p.k, 0), win: all[0]?.win };
      }).filter((t) => t.all.length)
    : undefined;
  const spotName = (id: string) => state.mapSpots.find((s) => s.id === id)?.name ?? id;
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="hx-backdrop champ-backdrop" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Détail de la game ${n}`} className={`champ-sheet game-sheet ${res}`} onClick={(e) => e.stopPropagation()}>
        <div className="champ-hero game-hero" style={{ backgroundImage: `url(${splash(star.champion)})` }}>
          <button className="champ-close" onClick={onClose} aria-label="Fermer">×</button>
          <div className="champ-hero-txt">
            <span className={`gh-res ${res}`}>{RESULT_LABEL[res]}</span>
            <h2>Game {n}</h2>
            <small>
              {new Date(m.start).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à {hhmm(m.start)} · {mins(m.duration)} · {modeLabel(m.mode)}
            </small>
          </div>
          {teams && teams.length === 2 && (
            <div className="game-score" aria-label="Score en kills">
              <b className={teams[0].win ? "win" : "lose"}>{teams[0].kills}</b>
              <span>–</span>
              <b className={teams[1].win ? "win" : "lose"}>{teams[1].kills}</b>
            </div>
          )}
        </div>
        <div className="champ-body">
          <h4>La villa</h4>
          {m.tracked.map((t) => (
            <article key={t.puuid} className={`gd-player ${t.win ? "w" : "l"}`}>
              <div className="gd-top">
                <img className="gd-champ" src={icon(state.ddVersion, t.champion)} alt="" width={52} height={52} />
                <div className="gd-who">
                  <b>{name(state, t.puuid)}</b>
                  <span className="muted">{champLabel(state, t.champion)}{t.position && ROLE_FR[t.position] ? ` · ${ROLE_FR[t.position]}` : ""}</span>
                  <span className="gd-tags">
                    {m.mvp === t.puuid && <span className="gh-tag mvp">MVP</span>}
                    {m.boulet === t.puuid && <span className="gh-tag boulet">Boulet</span>}
                    {t.pentas ? <span className="gh-tag penta">Pentakill</span> : null}
                    {t.counted === false && <span className="gh-tag off">Hors collection : non comptée</span>}
                  </span>
                </div>
                <div className="gd-kda">
                  <b className="kda">{t.k} / <span className="lose">{t.d}</span> / {t.a}</b>
                  <small>KDA {t.d ? ((t.k + t.a) / t.d).toFixed(1).replace(".", ",") : "parfait"}</small>
                </div>
              </div>
              {t.cs != null && (
                <div className="gd-stats">
                  <span><b>{t.cs}</b><small>CS</small></span>
                  <span><b>{kNum(t.gold)}</b><small>Or</small></span>
                  <span><b>{kNum(t.damage)}</b><small>Dégâts</small></span>
                  <span><b>{t.vision ?? "–"}</b><small>Vision</small></span>
                </div>
              )}
              {t.items && (
                <div className="gd-build" aria-label="Stuff de fin de partie">
                  {t.keystone != null && runes[t.keystone] && <img className="ks" src={runes[t.keystone].icon} alt={runes[t.keystone].name} title={runes[t.keystone].name} width={30} height={30} />}
                  {t.items.map((id, i) => <img key={`${id}-${i}`} src={itemIcon(state.ddVersion, id)} alt={names[id] ?? ""} title={names[id]} width={30} height={30} />)}
                  {t.items.length === 0 && <span className="muted">Aucun objet</span>}
                </div>
              )}
              {(t.points || t.xp || t.captures?.length || t.spots?.length) ? (
                <div className="gd-gains">
                  {t.points ? <span className="gh-tag pts">+{t.points} pts</span> : null}
                  {t.xp ? <span className="gh-tag xp">+{t.xp} XP</span> : null}
                  {t.captures?.map((c, i) => (
                    <span key={i} className={`gd-cap ${c.result}`}>
                      <img src={icon(state.ddVersion, c.champ)} alt="" width={22} height={22} />
                      {champLabel(state, c.champ)} <small>{CAPTURE_LABEL[c.result]}</small>
                    </span>
                  ))}
                  {t.spots?.map((s) => <span key={s} className="gh-tag spot">Atteint : {spotName(s)}</span>)}
                </div>
              ) : null}
            </article>
          ))}
          {!hasDetail && <p className="muted small-note">Game enregistrée avant le détail : stuff, stats et captures ne sont pas disponibles.</p>}

          {teams && (
            <>
              <h4>Les deux équipes</h4>
              <div className="gd-teams">
                {teams.map((tm) => (
                  <div key={tm.team} className={`gd-team ${tm.win ? "w" : "l"}`}>
                    <small>{tm.team === 100 ? "Côté bleu" : "Côté rouge"} · {tm.win ? "Victoire" : "Défaite"}</small>
                    {tm.all.map((p, i) => (
                      <span key={i} className={`gd-mate ${p.who ? "ours" : ""}`}>
                        <img className="champ-img" src={icon(state.ddVersion, p.champion)} alt="" />
                        <span>{p.who ?? champLabel(state, p.champion)}</span>
                        <span className="kda">{p.k}/{p.d}/{p.a}</span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}

          {m.notes.length > 0 && (
            <>
              <h4>Ce qui s&apos;est passé</h4>
              <ul className="gd-notes">{m.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </>
          )}
          {m.boulet && m.gage && <div className="gage">Gage pour <b>{name(state, m.boulet)}</b> : {m.gage}</div>}
        </div>
      </div>
    </div>,
    document.body,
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
  const [linking, setLinking] = useState<string>();
  const [altId, setAltId] = useState("");
  const [special, setSpecial] = useState<string>();
  const [poolText, setPoolText] = useState("");
  const [start, setStart] = useState(state.config.startTime);
  // Follow the saved value (another phone may change it, or a save may be refused).
  useEffect(() => setStart(state.config.startTime), [state.config.startTime]);
  const c = state.config;
  const keyAge = c.keyUpdatedAt ? (Date.now() - c.keyUpdatedAt) / 3600_000 : undefined;

  return (
    <>
      <Title icon="settings">Réglages</Title>
      <div className="stack admin-grid">
        <ThemePicker />
        <OverlaySetup />
        {!c.persistent && (
          <div className="err">
            Pas de base de données branchée : les données ne sont pas sauvegardées durablement. Sur Vercel, crée une base « Neon » gratuite dans Storage et connecte-la (voir le README).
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
            <div key={p.puuid} className="player-adm">
              <div className="row spread">
                <span className="row" style={{ gap: 10, minWidth: 0 }}>
                  <span className="lb-ava sm" style={p.profileIcon != null ? { backgroundImage: `url(${profileIcon(state.ddVersion, p.profileIcon)})` } : undefined} aria-hidden="true" />
                  <span>{p.gameName}<span className="muted">#{p.tagLine}</span></span>
                </span>
                {confirming === p.puuid ? (
                  <span className="row">
                    <button className="btn gold" disabled={busy} onClick={() => { setConfirming(undefined); send("removePlayer", { puuid: p.puuid }); }}>Confirmer</button>
                    <button className="btn ghost" onClick={() => setConfirming(undefined)}>Non</button>
                  </span>
                ) : (
                  <span className="row">
                    <button className="btn ghost" disabled={busy} onClick={() => { setLinking(linking === p.puuid ? undefined : p.puuid); setAltId(""); }} aria-expanded={linking === p.puuid}>+ Compte</button>
                    <button className="btn ghost" disabled={busy} onClick={() => { setSpecial(special === p.puuid ? undefined : p.puuid); setPoolText(p.pool.join(", ")); }} aria-expanded={special === p.puuid}>Spécial</button>
                    <button className="btn ghost" disabled={busy} onClick={() => setConfirming(p.puuid)}>Retirer</button>
                  </span>
                )}
              </div>
              {(p.pool.length > 0 || p.birthday) && (
                <div className="alts">
                  {p.pool.length > 0 && <span className="alt-chip pool"><Icon name="crystal" size={14} />Champions : {p.pool.join(", ")}</span>}
                  {p.birthday && <span className="alt-chip pool">🎂 Anniversaire</span>}
                </div>
              )}
              {special === p.puuid && (
                <div className="special">
                  <label className="muted" htmlFor={`pool-${p.puuid}`}>Champions imposés (séparés par des virgules, vide = tous)</label>
                  <input id={`pool-${p.puuid}`} className="field" placeholder="Veigar, Urgot" value={poolText} onChange={(e) => setPoolText(e.target.value)} />
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>Roulette : un de ces champions et un poste au hasard. Contrats et bingo : défis sur ces champions. Thèmes : dispense tant qu&apos;un de ces champions est joué.</p>
                  <div className="row wrap">
                    <button className={`chip-btn ${p.birthday ? "on" : ""}`} disabled={busy} onClick={() => send("setSpecial", { puuid: p.puuid, birthday: !p.birthday })} aria-pressed={p.birthday}>🎂 Anniversaire</button>
                    <button className="btn gold" disabled={busy} onClick={async () => { if (await send("setSpecial", { puuid: p.puuid, pool: poolText.split(",").map((x) => x.trim()) })) { setSpecial(undefined); setMsg({ ok: true, text: `Réglages de ${p.gameName} enregistrés` }); } }}>Enregistrer</button>
                  </div>
                </div>
              )}
              {p.alts.length > 0 && (
                <div className="alts">
                  {p.alts.map((a) => (
                    <span key={a.puuid} className="alt-chip">
                      <Icon name="chain" size={14} />
                      {a.gameName}<span className="muted">#{a.tagLine}</span>
                      <button aria-label={`Délier ${a.gameName}`} disabled={busy} onClick={() => send("removeAccount", { puuid: p.puuid, alt: a.puuid })}>×</button>
                    </span>
                  ))}
                </div>
              )}
              {linking === p.puuid && (
                <div className="row" style={{ marginTop: 8 }}>
                  <input className="field" placeholder="AutreCompte#EUW" value={altId} onChange={(e) => setAltId(e.target.value)} aria-label={`Autre compte de ${p.gameName}`} autoFocus />
                  <button className="btn gold" disabled={busy || !altId} onClick={async () => { if (await send("addAccount", { puuid: p.puuid, riotId: altId })) { setAltId(""); setLinking(undefined); setMsg({ ok: true, text: `Compte lié à ${p.gameName}` }); } }}>Lier</button>
                </div>
              )}
            </div>
          ))}
          <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>« + Compte » lie un autre compte Riot à un joueur : ses games comptent pour ce joueur.</p>
          <div className="row" style={{ marginTop: 8 }}>
            <input id="riot-id" className="field" placeholder="Pseudo#EUW" value={riotId} onChange={(e) => setRiotId(e.target.value)} aria-label="Riot ID" />
            <button className="btn gold" disabled={busy || !riotId} onClick={async () => { if (await send("addPlayer", { riotId })) { setRiotId(""); setMsg({ ok: true, text: "Invocateur ajouté" }); } }}>Ajouter</button>
          </div>
        </Holo>

        <Holo>
          <h3>Serveur et début du week-end</h3>
          <label className="muted" htmlFor="region">Région Riot</label>
          <HexSelect id="region" label="Région Riot" value={c.regional} onChange={(v) => send("setConfig", { regional: v })}
            options={[
              { value: "europe", label: "Europe", hint: "EUW, EUNE, TR, RU" },
              { value: "americas", label: "Amériques", hint: "NA, BR, LAN, LAS" },
              { value: "asia", label: "Asie", hint: "KR, JP" },
              { value: "sea", label: "SEA / Océanie" },
            ]} />
          <label className="muted" htmlFor="start" style={{ display: "block", marginTop: 10 }}>Seules les games après cette date comptent</label>
          <div className="row">
            <HexDateTime id="start" label="Début du week-end" value={start} onChange={setStart}
              onCommit={async (t) => { if (await send("setConfig", { startTime: t })) setMsg({ ok: true, text: "Date de début enregistrée" }); }} />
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

/** The villa's current run of results, newest game first: a game counts as won if one of us won it. */
function villaStreak(matches: { tracked: { win: boolean }[] }[]) {
  const res = matches.filter((m) => m.tracked.length).map((m) => m.tracked.some((t) => t.win));
  let n = 0;
  while (n < res.length && res[n] === res[0]) n++;
  return { n, win: !!res[0] };
}
