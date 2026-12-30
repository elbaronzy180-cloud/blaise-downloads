// Prep Hub for Windows. The screens come from the installer and are shown under the app's own web address, so sign-in and the server treat it as Prep Hub.
const { app, BrowserWindow, Menu, nativeTheme, net, protocol, session, shell } = require("electron");
const path = require("path");
const { autoUpdater } = require("electron-updater");
const { makeHandler, APP_HOST } = require("./offline");
const background = require("./background");

const APP_ID = "com.froxlyn.prephub.desktop";
const SIGN_IN = /^https:\/\/(accounts\.google\.com|[a-z0-9-]+\.firebaseapp\.com)\//;
let win = null;
// The window bar takes the app's own colour. The page announces it (its theme colour follows light or dark).
const BAR_H = 41; // the height of the app's top bar
const darkPc = () => nativeTheme.shouldUseDarkColors;
const overlay = (color) => {
  const n = parseInt(color.slice(1, 7), 16), light = ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 140;
  return { color, symbolColor: light ? "#191919" : "#f2f2f2", height: BAR_H };
};
// The page fills the whole window, so it says which parts the window is dragged by.
const DRAG = `[data-dz="bar"]{-webkit-app-region:drag;padding-right:calc(100vw - env(titlebar-area-width, 100vw) + 10px)!important}
[data-dz="bar"] [role="button"]{-webkit-app-region:no-drag}
body::before{content:"";position:fixed;top:0;left:0;width:env(titlebar-area-width, 100%);height:6px;z-index:2147483647;-webkit-app-region:drag}`;

// A link to the app (nsmqprephub://edubot) opens that screen. Only the path is taken from it, never another address.
const linkIn = (argv) => argv.find((a) => /^nsmqprephub:/i.test(a));
function address(link) {
  const url = new URL(`https://${APP_HOST}/`);
  if (link) { const [path, query = ""] = link.replace(/^nsmqprephub:[/\\]*/i, "").split("#")[0].split("?"); url.pathname = path; url.search = query; }
  return url.href;
}

function open(link) {
  const first = darkPc() ? "#191919" : "#ffffff";
  win = new BrowserWindow({ width: 1200, height: 800, minWidth: 380, minHeight: 600, backgroundColor: first, titleBarStyle: "hidden", titleBarOverlay: overlay(first), icon: path.join(__dirname, "icon.png"), title: "Prep Hub", webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, "preload.js") } });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (SIGN_IN.test(url) || url === "about:blank") return { action: "allow" };
    if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).hostname === APP_HOST || SIGN_IN.test(url)) return;
    event.preventDefault();
    if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
  });
  win.webContents.on("did-change-theme-color", (_e, color) => {
    if (/^#[0-9a-f]{6}/i.test(color || "")) { win.setTitleBarOverlay(overlay(color)); win.setBackgroundColor(color); }
  });
  win.webContents.on("did-finish-load", () => { if (new URL(win.webContents.getURL()).hostname === APP_HOST) void win.webContents.insertCSS(DRAG); });
  background.watch(win);
  win.on("closed", () => { win = null; });
  void win.loadURL(address(link));
}

/** Brings the window forward, or makes one if it was closed, and goes to the linked screen. */
function show(link) {
  if (!win) return open(link);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (link) void win.loadURL(address(link));
}

// Windows shows a notification only for a program it can name; the Store copy is already named by its package
if (!process.windowsStore) app.setAppUserModelId(APP_ID);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_event, argv) => show(linkIn(argv)));
  // with notifications on, closing the window leaves Prep Hub by the clock so they keep arriving
  app.on("window-all-closed", () => { if (!background.stays()) app.quit(); });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle("https", makeHandler({ appDir: path.join(__dirname, "app"), cacheDir: path.join(app.getPath("userData"), "offline"), network: (req) => net.fetch(req, { bypassCustomProtocolHandlers: true }) }));
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(["media", "clipboard-sanitized-write", "fullscreen", "notifications"].includes(permission)));
    const hidden = background.start({ open: show });
    // started with Windows: stay by the clock, with no window in the way
    if (!hidden) open(linkIn(process.argv));
    // a newer version is downloaded in the background and installed when the app is next closed
    // (the Microsoft Store updates its own copy)
    if (app.isPackaged && !process.windowsStore) {
      const check = () => autoUpdater.checkForUpdatesAndNotify().catch((e) => console.error("[update]", e.message));
      void check(); setInterval(check, 6 * 3600_000);
      // by the clock the app is rarely quit, so an update is put in place at a time when no window is open
      let ready = false;
      autoUpdater.on("update-downloaded", () => { ready = true; });
      setInterval(() => { if (ready && !BrowserWindow.getAllWindows().length) { background.markQuietRestart(); autoUpdater.quitAndInstall(true, true); } }, 15 * 60_000);
    }
  });
}
