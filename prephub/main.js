// Prep Hub for Windows. The screens come from the installer and are shown under the app's own web address, so sign-in and the server treat it as Prep Hub.
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require("electron");
const path = require("path");
const { autoUpdater } = require("electron-updater");
const { makeHandler, APP_HOST } = require("./offline");

const SIGN_IN = /^https:\/\/(accounts\.google\.com|[a-z0-9-]+\.firebaseapp\.com)\//;
let win = null;

function open() {
  win = new BrowserWindow({ width: 1200, height: 800, minWidth: 380, minHeight: 600, backgroundColor: "#ffffff", icon: path.join(__dirname, "icon.png"), title: "Prep Hub", webPreferences: { contextIsolation: true, sandbox: true } });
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
  win.on("closed", () => { win = null; });
  void win.loadURL(`https://${APP_HOST}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle("https", makeHandler({ appDir: path.join(__dirname, "app"), cacheDir: path.join(app.getPath("userData"), "offline"), network: (req) => net.fetch(req, { bypassCustomProtocolHandlers: true }) }));
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(["media", "clipboard-sanitized-write", "fullscreen"].includes(permission)));
    open();
    // a newer version is downloaded in the background and installed when the app is next closed
    if (app.isPackaged) { const check = () => autoUpdater.checkForUpdatesAndNotify().catch((e) => console.error("[update]", e.message)); void check(); setInterval(check, 6 * 3600_000); }
  });
}
