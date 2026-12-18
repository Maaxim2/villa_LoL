import type { MatchSummary, Regional } from "./types";

export class RiotError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function riot<T>(regional: Regional, path: string, key: string): Promise<T> {
  const res = await fetch(`https://${regional}.api.riotgames.com${path}`, {
    headers: { "X-Riot-Token": key },
    cache: "no-store",
  });
  if (!res.ok) {
    const msg =
      res.status === 401 || res.status === 403
        ? "Clé Riot invalide ou expirée (régénère-la sur developer.riotgames.com)"
        : res.status === 404
          ? "Introuvable chez Riot"
          : res.status === 429
            ? "Trop de requêtes Riot, réessaie dans 2 minutes"
            : `Erreur Riot ${res.status}`;
    throw new RiotError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export function getAccount(regional: Regional, gameName: string, tagLine: string, key: string) {
  return riot<{ puuid: string; gameName: string; tagLine: string }>(
    // Riot recommends europe/americas/asia for account-v1; sea is not served.
    regional === "sea" ? "asia" : regional,
    `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    key,
  );
}

export function getMatchIds(regional: Regional, puuid: string, startTimeMs: number, key: string) {
  const start = Math.floor(startTimeMs / 1000);
  return riot<string[]>(regional, `/lol/match/v5/matches/by-puuid/${puuid}/ids?startTime=${start}&count=30`, key);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function summarize(raw: any): MatchSummary {
  const info = raw.info;
  return {
    id: raw.metadata.matchId,
    start: info.gameStartTimestamp ?? info.gameCreation,
    duration: info.gameEndTimestamp ? info.gameDuration : Math.round(info.gameDuration / 1000),
    queueId: info.queueId,
    mode: info.gameMode,
    participants: info.participants.map((p: any) => ({
      puuid: p.puuid,
      profileIcon: p.profileIcon,
      name: p.riotIdGameName ?? p.summonerName ?? "",
      champion: p.championName,
      teamId: p.teamId,
      win: !!p.win,
      kills: p.kills ?? 0,
      deaths: p.deaths ?? 0,
      assists: p.assists ?? 0,
      cs: (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0),
      gold: p.goldEarned ?? 0,
      damage: p.totalDamageDealtToChampions ?? 0,
      damageTaken: p.totalDamageTaken ?? 0,
      heal: p.totalHealsOnTeammates ?? 0,
      vision: p.visionScore ?? 0,
      wardsKilled: p.wardsKilled ?? 0,
      pinks: p.visionWardsBoughtInGame ?? 0,
      firstBlood: !!p.firstBloodKill,
      doubles: p.doubleKills ?? 0,
      triples: p.tripleKills ?? 0,
      quadras: p.quadraKills ?? 0,
      pentas: p.pentaKills ?? 0,
      turrets: p.turretKills ?? 0,
      dragons: p.dragonKills ?? 0,
      barons: p.baronKills ?? 0,
      ccTime: p.timeCCingOthers ?? 0,
      soloKills: p.challenges?.soloKills ?? 0,
      steals: p.challenges?.epicMonsterSteals ?? 0,
      killParticipation: p.challenges?.killParticipation ?? 0,
      position: p.teamPosition ?? "",
      items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].filter((x: unknown) => typeof x === "number" && x > 0),
      keystone: p.perks?.styles?.[0]?.selections?.[0]?.perk ?? undefined,
    })),
    teams: info.teams.map((t: any) => ({
      teamId: t.teamId,
      win: !!t.win,
      barons: t.objectives?.baron?.kills ?? 0,
      dragons: t.objectives?.dragon?.kills ?? 0,
      kills: t.objectives?.champion?.kills ?? 0,
    })),
  };
}

export async function getMatch(regional: Regional, id: string, key: string) {
  return summarize(await riot<any>(regional, `/lol/match/v5/matches/${id}`, key));
}

/** A champion kill, from the match timeline. */
export interface KillEvent {
  t: number;
  killer?: string;
  victim: string;
  assisters: string[];
}

/** Champion kills of a game in order, with puuids (used for captures). */
export function summarizeKills(raw: any): KillEvent[] {
  const puuids: string[] = raw.metadata?.participants ?? [];
  const who = (pid?: number) => (pid && pid > 0 ? puuids[pid - 1] : undefined);
  const out: KillEvent[] = [];
  for (const f of raw.info?.frames ?? []) {
    for (const e of f.events ?? []) {
      if (e.type !== "CHAMPION_KILL") continue;
      const victim = who(e.victimId);
      if (!victim) continue;
      out.push({ t: e.timestamp ?? 0, killer: who(e.killerId), victim, assisters: (e.assistingParticipantIds ?? []).map(who).filter(Boolean) });
    }
  }
  return out;
}

export async function getKills(regional: Regional, id: string, key: string) {
  const timeline = await riot<any>(regional, `/lol/match/v5/matches/${id}/timeline`, key);
  if (!timeline?.info?.frames?.length || !timeline?.metadata?.participants?.length)
    throw new Error("Journal des éliminations absent");
  return summarizeKills(timeline);
}

const PLATFORM: Record<Regional, string> = { europe: "euw1", americas: "na1", asia: "kr", sea: "oc1" };

/** Summoner profile icon id. `platform` comes from a match id prefix (e.g. EUW1_123 -> euw1). */
export async function getProfileIcon(regional: Regional, puuid: string, key: string, platform?: string): Promise<number | undefined> {
  const host = (platform ?? PLATFORM[regional]).toLowerCase();
  const res = await fetch(`https://${host}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${puuid}`, {
    headers: { "X-Riot-Token": key },
    cache: "no-store",
  });
  if (!res.ok) return undefined;
  const j = (await res.json()) as { profileIconId?: number };
  return j.profileIconId;
}
