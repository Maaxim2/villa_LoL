import { NextRequest, NextResponse } from "next/server";
import { ACTIVITIES, pick } from "@/lib/challenges";
import { getChampions } from "@/lib/ddragon";
import { getBuilds } from "@/lib/builds";
import { cardOf, champKey, collectionOf, giftsSent, isPoolPlayer, receiveCard, reservedChampions } from "@/lib/collection";
import { drawStarters, fillCards, resolveSpots } from "@/lib/collection-server";
import { findEgg, findTreasure, type TreasureResult } from "@/lib/eggs";
import { REGION_NAMES, roadRange, type RegionId } from "@/lib/regions";
import { getAccount, RiotError } from "@/lib/riot";
import { loadState, playerView, riotKey, saveState, weekendOf } from "@/lib/state";
import { changeWeekend, deleteArchive, setWeekendStart, WeekendInputError, weekendName } from "@/lib/weekends";
import { isStarterPreference, starterOf } from "@/lib/starters";
import { syncAll } from "@/lib/sync";
import { kvLock, kvUnlock } from "@/lib/store";
import { drawActivity, drawRoulette, startActivity } from "@/lib/activities";
import { activeGroup, finishGroup, orderConflict, planFor } from "@/lib/game-plan";
import { fillLoanBuilds } from "@/lib/loans";
import type { ActivityKey, Player, Regional, State } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const WEEKENDS = new Set(["closeWeekend", "restartWeekend", "startWeekend", "deleteArchive"]);
const ADMIN = new Set([...WEEKENDS, "startCollection", "setKey", "addPlayer", "removePlayer", "addAccount", "removeAccount", "setSpecial", "setConfig", "cancelActivity"]);

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return fail("Origine non autorisée.", 403);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.type !== "string") return fail("Action invalide.");
  const { type, me } = body as { type: string; me?: string };

  if (ADMIN.has(type) && process.env.ADMIN_PASSWORD && body.password !== process.env.ADMIN_PASSWORD) {
    return fail("Mot de passe admin incorrect", 401);
  }

  // Every mutation replaces the same state, including a gift sent during a sync.
  const lock = "villa:sync-lock";
  if (!(await kvLock(lock, 120))) return fail("Enregistrement en cours. Réessaie dans un instant.", 409);
  let result: { state: State; giftResult?: "new" | "plan"; treasureResult?: TreasureResult } | NextResponse;
  try {
    const state = await loadState();
    const weekend = weekendOf(state);
    // Older clients without a period id may only play in the original villa.
    const expectedId = body.weekendId ?? (WEEKENDS.has(type) ? undefined : 1);
    if (expectedId !== weekend.id)
      return fail("Le week-end a changé. Vérifie la période avant de réessayer.", 409);
    if (weekend.closedAt && type !== "startWeekend" && type !== "deleteArchive")
      return fail("Ce week-end est clôturé. Son bilan est en lecture seule.", 409);
    if (!weekend.closedAt && type === "startWeekend")
      return fail("Un week-end est déjà en cours.", 409);
    result = type === "sync" ? { state: await syncAll(true, state) } : await applyAction(body, state);
  } finally {
    await kvUnlock(lock);
  }
  if (result instanceof NextResponse) return result;
  return NextResponse.json({ ...await playerView(result.state, me), giftResult: result.giftResult, treasureResult: result.treasureResult });
}

