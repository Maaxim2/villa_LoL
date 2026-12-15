import { Icon } from "../hextech";
import type { SpotView } from "@/lib/spots";

/** The frame is animated independently of the still thumbnail. The region glyph
 * stays readable with the same hit area even when the art is unavailable. */
export function EncounterSeal({spot,done=false}:{spot:SpotView;done?:boolean}) {
  const symbol=spot.region==="bilgewater" ? "anchor" : spot.region==="demacia" ? "crest" : "crystal";
  return <span aria-hidden="true" className="encounter-seal" data-done={done}>
    <svg viewBox="-36 -36 72 72" fill="none" stroke="currentColor" className="encounter-rim">
      <path d="M0 -34 L11 -25 25 -22 27 -9 35 0 27 9 23 22 10 24 0 35 -10 24 -23 22 -27 9 -35 0 -27 -9 -25 -22 -11 -25Z"
        fill="var(--sunken)" strokeWidth="1.25"/>
      <circle r="26.5" strokeDasharray="9 3 1 3 1 3.81" strokeWidth="2" className="encounter-dial"/>
      <path d="M-31 0 -26 11 -23 1 -26 -11Z M31 0 26 -11 23 -1 26 11Z M0 -32 -6 -25 0 -28 6 -25Z"
        fill="var(--gold)" strokeWidth=".6"/>
      <circle r="22.8" stroke="var(--gold-hi)" strokeWidth="1.4"/>
    </svg>
    <span className="encounter-art">
      <Icon name={symbol} size={22} />
      {spot.champ && <img alt="" key={spot.champ} draggable={false}
        src={`/api/art?kind=loading&id=${encodeURIComponent(spot.champ)}`}
        onError={e=>{ e.currentTarget.hidden=true; }} />}
    </span>
    <i><Icon name={done ? "check" : symbol} size={13}/></i>
  </span>;
}

export function EncounterMarker({spot,label,done}:{spot:SpotView;label:string;done:boolean}) {
  return <span className="encounter-marker">
    <i className="encounter-light" aria-hidden="true"/>
    <EncounterSeal spot={spot} done={done}/>
    <span className="encounter-label">{label}<small>{done ? "Rencontré" : spot.elo+" Elo"}</small></span>
  </span>;
}
