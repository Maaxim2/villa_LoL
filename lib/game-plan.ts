import type { ActivityKey, CardBuild, DraftPick, Imposition, LoanBuild, Pending, Player, State } from "./types";

export type Group = { key: ActivityKey; createdAt: number };

/** The playable rule is authoritative. Wheel/map labels alone never lock a villa.
 * For saves with overlapping rules, finish the earliest announcement first. */
export function activeGroup(s: State, at = Infinity): Group | undefined {
  const groups: Group[] = [];
  if (s.theme) groups.push({ key: "theme", createdAt: s.theme.createdAt });
  if (s.draft) groups.push({ key: "draft", createdAt: s.draft.createdAt });
  if (s.heist) groups.push({ key: "heist", createdAt: s.heist.createdAt });
  if (s.chests) groups.push({ key: "roulette", createdAt: s.chests.createdAt });
  return groups.filter(g => g.createdAt <= at).sort((a, b) => a.createdAt - b.createdAt)[0];
}

/** Old collective chests used the personal slot. Separate them once so a
 * later cancellation cannot delete a personal draw. Past results stay intact. */
export function restoreActivities(s: State) {
  if (s.activity?.key === "contracts") delete s.activity;
  if (s.mode?.key === "contracts") delete s.mode;
  const at = s.activity?.key === "roulette" ? s.activity.createdAt : s.mode?.key === "roulette" ? s.mode.at : undefined;
  if (!s.chests && at != null) {
    const draws: Record<string, Pending> = {};
    for (const p of s.players) {
      if (!p.roulette || p.roulette.createdAt < at) continue;
      draws[p.puuid] = p.roulette;
      delete p.roulette;
    }
    if (Object.keys(draws).length) s.chests = { createdAt: at, draws };
  }
  const exists = (key?: string) => key === "theme" ? s.theme : key === "draft" ? s.draft : key === "heist" ? s.heist : key === "roulette" ? s.chests : undefined;
  if (s.mode && !exists(s.mode.key)) delete s.mode;
  if (s.activity && !exists(s.activity.key)) delete s.activity;
}

export function finishGroup(s: State, key: ActivityKey, now = Date.now()) {
  const group = activeGroup(s);
  // A bulk sync can contain several matches played before this announcement
  // disappeared. A resumed personal draw must not be used by any of them.
  if (group?.key === key && key !== "heist" && now > group.createdAt) {
    const pause = { from: group.createdAt, until: now };
    for (const p of s.players) if (p.roulette) (p.roulette.pauses ??= []).push(pause);
    for (const x of s.imposed ?? []) if (x.reason !== "map") (x.pauses ??= []).push(pause);
  }
  if (key === "theme") delete s.theme;
  if (key === "draft") delete s.draft;
  if (key === "heist") delete s.heist;
  if (key === "roulette") delete s.chests;
  if (s.activity?.key === key) delete s.activity;
  if (s.mode?.key === key) delete s.mode;
}

export interface GamePlan {
  group?: Group;
  reserved: boolean;
  champ?: string;
  chest?: Pending;
  draft?: DraftPick;
  order?: Imposition;
  encounter?: Imposition;
  loanBuild?: CardBuild;
}

/** One source of truth for authorizations, spending, scoring and the live overlay.
 * A group champion takes precedence without consuming the personal draw. */
export function planFor(s: State, p: Player, at = Infinity, groupPlayable = true): GamePlan {
  const group = activeGroup(s, at);
  const reserved = !!group && group.key !== "heist";
  const available = (x: Pending | Imposition) => !x.pauses?.some(period => period.from <= at && at < period.until);
  const orders = (s.imposed ?? []).filter(x => x.target === p.puuid && x.at <= at && available(x)).sort((a, b) => a.at - b.at);
  const plan: GamePlan = { group, reserved };
  let loan: LoanBuild | undefined;
  if (reserved) {
    if (groupPlayable && group.key === "theme") {
      plan.champ = s.theme?.loans?.[p.puuid];
      loan = s.theme?.loanBuilds?.[p.puuid];
    } else if (groupPlayable && group.key === "draft") {
      const pick = s.draft?.picks[p.puuid];
      if (pick?.champ && pick.at != null && pick.at <= at) {
        plan.draft = pick;
        plan.champ = pick.champ;
        loan = pick.loanBuild;
      }
    } else if (groupPlayable && group.key === "roulette") {
      const chest = s.chests?.draws[p.puuid];
      if (chest && chest.createdAt <= at) plan.chest = chest;
    }
  } else {
    const order = orders.find(x => x.reason !== "map");
    if (p.roulette && p.roulette.createdAt <= at && available(p.roulette) && (!order || p.roulette.createdAt <= order.at)) {
      plan.chest = p.roulette;
    } else if (order) {
      plan.order = order;
      plan.champ = order.champ;
      loan = order.loanBuild;
    }
  }
  if (plan.chest) {
    plan.champ = plan.chest.key;
    loan = plan.chest.loanBuild;
  }
  if (loan && loan.at <= at) plan.loanBuild = loan.build;
  if (!plan.order?.build) plan.encounter = orders.find(x => x.reason === "map");
  return plan;
}

export function orderConflict(plan: GamePlan, withBuild = false) {
  if (plan.reserved) return "Le défi collectif réserve déjà le choix du champion.";
  if (plan.chest) return "Ce joueur a déjà ouvert un coffre.";
  if (plan.order) return "Ce joueur a déjà reçu une consigne.";
  if (withBuild && plan.encounter) return "Une rencontre de la carte propose déjà un stuff à ce joueur.";
}

export function chestConflict(plan: GamePlan) {
  if (plan.reserved && !plan.chest) return "Le défi collectif réserve déjà le choix du champion.";
  if (plan.order) return "Une consigne est déjà en cours pour ta prochaine partie.";
}
