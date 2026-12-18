import { ddArgs } from "./ddragon";
import { defaultState, loadArchive, publicView, saveState, weekendOf } from "./state";
import type { Player, State } from "./types";

export class WeekendInputError extends Error {}

export function weekendName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 48) throw new WeekendInputError("Choisis un nom de week-end de 1 à 48 caractères.");
  return name;
}

export function setWeekendStart(state: State, time: unknown) {
  if (typeof time !== "number" || !Number.isSafeInteger(time) || time <= 0 || !Number.isFinite(new Date(time).getTime()))
    throw new WeekendInputError("Date de début invalide.");
  if (time < (state.config.previousClosedAt ?? 0))
    throw new WeekendInputError("La date de début doit suivre la dernière clôture.");
  if (state.matches.some(m => m.start < time))
    throw new WeekendInputError("Des parties ont déjà été enregistrées avant cette date. Utilise « Repartir à zéro » pour ouvrir un nouveau week-end.");
  state.config.startTime = time;
}

/** Copy registration settings only. New gameplay fields must never carry over by default. */
type Registration = Pick<Player, "puuid" | "gameName" | "tagLine" | "profileIcon" | "alts" | "pool" | "starterPreference" | "birthday">;
function registration({ puuid, gameName, tagLine, profileIcon, alts, pool, starterPreference, birthday }: Registration): Player {
  return {
    puuid, gameName, tagLine, profileIcon, starterPreference,
    alts: alts?.length ? alts.map(a => ({ ...a })) : undefined,
    pool: pool?.length ? [...pool] : undefined,
    birthday: birthday || undefined,
  };
}

/** Closing leaves only the registrations and server settings in the villa.
 * The frozen public snapshot is the sole copy of the results, even before a restart. */
export async function changeWeekend(state: State, next?: { name?: unknown; rosterId?: number }): Promise<State> {
  const current = weekendOf(state);
  const id = current.id + 1;
  const name = weekendName(next?.name ?? `Week-end ${id}`);
  const roster = next?.rosterId === undefined ? state : await loadArchive(state, next.rosterId);
  if (!roster) throw new WeekendInputError("Groupe de joueurs introuvable.");
  const now = Math.max(Date.now(), current.closedAt ?? 0);
  const closedAt = current.closedAt ?? now;
  const closed = { ...current, closedAt };
  const updated: State = {
    ...defaultState(),
    config: next ? { ...state.config, startTime: now, previousClosedAt: closedAt } : state.config,
    weekend: next ? { id, name } : closed,
    archives: state.archives ?? [],
    players: roster.players.map(registration),
  };
  if (current.closedAt) {
    await saveState(updated);
  } else {
    // Freeze results and game rules without a viewer's private contract, live rolls or Riot key.
    const archive = publicView({ ...state, weekend: closed, archives: [], lastSyncError: undefined }, undefined, ...await ddArgs());
    const entry = { ...closed, startTime: state.config.startTime, games: state.matches.length, players: state.players.length };
    updated.archives = [entry, ...(state.archives ?? [])];
    await saveState(updated, { archive });
  }
  return updated;
}

export async function deleteArchive(state: State, id: number, confirmedClosedAt: number): Promise<State> {
  const archives = state.archives ?? [];
  const entry = archives.find(a => a.id === id);
  if (!entry || entry.closedAt !== confirmedClosedAt) throw new WeekendInputError("Vérifie le week-end archivé à supprimer.");
  const updated = { ...state, archives: archives.filter(a => a.id !== id) };
  if (updated.weekend?.id === id) {
    if (!updated.weekend.closedAt) throw new WeekendInputError("Le week-end en cours ne peut pas être supprimé.");
    // Keep the sequence and time boundary, never the deleted name or results.
    updated.weekend = { id, name: "Aucun week-end en cours", closedAt: entry.closedAt };
    updated.config = { ...updated.config, startTime: entry.closedAt };
  }
  await saveState(updated, { deleteId: id });
  return updated;
}
