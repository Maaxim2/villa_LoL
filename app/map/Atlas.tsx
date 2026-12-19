"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { eloGain, eloToT, rankOf } from "@/lib/elo";
import type { ActionState, PublicState } from "@/lib/state";
import { Icon, type IconName, RankEmblem } from "../hextech";
import dynamic from "next/dynamic";
import type { MapPlayer } from "./VillaMap";
import { illustrated, lands, pathUntil, percent, position } from "./trail";
import { illustratedSecrets as secrets } from "./secrets";
import { EncounterMarker, EncounterSeal } from "./Encounter";

const VillaMap = dynamic(() => import("./VillaMap").then(m => m.VillaMap), { ssr: false });

type Panel = "hunt" | "secrets" | "collection" | "region" | "route" | "players" | "egg" | "help";
type Props = {
  state: PublicState;
  me?: string;
  busy: boolean;
  go: (tab: "admin" | "cartes" | "defis" | "lb") => void;
  send: (action: string, extra?: Record<string, unknown>) => Promise<ActionState | undefined>;
  chooseProfile: (id: string) => void;
  players: MapPlayer[];
  night: boolean;
};

export function Compass() {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <circle cx="50" cy="50" r="34" stroke="currentColor" strokeWidth="2" />
      <circle cx="50" cy="50" r="29" stroke="currentColor" strokeDasharray="1 4.06" strokeWidth="4" />
      {[0, 90, 180, 270].map((deg) => (
        <g transform={`rotate(${deg} 50 50)`} key={deg}>
          <path d="M50 4 61 39 50 50 39 39Z" fill="#101d2a" stroke="currentColor" strokeWidth="2" />
          <path d="M50 4V50L39 39Z M23 23 38 31 31 38Z" fill="currentColor" />
        </g>
      ))}
      <path d="M50 36 61 50 50 64 39 50Z" fill="#123548" stroke="currentColor" strokeWidth="2" />
      <path d="M50 40 56 50 50 59 44 50Z" fill="#72E6DB" />
    </svg>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog ref={ref} className="atlas-modal" aria-labelledby="modal-heading" onCancel={close}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <section>
        <div className="row spread">
          <h2 id="modal-heading">{title}</h2>
          <button autoFocus className="atlas-close" aria-label="Fermer" onClick={close}>×</button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

const spotIcon = (s: PublicState["mapSpots"][number]): IconName =>
  s.kind === "champion" ? "hammer" : s.mode === "theme" ? "mask" : s.mode === "draft" ? "users" : s.mode === "heist" ? "anchor" : "chest";
const allSecrets = Object.entries(secrets);
const destination = (name: string) => name.replace("Piltover et Zaun", "Piltover & Zaun");

/** Use the followed player's actual position when nearby pins share a marker. */
function groupPins(players: MapPlayer[], followed: MapPlayer | undefined, zoom: number) {
  const groups: { at: ReturnType<typeof position>; members: MapPlayer[] }[] = [];
  for (const p of [...players].sort((a, b) => Number(b === followed) - Number(a === followed))) {
    const at = illustrated.position(p.elo);
    const near = groups.find((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < 92 / zoom);
    if (near) near.members.push(p);
    else groups.push({ at, members: [p] });
  }
  return groups;
}

export function Atlas({ state: s, me, busy, go, send, chooseProfile, players, night }: Props) {
  const [relief, setRelief] = useState(false);
  const [boarding, setBoarding] = useState(false);
  const [focus, setFocus] = useState<{ x: number; y: number; encounter?:boolean }>();
  const switchView = (use3d: boolean) => {
    if (!use3d) setBoarding(false);
    setFocus(undefined);
    setZoom(1);
    setRelief(use3d);
    const url = new URL(location.href);
    url.searchParams.delete("region");
    url.searchParams.delete("reperes");
    url.searchParams.delete("rencontre");
    if (use3d) url.searchParams.set("vue","relief");
    else url.searchParams.delete("vue");
    window.history.replaceState(window.history.state,"",url);
  };
  const [panel, setPanel] = useState<Panel>();
  const [selected, select] = useState<string>();
  const [watch, setWatch] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const [stops, setStops] = useState(false);
  const [stop, setStop] = useState<string>();
  const [egg, setEgg] = useState<{ id: keyof typeof secrets; text: string }>();
  const [hunt, setHunt] = useState<string>();
  useEffect(() => { setWatch(undefined); select(undefined); setHunt(undefined); }, [me]);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("vue") !== "relief") return;
    setRelief(true);
    const spot=s.mapSpots.find(sp=>sp.champ && sp.id===params.get("rencontre"));
    if(spot) {
      setFocus({...position(spot.elo),encounter:true});
      return;
    }
    const destination = lands.find(l => l.id === params.get("region"));
    if (destination) {
      select(destination.id);
      setFocus({ x:destination.x, y:destination.y });
    }
  }, []);
  const scroll = useRef<HTMLDivElement>(null);
  const mine = s.players.find((p) => p.puuid === me);
  const observed = players.find((p) => p.puuid === watch) ?? players.find((p) => p.me)
    ?? players.find((p) => p.puuid === s.leaderboard[0]?.puuid);
  const elo = observed?.elo ?? s.elo.base;
  const region = observed?.region ?? lands[0].id;
  const index = Math.max(0, lands.findIndex((l) => l.id === (selected ?? region)));
  const land = lands[index];
  const info = s.regions[land.id];
  const col = mine?.collection;
  const found = col?.eggs ?? [];
  const treasures = col?.treasures ?? [];
  const T = s.treasureRewards;
  const R = s.eggRewards;
  const next = s.mapSpots.find((sp) => sp.elo > elo && !(sp.kind === "mode" && s.mapModes.includes(sp.id)));
  const focused = s.mapSpots.find((sp) => sp.id === stop) ?? next;
  const target = hunt ?? col?.hunt ?? "freljord";
  const active = s.mode?.mode ?? s.active?.detail ?? s.active?.label ?? s.activity?.label ?? s.theme?.label;
  const playable = new Set(mine?.allowed ?? mine?.pool).size;
  const dex = s.teamDex.length;
  const milestone = s.teamMilestones.find((m) => !m.done) ?? s.teamMilestones[s.teamMilestones.length - 1];
  const champ = (id: string) => s.champList.find((c) => c.id === id)?.name ?? id;
  const close = () => setPanel(undefined);
  const setup = !s.players.length || !s.config.hasKey;
  const waiting = !s.collectionOn;
  const tracked = s.players.find((p) => p.puuid === observed?.puuid);
  const bonusHere = tracked?.collection?.hunt ?? region;

  function zoomTo(scale: number, point?: { x: number; y: number }) {
    const win = scroll.current;
    if (!win) return;
    const rx = point ? point.x / 1536 : (win.scrollLeft + win.clientWidth / 2) / win.scrollWidth;
    const ry = point ? point.y / 1024 : (win.scrollTop + win.clientHeight / 2) / win.scrollHeight;
    setZoom(scale);
    requestAnimationFrame(() => {
      win.scrollLeft = win.scrollWidth * rx - win.clientWidth / 2;
      win.scrollTop = win.scrollHeight * ry - win.clientHeight / 2;
    });
  }

  // Touch uses native scrolling. Dragging a zoomed chart also works with a mouse.
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const chooseLand = (id: string, focusRelief = relief) => {
    select(id);
    const destination = lands.find(l => l.id === id);
    if (focusRelief && destination) {
      setFocus({ x: destination.x, y: destination.y });
      const url = new URL(location.href);
      url.searchParams.delete("rencontre");
      url.searchParams.set("region",id);
      window.history.replaceState(window.history.state,"",url);
    }
    if (zoom > 1) zoomTo(zoom, illustrated.lands.find(l => l.id === id));
  };
  const clearFocus = () => {
    setFocus(undefined);
    const url = new URL(location.href);
    url.searchParams.delete("rencontre");
    url.searchParams.delete("region");
    window.history.replaceState(window.history.state,"",url);
  };
  const follow = (id: string) => {
    clearFocus();
    setWatch(id);
    select(undefined);
    const p = players.find((q) => q.puuid === id);
    if (p && relief) setFocus(position(p.elo));
    if (p && zoom > 1) zoomTo(zoom, illustrated.position(p.elo));
    close();
  };
  const visitLand = (id: string) => {
    const inView = focus?.x === land.x && focus.y === land.y;
    if (relief && id === land.id && inView) {
      setPanel("region");
      return;
    }
    chooseLand(id);
    if (!relief && (id === land.id || window.matchMedia("(max-width: 950px)").matches)) setPanel("region");
  };
  const viewEncounter = (id:string, elo:number) => {
    close();
    setRelief(true);
    setFocus({...position(elo),encounter:true});
    const url=new URL(location.href);
    url.searchParams.set("vue","relief");
    url.searchParams.set("reperes","etapes");
    url.searchParams.set("rencontre",id);
    url.searchParams.delete("region");
    window.history.replaceState(window.history.state,"",url);
    document.querySelector(".atlas-main")?.scrollIntoView({block:"center"});
  };
  const showRoute = (id?: string) => { setStop(id); setPanel("route"); };
  const find = async (id: keyof typeof secrets) => {
    const messages = (text: string) => setEgg({ id, text });
    setPanel("egg");
    if (!mine) return messages("Choisis ton profil pour enregistrer ce secret.");
    if (found.includes(id)) return messages("Tu as déjà trouvé ce secret.");
    messages("Enregistrement…");
    const updated = await send("findEgg", { egg: id });
    const list = updated?.players.find((p) => p.puuid === me)?.collection?.eggs;
    if (!list?.includes(id)) return messages("Secret non enregistré. Réessaie.");
    const extra = list.length === R.modeAt ? " et un choix du mode" : list.length === R.buildAt ? " et un plan de stuff" : "";
    messages(`+${eloGain(R.xp)} Elo${extra} · ${list.length}/${allSecrets.length} secrets`);
  };
  const routeButton = (sp: typeof next) => (
    <button className="next-stop" onClick={() => showRoute(sp?.id)}>
      <span className="atlas-glyph"><Icon name={sp ? spotIcon(sp) : "star"} /></span>
      <span><small>{elo >= s.elo.summit ? "Sommet atteint" : "Prochaine étape"} · {sp?.elo ?? s.elo.summit} Elo</small>
        <strong>{sp?.name ?? "Sommet du Mont Targon"}</strong></span><i>›</i>
    </button>
  );

  return (
    <div className="expedition">
      <div className="view-title">
        <h1>La route du Targon</h1><i />
        <div className="map-switch">
          <button aria-pressed={!relief} onClick={() => switchView(false)}><Icon name="map" size={17} />Atlas</button>
          <button aria-pressed={relief} onClick={() => switchView(true)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10" /></svg>
            Relief 3D
          </button>
        </div>
        <button className="map-help" aria-label="Guide de la carte" onClick={() => setPanel("help")}>?</button>
      </div>
        <div className={relief ? "atlas-grid is-relief" : "atlas-grid"}>
          <div className="atlas-main">
            {relief ? (
              <div className="chart relief-chart">
                <VillaMap players={players} state={s} selected={land.id} night={night} followed={observed?.puuid}
                  boarding={boarding} onBoarded={()=>setBoarding(false)}
                  hunt={{ profile: mine?.gameName, players, chooseProfile, busy, found: treasures, rewards: T,
                    claim: async (treasure, visit, answer) => (await send("findTreasure", { treasure, visit, answer }))?.treasureResult }}
                  focus={focus} onHome={clearFocus} onLand={visitLand} onSpot={showRoute} onEgg={id => { if (!busy) void find(id); }}
                  onFollow={follow} onAtlas={() => switchView(false)} />
              </div>
            ) : <div className="chart">
              <div className="chart-scroll" ref={scroll} data-zoomed={zoom > 1}
                onPointerDown={(e) => {
                  if (zoom === 1 || e.pointerType !== "mouse" || (e.target as Element).closest("button")) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d) return;
                  e.currentTarget.scrollLeft = d.left + d.x - e.clientX;
                  e.currentTarget.scrollTop = d.top + d.y - e.clientY;
                }}
                onLostPointerCapture={() => { drag.current = null; }}>
                <div className="chart-plane" data-zoomed={zoom>1} style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%`,
                  "--atlas-scale": zoom } as React.CSSProperties}>
                  <img className="chart-art" src="/atlas.webp" alt="Archipel de la villa, du port de Bilgewater au sommet du Mont Targon" draggable={false} fetchPriority="high" />
                  <svg className="trail" viewBox="0 0 1536 1024" preserveAspectRatio="none" aria-hidden="true">
                    <polyline points={pathUntil(s.elo.summit)} stroke="#0a111e" strokeWidth="9" opacity=".62" />
                    <polyline points={pathUntil(s.elo.summit)} stroke="#ffe2a1" strokeDasharray="4 14" strokeWidth="5" />
                    <polyline points={pathUntil(elo)} stroke="#6bffea" strokeWidth="6" />
                  </svg>
                  {!stops && illustrated.lands.map((l) => (
                    <button className={`land${l.id === land.id ? " selected" : ""}`} key={l.id} style={percent(l)}
                      onClick={() => visitLand(l.id)} aria-pressed={l.id === land.id}>
                      <span className="land-pin"><Icon name={l.icon} size={22} /></span>
                      <span className="land-label">{destination(s.regions[l.id].name)}</span>
                    </button>
                  ))}
                  {stops && s.mapSpots.map((sp) => sp.champ ? (
                    <button className="encounter-hit" key={sp.id} style={percent(illustrated.position(sp.elo))}
                      onClick={()=>showRoute(sp.id)} aria-label={`Rencontre · ${champ(sp.champ)} · ${sp.elo} Elo`}>
                      <EncounterMarker spot={sp} label={champ(sp.champ)} done={!!observed?.seen?.includes(sp.id)} />
                    </button>
                  ) : (
                    <button key={sp.id} className={`atlas-stop${sp.elo <= elo ? " reached" : ""}`} style={percent(illustrated.position(sp.elo))}
                      onClick={() => showRoute(sp.id)} title={sp.name} aria-label={sp.name}><Icon name={spotIcon(sp)} size={16} /></button>
                  ))}
                  {!stops && groupPins(players, observed, zoom).map(({ at, members }) => {
                    const p = members[0];
                    const label = members.map((q) => `${q.name}, ${q.elo} Elo`).join(" · ");
                    return <button className={`traveller${p === observed ? " following" : ""}${at.y < 85 ? " peak" : ""}`}
                      key={p.puuid} style={percent(at)} title={label} aria-label={label}
                      onClick={() => { if (members.length === 1) follow(p.puuid); setPanel("players"); }}>
                      {members.length > 1 ? members.length : p.name.slice(0, 1)}
                      {members.length === 1 && p.avatar && <img src={p.avatar} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
                    </button>;
                  })}
                  {!stops && allSecrets.map(([id, e]) => (
                    <button key={id} style={percent(e)} className={`glint${found.includes(id) ? " found" : ""}`} disabled={busy}
                      onClick={() => find(id as keyof typeof secrets)} aria-label={found.includes(id) ? e.title : "Examiner le reflet"}>✦</button>
                  ))}
                </div>
              </div>
              <div className="wind-rose"><Compass /></div>
              <div className="zoom-tools">
                <button aria-label="Zoom avant" disabled={zoom >= 3} onClick={() => zoomTo(zoom + .5)}>+</button>
                <button aria-label="Zoom arrière" disabled={zoom === 1} onClick={() => zoomTo(zoom - .5)}>−</button>
                <button aria-label="Recentrer" title="Recentrer" onClick={() => zoomTo(1)}><Icon name="target" size={19} /></button>
              </div>
              <button className="show-stops" aria-pressed={stops} onClick={() => setStops(!stops)}><Icon name="compass" size={17} />Étapes</button>
            </div>}
            <button className="journey" onClick={() => showRoute()}>
              <RankEmblem id={rankOf(elo).id} size={42} />
              <span><strong>{observed?.name ?? "Départ"} · {rankOf(elo).label}</strong><b>{elo} Elo</b></span>
              <span className="journey-meter"><i style={{ width: `${100 * eloToT(elo)}%` }} /></span>
              <span className="summit"><strong>Sommet</strong><b>{s.elo.summit} Elo</b></span><i>›</i>
            </button>
          </div>
          <aside className="atlas-side">
            <section className="land-card">
              <div className="land-cover" style={{ backgroundPosition: `${illustrated.lands[index].x / 1536 * 100}% ${illustrated.lands[index].y / 1024 * 100}%` }}>
                <div className="land-pager">
                  <button aria-label="Région précédente" onClick={() => chooseLand(lands[(index + lands.length - 1) % lands.length].id)}>‹</button>
                  <span>Région 0{index + 1} / 0{lands.length}</span>
                  <button aria-label="Région suivante" onClick={() => chooseLand(lands[(index + 1) % lands.length].id)}>›</button>
                </div>
                <div className="land-crest"><Icon name={land.icon} size={29} /></div>
                <h2>{info.name}</h2>
                <p>{info.from} – {info.to ? info.to - 1 : s.elo.summit} Elo</p>
              </div>
              <button className="region-bonus" onClick={() => setPanel("region")}>
                <Icon name="target" size={23} />
                <span><strong>Capture ×{info.bonus}{bonusHere !== land.id && " dans cette région"}</strong>
                  <small>Voir les {info.champs.length} champions</small></span><i>›</i>
              </button>
              {routeButton(next)}
            </section>
            <section className="party-card">
              {setup || waiting ? <>
                <h2><Icon name="users" size={23} />{setup ? "Bienvenue à la villa" : "Lance la collection"}</h2>
                <p>{setup ? "Ajoute ta clé Riot et les joueurs pour commencer le week-end." : "Tire les champions de départ pour activer les captures et les gains d’Elo."}</p>
                <button className="btn gold" onClick={() => go(setup ? "admin" : "cartes")}>{setup ? "Configurer la villa" : "Voir la collection"} <span aria-hidden>→</span></button>
              </> : <>
                <button className="party-heading" onClick={() => setPanel("players")}><Icon name="users" size={21} />La villa <i>›</i></button>
                <div className="party-pins">
                  {s.leaderboard.map((p) => <button key={p.puuid} aria-label={`Suivre ${p.name}`} aria-pressed={observed?.puuid === p.puuid} title={p.name} onClick={() => follow(p.puuid)}>{p.name.slice(0,2)}</button>)}
                </div>
                <button className="brief" onClick={() => go(active || !mine ? "defis" : "cartes")}>
                  {active ?? (mine ? playable === 1 ? "1 champion jouable" : `${playable} champions jouables` : "Choisis ton profil en haut de l’écran")} <i>›</i>
                </button>
              </>}
            </section>
          </aside>
        </div>
      <div className="atlas-actions">
        <button onClick={() => setPanel("collection")}><Icon name="card" /><span>Collection commune<small>{dex} / {milestone.n} champions</small></span><i>›</i></button>
        <button onClick={() => setPanel("secrets")}><Icon name="eye" /><span>Secrets de la carte<small>{found.length}/{allSecrets.length} secrets · {treasures.length}/{T.modeAt} trésors 3D</small></span><i>›</i></button>
        <button onClick={() => setPanel("hunt")}><Icon name="compass" /><span>Chasse régionale<small>{col?.hunt ? s.regions[col.hunt].name : "Choisir une destination"}</small></span><i>›</i></button>
      </div>

      <button className="mobile-guide" onClick={() => setPanel("help")}>Guide de la carte</button>
      {panel === "help" && <Modal title="Guide de la carte" close={close}>
        <p>Active la collection puis synchronise tes parties. Ton Elo te fait avancer de Bilgewater jusqu’au sommet du Mont Targon. Il ne redescend jamais.</p>
        <p>Choisis une région pour voir ses champions et son bonus. Affiche les étapes pour découvrir les défis et les rencontres. Sur l’atlas, cherche les petits reflets à quatre branches.</p>
        <p>En relief, sélectionne une région pour t’en approcher, puis touche à nouveau son nom pour voir ses champions. Fais glisser pour tourner et pince pour zoomer. Le menu Régions permet aussi d’afficher les rangs, les étapes ou le paysage seul. Utilise la cible pour revenir à la vue d’ensemble.</p>
        <p>Avec <b>Invoquer</b>, explore la région sélectionnée à la troisième personne. Déplace-toi avec le joystick, ZQSD, WASD ou les flèches. Maintiens les ailes ou la barre d’espace pour survoler une falaise. La mini-carte permet de changer de région sans déplacer ton pion.</p>
        <p>Le <b>Carnet</b> (B) donne des indices sur {T.modeAt} trésors réservés à l’exploration. Approche-toi d’un éclat doré, puis touche le bouton qui apparaît ou appuie sur E. Chaque trésor inédit rapporte +{eloGain(T.xp)} Elo à ton profil.</p>
        <p>Ouvre <b>Joueurs</b> (P) pour retrouver tes amis, les inviter, leur écrire à proximité ou danser ensemble. Choisis <b>Voir de face</b> (V) pour admirer ton icône sur ton casque. <b>Jouer en solo</b> masque ta présence.</p>
        <p>Au ras de l’eau, touche <b>Plonger</b> ou appuie sur C. Maintiens <b>Remonter</b> ou Espace pour refaire surface. La mini-carte propose un accès direct au récif englouti.</p>
        <p>Repère les portes au losange turquoise. Appuie sur E ou touche <b>Entrer</b> pour visiter le bâtiment, puis <b>Sortir</b> pour retrouver la rue.</p>
        <p>Le bouton <b>Ray tracing</b> (RT) active les reflets et l’éclairage indirect. Tu peux le désactiver pour gagner en fluidité.</p>
        <button className="btn" onClick={() => go("lb")}>Voir le barème</button>
      </Modal>}
      {panel === "region" && <Modal title={info.name} close={close}>
        <p>Dans cette région, les chances de capture de ces champions sont multipliées par {info.bonus}. Sélectionner la région sur la carte ne déplace pas ton pion.</p>
        <div className="chips">{info.champs.map((c) => <span className="chip" key={c}>{champ(c)}</span>)}</div>
        <p>Sur place · {players.filter((p) => (p.region ?? lands[0].id) === land.id).map((p) => p.name).join(", ") || "Aucun joueur"}</p>
        <button className="btn ghost" onClick={() => showRoute(s.mapSpots.find((sp) => sp.region === land.id)?.id)}>Étapes de la région</button>
      </Modal>}
      {panel === "players" && <Modal title="Les joueurs de la villa" close={close}>
        {s.leaderboard.map((p) => <button key={p.puuid} className="atlas-entry" onClick={() => follow(p.puuid)}>
          <RankEmblem id={p.rank.id} size={40} /><span><b>{p.name} · {p.elo} Elo</b><small>{p.rank.label} · {p.cards} cartes · {p.mvps} MVP</small></span><i>›</i>
        </button>)}
      </Modal>}
      {panel === "route" && <Modal title="Étapes de la route" close={close}>
        <p>Les étapes collectives se déclenchent une fois par villa dès l’ouverture de la collection. Les rencontres sont facultatives et attendent leur tour si un stuff est imposé.</p>
        {s.mapSpots.map((sp) => {
          const done = sp.kind === "mode" ? s.mapModes.includes(sp.id) : !!observed?.seen?.includes(sp.id);
          const running = sp.kind === "mode" ? s.mode?.spotId === sp.id
            : s.imposed.some(x => x.spotId === sp.id && x.target === tracked?.puuid && !x.waiting);
          const queued = sp.kind === "mode" ? !done && s.players.some((p) => p.collection?.pendingSpots.includes(sp.id)) : tracked?.collection?.pendingSpots.includes(sp.id);
          return <div key={sp.id}>
            <button className="atlas-entry" aria-expanded={focused === sp} onClick={() => setStop(sp.id)}>
              {sp.champ ? <EncounterSeal spot={sp} done={done}/> : <Icon name={spotIcon(sp)} />}<span><b>{sp.name}</b><small>{sp.elo} Elo · {running ? "En cours" : queued ? "En attente" : done ? "Atteinte" : sp.champ ? champ(sp.champ) : sp.modeLabel}</small></span>
              <i>{done && !queued && !running ? "✓" : "›"}</i>
            </button>
            {focused === sp && (sp.champ ? <div className="encounter-detail" key={sp.champ}>
              <EncounterSeal spot={sp} done={done}/>
              <div><small>{s.regions[sp.region].name} · {running ? "Rencontre active" : queued ? "En attente" : done ? "Rencontre passée" : sp.elo+" Elo"}</small>
                <strong>{champ(sp.champ)}</strong><p>{sp.text.replaceAll(sp.champ,champ(sp.champ))}</p>
                <button className="btn small encounter-locate" onClick={()=>viewEncounter(sp.id,sp.elo)}><Icon name="target" size={16}/> Voir en relief</button>
              </div>
            </div> : <p className="spot-hint">{sp.text}</p>)}
          </div>;
        })}
      </Modal>}
      {panel === "collection" && <Modal title="Collection commune" close={close}>
        <p>{dex} champions distincts réunis par la villa. Les cartes de LePalouf comptent aussi.</p>
        {s.teamMilestones.map((m) => <div key={m.n} className="atlas-entry"><Icon name={m.done ? "check" : "card"} /><span><b>{m.n} champions</b><small>{m.label}</small></span></div>)}
        <button className="btn" onClick={() => go("cartes")}>Voir la collection</button>
      </Modal>}
      {panel === "secrets" && <Modal title="Secrets de la carte" close={close}>
        <p>Inspecte les reflets sur l’atlas ou explore le relief en 3D. Chaque secret vaut +{eloGain(R.xp)} Elo. À {R.buildAt}, tu reçois un plan de stuff. À {R.modeAt}, tu choisis un mode.</p>
        <div className="chips">{allSecrets.map(([id, e], i) => <span className="chip" key={id}>{found.includes(id) ? e.title : `Secret ${i+1} · ?`}</span>)}</div>
        <h3>Trésors en exploration · {treasures.length}/{T.modeAt}</h3>
        <p>Dans <b>Relief 3D</b>, invoque ton personnage puis ouvre le <b>Carnet</b> pour suivre les indices. Commence sur le ponton de Bilgewater.</p>
        <p>Chaque trésor vaut +{eloGain(T.xp)} Elo. Le {T.buildAt}ᵉ donne un plan de stuff et le {T.modeAt}ᵉ un choix de mode. Les deux séries comptent pour le trophée Explorateur.</p>
        <button className="btn gold" onClick={()=>{
          close();
          if (!relief) switchView(true);
          chooseLand("bilgewater", true);
          document.querySelector(".atlas-main")?.scrollIntoView({block:"center"});
        }}>
          <Icon name="anchor" size={18}/> Rejoindre Bilgewater en 3D
        </button>
      </Modal>}
      {panel === "egg" && egg && <Modal title={secrets[egg.id].title} close={close}>
        <p>{secrets[egg.id].text}</p><strong role="status">{egg.text}</strong>
        {egg.id==="ship" && <>
          <p>Prends la barre ou rejoins tes amis sur le pont.</p>
          <button className="btn gold" onClick={()=>{
            close();
            if(!relief) switchView(true);
            setBoarding(true);
          }}><Icon name="anchor" size={18}/> Monter sur le galion</button>
        </>}
      </Modal>}
      {panel === "hunt" && <Modal title="Chasse régionale" close={close}>
        <p>Pour ta prochaine partie comptée, déplace ton bonus de capture ×{s.rules.regionBonus} vers une région hors de la route. Ton pion reste à {s.regions[col?.region ?? lands[0].id].name}.</p>
        <div className="chips">{Object.entries(s.regions).filter(([, r]) => r.from == null).map(([id, r]) =>
          <button key={id} className={`chip-btn${target === id ? " on" : ""}`} aria-pressed={target === id} onClick={() => setHunt(id)}>{r.name}</button>)}</div>
        <p>{s.regions[target].champs.map(champ).join(" · ")}</p>
        {!mine || waiting ? <p>Active la collection et choisis ton profil pour partir en chasse.</p> :
          <div className="row wrap">
            <button className="btn" disabled={busy || col?.hunt === target} onClick={async () => { if (await send("hunt", { region: target })) close(); }}>
              {col?.hunt === target ? "Chasse active" : "Choisir " + s.regions[target].name}
            </button>
            {col?.hunt && <button className="btn ghost" disabled={busy} onClick={async () => { if (await send("hunt")) close(); }}>Annuler la chasse</button>}
          </div>}
      </Modal>}
    </div>
  );
}
