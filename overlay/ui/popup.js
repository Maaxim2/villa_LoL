const KIND = { roulette: "Coffre", heist: "Casse", draft: "Draft", contrat: "Ancien défi", theme: "Thème", impose: "Imposé", encounter: "Rencontre" };
const $ = (id) => document.getElementById(id);
const queue = [];
let busy = false;

function show(p) {
  const pop = $("pop");
  pop.className = `pop ${p.type}`;
  const art = $("art");
  art.replaceChildren();
  const ring = document.createElement("span");
  ring.className = "ring";
  if (p.type === "capture") {
    const img = document.createElement("img");
    img.src = p.icon;
    img.alt = "";
    art.append(img, ring);
    $("kicker").textContent = p.gift ? "Capture · copie à offrir" : "Capture !";
    $("main").textContent = p.champ;
    const swap = p.aimed ? (p.why === "wild" ? `Capture sauvage à la place de ${p.aimed} · ` : `${p.aimed} déjà possédé · `) : "";
    $("sub").textContent = `${swap}${p.kind === "assist" ? "Assist · " : ""}À confirmer à la Synchro`;
  } else {
    const gem = document.createElement("span");
    gem.className = "gem";
    art.append(gem, ring);
    $("kicker").textContent = "Quête terminée";
    $("main").textContent = p.label;
    $("sub").textContent = `${KIND[p.kind] ?? "Défi"} · confirmé à la Synchro`;
  }
  void pop.offsetWidth; // restart the animation
  pop.classList.add("on");
}

function next() {
  if (busy || !queue.length) return;
  busy = true;
  show(queue.shift());
  setTimeout(() => {
    $("pop").classList.replace("on", "off");
    setTimeout(() => { busy = false; next(); }, 400);
  }, 4500);
}

window.villa.onPopup((items) => { queue.push(...items); next(); });
