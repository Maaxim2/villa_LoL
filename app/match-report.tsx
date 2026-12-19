"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { PublicState } from "@/lib/state";
import type { MatchRecord } from "@/lib/types";
import { Icon, reduceMotion } from "./hextech";
import { CityEmblem } from "./city-emblem";
import { useTheme } from "./theme";
import { RankChange } from "./card-progression";
import { cardRankGain } from "@/lib/card-rank";

const samples = ["Silex","Volt","Iris","Mica","Écho"];
const capLabel = {new:"Nouvelle carte",upgrade:"Carte améliorée",gift:"Nouvelle carte · copie à offrir",plan:"Plan de stuff · doublon de"} as const;

// Presentation only. No sample is ever inserted in the match store or the seen-game list.
export function sampleMatch(win:boolean, state:PublicState): MatchRecord {
  const champs = state.champList;
  const pick = (i:number) => champs[i % champs.length]?.id ?? "—";
  return {
    id:"preview-"+win,start:0,mode:"CLASSIC",duration:1928,notes:[],
    mvp:win ? "0":"1", boulet:"4", gage:"Préparer la prochaine tournée de boissons.",
    tracked:samples.map((_,i)=>({
      puuid:String(i),champion:pick(20+i*16),win,k:[14,8,7,3,2][i],d:[3,2,6,4,7][i],a:[11,15,4,12,16][i],
      xp:win?360-i*50:135-i*20,pentas:win && i===0 ? 1:0,
      captures:i===0 && win ? [{champ:pick(4),result:"new"}] : [],
      cardRank:i===0 ? cardRankGain({tier:8,rankMarks:15,wins:2},{win,kills:14,assists:11,build:false}) : undefined,
      spots:win && i===0 ? ["quais"] : [],
    })),
  };
}

function Insignia({won}:{won:boolean}) {
  const [theme] = useTheme();
  return <div className="victory-device" aria-hidden="true">
    <svg viewBox="-270 -75 540 150" fill="none" stroke="currentColor">
      {[-1,1].map(side=><g key={side} transform={`scale(${side},1)`} className="laurel">
        <path d="M37 -32 88 -32 102 -42 233 -42 172 -24 193 -24 94 9 59 9" opacity=".18" fill="currentColor"/>
        <path d="M32 -27H91L108 -39H236L122 -7H77L56 14 112 4 175 -14 124 12 76 25 52 46 107 26 74 52 38 55" strokeWidth="1.6"/>
        <path d="M54 -16 H93 L112 -32 H181 L119 -17 H108 L95 -7 H57Z M89 15 134 4 86 23 62 37Z" fill="currentColor"/>
        <path d="M58 -10H93L115 -26H165M61 -3H75M116 25H180M193 25H255" opacity=".68"/>
        <path d="M179 25 186 21 193 25 186 29Z M239 -39 248 -42 254 -39 245 -36Z" fill="currentColor"/>
      </g>)}
      <circle r="63" strokeDasharray="2 5.33" className="insignia-rim" strokeWidth="4"/>
      <circle r="56" fill="var(--sunken)" strokeWidth="2"/>
      <circle r="51" opacity=".65"/>
      <path d="M-12 -57 0 -71 12 -57 0 -61Z M-12 57 0 71 12 57 0 61Z" fill="currentColor"/>
    </svg>
    <CityEmblem theme={theme} mood={won ? "streak" : "lose"}/>
  </div>;
}

function Gain({value,still}:{value:number;still:boolean}) {
  const amount = useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    const node=amount.current!;
    if(still) { node.textContent=String(value); return; }
    let frame=0;
    const start=performance.now()+220;
    const tick=(time:number)=>{
      const t=Math.max(0,Math.min(1,(time-start)/820));
      node.textContent=String(Math.round(value*(1-(1-t)**3)));
      if(t<1) frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[value,still]);
  return <>{value>0 && "+"}<span ref={amount}>{still ? value : 0}</span></>;
}

type Props = {
  state: PublicState; match: MatchRecord; me?: string; preview?:boolean;
  onClose:()=>void; note:(value:string)=>ReactNode;
};

