"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicState } from "@/lib/state";

type Tab = "lb" | "defis" | "bingo" | "games" | "admin";
type Send = (type: string, extra?: Record<string, unknown>) => Promise<boolean>;

const TABS: { id: Tab; ico: string; label: string }[] = [
  { id: "lb", ico: "🏆", label: "Classement" },
  { id: "defis", ico: "🎯", label: "Défis" },
  { id: "bingo", ico: "🔢", label: "Bingo" },
  { id: "games", ico: "📜", label: "Games" },
  { id: "admin", ico: "⚙️", label: "Réglages" },
];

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

const champImg = (v: string, c: string) => `https://ddragon.leagueoflegends.com/cdn/${v}/img/champion/${c}.png`;
const ago = (t?: number) => {
  if (!t) return "jamais";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return `il y a ${Math.round(s / 3600)} h`;
};

export default function Home() {
  const [state, setState] = useState<PublicState>();
  const [tab, setTab] = useState<Tab>("lb");
  const [me, setMeState] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMeState(ls.get("villa:me"));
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

  const load = useCallback(async () => {
    const r = await fetch(`/api/state${me ? `?me=${me}` : ""}`, { cache: "no-store" });
    if (r.ok) setState(await r.json());
  }, [me]);

  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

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
        return false;
      }
      setState(j);
      return true;
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <div className="app"><p className="muted" style={{ paddingTop: 40 }}>Chargement…</p></div>;

  const ctx = { state, me, send, busy, setMsg };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">Villa <span>LoL</span></div>
        {state.players.length > 0 && (
          <select className="me" value={me ?? ""} onChange={(e) => setMe(e.target.value)} aria-label="Qui es-tu ?">
            <option value="">Qui es-tu ?</option>
            {state.players.map((p) => (
              <option key={p.puuid} value={p.puuid}>{p.gameName}</option>
            ))}
          </select>
        )}
      </header>

      {state.lastSyncError && <div className="err">⚠️ {state.lastSyncError}</div>}
      {state.players.length === 0 && tab !== "admin" && (
        <div className="card">
          <h3>Bienvenue à la villa 👋</h3>
          <p className="muted">Commence par ajouter la clé Riot et les 5 joueurs dans les réglages.</p>
          <button className="btn gold" onClick={() => go("admin")}>Aller aux réglages</button>
        </div>
      )}

      {tab === "lb" && <Leaderboard {...ctx} />}
      {tab === "defis" && <Defis {...ctx} />}
      {tab === "bingo" && <Bingo {...ctx} />}
      {tab === "games" && <Games {...ctx} />}
      {tab === "admin" && <Admin {...ctx} />}

      {msg && <div className={`toast ${msg.ok ? "ok" : "err"}`}>{msg.text}</div>}

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => go(t.id)}>
            <span className="ico">{t.ico}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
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

