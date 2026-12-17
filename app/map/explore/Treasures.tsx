import { useEffect, useRef, useState } from "react";
import type { TreasureResult } from "@/lib/eggs";
import { eloGain } from "@/lib/elo";
import type { PublicState } from "@/lib/state";
import { TREASURE_IDS, TREASURE_SITES, puzzleObstacle, type TreasureId, type TreasureVisit } from "@/lib/treasures";
import { Icon, type IconName } from "../../hextech";
import type { Exploration } from "./experience";

export type TreasureHunt = {
  profile?: string;
  players: { puuid: string; name: string }[];
  chooseProfile: (id: string) => void;
  found: readonly TreasureId[];
  rewards: PublicState["treasureRewards"];
  busy: boolean;
  claim: (treasure: TreasureId, visit: TreasureVisit, answer: string) => Promise<TreasureResult | undefined>;
};

const letter = "Ancre, étoile, boussole. Dans cet ordre, même si tu lis la carte à l’envers.";
export const notes = {
  bottle: {
    place: "Quais de Bilgewater", icon: "anchor", title: "Le courrier des marées", action: "Déboucher la bouteille",
    hint: "Sur le ponton d’arrivée, cherche un reflet doré entre les lanternes, à gauche.",
    intro: "Un cachet de cire retient une lettre au sec. Au dos, trois mots ont été griffonnés à la hâte.",
    reveal: "« Pour le coffre du récif englouti. " + letter + " »",
  },
  wreck: {
    place: "Récif englouti", icon: "chest", title: "La cargaison fantôme", action: "Ouvrir le coffre",
    hint: "Depuis le récif, nage droit vers la grande arche, sans changer de profondeur. Le courrier du port te sera utile.",
    intro: "Trois sceaux retiennent le couvercle. Reproduis les signes du message de Bilgewater.",
    reveal: "Sous une pile de manifestes « cargaison vide », tu trouves le véritable butin. Le capitaine a même laissé le reçu.",
  },
  bell: {
    place: "Temple des pétales", icon: "mask", title: "La cloche du vent", action: "Faire sonner la cloche",
    hint: "Entre dans le grand temple d’Ionia et marche vers l’arbre. Écoute du côté gauche du bassin.",
    intro: "Trois notes sont gravées dans le bronze. « Des racines à la cime, puis à mi-hauteur. » Fais-les résonner dans cet ordre.",
    reveal: "Les pétales s’immobilisent. Une dernière note, que tu n’as pas jouée, répond depuis les jardins.",
  },
  duck: {
    place: "Salle du trône", icon: "crown", title: "Sa Majesté Coin-Coin", action: "Saluer le roi",
    hint: "À Demacia, grimpe les marches du trône et contourne le siège par la gauche. Le vrai souverain se fait discret.",
    intro: "Un canard à couronne te fixe avec le plus grand sérieux. Le protocole exige une révérence.",
    reveal: "Coin. Le conseil royal valide ta promotion au rang de chevalier de la mare.",
  },
  ember: {
    place: "Grande forge", icon: "flame", title: "L’œuf de braise", action: "Réveiller l’œuf",
    hint: "Dans la forge de Noxus, suis la ligne de feu sur ta droite jusqu’aux fourneaux.",
    intro: "Quelque chose frappe trois fois sous la coquille. Réponds-lui en tapotant doucement.",
    reveal: "La coquille s’ouvre sur un œuf plus petit. Tu décides de le laisser grandir cette fois.",
  },
  clock: {
    place: "Observatoire", icon: "games", title: "L’heure en trop", action: "Régler l’horloge",
    hint: "À Piltover, entre dans l’Observatoire. Un petit cadran se cache à droite, au pied des planètes.",
    intro: "L’horloge a perdu le nord. « Je pars à dix heures du matin et rentre sept heures plus tard. » Indique l’heure du retour.",
    reveal: "Un tiroir s’ouvre au cinquième coup. Un mot t’attend dedans. « Déjà en retard pour demain. »",
  },
  vial: {
    place: "Passerelle de Zaun", icon: "bolt", title: "Un mardi en bouteille", action: "Ouvrir la fiole",
    hint: "En bas du grand escalier, va à droite du marché. Monte l’escalier en bois, passe au-dessus du canal puis tourne à gauche.",
    intro: "Une fiole violette porte la mention « Ne pas ouvrir avant mercredi ». Le bouchon tremble.",
    reveal: "La nuit de mardi s’échappe dans un petit nuage violet. Il manque désormais trois minutes à la semaine.",
  },
  star: {
    place: "Sentier de Targon", icon: "star", title: "L’étoile tombée", action: "Toucher l’étoile",
    hint: "Depuis l’arrivée au Mont Targon, remonte tout droit vers le nord. Cherche une étoile à gauche du sentier, avant le col.",
    intro: "Une inscription court sur l’anneau d’or. « Je m’éveille quand le soleil se couche. »",
    reveal: "Le ciel compte à nouveau toutes ses étoiles. L’une d’elles clignote deux fois pour te remercier.",
  },
} satisfies Record<TreasureId, {
  place: string; icon: IconName; title: string; action: string; hint: string; intro: string; reveal: string;
}>;

