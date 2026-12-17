import { useEffect, useMemo, useRef, useState } from "react";
import { REGION_NAMES, type RegionId } from "@/lib/regions";
import { DANCE_RANGE, guestExplorers, MESSAGE_LIMIT, NEARBY_RANGE, separation, signals, type Companion, type Explorer, type Signal } from "@/lib/voyage";
import { Icon } from "../../hextech";
import type { Exploration } from "./experience";
import { gestureOf, partyMembers, sameCompanions, type PartyMember } from "./companions";
import { connectVoyage, type LinkStatus } from "./connection";
import { portraitURL } from "./summoner";

type Slot = Explorer & { me?: boolean };
type Options = { player: Exploration; roster: Slot[]; version: string; choose: (id: string) => void; close: () => void };
const SOLO_KEY = "villa:voyage:solo";
const statusText: Record<LinkStatus, string> = {
  connecting: "Connexion en cours…",
  online: "En ligne",
  offline: "Connexion perdue · nouvel essai en cours",
  occupied: "Ce profil explore déjà la carte sur un autre écran.",
  unknown: "Profil indisponible. Choisis un autre personnage.",
};

function message(signal: Signal) {
  return signal.kind === "say" ? signal.text : signals[signal.kind].text;
}

export function useParty({ player, roster, version, choose, close }: Options) {
  const [guest, setGuest] = useState<string>();
  // Read before opening the channel so returning solo players never send
  // a position, even on the first frame after re-entering the map.
  const [solo, changeSolo] = useState(() => {
    try { return !!roster.length && localStorage.getItem(SOLO_KEY) === "1"; }
    catch { return false; }
  });
  const [status, setStatus] = useState<LinkStatus>("connecting");
  const [peers, setPeers] = useState<Companion[]>([]);
  const [mine, setMine] = useState<Signal>();
  const [focus, setFocus] = useState<string>();
  const [dismissed, setDismissed] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const link = useRef<ReturnType<typeof connectVoyage>>(undefined);
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const demo = !roster.length;
  const choices: Explorer[] = demo ? guestExplorers : roster;
  const me = demo ? choices.find(c => c.puuid === guest) : roster.find(p => p.me);
  const id = solo ? undefined : me?.puuid;
  function setSolo(value: boolean) {
    changeSolo(value);
    if (demo) return;
    try { localStorage.setItem(SOLO_KEY, value ? "1" : "0"); } catch { /* private mode */ }
  }

  useEffect(() => {
    setMine(undefined);
    setPeers([]);
    if (!id) return;
    const channel = connectVoyage(id, player.location, (state, nearby) => {
      setStatus(state);
      setPeers(previous => sameCompanions(previous,nearby) ? previous : nearby);
      if (state !== "online") setMine(undefined);
    });
    link.current = channel;
    player.onTravel = channel.wake;
    return () => { channel.close(); player.onTravel = undefined; link.current = undefined; };
  }, [player, id]);
  useEffect(() => {
    if (!mine) return;
    const timer = setTimeout(() => setMine(undefined), mine.remaining);
    return () => clearTimeout(timer);
  }, [mine]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3900);
    return () => clearTimeout(timer);
  }, [notice]);
  const members = useMemo(() => partyMembers(id, choices, peers, dismissed), [id, choices, peers, dismissed]);
  useEffect(() => {
    const target=members.find(m=>m.puuid===mine?.to);
    if(mine?.kind==="highFive" && target?.signal?.kind==="clap" && target.signal.id===mine.id &&
        player.canTap(target.pose) && link.current) {
      setMine(link.current.send("clap",undefined,target.puuid,mine.id));
      setNotice("");
    }
    player.setParty(me,members,version,gestureOf(mine),mine?.kind==="clap" ? mine.to : undefined);
  }, [player, me, members, version, mine]);
  const pick = (puuid: string) => {
    if (demo) { setGuest(puuid); setSolo(false); }
    else choose(puuid);
  };
  const send = (kind: Signal["kind"], text?: string, to?: string, replyTo?:string) => {
    setNotice("");
    if (link.current && status === "online") {
      setMine(link.current.send(kind,text,to,replyTo));
    } else if (gestureOf({ id: "", kind, remaining: 0 })) {
      setMine({ id: "local", kind, remaining: signals[kind].duration });
    }
    if (kind === "invite") setNotice("Invitation envoyée à " + choices.find(p => p.puuid === to)?.name);
    close();
  };
  const dismiss = ({ puuid, signal }: PartyMember) => {
    if (signal?.kind === "invite" || signal?.kind==="highFive") setDismissed(prev => ({ ...prev, [puuid]: signal.id }));
  };
  const tap = (member:PartyMember) => {
    if(!player.canTap(member.pose)) {
      setNotice("Rapproche-toi de " + member.profile.name + " pour lui taper dans la main.");
      close();
      return;
    }
    if(member.signal?.kind==="highFive") {
      dismiss(member);
      send("clap",undefined,member.puuid,member.signal.id);
    } else send("highFive",undefined,member.puuid);
  };
  const join = (member: PartyMember) => {
    if (player.join(member.pose)) {
      dismiss(member);
      setNotice("Tu as rejoint " + member.profile.name);
    } else setNotice("Impossible de rejoindre ce lieu. Réessaie dans un instant.");
    close();
  };
  const place = ({ pose }: PartyMember) => pose.deck ? pose.ship?.knots!==undefined ? "À la barre du galion" : "Sur le galion" :
    pose.space === "sea" ? "Sous l’eau" :
    player.entrance(pose)?.title ?? REGION_NAMES[pose.region as RegionId];
  return { player, labels, members, demo, me, choices, solo, setSolo, status, pick, send, join, tap,
    place, focus, setFocus, mine, version, notice, dismiss, close };
}
export type Party = ReturnType<typeof useParty>;

