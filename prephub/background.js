// Prep Hub in the background: the tray icon, the sign-in it borrows from the app's screens, and the Windows notifications.
const { app, ipcMain, Menu, nativeImage, net, Notification, safeStorage, shell, Tray } = require("electron");
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");
const { createNotifier } = require("./notify");
const { APP_HOST } = require("./offline");

const API = (!app.isPackaged && process.env.PREPHUB_API) || "https://go.prephub.froxlyn.com/api";
const STARTUP = "PrepHub"; // the name the installer's "start with Windows" box writes

let tray = null, notifier = null, openApp = () => {}, token = null, quitting = false;
const shown = new Set(); // Windows drops a click on a notification that has been thrown away

const file = (name) => path.join(app.getPath("userData"), name);
const readJson = (name, fallback) => { try { return JSON.parse(fs.readFileSync(file(name), "utf8")); } catch { return fallback; } };
const writeJson = (name, value) => { try { fs.writeFileSync(file(name), JSON.stringify(value)); } catch (e) { console.error("[notify] not saved", e.message); } };
const settings = () => ({ notify: true, ...readJson("desktop.json", {}) });
const keep = (patch) => writeJson("desktop.json", { ...settings(), ...patch });
const onWindows = process.platform === "win32";
// the Microsoft Store copy cannot add itself to Windows start-up this way, so it does not offer to
const canStart = onWindows && !process.windowsStore;
const startsWithWindows = () => canStart && !!app.getLoginItemSettings().launchItems?.some((i) => i.name === STARTUP);
const setStartsWithWindows = (on) => { if (canStart) app.setLoginItemSettings({ openAtLogin: on, name: STARTUP, args: ["--startup"] }); };

// the sign-in is kept sealed by Windows, so notifications go on after a restart of the PC
function loadToken() { try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(fs.readFileSync(file("session.bin"))) : null; } catch { return null; } }
function setToken(next) {
  if (next === token) return;
  token = next;
  try {
    if (!next) fs.rmSync(file("session.bin"), { force: true });
    else if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(file("session.bin"), safeStorage.encryptString(next));
  } catch (e) { console.error("[notify] sign-in not kept", e.message); }
  if (settings().notify) notifier.start(token);
}

/** Reads the sign-in the app's own screens hold. */
async function readSignIn(win) {
  if (win.isDestroyed() || win.webContents.isLoading()) return;
  try {
    if (new URL(win.webContents.getURL()).hostname !== APP_HOST) return;
    const raw = await win.webContents.executeJavaScript('window.localStorage.getItem("nsmq:token")');
    let value = raw;
    try { value = JSON.parse(raw); } catch { /* older copies kept the token as it is */ }
    setToken(typeof value === "string" && value ? value : null);
  } catch { /* the window is closing */ }
}

function watch(win) {
  const timer = setInterval(() => void readSignIn(win), 3000);
  let read = false;
  win.webContents.on("did-finish-load", () => void readSignIn(win));
  // one last look as the window closes, so signing out and closing at once is not missed
  win.on("close", (event) => {
    if (read || quitting) return;
    event.preventDefault();
    read = true;
    void Promise.race([readSignIn(win), new Promise((done) => setTimeout(done, 1500))]).finally(() => {
      win.destroy();
      if (stays() && !settings().hintShown) { keep({ hintShown: true }); show({ title: "Prep Hub is still running", body: "Notifications keep arriving. To turn them off, click the Prep Hub icon by the clock.", link: "" }, false); }
    });
  });
  win.on("closed", () => clearInterval(timer));
}

function show(n, opens = true) {
  const note = new Notification({ title: n.title, body: n.body, icon: path.join(__dirname, "icon.png") });
  shown.add(note);
  note.on("close", () => shown.delete(note));
  if (opens) note.on("click", () => {
    shown.delete(note);
    if (/^https?:/i.test(n.link)) void shell.openExternal(n.link);
    else openApp(`nsmqprephub://${n.link || "notifications"}`);
  });
  note.show();
}

function menu() {
  return Menu.buildFromTemplate([
    { label: "Open Prep Hub", click: () => openApp() },
    { type: "separator" },
    { label: "Windows notifications", type: "checkbox", checked: settings().notify, click: (item) => apply({ notify: item.checked }) },
    ...(canStart ? [{ label: "Start with Windows", type: "checkbox", checked: startsWithWindows(), click: (item) => apply({ startWithWindows: item.checked }) }] : []),
    { type: "separator" },
    { label: "Quit Prep Hub", click: () => app.quit() },
  ]);
}

function showTray() {
  if (tray) return tray.setContextMenu(menu());
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icon.png")).resize({ width: 16, height: 16 }));
  tray.setToolTip("Prep Hub");
  tray.setContextMenu(menu());
  tray.on("click", () => openApp());
}

const current = () => ({ notify: settings().notify, startWithWindows: startsWithWindows(), canStartWithWindows: canStart });

function apply(patch) {
  if (typeof patch?.startWithWindows === "boolean") setStartsWithWindows(patch.startWithWindows);
  if (typeof patch?.notify === "boolean") {
    keep({ notify: patch.notify });
    if (patch.notify) notifier.start(token);
    else {
      notifier.stop();
      writeJson("notifications.json", { account: null, seen: [] }); // turning it on again does not replay what came while it was off
      // turned off from the tray with no window open: nothing is left to stay for
      if (!require("electron").BrowserWindow.getAllWindows().length) app.quit();
    }
  }
  if (settings().notify) showTray();
  else if (tray) { tray.destroy(); tray = null; }
  return current();
}

/** True while closing the window should leave Prep Hub running. */
const stays = () => !quitting && settings().notify;

/** Returns true when this start should stay out of sight (started with Windows, or restarted after a quiet update). */
function start({ open }) {
  openApp = open;
  // test runs on Linux have no keyring; the real app is Windows only
  if (!app.isPackaged && process.platform === "linux" && process.env.PREPHUB_API) safeStorage.setUsePlainTextEncryption(true);
  app.on("before-quit", () => { quitting = true; });
  const origin = API.replace(/\/api\/?$/, "");
  notifier = createNotifier({
    get: async (route, t) => {
      const res = await net.fetch(`${API}${route}`, { headers: { authorization: `Bearer ${t}` }, bypassCustomProtocolHandlers: true, cache: "no-store" });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    connect: (t, poke) => {
      const socket = io(origin, { auth: { token: t }, transports: ["websocket", "polling"], reconnectionDelay: 5000, reconnectionDelayMax: 60_000 });
      for (const event of ["connect", "feed:notification_new", "feed:broadcast"]) socket.on(event, poke);
      return () => socket.close();
    },
    show,
    load: () => readJson("notifications.json", { account: null, seen: [] }),
    save: (state) => writeJson("notifications.json", state),
    log: (m) => console.error("[notify]", m),
  });
  ipcMain.handle("desktop:settings", (event, patch) => (new URL(event.senderFrame.url).hostname === APP_HOST ? apply(patch) : null));
  // an install from before this kept the start-up entry without its mark
  if (startsWithWindows()) setStartsWithWindows(true);
  token = loadToken();
  if (settings().notify) { showTray(); notifier.start(token); }
  const quietRestart = fs.existsSync(file("restart-quiet"));
  fs.rmSync(file("restart-quiet"), { force: true });
  return settings().notify && (quietRestart || process.argv.includes("--startup"));
}

/** A downloaded update is normally installed on quitting, which a tray app rarely does: do it when no window is open. */
function markQuietRestart() { writeJson("restart-quiet", true); }

module.exports = { start, watch, stays, markQuietRestart };
