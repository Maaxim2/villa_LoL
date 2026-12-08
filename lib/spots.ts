import { ACTIVITIES } from "./challenges";
import { ENCOUNTER_XP, MAP_SPOTS, spotChampion } from "./collection";
import { eloGain } from "./elo";
import type { State } from "./types";

/** Map places as shown to players: what each one does, with the champion met when it is one. */
export function mapSpotsView(state: Pick<State, "config">) {
  return MAP_SPOTS.map((sp) => {
    if (sp.kind === "champion") {
      const champ = spotChampion(state, sp);
      return {
        id: sp.id, elo: sp.elo, region: sp.region, kind: sp.kind, name: sp.name, champ,
        text: `Tu croises ${champ}. Ta game suivante, quel que soit ton champion, tu dois finir avec le stuff le plus joué de ${champ} (+${eloGain(ENCOUNTER_XP)} Elo s'il est respecté).`,
      };
    }
    const a = ACTIVITIES[sp.mode];
    return {
      id: sp.id, elo: sp.elo, region: sp.region, kind: sp.kind, name: sp.name, mode: sp.mode, modeLabel: a.label,
      text: `La game suivante se joue en ${a.label.toLowerCase()} pour toute la villa. ${a.hint}`,
    };
  });
}
export type SpotView = ReturnType<typeof mapSpotsView>[number];
