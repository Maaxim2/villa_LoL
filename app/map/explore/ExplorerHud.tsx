import { useEffect, useRef, useState } from "react";
import { Icon } from "../../hextech";
import { lands, WORLD } from "../trail";
import { bindControls } from "./controls";
import { limits, type Pose } from "./movement";
import type { Exploration } from "./experience";
import "./explore.css";

type Props = {
  player: Exploration;
  canvas: HTMLCanvasElement;
  name: (id: typeof lands[number]["id"]) => string;
  night: boolean;
  tracing: boolean;
  changeTracing: () => void;
  motion: boolean;
  changeLight: () => void;
  changeMotion: () => void;
  leave: () => void;
};

const headings = ["N","NE","E","SE","S","SO","O","NO"];
const percent = (f:number) => Math.min(98,Math.max(2,f*100))+"%";
const markerStyle = (x:number,z:number) => ({left: percent(x/WORLD.w), top: percent(z/WORLD.h)});

export function SummonIcon() {
  return <svg viewBox="0 0 32 32" width="25" height="25" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d="M16 3C10 6 8 11 8 18l-5 5 7 3 6 3 6-3 7-3-5-5c0-7-2-12-8-15Z"/>
    <path d="M10 15l6-6 6 6-2 5-4 3-4-3zM13 16l1 .5m5-.5-1 .5M8 19l8 6 8-6"/>
    <path fill="currentColor" stroke="none" d="m26 1 1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM5 8l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>
  </svg>;
}

function WingIcon() {
  return <svg viewBox="0 0 36 28" width="34" height="27" stroke="currentColor" strokeWidth="1.6"
    fill="none" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 12 1 3l4 9 9 5-7-2 5 6 5 2m4-11 14-9-4 9-9 5 7-2-5 6-5 2M18 5l-3 8 3 7 3-7Z"/>
  </svg>;
}

export function RayButton({active,toggle}:{active:boolean;toggle:()=>void}) {
  return <button className="voyage-rays" aria-label="Ray tracing" aria-pressed={active} onClick={toggle}
    title={active ? "Désactiver le ray tracing" : "Activer le ray tracing · Ombres, lumière indirecte et reflets"}>
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 5l9 13 9-9m-6 0h6v6M4 20h15M11 3v5m-2.5-2.5h5"/>
    </svg>
    <span>Ray tracing</span><strong aria-hidden="true">RT</strong>
  </button>;
}

function Waves() {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M2 13q2.5 3 5 0t5 0 5 0 5 0M2 18q2.5 3 5 0t5 0 5 0 5 0M8 7l4-4 4 4m-4-3v6"/>
  </svg>;
}

