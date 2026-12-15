import { useState } from "react";
import type { Card } from "@/lib/types";
import { CARD_RANKS, CHALLENGER_WINS, IMPACT_TARGET, MAX_MARKS, MAX_TIER, TIERS, cardRankGain, cardStanding, type CardRankGain } from "@/lib/card-rank";
import { Icon } from "./hextech";

const plural = (n: number) => n === 1 ? "" : "s";
const reward = (r: typeof CARD_RANKS[number]) =>
  r.reward === "build" ? "Stuff de la carte" : r.reward === "plan" ? "Plan au choix" : "";

export function RankChange({ gain }: { gain: CardRankGain }) {
  const up = gain.tier !== gain.from;
  const waiting = gain.total === MAX_MARKS && gain.tier < MAX_TIER;
  return <span className={`card-reward tier-${gain.tier}`} data-promoted={up}>
    <Icon name={up ? "climb" : "card"} size={18}/>
    <b>{up ? `${TIERS[gain.from]} → ${TIERS[gain.tier]}` : TIERS[gain.tier]}</b>
    {gain.gained > 0 && `+${gain.gained} marque${plural(gain.gained)}`}
    {waiting && ` · ${gain.wins}/${CHALLENGER_WINS} victoires`}
    {gain.builds > 0 && " · Tirage de stuff"}
    {gain.plans > 0 && " · +1 plan de stuff"}
  </span>;
}

export function RankPanel({ card, simulate, reset, restart, last }: {
  card: Card;
  simulate?: (gain: CardRankGain) => void;
  reset?: () => void;
  restart?: () => void;
  last?: CardRankGain;
}) {
  const [objective, setObjective] = useState(true);
  const { rank, next, marks, winsLeft } = cardStanding(card);
  const needWins = next?.tier === MAX_TIER && winsLeft > 0;
  return <section className="card-rank-panel" aria-label="Rang de la carte">
    <div className="rank-status" aria-live="polite">
      <b>{next ? `${rank.name} → ${next.name}` : "Challenger · rang maximal"}</b>
      <span>{marks}{next && ` / ${next.marks}`} marques</span>
    </div>
    <div className="rank-track" role="progressbar" aria-label="Marques de rang" aria-valuenow={marks} aria-valuemin={0} aria-valuemax={MAX_MARKS}>
      {CARD_RANKS.map(r=>
        <span key={r.id} className={`tier-${r.tier}`} data-reached={r.tier<=rank.tier}
          data-current={r.tier===rank.tier} title={`${r.name} · ${r.marks} marques${r.reward ? " · "+reward(r) : ""}`}>
          <i/><small>{r.marks}</small>
        </span>
      )}
    </div>
    {needWins && <div className="rank-gate">Encore {winsLeft} victoire{plural(winsLeft)} avec ce champion pour Challenger.</div>}
    <details className="rank-info">
      <summary>Comment monter en rang ?</summary>
      <ul>
        <li><b>+1</b> pour une partie comptée avec ce champion.</li>
        <li><b>+1</b> pour une victoire.</li>
        <li><b>+1</b> pour un stuff de la carte respecté ou au moins {IMPACT_TARGET} kills et assists cumulés. Ce bonus se gagne une seule fois par partie.</li>
      </ul>
      <p>Les marques se cumulent. Challenger demande aussi {CHALLENGER_WINS} victoires avec ce champion. L’XP de maîtrise et ton Elo progressent séparément.</p>
      <ol>
        {CARD_RANKS.map(r=><li key={r.id} className={`tier-${r.tier}`}>
          <b>{r.name}</b><span>{r.marks} marques</span><small>{reward(r)}</small>
        </li>)}
      </ol>
      <p>Le tirage ajoute un stuff encore disponible pour ce champion. Un plan te laisse choisir la carte.</p>
    </details>
    {simulate && <div className="rank-trial">
      <div className="rank-trial-head"><b>Simuler le rang</b>
        <button type="button" onClick={()=>{reset?.();setObjective(true);}}>Réinitialiser</button>
      </div>
      {next && <label><input type="checkbox" checked={objective} onChange={e=>setObjective(e.currentTarget.checked)} />
        Stuff respecté ou {IMPACT_TARGET} kills et assists cumulés
      </label>}
      {next && <div className="trial-actions">
        {[true,false].map(win=>{
          const gain = cardRankGain(card, {win,build:objective,kills:0,assists:0});
          return <button type="button" key={String(win)} disabled={!win && !gain.gained}
            onClick={()=>simulate(gain)}>{win?"Victoire":"Défaite"} <b>{gain.gained ? "+"+gain.gained : ""}</b></button>;
        })}
      </div>}
      {!next && <button className="trial-again" type="button" onClick={()=>{ restart?.(); setObjective(true); }}>Repartir de Bronze</button>}
      <div aria-live="polite">{last && <RankChange gain={last}/>}</div>
    </div>}
  </section>;
}
