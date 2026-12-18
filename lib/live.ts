import { ROLES, THEMES } from "./challenges";
import { contractDef } from "./legacy-contracts";
import { matchHeist, weakestPair, type HeistResult } from "./heist";
import { CAPTURE, cardOf, captureMods, captureOdds, champKey, matchPlans, goalResults, isPoolPlayer, REGION_BONUS, streakOf, type Involvement } from "./collection";
import { REGION_NAMES } from "./regions";
import type { CardBuild, MatchSummary, PartSummary, Player, State } from "./types";

/**
 * Live games, read on each PC from the official League "Live Client Data" API
 * (https://127.0.0.1:2999/liveclientdata/allgamedata) by the Villa overlay.
 * Everything here is provisional: points, chests and challenges are only granted by « Synchro ».
 */

interface LiveIdentity {
  riotId?: string;
  riotIdGameName?: string;
  riotIdTagLine?: string;
  summonerName?: string;
}

export interface LivePlayer extends LiveIdentity {
  championName: string;
  /** e.g. "game_character_displayname_MonkeyKing" */
  rawChampionName?: string;
  team: "ORDER" | "CHAOS" | string;
  position?: string;
  level?: number;
  isDead?: boolean;
  scores: { kills: number; deaths: number; assists: number; creepScore: number; wardScore: number };
}

export interface LiveEvent {
  EventName: string;
  EventTime: number;
  KillerName?: string;
  VictimName?: string;
  Assisters?: string[];
  KillStreak?: number;
  Recipient?: string;
  Stolen?: string | boolean;
}

export interface LiveData {
  activePlayer?: LiveIdentity & { level?: number; currentGold?: number };
  allPlayers?: LivePlayer[];
  events?: { Events?: LiveEvent[] };
  gameData?: { gameMode?: string; gameTime?: number; mapName?: string };
}

export type QuestStatus = "done" | "open" | "synchro";
export interface Quest {
  kind: "roulette" | "contrat" | "theme" | "impose" | "draft" | "heist" | "encounter";
  label: string;
  status: QuestStatus;
  detail?: string;
}

export interface LiveView {
  at: number;
  puuid: string;
  name: string;
  champion: string;
  gameTime: number;
  stats: { k: number; d: number; a: number; cs: number; csMin: number; kp: number; vision: number };
  quests: Quest[];
  heist?: HeistResult & { createdAt: number };
  /** Collection: does this game count, capture odds, the card being played. */
  collection?: {
    counts: boolean;
    kill: number;
    assist: number;
    pityLeft: number;
    max: number;
    gift: boolean;
    /** What changes the odds right now: region, kill streak, map events. */
    bonus?: string[];
    card?: { tier: number; builds: CardBuild[] };
    loanBuild?: CardBuild;
    imposedBuild?: CardBuild;
    encounter?: CardBuild;
    goals?: { label: string; value: number | string; ok: boolean | null }[];
  };
  /** `aimed` = the champion killed, when another one came (wild capture, or one already owned). */
  captures?: { champ: string; kind: "kill" | "assist"; fresh?: boolean; aimed?: string; why?: "wild" | "dup" }[];
  ddVersion?: string;
}

const norm = (s?: string) => (s ?? "").split("#")[0].trim().toLowerCase();
const idsOf = (p: LiveIdentity) =>
  new Set([norm(p.riotId), norm(p.riotIdGameName), norm(p.summonerName)].filter(Boolean));

function fullId(p: LiveIdentity) {
  const full = p.riotId?.includes("#") ? p.riotId :
    p.riotIdGameName && p.riotIdTagLine ? `${p.riotIdGameName}#${p.riotIdTagLine}` : undefined;
  return full?.trim().toLowerCase();
}

/** Live Client events may use an untagged name. Never attribute a shared
 * elimination or a capture to the first of two players with that name. */
function liveNames(data: LiveData) {
  const names = new Map<string, LivePlayer | undefined>();
  for (const player of data.allPlayers ?? []) {
    const ids = idsOf(player);
    const full = fullId(player);
    if (full) ids.add(full);
    for (const id of ids) names.set(id, names.has(id) ? undefined : player);
  }
  const byName = (name?: string) => {
    const id = name?.trim().toLowerCase();
    if (!id) return;
    if (names.has(id)) return names.get(id);
    const untagged = names.get(norm(id));
    return untagged && !fullId(untagged) ? untagged : undefined;
  };
  const active = data.activePlayer ?? {};
  const full = fullId(active);
  const candidates = new Set([...idsOf(active)].map(byName).filter(Boolean));
  const self = full ? byName(full) : candidates.size === 1 ? [...candidates][0] : undefined;
  return { self, byName, isMe: (name?: string) => !!self && byName(name) === self };
}

