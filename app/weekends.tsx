"use client";

import { useEffect, useState } from "react";
import type { ActionState, PublicState } from "@/lib/state";
import type { WeekendArchive } from "@/lib/types";
import { HexDateTime, HexSelect } from "./controls";
import { Icon } from "./hextech";

const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const period = (start: number, end?: number) => !end ? "Début le " + date.format(start) :
  start > end ? "Clôturé le " + date.format(end) : date.formatRange(start, end);
const games = (n: number) => n + (n > 1 ? " parties" : " partie");
const players = (n: number) => n + (n > 1 ? " joueurs" : " joueur");
const archiveOption = (a: WeekendArchive) => ({
  value: String(a.id), label: a.name, hint: "N° " + a.id + " · " + period(a.startTime, a.closedAt) + " · " + games(a.games),
});

export function hasResults(state: PublicState) {
  return !state.weekend.closedAt || state.archives.some(a => a.id === state.weekend.id);
}

export function WeekendStats({ state }: { state: PublicState }) {
  return <div className="weekend-stats holo static">
    {state.players.length === 0 && <span className="muted">Aucun joueur inscrit.</span>}
    {state.leaderboard.map(p => {
      const tracked = state.matches.flatMap(m => m.tracked.filter(t => t.puuid === p.puuid && t.counted !== false));
      const sum = (field: "k" | "d" | "a") => tracked.reduce((n, t) => n + t[field], 0);
      const points = state.ledger.filter(e => e.puuid === p.puuid);
      return <article key={p.puuid}>
        <div className="row spread"><strong>{p.name}</strong><b>{p.elo} Elo</b></div>
        <p>{p.wins} V · {p.games - p.wins} D{p.games > 0 && " · " + Math.round(100 * p.wins / p.games) + " % de victoires"}</p>
        <dl>
          <div><dt>K / D / A</dt><dd>{sum("k")} / {sum("d")} / {sum("a")}</dd></div>
          <div><dt>MVP</dt><dd>{p.mvps}</dd></div>
          <div><dt>Boulets</dt><dd>{p.boulets}</dd></div>
          <div><dt>Cartes</dt><dd>{p.cards}</dd></div>
        </dl>
        {points.length > 0 && <details>
          <summary>Détail des points · {points.reduce((n, e) => n + e.points, 0)}</summary>
          {points.map((e, i) => <div key={i} className="ledger-row">
            <span>{e.label}</span><b>{e.points > 0 && "+"}{e.points}</b>
          </div>)}
        </details>}
      </article>;
    })}
  </div>;
}

/** Choosing a past weekend only changes what this device reads. */
export function WeekendBar({ current, view, select, manage, loading }: {
  current: PublicState; view: PublicState; select: (id: number) => void; manage: () => void; loading: boolean;
}) {
  const { weekend } = view;
  const choices = current.archives.map(archiveOption);
  if (!current.weekend.closedAt) choices.unshift({
    value: String(current.weekend.id), label: current.weekend.name, hint: "En cours · " + games(current.matches.length),
  });
  const empty = view === current && !hasResults(current);
  return (
    <section className="weekend-bar" aria-label="Week-end affiché">
      <div className="weekend-info">
        <span className="weekend-status" data-closed={!!weekend.closedAt}>
          {empty ? "Entre deux week-ends" : weekend.closedAt ? "Archive · Lecture seule" : "En cours"}
        </span>
        <strong>{weekend.name}</strong>
        {!empty && <small>{period(view.config.startTime, weekend.closedAt)} · {games(view.matches.length)}</small>}
      </div>
      {(choices.length > 1 || (empty && choices.length > 0)) && (
        <HexSelect label="Changer de week-end" value={String(weekend.id)} options={choices}
          triggerLabel={empty ? "Consulter les archives" : "Changer de week-end"} onChange={v => select(Number(v))} />
      )}
      {loading ? <span role="status">Chargement…</span> : view !== current && !current.weekend.closedAt ?
        <button className="btn ghost" onClick={() => select(current.weekend.id)}>Retour au week-end en cours</button> :
        <button className="btn ghost" onClick={manage}>Gérer les week-ends</button>}
    </section>
  );
}

type SettingsProps = {
  state: PublicState;
  send: (action: string, extra?: Record<string, unknown>) => Promise<ActionState | undefined>;
  busy: boolean;
  setMsg: (m: { ok: boolean; text: string }) => void;
  open: (id: number) => void;
};