function Leaderboard({ state, send, busy }: Ctx) {
  const medals = ["🥇", "🥈", "🥉"];
  return (
    <>
      <div className="row spread">
        <h2>Classement</h2>
        <button className="btn ghost" disabled={busy} onClick={() => send("sync")}>
          {busy ? "…" : "↻ Synchro"}
        </button>
      </div>
      <p className="muted" style={{ marginTop: -6 }}>Dernière synchro des games : {ago(state.lastSync)}</p>
      <div className="card">
        {state.leaderboard.length === 0 && <p className="muted">Personne pour l'instant.</p>}
        {state.leaderboard.map((p, i) => (
          <div className="lb-row" key={p.puuid}>
            <div className="rank">{medals[i] ?? i + 1}</div>
            <div>
              <div style={{ fontWeight: 700 }}>{p.name}</div>
              <div className="chips">
                <span className="chip">{p.wins}/{p.games} V</span>
                <span className="chip">⭐ {p.mvps} MVP</span>
                <span className="chip">🐌 {p.boulets} boulet</span>
                <span className="chip">🔢 {p.bingo.count}/16</span>
              </div>
            </div>
            <div className="pts">{p.points}</div>
          </div>
        ))}
      </div>

      <h2>Derniers points</h2>
      <div className="card">
        {state.ledger.length === 0 && <p className="muted">Les points apparaîtront après vos premières games.</p>}
        {state.ledger.slice(0, 15).map((e, i) => (
          <div key={i} className="row spread" style={{ padding: "4px 0" }}>
            <span><b>{name(state, e.puuid)}</b> <span className="muted">{e.label}</span></span>
            <b style={{ color: "var(--gold)" }}>+{e.points}</b>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- */

function Defis({ state, me, send, busy }: Ctx) {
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
      <h2>👹 Boss du week-end</h2>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>Objectifs collectifs, toutes vos games confondues.</p>
        {boss.map(([label, v, max]) => (
          <div key={label} style={{ marginBottom: 10 }}>
            <div className="row spread"><span>{label}</span><span className="muted">{v} / {max}{v >= max ? " ✅" : ""}</span></div>
            <div className="bar"><div style={{ width: `${Math.min(100, (v / Math.max(1, max)) * 100)}%` }} /></div>
          </div>
        ))}
      </div>

      {!mine && <div className="err">Choisis qui tu es en haut à droite pour tes défis perso.</div>}

      <h2>🎰 Roulette</h2>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Un champion au hasard pour ta prochaine game. Joué = +{P.roulettePlayed}, gagné avec = +{P.rouletteWin} en plus.
        </p>
        {mine?.roulette ? (
          <div className="row">
            <img className="champ" src={champImg(state.ddVersion, mine.roulette.key)} alt="" />
            <div>
              <div className="muted">Ta prochaine game :</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{mine.roulette.key}</div>
            </div>
          </div>
        ) : (
          <button className="btn gold" disabled={!mine || busy} onClick={() => send("roulette")}>Tirer mon champion</button>
        )}
        <div className="chips" style={{ marginTop: 10 }}>
          {state.players.filter((p) => p.roulette && p.puuid !== me).map((p) => (
            <span className="chip" key={p.puuid}>{p.gameName} : {p.roulette!.key}</span>
          ))}
        </div>
      </div>

      <h2>🕵️ Contrat secret</h2>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Un objectif caché pour ta prochaine game, révélé à tous à la fin. Réussi = +{P.contract}.
        </p>
        {mine?.contract ? (
          <div className={`secret ${shown ? "shown" : ""}`} onClick={() => setShown(!shown)} style={{ fontSize: 17, fontWeight: 700 }}>
            {mine.contract.label}
          </div>
        ) : (
          <button className="btn gold" disabled={!mine || busy} onClick={() => send("contract")}>Piocher un contrat</button>
        )}
        {mine?.contract && <p className="muted">Touche pour révéler / cacher. Ne montre pas ton écran !</p>}
        <div className="chips" style={{ marginTop: 6 }}>
          {state.players.filter((p) => p.hasContract && p.puuid !== me).map((p) => (
            <span className="chip" key={p.puuid}>🤫 {p.gameName} a un contrat</span>
          ))}
        </div>
      </div>

      <h2>🎲 Pari de la prochaine game</h2>
      <div className="card">
        {state.bet ? (
          <>
            <h3>{state.bet.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>Bon pronostic = +{P.bet}. Résolu à la prochaine game jouée à 2 ou plus.</p>
            <div className="row wrap">
              {state.players.map((p) => (
                <button
                  key={p.puuid}
                  className={`btn ${state.bet!.predictions[me ?? ""] === p.puuid ? "gold" : "ghost"}`}
                  disabled={!mine || busy}
                  onClick={() => send("predict", { target: p.puuid })}
                >
                  {p.gameName}
                </button>
              ))}
            </div>
            <p className="muted">
              Ont voté : {Object.keys(state.bet.predictions).map((v) => name(state, v)).join(", ") || "personne"}
            </p>
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelBet")}>Annuler le pari</button>
          </>
        ) : (
          <div className="row wrap">
            <select className="field" value={cat} onChange={(e) => setCat(e.target.value)} style={{ flex: 1 }}>
              <option value="">Au hasard</option>
              {state.betCategories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <button className="btn gold" disabled={busy} onClick={() => send("newBet", { category: cat })}>Lancer un pari</button>
          </div>
        )}
      </div>

      <h2>🎭 Thème de la prochaine game</h2>
      <div className="card">
        {state.theme ? (
          <>
            <h3>{state.theme.label}</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Tous les joueurs de la villa dans la game doivent respecter le thème. Réussi = +{P.theme} chacun.
            </p>
            <button className="btn ghost" disabled={busy} onClick={() => send("cancelTheme")}>Annuler le thème</button>
          </>
        ) : (
          <div className="row wrap">
            <select className="field" value={theme} onChange={(e) => setTheme(e.target.value)} style={{ flex: 1 }}>
              <option value="">Au hasard</option>
              {state.themes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <button className="btn gold" disabled={busy} onClick={() => send("theme", { key: theme })}>Imposer</button>
          </div>
        )}
      </div>

      <h2>⭐ MVP & 🐌 Boulet</h2>
      <div className="card muted">
        Calculés automatiquement à chaque game jouée à 2 ou plus (KDA, part des dégâts, vision, victoire).
        Le MVP prend +{P.mvp}, le Boulet reçoit un gage à faire à la villa. Victoire = +{P.win}, quadra = +{P.quadra}, penta = +{P.penta}.
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- */

function Bingo({ state, me }: Ctx) {
  const [who, setWho] = useState(me);
  useEffect(() => setWho((w) => w ?? me ?? state.players[0]?.puuid), [me, state.players]);
  const p = state.players.find((x) => x.puuid === who);
  const P = state.points;
  return (
    <>
      <h2>Bingo LoL</h2>
      <p className="muted" style={{ marginTop: -6 }}>
        Les cases se cochent toutes seules après chaque game. Case +{P.bingoCell}, ligne +{P.bingoLine}, carton plein +{P.bingoFull}.
      </p>
      <select className="field" value={who ?? ""} onChange={(e) => setWho(e.target.value)} style={{ marginBottom: 12 }}>
        {state.players.map((x) => <option key={x.puuid} value={x.puuid}>{x.gameName}</option>)}
      </select>
      {p && (
        <div className="card">
          <div className="grid4">
            {p.bingo.map((c) => (
              <div key={c.key} className={`cell ${c.done ? "done" : ""}`}>{c.done ? "✓ " : ""}{c.label}</div>
            ))}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {p.bingoScore.count}/16 cases · {p.bingoScore.lines} ligne(s) · {p.bingoScore.points} pts
          </p>
        </div>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- */

function Games({ state }: Ctx) {
  return (
    <>
      <h2>Games du week-end</h2>
      {state.matches.length === 0 && <div className="card muted">Aucune game depuis le début du week-end.</div>}
      {state.matches.map((m) => (
        <div className="card" key={m.id}>
          <div className="row spread">
            <b>{m.mode === "CLASSIC" ? "Faille" : m.mode}</b>
            <span className="muted">
              {new Date(m.start).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {Math.round(m.duration / 60)} min
            </span>
          </div>
          {m.tracked.map((t) => (
            <div key={t.puuid} className="row" style={{ marginTop: 8 }}>
              <img className="champ sm" src={champImg(state.ddVersion, t.champion)} alt="" />
              <span style={{ flex: 1 }}>
                <b>{name(state, t.puuid)}</b> <span className="muted">{t.champion}</span>
                {m.mvp === t.puuid && " ⭐"}
                {m.boulet === t.puuid && " 🐌"}
              </span>
              <span className={t.win ? "win" : "lose"}>{t.k}/{t.d}/{t.a}</span>
            </div>
          ))}
          {(m.notes.length > 0 || m.boulet) && <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "10px 0" }} />}
          {m.notes.map((n, i) => <div className="feed-note" key={i}>{n}</div>)}
          {m.boulet && (
            <div className="feed-note">🐌 Gage pour <b>{name(state, m.boulet)}</b> : {m.gage}</div>
          )}
        </div>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- */

function Admin({ state, send, busy, setMsg }: Ctx) {
  const [key, setKey] = useState("");
  const [riotId, setRiotId] = useState("");
  const [pwd, setPwd] = useState(ls.get("villa:admin") ?? "");
  const toLocal = (t: number) => {
    const d = new Date(t - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  };
  const [start, setStart] = useState(toLocal(state.config.startTime));
  const c = state.config;
  const keyAge = c.keyUpdatedAt ? (Date.now() - c.keyUpdatedAt) / 3600_000 : undefined;

  return (
    <>
      <h2>Réglages</h2>
      {!c.persistent && (
        <div className="err">
          Pas de base de données branchée : les données ne sont pas sauvegardées durablement. Sur Vercel, ajoute
          l'intégration « Upstash for Redis » (voir le README).
        </div>
      )}

      {c.adminProtected && (
        <div className="card">
          <h3>Mot de passe admin</h3>
          <div className="row">
            <input className="field" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} />
            <button className="btn" onClick={() => { ls.set("villa:admin", pwd); setMsg({ ok: true, text: "Enregistré sur ce téléphone" }); }}>OK</button>
          </div>
        </div>
      )}

      <div className="card">
        <h3>🔑 Clé API Riot</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          {c.hasKey
            ? c.keyFromEnv
              ? "Clé fournie par la configuration du serveur."
              : `Clé ajoutée ${ago(c.keyUpdatedAt)}.${keyAge !== undefined && keyAge > 20 ? " ⚠️ Elle expire bientôt (24h)." : ""}`
            : "Aucune clé pour l'instant."}{" "}
          Une clé de dev expire au bout de 24h : régénère-la sur{" "}
          <a href="https://developer.riotgames.com" target="_blank" rel="noreferrer" style={{ color: "var(--blue)" }}>developer.riotgames.com</a>{" "}
          et colle-la ici.
        </p>
        <div className="row">
          <input className="field" placeholder="RGAPI-…" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn gold" disabled={busy || !key} onClick={async () => { if (await send("setKey", { key })) { setKey(""); setMsg({ ok: true, text: "Clé enregistrée" }); } }}>OK</button>
        </div>
      </div>

      <div className="card">
        <h3>👥 Joueurs ({state.players.length}/5)</h3>
        {state.players.map((p) => (
          <div key={p.puuid} className="row spread" style={{ padding: "6px 0" }}>
            <span>{p.gameName}<span className="muted">#{p.tagLine}</span></span>
            <button className="btn ghost" disabled={busy} onClick={() => { if (confirm(`Retirer ${p.gameName} ?`)) send("removePlayer", { puuid: p.puuid }); }}>Retirer</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 8 }}>
          <input className="field" placeholder="Pseudo#EUW" value={riotId} onChange={(e) => setRiotId(e.target.value)} />
          <button className="btn gold" disabled={busy || !riotId} onClick={async () => { if (await send("addPlayer", { riotId })) { setRiotId(""); setMsg({ ok: true, text: "Joueur ajouté" }); } }}>Ajouter</button>
        </div>
      </div>

      <div className="card">
        <h3>🌍 Serveur & début du week-end</h3>
        <label className="muted">Région Riot</label>
        <select className="field" value={c.regional} onChange={(e) => send("setConfig", { regional: e.target.value })}>
          <option value="europe">Europe (EUW, EUNE, TR, RU)</option>
          <option value="americas">Amériques (NA, BR, LAN, LAS)</option>
          <option value="asia">Asie (KR, JP)</option>
          <option value="sea">SEA / Océanie</option>
        </select>
        <label className="muted" style={{ display: "block", marginTop: 10 }}>Seules les games après cette date comptent</label>
        <div className="row">
          <input className="field" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          <button className="btn" disabled={busy} onClick={() => send("setConfig", { startTime: new Date(start).getTime() })}>OK</button>
        </div>
      </div>

      <div className="card">
        <h3>🔢 Bingo</h3>
        <button className="btn ghost" disabled={busy} onClick={() => { if (confirm("Nouvelles grilles pour tout le monde ? Les cases cochées seront perdues.")) send("newBingo"); }}>
          Redistribuer les grilles
        </button>
      </div>
    </>
  );
}