/** Fields the live API does not give: tests that depend on them wait for the Synchro. */
const UNKNOWN_LOW: Partial<PartSummary> = { win: false, damage: 0, damageTaken: 0, heal: 0, ccTime: 0, gold: 0, pinks: 0, wardsKilled: 0 };
const UNKNOWN_HIGH: Partial<PartSummary> = { win: true, damage: 1e6, damageTaken: 1e6, heal: 1e6, ccTime: 1e4, gold: 1e6, pinks: 99, wardsKilled: 99 };

/** Builds a match summary from live data, as far as the live API allows. */
export function liveMatch(data: LiveData, me: string, ids: string[] = [], received = Date.now()): { p: PartSummary; m: MatchSummary } | undefined {
  const players = data.allPlayers ?? [];
  const { self, isMe } = liveNames(data);
  if (!self) return undefined;
  const events = data.events?.Events ?? [];
  const mineEv = (name: string) => events.filter((e) => e.EventName === name && isMe(e.KillerName));
  const multi = (n: number) => events.filter((e) => e.EventName === "Multikill" && isMe(e.KillerName) && e.KillStreak === n).length;
  const teamOf = (t: string) => (t === "CHAOS" ? 200 : 100);
  const teamKills = players.filter((x) => x.team === self.team).reduce((s, x) => s + x.scores.kills, 0);
  const duration = Math.max(1, Math.round(data.gameData?.gameTime ?? 0));

  const part = (x: LivePlayer, own: boolean): PartSummary => ({
    puuid: own ? me : `live:${norm(x.riotId ?? x.summonerName)}`,
    name: x.riotIdGameName ?? x.summonerName ?? "",
    // The live API gives the client's display name ("Maître Yi", "Kai'Sa"): use the Data Dragon id.
    champion: liveChampId(x, ids),
    teamId: teamOf(x.team),
    win: false,
    kills: x.scores.kills,
    deaths: x.scores.deaths,
    assists: x.scores.assists,
    cs: x.scores.creepScore,
    gold: 0,
    damage: 0,
    damageTaken: 0,
    heal: 0,
    vision: Math.round(x.scores.wardScore),
    wardsKilled: 0,
    pinks: 0,
    firstBlood: own && events.some((e) => e.EventName === "FirstBlood" && isMe(e.Recipient)),
    doubles: own ? multi(2) : 0,
    triples: own ? multi(3) : 0,
    quadras: own ? multi(4) : 0,
    pentas: own ? multi(5) : 0,
    turrets: own ? mineEv("TurretKilled").length : 0,
    dragons: own ? mineEv("DragonKill").length : 0,
    barons: own ? mineEv("BaronKill").length : 0,
    ccTime: 0,
    soloKills: own ? mineEv("ChampionKill").filter((e) => !e.Assisters?.length).length : 0,
    steals: own ? events.filter((e) => /Kill$/.test(e.EventName) && e.EventName !== "ChampionKill" && isMe(e.KillerName) && String(e.Stolen) === "True").length : 0,
    killParticipation: teamKills ? (x.scores.kills + x.scores.assists) / teamKills : 0,
    position: x.position ?? "",
  });
  const p = part(self, true);
  const m: MatchSummary = {
    id: "live",
    start: received - duration * 1000,
    duration,
    queueId: 0,
    mode: data.gameData?.gameMode ?? "CLASSIC",
    participants: players.map((x) => (x === self ? p : part(x, false))),
    teams: [100, 200].map((t) => ({ teamId: t, win: false, barons: 0, dragons: 0, kills: players.filter((x) => teamOf(x.team) === t).reduce((s, x) => s + x.scores.kills, 0) })),
  };
  return { p, m };
}

/** Runs a post-game test on live data: done, still open, or only knowable after the game. */
export function liveStatus(test: (p: PartSummary, m: MatchSummary) => boolean, p: PartSummary, m: MatchSummary): QuestStatus {
  const withFields = (f: Partial<PartSummary>) => {
    const q = { ...p, ...f };
    return test(q, { ...m, participants: m.participants.map((x) => (x.puuid === p.puuid ? q : x)) });
  };
  const low = withFields(UNKNOWN_LOW);
  const high = withFields(UNKNOWN_HIGH);
  if (low && high) return "done";
  if (low !== high) return "synchro";
  return "open";
}

/** Match exact Riot IDs first. A name without its tag is usable only if
 * unambiguous. Both the main account and linked accounts share a Villa ID. */
