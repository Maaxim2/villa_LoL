import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/action/route";
import { getBuilds } from "../lib/builds";
import { processMatch } from "../lib/challenges";
import { addXp, allowedChamps, collectionOf, gameCounts, newCard, poolCards, XP } from "../lib/collection";
import { resolveSpots } from "../lib/collection-server";
import { xpForElo } from "../lib/elo";
import { liveView } from "../lib/live";
import { summarize } from "../lib/riot";
import { defaultState, loadState, publicView, saveState } from "../lib/state";

// Exercise the locked Next route with serialized data and offline Riot/OP.GG fixtures.
const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../lib/store", () => ({
  hasPersistentStore: true,
  kvGet: async (k: string) => structuredClone(storage.get(k)),
  kvSet: async (k: string, v: unknown) => storage.set(k, structuredClone(v)),
  kvLock: async () => true, kvUnlock: async () => {},
}));
vi.mock("../lib/ddragon", async orig => {
  const ids = ["Ahri", "Garen", "Lux", "Teemo", "Poppy", "Veigar", "Urgot", "Darius", "Jinx", "Zed", "Akali", "Ashe"];
  const champs = ids.map(id => ({ id, name: id, range: 500, tags: [] }));
  return { ...await orig<typeof import("../lib/ddragon")>(), getChampions: async () => ({ champs, version: "test" }), ddArgs: async () => ["test", ids, champs] };
});
vi.mock("../lib/builds", () => ({ getBuilds: vi.fn(async () => ({
  builds: [{ id: "loan", items: [4, 5, 6], runes: { primary: [2] }, play: 100 }, { id: "rare", items: [7, 8, 9], play: 1 }],
})) }));

async function send(type: string, extra = {}, status = 200) {
  const r = await POST(new NextRequest("http://localhost/api/action", {
    method: "POST", body: JSON.stringify({ me: "a", type, weekendId: 1, ...extra }),
  }));
  const data = await r.json();
  expect(r.status, type + " · " + data.error).toBe(status);
  return data;
}