async function applyAction(body: Record<string, any>, state: State) {
  const { type, me } = body;
  let giftResult: "new" | "plan" | undefined;
  let treasureResult: TreasureResult | undefined;
  const player = state.players.find((p) => p.puuid === me);
  const known = (puuid: string) => state.players.some((p) => p.puuid === puuid || p.alts?.some((a) => a.puuid === puuid));
  const champion = async (raw: unknown) => {
    const { champs } = await getChampions();
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
    const c = champs.find((x) => norm(x.id) === norm(String(raw ?? "")) || norm(x.name) === norm(String(raw ?? "")));
    if (!c) throw new Error(`Champion inconnu : ${raw}`);
    return c.id;
  };
  const needMe = () => {
    if (!player) throw new Error("Choisis d'abord qui tu es (en haut de l'écran)");
    return player;
  };

  try {
    switch (type) {
      case "closeWeekend":
        return { state: await changeWeekend(state) };
      case "restartWeekend":
      case "startWeekend":
        return { state: await changeWeekend(state, { name: body.name, rosterId: body.rosterId }) };
      case "deleteArchive":
        return { state: await deleteArchive(state, body.archiveId, body.closedAt) };
      case "setKey": {
        const key = String(body.key ?? "").trim();
        if (!/^RGAPI-[0-9a-f-]{36}$/i.test(key)) return fail("La clé doit ressembler à RGAPI-xxxxxxxx-…");
        state.config.riotKey = key;
        state.config.keyUpdatedAt = Date.now();
        state.lastSyncError = undefined;
        break;
      }
      case "setConfig": {
        if (body.regional !== undefined) {
          if (!["europe", "americas", "asia", "sea"].includes(body.regional)) return fail("Région Riot inconnue.");
          state.config.regional = body.regional as Regional;
        }
        if (body.startTime !== undefined) setWeekendStart(state, body.startTime);
        if (body.name !== undefined) state.weekend = { ...weekendOf(state), name: weekendName(body.name) };
        break;
      }
      case "addPlayer": {
        const [gameName, tagLine] = String(body.riotId ?? "").split("#").map((s) => s.trim());
        if (!gameName || !tagLine) return fail("Format attendu : Pseudo#TAG");
        const key = riotKey(state);
        if (!key) return fail("Ajoute d'abord la clé Riot");
        const acc = await getAccount(state.config.regional, gameName, tagLine, key);
        if (known(acc.puuid)) return fail("Ce compte est déjà inscrit");
        state.players.push({ puuid: acc.puuid, gameName: acc.gameName, tagLine: acc.tagLine });
        break;
      }
      case "addAccount": {
        const owner = state.players.find((p) => p.puuid === body.puuid);
        if (!owner) return fail("Joueur inconnu");
        const [gameName, tagLine] = String(body.riotId ?? "").split("#").map((s) => s.trim());
        if (!gameName || !tagLine) return fail("Format attendu : Pseudo#TAG");
        const key = riotKey(state);
        if (!key) return fail("Ajoute d'abord la clé Riot");
        const acc = await getAccount(state.config.regional, gameName, tagLine, key);
        if (known(acc.puuid)) return fail("Ce compte est déjà inscrit");
        owner.alts = [...(owner.alts ?? []), { puuid: acc.puuid, gameName: acc.gameName, tagLine: acc.tagLine }];
        break;
      }
      case "setSpecial": {
        const owner = state.players.find((p) => p.puuid === body.puuid);
        if (!owner) return fail("Joueur inconnu");
        if (body.starterPreference !== undefined) {
          if (body.starterPreference === "AUTO") delete owner.starterPreference;
          else if (isStarterPreference(body.starterPreference)) owner.starterPreference = body.starterPreference;
          else return fail("Rôle de départ inconnu.");
        }
        if (Array.isArray(body.pool)) {
          const { champs } = await getChampions();
          const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
          const pool: string[] = [];
          for (const raw of body.pool as string[]) {
            if (!String(raw).trim()) continue;
            const c = champs.find((x) => norm(x.id) === norm(String(raw)) || norm(x.name) === norm(String(raw)));
            if (!c) return fail(`Champion inconnu : ${raw}`);
            if (!pool.includes(c.id)) pool.push(c.id);
          }
          owner.pool = pool.length ? pool : undefined;
          if (state.collectionOn && pool.some(champ => !cardOf(owner, champ))) {
            await drawStarters(state, Math.random, owner.puuid);
          }
        }
        if (typeof body.birthday === "boolean") owner.birthday = body.birthday || undefined;
        break;
      }
      case "removeAccount": {
        const owner = state.players.find((p) => p.puuid === body.puuid);
        if (owner) owner.alts = (owner.alts ?? []).filter((a) => a.puuid !== body.alt);
        break;
      }
      case "removePlayer": {
        state.players = state.players.filter((p) => p.puuid !== body.puuid);
        break;
      }
      case "roulette": {
        await drawRoulette(state, needMe());
        break;
      }
      case "cancelTheme":
      case "cancelDraft":
      case "cancelHeist":
      case "endChests":
      case "cancelActivity":
      case "clearMode": {
        const key = type === "clearMode" ? state.mode?.key : type === "cancelActivity" ? state.activity?.key
          : type === "cancelTheme" ? "theme" : type === "cancelDraft" ? "draft" : type === "endChests" ? "roulette" : "heist";
        const group = activeGroup(state);
        if (!group || group.key !== key || (body.createdAt != null && body.createdAt !== group.createdAt))
          return fail("Ce défi est déjà terminé. Vérifie le défi actuel.", 409);
        finishGroup(state, group.key);
        await resolveSpots(state);
        break;
      }
      case "drawActivity": {
        await drawActivity(state);
        break;
      }
      case "theme":
      case "newDraft":
      case "heist": {
        const key = type === "newDraft" ? "draft" : type;
        await startActivity(state, key, Date.now(), type === "theme" && body.key ? String(body.key) : undefined);
        break;
      }
      case "draftPick": {
        const p = needMe();
        if (activeGroup(state)?.key !== "draft") return fail("Aucune draft active.");
        const slot = state.draft?.picks[body.target];
        if (!slot) return fail("Pas de draft pour ce joueur");
        if (slot.by !== p.puuid) return fail("Ce n'est pas toi qui choisis pour ce joueur");
        if (slot.champ) return fail("Le choix a déjà été annoncé.");
        const champ = await champion(body.champ);
        if (reservedChampions(state, body.target).includes(champ))
          return fail("Ce champion est déjà réservé ou nécessaire au pool d’un autre joueur.");
        slot.champ = champ;
        slot.at = Date.now();
        await fillLoanBuilds(state);
        break;
      }
      case "startCollection": {
        await drawStarters(state);
        await resolveSpots(state);
        break;
      }
      case "drawStarter": {
        const p = needMe();
        if (!state.collectionOn) return fail("La collection n'a pas encore commencé");
        if (isPoolPlayer(p) ? p.pool!.every(champ => cardOf(p, champ)) : starterOf(p)) return fail("Tu as déjà ton champion de départ");
        await drawStarters(state, Math.random, p.puuid);
        await resolveSpots(state);
        break;
      }
      case "useBuildPlan": {
        // Level reward: unlock a random build (items + runes) on the champion of your choice.
        const p = needMe();
        const c = collectionOf(p);
        if (!c.tokens.build) return fail("Tu n'as pas de plan de stuff : monte de niveau pour en gagner");
        const card = cardOf(p, String(body.champ ?? ""));
        if (!card) return fail("Ce champion n'est pas dans ta collection");
        const { builds } = await getBuilds(card.champ);
        const free = builds.filter((x) => !card.builds.some((y) => y.id === x.id));
        if (!free.length) return fail("Tu as déjà tous les stuffs de ce champion");
        const b = pick(free);
        card.builds.push({ id: b.id, items: b.items, ...(b.runes ? { runes: b.runes } : {}) });
        c.tokens.build--;
        break;
      }
      case "impose":
      case "mvpOrder": {
        const p = needMe();
        let target: string;
        if (type === "mvpOrder") {
          if (state.mvpOrder?.by !== p.puuid) return fail("Seul le MVP de la dernière partie peut choisir");
          target = state.mvpOrder.target;
        } else {
          const c = collectionOf(p);
          if (!c.tokens.impose) return fail("Tu n'as pas de jeton d'imposition");
          target = String(body.target ?? "");
          if (!state.players.some((x) => x.puuid === target) || target === p.puuid) return fail("Choisis un autre joueur");
        }
        const recipient = state.players.find(x => x.puuid === target);
        if (!recipient) return fail("Joueur inconnu.");
        const conflict = orderConflict(planFor(state, recipient), !!body.build);
        if (conflict) return fail(conflict);
        const champ = body.champ ? await champion(body.champ) : undefined;
        const pool = recipient.pool;
        if (champ && reservedChampions(state, target).includes(champ))
          return fail("Ce champion est déjà réservé ou nécessaire au pool d’un autre joueur.");
        if (champ && pool?.length && !pool.includes(champ)) return fail("Choisis un champion du pool de ce joueur.");
        const role = body.role && ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(body.role) ? String(body.role) : undefined;
        let build;
        if (body.build) {
          if (!champ) return fail("Choisis un champion pour imposer un stuff");
          build = (await getBuilds(champ)).builds.find((x) => x.id === body.build);
          if (!build) return fail("Stuff inconnu");
          build = { id: build.id, items: build.items, ...(build.runes ? { runes: build.runes } : {}) };
        }
        if (!champ && !role) return fail("Impose au moins un champion ou un rôle");
        (state.imposed ??= []).push({
          id: crypto.randomUUID(), target, by: p.puuid, champ, role, build,
          reason: type === "mvpOrder" ? "mvp" : "token", at: Date.now(),
        });
        if (type === "mvpOrder") state.mvpOrder = undefined;
        else collectionOf(p).tokens.impose--;
        await fillLoanBuilds(state);
        break;
      }
      case "cancelImpose": {
        state.imposed = state.imposed?.filter((x) => x.id !== body.id);
        await resolveSpots(state);
        break;
      }
      case "useMode": {
        const p = needMe();
        const c = collectionOf(p);
        if (!c.tokens.mode) return fail("Tu n'as pas de jeton « Choix du mode »");
        const mode = String(body.mode ?? "") as ActivityKey;
        if (!Object.hasOwn(ACTIVITIES, mode)) return fail("Mode inconnu");
        const theme = mode === "theme" && body.theme ? String(body.theme) : undefined;
        const now = Date.now();
        const detail = await startActivity(state, mode, now, theme);
        c.tokens.mode--;
        state.mode = { by: p.puuid, key: mode, mode: ACTIVITIES[mode].label + (detail ? " · " + detail : ""), at: now };
        break;
      }
      case "giftCard": {
        const p = needMe();
        if (!state.collectionOn) return fail("La collection n'a pas encore commencé");
        const gifts = p.collection?.gifts ?? [];
        const champ = String(body.champ ?? "");
        const i = gifts.findIndex(g => champKey(g) === champKey(champ));
        if (i < 0) return fail("Tu n'as pas cette carte à offrir");
        const target = state.players.find((x) => x.puuid === body.target);
        if (!target || target.puuid === p.puuid || isPoolPlayer(target)) return fail("Choisis un coéquipier qui collectionne");
        collectionOf(p).giftsSent = giftsSent(state, p) + 1;
        const [card] = gifts.splice(i, 1);
        giftResult = receiveCard(target, card, "gift", Date.now());
        if (giftResult === "new") await fillCards(state, Math.random, target.puuid);
        break;
      }
      case "hunt": {
        const p = needMe();
        if (!state.collectionOn) return fail("Lance d'abord la collection.");
        const region = body.region as RegionId | undefined;
        if (region != null && (typeof region !== "string" || !Object.hasOwn(REGION_NAMES, region) || roadRange(region).from != null))
          return fail("Choisis une région hors de la route.");
        collectionOf(p).hunt = region ? { region, at: Date.now() } : undefined;
        break;
      }
      case "findTreasure": {
        treasureResult = findTreasure(needMe(), body.treasure, body.visit, body.answer);
        if (treasureResult.status !== "found") return { state, treasureResult };
        await resolveSpots(state);
        break;
      }
      case "findEgg": {
        findEgg(needMe(), String(body.egg ?? ""));
        // A secret's XP can reach a map place.
        await resolveSpots(state);
        break;
      }
      default:
        return fail("Action inconnue");
    }
  } catch (e) {
    if (WEEKENDS.has(type) && !(e instanceof WeekendInputError))
      return fail("Impossible d’enregistrer le changement de week-end. Vérifie les archives puis réessaie.", 503);
    return fail(e instanceof RiotError || e instanceof Error ? e.message : String(e));
  }

  await saveState(state);
  return { state, giftResult, treasureResult };
}

