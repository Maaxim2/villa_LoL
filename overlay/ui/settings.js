const $ = (id) => document.getElementById(id);
let demo = false;

async function loadPlayers(selected) {
  const server = $("server").value.trim();
  if (!server) return;
  try {
    const players = await window.villa.players(server);
    $("me").innerHTML = `<option value="">Choisis ton invocateur</option>` +
      players.map((p) => `<option value="${p.puuid}">${p.gameName.replace(/</g, "&lt;")}</option>`).join("");
    if (selected) $("me").value = selected;
  } catch (e) {
    $("me").innerHTML = `<option value="">Adresse injoignable</option>`;
  }
}

(async () => {
  const c = await window.villa.getConfig();
  $("server").value = c.server;
  $("side").value = c.side;
  await loadPlayers(c.me);
})();

$("load").onclick = () => loadPlayers($("me").value);
$("save").onclick = async () => {
  await window.villa.saveConfig({ server: $("server").value.trim(), me: $("me").value, side: $("side").value });
  $("status").textContent = "Enregistré. Lance une partie : l'overlay apparaît tout seul.";
};
$("reset").onclick = () => window.villa.resetPos();
$("demo").onclick = async () => {
  demo = !demo;
  $("demo").textContent = demo ? "Arrêter le test" : "Tester sans League";
  await window.villa.demo(demo);
};
window.villa.onStatus((s) => {
  $("status").className = `status ${s.state}`;
  $("status").textContent = s.text;
});
