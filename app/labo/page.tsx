"use client";

/** Effects lab: try every big moment of the app with your real players and champions before it goes live. */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { PublicState } from "@/lib/state";
import type { StripRow } from "../holo/strips";
import { HexSelect } from "../controls";
import { ClientBackground } from "../hextech";
import { GoldText, champIcon, sfx, sound, splashArt } from "../fx";
import { Ceremony, Coronation, GameReveal, PentaKill, ReactiveCrystal, type CrystalMood, type RevealPlayer } from "../fx-scenes";

// three.js only loads on this page, and only in the browser.
const HoloPentakill = dynamic(() => import("../holo/scenes").then((m) => m.HoloPentakill), { ssr: false });
const ShatterPentakill = dynamic(() => import("../holo/approaches").then((m) => m.ShatterPentakill), { ssr: false });
const GoldPentakill = dynamic(() => import("../holo/approaches").then((m) => m.GoldPentakill), { ssr: false });
const DissolvePentakill = dynamic(() => import("../holo/approaches").then((m) => m.DissolvePentakill), { ssr: false });
const CinemaCoronation = dynamic(() => import("../holo/crowncine").then((m) => m.CinemaCoronation), { ssr: false });
const CinemaCeremony = dynamic(() => import("../holo/oscars").then((m) => m.CinemaCeremony), { ssr: false });
const CinemaReveal = dynamic(() => import("../holo/poster").then((m) => m.CinemaReveal), { ssr: false });
const CinemaPentakill = dynamic(() => import("../holo/cinema").then((m) => m.CinemaPentakill), { ssr: false });
const CinemaBoard = dynamic(() => import("../holo/strips").then((m) => m.CinemaBoard), { ssr: false });

const webglOk = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

const FALLBACK_NAMES = ["Maaxim", "Kévin", "Lulu Enjoyer", "TopDiff", "LePalouf"];
const FALLBACK_CHAMPS = ["Jinx", "LeeSin", "Lulu", "Garen", "Veigar"];
const KDAS = ["14/2/9", "6/4/12", "1/3/21", "2/11/3", "9/5/7"];

type Show = "" | "penta" | "cine" | "glass" | "gold" | "dust" | "reveal" | "king" | "cere";

const TITLE_OPTS = [{ value: "epique", label: "Épique (Cinzel, or)" }, { value: "trailer", label: "Trailer (fine, argent)" }, { value: "brut", label: "Brut (condensée, blanc)" }, { value: "tech", label: "Tech (actuelle)" }];
const KILL_OPTS = [{ value: "annonces", label: "Double, Triple, Quadra" }, { value: "traits", label: "Traits de lumière" }, { value: "losanges", label: "Losanges (actuels)" }, { value: "aucun", label: "Aucun" }];

const APPROACHES: { k: Show; n: string; title: string; text: string }[] = [
  { k: "cine", n: "A", title: "Plan de cinéma", text: "Le splash art devient une scène en profondeur. La caméra glisse dedans comme dans un trailer, la mise au point passe du décor au champion, puis « PENTAKILL » apparaît en or." },
  { k: "glass", n: "B", title: "Verre qui explose", text: "Chaque kill fissure une vitre fumée. Au cinquième, elle explose au ralenti en centaines d’éclats qui portent le splash art et révèlent le champion derrière." },
  { k: "gold", n: "C", title: "Or liquide", text: "Des coulées d’or en fusion remplissent les lettres de PENTAKILL. Le métal refroidit, puis un reflet de studio glisse sur l’or massif, sous une pluie de braises." },
  { k: "dust", n: "D", title: "Désintégration", text: "Le champion se forme à partir de 100 000 particules, se désintègre de gauche à droite, puis les grains se rassemblent pour écrire PENTAKILL en or." },
];