export function MatchReport(props: Omit<Props,"match"|"preview"> & {match:MatchRecord|"preview"}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [sampleWin,choose] = useState(()=>props.match!=="preview" ||
    new URLSearchParams(location.search).get("issue")!=="defaite");
  const playSample = (won:boolean) => {
    choose(won);
    setRun(n=>n+1);
    const url=new URL(location.href);
    if(url.searchParams.get("vue")==="bilan") {
      url.searchParams.set("issue",won?"victoire":"defaite");
      history.replaceState(history.state,"",url);
    }
  };
  const [run,setRun] = useState(0);
  const match=props.match==="preview" ? sampleMatch(sampleWin,props.state) : props.match;
  useEffect(()=>{
    const box=dialog.current!;
    box.showModal();
    return ()=>box.close();
  },[]);
  return <dialog ref={dialog} className="match-report" aria-label="Bilan de partie"
    onCancel={e=>{ e.preventDefault(); props.onClose(); }}>
    <div className="report-controls">
      {props.match==="preview" && <div className="sample-outcome">
        <span>Aperçu fictif</span>
        {[true,false].map(w=><button key={String(w)} aria-pressed={sampleWin===w}
          onClick={()=>playSample(w)}>{w?"Victoire":"Défaite"}</button>)}
      </div>}
      <button onClick={()=>{ dialog.current?.scrollTo(0,0);setRun(n=>n+1); }} aria-label="Rejouer le bilan" title="Rejouer le bilan"><Icon name="sync" size={18}/></button>
      <button onClick={props.onClose} aria-label="Fermer le bilan">×</button>
    </div>
    <ReportSequence key={match.id+":"+run} {...props} preview={props.match==="preview"} match={match}/>
  </dialog>;
}