function Portrait({ profile, version }: { profile: Explorer; version: string }) {
  const [broken, setBroken] = useState<string>();
  const src = portraitURL(profile, version);
  return <span className="party-icon" aria-hidden="true">
    {src && src !== broken ? <img src={src} alt="" onError={() => setBroken(src)}/> : profile.name.slice(0, 1)}
  </span>;
}

export function PartyMarkers({ party, open }: { party: Party; open: () => void }) {
  const { labels, members, mine, join, dismiss, notice, place } = party;
  const invitation = members.find(m => m.signal?.kind === "invite");
  const hand = members.find(m=>m.signal?.kind==="highFive" && party.player.canTap(m.pose));
  const partner=members.find(m=>m.puuid===mine?.to);
  return <>
    <div className="party-markers" aria-live="polite">
    {members.map(({ puuid, profile, signal }) =>
      <button key={puuid} className="party-label" aria-label={signal?.kind === "say" ? profile.name + " · " + signal.text : "Interagir avec " + profile.name}
        data-speech={signal?.kind === "say"}
        ref={el => { if (el) labels.current.set(puuid, el); else labels.current.delete(puuid); }}
        onClick={() => { party.setFocus(puuid); open(); }}>
        {signal && signal.kind !== "invite" && <span className="party-bubble">{message(signal)}</span>}
        <span className="party-tag"><i/>{profile.name}</span>
      </button>)}
    </div>
    <div className="party-feedback" aria-live="polite">
      {hand ? <div className="party-invite">
        <span><b>{hand.profile.name}</b> te tend la main</span>
        <button onClick={()=>party.tap(hand)}>Tope là !</button>
        <button onClick={()=>dismiss(hand)} aria-label="Décliner le geste">×</button>
      </div> : invitation ? <div className="party-invite">
        <span><b>{invitation.profile.name}</b> t’invite<small>{place(invitation)}</small></span>
        <button onClick={() => join(invitation)}>Rejoindre</button>
        <button onClick={() => dismiss(invitation)} aria-label="Décliner l’invitation">×</button>
      </div> : notice ? <span>{notice}</span> : mine?.kind==="highFive" ?
        partner && <span>Tu tends la main à {partner.profile.name}</span> : mine && mine.kind !== "invite" &&
        <span>{mine.kind === "dance" && party.player.pose.grounded && members.some(m => m.signal?.kind === "dance" &&
          m.pose.stance === "ground" && separation(party.player.location(), m.pose) < DANCE_RANGE) ? "Danse en duo !" : message(mine)}</span>}
    </div>
  </>;
}

