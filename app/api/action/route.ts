import { NextRequest, NextResponse } from "next/server";
import { CONTRACTS, THEMES, newBingo, pick } from "@/lib/challenges";
import { getChampions } from "@/lib/ddragon";
import { getAccount, RiotError } from "@/lib/riot";
import { loadState, publicView, riotKey, saveState } from "@/lib/state";
import { syncAll } from "@/lib/sync";
import type { BetCategory, Regional } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ADMIN = new Set(["setKey", "addPlayer", "removePlayer", "setConfig", "newBingo"]);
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
    return NextResponse.json(publicView(state, me, (await getChampions()).version));
  }

  const state = await loadState();
  const player = state.players.find((p) => p.puuid === me);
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
        if (state.players.some((p) => p.puuid === acc.puuid)) return fail("Ce joueur est déjà inscrit");
        state.players.push({ puuid: acc.puuid, gameName: acc.gameName, tagLine: acc.tagLine, bingo: newBingo() });
        break;
      }
      case "removePlayer": {
        state.players = state.players.filter((p) => p.puuid !== body.puuid);
        break;
      }
      case "newBingo": {
        for (const p of state.players) p.bingo = newBingo();
        break;
      }
      case "roulette": {
        const p = needMe();
        const { champs } = await getChampions();
        p.roulette = { key: pick(champs).id, createdAt: Date.now() };
        break;
      }
      case "contract": {
        const p = needMe();
        if (p.contract) return fail("Tu as déjà un contrat en cours");
        p.contract = { key: pick(Object.keys(CONTRACTS)), createdAt: Date.now() };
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
      default:
        return fail("Action inconnue");
    }
  } catch (e) {
    return fail(e instanceof RiotError || e instanceof Error ? e.message : String(e));
  }

  await saveState(state);
  return NextResponse.json(publicView(state, me, (await getChampions()).version));
}