type BookProps = { hunt: TreasureHunt; player: Exploration; close: () => void };

function ProfileChoice({ hunt }: { hunt: TreasureHunt }) {
  if (hunt.profile) return null;
  if (!hunt.players.length) return <p className="treasure-notice">Essai sans gain ni sauvegarde. Ajoute un joueur dans Réglages pour gagner de l’Elo.</p>;
  return <div className="treasure-profiles">
    <p>Choisis ton profil pour garder tes découvertes.</p>
    {hunt.players.map(p => <button key={p.puuid} onClick={e => {
      e.currentTarget.closest("dialog")?.focus({ preventScroll: true });
      hunt.chooseProfile(p.puuid);
    }}>{p.name}</button>)}
  </div>;
}

export function TreasureJournal({ hunt, player, close }: BookProps) {
  const { found, rewards } = hunt;
  const total = TREASURE_IDS.length;
  return <section className="treasure-book">
    <div className="voyage-dialog-title">
      <h2 id="voyage-heading"><Icon name="scroll"/> Carnet d’exploration</h2>
      <button onClick={close} aria-label="Fermer">×</button>
    </div>
    <ProfileChoice hunt={hunt}/>
    <div className="treasure-progress">
      <div><b>{found.length} / {total}</b><span>{found.length === total ? "Carnet complet" : "Trésors découverts"}{hunt.profile && " · " + hunt.profile}</span></div>
      <div className="treasure-track" aria-hidden="true">
        {TREASURE_IDS.map((id, i) => <span key={id} data-reached={i < found.length} data-prize={i + 1 === rewards.modeAt || i + 1 === rewards.buildAt}>
          <Icon name={i + 1 === rewards.modeAt ? "ticket" : i + 1 === rewards.buildAt ? "hammer" : "crystal"} size={19}/>
        </span>)}
      </div>
      <div className="treasure-prizes">
        <span>+{eloGain(rewards.xp)} Elo par trésor</span>
        <span data-reached={found.length >= rewards.buildAt}>{rewards.buildAt}ᵉ · Plan de stuff</span>
        <span data-reached={found.length >= rewards.modeAt}>{rewards.modeAt}ᵉ · Choix du mode</span>
      </div>
    </div>
    <p>{found.length === total
      ? "Tu as percé tous les mystères du carnet. Ouvre une page pour relire l’histoire de ta découverte."
      : "Ouvre une piste pour lire son indice. Sur place, approche-toi de l’éclat doré et utilise le bouton qui apparaît ou la touche E."}</p>
    <div className="treasure-list">
      {TREASURE_IDS.map(id => {
        const n = notes[id], done = found.includes(id);
        const { area } = TREASURE_SITES[id];
        const door = player.landmarks.find(d => d.region === area);
        return <details key={id} data-done={done}>
          <summary>
            <Icon name={done ? "check" : n.icon} size={20}/>
            <span>{n.place}<small>{done ? n.title : "Voir l’indice"}</small></span>
          </summary>
          <p>{done ? n.reveal : n.hint}</p>
          {!done && <button onClick={() => {
            if (door) player.visit(door);
            else player.arrive(id === "bottle" ? "bilgewater" : id === "star" ? "targon" : area);
            close();
          }}><Icon name="compass" size={17}/>{door ? "Rejoindre la porte" : "Rejoindre la zone"}</button>}
        </details>;
      })}
    </div>
  </section>;
}

