import { useEffect, useRef, useState } from "react";
import { Icon } from "../../hextech";
import { TREASURE_IDS, type TreasureId } from "@/lib/treasures";
import type { Explorer } from "@/lib/voyage";
import { lands, WORLD } from "../trail";
import { capes } from "../capes";
import { chartPosition, chartRatio } from "./chart";
import { bindControls, type Panel } from "./controls";
import { limits, type Pose } from "./movement";
import type { Exploration } from "./experience";
import { residentPin, residents, type Resident } from "./residents";
import { InspectTreasure, TreasureJournal, notes, type TreasureHunt } from "./Treasures";
import { RegionTitle, regionTitle } from "./RegionTitle";
import { PartyMarkers, PlayersPanel, useParty } from "./Party";
import "./explore.css";
import "./treasures.css";
import "./party.css";

type Props = {
  player: Exploration;
  hunt: TreasureHunt;
  roster: (Explorer & { me?: boolean })[];
  version: string;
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
const shipLabels = {board:"Monter à bord",steer:"Prendre la barre",release:"Lâcher la barre",disembark:"Débarquer"};
const screenPosition = (f:number) => Math.min(98,Math.max(2,f*100));
const percent = (f:number) => screenPosition(f)+"%";
const markerStyle = (x:number,z:number) => {
  const point=chartPosition(x,z);
  return {left:percent(point.x),top:percent(point.z)};
};
const streetStyle = (x:number,z:number) => ({left:percent((x-WORLD.w/2+70)/140), top:percent((z-WORLD.h/2+114)/226)});

function CoastChart({player}:{player:Exploration}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{ player.drawChart(canvas.current!); },[player]);
  return <canvas aria-hidden="true" ref={canvas} style={{aspectRatio:chartRatio}}/>;
}

function StreetPlan() {
  return <>
    <svg viewBox="-70 -114 140 226" preserveAspectRatio="none" aria-hidden="true">
      <path fill="#143e3a" stroke="#548070" d="M-42-99H42V100H-42Z"/>
      <path fill="#0c282d" stroke="#224d43" strokeWidth="8" strokeDasharray="12 3" d="M-49-91V100M49-91V100"/>
      <path stroke="#539d72" strokeWidth="18" d="M-70-21H70"/>
      <path fill="#976e46" stroke="#f4cb82" d="M-9-31H9V-11H-9ZM-37-31H-26V-11H-37ZM26-31H37V-11H26Z"/>
      <path stroke="#82b3a5" strokeWidth="6" fill="none" d="M31 25V-45H-31V-81"/>
      <path fill="none" stroke="#759f85" strokeWidth="2" d="M-20 62H20M-20 55H20M-20 48H20M-20 41H20M-20 34H20"/>
      <path fill="#c59b63" d="M-10 91H10V108H-10Z"/>
      <path stroke="#fdedcc" strokeWidth="2" fill="none" d="M-5 100 0 94 5 100M0 94V105"/>
    </svg>
    {residents.filter(n=>n.underground).map(n=><span key={n.id} className="voyage-dot" style={{...streetStyle(n.x,n.z),backgroundColor:n.tint}}/>)}
  </>;
}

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