export function WeekendSettings({ state, send, busy, setMsg, open }: SettingsProps) {
  const { weekend, archives } = state;
  const [form, setForm] = useState<"edit" | "close" | "new">();
  const [removing, setRemoving] = useState<number>();
  const [name, setName] = useState("");
  const [start, setStart] = useState(state.config.startTime);
  const [roster, setRoster] = useState("");
  const closed = !!weekend.closedAt;
  const previous = archives.filter(a => a.id !== weekend.id);
  const startForm = (mode: typeof form) => {
    setRemoving(undefined);
    setForm(mode);
    setName(mode === "edit" ? weekend.name : "Week-end " + (weekend.id + 1));
    setStart(state.config.startTime);
    setRoster("");
  };
  const confirm = async () => {
    const result = form === "edit" ? await send("setConfig", { name, startTime: start === state.config.startTime ? undefined : start })
      : form === "close" ? await send("closeWeekend")
      : await send(closed ? "startWeekend" : "restartWeekend", { name, rosterId: roster ? Number(roster) : undefined });
    if (!result) return;
    setForm(undefined);
    setMsg({ ok: true, text: form === "edit" ? "Week-end mis à jour." : form === "close" ?
      "Week-end clôturé. Le bilan est dans les archives." : result.weekend.name + " commence. Tu peux lancer le tirage dans Collection." });
  };
  const remove = async (archive: WeekendArchive) => {
    if (!await send("deleteArchive", { archiveId: archive.id, closedAt: archive.closedAt })) return;
    setRemoving(undefined);
    setMsg({ ok: true, text: "Archive « " + archive.name + " » supprimée." });
  };
  useEffect(() => {
    if (!form && !removing) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy && !document.querySelector(".hx-pop")) {
        setForm(undefined);
        setRemoving(undefined);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [busy, form, removing]);
  return (
    <section id="weekends" className="weekend-settings holo static" aria-label="Gestion des week-ends">
      <div className="weekend-editor">
        <h3><Icon name="games" size={20} /> Week-ends</h3>
        <div className="weekend-info">
          <span className="weekend-status" data-closed={closed}>{!hasResults(state) ? "En attente" : closed ? "Clôturé" : "En cours"}</span>
          <strong>{weekend.name}</strong>
          {hasResults(state) && <small>{period(state.config.startTime, weekend.closedAt)} · {players(state.players.length)} · {games(state.matches.length)}</small>}
        </div>
        {!form ? <>
          <p>{closed ? "Les inscriptions sont conservées pour le prochain départ."
            : "Clôture pour figer le bilan ou repars à zéro dans un nouveau week-end. Les deux options gardent une archive."}</p>
          <div className="row wrap">
            <button className="btn gold" disabled={busy} onClick={() => startForm("new")}>
              {closed ? "Nouveau week-end" : "Repartir à zéro"}
            </button>
            {!closed && <>
              <button className="btn ghost" disabled={busy} onClick={() => startForm("close")}>Clôturer</button>
              <button className="btn ghost" disabled={busy} onClick={() => startForm("edit")}>Modifier le nom ou la date</button>
            </>}
          </div>
        </> : (
          <div className="weekend-confirm stack" role="group" aria-labelledby="weekend-action">
            <b id="weekend-action">{form === "edit" ? "Modifier le week-end" : form === "close" ?
              "Clôturer ce week-end pour toute la villa ?" : closed ? "Commencer un nouveau week-end" : "Archiver et repartir à zéro ?"}</b>
            {form !== "edit" && !closed && <div>
              <p>Le classement, les trophées et les parties seront en lecture seule. Seules les parties déjà synchronisées seront archivées.</p>
              <small>Dernière synchro · {state.lastSync ? date.format(state.lastSync) : "aucune"}</small>
              {state.lastSyncError && <strong className="weekend-warning">La dernière synchro a signalé une erreur.</strong>}
            </div>}
            {form === "new" && <p>Tout le monde repart à {state.elo.base} Elo dès maintenant, sans cartes, défis ni découvertes.
              Les comptes liés, les rôles de départ, les pools et les réglages Riot sont conservés.</p>}
            {form !== "close" && <label>Nom du {form === "new" && "nouveau "}week-end
              <input className="field" maxLength={48} value={name} onChange={e => setName(e.target.value)} />
            </label>}
            {form === "edit" && <div>
              <label htmlFor="start">Début des parties à synchroniser</label>
              <HexDateTime id="start" label="Début du week-end" value={start} onChange={setStart} onCommit={setStart} />
              <small>Modifier la date conserve les résultats déjà enregistrés.</small>
            </div>}
            {form === "new" && previous.length > 0 && <div>
              <label htmlFor="weekend-roster">Joueurs à reprendre</label>
              <HexSelect id="weekend-roster" label="Joueurs à reprendre" value={roster} onChange={setRoster}
                options={[{ value: "", label: "Groupe actuel", hint: players(state.players.length) },
                  ...previous.map(a => ({ ...archiveOption(a), hint: players(a.players) + " · " + date.format(a.startTime) }))]} />
            </div>}
            <div className="row wrap">
              <button className="btn ghost" disabled={busy} onClick={() => setForm(undefined)}>Annuler</button>
              <button className="btn gold" disabled={busy || (form !== "close" && !name.trim())} onClick={confirm}>
                {form === "edit" ? "Enregistrer" : form === "close" ? "Confirmer la clôture" : closed ? "Démarrer" : "Archiver et repartir à zéro"}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="weekend-archives">
        <h3><Icon name="trophy" size={20} /> Archives ({archives.length})</h3>
        {!archives.length && <p>Les week-ends clôturés apparaîtront ici. Tu pourras aussi les consulter dans Classement et Historique.</p>}
        {archives.map(a => <div key={a.id} className="weekend-entry">
          <div className="weekend-info">
            <strong>{a.name}</strong>
            <small>{period(a.startTime, a.closedAt)}</small>
            <small>N° {a.id} · {players(a.players)} · {games(a.games)}</small>
          </div>
          {removing === a.id ? (
            <div className="weekend-danger" role="group" aria-label={"Supprimer " + a.name + " ?"}>
              <p>Supprimer définitivement « {a.name} » pour toute la villa ? Ses stats, ses cartes et son historique seront perdus.</p>
              <div className="row wrap">
                <button className="btn ghost" disabled={busy} onClick={() => setRemoving(undefined)}>Annuler</button>
                <button className="btn ghost delete-archive" disabled={busy} onClick={() => remove(a)}>Supprimer définitivement</button>
              </div>
            </div>
          ) : <div className="row wrap">
            <button className="btn ghost" aria-label={"Consulter " + a.name} disabled={busy} onClick={() => open(a.id)}>Consulter</button>
            <button className="btn ghost delete-archive" aria-label={"Supprimer " + a.name} disabled={busy}
              onClick={() => { setForm(undefined); setRemoving(a.id); }}>Supprimer</button>
          </div>}
        </div>)}
      </div>
    </section>
  );
}