type Choice = { id: string; label: string; icon: IconName };
const seals: Choice[] = [
  { id: "compass", label: "Boussole", icon: "compass" },
  { id: "anchor", label: "Ancre", icon: "anchor" },
  { id: "star", label: "Étoile", icon: "star" },
];
const tones: Choice[] = [
  { id: "low", label: "Grave", icon: "climb" },
  { id: "mid", label: "Médium", icon: "climb" },
  { id: "high", label: "Aigu", icon: "climb" },
];

function Sequence({ choices, sequence, change }: { choices: Choice[]; sequence: string[]; change: (v: string[]) => void }) {
  return <>
    <div className="treasure-slots" aria-live="polite">
      {[0, 1, 2].map(i => {
        const choice = choices.find(c => c.id === sequence[i]);
        return <span data-filled={!!choice} key={i}>{choice ? <><Icon name={choice.icon} size={17}/>{choice.label}</> : i + 1}</span>;
      })}
    </div>
    <div className="treasure-options">
      {choices.map(c => <button key={c.id} data-note={c.id} disabled={sequence.length === 3}
        onClick={() => change([...sequence, c.id])}><Icon name={c.icon}/>{c.label}</button>)}
      <button aria-label="Effacer le dernier choix" disabled={!sequence.length} onClick={() => change(sequence.slice(0, -1))}>↶</button>
    </div>
  </>;
}

function Dial({ hour, set }: { hour: number; set: (h: number) => void }) {
  return <div className="treasure-dial">
    <button aria-label="Reculer d’une heure" onClick={() => set(hour === 1 ? 12 : hour - 1)}>−</button>
    <div>
      <svg viewBox="-54 -54 108 108" width="106" height="106" stroke="currentColor" fill="none" aria-hidden="true">
        <circle r="51"/><circle r="47" opacity=".4"/>
        {Array.from({ length: 12 }, (_, i) =>
          <path key={i} d={i % 3 ? "M0-44V-40" : "M0-44V-35"} strokeWidth={i % 3 ? 2 : 3} transform={`rotate(${i * 30})`}/>)}
        <path d="M0 5 0-30m-4 5 4-6 4 6" transform={`rotate(${hour * 30})`} stroke="#71fff3" strokeWidth="3" strokeLinecap="round"/>
        <circle r="4" fill="currentColor"/>
      </svg>
      <output>{hour} h</output>
    </div>
    <button aria-label="Avancer d’une heure" onClick={() => set(hour % 12 + 1)}>+</button>
  </div>;
}

function Egg({ taps }: { taps: number }) {
  return <div className="treasure-egg">
    <svg viewBox="0 0 70 84" width="76" height="91" fill="none" stroke="#ffd28c" strokeWidth="2" aria-hidden="true">
      <path d="M35 3C19 3 6 36 6 53a29 28 0 0 0 58 0C64 36 51 3 35 3Z" fill="#792b23"/>
      <path fill="#f88533" d="M6 48 16 40 25 48 35 40 45 48 54 40 64 48V58L54 50 45 58 35 50 25 58 16 50 6 58Z"/>
      {taps > 0 && <path d="M35 3 28 15 37 21 29 30" stroke="#fffae5" strokeWidth="3"/>}
      {taps > 1 && <path d="M29 30 43 26 37 36 49 37 44 43" stroke="#fffae5" strokeWidth="3"/>}
    </svg>
  </div>;
}

function Receipt({ result }: { result: Extract<TreasureResult, { status: "found" }> }) {
  return <div className="treasure-receipt" role="status">
    <b>+{eloGain(result.xp)} Elo</b>
    {result.build > 0 && <span><Icon name="hammer" size={17}/>{result.build} plan{result.build > 1 ? "s" : ""} de stuff</span>}
    {result.mode > 0 && <span><Icon name="ticket" size={17}/>1 choix du mode</span>}
    {result.impose > 0 && <span><Icon name="scroll" size={17}/>1 jeton d’imposition</span>}
    {result.rank && <span><Icon name="rank" size={17}/>{result.rank}</span>}
  </div>;
}

type InspectProps = BookProps & {
  id: TreasureId; night: boolean; changeLight: () => void; journal: () => void; preview: (id: TreasureId) => void;
};