const match = (champs: Record<string, string>, start = 5000) => summarize({
  metadata: { matchId: String(start) }, info: {
    gameDuration: 1800, gameEndTimestamp: 100000, gameStartTimestamp: start, gameMode: "CLASSIC", queueId: 400, teams: [],
    participants: Object.entries(champs).map(([puuid, championName]) => ({
      puuid, championName, teamId: 100, teamPosition: "MIDDLE", kills: 5, assists: 5, deaths: 3, win: true,
      item0: 4, item1: 5, item2: 6, perks: { styles: [{ selections: [{ perk: 2 }] }] },
    })),
  },
});
function villa(elo = 800) {
  const s = defaultState();
  s.config.startTime = 0;
  s.collectionOn = true;
  s.players = ["a", "b", "p"].map(id => ({
    puuid: id, gameName: id, tagLine: "EUW", pool: id === "p" ? ["Veigar", "Urgot"] : undefined,
  }));
  for (const [i, p] of s.players.entries()) {
    const c = collectionOf(p);
    c.cards = (p.pool ?? [i === 0 ? "Lux" : "Darius"]).map(id => newCard(id, "starter", 0));
    c.tokens = { mode: 1, impose: 1, build: 0 };
  }
  addXp(s.players[0], xpForElo(elo));
  return s;
}
beforeEach(() => {
  storage.clear();
  vi.stubEnv("ADMIN_PASSWORD", "");
  vi.spyOn(Date, "now").mockReturnValue(2000);
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.mocked(getBuilds).mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("Pool fixe et prêts", () => {
  it("crée uniquement les cartes manquantes, y compris sur une ancienne inscription", async () => {
    const s = villa();
    const [a] = s.players;
    a.collection!.cards[0].rankMarks = 4;
    a.roulette = { key: "Jinx", createdAt: 10 };
    await saveState(s);
    await send("setSpecial", { puuid: "a", pool: ["Veigar", "Urgot", "Urgot"] });
    const updated = await send("setSpecial", { puuid: "a", pool: ["Veigar", "Urgot"] });
    expect(updated.players[0].collection.cards).toMatchObject([
      { champ: "Lux", rankMarks: 4 }, { champ: "Veigar" }, { champ: "Urgot" },
    ]);
    expect(updated.players[0].collection.cards[2].builds).toHaveLength(1);
    expect(updated.players[0].roulette.key).toBe("Jinx");
    const old = await loadState();
    old.players[0].collection!.cards.pop();
    await saveState(old);
    const repaired = await send("drawStarter");
    expect(repaired.players[0].collection.cards).toHaveLength(3);
    await send("drawStarter", {}, 400);
    const after = await loadState();
    processMatch(after, match({ a: "Urgot" }), () => undefined);
    expect(after.matches[0].tracked[0].cardRank).toBeDefined();
  });

  it("récompense un prêt annoncé sans ajouter de carte et vérifie la rune", async () => {
    await saveState(villa());
    const res = await send("impose", { me: "b", target: "a", champ: "Jinx" });
    expect(res.players[0].loan.build.id).toBe("loan");
    const s = await loadState();
    const wrong = structuredClone(s);
    const m = match({ a: "Jinx" });
    processMatch(s, m, () => undefined);
    expect(s.matches[0].tracked[0].rewards).toContainEqual({ label: "Stuff du prêt", xp: XP.build });
    expect(s.players[0].collection!.cards.map(c => c.champ)).toEqual(["Lux"]);
    expect(s.imposed).toBeUndefined();
    m.participants[0].keystone = 1;
    processMatch(wrong, m, () => undefined);
    expect(wrong.matches[0].tracked[0].rewards?.some(x => x.label.startsWith("Stuff"))).toBe(false);
  });

  it("réessaie un stuff manquant sans l'appliquer à une partie plus ancienne", async () => {
    vi.mocked(getBuilds).mockRejectedValueOnce(new Error("offline"));
    await saveState(villa());
    const res = await send("roulette");
    expect(res.players[0].loan).toEqual({ champ: "Ahri" });
    const s = await loadState();
    vi.mocked(Date.now).mockReturnValue(8000);
    await resolveSpots(s);
    expect(s.players[0].roulette?.loanBuild?.at).toBe(8000);
    const early = match({ a: "Ahri" }, 5000);
    early.participants[0].win = false;
    processMatch(s, early, () => undefined);
    expect(s.matches[0].tracked[0].rewards?.some(x => x.label.startsWith("Stuff"))).toBe(false);
  });

  it("garde les cadeaux envoyés dans le trophée et le classement, même sur doublon", async () => {
    const s = villa();
    const p = s.players[2];
    p.collection!.gifts = ["Lux"];
    await saveState(s);
    const result = await send("giftCard", { me: "p", target: "a", champ: "Lux" });
    expect(result.giftResult).toBe("plan");
    expect(result.players[2].collection.giftsSent).toBe(1);
    expect(result.leaderboard.find((r: { puuid: string }) => r.puuid === "p").cards).toBe(3);
    expect(result.trophies).toContainEqual(expect.objectContaining({ key: "collector", winner: "p", value: 3 }));
    await send("giftCard", { me: "p", target: "a", champ: "Lux" }, 400);
    expect((await loadState()).players[2].collection?.giftsSent).toBe(1);
  });

  it("rémunère le champion du coffre même sans poste, avec une relance facultative plafonnée", () => {
    for (const [role, rerolls] of [["", 0], ["TOP", 0], ["JUNGLE", 1]] as const) {
      const s = villa();
      s.players[2].roulette = { key: "Veigar", role: "JUNGLE", createdAt: 0 };
      const m = match({ p: "Veigar" });
      Object.assign(m.participants[0], { position: role, win: false });
      processMatch(s, m, () => undefined);
      expect(s.matches[0].tracked[0].points).toBe(2);
      expect(s.players[2].rerolls ?? 0).toBe(rerolls);
    }
  });
});

describe("Une seule activité pour la roue, la carte, les jetons et les choix manuels", () => {
  it("attend le début de la collection, donne priorité à la carte et enchaîne les étapes une seule fois", async () => {
    const s = villa(1150);
    s.collectionOn = false;
    await resolveSpots(s, 1000);
    expect(s.mode).toBeUndefined();
    expect(s.imposed).toBeUndefined();
    await saveState(s);
    await send("heist", {}, 400);
    const start = await send("startCollection");
    expect(start.mode.key).toBe("heist");
    expect(start.pendingModes).toMatchObject([{ id: "temple" }]);
    expect(start.imposed).toHaveLength(1);
    expect(start.activities.map((a: { key: string }) => a.key)).not.toContain("contracts");
    expect(start.mapSpots[0]).toMatchObject({ elo: 900, mode: "heist" });
    const theme = await send("clearMode");
    expect(theme.mode.key).toBe("theme");
    expect(theme.theme).toBeDefined();
    expect(theme.heist).toBeUndefined();
    expect(theme.mapModes).toEqual(["taverne", "temple"]);
    expect(theme.pendingModes).toEqual([]);
    const free = await send("cancelTheme");
    expect(free.mode).toBeUndefined();
    expect(free.active).toBeUndefined();
    const later = await loadState();
    addXp(later.players[1], xpForElo(1150));
    await resolveSpots(later);
    expect(later.mode).toBeUndefined();
    expect(later.mapModes).toEqual(["taverne", "temple"]);
  });

  it("conserve le thème annoncé avant le tirage initial et prête les cartes manquantes", async () => {
    const s = villa();
    s.collectionOn = false;
    await saveState(s);
    await send("theme", { key: "yordles" });
    const theme = (await loadState()).theme!;
    expect(theme.loans).toBeUndefined();
    await send("startCollection");
    const started = await loadState();
    expect(started.theme?.recommended).toEqual(theme.recommended);
    for (const p of started.players.slice(0, 2)) {
      const champ = theme.recommended![p.puuid];
      expect(gameCounts(started, p, champ, 5000)).toBe(true);
      if (!p.collection!.cards.some(c => c.champ === champ)) {
        expect(started.theme?.loans?.[p.puuid]).toBe(champ);
        expect(started.theme?.loanBuilds?.[p.puuid]?.build.id).toBe("loan");
      }
    }
    expect(started.theme?.loans?.p).toBeUndefined();
  });

  it("interdit un nouveau tirage devant une étape déjà débloquée, même sans annonce", async () => {
    await saveState(villa(900));
    await send("useMode", { mode: "theme" }, 400);
    await send("newDraft", {}, 400);
    await send("drawActivity", {}, 400);
    expect((await loadState()).players[0].collection!.tokens.mode).toBe(1);
  });

  it("ne consomme ni coffre, ni jeton, ni ordre de MVP pendant le thème du Temple", async () => {
    const s = villa();
    s.players[0].collection!.pendingSpots = ["temple"];
    s.players[0].rerolls = 2;
    s.players[0].roulette = { key: "Ahri", createdAt: 100 };
    s.mvpOrder = { by: "b", target: "a", matchId: "previous" };
    await resolveSpots(s, 1000);
    await saveState(s);
    const view = publicView(s, "a");
    const a = view.players[0];
    expect(view.mode?.mode).toContain(view.theme!.label);
    expect(a.deferredChest?.key).toBe("Ahri");
    expect(a.roulette).toBeUndefined();
    expect(a.orderBlock).toBeTruthy();
    expect(a.chestBlock).toBeTruthy();
    expect(a.loan?.build?.id).toBe("loan");
    const loan = a.loan!.champ;
    expect(allowedChamps(s, s.players[0], 5000)).toEqual(["Lux", loan]);
    expect(gameCounts(s, s.players[0], "Ahri", 5000)).toBe(false);
    await send("theme", { key: "letter" }, 400);
    await send("roulette", {}, 400);
    await send("newDraft", {}, 400);
    await send("heist", {}, 400);
    await send("drawActivity", {}, 400);
    await send("useMode", { mode: "roulette" }, 400);
    await send("mvpOrder", { me: "b", champ: "Jinx" }, 400);
    await send("impose", { me: "p", target: "a", champ: "Zed" }, 400);
    const after = await loadState();
    expect(after.mvpOrder).toEqual(s.mvpOrder);
    expect(after.players[0].rerolls).toBe(2);
    expect(after.players[0].collection?.tokens.mode).toBe(1);
    expect(after.players[2].collection?.tokens.impose).toBe(1);
    expect(after.mode).toEqual(s.mode);
    processMatch(after, match({ a: loan, p: "Veigar" }), () => undefined);
    expect(after.theme).toBeUndefined();
    expect(after.mode).toBeUndefined();
    expect(after.matches[0].tracked[0].rewards).toContainEqual({ label: "Stuff du prêt", xp: 80 });
    expect(after.matches[0].tracked[0].points).toBe(4);
    expect(publicView(after).players[0].roulette?.key).toBe("Ahri");
  });

  it("garde les anciennes consignes incompatibles et ne valide que la plus ancienne", () => {
    const s = villa();
    s.imposed = [
      { id: "first", reason: "mvp", by: "b", target: "a", champ: "Garen", at: 100 },
      { id: "second", reason: "token", by: "p", target: "a", champ: "Jinx", at: 200 },
    ];
    s.players[0].roulette = { key: "Zed", createdAt: 300 };
    expect(publicView(s).imposed.map(x => x.waiting)).toEqual([false, true]);
    expect(allowedChamps(s, s.players[0], 4000)).toEqual(["Lux", "Garen"]);
    processMatch(s, match({ a: "Garen" }), () => undefined);
    expect(s.imposed?.map(x => x.id)).toEqual(["second"]);
    expect(allowedChamps(s, s.players[0], 6000)).toEqual(["Lux", "Jinx"]);
    expect(s.players[0].roulette?.key).toBe("Zed");
  });

  it("garde un choix à LePalouf quand un coffre et un ordre se partagent les champions", async () => {
    const s = villa();
    s.players[2].pool = ["Ahri", "Garen"];
    s.players[0].roulette = { key: "Garen", createdAt: 10 };
    await saveState(s);
    expect(publicView(s).players[1].reservedChampions).toEqual(expect.arrayContaining(["Ahri", "Garen"]));
    await send("impose", { target: "b", champ: "Ahri" }, 400);
    const draw = await send("roulette", { me: "b" });
    expect(draw.players[1].roulette.key).toBe("Lux");
    expect(draw.players[0].collection.tokens.impose).toBe(1);
    const fixed = await send("roulette", { me: "p" });
    expect(fixed.players[2].roulette.key).toBe("Ahri");
  });

  it("change au moins le poste à la relance quand il ne reste qu’un champion du pool", async () => {
    const s = villa();
    s.players[2].rerolls = 1;
    s.players[0].roulette = { key: "Urgot", createdAt: 1000 };
    await saveState(s);
    const first = (await send("roulette", { me: "p" })).players[2];
    const second = (await send("roulette", { me: "p" })).players[2];
    expect(first.roulette.key).toBe("Veigar");
    expect(second.roulette.key).toBe("Veigar");
    expect(second.roulette.role).not.toBe(first.roulette.role);
    expect(second.rerolls).toBe(0);
  });

  it("protège deux pools superposés à la draft sans bloquer une alternative disponible", async () => {
    const s = villa();
    s.players[1].pool = ["Veigar", "Urgot"];
    await saveState(s);
    const first = await send("newDraft");
    expect(first.players[0].reservedChampions).toEqual(expect.arrayContaining(["Urgot", "Veigar"]));
    const me = first.draft.picks.a.by;
    await send("draftPick", { me, target: "a", champ: "Veigar" }, 400);
    await send("setSpecial", { puuid: "b", pool: ["Veigar", "Urgot", "Darius"] });
    const result = await send("draftPick", { me, target: "a", champ: "Veigar" });
    expect(result.draft.picks.a.champ).toBe("Veigar");
  });

  it("ne remplace pas un ordre déjà validé, même si on propose le même champion", async () => {
    const s = villa();
    s.mvpOrder = { by: "b", target: "a", matchId: "last" };
    await saveState(s);
    await send("mvpOrder", { me: "b", champ: "Jinx" });
    await send("roulette", {}, 400);
    await send("impose", { me: "p", target: "a", champ: "Jinx" }, 400);
    await send("impose", { me: "p", target: "a", champ: "Garen" }, 400);
    const after = await loadState();
    expect(after.imposed).toHaveLength(1);
    expect(after.players[2].collection?.tokens.impose).toBe(1);
  });

  it("libère l'annonce et les règles à l'annulation, sans effacer un défi plus récent", async () => {
    await saveState(villa());
    const wheel = await send("drawActivity");
    expect(wheel.activity.key).toBe("theme");
    const end = await send("cancelTheme", { createdAt: 2000 });
    expect(end.active).toBeUndefined();
    expect(end.activity).toBeUndefined();
    vi.mocked(Date.now).mockReturnValue(3000);
    const token = await send("useMode", { mode: "draft" });
    expect(token.mode.key).toBe("draft");
    expect(token.players[0].collection.tokens.mode).toBe(0);
    await send("clearMode", { createdAt: 2000 }, 409);
    expect((await loadState()).draft).toBeDefined();
    const cleared = await send("clearMode", { createdAt: 3000 });
    expect(cleared.draft).toBeUndefined();
    expect(cleared.mode).toBeUndefined();
  });

  it("distingue les coffres collectifs des tirages personnels et garde les absents", async () => {
    const s = villa();
    s.players[0].roulette = { key: "Ahri", createdAt: 1 };
    s.players[0].rerolls = 1;
    await saveState(s);
    const started = await send("useMode", { mode: "roulette" });
    expect(started.players[0].deferredChest.key).toBe("Ahri");
    const rerolled = await send("roulette");
    expect(rerolled.players[0].rerolls).toBe(0);
    expect(new Set(rerolled.players.map((p: { roulette: { key: string } }) => p.roulette.key)).size).toBe(3);
    const v = await loadState();
    processMatch(v, match({ a: "Lux" }), () => undefined);
    expect(Object.keys(v.chests!.draws)).toHaveLength(3);
    processMatch(v, match({ a: "Lux", b: "Darius" }, 6000), () => undefined);
    expect(Object.keys(v.chests!.draws)).toEqual(["p"]);
    expect(v.mode?.key).toBe("roulette");
    await saveState(v);
    const ended = await send("endChests");
    expect(ended.players[0].roulette.key).toBe("Ahri");
    expect(ended.mode).toBeUndefined();
    expect(ended.active).toBeUndefined();
  });

  it("retire les contrats de toutes les actions tout en laissant finir un tirage privé", async () => {
    const s = villa();
    s.activity = { key: "contracts", createdAt: 10 };
    s.players[0].contract = { key: "clean", createdAt: 10 };
    await saveState(s);
    await send("contract", {}, 400);
    await send("resetContract", {}, 400);
    await send("useMode", { mode: "contracts" }, 400);
    await send("useMode", { mode: "constructor" }, 400);
    const result = await send("useMode", { mode: "heist", me: "b" });
    expect(result.active.key).toBe("heist");
    expect(result.players[0].contract).toBeUndefined();
    const current = await loadState();
    expect(publicView(current, "a").players[0].contract?.key).toBe("clean");
    processMatch(current, match({ a: "Lux" }), () => undefined);
    expect(current.players[0].contract).toBeUndefined();
    expect(current.heist).toBeDefined();
    expect(current.ledger.filter(entry => entry.label.startsWith("Contrat"))).toHaveLength(1);
  });
});

describe("Rencontres, thèmes et draft", () => {
  it("reporte les Quais pendant un stuff imposé et après une panne, puis tente le même lieu en premier", async () => {
    const s = villa();
    await saveState(s);
    await send("impose", { me: "b", target: "a", champ: "Garen", build: "loan" });
    const first = await loadState();
    first.players[0].collection!.pendingSpots = ["quais", "remparts"];
    await resolveSpots(first, 2200);
    expect(first.imposed).toHaveLength(1);
    expect(first.imposed![0].reason).toBe("token");
    expect(first.players[0].collection!.pendingSpots).toEqual(["quais", "remparts"]);
    processMatch(first, match({ a: "Garen" }), () => undefined);
    expect(first.imposed).toBeUndefined();
    vi.mocked(getBuilds).mockRejectedValueOnce(new Error("offline"));
    await resolveSpots(first, 5300);
    expect(first.imposed).toBeUndefined();
    expect(first.players[0].collection!.pendingSpots).toEqual(["quais", "remparts"]);
    await resolveSpots(first, 6000);
    expect(first.imposed).toMatchObject([{ reason: "map", spotId: "quais", at: 6000 }]);
    expect(first.players[0].collection!.pendingSpots).toEqual(["remparts"]);
    await saveState(first);
    await send("impose", { me: "p", target: "a", champ: "Garen", build: "loan" }, 400);
    expect((await loadState()).players[2].collection?.tokens.impose).toBe(1);
  });

  it("ne cumule jamais rencontre, stuff de carte et objectifs de poste", () => {
    for (const [items, reward] of [[[4, 5, 6], "Rencontre"], [[1, 2, 3], "Stuff de la carte"], [[], "Objectifs de rôle"]] as const) {
      const s = villa();
      s.players[2].collection!.cards[0].builds = [{ id: "card", items: [1, 2, 3] }];
      s.imposed = [{ id: "map", reason: "map", by: "map", target: "p", build: { id: "other", items: [4, 5, 6] }, at: 10 }];
      const m = match({ p: "Veigar" });
      m.participants[0].items = [...items];
      processMatch(s, m, () => undefined);
      const rewards = s.matches[0].tracked[0].rewards!;
      expect(rewards.filter(r => /Rencontre|Stuff|Objectifs/.test(r.label)).map(r => r.label)).toEqual([reward]);
      expect(s.imposed).toBeUndefined();
    }
  });

  it.each(["letter", "mirror"])("choisit un groupe réalisable et valide uniquement celui annoncé · %s", async key => {
    await saveState(villa());
    const res = await send("theme", { key });
    expect(res.theme.group).toBeTruthy();
    expect(new Set(Object.values(res.theme.recommended)).size).toBe(3);
    const s = await loadState();
    const wrong = structuredClone(s);
    const { a, b, p } = s.theme!.recommended!;
    processMatch(s, match({ a, b, p }), () => undefined);
    expect(s.ledger.filter(e => e.label.startsWith("Thème"))).toHaveLength(3);
    const out = ["Lux", "Darius"].find(c => !res.theme.fits.includes(c))!;
    wrong.players[0].collection!.cards.push(newCard(out, "capture", 1));
    processMatch(wrong, match({ a: out, p }), () => undefined);
    expect(wrong.ledger.filter(e => e.label.startsWith("Thème"))).toHaveLength(0);
  });

  it("refuse les thèmes impossibles sans dépenser le jeton", async () => {
    await saveState(villa());
    await send("useMode", { mode: "theme", theme: "assassins" }, 400);
    const s = await loadState();
    expect(s.mode).toBeUndefined();
    expect(s.theme).toBeUndefined();
    expect(s.players[0].collection!.tokens.mode).toBe(1);
  });

  it("préserve les choix validés, réserve les champions et clôture explicitement une draft partielle", async () => {
    await saveState(villa());
    const draw = await send("useMode", { mode: "draft" });
    const byA = draw.draft.picks.a.by, byB = draw.draft.picks.b.by;
    await send("draftPick", { me: byA, target: "a", champ: "Garen" });
    await send("draftPick", { me: byA, target: "a", champ: "Jinx" }, 400);
    await send("draftPick", { me: byB, target: "b", champ: "Garen" }, 400);
    const s = await loadState();
    processMatch(s, match({ p: "Veigar" }), () => undefined);
    expect(s.mode?.key).toBe("draft");
    expect(s.draft?.picks.a.champ).toBe("Garen");
    processMatch(s, match({ a: "Garen" }, 6000), () => undefined);
    expect(s.matches[0].tracked[0].counted).toBe(false);
    expect(s.draft?.picks.a.champ).toBe("Garen");
    processMatch(s, match({ p: "Veigar", a: "Garen" }, 7000), () => undefined);
    expect(s.mode?.key).toBe("draft");
    expect(Object.keys(s.draft!.picks)).toEqual(["b"]);
    await saveState(s);
    const end = await send("cancelDraft");
    expect(end.draft).toBeUndefined();
    // Two games took the pool player through the 900 Elo stop.
    expect(end.active.key).toBe("heist");
    expect(end.mode.spotId).toBe("taverne");
  });

  it("attribue +15 au donneur fixe seulement si les deux jouent leur choix ensemble", () => {
    for (const [champs, bonus] of [
      [{ a: "Garen", p: "Veigar" }, true],
      [{ a: "Garen", b: "Darius" }, false],
      [{ a: "Lux", p: "Veigar" }, false],
      [{ a: "Garen", p: "Ahri" }, false],
    ] as const) {
      const s = villa();
      s.draft = { createdAt: 1, picks: { a: { champ: "Garen", by: "p", at: 2 } } };
      processMatch(s, match(champs), () => undefined);
      const earned = s.ledger.filter(e => e.puuid === "p" && e.label.startsWith("Draft"));
      expect(earned.map(e => e.points)).toEqual(bonus ? [3] : []);
    }
  });

  it("ne rémunère pas comme sélectionneur un joueur également ciblé, quel que soit l'ordre Riot", () => {
    for (const lineup of [{ p: "Veigar", a: "Garen" }, { a: "Garen", p: "Veigar" }]) {
      const s = villa();
      s.draft = { createdAt: 1, picks: {
        a: { champ: "Garen", by: "p", at: 2 },
        p: { champ: "Urgot", by: "a", at: 2 },
      } };
      processMatch(s, match(lineup), () => undefined);
      expect(s.ledger.filter(x => x.puuid === "p" && x.label.startsWith("Draft"))).toHaveLength(0);
    }
  });

  it("l'overlay et le moteur ignorent le coffre ouvert après le début du match", () => {
    const s = villa();
    s.draft = { createdAt: 1, picks: { a: { champ: "Garen", by: "p", at: 2 } } };
    s.players[0].roulette = { key: "Ahri", createdAt: 6000 };
    vi.mocked(Date.now).mockReturnValue(605000);
    const scores = { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 };
    const view = liveView(s, s.players[0], {
      activePlayer: { riotId: "a#EUW" },
      allPlayers: [
        { riotId: "a#EUW", championName: "Garen", team: "ORDER", scores },
        { riotId: "p#EUW", championName: "Veigar", team: "ORDER", scores },
      ],
      gameData: { gameTime: 600 },
    });
    expect(view?.quests).toMatchObject([{ kind: "draft", status: "done" }]);
    expect(view?.collection?.counts).toBe(true);
    processMatch(s, match({ a: "Garen", p: "Veigar" }), () => undefined);
    expect(s.draft).toBeUndefined();
    expect(s.players[0].roulette?.key).toBe("Ahri");
  });
});

describe("Chronologie des annonces", () => {
  it("n'utilise pas le coffre différé pour un deuxième match du même lot", () => {
    const s = villa();
    s.players[0].roulette = { key: "Jinx", createdAt: 100 };
    s.theme = { key: "letter", createdAt: 1000, fits: ["Lux"] };
    vi.mocked(Date.now).mockReturnValue(12000);
    processMatch(s, match({ a: "Lux", p: "Veigar" }, 5000), () => undefined);
    expect(s.theme).toBeUndefined();
    processMatch(s, match({ a: "Lux", p: "Veigar" }, 10000), () => undefined);
    expect(s.players[0].roulette?.key).toBe("Jinx");
    expect(gameCounts(s, s.players[0], "Jinx", 10000)).toBe(false);
    expect(gameCounts(s, s.players[0], "Jinx", 12000)).toBe(true);
    processMatch(s, match({ a: "Jinx" }, 15000), () => undefined);
    expect(s.players[0].roulette).toBeUndefined();
    expect(s.ledger.filter(e => e.label.startsWith("Roulette"))).toHaveLength(2);
  });

  it("protège un ordre pendant la draft même après son annulation", async () => {
    const s = villa();
    s.imposed = [{ by: "b", target: "a", champ: "Garen", at: 10, id: "x", reason: "token" }];
    await saveState(s);
    await send("newDraft");
    vi.mocked(Date.now).mockReturnValue(8000);
    await send("cancelDraft");
    const result = await loadState();
    expect(gameCounts(result, result.players[0], "Garen", 1000)).toBe(true);
    expect(gameCounts(result, result.players[0], "Garen", 4000)).toBe(false);
    expect(gameCounts(result, result.players[0], "Garen", 10000)).toBe(true);
  });
});

describe("Sauvegardes antérieures", () => {
  it("affiche uniquement le plus ancien défi actif avec sa vraie consigne, puis restitue le suivant", async () => {
    const s = villa();
    s.theme = { key: "letter", group: "A", fits: ["Ahri", "Akali"], createdAt: 700 };
    s.mode = { by: "a", mode: "Que des yordles (Temple des lanternes)", key: "theme", at: 100 };
    s.draft = { createdAt: 800, picks: { a: { by: "p", champ: "Garen", at: 900 } } };
    s.activity = { key: "draft", createdAt: 800 };
    await saveState(s);
    const v = publicView(await loadState());
    expect(v.mode?.mode).toContain("même lettre · A");
    expect(v.mode?.spotId).toBe("temple");
    expect(v.draft).toBeUndefined();
    expect(v.activity).toBeUndefined();
    expect(v.players[0].allowed).not.toContain("Garen");
    const following = await send("clearMode");
    expect(following.active.key).toBe("draft");
    expect(following.activity.key).toBe("draft");
    expect(following.players[0].allowed).toContain("Garen");
  });

  it("sépare les coffres collectifs existants des tirages personnels plus anciens", async () => {
    const s = villa();
    s.activity = { key: "roulette", createdAt: 1500 };
    s.players[0].roulette = { key: "Ahri", createdAt: 1499 };
    s.players[1].roulette = { key: "Zed", createdAt: 1500 };
    await saveState(s);
    const restored = await loadState();
    expect(restored.chests?.draws.b.key).toBe("Zed");
    expect(restored.players[0].roulette?.key).toBe("Ahri");
    const after = await send("endChests");
    expect(after.players[0].roulette.key).toBe("Ahri");
    expect(after.active).toBeUndefined();
  });

  it("rend à LePalouf les cartes de ses anciennes captures, offertes ou non, sans doublon", async () => {
    const s = villa();
    const p = s.players[2];
    p.collection!.gifts = ["Zed"];
    s.matches.push({ id: "past", start: 5, duration: 1200, mode: "CLASSIC", notes: [], tracked: [
      { puuid: "p", champion: "Veigar", win: false, k: 3, d: 2, a: 10,
        captures: [{ champ: "Ahri", result: "gift" }, { champ: "Zed", result: "gift" }] },
    ] });
    const before = s.players[2].collection!.cards.length;
    expect(publicView(s).players[2].collection?.giftsSent).toBe(1);
    await saveState(s);
    const loaded = await loadState();
    expect(loaded.players[2].collection!.cards.map(c => c.champ).slice(before)).toEqual(["Zed", "Ahri"]);
    const after = await send("giftCard", { me: "p", target: "a", champ: "Zed" });
    expect(after.players[2].collection.giftsSent).toBe(2);
    expect(after.players[2].collection.gifts).toEqual([]);
    expect(after.leaderboard.find((t: {puuid: string}) => t.puuid === "p").cards).toBe(before + 2);
    poolCards(loaded);
    expect(loaded.players[2].collection!.cards).toHaveLength(before + 2);
    expect(after.matches[0].notes).toEqual([]);
  });
});