export default function Labo() {
  const [state, setState] = useState<PublicState>();
  const [soundOn, setSoundOn] = useState(false);
  const [show, setShow] = useState<Show>("");
  const [runs, setRuns] = useState({ reveal: 0, king: 0, board: 0 });
  const [mood, setMood] = useState<CrystalMood>("calm");
  const [who, setWho] = useState("");
  const [champ, setChamp] = useState("Jinx");
  const [gl, setGl] = useState(true);
  const [titleStyle, setTitleStyle] = useState("trailer");
  const [killStyle, setKillStyle] = useState("traits");

  useEffect(() => {
    setGl(webglOk());
    const q = new URLSearchParams(window.location.search);
    if (q.get("titre")) setTitleStyle(q.get("titre")!);
    if (q.get("kills")) setKillStyle(q.get("kills")!);
    fetch("/api/state").then((r) => (r.ok ? r.json() : undefined)).then((s) => s && setState(s)).catch(() => {});
  }, []);

  const v = state?.ddVersion ?? "15.1.1";
  const names = state?.players.length ? state.players.map((p) => p.gameName) : FALLBACK_NAMES;
  const lb = state?.leaderboard ?? [];
  const champOf = (i: number) => lb[i]?.lastChampion ?? FALLBACK_CHAMPS[i % FALLBACK_CHAMPS.length];
  const champName = (id: string) => state?.champList.find((c) => c.id === id)?.name ?? id;
  const player = who || names[0];

  useEffect(() => {
    const i = Math.max(0, names.indexOf(player));
    setChamp(lb[i]?.lastChampion ?? FALLBACK_CHAMPS[i % FALLBACK_CHAMPS.length]);
  }, [player, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const revealPlayers: RevealPlayer[] = useMemo(() => names.slice(0, 5).map((n, i) => ({
    name: n, champ: champOf(i), champName: champName(champOf(i)), kda: KDAS[i % KDAS.length], mvp: i === 0, boulet: i === 3 || (names.length < 4 && i === names.length - 1),
  })), [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const stripRows: StripRow[] = useMemo(() => {
    const base = lb.length ? lb.map((p, i) => ({ id: p.puuid, name: p.name, points: p.points, champ: p.lastChampion ?? FALLBACK_CHAMPS[i % FALLBACK_CHAMPS.length] }))
      : names.map((n, i) => ({ id: n, name: n, points: 42 - i * 5, champ: FALLBACK_CHAMPS[i % FALLBACK_CHAMPS.length] }));
    return base.map((r) => ({ ...r, champName: champName(r.champ) }));
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Simulated syncs: random gains, a big one for someone low in the table.
  const [boardNow, setBoardNow] = useState<StripRow[]>([]);
  useEffect(() => setBoardNow(stripRows), [stripRows]);
  useEffect(() => {
    if (!runs.board) return;
    setBoardNow((rows) => {
      const sorted = [...rows].sort((a, b) => b.points - a.points), low = sorted.slice(2), hero = low[(Math.random() * low.length) | 0] ?? sorted[0];
      return rows.map((r) => ({ ...r, points: r.points + (r.id === hero?.id ? 14 + ((Math.random() * 8) | 0) : (Math.random() * 5) | 0) }));
    });
  }, [runs.board]);

  const trophies = useMemo(() => [
    { label: "MVP du week-end", winner: names[0], champ: champOf(0), votes: "3 votes sur 5" },
    { label: "Plus gros pentakill raté", winner: names[3 % names.length], champ: champOf(3), votes: "4 votes sur 5" },
    { label: "Meilleur vocal", winner: names[names.length - 1], champ: champOf(names.length - 1), votes: "5 votes sur 5, unanimité" },
  ], [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const replay = (k: keyof typeof runs) => setRuns((r) => ({ ...r, [k]: r[k] + 1 }));
  const toggleSound = () => { const on = !soundOn; sound.set(on); setSoundOn(on); if (on) sfx.vote(); };
  const close = () => setShow("");
  const launch = (s: Show, fallbackRun?: keyof typeof runs) => (gl || !fallbackRun ? setShow(s) : replay(fallbackRun));

  return (
    <>
      <ClientBackground />
      <main className="labo">
        <div className="labo-head">
          <div>
            <h1><GoldText text="LABO D'EFFETS" /></h1>
            <p>Les grands moments de l&apos;app en hologrammes 3D, avec vos vrais joueurs et les splash arts de Riot. Lance chaque effet, dis ce qu&apos;il faut retoucher, puis on les branche sur les vraies games.</p>
          </div>
          <button className={`btn ${soundOn ? "" : "ghost"}`} onClick={toggleSound} aria-pressed={soundOn}>{soundOn ? "Son activé" : "Activer le son"}</button>
        </div>

        <section className="labo-sec">
          <header>
            <h2><i>1</i>Cinématique de pentakill</h2>
            <div className="labo-controls">
              <HexSelect label="Joueur" value={player} onChange={setWho} options={names.map((n) => ({ value: n, label: n }))} />
              <HexSelect searchable label="Champion" value={champ} onChange={setChamp}
                options={(state?.champList ?? FALLBACK_CHAMPS.map((c) => ({ id: c, name: c }))).map((c) => ({ value: c.id, label: c.name, img: champIcon(v, c.id) }))} />
              <button className="btn" onClick={() => setShow("penta")}>Lancer</button>
            </div>
          </header>
          <p>Le projecteur hextech s&apos;allume, les 5 kills envoient leur énergie dans le cristal, puis tout explose : onde de choc, éclairs, et le splash art du champion se projette en hologramme 3D. « PENTAKILL » s&apos;écrit en lettres de lumière.</p>
          <button className="labo-preview" onClick={() => setShow("penta")} aria-label="Lancer la cinématique de pentakill">
            <img src={splashArt(champ)} alt="" />
            <GoldText text="PENTAKILL" />
          </button>
        </section>

        <section className="labo-sec labo-new">
          <header>
            <h2><i>★</i>Nouvelles approches</h2>
          </header>
          <p>Quatre styles complètement différents de l&apos;hologramme, sur le même pentakill. Le joueur et le champion sont ceux choisis dans la section 1. Lance-les et dis-moi lequel tu gardes.</p>
          <div className="labo-controls">
            <HexSelect label="Typo du titre (A)" value={titleStyle} onChange={setTitleStyle} options={TITLE_OPTS} />
            <HexSelect label="Kills (A)" value={killStyle} onChange={setKillStyle} options={KILL_OPTS} />
          </div>
          <div className="labo-approaches">
            {APPROACHES.map((x) => (
              <button key={x.k} className="labo-approach" onClick={() => setShow(x.k)} aria-label={`Lancer : ${x.title}`}>
                <span className="labo-approach-img"><img src={splashArt(champ)} alt="" /><b>{x.n}</b></span>
                <strong>{x.title}</strong>
                <span>{x.text}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="labo-sec">
          <header>
            <h2><i>2</i>Écran de fin de game</h2>
            <button className="btn" onClick={() => launch("reveal", "reveal")}>Lancer</button>
          </header>
          {gl ? (
            <>
              <p>Cinq cartes holographiques se projettent une à une avec les loading arts des champions joués. Le MVP s&apos;avance et passe en or, le boulet se dérègle en rouge avec son tampon, puis le gage tombe.</p>
              <button className="labo-preview" onClick={() => setShow("reveal")} aria-label="Lancer l'écran de fin de game">
                <img src={splashArt(champOf(0))} alt="" />
                <GoldText text="VICTOIRE" />
              </button>
            </>
          ) : (
            <GameReveal players={revealPlayers} win gage="fait la vaisselle." run={runs.reveal} />
          )}
        </section>

        <div className="labo-grid">
          <section className="labo-sec">
            <header>
              <h2><i>3</i>Couronnement du roi</h2>
              <button className="btn" onClick={() => launch("king", "king")}>Lancer</button>
            </header>
            {gl ? (
              <>
                <p>Le roi apparaît en hologramme doré, une vraie couronne en or descend du ciel et se pose au-dessus de lui dans une pluie d&apos;éclats.</p>
                <button className="labo-preview" onClick={() => setShow("king")} aria-label="Lancer le couronnement">
                  <img src={splashArt(champOf(0))} alt="" />
                  <GoldText text="ROI" />
                </button>
              </>
            ) : (
              <Coronation name={names[0]} champ={champOf(0)} kda="9.3" ddVersion={v} run={runs.king} />
            )}
          </section>

          <section className="labo-sec">
            <header>
              <h2><i>6</i>Le cristal qui réagit</h2>
              <div className="labo-controls" role="group" aria-label="Ambiance de la villa">
                {([["calm", "Calme"], ["sync", "Synchro"], ["streak", "Victoires"], ["lose", "Défaites"]] as [CrystalMood, string][]).map(([k, l]) => (
                  <button key={k} className={`chip-btn ${mood === k ? "on" : ""}`} onClick={() => setMood(k)}>{l}</button>
                ))}
              </div>
            </header>
            <p>C&apos;est le cristal de l&apos;app, celui du bandeau et du menu. Il suit maintenant l&apos;ambiance de la villa : il s&apos;emballe pendant une synchro, passe à l&apos;or après 2 victoires d&apos;affilée et vire au rouge après 2 défaites.</p>
            <ReactiveCrystal mood={mood} />
          </section>
        </div>

        <section className="labo-sec">
          <header>
            <h2><i>4</i>Cérémonie des trophées</h2>
            <button className="btn" onClick={() => setShow("cere")}>Lancer la cérémonie</button>
          </header>
          <p>Le mode dimanche soir, à projeter sur la télé. Le cristal devient le trophée, les noms défilent en hologramme et ralentissent, puis le gagnant apparaît en or avec son champion, sous une pluie d&apos;éclats d&apos;or. Touche l&apos;écran pour passer au trophée suivant.</p>
          <button className="labo-preview" onClick={() => setShow("cere")} aria-label="Lancer la cérémonie des trophées">
            <img src={splashArt(champOf(0))} alt="" />
            <GoldText text="TROPHÉES" />
          </button>
        </section>

        <section className="labo-sec">
          <header>
            <h2><i>8</i>Classement en bandes cinéma</h2>
            <button className="btn" onClick={() => replay("board")}>Simuler une synchro</button>
          </header>
          <p>Chaque joueur est un plan de cinéma : son champion détouré sort du cadre devant son propre splash flouté. À la synchro, un faisceau de lumière balaie les bandes, les points montent, et celui qui grimpe glisse à sa place avec un trait de lumière dorée.</p>
          <CinemaBoard rows={boardNow} />
        </section>

        <section className="labo-sec">
          <header><h2><i>7</i>Sons et vibrations</h2></header>
          <p>Sons dans l&apos;esprit du client LoL : clics doux et feutrés, cloches de cristal, verrouillage grave qui résonne, montées magiques et accords cuivrés pour les grands moments. Ils accompagnent tous les effets de cette page quand le son est activé. Les vibrations marchent sur Android, l&apos;iPhone ne les autorise pas.</p>
          <div className="labo-controls">
            {([["Clic", "vote"], ["Survol", "tick"], ["Souffle", "whoosh"], ["Coffre", "chest"], ["Draft", "draft"], ["Verrouillage", "impact"], ["Couronne", "crown"], ["Victoire", "fanfare"]] as [string, keyof typeof sfx][]).map(([l, k]) => (
              <button key={k} className="chip-btn" onClick={() => { if (!soundOn) toggleSound(); (sfx[k] as () => void)(); }}>{l}</button>
            ))}
          </div>
        </section>
      </main>

      {show === "penta" && (gl
        ? <HoloPentakill champ={champ} champName={champName(champ)} player={player} onClose={close} />
        : <PentaKill champ={champ} champName={champName(champ)} player={player} onClose={close} />)}
      {show === "cine" && <CinemaPentakill champ={champ} champName={champName(champ)} player={player} titleStyle={titleStyle as "epique"} killStyle={killStyle as "annonces"} onClose={close} />}
      {show === "glass" && <ShatterPentakill champ={champ} champName={champName(champ)} player={player} onClose={close} />}
      {show === "gold" && <GoldPentakill champ={champ} champName={champName(champ)} player={player} onClose={close} />}
      {show === "dust" && <DissolvePentakill champ={champ} champName={champName(champ)} player={player} onClose={close} />}
      {show === "reveal" && <CinemaReveal players={revealPlayers} win gage="fait la vaisselle." onClose={close} />}
      {show === "king" && <CinemaCoronation champ={champOf(0)} name={names[0]} kda="9.3" onClose={close} />}
      {show === "cere" && (gl ? <CinemaCeremony trophies={trophies} names={names} champs={names.map((_, i) => champOf(i))} onClose={close} /> : <Ceremony trophies={trophies} names={names} onClose={close} />)}
    </>
  );
}
