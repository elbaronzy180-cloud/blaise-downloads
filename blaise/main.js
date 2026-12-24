// Blaise for computers: your own website in its own window, so every website update reaches it at once.
// The installer holds only this file, an icon and the offline page. blaise:// links open the matching screen.
const { app, BrowserWindow, Menu, session, shell } = require('electron');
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

function create() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 380, minHeight: 560, title: 'Blaise', backgroundColor: '#ffffff', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'), titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.once('ready-to-show', () => win.show());
  // Links elsewhere open in the browser, not inside Blaise.
  const outside = (url) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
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
  if (app.isPackaged) { const look = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {}); look(); setInterval(look, 6 * 3600_000); }
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