export function PlayersPanel({ party }: { party: Party }) {
  const { me, members, demo, status, player, setSolo, solo, close, pick, choices, join, send, focus, version } = party;
  const [draft, setDraft] = useState("");
  const connected = me && !solo && status === "online";
  const here = player.location();
  const near = members.filter(p => separation(p.pose, here) <= NEARBY_RANGE);
  return <section className="party">
    <div className="voyage-dialog-title">
      <h2 id="voyage-heading"><Icon name="users"/> Joueurs</h2>
      <button onClick={close} aria-label="Fermer">×</button>
    </div>
    {me && <div className="party-self">
      <Portrait profile={me} version={version}/>
      <div><b>{me.name}</b><small data-online={!!connected}>{solo ? "En solo" : statusText[status]}</small></div>
      {!player.ship.piloting && <button onClick={() => { player.portrait(); close(); }} aria-keyshortcuts="V">
        <Icon name="eye" size={17}/>{player.posing ? "Vue de dos" : "Voir de face"}
      </button>}
    </div>}
    {(!me || (!solo && (status === "occupied" || status === "unknown"))) && <>
      <p>{demo ? "Essaie le multijoueur sans sauvegarde. Sur chaque appareil, ouvre cette carte et choisis un personnage différent." :
        "Choisis ton profil pour apparaître sur la carte avec tes amis."}</p>
      <div className="party-pick">
        {choices.filter(c => c.puuid !== me?.puuid).map(p => <button key={p.puuid} onClick={() => pick(p.puuid)}>
          <Portrait profile={p} version={version}/><span>{p.name}{p.tagLine && <small>#{p.tagLine}</small>}</span>
        </button>)}
      </div>
    </>}
    {me && <>
      <div className="party-actions">
        {(["wave", "cheer", "dance"] as const).map((kind, i) => <button key={kind} onClick={() => send(kind)}>
          <Icon name={i === 0 ? "heart" : i === 1 ? "star" : "crystal"} size={19}/>{signals[kind].label}
        </button>)}
      </div>
      {connected && <>
        <h3>Sur la carte · {members.length + 1}</h3>
        {!members.length && <p>Tu es le premier ici. Tes amis apparaîtront dès qu’ils invoqueront leur personnage sur la même carte.</p>}
        <div className="party-list">
          {[...members].sort((a,b) => Number(b.puuid === focus) - Number(a.puuid === focus)).map(m => {
            const distance = separation(here, m.pose);
            const dancing = m.signal?.kind === "dance" && distance < DANCE_RANGE && here.stance === "ground" && m.pose.stance === "ground";
            return <div key={m.puuid} className="party-member" data-focus={m.puuid === focus}>
              <Portrait profile={m.profile} version={version}/>
              <div><b>{m.profile.name}</b><small>{party.place(m)}{distance < DANCE_RANGE ? " · À côté" : distance <= NEARBY_RANGE ? " · À proximité" : ""}</small>
                {m.signal && <span>{message(m.signal)}</span>}</div>
              <div className="party-member-actions">
                {dancing ? <button onClick={() => send("dance")}>Danser ensemble</button> : <>
                  {player.canTap(m.pose) && <button aria-label={"Taper dans la main de " + m.profile.name}
                    className="party-five" onClick={()=>party.tap(m)}>Tope là !</button>}
                  <button aria-label={"Inviter " + m.profile.name} onClick={() => send("invite", undefined, m.puuid)}>Inviter</button>
                  <button aria-label={"Rejoindre " + m.profile.name} onClick={() => join(m)}>Rejoindre</button>
                </>}
              </div>
            </div>;
          })}
        </div>
        {!!near.length && <form className="party-say" onSubmit={e => {
          e.preventDefault();
          if (draft.trim()) send("say", draft.trim());
        }}>
          <label htmlFor="party-speech">Message éphémère pour les joueurs à proximité</label>
          <input id="party-speech" value={draft} maxLength={MESSAGE_LIMIT} autoComplete="off" placeholder="On va au temple ?"
            onChange={e => setDraft(e.target.value)}/>
          <button type="submit" disabled={!draft.trim()}>Envoyer</button>
        </form>}
        {!!members.length && <p>Rapprochez-vous pour vous taper dans la main ou danser ensemble. Rejoins un ami à la barre du galion pour embarquer avec lui.</p>}
      </>}
      <div className="party-settings">
        <button aria-pressed={solo} onClick={() => setSolo(!solo)}>{solo ? "Jouer à plusieurs" : "Jouer en solo"}</button>
        {demo && <button onClick={() => pick("")}>Changer de personnage</button>}
      </div>
      <p className="party-info">{demo && "Essai sans gain ni sauvegarde. "}{solo ?
        "Ta position reste sur cet appareil." : "Les autres joueurs voient ta position pendant l’exploration. Passe en solo pour te masquer."}</p>
    </>}
  </section>;
}
