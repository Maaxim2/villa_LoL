import { NextRequest, NextResponse } from "next/server";
import { ACTIVITIES, CONTRACTS, REROLL_MAX, THEMES, TROPHIES, drawDraft, newBingo, pick, poolContracts, rouletteDraw } from "@/lib/challenges";
import { getChampions, ddArgs } from "@/lib/ddragon";
import { getBuilds } from "@/lib/builds";
import { cardOf, collectionOf, isPoolPlayer, newCard, themeLoans } from "@/lib/collection";
import { drawStarters, fillCards } from "@/lib/collection-server";
import { findEgg } from "@/lib/eggs";
import { getAccount, RiotError } from "@/lib/riot";
import { loadState, publicView, riotKey, saveState } from "@/lib/state";
import { syncAll } from "@/lib/sync";
import type { ActivityKey, BetCategory, Player, Regional, State, TrophyKey } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ADMIN = new Set(["startCollection", "setKey", "addPlayer", "removePlayer", "addAccount", "removeAccount", "setSpecial", "setConfig", "newBingo", "resetTrophies", "cancelActivity"]);
const BET_CATS: BetCategory[] = ["kills", "deaths", "damage", "vision", "cs"];

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { type, me } = body as { type: string; me?: string };

  if (ADMIN.has(type) && process.env.ADMIN_PASSWORD && body.password !== process.env.ADMIN_PASSWORD) {
    return fail("Mot de passe admin incorrect", 401);
  }

  if (type === "sync") {
    const state = await syncAll(true);
    return NextResponse.json(publicView(state, me, ...(await ddArgs())));
  }

  const state = await loadState();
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
      case "setKey": {
        const key = String(body.key ?? "").trim();
        if (!/^RGAPI-[0-9a-f-]{36}$/i.test(key)) return fail("La clé doit ressembler à RGAPI-xxxxxxxx-…");
        state.config.riotKey = key;
        state.config.keyUpdatedAt = Date.now();
        state.lastSyncError = undefined;
        break;
      }
      case "setConfig": {
        if (body.regional) state.config.regional = body.regional as Regional;
        if (body.startTime) state.config.startTime = Number(body.startTime);
        if (body.boss) state.config.boss = { ...state.config.boss, ...body.boss };
        break;
      }
      case "addPlayer": {
        const [gameName, tagLine] = String(body.riotId ?? "").split("#").map((s) => s.trim());
        if (!gameName || !tagLine) return fail("Format attendu : Pseudo#TAG");
        const key = riotKey(state);
        if (!key) return fail("Ajoute d'abord la clé Riot");
        const acc = await getAccount(state.config.regional, gameName, tagLine, key);
        if (known(acc.puuid)) return fail("Ce compte est déjà inscrit");
        state.players.push({ puuid: acc.puuid, gameName: acc.gameName, tagLine: acc.tagLine, bingo: newBingo() });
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
          const changed = pool.join() !== (owner.pool ?? []).join();
          owner.pool = pool.length ? pool : undefined;
          if (changed) {
            owner.bingo = newBingo(Math.random, owner.pool);
            owner.roulette = undefined;
            owner.contract = undefined;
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
      case "resetTrophies": {
        state.trophies = undefined;
        break;
      }
      case "newBingo": {
        for (const p of state.players) p.bingo = newBingo(Math.random, p.pool);
        break;
      }
      case "roulette": {
        const p = needMe();
        // Once drawn, the chest stays shut until the next game, unless a re-roll is spent.
        if (p.roulette) {
          if (!p.rerolls) return fail("Ton coffre se rouvre après ta prochaine game, ou avec une relance gagnée");
          p.rerolls--;
        }
        await drawRoulette(p);
        break;
      }
      case "contract": {
        const p = needMe();
        if (p.contract) return fail("Tu as déjà un contrat en cours");
        drawContract(p);
        break;
      }
      case "resetContract": {
        needMe().contract = undefined;
        break;
      }
      case "cancelActivity": {
        state.activity = undefined;
        break;
      }
      case "drawActivity": {
        if (state.activity) return fail("Le tirage est déjà fait : le prochain sera possible après la prochaine game");
        if (state.players.length < 2) return fail("Il faut au moins 2 joueurs");
        await drawActivity(state);
        break;
      }
      case "newBet": {
        if (state.bet) return fail("Un pari est déjà en cours");
        const category = BET_CATS.includes(body.category) ? body.category : pick(BET_CATS);
        state.bet = { id: crypto.randomUUID(), category, createdAt: Date.now(), predictions: {} };
        break;
      }
      case "predict": {
        const p = needMe();
        if (!state.bet) return fail("Aucun pari en cours");
        if (!state.players.some((x) => x.puuid === body.target)) return fail("Joueur inconnu");
        state.bet.predictions[p.puuid] = body.target;
        break;
      }
      case "cancelBet": {
        state.bet = undefined;
        break;
      }
      case "theme": {
        await setTheme(state, THEMES[body.key] ? body.key : pick(Object.keys(THEMES)), Date.now());
        break;
      }
      case "cancelTheme": {
        state.theme = undefined;
        break;
      }
      case "newDraft": {
        if (state.draft) return fail("Une draft inversée est déjà en cours");
        const picks = drawDraft(state.players);
        if (!Object.keys(picks).length) return fail("Il faut au moins 2 joueurs");
        state.draft = { createdAt: Date.now(), picks: Object.fromEntries(Object.entries(picks).map(([t, by]) => [t, { by }])) };
        break;
      }
      case "draftPick": {
        const p = needMe();
        const slot = state.draft?.picks[body.target];
        if (!slot) return fail("Pas de draft pour ce joueur");
        if (slot.by !== p.puuid) return fail("Ce n'est pas toi qui choisis pour ce joueur");
        slot.champ = await champion(body.champ);
        slot.at = Date.now();
        break;
      }
      case "cancelDraft": {
        state.draft = undefined;
        break;
      }
      case "kingImpose": {
        const p = needMe();
        if (!state.king || state.king.puuid !== p.puuid) return fail("Seul le roi de la dernière game peut imposer un champion");
        const target = state.players.find((x) => x.puuid === body.target);
        if (!target || target.puuid === p.puuid) return fail("Choisis un coéquipier");
        const champ = await champion(body.champ);
        if (target.pool?.length && !target.pool.includes(champ)) return fail(`${target.gameName} ne joue que ${target.pool.join(" ou ")}`);
        state.king = { ...state.king, target: target.puuid, champ, at: Date.now() };
        break;
      }
      case "cancelKing": {
        state.king = undefined;
        break;
      }
      case "trophyVote": {
        const p = needMe();
        const key = body.key as TrophyKey;
        if (!TROPHIES[key]) return fail("Trophée inconnu");
        if (!state.players.some((x) => x.puuid === body.target)) return fail("Joueur inconnu");
        state.trophies = { ...state.trophies, [key]: { ...state.trophies?.[key], [p.puuid]: body.target } };
        break;
      }
      case "startCollection": {
        await drawStarters(state);
        break;
      }
      case "drawStarter": {
        const p = needMe();
        if (!state.collectionOn) return fail("La collection n'a pas encore commencé");
        if (p.collection?.starter || (isPoolPlayer(p) && p.collection?.cards.length)) return fail("Tu as déjà ton champion de départ");
        await drawStarters(state, Math.random, p.puuid);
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
          c.tokens.impose--;
        }
        const champ = body.champ ? await champion(body.champ) : undefined;
        const role = body.role && ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(body.role) ? String(body.role) : undefined;
        let build;
        if (body.build) {
          if (!champ) return fail("Choisis un champion pour imposer un stuff");
          build = (await getBuilds(champ)).builds.find((x) => x.id === body.build);
          if (!build) return fail("Stuff inconnu");
          build = { id: build.id, items: build.items, ...(build.runes ? { runes: build.runes } : {}) };
        }
        if (!champ && !role) return fail("Impose au moins un champion ou un rôle");
        state.imposed = [...(state.imposed ?? []).filter((x) => !(x.target === target && x.reason === (type === "mvpOrder" ? "mvp" : "token"))),
          { id: crypto.randomUUID(), target, by: p.puuid, champ, role, build, reason: type === "mvpOrder" ? "mvp" : "token", at: Date.now() }];
        if (type === "mvpOrder") state.mvpOrder = undefined;
        break;
      }
      case "cancelImpose": {
        state.imposed = state.imposed?.filter((x) => x.id !== body.id);
        break;
      }
      case "useMode": {
        const p = needMe();
        const c = collectionOf(p);
        if (!c.tokens.mode) return fail("Tu n'as pas de jeton « Choix du mode »");
        const mode = String(body.mode ?? "") as ActivityKey;
        if (!ACTIVITIES[mode]) return fail("Mode inconnu");
        if (mode === "draft" && state.draft) return fail("Une draft inversée est déjà en cours");
        if (mode === "bet" && state.bet) return fail("Un pari est déjà en cours");
        const theme = mode === "theme" && THEMES[body.theme] ? String(body.theme) : undefined;
        const detail = await startActivity(state, mode, Date.now(), theme);
        c.tokens.mode--;
        state.mode = { by: p.puuid, mode: ACTIVITIES[mode].label + (detail ? ` : ${detail}` : ""), at: Date.now() };
        break;
      }
      case "clearMode": {
        state.mode = undefined;
        break;
      }
      case "giftCard": {
        const p = needMe();
        const c = collectionOf(p);
        const champ = String(body.champ ?? "");
        const i = (c.gifts ?? []).findIndex((g) => g.toLowerCase() === champ.toLowerCase());
        if (i < 0) return fail("Tu n'as pas cette carte à offrir");
        const target = state.players.find((x) => x.puuid === body.target);
        if (!target || target.puuid === p.puuid || isPoolPlayer(target)) return fail("Choisis un coéquipier qui collectionne");
        c.gifts!.splice(i, 1);
        const card = cardOf(target, champ);
        if (card) {
          if (card.tier < 3) {
            card.tier++;
            card.pendingBuilds = (card.pendingBuilds ?? 0) + 1;
          }
        } else collectionOf(target).cards.push(newCard(champ, "gift", Date.now()));
        await fillCards(state);
        break;
      }
      case "findEgg": {
        findEgg(needMe(), String(body.egg ?? ""));
        break;
      }
      default:
        return fail("Action inconnue");
    }
  } catch (e) {
    return fail(e instanceof RiotError || e instanceof Error ? e.message : String(e));
  }

  await saveState(state);
  return NextResponse.json(publicView(state, me, ...(await ddArgs())));
}

