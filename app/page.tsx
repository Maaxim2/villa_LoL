"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { Ceremony } from "./fx-scenes";
import type { ActionState, PublicState } from "@/lib/state";
import { HexSelect } from "./controls";
import { hasResults, WeekendBar, WeekendSettings, WeekendStats } from "./weekends";
import { CircuitBackground, useTheme } from "./theme";
import { CityEmblem, ChemCore } from "./city-emblem";
import { examples, previewAtLevel } from "./card-preview";
import { CARD_RANKS, CHALLENGER_WINS, MAX_MARKS, type CardRankGain } from "@/lib/card-rank";
import { champKey } from "@/lib/collection";
import { RankChange, RankPanel } from "./card-progression";
import { CardFrame, MasteryLight, MasterySeal, SheetFrame } from "./card-ornaments";
import { HeistPanel, HeistPairs } from "./heist";
import { Atlas } from "./map/Atlas";
import { Dial, Halo, HexCore, HexLoader, Icon, MiniCore, RankEmblem, reduceMotion, type CoreMood, type IconName } from "./hextech";
import { parseNote, type NoteIcon } from "@/lib/notes";

type Tab = "lb" | "monde" | "defis" | "cartes" | "games" | "admin";
type Send = (type: string, extra?: Record<string, unknown>) => Promise<ActionState | undefined>;
type Match = PublicState["matches"][number];

// Cinematics (three.js), loaded only when needed. No sound in the app for now.
const MatchReport = dynamic(()=>import("./match-report").then(m=>m.MatchReport),{ssr:false});
const CinemaCeremony = dynamic(() => import("./holo/oscars").then((m) => m.CinemaCeremony), { ssr: false });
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

const ICONS: Record<Tab, IconName> = { lb: "rank", monde: "map", defis: "challenge", cartes: "scroll", games: "games", admin: "settings" };

const TABS: { id: Tab; label: string; long: string }[] = [
  { id: "monde", label: "Monde", long: "Monde" },
  { id: "lb", label: "Rang", long: "Classement" },
  { id: "defis", label: "Défis", long: "Défis" },
  { id: "cartes", label: "Cartes", long: "Collection" },
  { id: "games", label: "Parties", long: "Historique" },
];

/* ---------------------------------------------------------------- */
/* App shell                                                         */
/* ---------------------------------------------------------------- */