export function InspectTreasure({ id, hunt, player, night, changeLight, close, journal, preview }: InspectProps) {
  const n = notes[id];
  const [result, setResult] = useState<TreasureResult | { status: "failed" | "preview" }>();
  const [sequence, setSequence] = useState<string[]>([]);
  const [hour, setHour] = useState(12);
  const [taps, setTaps] = useState(0);
  const pending = useRef(false);
  const section = useRef<HTMLElement>(null);
  // Selecting a profile, filling the last slot or receiving a reward may
  // remove/disable the focused button. Keep keyboard events in the dialog.
  useEffect(() => {
    const root = section.current;
    if (!root || root.contains(document.activeElement)) return;
    const next = root.querySelector<HTMLButtonElement>(".treasure-primary:enabled")
      ?? root.querySelector<HTMLButtonElement>("button:enabled");
    next?.focus({ preventScroll: true });
  });
  const done = hunt.found.includes(id) || result?.status === "found" || result?.status === "already" || result?.status === "preview";
  const locked = id === "wreck" && !hunt.found.includes("bottle");
  const daylight = id === "star" && !night;
  const choices = id === "wreck" ? seals : id === "bell" ? tones : undefined;
  const attempt = async () => {
    if (pending.current || hunt.busy) return;
    if (id === "ember" && taps < 2) { setTaps(taps + 1); return; }
    const answer = id === "clock" ? String(hour) : id === "ember" ? String(taps + 1) : sequence.join("-");
    let response: typeof result;
    if (!hunt.profile) {
      const obstacle = puzzleObstacle(id, hunt.found, night, answer);
      if (!obstacle) preview(id);
      response = { status: obstacle ?? "preview" };
    } else {
      pending.current = true;
      try {
        response = await hunt.claim(id, player.visitPosition(night), answer);
      } finally {
        pending.current = false;
      }
    }
    if (response?.status === "incorrect") setSequence([]);
    setResult(response ?? { status: "failed" });
  };
  return <section ref={section} className="treasure-inspect" data-done={done}>
    <div className="voyage-dialog-title">
      <span>{n.place}</span>
      <button onClick={close} aria-label="Fermer">×</button>
    </div>
    <div className="treasure-emblem"><Icon name={n.icon} size={36}/></div>
    <h2 id="voyage-heading">{n.title}</h2>
    {done ? <>
      <p>{n.reveal}</p>
      {result?.status === "found" ? <Receipt result={result}/> :
        <p role="status">{result?.status === "preview" ? "Essai réussi · Aucun gain enregistré" : "Trésor déjà découvert"}</p>}
      <p className="treasure-count">{hunt.found.length} / {TREASURE_IDS.length} trésors{hunt.profile && " · " + hunt.profile}</p>
      <div className="treasure-actions">
        <button onClick={journal}><Icon name="scroll" size={18}/>Carnet</button>
        <button className="treasure-primary" onClick={close}>Continuer</button>
      </div>
    </> : <>
      <p>{n.intro}</p>
      <ProfileChoice hunt={hunt}/>
      {(hunt.profile || !hunt.players.length) && (locked ? <>
        <p className="treasure-notice">Il te manque la lettre cachée dans la bouteille sur le ponton de Bilgewater.</p>
        <button className="treasure-primary" onClick={journal}>Ouvrir le carnet</button>
      </> : daylight ? <button className="treasure-primary" onClick={changeLight}>Passer à la nuit</button> : <>
        {id === "wreck" && <details className="treasure-letter"><summary>Relire la lettre</summary><p>{letter}</p></details>}
        <fieldset disabled={hunt.busy}>
          {choices && <Sequence choices={choices} sequence={sequence} change={v => { setSequence(v); setResult(undefined); }}/>}
          {id === "clock" && <Dial hour={hour} set={h => { setHour(h); setResult(undefined); }}/>}
          {id === "ember" && <Egg taps={taps}/>}
          {result?.status === "incorrect" && <p className="treasure-error" role="alert">Ce n’est pas encore ça. Réessaie, tu ne perds rien.</p>}
          {result?.status === "failed" && <p className="treasure-error" role="alert">Découverte non confirmée. Réessaie dans un instant.</p>}
          <button className="treasure-primary" disabled={!!choices && sequence.length < 3} onClick={attempt}>
            {hunt.busy ? "Enregistrement…" : id === "ember" ? `Tapoter · ${taps + 1}/3` : n.action}
          </button>
        </fieldset>
        {hunt.profile && <p className="treasure-count">+{eloGain(hunt.rewards.xp)} Elo · {hunt.profile}</p>}
      </>)}
    </>}
  </section>;
}