async function drawRoulette(p: Player) {
  const { champs } = await getChampions();
  p.roulette = { ...rouletteDraw(champs.map((c) => c.id), p.pool), createdAt: Date.now() };
}

function drawContract(p: Player) {
  const keys = p.pool?.length ? poolContracts(p.pool).map((c) => c.key) : Object.keys(CONTRACTS);
  p.contract = { key: pick(keys), createdAt: Date.now() };
}

/** Pre-game draw: picks an activity among those not already running, and sets it up. */
async function drawActivity(state: State) {
  const free: ActivityKey[] = (Object.keys(ACTIVITIES) as ActivityKey[]).filter((k) =>
    k === "draft" ? !state.draft : k === "bet" ? !state.bet : k === "roulette" ? state.players.some((p) => !p.roulette) : k === "contracts" ? state.players.some((p) => !p.contract) : true,
  );
  const key = pick(free.length ? free : (["theme"] as ActivityKey[]));
  const now = Date.now();
  const detail = await startActivity(state, key, now);
  state.activity = { key, detail, createdAt: now };
}

/** Sets up one activity (drawn, or chosen with a "Choix du mode" token). Returns what was drawn. */
async function startActivity(state: State, key: ActivityKey, now: number, themeKey?: string): Promise<string | undefined> {
  let detail: string | undefined;
  if (key === "theme") {
    const t = themeKey ?? pick(Object.keys(THEMES));
    await setTheme(state, t, now);
    detail = THEMES[t].label;
  } else if (key === "draft") {
    const picks = drawDraft(state.players);
    state.draft = { createdAt: now, picks: Object.fromEntries(Object.entries(picks).map(([t, by]) => [t, { by }])) };
  } else if (key === "bet") {
    const category = pick(BET_CATS);
    state.bet = { id: crypto.randomUUID(), category, createdAt: now, predictions: {} };
    detail = BET_LABELS_SHORT[category];
  } else if (key === "roulette") {
    for (const p of state.players) if (!p.roulette) await drawRoulette(p);
  } else {
    for (const p of state.players) if (!p.contract) drawContract(p);
  }
  return detail;
}

/** Sets the theme, and lends a fitting champion to collectors who own none. */
async function setTheme(state: State, key: string, now: number) {
  state.theme = { key, createdAt: now };
  const t = THEMES[key];
  if (!state.collectionOn || t.perChamp === false) return;
  const { champs } = await getChampions();
  const byId = new Map(champs.map((c) => [c.id.toLowerCase(), c]));
  const info = (c: string) => byId.get(c.toLowerCase());
  const fits = champs.filter((c) => t.test([c.id], info)).map((c) => c.id);
  const loans = themeLoans(state, fits);
  if (Object.keys(loans).length) state.theme.loans = loans;
}

const BET_LABELS_SHORT: Record<BetCategory, string> = { kills: "le plus de kills", deaths: "le plus de morts", damage: "le plus de dégâts", vision: "la meilleure vision", cs: "le plus de CS" };
