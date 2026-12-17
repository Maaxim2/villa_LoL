import { eloOf } from "./elo";
import type { State } from "./types";

/**
 * Weekend trophies, awarded from what happened in the games (no votes): each one goes to the
 * player with the best figure, ties broken by Elo.
 */
type Fact = (s: State, puuid: string) => number;
const games = (s: State, puuid: string) =>
  [...s.matches].sort((a, b) => a.start - b.start).flatMap((m) => m.tracked.filter((t) => t.puuid === puuid && t.counted !== false));
const sum = (f: (t: State["matches"][number]["tracked"][number]) => number): Fact => (s, id) => games(s, id).reduce((n, t) => n + f(t), 0);

export const TROPHIES: { key: string; label: string; hint: string; unit: [string, string]; fact: Fact }[] = [
  { key: "mvp", label: "MVP du week-end", hint: "Le plus de MVP", unit: ["MVP", "MVP"], fact: (s, id) => s.matches.filter((m) => m.mvp === id && m.tracked.some((t) => t.puuid === id && t.counted !== false)).length },
  { key: "butcher", label: "Boucher de la Faille", hint: "Le plus de kills", unit: ["kill", "kills"], fact: sum((t) => t.k) },
  { key: "angel", label: "Ange gardien", hint: "Le plus d'assists", unit: ["assist", "assists"], fact: sum((t) => t.a) },
  {
    key: "streak", label: "Inarrêtable", hint: "La plus longue série de victoires", unit: ["victoire d'affilée", "victoires d'affilée"],
    fact: (s, id) => { let best = 0, cur = 0; for (const t of games(s, id)) { cur = t.win ? cur + 1 : 0; best = Math.max(best, cur); } return best; },
  },
  { key: "penta", label: "Chasseur de pentas", hint: "Le plus de pentakills", unit: ["pentakill", "pentakills"], fact: sum((t) => t.pentas ?? 0) },
  { key: "collector", label: "Grand collectionneur", hint: "Le plus de cartes de champion", unit: ["carte", "cartes"], fact: (s, id) => { const c = s.players.find((p) => p.puuid === id)?.collection; return (c?.cards.length ?? 0) + (c?.gifts?.length ?? 0); } },
  { key: "chameleon", label: "Caméléon", hint: "Le plus de champions différents joués", unit: ["champion", "champions"], fact: (s, id) => new Set(games(s, id).map((t) => t.champion.toLowerCase())).size },
  { key: "explorer", label: "Explorateur", hint: "Le plus de secrets et de trésors 3D trouvés", unit: ["secret", "secrets"], fact: (s, id) => {
    const c = s.players.find((p) => p.puuid === id)?.collection;
    return (c?.eggs?.length ?? 0) + (c?.treasures?.length ?? 0);
  } },
  { key: "feeder", label: "Roi du feed", hint: "Le plus de morts", unit: ["mort", "morts"], fact: sum((t) => t.d) },
  { key: "boulet", label: "Boulet d'or", hint: "Le plus souvent boulet de la game", unit: ["fois boulet", "fois boulet"], fact: (s, id) => s.matches.filter((m) => m.boulet === id && m.tracked.some((t) => t.puuid === id && t.counted !== false)).length },
];

export function trophiesView(s: State) {
  const elo = (id: string) => eloOf(s.players.find((p) => p.puuid === id)?.collection?.xp);
  return TROPHIES.map((t) => {
    const scores = s.players.map((p) => ({ puuid: p.puuid, value: t.fact(s, p.puuid) })).sort((a, b) => b.value - a.value || elo(b.puuid) - elo(a.puuid));
    const best = scores[0]?.value ?? 0;
    const text = (v: number) => `${v} ${t.unit[v > 1 ? 1 : 0]}`;
    return {
      key: t.key,
      label: t.label,
      hint: t.hint,
      /** Holder (best figure, then best Elo); none while nobody has scored. */
      winner: best > 0 ? scores[0].puuid : undefined,
      value: best,
      text: best > 0 ? text(best) : undefined,
      /** Everyone's figure, best first, for the detail. */
      ranking: scores.map((x) => ({ ...x, text: text(x.value) })),
    };
  });
}