function liveRoster(state: State, data: LiveData, m: MatchSummary, self: PartSummary) {
  const roster = state.players.flatMap(p => [p, ...p.alts ?? []].map(acc => ({
    id: p.puuid, full: `${acc.gameName}#${acc.tagLine}`.toLowerCase(), name: norm(acc.gameName),
  })));
  const players = data.allPlayers ?? [];
  const { byName } = liveNames(data);
  const identities = new Map<LivePlayer, string>();
  players.forEach((player, index) => {
    const part = m.participants[index];
    const full = fullId(player);
    if (part !== self) {
      const match = roster.filter(x => full ? x.full === full : byName(x.name) === player);
      part.puuid = match.length === 1 ? match[0].id : `live:${index}`;
    }
    identities.set(player, part.puuid);
  });
  const who = (name?: string) => {
    const player = byName(name);
    return player && identities.get(player);
  };
  const tracked = m.participants.filter(p => state.players.some(q => q.puuid === p.puuid));
  const kills = data.events?.Events?.flatMap(e => {
    if (e.EventName !== "ChampionKill") return [];
    const victim = who(e.VictimName);
    if (!victim) return [];
    return [{ t: Math.round(e.EventTime * 1000), victim, killer: who(e.KillerName),
      assisters: (e.Assisters ?? []).map(who).filter((id): id is string => !!id) }];
  });
  return { tracked, kills };
}

/** The overlay's view: your running challenges checked against the live game. */
export function liveView(state: State, pl: Player, data: LiveData, ids: string[] = [], received = Date.now()): LiveView | undefined {
  const lm = liveMatch(data, pl.puuid, ids, received);
  if (!lm) return undefined;
  const { p, m } = lm;
  const quests: Quest[] = [];

  const { tracked, kills } = liveRoster(state, data, m, p);
  const { plans, counts, grouped } = matchPlans(state, tracked, m.start);
  const plan = plans.get(pl.puuid)!;
  const name = (id: string) => state.players.find(q => q.puuid === id)?.gameName ?? "?";
  const played = (champ: string) => champKey(p.champion) === champKey(champ);
  let heist: LiveView["heist"];
  if (plan.chest) {
    const { key, role } = plan.chest;
    const detail = role ? `Poste bonus · ${ROLES[role]} (+1 relance)` : "Victoire = bonus";
    quests.push({ kind: "roulette", label: `Jouer ${key}`, status: played(key) ? "done" : "open", detail: played(key) ? detail : "Pas le bon champion" });
  }
  if (pl.contract && pl.contract.createdAt <= m.start) {
    const c = contractDef(pl.contract.key);
    if (c) quests.push({ kind: "contrat", label: c.label, status: liveStatus(c.test, p, m) });
  }
  if (plan.group?.key === "heist") {
    const validTeam = grouped && tracked.every(q => counts(q.puuid));
    const progress = validTeam && matchHeist(m, tracked, kills, true);
    let detail = validTeam ? "En attente du journal" : "En attente de 2 à 5 alliés éligibles";
    if (progress) {
      heist = { ...progress, createdAt: plan.group.createdAt };
      const pair = weakestPair(progress);
      detail = `${name(pair.a)} + ${name(pair.b)} · ${pair.count}/${progress.target} · +${progress.elo} Elo provisoires`;
    }
    quests.push({ kind: "heist", label: "Casse de Bilgewater", status: heist?.elo === 10 ? "done" : "open", detail });
  } else if (plan.group?.key === "theme" && state.theme) {
    const label = THEMES[state.theme.key]?.label + (state.theme.group ? ` · ${state.theme.group}` : "");
    quests.push({ kind: "theme", label, status: "synchro", detail: !grouped ? "En attente du groupe" : plan.champ ? `Prêt · ${plan.champ}` : isPoolPlayer(pl) ? "Joue ton pool" : undefined });
  } else if (plan.group?.key === "draft") {
    const pick = Object.entries(state.draft!.picks).find(([, x]) => x.by === pl.puuid && x.at != null && x.at <= m.start);
    if (plan.draft?.champ) {
      quests.push({ kind: "draft", label: `Jouer ${plan.draft.champ}`, status: played(plan.draft.champ) ? "done" : "open", detail: `Choix de ${name(plan.draft.by)}` });
    } else if (pick && isPoolPlayer(pl)) {
      quests.push({ kind: "draft", label: "Joue ton pool", status: "synchro", detail: `${name(pick[0])} doit jouer ${pick[1].champ} avec toi` });
    } else {
      quests.push({ kind: "draft", label: "Draft inversée", status: "synchro", detail: grouped ? "Aucun choix pour cette partie" : "En attente du groupe" });
    }
  }
  for (const x of [plan.order, plan.encounter]) {
    if (!x) continue;
    const what = [x.champ, x.role && (ROLES[x.role] ?? x.role)].filter(Boolean).join(" ");
    const ok = (!x.champ || played(x.champ)) && (!x.role || p.position === x.role);
    const map = x.reason === "map";
    quests.push({ kind: map ? "encounter" : "impose", label: map ? `Stuff de ${x.from?.split(",")[0] ?? "la rencontre"}` : `${what} (imposé par ${name(x.by)})`,
      status: x.build ? "synchro" : ok ? "done" : "open", detail: map ? "+20 Elo facultatifs · meilleur gain conservé" : x.build ? "Stuff vérifié à la synchro" : undefined });
  }
  const min = m.duration / 60;
  let collection: LiveView["collection"];
  if (state.collectionOn) {
    const card = cardOf(pl, p.champion);
    const mods = captureMods(pl, m.start);
    // Current kill streak: the next kill extends it.
    const streak = liveStreak(data);
    const st = streakOf(streak);
    const bonus: string[] = [];
    if (mods.region) bonus.push(`Champions de ${REGION_NAMES[mods.region]} : chances ×${REGION_BONUS}`);
    if (st) bonus.push(`${st.label} (${streak} kills) : kills ×${String(st.mult).replace(".", ",")}`);
    if (mods.odds != null && mods.odds !== 1) bonus.push(`Pool fixe : chances ×${String(mods.odds).replace(".", ",")}`);
    if (mods.max != null) bonus.push(`${mods.max} capture${mods.max > 1 ? "s" : ""} max par game`);
    collection = {
      counts: counts(pl.puuid),
      kill: captureOdds({ kind: "kill", victim: "", streak: streak + 1 }, { odds: mods.odds }),
      assist: captureOdds({ kind: "assist", victim: "" }, { odds: mods.odds }),
      bonus,
      max: mods.max ?? CAPTURE.perGame,
      gift: isPoolPlayer(pl),
      pityLeft: Math.max(1, CAPTURE.pity - (pl.collection?.pity ?? 0)),
      card: card && { tier: card.tier, builds: card.builds },
      loanBuild: plan.champ && played(plan.champ) ? plan.loanBuild : undefined,
      imposedBuild: plan.order?.build,
      encounter: plan.encounter?.build,
      goals: isPoolPlayer(pl)
        ? goalResults(p, m.duration).map((g) => (g.key === "dmg" ? { label: g.label, value: "fin de partie", ok: null } : { label: g.label, value: g.value, ok: g.ok }))
        : undefined,
    };
  }
  return {
    at: received,
    puuid: pl.puuid,
    name: pl.gameName,
    champion: p.champion,
    gameTime: m.duration,
    stats: { k: p.kills, d: p.deaths, a: p.assists, cs: p.cs, csMin: Math.round((p.cs / Math.max(1, min)) * 10) / 10, kp: Math.min(100, Math.round(p.killParticipation * 100)), vision: p.vision },
    quests,
    heist,
    collection,
  };
}

