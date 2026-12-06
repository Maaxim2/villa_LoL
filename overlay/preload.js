const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("villa", {
  onView: (cb) => ipcRenderer.on("view", (_e, v) => cb(v)),
  onStatus: (cb) => ipcRenderer.on("status", (_e, s) => cb(s)),
  getConfig: () => ipcRenderer.invoke("config:get"),
  saveConfig: (c) => ipcRenderer.invoke("config:save", c),
  players: (server) => ipcRenderer.invoke("players", server),
  demo: (on) => ipcRenderer.invoke("demo", on),
});
