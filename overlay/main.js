const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const path = require("path");
const { getGame, demoGame } = require("./live");

const CONFIG = () => path.join(app.getPath("userData"), "config.json");
const DEFAULTS = { server: "", me: "", side: "left", hotkey: "Control+Shift+O", collapseHotkey: "Control+Shift+M", pos: null, collapsed: false };
const W = 330;
let config = { ...DEFAULTS };
let overlay, settings, tray, popup;
let visible = true;
let demoStart = 0;
let lastQuests = new Map();

function loadConfig() {
  try {
    config = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG(), "utf8")) };
  } catch {
    config = { ...DEFAULTS };
  }
}
function saveConfig(c) {
  config = { ...config, ...c, server: String(c.server ?? config.server).replace(/\/+$/, "") };
  fs.mkdirSync(path.dirname(CONFIG()), { recursive: true });
  fs.writeFileSync(CONFIG(), JSON.stringify(config, null, 2));
  placeOverlay();
}

function placeOverlay() {
  if (!overlay) return;
  const { workArea } = screen.getPrimaryDisplay();
  const h = Math.min(560, workArea.height - 40);
  let x = config.side === "right" ? workArea.x + workArea.width - W - 16 : workArea.x + 16;
  let y = workArea.y + Math.round(workArea.height * 0.18);
  // A position saved by dragging wins, as long as it is still on a screen.
  if (config.pos && screen.getAllDisplays().some((d) => inside(d.workArea, config.pos))) ({ x, y } = config.pos);
  overlay.setBounds({ x, y, width: W, height: h });
  send("collapsed", !!config.collapsed);
}
const inside = (a, p) => p.x >= a.x - W + 60 && p.x <= a.x + a.width - 60 && p.y >= a.y && p.y <= a.y + a.height - 40;

/** Popups (capture, quest done) get their own window, top centre, so they show even when the panel is reduced. */
function createPopup() {
  const { workArea } = screen.getPrimaryDisplay();
  const w = 440, h = 170;
  popup = new BrowserWindow({
    x: workArea.x + Math.round((workArea.width - w) / 2), y: workArea.y + Math.round(workArea.height * 0.1), width: w, height: h,
    frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    show: false, hasShadow: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, "preload.js") },
  });
  popup.setAlwaysOnTop(true, "screen-saver");
  popup.setIgnoreMouseEvents(true);
  popup.setVisibleOnAllWorkspaces(true);
  popup.loadFile(path.join(__dirname, "ui", "popup.html"));
}
let popupHide;
function notify(items) {
  if (!items.length || !popup || popup.isDestroyed()) return;
  popup.webContents.send("popup", items);
  if (!popup.isVisible()) popup.showInactive();
  clearTimeout(popupHide);
  // Each popup stays ~4.5 s on screen; hide the window once the queue is surely empty.
  popupHide = setTimeout(() => popup.hide(), items.length * 5000 + 6000);
}

function createOverlay() {
  overlay = new BrowserWindow({
    width: 330, height: 520, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, "preload.js") },
  });
  overlay.setAlwaysOnTop(true, "screen-saver");
  // Click-through, except over the header (drag) and its buttons: the page tells us when the mouse is there.
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.setVisibleOnAllWorkspaces(true);
  overlay.loadFile(path.join(__dirname, "ui", "overlay.html"));
  placeOverlay();
}

function openSettings() {
  if (settings && !settings.isDestroyed()) return settings.focus();
  settings = new BrowserWindow({
    width: 460, height: 640, title: "Villa LoL Overlay", autoHideMenuBar: true, backgroundColor: "#171b1f",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js") },
  });
  settings.loadFile(path.join(__dirname, "ui", "settings.html"));
}

