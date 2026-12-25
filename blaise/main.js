// Blaise for computers: your own website in its own window, so every website update reaches it at once.
// The installer holds only this file, an icon and the offline page. blaise:// links open the matching screen.
const { app, BrowserWindow, Menu, nativeTheme, session, shell } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

// (The address can be changed only while developing, never in an installed copy.)
const HOME = (!app.isPackaged && process.env.BLAISE_URL) || 'https://blaise.froxlyn.com/app';
const SITE = new URL(HOME).origin;
const ours = (url) => { try { return new URL(url).origin === SITE; } catch { return false; } };
const routeOf = (link) => { try { const u = new URL(link); return '/' + [u.host, u.pathname.replace(/^\/+/, '')].filter(Boolean).join('/') + u.search; } catch { return '/'; } };
const urlOf = (route) => (route && route !== '/' ? HOME + route : HOME);
if (process.defaultApp) app.setAsDefaultProtocolClient('blaise', process.execPath, [path.resolve(process.argv[1] || '.')]); else app.setAsDefaultProtocolClient('blaise');

let win = null;
const linkIn = (argv) => argv.find((a) => a.startsWith('blaise://'));
let pending = linkIn(process.argv) ? routeOf(linkIn(process.argv)) : '/';
const open = (route = '/') => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); if (route !== '/') win.loadURL(urlOf(route)); };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => open(linkIn(argv) ? routeOf(linkIn(argv)) : '/'));
  app.on('open-url', (e, url) => { e.preventDefault(); if (win) open(routeOf(url)); else pending = routeOf(url); });
}

// The title bar takes the page's own colour, so the window looks like one piece. Only the three window buttons sit
// on top of it; a strip the same height under them is where the window is dragged from.
const BAR = 34;
const frame = process.platform === 'win32';
const inkFor = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 140 ? '#1a1a1a' : '#f2f2f2'; };
const overlay = (hex) => ({ color: hex, symbolColor: inkFor(hex), height: BAR });
const STRIP = `body{box-sizing:border-box;padding-top:${BAR}px}body::before{content:"";position:fixed;top:0;left:0;right:0;height:${BAR}px;-webkit-app-region:drag;z-index:2147483646}`;
function paint(hex) { if (!frame || !win || !/^#[0-9a-fA-F]{6}$/.test(hex || '')) return; try { win.setTitleBarOverlay(overlay(hex)); win.setBackgroundColor(hex); } catch {} }

// "Check for updates" in the page asks with a blaise://check-updates link and is told how it goes. A found update
// downloads by itself; choosing Restart (blaise://restart-to-update) puts it in place at once.
let ready = false, asked = false;
const say = (state, extra = {}) => { if (win) win.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('blz-update',{detail:${JSON.stringify({ state, version: app.getVersion(), ...extra })}}))`, true).catch(() => {}); };
autoUpdater.on('update-available', (i) => say('downloading', { percent: 0, next: i.version }));
autoUpdater.on('download-progress', (p) => say('downloading', { percent: Math.round(p.percent) }));
autoUpdater.on('update-downloaded', (i) => { ready = true; say('ready', { next: i.version }); });
autoUpdater.on('update-not-available', () => { if (asked) say('latest'); });
autoUpdater.on('error', () => { if (asked) say('failed'); });
function command(url) {
  if (url.startsWith('blaise://restart-to-update')) { if (ready) autoUpdater.quitAndInstall(true, true); return true; }
  if (!url.startsWith('blaise://check-updates')) return false;
  if (!app.isPackaged || process.windowsStore) { say('latest'); return true; } /* the Microsoft Store updates its own copy */
  if (ready) { say('ready'); return true; }
  asked = true; say('checking'); autoUpdater.checkForUpdates().catch(() => say('failed')); return true;
}

function create() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 380, minHeight: 560, title: 'Blaise', backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1a1a' : '#ffffff', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'), titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : frame ? 'hidden' : 'default', ...(frame ? { titleBarOverlay: overlay(nativeTheme.shouldUseDarkColors ? '#1a1a1a' : '#ffffff') } : {}),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.once('ready-to-show', () => win.show());
  if (frame) {
    win.webContents.on('dom-ready', () => {
      win.webContents.insertCSS(STRIP).catch(() => {});
      win.webContents.executeJavaScript("(document.querySelector('meta[name=theme-color]')||{}).content || getComputedStyle(document.body).backgroundColor", true)
        .then((c) => { const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c || ''); paint(m ? '#' + m.slice(1).map((v) => (+v).toString(16).padStart(2, '0')).join('') : c); }).catch(() => {});
    });
    win.webContents.on('did-change-theme-color', (_e, color) => paint(color));
  }
  // Links elsewhere open in the browser, not inside Blaise.
  const outside = (url) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { if (!(ours(win.webContents.getURL()) && command(url))) outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  // No connection and nothing kept yet: say so, with a way to try again.
  win.webContents.on('did-fail-load', (_e, code, _d, url, isMainFrame) => { if (isMainFrame && code !== -3 && ours(url)) win.loadFile(path.join(__dirname, 'offline.html'), { query: { to: url } }); });
  win.loadURL(urlOf(pending)); pending = '/';
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  // Only Blaise itself may use the microphone, notifications and the clipboard.
  const allowed = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((contents, permission, done) => done(allowed.has(permission) && ours(contents.getURL())));
  session.defaultSession.setPermissionCheckHandler((_c, permission, origin) => allowed.has(permission) && ours(origin));
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  else Menu.setApplicationMenu(null);
  create();
  // A newer window program is fetched quietly and put in place when Blaise is closed. The website itself needs none of this.
  if (app.isPackaged && !process.windowsStore) { const look = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {}); look(); setInterval(look, 6 * 3600_000); }
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