export default function Home() {
  const [state, setState] = useState<PublicState>();
  const [archive, setArchive] = useState<PublicState>();
  const [opening, setOpening] = useState(false);
  const archiveRequest = useRef(0);
  // The map is the heart of the app: it is always the screen you land on.
  const [tab, setTab] = useState<Tab>("monde");
  const [me, setMeState] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reveal, setReveal] = useState<Match>();
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const loadId = useRef(0);

  useEffect(() => {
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
      document.removeEventListener("pointerdown", down);
    };
  }, []);

  useEffect(() => {
    const view=new URLSearchParams(location.search).get("vue");
    if (view === "cartes") setTab("cartes");
    if (view === "bilan") setTab("games");
    setMeState(ls.get("villa:me"));
    setReady(true);
  }, []);

  const setMe = (v: string) => {
    setMeState(v);
    ls.set("villa:me", v);
  };
  const go = (t: Tab) => {
    setMsg(undefined);
    if (t !== "lb" && t !== "games" && t !== "cartes") {
      archiveRequest.current++;
      setOpening(false);
      setArchive(undefined);
    }
    setTab(t);
    const url = new URL(location.href);
    url.searchParams.delete("issue");
    url.searchParams.delete("rang");
    url.searchParams.delete("cadres");
    url.searchParams.delete("reperes");
    url.searchParams.delete("rencontre");
    url.searchParams.delete("region");
    if (t === "cartes") url.searchParams.set("vue", t);
    else url.searchParams.delete("vue");
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo({ top: 0 });
  };

  const settings = (section: "weekends" | "starter-roles") => {
    go("admin");
    requestAnimationFrame(() => {
      const target = document.getElementById(section);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView();
    });
  };

  const selectWeekend = async (id: number, fromSettings = false) => {
    setMsg(undefined);
    const request = ++archiveRequest.current;
    if (state?.weekend.id === id) {
      setArchive(undefined);
      setOpening(false);
      if (fromSettings) go("lb");
      return;
    }
    setOpening(true);
    try {
      const response = await fetch("/api/state?weekend=" + id, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const snapshot: PublicState = await response.json();
      if (archiveRequest.current !== request) return;
      setReveal(undefined);
      setArchive(snapshot);
      if (fromSettings) go("lb");
    } catch {
      if (archiveRequest.current === request) setMsg({ ok: false, text: "Cette archive est indisponible." });
    } finally {
      if (archiveRequest.current === request) setOpening(false);
    }
  };

  useEffect(() => {
    if (archive && !state?.archives.some(a => a.id === archive.weekend.id)) {
      setArchive(undefined);
      setMsg({ ok: false, text: "Cette archive a été supprimée." });
    }
  }, [archive, state]);

  // Show the end-of-game screen once per new game you played in.
  const checkNewGame = useCallback(
    (s: PublicState) => {
      const latest = s.matches[0];
      if (!me || archive || s.weekend.closedAt) return;
      const key = s.weekend.id === 1 ? "villa:seen" : "villa:seen:" + s.weekend.id;
      if (!latest) {
        // An empty history establishes a baseline for the first live game.
        ls.set(key,"empty");
        return;
      }
      const seen = ls.get(key);
      ls.set(key, latest.id);
      if (!seen || seen === latest.id) return;
      if (!latest.tracked.some((t) => t.puuid === me)) return;
      setReveal(latest);
    },
    [me, archive],
  );

  const load = useCallback(async () => {
    const request = ++loadId.current;
    const r = await fetch(`/api/state${me ? `?me=${me}` : ""}`, { cache: "no-store" }).catch(() => undefined);
    if (request !== loadId.current) return;
    setOffline(!r?.ok);
    if (!r?.ok) return;
    const s: PublicState = await r.json();
    if (request !== loadId.current) return;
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
    if (archive) return;
    setBusy(true);
    if (type === "sync") setSyncing(true);
    try {
      const r = await fetch("/api/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, me, password: ls.get("villa:admin"), ...extra, weekendId: state?.weekend.id }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, text: j.error ?? "Erreur" });
        if (r.status === 409) void load();
        return undefined;
      }
      loadId.current++; // Ignore a poll started before the gift or sync was saved.
      setState(j);
      checkNewGame(j);
      if (type === "giftCard") {
        const target = name(j, String(extra.target));
        const champ = champLabel(j, String(extra.champ));
        setMsg({ ok: true, text: j.giftResult === "plan" ? `${target} avait déjà ${champ} et reçoit un plan de stuff.` : `${target} a reçu la carte de ${champ}.` });
      }
      if (type === "sync" && !j.lastSyncError) {
        const fresh = j.matches.filter((m: Match) => !state?.matches.some((prev) => prev.id === m.id)).length;
        const pending = (j as PublicState).players.find(p => p.puuid === me)?.pendingCaptures?.length;
        setMsg({ ok: true, text: fresh ? `${fresh} nouvelle${fresh > 1 ? "s" : ""} partie${fresh > 1 ? "s" : ""}`
          : pending ? "En attente de validation. Relance la synchro après la publication de la partie par Riot." : "Aucune nouvelle partie" });
      }
      return j as ActionState;
    } catch {
      setMsg({ ok: false, text: "Pas de réseau. Réessaie dans un instant." });
      return undefined;
    } finally {
      setBusy(false);
      setSyncing(false);
    }
  };

  const view = archive ?? state;
  const ctx = view && { state: view, me, send, busy: busy || opening, setMsg };
  const streak = villaStreak(view?.matches ?? []);
  const mood: CoreMood = syncing ? "sync" : streak.n >= 2 ? (streak.win ? "streak" : "lose") : "calm";
  const [theme] = useTheme();
  const profile = state?.players.find((p) => p.puuid === me);
  const title = TABS.find((t) => t.id === tab)?.long;
  const readOnly = !!view?.weekend.closedAt;
  const waiting = !!state && !archive && !hasResults(state);
  const resultsTab = tab === "lb" || tab === "games" || tab === "cartes";

  return (
    <>
      {theme === "bright" && <CircuitBackground mood={mood} />}
      <header className="villa-top">
        <div className="mast">
          <button className="villa-brand" onClick={() => go("monde")} aria-label="Villa LoL · Monde">
            <CityEmblem theme={theme} mood={mood}/>
            <span className="wordmark">Villa <em>LoL</em><small>{theme==="zaun" ? "Zaun" : "Piltover"}</small></span>
          </button>
          <nav className="villa-nav" aria-label="Navigation">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined}>
                <Icon name={ICONS[t.id]} size={20} />
                <span className="short">{t.label}</span><span className="long">{t.long}</span>
              </button>
            ))}
          </nav>
          <div className="villa-tools">
            {!!state?.players.length && !readOnly && <>
              <button className="sync-button" aria-label="Synchroniser les parties" title={`Dernière synchro · ${ago(state.lastSync)}`}
                disabled={busy || opening} onClick={() => state.config.hasKey ? send("sync") : go("admin")}>
                {syncing ? <MiniCore /> : <Icon name="sync" size={19} />}<span>Synchro</span>
              </button>
              <HexSelect variant="me" label="Qui es-tu ?" placeholder="Qui es-tu ?" value={profile?.puuid ?? ""} onChange={setMe}
                options={state.players.map((p) => ({ value: p.puuid, label: p.gameName, hint: `#${p.tagLine}` }))} />
            </>}
            <button className="settings-button" aria-label="Réglages" title="Réglages" aria-current={tab === "admin" ? "page" : undefined} onClick={() => go("admin")}>
              <Icon name="settings" size={21} />
              {!state?.players.length && <span>Réglages</span>}
            </button>
          </div>
        </div>
      </header>
      <main className="app villa-app">
        {ctx && state && (
          <div className="view" key={tab + ":" + ctx.state.weekend.id + ":" + readOnly}>
            {ctx.state.lastSyncError && <div className="err"><Icon name="warn" size={16} /> {ctx.state.lastSyncError}</div>}
            {(tab !== "monde" || readOnly) && <div className="view-title"><h1>{tab === "monde" ? "Bilan du week-end" : title ?? "Réglages"}</h1><i /></div>}
            {tab !== "admin" && (readOnly || tab === "lb" || tab === "games" || (tab === "cartes" && state.archives.length > 0)) &&
              <WeekendBar current={state} view={ctx.state} select={selectWeekend} manage={() => settings("weekends")} loading={opening} />}
            {!readOnly && ctx.state.players.length === 0 && tab !== "admin" && tab !== "monde" && tab !== "cartes" && (
              <Holo className="gold">
                <h3>Bienvenue à la villa</h3>
                <p className="muted">Ajoute la clé Riot et les 5 invocateurs dans les réglages pour lancer le week-end.</p>
                <button className="btn gold" onClick={() => go("admin")}>Aller aux réglages</button>
              </Holo>
            )}
            {tab === "admin" ? <Admin {...ctx} open={id => selectWeekend(id, true)} /> : waiting || (readOnly && !resultsTab) ? (
              <Holo className="gold">
                <h3>{waiting ? "La villa est prête pour la suite" : "Ce week-end est terminé"}</h3>
                <p className="muted">{waiting ? "Ouvre un nouveau week-end dans les réglages pour recommencer à jouer."
                  : "Retrouve les résultats de la villa ou lance un nouveau week-end dans les réglages."}</p>
                {!waiting && <div className="row wrap">
                    <button className="btn gold" onClick={() => go("lb")}>Classement et trophées</button>
                    <button className="btn ghost" onClick={() => go("games")}>Historique des parties</button>
                    <button className="btn ghost" onClick={() => go("cartes")}>Collections</button>
                </div>}
              </Holo>
            ) : <>
              {tab === "lb" && <Leaderboard {...ctx} />}
              {tab === "monde" && <WorldTab {...ctx} go={go} chooseProfile={setMe} />}
              {tab === "defis" && <Defis {...ctx} />}
              {tab === "cartes" && (readOnly ? <ArchivedCollections state={ctx.state} /> : <CollectionTab {...ctx} editRoles={() => settings("starter-roles")} />)}
              {tab === "games" && <Games {...ctx} />}
            </>}
          </div>
        )}

        {msg && <div className={`toast ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</div>}
      </main>

      {!state && <HexLoader label={offline ? "Serveur injoignable, nouvel essai" : theme==="zaun" ? "Mise sous pression" : undefined}
        core={theme==="zaun" && <span className="chem-draw"><ChemCore mood="sync"/></span>} />}
      {reveal && !readOnly && state?.matches.some(m => m.id === reveal.id) && <MatchReport state={state} match={reveal} me={me}
        note={text=><NoteLine note={text}/>} onClose={()=>setReveal(undefined)}/>}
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

function ThemePicker() {
  const [theme, setTheme] = useTheme();
  return <section className="city-picker" aria-label="Apparence">
    <h2>Apparence</h2>
    <p>Ton choix est enregistré sur cet appareil.</p>
    <div role="group" aria-label="Thème">
      {([["dark","Piltover","Cité du progrès"],["zaun","Zaun","Bas-fonds industriels"],["bright","Circuit","Réseau Hextech"]] as const).map(([id,label,hint]) =>
        <button key={id} className="city-choice" data-city={id} aria-pressed={theme===id} onClick={()=>setTheme(id)}>
          <CityEmblem theme={id} />
          <span><b>{label}</b><small>{hint}</small></span>
          <i>{theme===id && <Icon name="check" size={15}/>}</i>
        </button>
      )}
    </div>
  </section>;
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

/** Icon drawn in front of a game note, by its tag (see lib/notes.ts). */
const NOTE_ICON: Record<NoteIcon, IconName> = {
  penta: "penta", multikill: "bolt", capture: "card", build: "hammer", goal: "target", map: "map", streak: "flame",
  mvp: "star", rank: "climb", mastery: "crest", impose: "scroll", chest: "chest", ticket: "ticket", theme: "mask",
  bet: "coin", draft: "users", king: "crown", heist: "anchor", contract: "eye", ban: "ban", order: "compass", villa: "trophy", mode: "crystal", fatigue: "hourglass",
};
function NoteLine({ note }: { note: string }) {
  const { icon, text } = parseNote(note);
  return (
    <div className={`feed-note ${icon ? `n-${icon}` : ""}`}>
      {icon && <Icon name={NOTE_ICON[icon]} size={15} className="note-ico" />}
      <span>{text}</span>
    </div>
  );
}

const name = (s: PublicState, puuid?: string) => s.players.find((p) => p.puuid === puuid)?.gameName ?? "?";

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
          <span className="bday-cake" aria-hidden="true"><Icon name="cake" size={30} /><Halo fire={fire} gold /></span>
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

function Leaderboard({ state, send, busy }: Ctx) {
  const lb = state.leaderboard;
  const podium = [lb[1], lb[0], lb[2]].filter(Boolean);
  return (
    <div className="layout lb-layout">
      {state.players.filter((p) => p.birthday).map((p) => <Birthday key={p.puuid} name={p.gameName} />)}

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
                  <b>{p.name}{p.birthday && <span className="cake" title="Anniversaire"> <Icon name="cake" size={14} /></span>}</b>
                  <div className="score">{p.elo}<small> Elo</small></div>
                  <div className={`rank-line rk-${p.rank.id}`}><RankEmblem id={p.rank.id} size={rank === 1 ? 40 : 32} />{p.rank.label}</div>
                  <div className="sub">{p.wins}V · {p.mvps} MVP · {p.cards} carte{p.cards > 1 && "s"}</div>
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
        <Title icon="trophy">Trophées du week-end</Title>
        <Trophies state={state} />
      </section>

      <section className="blk ledger-blk">
        {state.weekend.closedAt ? <>
          <Title icon="climb">Statistiques finales</Title>
          <WeekendStats state={state} />
        </> : <>
          <Title icon="climb">Monter en Elo</Title>
          <EloLadder state={state} />
        </>}
      </section>
    </div>
  );
}

/** How the Elo moves, and the ranks from Fer to Challenger with who stands where. */
function EloLadder({ state }: { state: PublicState }) {
  const E = state.elo;
  const R = state.rules;
  const g = (xp: number) => Math.round(xp / E.xpPerElo);
  const gains: [IconName, string, string][] = [
    ["games", "Game jouée", `+${g(R.xp.game)}`],
    ["crown", "Victoire", `+${g(R.xp.win)}`],
    ["challenge", "Kill ou assist", `+${g(R.xp.kill)} · max. ${g(R.xp.combatCap)}`],
    ["card", "Capture", `+${g(R.xp.capture)}`],
    ["hammer", "Stuff ou objectifs de rôle", `jusqu’à +${g(R.xp.build)}`],
    ["compass", "Rencontre à la place du stuff", `+${g(R.encounterXp)}`],
    ["star", "MVP", `+${g(R.xp.mvp)}`],
    ["scroll", "Défis (casse, thème, draft…)", `+${g(E.pointXp)} par point`],
    ["map", "Secret ou trésor 3D inédit", `+${g(state.eggRewards.xp)}`],
  ];
  const F = R.fatigue;
  const pool = state.players.filter((p) => p.pool.length).map((p) => p.gameName);
  const by = new Map<string, string[]>();
  for (const p of state.leaderboard) by.set(p.rank.id, [...(by.get(p.rank.id) ?? []), p.name]);
  return (
    <Holo className="elo-ladder">
      <p className="muted" style={{ marginTop: 0 }}>
        Tout le monde part à {E.base} Elo, en Fer. Tout ce qui fait progresser dans le jeu fait monter l&apos;Elo, et il ne redescend jamais.
        Un plan de stuff tous les {E.buildEvery} Elo, un jeton d&apos;imposition tous les {E.imposeEvery}. Le sommet de la carte est à {E.summit}.
      </p>
      <div className="elo-gains">
        {gains.map(([ic, label, v]) => (
          <div key={label} className="elo-gain"><Icon name={ic} size={16} /><span>{label}</span><b>{v}</b></div>
        ))}
      </div>
      <p className="muted small-note">
        <Icon name="hourglass" size={14} /> Rejouer le même champion réduit uniquement la participation.
        Tu passes de {g(R.xp.game)} à {g(R.xp.game * F.mult[1])} Elo la deuxième fois, puis {g(R.xp.game * F.mult[2])} dès la troisième.
        Un changement de champion suffit à récupérer. Aucun malus avec une seule carte ou sur un choix imposé.{pool.length > 0 && ` Pas de fatigue pour ${pool.join(" et ")}.`}
      </p>
      <div className="elo-ranks">
        {[...E.ranks].reverse().map((r) => (
          <div key={r.id} className={`elo-rank rk-${r.id} ${by.has(r.id) ? "here" : ""}`}>
            <RankEmblem id={r.id} size={30} />
            <span className="nm">{r.name}</span>
            <span className="who">{by.get(r.id)?.join(", ")}</span>
            <span className="at">{r.from}</span>
          </div>
        ))}
      </div>
    </Holo>
  );
}

/** The ranking as cinema strips (champion cut out of its splash); plain rows without WebGL helpers. */
function RankStrips({ state }: { state: PublicState }) {
  const rows = useMemo(() => state.leaderboard.map((p) => {
    const pl = state.players.find((x) => x.puuid === p.puuid);
    const champ = p.lastChampion ?? pl?.pool[0] ?? "Ezreal";
    return {
      id: p.puuid, name: p.name, points: p.elo, unit: "Elo", rank: p.rank.id, champ,
      champName: `${p.rank.label} · ${p.wins}/${p.games} V · ${p.mvps} MVP`,
    };
  }), [state]);
  return <CinemaBoard rows={rows} />;
}

/** Weekend trophies, won from the games' facts. */
function Trophies({ state }: { state: PublicState }) {
  const [open, setOpen] = useState<string>();
  const [show, setShow] = useState(false);
  const lastChamp = (puuid: string) => state.leaderboard.find((p) => p.puuid === puuid)?.lastChampion ?? state.players.find((p) => p.puuid === puuid)?.pool[0] ?? "Ezreal";
  const ceremony = state.trophies.flatMap((t) => (t.winner ? [{ label: t.label, winner: name(state, t.winner), champ: lastChamp(t.winner), fact: t.text ?? "" }] : []));
  return (
    <Holo>
      <p className="muted" style={{ marginTop: 0 }}>Chaque trophée revient au meilleur score du week-end. L’Elo départage les ex æquo.</p>
      {ceremony.length > 0 && <button className="btn" style={{ marginBottom: 12 }} onClick={() => setShow(true)}>Lancer la cérémonie</button>}
      {show && (webglOk() ? <CinemaCeremony trophies={ceremony} names={state.players.map((p) => p.gameName)} champs={state.players.map((p) => lastChamp(p.puuid))} onClose={() => setShow(false)} /> : <Ceremony trophies={ceremony} names={state.players.map((p) => p.gameName)} onClose={() => setShow(false)} />)}
      <div className="stack trophies">
        {state.trophies.map((t) => (
          <div key={t.key} className={`trophy ${t.winner ? "won" : ""}`}>
            <button className="trophy-head" onClick={() => setOpen(open === t.key ? undefined : t.key)} aria-expanded={open === t.key}>
              <span className="trophy-ico"><Icon name={TROPHY_ICONS[t.key] ?? "trophy"} size={20} /></span>
              <span className="trophy-label">
                <b>{t.label}</b>
                <span className="muted">{t.winner ? `${name(state, t.winner)}, ${t.text}` : state.weekend.closedAt ? "Non attribué" : `${t.hint} : personne pour l'instant`}</span>
              </span>
              <svg className={`hx-chev ${open === t.key ? "open" : ""}`} viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
            </button>
            {open === t.key && (
              <div className="trophy-body">
                <p className="muted" style={{ margin: "0 0 6px" }}>{t.hint}.</p>
                {t.ranking.map((r, i) => (
                  <div key={r.puuid} className="ledger-row"><span>{i + 1}. <b>{name(state, r.puuid)}</b></span><span className="muted">{r.text}</span></div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Holo>
  );
}

const TROPHY_ICONS: Record<string, IconName> = {
  mvp: "star", butcher: "challenge", angel: "heart", streak: "flame", penta: "penta", collector: "card",
  chameleon: "mask", explorer: "compass", feeder: "skull", boulet: "ball",
};

/* ---------------------------------------------------------------- */
/* Challenges                                                        */
/* ---------------------------------------------------------------- */

function Chest({ state, me, send, busy }: Ctx) {
  const mine = state.players.find((p) => p.puuid === me);
  const [theme] = useTheme();
  const [phase, setPhase] = useState<"idle" | "charge" | "burst">("idle");
  const [shown, setShown] = useState<string>();
  const [halo, setHalo] = useState(0);
  const rolling = phase !== "idle";
  const current = rolling ? shown : mine?.roulette?.key;

  const rerolls = mine?.rerolls ?? 0;
  const locked = !!mine?.chestBlock || (!!mine?.roulette && rerolls === 0);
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
          ? `Un de tes champions (${mine.pool.join(" ou ")}) et un poste bonus facultatif.`
          : "Un champion au hasard pour ta prochaine game."}{" "}
        Joué = +{state.points.roulettePlayed * 5} Elo, gagné avec = +{state.points.rouletteWin * 5} Elo en plus.
        {state.collectionOn && !mine?.pool.length && " Il compte pour ta collection, et une victoire avec lui capture sa carte (si tu l'as déjà, c'est un champion au hasard que tu n'as pas)."}
      </p>
      <button className={`chest ${phase} ${locked ? "locked" : ""}`} onClick={open} disabled={!mine || locked || busy || rolling} aria-label={mine?.chestBlock ?? (locked ? `Coffre fermé jusqu'à ta prochaine game (actuel : ${current})` : current ? `Relancer le coffre avec une relance (actuel : ${current})` : "Ouvrir le coffre")}>
        <Dial size={190} />
        {showPortrait ? (
          <div className="chest-portrait materialize" style={{ backgroundImage: `url(${loading(current!)})` }} />
        ) : (
          theme==="zaun" ? <span className="chem-draw"><ChemCore mood={phase==="charge"?"sync":phase==="burst"?"streak":"calm"} /></span> : <HexCore size={150} mode={phase} />
        )}
        <Halo fire={halo} gold={phase === "burst"} />
      </button>
      <div className={`champ-name ${showPortrait ? "lock" : ""}`}>{current ?? (mine?.chestBlock ? "En attente" : "???")}</div>
      {showPortrait && role && <div className="role-tag"><Icon name="globe" size={14} />Bonus · {roleName(role)} pour une relance</div>}
      {showPortrait && state.collectionOn && !mine?.pool.length && (
        <div className="role-tag"><Icon name="scroll" size={14} />
          {mine?.collection?.cards.some((c) => c.champ.toLowerCase() === current!.toLowerCase()) ? "Déjà dans ta collection : gagne pour capturer un champion au hasard que tu n'as pas" : "Pas encore dans ta collection : gagne pour le capturer"}
        </div>
      )}
      <div className="muted">
        {!mine ? "Choisis qui tu es en haut pour ouvrir ton coffre."
          : mine.chestBlock ? mine.chestBlock
          : !current ? "Touche le cristal pour ouvrir le coffre."
          : locked ? "Le coffre se rouvre après ta prochaine game."
          : `Touche le coffre pour utiliser une relance (${rerolls} restante${rerolls > 1 ? "s" : ""}).`}
      </div>
      {mine?.deferredChest && <p className="small-note">Ton coffre {champLabel(state, mine.deferredChest.key)} reste disponible après ce défi.</p>}
      {mine?.roulette && mine.loan && <LoanBuildInfo state={state} loan={mine.loan} />}
      {state.active?.key === "roulette" && (
        <button className="btn ghost small" disabled={busy} onClick={() => send("endChests", { createdAt: state.active?.createdAt })}>Terminer les coffres du groupe</button>
      )}
      {mine && (
        <div className="rerolls" aria-label={`${rerolls} relance${rerolls > 1 ? "s" : ""} sur ${state.rerollMax}`}>
          {Array.from({ length: state.rerollMax }, (_, i) => <i key={i} className={i < rerolls ? "on" : ""} />)}
          <span className="muted">Gagne une relance en étant MVP ou en remportant la partie avec le champion du coffre.{!!mine.pool.length && " Le poste bonus en rapporte une de plus si tu joues ce champion."}</span>
        </div>
      )}
      {state.players.some((p) => p.roulette && p.puuid !== me) && (
        <div className="chips" style={{ justifyContent: "center" }}>
          {state.players.filter((p) => p.roulette && p.puuid !== me).map((p) => (
            <span className="chip" key={p.puuid}>{p.gameName} : {p.roulette!.key}{p.roulette!.role ? ` · bonus ${roleName(p.roulette!.role)}` : ""}</span>
          ))}
        </div>
      )}
    </Holo>
  );
}

/** Portraits of the champions that fit a theme, so everyone can pick a compatible one. */
function ThemeChamps({ state, themeKey, open: startOpen = false }: { state: PublicState; themeKey: string; open?: boolean }) {
  const theme = state.themes.find(x => x.key === themeKey);
  const selected = state.theme?.key === themeKey ? state.theme.fits : undefined;
  const t = theme && selected ? { ...theme, hint: undefined, groups: undefined, champs: state.champList.filter(c => selected.includes(c.id)) } : theme;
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
function ChampPick({ state, pool, exclude = [], value, onChange, label }: { state: PublicState; pool?: string[]; exclude?: string[]; value: string; onChange: (v: string) => void; label: string }) {
  const list = state.champList.filter(c => (!pool?.length || pool.includes(c.id)) && !exclude.includes(c.id));
  return <HexSelect searchable={list.length > 8} label={label} value={value} onChange={onChange} placeholder="Champion" options={list.map((c) => ({ value: c.id, label: c.name, img: icon(state.ddVersion, c.id) }))} />;
}

function ReverseDraft({ state, me, send, busy }: Ctx) {
  const [choice, setChoice] = useState<Record<string, string>>({});
  const d = state.draft;
  const P = state.points;
  const fixed = state.players.filter((p) => p.pool.length);
  const mine = state.players.find(p => p.puuid === me);
  return (
    <Holo>
      <p className="muted" style={{ marginTop: 0 }}>
        Un coéquipier choisit ton champion pour la prochaine partie en groupe. Joue-le pour gagner +{P.draft * 5} Elo.
        {fixed.length > 0 && ` Avec un pool fixe, gagne les mêmes ${P.draft * 5} Elo en jouant ton pool si ton allié joue ton choix dans la même partie.`}
      </p>
      {d ? (
        <>
          <div className="stack">
            {Object.entries(d.picks).map(([target, slot]) => {
              const mineToPick = slot.by === me;
              const reserved = state.players.find(p => p.puuid === target)?.reservedChampions ?? [];
              return (
                <div key={target} className={`draft-row ${mineToPick ? "mine" : ""}`}>
                  <div>
                    <b>{name(state, target)}</b>
                    <div className="muted">choisi par {name(state, slot.by)}{mineToPick ? " (toi)" : ""}</div>
                  </div>
                  {slot.champ && <span className="draft-champ"><img src={icon(state.ddVersion, slot.champ)} alt="" />{state.champList.find((c) => c.id === slot.champ)?.name ?? slot.champ}</span>}
                  {!slot.champ && !mineToPick && <span className="muted">en attente</span>}
                  {mineToPick && !slot.champ && (
                    <div className="row">
                      <ChampPick state={state} exclude={reserved} label={`Champion pour ${name(state, target)}`} value={choice[target] ?? ""} onChange={(v) => setChoice((c) => ({ ...c, [target]: v }))} />
                      <button className="btn" disabled={busy || !choice[target] || reserved.includes(choice[target])} onClick={() => send("draftPick", { target, champ: choice[target] })}>Valider</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {mine?.loan && <LoanBuildInfo state={state} loan={mine.loan} />}
          <p className="small-note">Un choix validé est réservé. Si un joueur est absent, vous pouvez terminer la draft et libérer les choix restants.</p>
          <button className="btn ghost" disabled={busy} onClick={() => send("cancelDraft", { createdAt: d.createdAt })}>Terminer la draft</button>
        </>
      ) : (
        <button className="btn" disabled={busy || !canLaunch(state, "draft")} onClick={() => send("newDraft")}>Tirer qui choisit pour qui</button>
      )}
    </Holo>
  );
}

const canLaunch = (state: PublicState, key: string) => state.activities.some(a => a.key === key && a.available);

function Queue({ state, me }: Pick<Ctx, "state" | "me">) {
  const personal = state.players.find(p => p.puuid === me)?.collection?.pendingSpots;
  const encounters = state.mapSpots.filter(sp => sp.champ && personal?.includes(sp.id));
  const modes = state.pendingModes ?? [];
  if (!modes.length && !encounters.length) return null;
  return <div className="defis-queue">
    <b>En attente sur la carte</b>
    {modes.map(m => <small key={m.id}>{m.name} · {m.label}</small>)}
    {encounters.map(sp => <small key={sp.id}>{sp.name} · {champLabel(state, sp.champ!)}</small>)}
    {!state.collectionOn ? <small>Lancez la collection pour activer ces étapes.</small>
      : !state.active && <small>La synchro relancera le premier défi disponible.</small>}
  </div>;
}

function PersonalOrders({ state, me }: Pick<Ctx, "state" | "me">) {
  const orders = state.imposed.filter(x => x.target === me);
  if (!orders.length) return null;
  const loan = state.players.find(p => p.puuid === me)?.loan;
  return <div className="defis-queue">
    {orders.map(x => <div key={x.id}>
      <b>{x.waiting ? "En attente" : x.reason === "map" ? "Rencontre facultative" : "Consigne active"}</b>
      {x.reason === "map" ? <small>{x.from} · +{state.rules.encounterXp / state.elo.xpPerElo} Elo si son stuff est réussi. Seul le meilleur gain compte.</small>
        : <small>{[x.champ && champLabel(state, x.champ), x.role && state.roles[x.role]].filter(Boolean).join(" · ")} · par {name(state, x.by)}</small>}
      {x.build && <BuildRow state={state} build={x.build} />}
      {!x.waiting && x.champ && loan && !x.build && <LoanBuildInfo state={state} loan={loan} />}
    </div>)}
  </div>;
}

const twoLines = (t: string) => {
  const w = t.split(" ");
  if (w.length < 2) return [t];
  let best = 1;
  for (let i = 1; i < w.length; i++) if (Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length) < Math.abs(w.slice(0, best).join(" ").length - w.slice(best).join(" ").length)) best = i;
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
};

/** Pre-game draw: a wheel that picks what spices up the next game. */
function ActivityWheel({ state, me, send, busy }: Ctx) {
  const acts = state.activities;
  const n = acts.length, seg = 360 / n;
  const idx = (key?: string) => Math.max(0, acts.findIndex((a) => a.key === key));
  const rest = (key?: string) => 360 - (idx(key) * seg + seg / 2);
  const [rot, setRot] = useState(() => (state.active ? rest(state.active.key) : 0));
  const [spinning, setSpinning] = useState(false);
  const cur = state.active;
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

  const target: Record<string, string> = { theme: "theme-blk", draft: "draft-blk", roulette: "chest-blk", heist: "heist-blk" };
  const R = 120;
  const pt = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  return (
    <Holo className="wheel-card">
      <p className="muted" style={{ marginTop: 0 }}>{state.players.length < 2 ? "Il faut au moins deux joueurs pour lancer un défi collectif." : "Un seul défi collectif à la fois. La carte et la roue attendent la fin du défi en cours."}</p>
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
          <b>{state.mode?.mode ?? (cur.detail ? `${cur.label} · ${cur.detail}` : cur.label)}</b>
          <span className="muted">{acts.find((a) => a.key === cur.key)?.hint} Les parties solo ne terminent pas ce défi.</span>
          <button className="btn ghost" onClick={() => document.querySelector(`.${target[cur.key]}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>Voir le défi</button>
        </div>
      ) : (
        <button className="btn" disabled={busy || spinning || !!cur || !acts.some(a => a.available)} onClick={spin}>{spinning ? "La roue tourne…" : "Lancer la roue"}</button>
      )}
      <Queue state={state} me={me} />
      <PersonalOrders state={state} me={me} />
    </Holo>
  );
}

function Defis(ctx: Ctx) {
  const { state, me, send, busy } = ctx;
  const mine = state.players.find((p) => p.puuid === me);
  const [theme, setTheme] = useState("");
  const P = state.points;
  /** Challenge points shown as the Elo they bring. */
  const elo = (pts: number) => `+${Math.round((pts * state.elo.pointXp) / state.elo.xpPerElo)} Elo`;

  return (
    <div className="layout defis-layout">
      <section className="blk wheel-blk">
      <Title icon="crystal">Tirage de la prochaine game</Title>
      <ActivityWheel {...ctx} />
      </section>

      {!mine && <div className="err wide">Choisis qui tu es (menu « Qui es-tu ? ») pour tes défis perso.</div>}

      <section className="blk chest-blk">
      <Title icon="crystal">Roulette</Title>
      <Chest {...ctx} />
      </section>

      <section className="blk heist-blk">
        <Title icon="anchor">Casse de Bilgewater</Title>
        <Holo>
          <HeistPanel state={state} me={me} busy={busy} onStart={() => send("heist")}
            onCancel={() => send("cancelHeist", { createdAt: state.heist?.createdAt })} />
          {mine?.contract?.label && <details className="small-note">
            <summary>Dernier objectif privé en cours</summary><p>{mine.contract.label}</p>
          </details>}
        </Holo>
      </section>

      <section className="blk theme-blk">
      <Title icon="mask">Thème de la prochaine game</Title>
      <Holo>
        {state.theme ? (
          <>
            <h3>{state.theme.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>Respectez le thème entre alliés pour gagner {elo(P.theme)} chacun. Les joueurs à pool fixe gardent leurs champions.</p>
            {(state.theme.recommended || state.theme.loans) && (
              <div className="theme-loans">
                <p className="small-note">Composition possible sans doublon. Les prêts ne durent que le temps du défi.</p>
                {Object.entries(state.theme.recommended ?? state.theme.loans ?? {}).map(([pu, ch]) => (
                  <div className="loan-row" key={pu}>
                    <span className="loan-who"><b>{name(state, pu)}</b></span>
                    <span className="loan-arrow" aria-hidden>→</span>
                    <span className="draft-champ"><img src={icon(state.ddVersion, ch)} alt="" />{champLabel(state, ch)}</span>
                    {state.theme?.loans?.[pu] && <small>Prêt</small>}
                  </div>
                ))}
              </div>
            )}
            {mine?.loan && <LoanBuildInfo state={state} loan={mine.loan} />}
            <ThemeChamps state={state} themeKey={state.theme.key} open />
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelTheme", { createdAt: state.theme?.createdAt })}>Annuler le thème</button>
          </>
        ) : (
          <>
            <div className="row">
              <HexSelect label="Thème" value={theme} onChange={setTheme}
                options={[{ value: "", label: "Au hasard" }, ...state.themes.map((t) => ({ value: t.key, label: t.label }))]} />
              <button className="btn" disabled={busy || !canLaunch(state, "theme")} onClick={() => send("theme", { key: theme })}>Imposer</button>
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

      <section className="blk mvp-blk">
      <Title icon="star">MVP et Boulet</Title>
      <Holo>
        <p className="muted" style={{ margin: 0 }}>
          Dès deux joueurs éligibles, le score combine le KDA, la participation aux éliminations, la victoire, les dégâts et la vision selon le rôle. Une égalité générale ne donne aucun titre. Le MVP prend +{Math.round(state.rules.xp.mvp / state.elo.xpPerElo)} Elo
          et choisit le champion et le rôle du Boulet pour la game suivante ; le Boulet reçoit aussi un gage à faire à la villa. Quadra = {elo(P.quadra)}, penta = {elo(P.penta)}.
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

function LoanBuildInfo({ state, loan }: { state: PublicState; loan: NonNullable<PublicState["players"][number]["loan"]> }) {
  const items = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  const build = loan.build;
  const key = build?.runes?.primary[0];
  const keystone = key && (runes[key]?.name ?? build.runes?.primaryNames?.[0] ?? `Rune ${key}`);
  return <div className="loan-build">
    <strong>Prêt de {champLabel(state, loan.champ)} · une partie</strong>
    {build ? <>
      <BuildRow state={state} build={build} />
      <small>{[keystone, ...build.items.map(id => items[id] ?? `Objet ${id}`)].filter(Boolean).join(" · ")}</small>
      <small>+{state.rules.xp.build / state.elo.xpPerElo} Elo pour le stuff temporaire. Deux objets avant 25 min, trois ensuite{keystone ? ", avec la rune indiquée" : ""}.</small>
    </> : <small>Stuff temporaire indisponible. La prochaine synchro réessaiera. Le champion reste jouable.</small>}
  </div>;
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
  const fixedTarget = kind === "mvpOrder" ? state.mvpOrder?.target : undefined;
  const who = fixedTarget ?? target;
  const recipient = state.players.find(p => p.puuid === who);
  const pool = recipient?.pool;
  const blocked = recipient?.orderBlock;
  const buildAllowed = !recipient?.buildBlock;
  const taken = recipient?.reservedChampions ?? [];
  const submit = async () => {
    if (await send(kind, { target: who, champ, role, build: buildAllowed ? build : undefined })) { setChamp(""); setRole(""); setBuild(""); setTarget(""); }
  };
  return (
    <div className="stack">
      {!fixedTarget && (
        <HexSelect label="Qui ?" placeholder="Choisis un joueur" value={target} onChange={v => { setTarget(v); setChamp(""); setBuild(""); setRole(""); }}
          options={state.players.filter((p) => p.puuid !== me).map((p) => ({ value: p.puuid, label: p.gameName }))} />
      )}
      {blocked ? <p className="muted" role="status">{blocked}</p> : <>
        <ChampPick state={state} pool={pool} exclude={taken} value={champ} onChange={(v) => { setChamp(v); setBuild(""); }} label="Champion (facultatif)" />
        <HexSelect label="Rôle (facultatif)" placeholder="Rôle" value={role} onChange={setRole}
          options={[{ value: "", label: "Libre" }, ...ROLE_IDS.map((r) => ({ value: r, label: state.roles[r] ?? r }))]} />
        {champ && (recipient?.buildBlock
          ? <p className="small-note">{recipient.buildBlock}</p>
          : <BuildChoice state={state} champ={champ} value={build} onChange={setBuild} />)}
        <button type="button" className="btn gold" disabled={busy || !who || (!champ && !role) || taken.includes(champ)} onClick={submit}>Imposer</button>
      </>}
    </div>
  );
}

/** Who has a tired champion, why, and when it is fresh again. */
function FatiguePanel({ state }: { state: PublicState }) {
  const F = state.rules.fatigue;
  const rows = state.players.flatMap((p) => p.fatigue.map((f) => ({ ...f, who: p.gameName, key: p.puuid + f.champ })));
  const pool = state.players.filter((p) => p.pool.length).map((p) => p.gameName);
  const x = (n: number) => `×${String(n).replace(".", ",")}`;
  return (
    <section className="blk wide">
      <Title icon="hourglass">Fatigue des champions</Title>
      <Holo>
        <p className="muted" style={{ marginTop: 0 }}>
          Si tu as plusieurs cartes, ta participation passe à {x(F.mult[1])} la deuxième fois de suite sur le même champion et à {x(F.mult[2])} dès la troisième.
          Joue une fois un autre champion pour le reposer. Les choix imposés et les prêts sont épargnés par la fatigue.
          {pool.length > 0 && <> Aucune fatigue pour {pool.join(" et ")}.</>}
        </p>
        {rows.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>Aucun champion fatigué en ce moment.</p>
        ) : (
          <div className="stack">
            {rows.map((r) => (
              <div key={r.key} className="ledger-row fatigue-row">
                <span className="row" style={{ gap: 8 }}>
                  <img src={icon(state.ddVersion, r.champ)} alt="" width={26} height={26} style={{ borderRadius: "50%" }} />
                  <span>
                    <b>{r.who}</b> · {champLabel(state, r.champ)}
                    <small className="muted"> joué {r.games === F.window ? "au moins " : ""}{r.games} fois de suite · reposé après un changement</small>
                  </span>
                </span>
                <b className="fatigue-mult">Participation {x(r.mult)}</b>
              </div>
            ))}
          </div>
        )}
      </Holo>
    </section>
  );
}

function CardTile({ state, card, onOpen }: { state: PublicState; card: CardT; onOpen: () => void }) {
  const tier = state.rules.tiers[card.tier];
  const level = card.level.level;
  const name = champLabel(state, card.champ);
  const penalty = card.fatigue.mult < 1 ? "Participation ×" + String(card.fatigue.mult).replace(".", ",") : "";
  const origin = card.from === "starter" ? "Champion de départ" : "";
  const label = [name, tier, "Maîtrise " + level, origin, penalty, "Ouvrir la fiche"].filter(Boolean).join(" · ");
  return (
    <button className={`card-tile tier-${card.tier}`} data-mastery={level} onClick={onOpen} aria-label={label}>
      <span className="card-art" style={{ backgroundImage: `url(${loading(card.champ)})` }} />
      <MasteryLight level={level} />
      <CardFrame tier={card.tier} />
      <span className="card-tier">{tier}</span>
      {origin && <span className="card-from" title={origin}><Icon name="star" size={13} />Départ</span>}
      {penalty && (
        <span className="card-fatigue" title={`Joué ${card.fatigue.games === state.rules.fatigue.window ? "au moins " : ""}${card.fatigue.games} fois de suite. ${penalty} à la prochaine partie.`}>
          <Icon name="hourglass" size={13} />×{String(card.fatigue.mult).replace(".", ",")}
        </span>
      )}
      <MasterySeal key={level} level={level} />
      <span className="card-name" data-length={name.length > 14 ? "long" : name.length > 9 ? "medium" : "short"}>{name}</span>
      <span className="mastery-pips" aria-hidden="true">
        {state.rules.champLevels.map((xp, i) => <i key={xp} className={i < level ? "lit" : ""} />)}
      </span>
      <span className="card-builds" data-tier={tier}>
        {card.builds[0] ? <>
          <BuildRow state={state} build={card.builds[0]} />
          {card.builds.length > 1 && <small className="extra-builds">+{card.builds.length - 1}</small>}
        </> : <small>{card.pendingBuilds && !state.weekend.closedAt ? "À la prochaine synchro" : "Aucun stuff"}</small>}
      </span>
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
function ChampSheet({ state, card: source, mine, plans, send, busy, onClose, preview }: {
  state: PublicState; card: CardT; onClose: () => void;
} & ({ preview: true; mine?: never; plans?: never; send?: never; busy?: never }
  | { preview?: false; mine: false; plans?: never; send?: never; busy?: never }
  | { preview?: false; mine: boolean; plans: number; send: Send; busy: boolean })) {
  const names = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  const [trial, setTrial] = useState<{ card: CardT; gain?: CardRankGain }>();
  const card = trial?.card ?? source;
  const simulate = (gain: CardRankGain) => {
    setTrial({ gain, card:{ ...card, tier:gain.tier, rankMarks:gain.total, games:(card.games ?? 0)+1, wins:gain.wins } });
  };
  const archived = !!state.weekend.closedAt;
  const top = useBuilds(preview || archived ? undefined : card.champ);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const source = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => { if (source instanceof HTMLElement) source.focus({ preventScroll: true }); };
  }, []);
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
      <div role="dialog" aria-modal="true" aria-label={`Fiche de ${champLabel(state, card.champ)}`} className={`champ-sheet champion-detail tier-${card.tier}`} data-mastery={lv.level} onClick={(e) => e.stopPropagation()}>
        <div className="champ-actions">
          <button ref={closeButton} className="champ-close" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        <div className="champ-hero" style={{ backgroundImage: `url(${splash(card.champ)})` }}>
          <MasteryLight level={lv.level} />
          <SheetFrame tier={card.tier} />
          {preview && <span className="champ-sample">Aperçu · données fictives</span>}
          <div className="champ-hero-txt">
            <span className="card-tier">{state.rules.tiers[card.tier]}</span>
            <h2>{champLabel(state, card.champ)}</h2>
            <small>{card.from === "starter" ? "Champion de départ" : card.from === "gift" ? "Carte offerte" : card.from === "team" ? "Récompense d'équipe" : "Capturé"}</small>
          </div>
        </div>
        <div className="champ-body">
          <RankPanel card={card} simulate={preview ? simulate : undefined} reset={()=>setTrial(undefined)} last={trial?.gain}
            restart={()=>setTrial({card:{...source,tier:1,rankMarks:0,games:0,wins:0,kills:0}})}/>
          <div className="champ-level">
            <MasterySeal level={lv.level} />
            <div style={{ flex: 1 }}>
              <div className="row spread"><b>Maîtrise {lv.level}{lv.max ? " (max)" : ""}</b><span className="muted">{lv.max ? `${card.xp ?? 0} pts` : `${lv.into} / ${lv.need} pts`}</span></div>
              <div className="mastery-progress" role="progressbar" aria-label="Progression de maîtrise" aria-valuenow={lv.max ? 100 : Math.round(100 * lv.into / Math.max(1, lv.need))}>
                <span style={{ width: lv.max ? "100%" : `${100 * lv.into / Math.max(1, lv.need)}%` }} />
              </div>
            </div>
          </div>
          <div className="champ-stats">
            <span><b>{card.games ?? 0}</b><small>Parties</small></span>
            <span><b>{card.wins ?? 0}</b><small>Victoires</small></span>
            <span><b>{card.kills ?? 0}</b><small>Kills</small></span>
            <span><b>{card.builds.length}</b><small>{card.builds.length === 1 ? "Stuff" : "Stuffs"}</small></span>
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
          ) : <p className="muted">{archived ? "Aucun stuff débloqué." : card.pendingBuilds ? "Ton stuff sera tiré à la prochaine Synchro." : "Aucun stuff pour l'instant."}</p>}
          {sel && !archived && <p className="muted small-note">Termine avec les 3 objets de ce stuff{sel.runes && " et sa rune principale"} pour gagner <b>+{Math.round(state.rules.xp.build / state.elo.xpPerElo)} Elo</b>. Si la partie dure moins de 25 min, 2 objets suffisent{sel.runes && " avec la rune"}.</p>}

          {top && (
            <>
              <h4>À débloquer</h4>
              <p className="muted small-note" style={{ marginTop: 0 }}>
                {locked.length
                  ? `${locked.length} stuff${locked.length > 1 ? "s" : ""} (objets + runes) joué${locked.length > 1 ? "s" : ""} au moins 10 fois ce patch, tiré${locked.length > 1 ? "s" : ""} au hasard à l’obtention de la carte, à certains rangs ou avec un plan.`
                  : "Tous les stuffs joués au moins 10 fois ce patch sont débloqués."}
                {top.source === "ddragon" && " Stuffs types pour l'instant : le site de stats ne répond pas."}
              </p>
              {mine && plans > 0 && locked.length > 0 && (
                <button className="btn small" disabled={busy} onClick={() => send("useBuildPlan", { champ: card.champ })}>Débloquer un stuff au hasard (1 plan)</button>
              )}
              {mine && !plans && locked.length > 0 && <p className="muted small-note">Monte en Elo pour gagner des plans de stuff.</p>}
            </>
          )}
          {!preview && !archived && !top && <p className="muted">Chargement des stuffs les plus joués…</p>}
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
      <p className="muted" style={{ marginTop: 0 }}>{state.active ? `Déjà en cours · ${state.active.label}. Ton jeton reste disponible.` : "Choisis le prochain défi collectif de la villa."}</p>
      {state.rules.modes.map((m) => (
        <div key={m.key} className="mode-row">
          <div><b>{m.label}</b><div className="muted small-note">{m.hint}</div></div>
          {m.key === "theme" && (
            <HexSelect label="Thème" value={theme} onChange={setTheme}
              options={[{ value: "", label: "Au hasard" }, ...state.themes.map((t) => ({ value: t.key, label: t.label }))]} />
          )}
          <button className="btn small" disabled={busy || !m.available}
            onClick={() => send("useMode", { mode: m.key, theme: m.key === "theme" ? theme : undefined })}>Lancer</button>
        </div>
      ))}
    </div>
  );
}

function WorldTab({ state, me, send, busy, go, chooseProfile }: Ctx & { go: (tab: Tab) => void; chooseProfile: (id: string) => void }) {
  const [theme] = useTheme();
  const players = useMemo(() => state.players.map((p) => {
    const col = p.collection;
    const best = [...(col?.cards ?? [])].sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0))[0];
    return {
      puuid: p.puuid,
      name: p.gameName,
      profileIcon: p.profileIcon,
      tagLine: p.tagLine,
      avatar: avatar(state, { profileIcon: p.profileIcon, lastChampion: state.leaderboard.find((r) => r.puuid === p.puuid)?.lastChampion }),
      elo: col?.elo ?? state.elo.base,
      cards: (col?.cards.length ?? 0) + (col?.gifts.length ?? 0),
      mvps: col?.mvps ?? 0,
      bestChamp: best && (best.xp ?? 0) > 0 ? { id: best.champ, name: champLabel(state, best.champ), level: best.level.level } : undefined,
      me: p.puuid === me,
      region: col?.region,
      hunt: col?.hunt,
      seen: col?.spots,
    };
  }), [state, me]);
  return <Atlas state={state} me={me} busy={busy} go={go} send={send} chooseProfile={chooseProfile} players={players} night={theme !== "bright"} />;
}

function CardPreview({ state, compare, onCompare }: {
  state: PublicState; compare: boolean; onCompare: (active: boolean) => void;
}) {
  const [selected, select] = useState<CardT>();
  const [model, setModel] = useState(examples[0]);
  const [level, setLevel] = useState(5);
  const [group, setGroup] = useState(0);
  useEffect(()=>{
    const rank = new URLSearchParams(location.search).get("rang");
    const index=CARD_RANKS.findIndex(r=>r.id===rank);
    if(index>=0) setGroup(Math.floor(index/3));
  },[]);
  const showGroup = (i:number) => {
    setGroup(i);
    const url=new URL(location.href);
    url.searchParams.set("rang",CARD_RANKS[i*3].id);
    window.history.replaceState(window.history.state,"",url);
  };
  const cards = compare
    ? CARD_RANKS.slice(group*3,group*3+3).map(rank => previewAtLevel(model, rank.tier, level))
    : examples;
  return (
    <section className="card-preview">
      <div className="preview-heading">
        <h2>Aperçu des cartes</h2>
        <span>Données fictives</span>
        <div className="preview-switch" role="group" aria-label="Mode d’aperçu">
          <button aria-pressed={!compare} onClick={() => onCompare(false)}>Galerie</button>
          <button aria-pressed={compare} onClick={() => onCompare(true)}>Comparer les cadres</button>
        </div>
      </div>
      {compare ? (
        <div className="card-lab">
          <div className="lab-champion" role="group" aria-label="Champion à comparer">
            {examples.map(c => (
              <button key={c.champ} onClick={() => setModel(c)} title={champLabel(state,c.champ)}
                aria-pressed={model === c} aria-label={champLabel(state,c.champ)}>
                <img src={icon(state.ddVersion,c.champ)} width="32" height="32" alt="" />
              </button>
            ))}
          </div>
          <div className="lab-level" role="group" aria-label="Niveau de maîtrise">
            <span>Maîtrise</span>
            {state.rules.champLevels.map((xp, i) => (
              <button key={xp} onClick={() => setLevel(i+1)} aria-pressed={level === i+1}
                aria-label={`Maîtrise ${i+1}`} title={`Dès ${xp} points`}>{i+1}</button>
            ))}
          </div>
          <span className="lab-score" aria-live="polite">{state.rules.champLevels[level-1].toLocaleString("fr-FR")} pts</span>
          <div className="rank-groups" role="group" aria-label="Rangs à comparer">
            {[0,1,2].map(i=><button key={i} className={`tier-${i*3+3}`} onClick={()=>showGroup(i)} aria-pressed={i===group}>
              {CARD_RANKS[i*3].name} <span>→</span> {CARD_RANKS[i*3+2].name}
            </button>)}
          </div>
        </div>
      ) : <p className="muted">De Bronze à Challenger en {MAX_MARKS} marques et {CHALLENGER_WINS} victoires. Ouvre une carte pour simuler sa progression.</p>}
      <div className={`card-grid${compare ? " compare-grid" : ""}`}>
        {cards.map(card => <CardTile key={card.champ+card.tier} state={state} card={card} onOpen={() => select(card)} />)}
      </div>
      {compare && <p className="lab-legend">Ouvre une carte pour simuler sa progression. La maîtrise reste fixe pendant l’essai.</p>}
      {selected && <ChampSheet preview state={state} card={selected} onClose={() => select(undefined)} />}
    </section>
  );
}

function GiftPanel({ state, me, busy, send, gifts }: Ctx & { gifts: string[] }) {
  const [picked, pick] = useState("");
  const [target, setTarget] = useState("");
  const champ = gifts.includes(picked) ? picked : "";
  const sent = state.players.find(p => p.puuid === me)?.collection?.giftsSent ?? 0;
  const collectors = state.players.filter(p => p.puuid !== me && !p.pool.length);
  const recipient = collectors.find(p => p.puuid === target);
  const owns = (p: typeof collectors[number]) => p.collection?.cards.some(c => champKey(c.champ) === champKey(champ));
  const offer = async () => {
    if (await send("giftCard", { champ, target })) {
      pick("");
      setTarget("");
    }
  };
  return <section className="blk">
    <Title icon="card">Cartes à offrir ({gifts.length})</Title>
    <Holo className="stack">
      {!!sent && <p className="small-note">{sent} carte{sent > 1 ? "s offertes" : " offerte"} · chaque don compte pour le trophée Grand collectionneur.</p>}
      {!gifts.length ? <span className="muted">Tes captures apparaîtront ici après la synchro. Tu pourras les offrir à un coéquipier qui collectionne les champions.</span> : <>
        <div className="row wrap">
          {gifts.map((g, i) => <button key={g + i} className={`chip-btn row ${champ === g ? "on" : ""}`}
            aria-pressed={champ === g} disabled={busy} onClick={() => pick(g)}>
            <img src={icon(state.ddVersion, g)} alt="" width={28} height={28} style={{ borderRadius: "50%" }} /> {champLabel(state, g)}
          </button>)}
        </div>
        {collectors.length ? <>
          <div className="row">
            <HexSelect label="À qui ?" placeholder="Coéquipier" value={target} onChange={setTarget}
              options={collectors.map(p => ({ value: p.puuid, label: p.gameName, hint: champ && owns(p) ? "Déjà acquise" : undefined }))} />
            <button className="btn" disabled={busy || !champ || !recipient} onClick={offer}>Offrir</button>
          </div>
          <span className="muted" aria-live="polite">
            {champ && recipient
              ? owns(recipient) ? `${recipient.gameName} possède déjà ${champLabel(state, champ)} et recevra un plan de stuff.`
                : `${recipient.gameName} recevra la carte de ${champLabel(state, champ)}.`
              : "Choisis une carte et un coéquipier. Un doublon donne un plan de stuff."}
          </span>
        </> : <span className="muted">Aucun coéquipier ne peut recevoir de carte pour le moment.</span>}
      </>}
    </Holo>
  </section>;
}

function ArchivedCollections({ state }: { state: PublicState }) {
  const [selected, setSelected] = useState<CardT>();
  const [owner, setOwner] = useState(state.leaderboard[0]?.puuid);
  const player = state.players.find(p => p.puuid === owner);
  if (!player) return <Holo>Aucun joueur sur ce week-end.</Holo>;
  const { cards = [], gifts = [], eggs = [], treasures = [] } = player.collection ?? {};
  return <>
    <div className="row wrap weekend-players" role="group" aria-label="Collections des joueurs">
      {state.leaderboard.map(p => <button key={p.puuid} className={`chip-btn row ${p.puuid === owner ? "on" : ""}`}
        aria-pressed={p.puuid === owner} onClick={() => setOwner(p.puuid)}>
        {avatar(state, p) && <img src={avatar(state, p)} alt="" width={28} height={28} />}
        {p.name}
      </button>)}
    </div>
    <Title icon="scroll">{player.gameName} · {cards.length} carte{cards.length > 1 && "s"}</Title>
    <p className="muted">{player.collection?.elo ?? state.elo.base} Elo · {eggs.length} secret{eggs.length > 1 && "s"} · {treasures.length} trésor{treasures.length > 1 && "s"}</p>
    {cards.length > 0 ? <div className="card-grid">
      {cards.map(card => <CardTile key={card.champ} state={state} card={card} onOpen={() => setSelected(card)} />)}
    </div> : <Holo>Aucune carte à la clôture.</Holo>}
    {gifts.length > 0 && <p>Cartes à offrir à la clôture · {gifts.map(c => champLabel(state, c)).join(", ")}</p>}
    {selected && <ChampSheet state={state} card={selected} mine={false} onClose={() => setSelected(undefined)} />}
  </>;
}

function CollectionTab(ctx: Ctx & { editRoles: () => void }) {
  const { state, me, send, busy } = ctx;
  const mine = state.players.find((p) => p.puuid === me);
  const col = mine?.collection;
  const [sheet, setSheet] = useState<{ puuid: string; champ: string }>();
  const [compare, setCompare] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  useEffect(() => {
    const linked = new URLSearchParams(location.search).get("cadres") === "1";
    setCompare(linked);
    setShowPreview(linked);
  }, []);
  const preview = <CardPreview state={state} compare={compare} onCompare={active => {
    setCompare(active);
    const url = new URL(location.href);
    if (active) url.searchParams.set("cadres", "1");
    else {
      url.searchParams.delete("cadres");
      url.searchParams.delete("rang");
    }
    window.history.replaceState(window.history.state, "", url);
  }} />;
  const R = state.rules;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const isPool = !!mine?.pool.length;
  const starterLabel = mine?.starterRole && state.roles[mine.starterRole];
  const needsStarter = isPool ? mine?.pool.some(ch => !col?.cards.some(c => champKey(c.champ) === champKey(ch))) : !col?.starter;
  const nameOf = (puuid?: string) => name(state, puuid);

  if (!state.collectionOn) {
    const drawFirst = state.players.length > 0 && !compare;
    return (
      <div className="layout coll-layout">
        {!drawFirst && preview}
        <Holo className="gold wide">
          <div className="row spread wrap starter-heading">
            <h3>Collection de champions</h3>
            {!!state.players.length && <button className="btn ghost small" disabled={busy} onClick={ctx.editRoles}>
              <Icon name="settings" size={16} /> Modifier les rôles
            </button>}
          </div>
          <p>Le tirage tient compte du rôle choisi pour chaque joueur. Avec un pool fixe, tu reçois les cartes de ton pool.</p>
          {!!state.players.length && <div className="chips" aria-label="Postes de départ">
            {state.players.map(p => <span key={p.puuid} className="chip">
              {p.gameName} · <b>{p.pool.length ? "Pool fixe" : p.starterRole ? state.roles[p.starterRole] : "Tirage libre"}</b>
            </span>)}
          </div>}
          <p className="muted">
            Tu ne progresses (Elo, captures) qu'en jouant un champion de ta collection,
            ou celui qu'on t'impose. Chaque kill a {pct(R.capture.kill)} de chances de capturer le champion tué ({pct(R.capture.assist)} sur une assist),
            avec une capture garantie à la {R.capture.pity}e participation (kill ou assist) sans capture. Au plus {R.capture.perGame} captures par game
            {state.players.some((p) => p.pool.length) && <> ({state.players.filter((p) => p.pool.length).map((p) => p.gameName).join(" et ")} : chances ×{String(R.capture.poolOdds).replace(".", ",")} et {R.capture.poolPerGame} capture max)</>}.
          </p>
          {!state.players.length && <p>Ajoute des joueurs dans les réglages pour commencer.</p>}
          <button className="btn gold" disabled={busy || !state.players.length} onClick={() => send("startCollection")}>Lancer la collection (tirer les champions de départ)</button>
        </Holo>
        {drawFirst && preview}
      </div>
    );
  }

  return (
    <div className="layout coll-layout">
      {(state.active || !!state.pendingModes?.length || !!col?.pendingSpots.length) && (
        <Holo className="gold wide">
          {state.active && <div className="row spread wrap">
            <span>Défi collectif · <b>{state.mode?.mode ?? state.active.detail ?? state.active.label}</b></span>
            {state.mode && <button className="btn ghost small" disabled={busy} onClick={() => send("clearMode", { createdAt: state.active?.createdAt })}>Terminer ce mode</button>}
          </div>}
          <Queue state={state} me={me} />
        </Holo>
      )}

      {!!mine?.pendingCaptures?.length && <Holo className="wide stack">
        <div className="row wrap">
          <Icon name="sync" size={18} />
          <b>En attente de synchro</b>
          {mine.pendingCaptures.map((champ,i) => <span className="chip row" key={i}>
            <img src={icon(state.ddVersion, champ)} alt="" width={24} height={24} /> {champLabel(state, champ)}
          </span>)}
        </div>
        <span className="muted">Après la partie, lance la synchro pour retrouver {mine.pendingCaptures.length === 1 ? "cette capture" : "ces captures"} {isPool ? "dans tes cartes à offrir" : "dans ta collection"}.</span>
      </Holo>}
      {!mine ? preview : (
        <details className="wide preview-toggle" open={showPreview} onToggle={e => setShowPreview(e.currentTarget.open)}>
          <summary>Voir des exemples de cartes</summary>
          {showPreview && preview}
        </details>
      )}
      {mine && (isPool || !!col?.gifts.length) && <GiftPanel key={mine.puuid} {...ctx} gifts={col?.gifts ?? []} />}
      {!mine ? <div className="err wide">Choisis qui tu es (menu « Qui es-tu ? ») pour voir ta collection.</div> : (
        <section className="blk">
          <Title icon="climb">Mon Elo</Title>
          <Holo>
            {(() => {
              const elo = col?.elo ?? state.elo.base;
              const rk = col?.rank;
              const from = state.elo.ranks.find((r) => r.id === rk?.id)?.from ?? state.elo.base;
              const to = rk?.next?.at ?? state.elo.summit;
              return (
                <>
                  <div className="row spread">
                    <span className={`lvl rank-line rk-${rk?.id ?? "iron"}`}>{rk && <RankEmblem id={rk.id} size={40} />}<b>{elo}</b> Elo<span className="nw">· {rk?.label ?? "Fer IV"}</span></span>
                    <span className="muted">{rk?.next ? `${rk.next.at - elo} Elo avant ${rk.next.name}` : "Rang maximum"}</span>
                  </div>
                  <div className="bar"><div style={{ width: `${Math.min(100, ((elo - from) / Math.max(1, to - from)) * 100)}%` }} /></div>
                </>
              );
            })()}
            <div className="chips" style={{ marginTop: 10 }}>
              <span className="chip">Plans de stuff : {col?.tokens.build ?? 0}</span>
              <span className="chip">Impositions : {col?.tokens.impose ?? 0}</span>
              <span className="chip">Choix du mode : {col?.tokens.mode ?? 0}</span>
              <span className="chip">MVP : {col?.mvps ?? 0}</span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              Tous les {state.elo.buildEvery} Elo, un plan de stuff (débloque un stuff sur le champion de ton choix) ; tous les {state.elo.imposeEvery} Elo, un jeton d'imposition ;
              tous les {R.modeEvery} MVP, un choix du mode. Le détail des gains d'Elo est dans l'onglet Rang.
            </p>
            <p className="muted">Capture garantie dans au plus {Math.max(1, R.capture.pity - (col?.pity ?? 0))} participations (kills et assists).</p>
            <p className="muted" style={{ marginBottom: 0 }}>
              Chances de capture ×{R.regionBonus} pour les champions de ta zone
              {col && <> (<b>{state.regions[col.hunt ?? col.region].name}</b>)</>}. Bonus sur tes séries de kills sans mourir
              {" "}({R.streaks.map((x) => `${x.at} kills ×${String(x.mult).replace(".", ",")}`).join(", ")}).
              {isPool ? ` Avec un pool fixe : chances ×${String(R.capture.poolOdds).replace(".", ",")} et ${R.capture.poolPerGame} capture max par game.` : ` Au plus ${R.capture.perGame} captures par game.`}
              {` Capture sauvage : ${Math.round(R.capture.wild * 100)} % de chances qu'un champion au hasard réponde à la place de celui tué.`}
              {isPool ? " Tes captures vont dans les cartes à offrir. Seules les cartes en attente de don comptent comme doublons."
                : " Un doublon donne en priorité un champion manquant, sinon un plan de stuff."}
            </p>
            {(() => {
              const next = state.mapSpots.find((sp) => !col?.spots.includes(sp.id) && sp.elo > (col?.elo ?? state.elo.base) && !(sp.kind === "mode" && state.mapModes.includes(sp.id)));
              return next ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Prochain lieu sur la carte : <b>{next.name}</b> à {next.elo} Elo. {next.text}
                </p>
              ) : null;
            })()}
          </Holo>
        </section>
      )}

      {me && state.mvpOrder?.by === me && (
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
          <Title icon="scroll">Consignes et rencontres</Title>
          <Holo>
            {state.imposed.map((x) => (
              <div key={x.id} className="ledger-row">
                <span>
                  <b>{nameOf(x.target)}</b> {x.waiting && <b>· En attente </b>}
                  <span className="muted">
                    {x.reason === "map"
                      ? `stuff facultatif de ${x.from ?? "la rencontre"} · +${R.encounterXp / state.elo.xpPerElo} Elo`
                      : <>{[x.champ && champLabel(state, x.champ), x.role && (state.roles[x.role] ?? x.role)].filter(Boolean).join(", ")} (par {nameOf(x.by)}{x.reason === "mvp" ? ", MVP" : ""})</>}
                  </span>
                  {x.build && <> <BuildRow state={state} build={x.build} /></>}
                </span>
                <button className="btn ghost small" disabled={busy} onClick={() => send("cancelImpose", { id: x.id })}>Retirer</button>
              </div>
            ))}
            <p className="muted" style={{ marginBottom: 0 }}>Une consigne en attente est conservée. Seul le meilleur gain entre rencontre, stuff et objectifs de poste est versé.</p>
          </Holo>
        </section>
      )}

      {mine && isPool && (
        <section className="blk">
          <Title icon="bolt">Objectifs par rôle</Title>
          <Holo>
            <p className="muted" style={{ marginTop: 0 }}>Avec {mine.pool.join(" et ")}, tu progresses en atteignant ces objectifs selon le rôle joué : +{Math.round(R.xp.goal / state.elo.xpPerElo)} Elo chacun. Un stuff de carte réussi remplace ces gains par +{R.xp.build / state.elo.xpPerElo} Elo.</p>
            <div className="goal-table">
              <span /><b>Dégâts/min</b><b>CS/min</b><b>Morts max</b><b>Vision/min</b>
              {Object.entries(R.roleGoals).map(([r, g]) => (
                <Fragment key={r}><b>{state.roles[r] ?? r}</b><span>{g.dmg}</span><span>{g.cs}</span><span>{g.deaths}</span><span>{g.vision}</span></Fragment>
              ))}
            </div>
          </Holo>
        </section>
      )}

      {mine && (
        <section className="blk wide">
          <Title icon="scroll">Ma collection ({col?.cards.length ?? 0})</Title>
          {!!col?.cards.length && <p className="muted">Gagne de 1 à 3 marques par partie avec le champion joué. Ouvre sa fiche pour suivre les 9 rangs jusqu’à Challenger.</p>}
          {needsStarter && (
            <Holo><button className="btn gold" disabled={busy} onClick={() => send("drawStarter")}>
              {isPool ? "Créer mes cartes" : starterLabel ? `Tirer mon champion de départ · ${starterLabel}` : "Tirer mon champion de départ"}
            </button></Holo>
          )}
          {!!col?.cards.length && (
            <div className="card-grid">
              {col.cards.map((c) => (
                <CardTile key={c.champ} state={state} card={c} onOpen={() => setSheet({ puuid: mine.puuid, champ: c.champ })} />
              ))}
            </div>
          )}
          {mine.loan && <LoanBuildInfo state={state} loan={mine.loan} />}
          {!mine.loan && mine.allowed && mine.allowed.length > (col?.cards.length ?? 0) && (
            <p className="muted">Pour la prochaine partie, tu peux aussi jouer : {mine.allowed.filter((a) => !col?.cards.some((c) => c.champ === a)).map((a) => champLabel(state, a)).join(", ")}.</p>
          )}
        </section>
      )}

      <FatiguePanel state={state} />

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
                <div className="row spread"><span>{m.n} champions : {m.label}</span><span className="muted">{m.done ? <Icon name="check" size={16} /> : `${Math.min(state.teamDex.length, m.n)} / ${m.n}`}</span></div>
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
                <span><b>{p.gameName}</b> <span className="muted">{p.collection?.elo ?? state.elo.base} Elo</span></span>
                <span className="mini-dex">
                  {p.pool.length ? <span className="muted">Pool : {p.pool.join(", ")}</span>
                    : (p.collection?.cards ?? []).map((c) => (
                      <button key={c.champ} className="mini-card" onClick={() => setSheet({ puuid: p.puuid, champ: c.champ })} aria-label={`Fiche de ${champLabel(state, c.champ)}`}>
                        <img src={icon(state.ddVersion, c.champ)} alt="" title={`${champLabel(state, c.champ)} (${R.tiers[c.tier]}, maîtrise ${c.level.level})`} width={26} height={26} className={`tier-${c.tier}`} />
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
/* Games                                                             */
/* ---------------------------------------------------------------- */

function Games({ state, me }: Ctx) {
  const [replay,setReplay] = useState<Match | "preview" | undefined>(()=>
    new URLSearchParams(location.search).get("vue")==="bilan" ? "preview" : undefined);
  const closeReport = () => {
    setReplay(undefined);
    const url=new URL(location.href);
    if(url.searchParams.get("vue")==="bilan") {
      url.searchParams.delete("vue");
      url.searchParams.delete("issue");
      history.replaceState(history.state,"",url);
    }
  };
  const [open, setOpen] = useState<string>();
  // Numbered oldest first (game 1 = first of the weekend), shown newest first.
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
    return out.reverse().map((d) => ({ ...d, games: d.games.reverse() }));
  }, [games]);
  const wins = games.filter((m) => gameResult(m) === "win").length;
  const losses = games.filter((m) => gameResult(m) === "lose").length;
  const minutes = Math.round(games.reduce((n, m) => n + m.duration, 0) / 60);
  const sel = games.findIndex((m) => m.id === open);
  return (
    <>
      <Title icon="games">Historique des games</Title>
      <div className="report-actions">
        {games.length>0 && <button className="btn" onClick={()=>setReplay(games[games.length-1])}>Revoir le dernier bilan</button>}
        {!state.weekend.closedAt && <button className="btn ghost" onClick={()=>setReplay("preview")}><Icon name="games" size={17}/> Aperçu du bilan</button>}
      </div>
      {replay && <MatchReport match={replay} state={state} me={me} onClose={closeReport} note={text=><NoteLine note={text}/>}/>}
      {games.length === 0 && <Holo><span className="muted">Aucune partie enregistrée pour ce week-end.</span></Holo>}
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
      {sel >= 0 && !replay && <GameSheet onReplay={()=>setReplay(games[sel])} state={state} m={games[sel]} n={sel + 1} onClose={() => setOpen(undefined)} />}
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

const CAPTURE_LABEL = { new: "Nouvelle carte", upgrade: "Carte améliorée", gift: "Carte à offrir", plan: "Doublon · plan de stuff" };

function GameSheet({ state, m, n, onClose, onReplay }: { state: PublicState; m: Match; n: number; onClose: () => void; onReplay: () => void }) {
  const names = useItemNames(state.ddVersion);
  const runes = useRunes(state.ddVersion);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const res = gameResult(m);
  const star = m.tracked.find((t) => t.puuid === m.mvp) ?? m.tracked[0];
  const hasDetail = m.tracked.some((t) => t.items || t.rewards);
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
          <button className="btn small" onClick={onReplay}>Rejouer le bilan</button>
          {m.heist && <HeistPairs state={state} result={m.heist} />}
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
              {(t.xp || t.cardRank || t.captures?.length || t.spots?.length) ? (
                <div className="gd-gains">
                  {t.xp ? <span className="gh-tag xp">+{Math.round(t.xp / state.elo.xpPerElo)} Elo</span> : null}
                  {t.cardRank && <RankChange gain={t.cardRank}/>}
                  {t.captures?.map((c, i) => (
                    <span key={i} className={`gd-cap ${c.result}`}>
                      <img src={icon(state.ddVersion, c.champ)} alt="" width={22} height={22} />
                      {champLabel(state, c.champ)} <small>{CAPTURE_LABEL[c.result]}</small>
                    </span>
                  ))}
                  {t.spots?.map((s) => <span key={s} className="gh-tag spot">Atteint · {spotName(s)}</span>)}
                  {t.rewards?.length ? <details className="reward-detail">
                    <summary>Détail des gains</summary>
                    {t.cardRank && <div><span>Marques de carte · partie{t.win && " + victoire"}{t.cardRank.bonus === "build" ? " + stuff" : t.cardRank.bonus === "impact" ? " + kills et assists" : ""}</span><b>+{t.cardRank.gained} / {t.cardRank.total} au total</b></div>}
                    {t.rewards.map((r, i) => <div key={i}><span>{r.label}</span><b>+{r.xp / state.elo.xpPerElo} Elo</b></div>)}
                  </details> : null}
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
              <ul className="gd-notes">{m.notes.map((x, i) => <li key={i}><NoteLine note={x} /></li>)}</ul>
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

function StarterSettings({ state, send, busy, setMsg }: Ctx) {
  if (!state.players.length) return null;
  const choices = [
    ...Object.entries(state.roles).map(([value, label]) => ({ value, label })),
    { value: "FREE", label: "Tirage libre" },
  ];
  return (
    <Holo className="starter-settings">
      <h3 id="starter-roles" tabIndex={-1}><Icon name="card" size={20} /> Tirage de départ</h3>
      <p className="muted">
        Choisis le rôle de chaque joueur pour son prochain tirage. Les changements sont enregistrés immédiatement.
        {state.collectionOn && " Les champions déjà tirés sont conservés."}
      </p>
      <div className="starter-roster">
        {state.players.map(p => {
          const fallback = p.defaultStarterRole ? state.roles[p.defaultStarterRole] : "Tirage libre";
          const preference = p.starterPreference ?? "AUTO";
          const id = `starter-${p.puuid}`;
          return (
            <div className="starter-player" key={p.puuid}>
              <label htmlFor={id}>
                <b>{p.gameName}</b>
                <small>{p.pool.length ? "Pool fixe prioritaire" : `#${p.tagLine}`}</small>
              </label>
              <HexSelect id={id} label={`Rôle de départ de ${p.gameName}`} disabled={busy} minMenuWidth={168}
                value={preference} triggerLabel={preference === "AUTO" ? fallback : undefined}
                options={[...choices, { value: "AUTO", label: "Par défaut", hint: fallback }]}
                onChange={async starterPreference => {
                  if (starterPreference === preference) return;
                  if (await send("setSpecial", { puuid: p.puuid, starterPreference })) {
                    setMsg({ ok: true, text: p.pool.length
                      ? `Choix enregistré pour ${p.gameName}. Son pool fixe reste prioritaire.`
                      : `Rôle de départ enregistré pour ${p.gameName}.` });
                  }
                }} />
            </div>
          );
        })}
      </div>
    </Holo>
  );
}

function Admin({ state, send, busy, setMsg, open }: Ctx & { open: (id: number) => void }) {
  const [key, setKey] = useState("");
  const [riotId, setRiotId] = useState("");
  const [pwd, setPwd] = useState(ls.get("villa:admin") ?? "");
  const [confirming, setConfirming] = useState<string>();
  const [linking, setLinking] = useState<string>();
  const [altId, setAltId] = useState("");
  const [special, setSpecial] = useState<string>();
  const [poolText, setPoolText] = useState("");
  const c = state.config;
  const keyAge = c.keyUpdatedAt ? (Date.now() - c.keyUpdatedAt) / 3600_000 : undefined;

  return (
    <>
      <ThemePicker />
      <div className="stack admin-grid">
        {!c.persistent && (
          <div className="err">
            Pas de base de données branchée : les données ne sont pas sauvegardées durablement. Sur Vercel, crée une base « Neon » gratuite dans Storage et connecte-la (voir le README).
          </div>
        )}

        {c.adminProtected && (
          <Holo className="admin-password">
            <h3>Mot de passe admin</h3>
            <div className="row">
              <input id="admin-pwd" className="field" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} aria-label="Mot de passe admin" />
              <button className="btn" onClick={() => { ls.set("villa:admin", pwd); setMsg({ ok: true, text: "Enregistré sur ce téléphone" }); }}>OK</button>
            </div>
          </Holo>
        )}

        <WeekendSettings state={state} send={send} busy={busy} setMsg={setMsg} open={open} />
        {!state.weekend.closedAt && <>
        <StarterSettings state={state} send={send} busy={busy} setMsg={setMsg} />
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
                  {p.birthday && <span className="alt-chip pool"><Icon name="cake" size={13} /> Anniversaire</span>}
                </div>
              )}
              {special === p.puuid && (
                <div className="special">
                  <label className="muted" htmlFor={`pool-${p.puuid}`}>Champions imposés (séparés par des virgules, vide = tous)</label>
                  <input id={`pool-${p.puuid}`} className="field" placeholder="Veigar, Urgot" value={poolText} onChange={(e) => setPoolText(e.target.value)} />
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>En mode collection, seuls les champions de ce pool ou les choix imposés rapportent de l’Elo. Le coffre tire un champion du pool. Le poste bonus rapporte une relance. En draft, tu choisis pour un allié.</p>
                  <div className="row wrap">
                    <button className={`chip-btn ${p.birthday ? "on" : ""}`} disabled={busy} onClick={() => send("setSpecial", { puuid: p.puuid, birthday: !p.birthday })} aria-pressed={p.birthday}><Icon name="cake" size={14} /> Anniversaire</button>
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
          <h3>Serveur</h3>
          <label className="muted" htmlFor="region">Région Riot</label>
          <HexSelect id="region" label="Région Riot" value={c.regional} onChange={(v) => send("setConfig", { regional: v })}
            options={[
              { value: "europe", label: "Europe", hint: "EUW, EUNE, TR, RU" },
              { value: "americas", label: "Amériques", hint: "NA, BR, LAN, LAS" },
              { value: "asia", label: "Asie", hint: "KR, JP" },
              { value: "sea", label: "SEA / Océanie" },
            ]} />
        </Holo>
        </>}
        <OverlaySetup />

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