function ReportSequence({state,match,me,preview,note,onClose}:Props) {
  const {tracked,mvp,boulet,notes,gage}=match;
  const [still,skip] = useState(reduceMotion);
  const [ready,setReady] = useState(still);
  const root=useRef<HTMLDivElement>(null);
  const title=useRef<HTMLDivElement>(null);
  const origin=useRef<number | null>(null);
  const pentas=tracked.filter(t=>t.pentas);
  const duration=pentas.length?2950:1780;
  useEffect(()=>{
    root.current?.closest("dialog")?.scrollTo(0,0);
    const mq=matchMedia("(prefers-reduced-motion: reduce)");
    const change=()=>{if(mq.matches){skip(true);setReady(true);}};
    mq.addEventListener("change",change);
    const timer=setTimeout(()=>{
      if(title.current) origin.current=title.current.getBoundingClientRect().top;
      setReady(true);
    },duration);
    return ()=>{clearTimeout(timer);mq.removeEventListener("change",change);};
  },[duration]);
  useLayoutEffect(()=>{
    // Move the crest from its actual introductory position, including on
    // short phones and for matches with just one participant.
    if(!ready || still || origin.current===null || !title.current) return;
    const dy=origin.current-title.current.getBoundingClientRect().top;
    const a=title.current.animate([{transform:`translateY(${dy}px) scale(1.13)`},{transform:"none"}],
      {duration:640,easing:"cubic-bezier(.2,.8,.2,1)"});
    return ()=>a.cancel();
  },[ready,still]);
  const who=(id:string)=>preview ? samples[Number(id)] : state.players.find(p=>p.puuid===id)?.gameName ?? "Joueur";
  const champ=(id:string)=>state.champList.find(c=>c.id===id)?.name ?? id;
  const mine=tracked.find(t=>t.puuid===(preview?"0":me));
  const hero=mine ?? tracked.find(t=>t.puuid===mvp) ?? tracked[0];
  if(!hero) return <p>Aucun participant enregistré.</p>;
  const split=!mine && tracked.some(t=>t.win!==hero.win);
  const outcome=split?"split":hero.win?"win":"lose";
  const mode=match.mode==="CLASSIC"?"Faille de l’invocateur":match.mode==="CHERRY"?"Arena":match.mode;
  const time=Math.floor(match.duration/60)+":"+String(match.duration%60).padStart(2,"0");
  const elo=hero.xp==null ? undefined : Math.round(hero.xp/state.elo.xpPerElo);
  return <div ref={root} className="report-scene" data-outcome={outcome} data-stage={ready?"summary":"intro"}
    data-still={still} data-penta={!!pentas.length}>
    <div className="report-sky" aria-hidden="true"/>
    {!still && <div className="report-dust" aria-hidden="true">{Array.from({length:42},(_,i)=>
      <i key={i} style={{left:(i*37%99)+"%",top:(i*61%97)+"%",animationDelay:-(i*.41)+"s",animationDuration:4+i%7+"s"}}/>)}</div>}
    <div className="report-stage">
      <div className="report-title" ref={title}>
        {!still && <div className="report-flare" aria-hidden="true">
          {Array.from({length:28},(_,i)=><i key={i} style={{"--angle":i*360/28+"deg","--reach":(i%4+6)*19+"px","--delay":(.23+i%4*.055)+"s"} as CSSProperties}/>)}
        </div>}
        <Insignia won={hero.win}/>
        <h1>{split?"Villa contre villa":hero.win?"Victoire":"Défaite"}</h1>
        <div className="match-context">{mode} <span>◆</span> {time}</div>
        {!!pentas.length && <div className="report-penta">
          <div aria-hidden="true">{Array.from({length:5},(_,i)=><i key={i} style={{animationDelay:i*.11+"s"}}/>)}</div>
          <b>Pentakill</b> · {pentas.map(t=>who(t.puuid)+(t.pentas!>1?" ×"+t.pentas:"")).join(", ")}
        </div>}
      </div>
      {!ready ? <button className="skip-summary" onClick={()=>{skip(true);setReady(true);}}>Passer l’animation <span>›</span></button> :
        <div className="report-results" aria-live="polite">
          <div className="report-highlight">
            <div className="star-player"><small>{hero.puuid===mvp?"MVP de la partie":mine?"Ta partie":"Joueur"}</small>
              <strong>{who(hero.puuid)}</strong><span>{champ(hero.champion)}</span></div>
            <div><small>K / D / A</small><strong>{hero.k} / {hero.d} / {hero.a}</strong></div>
            <div><small>{hero.counted===false?"Hors collection":elo===undefined?"Points":"Elo gagné"}</small>
              <strong>{hero.counted===false ? "—": <Gain value={elo ?? hero.points ?? 0} still={still}/>}</strong></div>
          </div>
          {(hero.cardRank || !!hero.captures?.length || !!hero.spots?.length) && <div className="report-loot">
            {hero.cardRank && <RankChange gain={hero.cardRank}/>}
            {hero.captures?.map((c,i)=><span key={i}><Icon name="card" size={19}/>{capLabel[c.result]} <b>{champ(c.champ)}</b></span>)}
            {hero.spots?.map(id=><span key={id}><Icon name="compass" size={19}/>{state.mapSpots.find(s=>s.id===id)?.name ?? id}</span>)}
          </div>}
          {tracked.length>1 && <div className="report-team">{tracked.map((t,i)=>
            <div key={t.puuid} data-win={t.win} style={{"--i":i} as CSSProperties}>
              <span className="team-result" title={t.win?"Victoire":"Défaite"}>{t.win?"V":"D"}</span>
              <b>{who(t.puuid)}</b>
              <em>{mvp===t.puuid && "MVP"}{t.pentas ? " ✦":""}</em>
              <span>{champ(t.champion)}</span><strong>{t.k} / {t.d} / {t.a}</strong>
            </div>)}</div>}
          {boulet && <div className="report-forfeit"><Icon name="mask" size={19}/><b>Gage de {who(boulet)}</b> {gage}</div>}
          {notes.length>0 && <details className="report-notes">
            <summary>Temps forts de la partie ({notes.length})</summary>
            {notes.map((n,i)=><div key={i}>{note(n)}</div>)}
          </details>}
          <button className="btn report-done" onClick={onClose}>Continuer</button>
        </div>}
    </div>
  </div>;
}
