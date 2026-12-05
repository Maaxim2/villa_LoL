const KIND = { roulette: "Roulette", contrat: "Contrat secret", bingo: "Bingo", theme: "Thème", malus: "Malus" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const order = { contrat: 0, roulette: 1, theme: 2, malus: 3, bingo: 4 };
let toastTimer;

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
  if (v.fresh?.length) {
    $("toast-txt").textContent = v.fresh.join(" · ");
    $("toast").classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("on"), 5000);
  }
}

window.villa.onView(render);
