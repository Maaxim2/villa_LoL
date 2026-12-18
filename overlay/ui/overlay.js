const KIND = { roulette: "Roulette", heist: "Casse", draft: "Draft", contrat: "Ancien défi", theme: "Thème", impose: "Imposé", encounter: "Rencontre" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const order = { heist: 0, draft: 1, roulette: 2, theme: 3, impose: 4, encounter: 5, contrat: 6 };
const DD = "https://ddragon.leagueoflegends.com/cdn";
const pct = (x) => `${(x * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;

function renderCollection(v) {
  const c = v.collection;
  const el = $("coll");
  if (!c) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `coll ${c.counts ? "" : "off"}`;
  if (!c.counts) {
    el.textContent = "Partie hors période ou champion non autorisé. Aucun point ni capture.";
    return;
  }
  const icon = (champ) => `${DD}/${v.ddVersion}/img/champion/${champ}.png`;
  const item = (id) => `<img src="${DD}/${v.ddVersion}/img/item/${id}.png" alt="">`;
  const capped = v.captures?.length >= (c.max ?? (c.gift ? 1 : 3));
  const parts = [capped
    ? '<div class="row">Plafond atteint · reprise à la prochaine partie</div>'
    : `<div class="row">Capture · kill ${pct(c.kill)} · assist ${pct(c.assist)} · garantie dans ${c.pityLeft} participation${c.pityLeft > 1 ? "s" : ""}</div>`];
  if (v.captures?.length) parts.push(`<div class="row caps">${c.gift ? "À offrir" : "Captures"} · en attente de synchro ${v.captures.map((x) => `<img src="${icon(x.champ)}" alt="${esc(x.champ)}" title="${esc(x.champ)}">`).join("")}</div>`);
  if (!capped && c.bonus?.length) parts.push(`<div class="row bonus">${c.bonus.map(esc).join(" · ")}</div>`);
  const build = (b) => "<span>" + b.items.map(item).join("") + "</span>" + (b.runes?.primaryNames?.[0] ? ` · ${esc(b.runes.primaryNames[0])}` : "");
  if (c.imposedBuild) parts.push(`<div class="row items">Imposé · ${build(c.imposedBuild)}</div>`);
  else if (c.loanBuild) parts.push(`<div class="row items">Prêt · ${build(c.loanBuild)}</div>`);
  else if (c.card?.builds?.length) parts.push(`<div class="row items">Carte · ${c.card.builds.map(build).join(" ou ")}</div>`);
  if (c.encounter) parts.push(`<div class="row items">Rencontre · ${build(c.encounter)}</div>`);
  if (c.goals) parts.push(...c.goals.map((g) => `<div class="goal ${g.ok ? "ok" : ""}"><span>${esc(g.label)}</span><span>${esc(g.value)}</span></div>`));
  el.innerHTML = parts.join("");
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
  $("quests").innerHTML = qs
    .map((q) => `<li class="${q.status}"><span class="ico"></span><span><span class="k">${KIND[q.kind] ?? q.kind}</span><span class="lbl">${esc(q.label)}</span>${q.detail ? `<div class="d">${esc(q.detail)}</div>` : ""}</span></li>`)
    .join("") || `<li><span class="ico"></span><span class="muted">Aucun défi en cours. Tire-en un dans l'app avant la partie.</span></li>`;
  renderCollection(v);
  const done = v.quests.filter((q) => q.status === "done").length;
  $("count").textContent = `◆ ${done}/${v.quests.length}`;
  fitPanel();
}

// A pool, its goals, the encounter and all three quests can share 330 × 560.
// Compact the spacing before scaling long lists of unlocked builds.
function fitPanel() {
  const panel = $("panel");
  panel.classList.remove("compact");
  panel.style.zoom = "";
  const available = window.innerHeight - 8;
  if (panel.offsetHeight <= available) return;
  panel.classList.add("compact");
  if (panel.offsetHeight > available) panel.style.zoom = String(available / panel.offsetHeight);
}

window.addEventListener("resize", fitPanel);
document.fonts.ready.then(fitPanel);
window.villa.onView(render);

/* Collapse */
let collapsed = false;
function setCollapsed(on) {
  collapsed = on;
  document.body.classList.toggle("collapsed", on);
  fitPanel();
  $("reduce").textContent = on ? "+" : "–";
  $("reduce").title = on ? "Agrandir (Ctrl+Maj+M)" : "Réduire (Ctrl+Maj+M)";
}
window.villa.onCollapsed(setCollapsed);
$("reduce").addEventListener("click", (e) => { e.stopPropagation(); window.villa.collapse(!collapsed); });

/* Drag: the window is click-through, except while the mouse is over the header. */
const head = $("head");
let drag = null;
head.addEventListener("mouseenter", () => window.villa.mouse(true));
head.addEventListener("mouseleave", () => { if (!drag) window.villa.mouse(false); });
head.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest(".mini")) return;
  drag = { x: e.screenX, y: e.screenY, moved: false };
  head.setPointerCapture(e.pointerId);
  head.classList.add("dragging");
});
head.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
  if (!dx && !dy) return;
  drag.x = e.screenX; drag.y = e.screenY; drag.moved = true;
  window.villa.drag(dx, dy);
});
const endDrag = (e) => {
  if (!drag) return;
  if (drag.moved) window.villa.dragEnd();
  drag = null;
  head.classList.remove("dragging");
  if (!head.matches(":hover")) window.villa.mouse(false);
};
head.addEventListener("pointerup", endDrag);
head.addEventListener("pointercancel", endDrag);
head.addEventListener("dblclick", () => window.villa.collapse(!collapsed));