function send(channel, payload) {
  for (const w of [overlay, settings]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}

async function tick() {
  let data = await getGame();
  const demo = !data && !!demoStart;
  if (demo) {
    const meName = (await playerName()) || "Moi";
    data = JSON.parse(JSON.stringify(demoGame((Date.now() - demoStart) / 1000)).replaceAll("__ME__", meName));
  }
  if (!data) {
    send("status", { state: "idle", text: "En attente d'une partie" });
    lastQuests.clear();
    if (overlay?.isVisible()) overlay.hide();
    return;
  }
  if (!config.server || !config.me) {
    send("status", { state: "error", text: "Ouvre les réglages : adresse de l'app et joueur" });
    return;
  }
  try {
    const r = await fetch(`${config.server}/api/live`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ me: config.me, data, demo }),
    });
    const view = await r.json();
    if (!r.ok) throw new Error(view.error || `Erreur ${r.status}`);
    // Older servers only identify fixed rosters through their role goals.
    if (view.collection) view.collection.gift ??= !!view.collection.goals;
    if (demo) {
      view.name = "Démo · " + view.name;
      view.captures = [];
    }
    // A challenge that just turned done, or a fresh capture, gets a popup.
    const fresh = view.quests.filter((q) => q.status === "done" && lastQuests.get(q.label) && lastQuests.get(q.label) !== "done");
    lastQuests = new Map(view.quests.map((q) => [q.label, q.status]));
    const dd = "https://ddragon.leagueoflegends.com/cdn/" + view.ddVersion;
    notify([
      ...(view.captures ?? []).filter((x) => x.fresh).map((x) => ({ type: "capture", gift: view.collection?.gift, champ: x.champ, kind: x.kind, aimed: x.aimed, why: x.why, icon: `${dd}/img/champion/${x.champ}.png` })),
      ...fresh.map((q) => ({ type: "quest", kind: q.kind, label: q.label })),
    ]);
    send("view", view);
    send("status", { state: "live", text: `En jeu : ${view.champion}` });
    if (visible && !overlay.isVisible()) overlay.showInactive();
  } catch (e) {
    send("status", { state: "error", text: String(e.message || e) });
  }
}

let cachedName = { me: "", name: "" };
async function playerName() {
  if (cachedName.me === config.me) return cachedName.name;
  try {
    const players = await fetchPlayers(config.server);
    cachedName = { me: config.me, name: players.find((p) => p.puuid === config.me)?.gameName || "" };
  } catch {}
  return cachedName.name;
}

async function fetchPlayers(server) {
  const r = await fetch(`${String(server).replace(/\/+$/, "")}/api/live`);
  if (!r.ok) throw new Error(`Adresse injoignable (${r.status})`);
  return (await r.json()).players;
}

function loop() {
  tick().finally(() => setTimeout(loop, 3000));
}

app.whenReady().then(() => {
  loadConfig();
  ipcMain.handle("config:get", () => config);
  ipcMain.handle("config:save", (_e, c) => saveConfig(c));
  ipcMain.handle("players", (_e, server) => fetchPlayers(server));
  ipcMain.on("mouse", (_e, over) => overlay?.setIgnoreMouseEvents(!over, { forward: true }));
  ipcMain.on("drag", (_e, d) => {
    if (!overlay) return;
    const [x, y] = overlay.getPosition();
    overlay.setPosition(Math.round(x + d.dx), Math.round(y + d.dy));
  });
  ipcMain.on("drag:end", () => {
    const [x, y] = overlay.getPosition();
    saveConfig({ pos: { x, y } });
  });
  ipcMain.on("collapse", (_e, on) => saveConfig({ collapsed: !!on }));
  ipcMain.handle("resetPos", () => saveConfig({ pos: null }));
  ipcMain.handle("demo", (_e, on) => {
    demoStart = on ? Date.now() : 0;
    tick();
  });

  createOverlay();
  createPopup();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icon.png")).resize({ width: 16, height: 16 }));
  tray.setToolTip("Villa LoL Overlay");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Afficher / masquer l'overlay (Ctrl+Maj+O)", click: toggle },
    { label: "Réduire / agrandir l'overlay (Ctrl+Maj+M)", click: collapse },
    { label: "Remettre l'overlay à sa place", click: () => saveConfig({ pos: null }) },
    { label: "Réglages", click: openSettings },
    { type: "separator" },
    { label: "Quitter", click: () => app.quit() },
  ]));
  tray.on("click", openSettings);
  globalShortcut.register(config.hotkey, toggle);
  globalShortcut.register(config.collapseHotkey, collapse);
  overlay.webContents.on("did-finish-load", () => send("collapsed", !!config.collapsed));
  if (!config.server || !config.me) openSettings();
  loop();
});

function collapse() {
  saveConfig({ collapsed: !config.collapsed });
}

function toggle() {
  visible = !visible;
  if (!visible) overlay.hide();
  else tick();
}

app.on("window-all-closed", (e) => e.preventDefault());
app.on("will-quit", () => globalShortcut.unregisterAll());
if (!app.requestSingleInstanceLock()) app.quit();
else app.on("second-instance", openSettings);