function AirshipIcon() {
  return <svg viewBox="0 0 32 24" width="25" height="21" stroke="currentColor" fill="none"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 8 2 3l7 2M5 11l-3 5 7-2M11 16l2 5h8l2-5"/>
    <ellipse cx="17" cy="9.5" rx="13" ry="7"/>
    <path d="M13 3q-5 6 0 13M21 3q5 6 0 13M5 9.5h24"/>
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

export function Cameo({person:n}:{person:Resident}) {
  return <span className="voyage-cameo" data-person={n.id} style={{color:n.tint}} aria-hidden="true">
    <span style={{maskImage:`url(/masks/${n.id}.webp)`}}/>
  </span>;
}

const layers=["Régions","Champions","Bâtiments"] as const;

function Destinations({player,name,close}: Pick<Props,"player" | "name"> & {close:()=>void}) {
  const marker=player.inside??player.pose;
  const [layer,setLayer]=useState<typeof layers[number]>("Régions");
  return <>
    <div className="voyage-destinations">
      <div className="voyage-atlas" data-layer={layer}>
        <div className="voyage-layers" role="group" aria-label="Repères de voyage">
          {layers.map(label=><button key={label} aria-pressed={layer===label} onClick={()=>setLayer(label)}>{label}</button>)}
        </div>
        <div className="voyage-coast">
          <CoastChart player={player}/>
          <span className="voyage-anchor" style={markerStyle(player.ship.boat.x,player.ship.boat.z)} aria-hidden="true"><Icon name="anchor" size={18}/></span>
          {layer==="Régions" && lands.map(l=><button key={l.id} title={name(l.id)} data-region={l.id} style={markerStyle(l.x,l.y)} onClick={()=>{
            player.arrive(l.id);
            close();
          }}><Icon name={l.icon} size={16}/>{name(l.id)}</button>)}
          {layer==="Régions" && capes.map((site,index)=><button key={site.id} className="voyage-cape" title={site.name}
            aria-label={site.name} style={markerStyle(site.x,site.z)} onClick={()=>{ player.arrive(site.id); close(); }}>
            {index+1}
          </button>)}
          {layer==="Champions" && residents.map(n=>{
            const point=residentPin(n);
            return <button key={n.id} data-region={n.region} title={n.place} style={markerStyle(point.x,point.z)}
              onClick={()=>{player.meet(n);close();}}><Cameo person={n}/>{n.name}</button>;
          })}
          {layer==="Bâtiments" && player.landmarks.map(d=><button key={d.region} data-region={d.region}
            style={markerStyle(d.x,d.z)} title={name(d.region)}
            onClick={()=>{player.visit(d);close();}}>{d.title}</button>)}
          <span className="voyage-pointer" style={{...markerStyle(marker.x,marker.z),
            transform:`translate(-50%,-50%) rotate(${player.vehicle?player.pose.facing:player.pose.yaw}rad)`}}/>
        </div>
      </div>
      <div className="voyage-outposts">
        {capes.map((site,index)=><button key={site.id} onClick={()=>{player.arrive(site.id); close();}}>
          <b>{index+1}</b>{site.name}
        </button>)}
      </div>
      <div className="voyage-routes">
        <button className="voyage-zaun" onClick={()=>{player.arrive("zaun"); close();}}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M4 3v18h16V3M7 8l5 4 5-4M7 13l5 4 5-4M12 3v8"/>
          </svg>Descendre à Zaun
        </button>
        <button className="voyage-reef" onClick={()=>{player.arrive("reef"); close();}}>
          <Waves/>Plonger au récif englouti
        </button>
        <button className="voyage-galleon" onClick={()=>{player.arrive("galleon"); close();}}>
          <Icon name="anchor" size={22}/>Monter sur le galion
        </button>
        <button className="voyage-airship" onClick={()=>{if(!player.airship.piloting) player.arrive("airship"); close();}}>
          <AirshipIcon/>{player.airship.piloting ? "Reprendre le vol" : "Piloter le dirigeable"}
        </button>
      </div>
      <div className="voyage-residents">
        <h3>Rencontrer un champion</h3>
        {residents.map(n=><button key={n.id} onClick={()=>{player.meet(n);close();}}>
          <Cameo person={n}/>
          <span>{n.name}<small>{n.place}</small></span>
        </button>)}
      </div>
      <div className="voyage-buildings">
        <h3>Aux portes des bâtiments</h3>
        <div className="voyage-addresses">
          {lands.map(l=>{
            const entrance=player.landmarks.find(d=>d.region===l.id);
            return entrance && <button key={l.id} onClick={()=>{player.visit(entrance);close();}}>
              <Icon name={l.icon} size={19}/><span>{entrance.title}<small>{name(l.id)}</small></span>
            </button>;
          })}
        </div>
      </div>
    </div>
    <p>Le voyage est gratuit. Ouvre le Carnet pour trouver les trésors de chaque région.</p>
  </>;
}

export function ExplorerHud({player, canvas, name, night, motion, tracing, changeTracing, changeLight, changeMotion, leave, hunt, roster, version}: Props) {
  const [panel,setPanel] = useState<Panel>();
  const [volume,setVolume]=useState(player.sound.volume);
  const audible=useRef(volume || 55);
  function changeVolume(value:number) {
    if(value) audible.current=value;
    setVolume(value);
    player.sound.setVolume(value);
  }
  const close=()=>setPanel(undefined);
  const party = useParty({player,roster,version,choose:hunt.chooseProfile,close});
  const labels = party.labels;
  const [posing,setPosing] = useState(player.posing);
  const [trial, setTrial] = useState<TreasureId[]>([]);
  const book = hunt.players.length ? hunt : { ...hunt, found: trial };
  const [treasure, setTreasure] = useState(player.treasure);
  // Keep the inspected object until the player dismisses the receipt, even
  // after saving it removes the proximity prompt.
  const [inspecting, setInspecting] = useState<TreasureId>();
  function openPanel(next: Panel) {
    if (next === "players") party.setFocus(undefined);
    if (next === "treasure") {
      const id = player.treasure;
      if (!id) return;
      setInspecting(id);
    }
    setPanel(next);
  }
  useEffect(() => { player.setTreasures(book.found); }, [player, book.found]);
  const [neighbour,setNeighbour]=useState(player.neighbour);
  const [answered,setAnswered]=useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const lift = useRef<HTMLButtonElement>(null);
  const descend = useRef<HTMLButtonElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const speed = useRef<HTMLSpanElement>(null);
  const [shipAction,setShipAction] = useState(player.ship.action);
  const [airAction,setAirAction] = useState(player.airship.action);
  const airborne=airAction==="cabin" || airAction==="chase";
  const instruments=useRef<HTMLSpanElement>(null);
  const [bowView,setBowView] = useState(player.ship.bowView);
  const [grounded,setGrounded] = useState(false);
  const piloting = shipAction==="release";
  const tape = useRef<SVGGElement>(null);
  const [region,setRegion] = useState(player.district);
  const [flying,setFlying] = useState(player.pose.flying);
  const [swimming,setSwimming] = useState(player.pose.swimming);
  const [canDive,setCanDive] = useState(player.pose.canDive);
  const [blockedAbove,setBlockedAbove] = useState(player.pose.blockedAbove);
  const [door,setDoor] = useState(player.door);
  const [inside,setInside] = useState(player.inside);
  const depth=useRef<HTMLSpanElement>(null);
  const [edge,setEdge] = useState(false);

  useEffect(() => {
    player.suspended = !!panel && panel!=="talk";
    if (panel) {
      if (panel==="talk") {
        player.speaker=player.neighbour;
        if (!player.speaker) { setPanel(undefined); return; }
        setNeighbour(player.speaker);
        setAnswered(false);
      }
      const el = dialog.current!;
      el.showModal();
      if (panel==="talk") el.querySelector<HTMLButtonElement>(".voyage-reply")?.focus({preventScroll:true});
      // Disabling a completed puzzle's last input can move focus to the
      // document body. Keep shortcuts working for the lifetime of the modal.
      const shortcut = (e: KeyboardEvent) => {
        if (!el.open || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.target !== document.body && !el.contains(e.target as Node)) return;
        if ((e.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
        const key = e.key.toLowerCase();
        if (key !== ({ talk: "e", treasure: "e", travel: "m", journal: "b", help: "?", players:"p" })[panel]) return;
        e.stopPropagation();
        e.preventDefault();
        if (key === "e") el.querySelector<HTMLButtonElement>(".treasure-primary, .voyage-reply")?.click();
        else setPanel(undefined);
      };
      document.addEventListener("keydown", shortcut);
      return () => {
        document.removeEventListener("keydown", shortcut);
        el.close();
        player.speaker=undefined;
      };
    }
    canvas.focus({preventScroll:true});
    return bindControls(player,canvas,stick.current!,lift.current!,descend.current!,openPanel);
  }, [player,canvas,panel]);

  useEffect(() => {
    let heading=NaN,bearing=NaN,x=NaN,z=NaN,metres=NaN,shipX=NaN,shipZ=NaN,knots=NaN;
    function update(p: Pose) {
      if (posing!==player.posing) setPosing(player.posing);
      const {boat,action}=player.ship;
      const air=player.airship.action();
      if(air!==airAction) setAirAction(air);
      if(instruments.current) {
        const reading=Math.round(p.y/4)+" m  ·  "+Math.round(p.speed*.9)+" km/h";
        if(instruments.current.textContent!==reading) instruments.current.textContent=reading;
      }
      const next=action();
      if(next!==shipAction) setShipAction(next);
      if(player.ship.bowView!==bowView) setBowView(player.ship.bowView);
      if(boat.blocked!==grounded) setGrounded(boat.blocked);
      if(anchor.current && (boat.x!==shipX || boat.z!==shipZ)) {
        shipX=boat.x;
        shipZ=boat.z;
        Object.assign(anchor.current.style,markerStyle(shipX,shipZ));
      }
      if(speed.current && knots!==Math.round(boat.knots*10)) {
        knots=Math.round(boat.knots*10);
        speed.current.textContent=(knots/10).toFixed(1).replace(".",",")+" nd";
      }
      labels.current.forEach((element,id)=>{
        const marker=player.marker(id);
        const hidden = !marker || (marker.y < .16 && element.dataset.speech === "true");
        const view=hidden ? "away" : "here";
        if (element.dataset.view!==view) element.dataset.view=view;
        if (hidden) return;
        element.style.setProperty("--screen-x", marker.x * 100 + "vw");
        element.style.setProperty("--screen-y", screenPosition(marker.y) + "dvh");
        if (element.dataset.duo!==String(marker.duo)) element.dataset.duo=String(marker.duo);
      });
      const arrow = pointer.current!;
      const direction=player.vehicle ? p.facing : p.yaw;
      if(bearing!==direction) {
        bearing=direction;
        arrow.style.transform=`translate(-50%,-50%) rotate(${bearing}rad)`;
      }
      if(heading!==p.yaw) {
        heading=p.yaw;
        const turns=heading/(2*Math.PI);
        tape.current?.setAttribute("transform",`translate(${-(turns-Math.floor(turns))*960} 0)`);
      }
      if(x!==p.x || z!==p.z) {
        x=p.x;
        z=p.z;
        const position=player.inside??p;
        Object.assign(arrow.style, player.inside?.lift ? streetStyle(x,z) : markerStyle(position.x,position.z));
      }
      const id = player.district();
      const atEdge = player.airship.edge || p.x<=limits.west || p.x>=limits.east || p.z<=limits.north || p.z>=limits.south;
      if (edge!==atEdge) setEdge(atEdge);
      if (region!==id) setRegion(id);
      if (flying!==p.flying) setFlying(p.flying);
      if (swimming!==p.swimming) setSwimming(p.swimming);
      if (canDive!==p.canDive) setCanDive(p.canDive);
      if (blockedAbove!==p.blockedAbove) setBlockedAbove(p.blockedAbove);
      if (inside!==player.inside) setInside(player.inside);
      const entrance=player.door;
      if (door!==entrance) setDoor(entrance);
      const person=player.neighbour;
      if (neighbour!==person) setNeighbour(person);
      const target=player.treasure;
      if (treasure!==target) setTreasure(target);
      if (p.swimming && depth.current) {
        const value=Math.max(0,Math.round((-p.y-4)/4));
        if(metres!==value) depth.current.textContent=value+" m";
        metres=value;
      }
    }
    player.onFrame = update;
    update(player.pose);
    return () => { player.onFrame = undefined; };
  },[player,region,flying,edge,swimming,canDive,blockedAbove,inside,door,neighbour,treasure,labels,posing,shipAction,grounded,bowView,airAction]);

  const aboard=shipAction && shipAction!=="board";
  const location = aboard ? "Galion" : inside?.lift ? "Zaun" : !region ? "Haute mer" : airborne ? regionTitle(region) : name(region);
  const arrival=inside?.lift ? "zaun" : region;
  const heading = panel === "travel" ? "Voyage rapide" : "Commandes";
  const reply=()=>answered ? setPanel(undefined) : setAnswered(true);
  const target=!shipAction && !neighbour && treasure;
  return <div className="voyage" data-flying={flying || swimming} data-speaking={panel==="talk"} data-posing={posing} data-airship={airborne}>
    <RegionTitle region={aboard ? undefined : arrival} hidden={!!aboard || swimming || posing}/>
    <PartyMarkers party={party} open={()=>setPanel("players")}/>
    <div className="voyage-corner">
      <button className="voyage-map" aria-label="Voyage rapide" aria-keyshortcuts="M" title="Voyage rapide (M)" onClick={()=>setPanel("travel")}>
        <span className="voyage-chart" data-zaun={!!inside?.lift}>
          {inside?.lift ? <StreetPlan/> : <>
            <CoastChart player={player}/>
            {lands.map(l=><span key={l.id} className="voyage-dot" style={markerStyle(l.x,l.y)}/>)}
            {capes.map(site=><span key={site.id} className="voyage-dot voyage-outpost" style={markerStyle(site.x,site.z)}/>)}
          </>}
          {!inside?.lift && !aboard && <span className="voyage-anchor" ref={anchor} aria-hidden="true"><Icon name="anchor" size={13}/></span>}
          {party.members.map(({ puuid, pose, profile }) => {
            if (inside?.lift && pose.space !== "zaun") return null;
            const entrance = player.entrance(pose);
            const point = inside?.lift ? streetStyle(pose.x, pose.z) : markerStyle(entrance?.x ?? pose.x, entrance?.z ?? pose.z);
            return <span key={puuid} className="party-pin" style={point} title={profile.name} aria-hidden="true"/>;
          })}
          <span ref={pointer} className="voyage-pointer" aria-hidden="true"/>
        </span>
        <span className="voyage-place">{swimming ? <><Waves/>Profondeur <span ref={depth}/></> :
          <>{airborne ? <AirshipIcon/> : <Icon name={aboard ? "anchor" : "compass"} size={16}/>}{location}{piloting && <span className="voyage-speed" ref={speed}/>}</>}</span>
        {airborne && <span className="voyage-instruments" ref={instruments} title="Altitude et vitesse"/>}
      </button>
      <button className="voyage-book" onClick={()=>setPanel("journal")} aria-keyshortcuts="B" title="Carnet d’exploration (B)"
        aria-label={`Carnet d’exploration, ${book.found.length} trésors sur ${TREASURE_IDS.length}`}>
        <Icon name="scroll" size={17}/><span>Carnet</span><b>{book.found.length}/{TREASURE_IDS.length}</b>
      </button>
      <button className="voyage-players" title="Joueurs et avatar (P)" aria-keyshortcuts="P"
        data-online={!!party.me && !party.solo && party.status==="online"}
        onClick={()=>openPanel("players")}>
        <Icon name="users" size={18}/><span>Joueurs</span>
        <b>{party.me && !party.solo && party.status==="online" ? 1 + party.members.length : "›"}</b>
      </button>
    </div>
    {posing && <button className="party-return" onClick={()=>player.portrait()} aria-keyshortcuts="V">
      <Icon name="eye" size={16}/>Vue de dos
    </button>}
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
    {(edge || blockedAbove || grounded) && <span className="voyage-limit" role="status">{grounded ? "Passage bloqué · Vire ou recule" : blockedAbove ? "Nage hors de l’obstacle pour remonter" : "Limite de la carte"}</span>}
    {airAction && <div className="voyage-helm">
      <button aria-keyshortcuts={airborne ? "E F" : "E"} onClick={()=>{player.interact();canvas.focus({preventScroll:true});}}>
        <kbd>E</kbd>{airborne ? <WingIcon/> : <AirshipIcon/>}{airborne ? "Sauter en vol" : "Piloter le dirigeable"}
      </button>
      {airborne && <button aria-keyshortcuts="V" onClick={()=>{player.portrait();canvas.focus({preventScroll:true});}}>
        <kbd>V</kbd><Icon name="eye" size={17}/>{airAction==="cabin" ? "Vue extérieure" : "Vue nacelle"}
      </button>}
    </div>}
    {shipAction && <div className="voyage-helm">
      <button aria-keyshortcuts="E" onClick={()=>{player.interact();canvas.focus({preventScroll:true});}}>
        <kbd>E</kbd><Icon name="anchor" size={21}/><span>{shipLabels[shipAction]}
          {shipAction==="disembark" && <small>{player.ship.skipper} à la barre</small>}
        </span>
      </button>
      {shipAction==="steer" && <button aria-keyshortcuts="F" onClick={()=>{player.disembark();canvas.focus({preventScroll:true});}}>
        <kbd>F</kbd>Débarquer
      </button>}
      {piloting && <button aria-keyshortcuts="V" onClick={()=>{player.portrait();canvas.focus({preventScroll:true});}}>
        <kbd>V</kbd><Icon name="eye" size={17}/>{bowView?"Vue extérieure":"Vue de proue"}
      </button>}
    </div>}
    {!shipAction && neighbour && <button className="voyage-interact voyage-talk" aria-keyshortcuts="E" onClick={()=>setPanel("talk")}>
      <kbd>E</kbd>
      <span>Parler à {neighbour.name}</span>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M4 4h16v13H10l-5 4v-4H4zM7 10h2m2 0h2m2 0h2"/>
      </svg>
    </button>}
    {target && <button className="voyage-interact voyage-treasure" aria-keyshortcuts="E" onClick={()=>openPanel("treasure")}>
      <kbd>E</kbd><span>{notes[target].action}</span><Icon name={notes[target].icon}/>
    </button>}
    {(inside || (door && !shipAction && !neighbour && !target)) && <button className="voyage-interact" data-inside={!!inside} aria-keyshortcuts={neighbour||target?undefined:"E"} onClick={()=>{
      player.interact();
      canvas.focus({preventScroll:true});
    }}>
      {!neighbour && !target && <kbd>E</kbd>}
      <span>{inside?.lift ? "Remonter" : door?.lift ? "Descendre" : inside ? "Sortir" : "Entrer"}<small>{inside?.lift ? "Piltover" : (inside??door)?.title}</small></span>
      <svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" fill="none" strokeWidth="1.7" aria-hidden="true">
        <path d="M5 8V3h14v18H5v-5M2 12h12m-5-5 5 5-5 5"/>
      </svg>
    </button>}
    <div className="voyage-menu">
      <RayButton active={tracing} toggle={()=>{ changeTracing(); canvas.focus({preventScroll:true}); }}/>
      {player.sound.supported && <button className="voyage-sound" aria-pressed={volume>0}
        aria-label="Sons d’ambiance" title={volume ? "Couper les sons d’ambiance" : "Activer les sons d’ambiance"}
        onClick={()=>{ changeVolume(volume ? 0 : audible.current); canvas.focus({preventScroll:true}); }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3Z"/>
          {volume ? <path d="M16 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/> : <path d="m16 10 5 5m0-5-5 5"/>}
        </svg>
      </button>}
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
      {airborne ? <>
        <span><kbd>Z / S</kbd> Avancer · Reculer</span>
        <span><kbd>Q / D</kbd> Virer</span>
        <span><kbd>Maj</kbd> Accélérer</span>
        <span><kbd>Espace / C</kbd> Monter · Descendre</span>
      </> : piloting ? <>
        <span><kbd>Z / S</kbd> Avancer · Reculer</span>
        <span><kbd>Q / D</kbd> Virer</span>
        <span><kbd>Maj</kbd> Pleines voiles</span>
        <span><kbd>Espace</kbd> Freiner</span>
      </> : <>
      <span><kbd>ZQSD</kbd> / <kbd>WASD</kbd> {swimming ? "Nager" : "Se déplacer"}</span>
      <span><kbd>Maj</kbd> {flying || swimming ? "Accélérer" : "Courir"}</span>
      <span><kbd>Espace</kbd> {inside ? "Sauter" : swimming ? "Remonter" : flying ? "Monter" : "Sauter · Maintenir pour voler"}</span>
      {(flying || swimming) && <span><kbd>C</kbd> {canDive ? "Plonger" : "Descendre"}</span>}
      </>}
      <span><svg width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="2" y="1" width="12" height="18" rx="6"/><path d="M8 4v5"/>
      </svg>{piloting || airborne ? "Orienter la caméra" : "Glisser pour tourner"}</span>
      <span><kbd>M</kbd> Carte</span>
    </div>
    <div ref={stick} className="voyage-stick" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="currentColor"><path d="m50 6 5 6H45Zm44 44-6 5V45ZM50 94l-5-6h10ZM6 50l6-5v10Z"/></svg>
      <span/>
    </div>
    <div className="voyage-flight">
      <button ref={lift} aria-label={piloting ? "Freiner" : inside ? "Sauter" : swimming ? "Remonter" : flying ? "Monter" : "Sauter, maintenir pour voler"}
        onClick={e=>{ if (e.detail===0) player.input.jump=true; }}>{piloting ? <Icon name="anchor" size={29}/> : swimming ? <Waves/> : <WingIcon/>}</button>
      <span>{piloting ? "Freiner" : swimming ? "Remonter" : flying ? "Monter" : "Sauter"}{!inside && !piloting && !airborne && <small>{swimming ? "Maintenir pour sortir" : flying ? "Relâcher pour planer" : "Maintenir pour voler"}</small>}</span>
      <button ref={descend} className="voyage-descend" aria-label={canDive ? "Plonger" : swimming || airborne ? "Descendre" : "Descendre plus vite"}
        onClick={e=>{ if (e.detail===0) player.input.dive=true; }}>
        <svg viewBox="0 0 24 24" width="25" height="25" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 5 7 6 7-6M5 12l7 6 7-6"/>
        </svg>
        {canDive && <span>Plonger</span>}
        {airborne && <span>Descendre</span>}
      </button>
    </div>
    {panel && <dialog ref={dialog} onCancel={()=>setPanel(undefined)} aria-labelledby="voyage-heading"
      className="voyage-dialog" data-panel={panel} data-resident={panel==="talk" ? neighbour?.id : undefined}
      onClick={e=>{ if (e.target===e.currentTarget) setPanel(undefined); }}>
      {panel==="players" ? <PlayersPanel party={party}/> :
        panel==="journal" ? <TreasureJournal hunt={book} player={player} close={close}/> :
        panel==="treasure" && inspecting ? <InspectTreasure id={inspecting} hunt={book} player={player} night={night}
          changeLight={changeLight} close={close} journal={()=>setPanel("journal")} preview={id=>setTrial(prev=>[...prev,id])}/> :
        panel==="talk" && neighbour ? <section className="voyage-conversation">
        <div className="voyage-dialog-title">
          <div>
            <h2 id="voyage-heading" style={{color:neighbour.tint}}>{neighbour.name}</h2>
            <small>{neighbour.place}</small>
          </div>
          <button onClick={()=>setPanel(undefined)} aria-label="Fermer">×</button>
        </div>
        <p aria-live="polite">{answered ? neighbour.answer : neighbour.greeting}</p>
        <button className="voyage-reply" onClick={reply} aria-keyshortcuts="E">
          <kbd>E</kbd>{answered ? "Reprendre la route" : neighbour.question}
        </button>
      </section> : <section>
        <div className="voyage-dialog-title">
          <h2 id="voyage-heading"><Icon name={panel==="travel"?"compass":"map"} size={22}/>{heading}</h2>
          <button autoFocus onClick={()=>setPanel(undefined)} aria-label="Fermer">×</button>
        </div>
        {panel==="travel" ? <Destinations player={player} name={name} close={()=>setPanel(undefined)}/> : <>
          {player.sound.supported && <label className="voyage-volume">Sons d’ambiance
            <input type="range" min="0" max="100" step="1" value={volume} aria-label="Volume des sons d’ambiance"
              onChange={event=>changeVolume(event.currentTarget.valueAsNumber)}/>
            <output>{volume} %</output>
          </label>}
          <div className="voyage-key-list">
            <p><kbd>ZQSD</kbd> / <kbd>WASD</kbd> ou flèches <span>Se déplacer</span></p>
            <p><kbd>Maj</kbd> <span>Courir ou accélérer en vol et à la nage</span></p>
            <p><kbd>Espace</kbd> <span>Sauter, maintenir pour voler ou remonter</span></p>
            <p><kbd>C</kbd> <span>Descendre ou plonger au ras de l’eau</span></p>
            <p><kbd>E</kbd> <span>Examiner un trésor, parler, entrer ou sortir</span></p>
            <p><kbd>E</kbd> / <kbd>F</kbd> <span>Prendre ou lâcher la barre / débarquer</span></p>
            <p><kbd>Espace</kbd> / <kbd>C</kbd> <span>Monter ou descendre en dirigeable</span></p>
            <p><kbd>E</kbd> <span>Quitter le dirigeable en planeur</span></p>
            <p><kbd>ZQSD</kbd> + <kbd>Maj</kbd> / <kbd>Espace</kbd> <span>Naviguer à pleine vitesse / freiner</span></p>
            <p><kbd>B</kbd> <span>Carnet d’exploration et indices</span></p>
            <p><kbd>P</kbd> <span>Joueurs, gestes et messages</span></p>
            <p><kbd>V</kbd> <span>Voir ton avatar de face ou changer de vue en pilotant</span></p>
            <p>Glisser ou <kbd>I J K L</kbd> <span>Tourner la caméra</span></p>
            <p>Molette ou <kbd>+ −</kbd> <span>Zoomer</span></p>
            <p><kbd>R</kbd> <span>Recentrer derrière soi</span></p>
            <p><kbd>M</kbd> <span>Voyage rapide</span></p>
            <p><kbd>Échap</kbd> <span>Revenir à la carte</span></p>
          </div>
          <p className="voyage-touch-help">Pousse le joystick à fond pour courir. Maintiens les ailes pour monter, relâche pour planer ou appuie sur la double flèche pour descendre. Glisse sur le paysage pour tourner et pince pour zoomer.</p>
          <p>Choisis « Piloter le dirigeable » sur la carte. Avance, recule et vire avec les touches de déplacement ou le joystick. Relâche pour rester en vol stationnaire. « Vue nacelle » permet de voir devant toi. « Sauter en vol » déploie ton planeur. Le dirigeable t’attend sur place.</p>
          <p>Choisis « Monter sur le galion » sur la carte, puis « Prendre la barre ». Avance, vire ou recule avec les touches de déplacement ou le joystick. Maintiens le frein pour t’arrêter. Tes amis peuvent te rejoindre sur le pont.</p>
          <p>Au ras de l’eau, appuie à nouveau sur C ou sur la double flèche pour plonger. Relâche pour garder ta profondeur. La mini-carte donne accès au récif englouti.</p>
          <p>Approche-toi d’une porte au losange turquoise et choisis « Entrer ». Le voyage rapide te conduit aussi aux portes principales.</p>
          <p>Ouvre le Carnet sous la mini-carte. Les éclats dorés signalent des trésors. Approche-toi, puis touche le bouton d’interaction ou appuie sur E. Chaque trésor rapporte de l’Elo une fois par joueur.</p>
          <p>Les points turquoise sur la mini-carte indiquent tes amis. Touche leur nom dans le décor ou ouvre Joueurs pour les rejoindre ou les inviter. Les messages sont visibles quelques secondes à proximité.</p>
          <p>Sur l’aqueduc de Piltover, cherche l’enseigne verte de l’ascenseur. À Zaun, traverse le marché puis le canal pour atteindre la fonderie. La mini-carte permet de rejoindre les six champions.</p>
          <p>Avec le ray tracing, ton ombre suit le soleil, la lune et les lanternes proches. Il ajoute aussi la lumière indirecte et les reflets sur l’eau. Désactive-le si le jeu ralentit.</p>
          <button className="voyage-motion" onClick={changeMotion}>{motion ? "Suspendre les animations du décor" : "Animer le décor"}</button>
        </>}
      </section>}
    </dialog>}
  </div>;
}