export function ExplorerHud({player, canvas, name, night, motion, tracing, changeTracing, changeLight, changeMotion, leave}: Props) {
  const [panel,setPanel] = useState<"travel" | "help">();
  const dialog = useRef<HTMLDialogElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const lift = useRef<HTMLButtonElement>(null);
  const descend = useRef<HTMLButtonElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const tape = useRef<SVGGElement>(null);
  const [region,setRegion] = useState(player.region);
  const [atSea,setAtSea] = useState(player.pose.water);
  const [flying,setFlying] = useState(player.pose.flying);
  const [swimming,setSwimming] = useState(player.pose.swimming);
  const [canDive,setCanDive] = useState(player.pose.canDive);
  const [blockedAbove,setBlockedAbove] = useState(player.pose.blockedAbove);
  const [door,setDoor] = useState(player.door);
  const [inside,setInside] = useState(player.inside);
  const depth=useRef<HTMLSpanElement>(null);
  const [edge,setEdge] = useState(false);

  useEffect(() => {
    player.suspended = !!panel;
    if (panel) {
      const el = dialog.current!;
      el.showModal();
      return () => el.close();
    }
    canvas.focus({preventScroll:true});
    return bindControls(player,canvas,stick.current!,lift.current!,descend.current!,setPanel);
  }, [player,canvas,panel]);

  useEffect(() => {
    function update(p: Pose) {
      const turns = p.yaw / (2*Math.PI);
      tape.current?.setAttribute("transform",`translate(${-(turns-Math.floor(turns))*960} 0)`);
      const arrow = pointer.current!;
      const position=player.inside??p;
      Object.assign(arrow.style, markerStyle(position.x,position.z));
      arrow.style.transform = `translate(-50%,-50%) rotate(${p.yaw}rad)`;
      const id = player.region();
      const atEdge = p.x<=limits.west || p.x>=limits.east || p.z<=limits.north || p.z>=limits.south;
      if (edge!==atEdge) setEdge(atEdge);
      if (region!==id) setRegion(id);
      if (atSea!==p.water) setAtSea(p.water);
      if (flying!==p.flying) setFlying(p.flying);
      if (swimming!==p.swimming) setSwimming(p.swimming);
      if (canDive!==p.canDive) setCanDive(p.canDive);
      if (blockedAbove!==p.blockedAbove) setBlockedAbove(p.blockedAbove);
      if (inside!==player.inside) setInside(player.inside);
      if (door!==player.door) setDoor(player.door);
      if (p.swimming && depth.current) depth.current.textContent = Math.max(0,Math.round((-p.y-4)/4))+" m";
    }
    player.onFrame = update;
    update(player.pose);
    return () => { player.onFrame = undefined; };
  },[player,region,flying,atSea,edge,swimming,canDive,blockedAbove,inside,door]);

  const location = atSea ? "Haute mer" : name(region);
  const marker=inside??player.pose;
  const heading = panel === "travel" ? "Voyage rapide" : "Commandes";
  return <div className="voyage" data-flying={flying || swimming}>
    <button className="voyage-map" aria-label="Voyage rapide" aria-keyshortcuts="M" title="Voyage rapide (M)" onClick={()=>setPanel("travel")}>
      <span className="voyage-chart">
        {lands.map(l=><span key={l.id} className="voyage-dot" style={markerStyle(l.x,l.y)}/>)}
        <span ref={pointer} className="voyage-pointer" aria-hidden="true"/>
      </span>
      <span className="voyage-place">{swimming ? <><Waves/>Profondeur <span ref={depth}/></> :
        <><Icon name="compass" size={16}/>{location}</>}</span>
    </button>
    <svg className="voyage-compass" viewBox="-162 0 324 46" aria-hidden="true">
      <path d="M-162 25H162" stroke="currentColor" opacity=".65"/>
      <g ref={tape}>
        {Array.from({length:89},(_,index)=>{
          const i = index-12;
          return <g key={i} transform={`translate(${i*15} 0)`}>
            <path d={i%4 ? "M0 21V25" : "M0 17V25"} stroke="currentColor" />
            {i%8===0 && <text y="13" textAnchor="middle">{headings[(i/8+8)%8]}</text>}
          </g>;
        })}
      </g>
      <path d="m0 26 6 11-6-3-6 3z" fill="#8effff" stroke="#122d42" strokeWidth="1.1"/>
    </svg>
    {(edge || blockedAbove) && <span className="voyage-limit" role="status">{blockedAbove ? "Nage hors de l’obstacle pour remonter" : "Limite de la carte"}</span>}
    {(inside || door) && <button className="voyage-interact" data-inside={!!inside} aria-keyshortcuts="E" onClick={()=>{
      player.interact();
      canvas.focus({preventScroll:true});
    }}>
      <kbd>E</kbd>
      <span>{inside ? "Sortir" : "Entrer"}<small>{(inside??door)?.title}</small></span>
      <svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" fill="none" strokeWidth="1.7" aria-hidden="true">
        <path d="M5 8V3h14v18H5v-5M2 12h12m-5-5 5 5-5 5"/>
      </svg>
    </button>}
    <div className="voyage-menu">
      <RayButton active={tracing} toggle={()=>{ changeTracing(); canvas.focus({preventScroll:true}); }}/>
      <button onClick={()=>{ changeLight(); canvas.focus({preventScroll:true}); }}
        title={night ? "Passer au jour" : "Passer à la nuit"} aria-label={night ? "Passer au jour" : "Passer à la nuit"}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          {night ? <><circle cx="12" cy="12" r="4.3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
            : <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>}
        </svg>
      </button>
      <button title="Commandes" aria-label="Commandes" aria-keyshortcuts="?" onClick={()=>setPanel("help")}>?</button>
      <button className="voyage-leave" onClick={leave} aria-label="Quitter l’exploration" aria-keyshortcuts="Escape" title="Quitter l’exploration (Échap)">
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
          <path d="M10 5 3 12l7 7M3 12h17"/>
        </svg>Quitter
      </button>
    </div>
    <div className="voyage-keys">
      <span><kbd>ZQSD</kbd> / <kbd>WASD</kbd> {swimming ? "Nager" : "Se déplacer"}</span>
      <span><kbd>Maj</kbd> {flying || swimming ? "Accélérer" : "Courir"}</span>
      <span><kbd>Espace</kbd> {inside ? "Sauter" : swimming ? "Remonter" : flying ? "Monter" : "Sauter · Maintenir pour voler"}</span>
      {(flying || swimming) && <span><kbd>C</kbd> {canDive ? "Plonger" : "Descendre"}</span>}
      <span><svg width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="2" y="1" width="12" height="18" rx="6"/><path d="M8 4v5"/>
      </svg>Glisser pour tourner</span>
      <span><kbd>M</kbd> Carte</span>
    </div>
    <div ref={stick} className="voyage-stick" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="currentColor"><path d="m50 6 5 6H45Zm44 44-6 5V45ZM50 94l-5-6h10ZM6 50l6-5v10Z"/></svg>
      <span/>
    </div>
    <div className="voyage-flight">
      <button ref={lift} aria-label={inside ? "Sauter" : swimming ? "Remonter" : flying ? "Monter" : "Sauter, maintenir pour voler"}
        onClick={e=>{ if (e.detail===0) player.input.jump=true; }}>{swimming ? <Waves/> : <WingIcon/>}</button>
      <span>{swimming ? "Remonter" : flying ? "Monter" : "Sauter"}{!inside && <small>{swimming ? "Maintenir pour sortir" : flying ? "Relâcher pour planer" : "Maintenir pour voler"}</small>}</span>
      <button ref={descend} className="voyage-descend" aria-label={canDive ? "Plonger" : swimming ? "Descendre" : "Descendre plus vite"}
        onClick={e=>{ if (e.detail===0) player.input.dive=true; }}>
        <svg viewBox="0 0 24 24" width="25" height="25" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 5 7 6 7-6M5 12l7 6 7-6"/>
        </svg>
        {canDive && <span>Plonger</span>}
      </button>
    </div>
    {panel && <dialog ref={dialog} onCancel={()=>setPanel(undefined)} aria-labelledby="voyage-heading"
      onKeyDown={e=>{
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key.toLowerCase() === (panel==="travel" ? "m" : "?")) {
          e.stopPropagation();
          setPanel(undefined);
        }
      }}
      className="voyage-dialog" onClick={e=>{ if (e.target===e.currentTarget) setPanel(undefined); }}>
      <section>
        <div className="voyage-dialog-title">
          <h2 id="voyage-heading"><Icon name={panel==="travel"?"compass":"map"} size={22}/>{heading}</h2>
          <button autoFocus onClick={()=>setPanel(undefined)} aria-label="Fermer">×</button>
        </div>
        {panel==="travel" ? <>
          <div className="voyage-atlas">
            {lands.map(l=><button key={l.id} style={markerStyle(l.x,l.y)} onClick={()=>{
              player.arrive(l.id);
              setPanel(undefined);
            }}><Icon name={l.icon} size={16}/>{name(l.id)}</button>)}
            <span className="voyage-pointer" style={{...markerStyle(marker.x,marker.z),
              transform:`translate(-50%,-50%) rotate(${player.pose.yaw}rad)`}}/>
          </div>
          <button className="voyage-reef" onClick={()=>{player.arrive("reef"); setPanel(undefined);}}>
            <Waves/>Plonger au récif englouti
          </button>
          <h3>Aux portes des bâtiments</h3>
          <div className="voyage-addresses">
            {lands.map(l=>{
              const entrance=player.landmarks.find(d=>d.region===l.id);
              return entrance && <button key={l.id} onClick={()=>{player.visit(entrance);setPanel(undefined);}}>
                <Icon name={l.icon} size={19}/><span>{entrance.title}<small>{name(l.id)}</small></span>
              </button>;
            })}
          </div>
          <p>Choisis ta destination. Ton pion et ton Elo restent inchangés.</p>
        </> : <>
          <div className="voyage-key-list">
            <p><kbd>ZQSD</kbd> / <kbd>WASD</kbd> ou flèches <span>Se déplacer</span></p>
            <p><kbd>Maj</kbd> <span>Courir ou accélérer en vol et à la nage</span></p>
            <p><kbd>Espace</kbd> <span>Sauter, maintenir pour voler ou remonter</span></p>
            <p><kbd>C</kbd> <span>Descendre ou plonger au ras de l’eau</span></p>
            <p><kbd>E</kbd> <span>Entrer dans un bâtiment ou en sortir</span></p>
            <p>Glisser ou <kbd>I J K L</kbd> <span>Tourner la caméra</span></p>
            <p>Molette ou <kbd>+ −</kbd> <span>Zoomer</span></p>
            <p><kbd>R</kbd> <span>Recentrer derrière soi</span></p>
            <p><kbd>M</kbd> <span>Voyage rapide</span></p>
            <p><kbd>Échap</kbd> <span>Revenir à la carte</span></p>
          </div>
          <p className="voyage-touch-help">Pousse le joystick à fond pour courir. Maintiens les ailes pour monter, relâche pour planer ou appuie sur la double flèche pour descendre. Glisse sur le paysage pour tourner et pince pour zoomer.</p>
          <p>Au ras de l’eau, appuie à nouveau sur C ou sur la double flèche pour plonger. Relâche pour garder ta profondeur. La mini-carte donne accès au récif englouti.</p>
          <p>Approche-toi d’une porte au losange turquoise et choisis « Entrer ». Le voyage rapide te conduit aussi aux portes principales.</p>
          <p>Avec le ray tracing, ton ombre suit le soleil, la lune et les lanternes proches. Il ajoute aussi la lumière indirecte et les reflets sur l’eau. Désactive-le si le jeu ralentit.</p>
          <button className="voyage-motion" onClick={changeMotion}>{motion ? "Suspendre les animations du décor" : "Animer le décor"}</button>
        </>}
      </section>
    </dialog>}
  </div>;
}
