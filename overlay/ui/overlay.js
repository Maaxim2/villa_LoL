const KIND = { roulette: "Roulette", contrat: "Contrat secret", bingo: "Bingo", theme: "Thème", impose: "Imposé" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const order = { contrat: 0, roulette: 1, theme: 2, impose: 3, bingo: 4 };
let toastTimer;
let capTimer;
const capQueue = [];
const DD = "https://ddragon.leagueoflegends.com/cdn";
const pct = (x) => `${Math.round(x * 100)} %`;

function showCaptures() {
  if (document.getElementById("capture").classList.contains("on") || !capQueue.length) return;
  const { champ, icon, kind } = capQueue.shift();
  $("cap-img").src = icon;
  $("cap-txt").textContent = `${champ} rejoint ta collection${kind === "assist" ? " (sur une assist)" : ""}`;
  $("capture").classList.add("on");
  clearTimeout(capTimer);
  capTimer = setTimeout(() => { $("capture").classList.remove("on"); setTimeout(showCaptures, 400); }, 5000);
}

function renderCollection(v) {
  const c = v.collection;
  const el = $("coll");
  if (!c) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `coll ${c.counts ? "" : "off"}`;
  if (!c.counts) {
    el.innerHTML = "Champion hors de ta collection : cette partie ne rapporte ni points ni captures.";
    return;
  }
  const icon = (champ) => `${DD}/${v.ddVersion}/img/champion/${champ}.png`;
  const item = (id) => `<img src="${DD}/${v.ddVersion}/img/item/${id}.png" alt="">`;
  const parts = [`<div class="row">Capture : kill ${pct(c.kill)} · assist ${pct(c.assist)} · garantie dans ${c.pityLeft} kill${c.pityLeft > 1 ? "s" : ""}</div>`];
  if (c.card?.builds?.length) parts.push(`<div class="row items">Stuff de ta carte : ${c.card.builds.map((b) => b.items.map(item).join("")).join(" ou ")}</div>`);
  if (c.goals) parts.push(...c.goals.map((g) => `<div class="goal ${g.ok ? "ok" : ""}"><span>${esc(g.label)}</span><span>${esc(g.value)}</span></div>`));
  if (v.captures?.length) parts.push(`<div class="row caps">Captures : ${v.captures.map((x) => `<img src="${icon(x.champ)}" alt="${esc(x.champ)}" title="${esc(x.champ)}">`).join("")}</div>`);
  el.innerHTML = parts.join("");
  for (const x of v.captures ?? []) if (x.fresh) capQueue.push({ ...x, icon: icon(x.champ) });
  showCaptures();
}

function render(v) {
  $("panel").hidden = false;
  $("title").textContent = `${v.name} · ${v.champion}`;
  const t = Math.floor(v.gameTime);
  $("clock").textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  $("kda").textContent = `${v.stats.k}/${v.stats.d}/${v.stats.a}`;
  $("cs").textContent = v.stats.csMin;
  $("kp").textContent = `${v.stats.kp}%`;
  $("vis").textContent = v.stats.vision;
  const qs = [...v.quests].sort((a, b) => order[a.kind] - order[b.kind] || (a.status === "done") - (b.status === "done"));
  // Bingo can be long: keep the open cells first, at most 6.
  let bingo = 0;
  $("quests").innerHTML = qs
    .filter((q) => q.kind !== "bingo" || bingo++ < 6)
    .map((q) => `<li class="${q.status}"><span class="ico"></span><span><span class="k">${KIND[q.kind] ?? q.kind}</span><span class="lbl">${esc(q.label)}</span>${q.detail ? `<div class="d">${esc(q.detail)}</div>` : ""}</span></li>`)
    .join("") || `<li><span class="ico"></span><span class="muted">Aucun défi en cours. Tire-en un dans l'app avant la partie.</span></li>`;
  renderCollection(v);
  if (v.fresh?.length) {
    $("toast-txt").textContent = v.fresh.join(" · ");
    $("toast").classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("on"), 5000);
  }
}

window.villa.onView(render);
