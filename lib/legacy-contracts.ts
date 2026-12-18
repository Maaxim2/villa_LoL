import type { MatchSummary, PartSummary } from "./types";

/** Read-only compatibility for contracts drawn before Bilgewater.
 * No new contract can be drawn or rerolled. */
export const LEGACY_CONTRACT_POINTS = 4;
type Test = (p: PartSummary, m: MatchSummary) => boolean;

const minutes = (m: MatchSummary) => Math.max(1, m.duration / 60);
const teammates = (p: PartSummary, m: MatchSummary) =>
  m.participants.filter((x) => x.teamId === p.teamId);

const CONTRACTS: Record<string, { label: string; test: Test }> = {
  pacifist: {
    label: "Gagner avec au moins une assist et deux fois plus d’assists que de kills",
    test: (p) => p.win && p.assists > 0 && p.assists >= p.kills * 2,
  },
  pinks: { label: "Acheter au moins 4 Pink wards", test: (p) => p.pinks >= 4 },
  clean: {
    label: "Faire 5 kills ou + en mourant 3 fois max",
    test: (p) => p.kills >= 5 && p.deaths <= 3,
  },
  carry: {
    label: "Finir top dégâts de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.damage <= p.damage),
  },
  tank: {
    label: "Finir celui qui a le plus encaissé de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.damageTaken <= p.damageTaken),
  },
  farmer: { label: "Atteindre 7 CS/min", test: (p, m) => p.cs / minutes(m) >= 7 },
  hunter: { label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
  eye: { label: "Score de vision supérieur à 1,5/min", test: (p, m) => p.vision / minutes(m) >= 1.5 },
  multi: { label: "Faire au moins un double kill", test: (p) => p.doubles >= 1 },
  everywhere: { label: "Participer à 65% des kills de l'équipe", test: (p) => p.killParticipation >= 0.65 },
  demolition: { label: "Détruire 2 tours toi-même", test: (p) => p.turrets >= 2 },
  survivor: { label: "Mourir 2 fois maximum", test: (p) => p.deaths <= 2 },
  rich: {
    label: "Finir le plus riche de ton équipe",
    test: (p, m) => teammates(p, m).every((t) => t.gold <= p.gold),
  },
  ccKing: { label: "Infliger 30s de contrôle", test: (p) => p.ccTime >= 30 },
};

/* ------------------------------------------------------------------ */
/* Champion-specific challenges, for players with a fixed pool          */
/* ------------------------------------------------------------------ */


type Def = { key: string; label: string; test: Test };
const topOfTeam = (f: (x: PartSummary) => number): Test => (p, m) => teammates(p, m).every((t) => f(t) <= f(p));

/** Signature challenges (harder, used for the secret contracts of fixed-pool players). */
const SIGNATURE: Record<string, Def[]> = {
  veigar: [
    { key: "cage", label: "La cage ! 25s de contrôle infligé", test: (p) => p.ccTime >= 25 },
    { key: "evil", label: "Top dégâts de la game", test: (p, m) => m.participants.every((t) => t.damage <= p.damage) },
    { key: "stacks", label: "12 kills ou plus", test: (p) => p.kills >= 12 },
    { key: "burst", label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
    { key: "tiny", label: "Gagner en mourant 3 fois max", test: (p) => p.win && p.deaths <= 3 },
    { key: "nuke", label: "30k dégâts aux champions", test: (p) => p.damage >= 30000 },
  ],
  urgot: [
    { key: "exec", label: "Deux solo kills (exécution !)", test: (p) => p.soloKills >= 2 },
    { key: "wall", label: "Encaisser 35k dégâts", test: (p) => p.damageTaken >= 35000 },
    { key: "towers", label: "Détruire 2 tours", test: (p) => p.turrets >= 2 },
    { key: "carry", label: "Top dégâts de ton équipe", test: topOfTeam((x) => x.damage) },
    { key: "reaper", label: "8 kills ou plus", test: (p) => p.kills >= 8 },
    { key: "fear", label: "Infliger 30s de contrôle", test: (p) => p.ccTime >= 30 },
  ],
};
const SIGNATURE_DEFAULT: Def[] = [
  { key: "carry", label: "Top dégâts de ton équipe", test: topOfTeam((x) => x.damage) },
  { key: "solo", label: "Faire un solo kill", test: (p) => p.soloKills >= 1 },
  { key: "kills", label: "10 kills ou plus", test: (p) => p.kills >= 10 },
  { key: "clean", label: "Gagner en mourant 3 fois max", test: (p) => p.win && p.deaths <= 3 },
];
const sigKey = (champ: string, key: string) => `sig:${champ}:${key}`;
const onChamp = (champ: string, d: Def): Def => ({
  key: sigKey(champ, d.key),
  label: `${champ} : ${d.label}`,
  test: (p, m) => p.champion.toLowerCase() === champ.toLowerCase() && d.test(p, m),
});
const signatureOf = (champ: string) => SIGNATURE[champ.toLowerCase()] ?? SIGNATURE_DEFAULT;

function sigDef(key: string): Def | undefined {
  const [, champ, k] = key.split(":");
  const d = signatureOf(champ).find((x) => x.key === k);
  return d && onChamp(champ, d);
}
export const contractDef = (key: string) => (key.startsWith("sig:") ? sigDef(key) : CONTRACTS[key]);
