import { NextRequest, NextResponse } from "next/server";
import { ACTIVITIES, CONTRACTS, REROLL_MAX, THEMES, TROPHIES, drawDraft, newBingo, pick, poolContracts, rouletteDraw } from "@/lib/challenges";
import { lootOf, MALUSES, openChest } from "@/lib/loot";
import { getChampions, ddArgs } from "@/lib/ddragon";
import { getAccount, RiotError } from "@/lib/riot";
import { loadState, publicView, riotKey, saveState } from "@/lib/state";
import { syncAll } from "@/lib/sync";
import type { ActivityKey, BetCategory, Player, Regional, State, TrophyKey } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ADMIN = new Set(["setKey", "addPlayer", "removePlayer", "addAccount", "removeAccount", "setSpecial", "setConfig", "newBingo", "resetTrophies", "cancelActivity"]);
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
        const key = THEMES[body.key] ? body.key : pick(Object.keys(THEMES));
        state.theme = { key, createdAt: Date.now() };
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
      case "openChest": {
        openChest(state, needMe(), String(body.id ?? ""), REROLL_MAX);
        break;
      }
      case "setTitle": {
        const loot = lootOf(needMe());
        const t = body.title ? String(body.title) : undefined;
        if (t && !loot.titles?.includes(t)) return fail("Tu n'as pas ce titre");
        loot.title = t;
        break;
      }
      case "giveMalus": {
        const p = needMe();
        const loot = lootOf(p);
        if (!loot.maluses) return fail("Tu n'as pas de malus à donner");
        const target = state.players.find((x) => x.puuid === body.target);
        if (!target || target.puuid === p.puuid) return fail("Choisis un autre joueur");
        loot.maluses--;
        state.maluses = [...(state.maluses ?? []), { id: crypto.randomUUID(), from: p.puuid, to: target.puuid, text: pick(MALUSES), at: Date.now() }];
        break;
      }
      case "clearMalus": {
        state.maluses = state.maluses?.filter((x) => x.id !== body.id);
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
  let detail: string | undefined;
  if (key === "theme") {
    const t = pick(Object.keys(THEMES));
    state.theme = { key: t, createdAt: now };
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
  state.activity = { key, detail, createdAt: now };
}

const BET_LABELS_SHORT: Record<BetCategory, string> = { kills: "le plus de kills", deaths: "le plus de morts", damage: "le plus de dégâts", vision: "la meilleure vision", cs: "le plus de CS" };
