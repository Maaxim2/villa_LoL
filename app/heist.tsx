"use client";

import { useEffect, useState } from "react";
import { HEIST_TARGETS, weakestPair, type HeistResult } from "@/lib/heist";
import type { LiveView } from "@/lib/live";
import type { PublicState } from "@/lib/state";
import { Icon } from "./hextech";

function useHeistProgress(createdAt?: number, me?: string) {
  const [last, setLast] = useState<LiveView["heist"]>();
  useEffect(() => {
    if (createdAt == null) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const res = await fetch("/api/live", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error();
        const { live } = await res.json() as { live: LiveView[] };
        const views = live.filter(v => v.heist?.createdAt === createdAt).sort((a, b) => b.at - a.at);
        const view = views.find(v => v.puuid === me) ?? views[0];
        if (!controller.signal.aborted) setLast(view?.heist);
      } catch {
        if (!controller.signal.aborted) setLast(undefined);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, 8000);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [createdAt, me]);
  return last?.createdAt === createdAt ? last : undefined;
}

export function HeistPairs({ state, result, live = false }: { state: PublicState; result: HeistResult; live?: boolean }) {
  const name = (id: string) => state.players.find(p => p.puuid === id)?.gameName ?? "Ancien joueur";
  const weak = weakestPair(result);
  const label = result.elo === 10 ? "Casse réussi" : result.elo ? "Petit butin" : live ? "Casse en cours" : "Casse manqué";
  return <section className="heist-results">
    <div className="heist-reward" aria-live="polite">
      <Icon name="anchor" size={22} />
      <div><b>{label}</b><small>{live ? "Estimation en direct" : "Casse de Bilgewater"}</small></div>
      <strong>+{result.elo} Elo <small>par joueur</small></strong>
    </div>
    {live && weak.count < result.target && <p className="muted">
      {name(weak.a)} et {name(weak.b)} ont encore {result.target - weak.count} élimination{result.target - weak.count > 1 ? "s" : ""} à partager pour atteindre le grand butin.
    </p>}
    <ul className="heist-pairs">
      {[...result.pairs].sort((a, b) => a.count - b.count).map(pair => (
        <li key={pair.a + ":" + pair.b} className={pair.count >= result.target ? "full" : ""}>
          <span>{name(pair.a)} <i>+</i> {name(pair.b)}</span>
          <b>{pair.count} / {result.target}</b>
          <div aria-hidden><span style={{ width: Math.min(100, 100 * pair.count / result.target) + "%" }} /></div>
        </li>
      ))}
    </ul>
  </section>;
}

interface Props {
  state: PublicState;
  me?: string;
  busy: boolean;
  onStart: () => void;
  onCancel: () => void;
}

export function HeistPanel({ state, me, busy, onStart, onCancel }: Props) {
  const running = state.heist;
  const live = useHeistProgress(running?.createdAt, me);
  const available = state.activities.some(a => a.key === "heist" && a.available);
  const targets = state.heistTargets ?? HEIST_TARGETS;
  const note = !state.collectionOn ? "Lancez la collection pour jouer le casse."
    : state.players.length < 2 ? "Il faut au moins deux joueurs inscrits."
    : state.active ? `Le défi « ${state.active.label} » est déjà en cours.`
    : !available ? "Une étape de carte est prioritaire." : undefined;
  return <div className="heist-plan">
    <div className="heist-eyebrow"><Icon name="anchor" size={18} />
      {running ? "Casse lancé" : "Coopération · 2 à 5 joueurs"}
    </div>
    <p>Partagez des éliminations avec chaque allié de la villa. Un kill et une assist ou deux assists sur le même ennemi font avancer le duo.</p>
    {live && <HeistPairs state={state} result={live} live />}
    <table className="heist-table">
      <caption>Éliminations nécessaires par duo</caption>
      <thead><tr><th>Alliés</th><th>Duos</th><th>+5 Elo</th><th>+10 Elo</th></tr></thead>
      <tbody>{[2, 3, 4, 5].map(n => <tr key={n} className={live?.pairs.length === n * (n - 1) / 2 ? "active" : ""}>
        <th scope="row">{n}</th><td>{n * (n - 1) / 2}</td><td>{targets[n] - 1}</td><td>{targets[n]}</td>
      </tr>)}</tbody>
    </table>
    <p className="muted">Le duo le moins avancé fixe le gain de chacun. Les deux butins ne se cumulent pas.</p>
    {running ? <>
      <p className="small-note">{live ? "La synchro confirmera le butin." : "Les duos apparaîtront ici si un allié utilise l’overlay."} Le casse attend une partie où tous les joueurs de la villa sont alliés et éligibles, avec un journal complet.</p>
      <button className="btn ghost" disabled={busy} onClick={onCancel}>Annuler le casse</button>
    </> : <>
      <span className="small-note">{note ?? "La Taverne des contrebandiers propose aussi ce défi à 900 Elo."}</span>
      <button className="btn" disabled={busy || !available} onClick={onStart}>Lancer le casse</button>
    </>}
  </div>;
}
