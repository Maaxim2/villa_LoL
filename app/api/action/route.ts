import { NextRequest, NextResponse } from "next/server";
import { CONTRACTS, THEMES, newBingo, pick, poolContracts, rouletteDraw } from "@/lib/challenges";
import { getChampions, ddArgs } from "@/lib/ddragon";
import { getAccount, RiotError } from "@/lib/riot";
import { loadState, publicView, riotKey, saveState } from "@/lib/state";
import { syncAll } from "@/lib/sync";
import type { BetCategory, Regional } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ADMIN = new Set(["setKey", "addPlayer", "removePlayer", "addAccount", "removeAccount", "setSpecial", "setConfig", "newBingo"]);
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
      case "newBingo": {
        for (const p of state.players) p.bingo = newBingo(Math.random, p.pool);
        break;
      }
      case "roulette": {
        const p = needMe();
        const { champs } = await getChampions();
        p.roulette = { ...rouletteDraw(champs.map((c) => c.id), p.pool), createdAt: Date.now() };
        break;
      }
      case "contract": {
        const p = needMe();
        if (p.contract) return fail("Tu as déjà un contrat en cours");
        const keys = p.pool?.length ? poolContracts(p.pool).map((c) => c.key) : Object.keys(CONTRACTS);
        p.contract = { key: pick(keys), createdAt: Date.now() };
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
  return NextResponse.json(publicView(state, me, ...(await ddArgs())));
}
