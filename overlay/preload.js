const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("villa", {
  onView: (cb) => ipcRenderer.on("view", (_e, v) => cb(v)),
  onStatus: (cb) => ipcRenderer.on("status", (_e, s) => cb(s)),
  getConfig: () => ipcRenderer.invoke("config:get"),
  saveConfig: (c) => ipcRenderer.invoke("config:save", c),
  players: (server) => ipcRenderer.invoke("players", server),
  demo: (on) => ipcRenderer.invoke("demo", on),
  onPopup: (cb) => ipcRenderer.on("popup", (_e, items) => cb(items)),
  onCollapsed: (cb) => ipcRenderer.on("collapsed", (_e, on) => cb(on)),
  mouse: (over) => ipcRenderer.send("mouse", over),
  drag: (dx, dy) => ipcRenderer.send("drag", { dx, dy }),
  dragEnd: () => ipcRenderer.send("drag:end"),
  collapse: (on) => ipcRenderer.send("collapse", on),
  resetPos: () => ipcRenderer.invoke("resetPos"),
});
