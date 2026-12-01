"use client";

/** Effects lab: try every big moment of the app with your real players and champions before it goes live. */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { PublicState } from "@/lib/state";
import { HexSelect } from "../controls";
import { ClientBackground } from "../hextech";
import { GoldText, champIcon, sfx, sound, splashArt } from "../fx";
import { Ceremony, Coronation, GameReveal, LiveBoard, PentaKill, ReactiveCrystal, type CrystalMood, type RevealPlayer } from "../fx-scenes";

const webglOk = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };
const HoloPentakill = dynamic(() => import("../holo"), { ssr: false });

const FALLBACK_NAMES = ["Maaxim", "Kévin", "Lulu Enjoyer", "TopDiff", "LePalouf"];
const FALLBACK_CHAMPS = ["Jinx", "LeeSin", "Lulu", "Garen", "Veigar"];
const KDAS = ["14/2/9", "6/4/12", "1/3/21", "2/11/3", "9/5/7"];

export default function Labo() {
  const [state, setState] = useState<PublicState>();
  const [soundOn, setSoundOn] = useState(false);
  const [penta, setPenta] = useState(false);
  const [cere, setCere] = useState(false);
  const [runs, setRuns] = useState({ reveal: 0, king: 0, board: 0 });
  const [mood, setMood] = useState<CrystalMood>("calm");
  const [who, setWho] = useState("");
  const [champ, setChamp] = useState("Jinx");

  useEffect(() => {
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

  const boardRows = useMemo(() => {
    const base = lb.length ? lb : names.map((n, i) => ({ puuid: n, name: n, points: 42 - i * 5, profileIcon: undefined as number | undefined, lastChampion: FALLBACK_CHAMPS[i] }));
    return base.map((p, i) => ({
      id: p.puuid, name: p.name, points: lb.length ? p.points : 42 - i * 5,
      img: p.profileIcon != null ? `https://ddragon.leagueoflegends.com/cdn/${v}/img/profileicon/${p.profileIcon}.png` : p.lastChampion ? champIcon(v, p.lastChampion) : undefined,
    }));
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const trophies = useMemo(() => [
    { label: "MVP du week-end", winner: names[0], champ: champOf(0), votes: "3 votes sur 5" },
    { label: "Plus gros pentakill raté", winner: names[3 % names.length], champ: champOf(3), votes: "4 votes sur 5" },
    { label: "Meilleur vocal", winner: names[names.length - 1], champ: champOf(names.length - 1), votes: "5 votes sur 5, unanimité" },
  ], [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const replay = (k: keyof typeof runs) => setRuns((r) => ({ ...r, [k]: r[k] + 1 }));
  const toggleSound = () => { const on = !soundOn; sound.set(on); setSoundOn(on); if (on) sfx.vote(); };

  return (
    <>
      <ClientBackground />
      <main className="labo">
        <div className="labo-head">
          <div>
            <h1><GoldText text="LABO D'EFFETS" /></h1>
            <p>Les grands moments de l&apos;app, avec vos vrais joueurs et les splash arts de Riot. Lance chaque effet, dis ce qu&apos;il faut retoucher, puis on les branche sur les vraies games.</p>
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
              <button className="btn" onClick={() => setPenta(true)}>Lancer</button>
            </div>
          </header>
          <p>Le cristal se charge pendant que les 5 kills s&apos;allument, puis explose : onde de choc, flash, aberration chromatique, et le splash art du champion joué se déchire à travers l&apos;écran. « PENTAKILL » tombe en or forgé, avec des braises qui montent.</p>
          <button className="labo-preview" onClick={() => setPenta(true)} aria-label="Lancer la cinématique de pentakill">
            <img src={splashArt(champ)} alt="" />
            <GoldText text="PENTAKILL" />
          </button>
        </section>

        <section className="labo-sec">
          <header>
            <h2><i>2</i>Écran de fin de game</h2>
            <button className="btn" onClick={() => replay("reveal")}>Lancer</button>
          </header>
          <GameReveal players={revealPlayers} win gage="fait la vaisselle." run={runs.reveal} />
        </section>

        <div className="labo-grid">
          <section className="labo-sec">
            <header>
              <h2><i>3</i>Couronnement du roi</h2>
              <button className="btn" onClick={() => replay("king")}>Lancer</button>
            </header>
            <Coronation name={names[0]} champ={champOf(0)} kda="9.3" ddVersion={v} run={runs.king} />
          </section>

          <section className="labo-sec">
            <header>
              <h2><i>6</i>Le cristal qui réagit</h2>
              <div className="labo-controls" role="group" aria-label="État du cristal">
                {([["calm", "Calme"], ["sync", "Synchro"], ["streak", "Victoires"], ["lose", "Défaites"]] as [CrystalMood, string][]).map(([k, l]) => (
                  <button key={k} className={`chip-btn ${mood === k ? "on" : ""}`} onClick={() => setMood(k)}>{l}</button>
                ))}
              </div>
            </header>
            <ReactiveCrystal mood={mood} />
          </section>
        </div>

        <section className="labo-sec">
          <header>
            <h2><i>4</i>Cérémonie des trophées</h2>
            <button className="btn" onClick={() => setCere(true)}>Lancer la cérémonie</button>
          </header>
          <p>Le mode dimanche soir, à projeter sur la télé. Le cristal devient le trophée, les noms défilent sur un rouleau qui ralentit, compte à rebours, puis le gagnant apparaît en or devant le splash art de son champion, sous une pluie d&apos;éclats hextech.</p>
          <button className="labo-preview" onClick={() => setCere(true)} aria-label="Lancer la cérémonie des trophées">
            <img src={splashArt(champOf(0))} alt="" />
            <GoldText text="TROPHÉES" />
          </button>
        </section>

        <div className="labo-grid">
          <section className="labo-sec">
            <header>
              <h2><i>8</i>Classement animé</h2>
              <button className="btn" onClick={() => replay("board")}>Simuler une synchro</button>
            </header>
            <LiveBoard rows={boardRows} run={runs.board} key={boardRows.map((r) => r.id).join()} />
          </section>

          <section className="labo-sec">
            <header><h2><i>7</i>Sons et vibrations</h2></header>
            <p>Sons hextech synthétisés avec un écho de salle. Ils accompagnent tous les effets de cette page quand le son est activé. Les vibrations marchent sur Android, l&apos;iPhone ne les autorise pas.</p>
            <div className="labo-controls">
              {([["Coffre", "chest"], ["Draft", "draft"], ["Vote", "vote"], ["Couronne", "crown"], ["Impact", "impact"], ["Fanfare", "fanfare"]] as [string, keyof typeof sfx][]).map(([l, k]) => (
                <button key={k} className="chip-btn" onClick={() => { if (!soundOn) toggleSound(); (sfx[k] as () => void)(); }}>{l}</button>
              ))}
            </div>
          </section>
        </div>
      </main>

      {penta && (webglOk() ? <HoloPentakill champ={champ} champName={champName(champ)} player={player} onClose={() => setPenta(false)} /> : <PentaKill champ={champ} champName={champName(champ)} player={player} onClose={() => setPenta(false)} />)}
      {cere && <Ceremony trophies={trophies} names={names} onClose={() => setCere(false)} />}
    </>
  );
}