/** Champion id (Data Dragon) of a live player. */
export function liveChampId(x: LivePlayer, ids: string[]) {
  const raw = x.rawChampionName?.replace(/^game_character_displayname_/, "");
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  return ids.find((id) => raw && norm(id) === norm(raw)) ?? ids.find((id) => norm(id) === norm(x.championName)) ?? raw ?? x.championName;
}

/** The active player's current kill streak (kills since their last death). */
export function liveStreak(data: LiveData) {
  const inv = liveInvolvements(data, [], true);
  return (inv as Involvement[] & { streakNow?: number }).streakNow ?? 0;
}

/** The active player's kills and assists on enemy champions so far, in order. */
export function liveInvolvements(data: LiveData, ids: string[], withStreak = false): Involvement[] {
  const { self, isMe, byName } = liveNames(data);
  if (!self) return [];
  const out: Involvement[] = [];
  let k = 0;
  let a = 0;
  let streak = 0;
  for (const e of [...(data.events?.Events ?? [])].sort((x, y) => x.EventTime - y.EventTime)) {
    if (e.EventName !== "ChampionKill") continue;
    if (isMe(e.VictimName)) streak = 0;
    const victim = byName(e.VictimName);
    if (!victim || victim.team === self.team) continue;
    const champ = liveChampId(victim, ids);
    const atMs = Math.round(e.EventTime * 1000);
    if (isMe(e.KillerName)) out.push({ kind: "kill", n: ++k, victim: champ, streak: ++streak, atMs });
    else if (e.Assisters?.some(isMe)) out.push({ kind: "assist", n: ++a, victim: champ, atMs });
  }
  return withStreak ? Object.assign(out, { streakNow: streak }) : out;
}
