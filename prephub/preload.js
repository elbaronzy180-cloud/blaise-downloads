// The one thing the app's screens may ask of the PC app: its notification settings.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("prephubDesktop", {
  getSettings: () => ipcRenderer.invoke("desktop:settings"),
  setSettings: (patch) => ipcRenderer.invoke("desktop:settings", patch),
});
