import { getBuilds } from "./builds";
import { cardOf, champKey } from "./collection";
import type { CardBuild, LoanBuild, Player, State } from "./types";

/** One lookup per champion in a batch, including failures. The same patch cache
 * as the card shop is used. A fallback is not the most played build. */
export function buildLookup() {
  const requests = new Map<string, Promise<CardBuild | undefined>>();
  async function best(champ: string): Promise<CardBuild | undefined> {
    let timer: ReturnType<typeof setTimeout> | number | undefined;
    try {
      const stats = await Promise.race([
        getBuilds(champ),
        new Promise<undefined>(resolve => { timer = setTimeout(resolve, 8000); }),
      ]);
      if (!stats || stats.source === "ddragon") return;
      const b = [...stats.builds].filter(x => x.items.length >= 3).sort((a, b) => (b.play ?? 0) - (a.play ?? 0))[0];
      if (b) return { id: b.id, items: b.items, ...(b.runes ? { runes: b.runes } : {}) };
    } catch {
      // The next sync can retry. A missing build never cancels a draw.
    } finally {
      clearTimeout(timer);
    }
  }
  return (champ: string) => {
    const key = champKey(champ);
    if (!requests.has(key)) requests.set(key, best(champ));
    return requests.get(key)!;
  };
}

/** Freeze the actual build on the instruction. A retry is dated when it is
 * announced, never at the earlier draw or during scoring of an old game. */
export async function fillLoanBuilds(state: State, lookup = buildLookup()) {
  if (!state.collectionOn) return;
  const jobs: Promise<void>[] = [];
  function need(p: Player, champ: string | undefined, previous: LoanBuild | undefined,
    set: (loan: LoanBuild) => void, imposed?: CardBuild) {
    if (!champ || previous || cardOf(p, champ)) return;
    const job = imposed ? Promise.resolve(imposed) : lookup(champ);
    jobs.push(job.then(build => {
      if (build) set({ build, at: Date.now() });
    }));
  }
  for (const p of state.players) {
    for (const chest of [p.roulette, state.chests?.draws[p.puuid]]) {
      if (chest) need(p, chest.key, chest.loanBuild, b => { chest.loanBuild = b; });
    }
    const pick = state.draft?.picks[p.puuid];
    if (pick) need(p, pick.champ, pick.loanBuild, b => { pick.loanBuild = b; });
    const theme = state.theme;
    if (theme) need(p, theme.loans?.[p.puuid], theme.loanBuilds?.[p.puuid], b => { (theme.loanBuilds ??= {})[p.puuid] = b; });
    for (const x of state.imposed ?? []) {
      if (x.target === p.puuid && x.reason !== "map") need(p, x.champ, x.loanBuild, b => { x.loanBuild = b; }, x.build);
    }
  }
  await Promise.all(jobs);
}
