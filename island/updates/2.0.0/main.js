const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, shell, clipboard, dialog, screen, Notification, nativeImage, session, powerMonitor } = require('electron');
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const Store = require('./store.js'), FileIndex = require('./files.js'), Bridge = require('./bridge.js'), Island = require('./island.js'), Core = require('./core.js');
const { Weather } = require('./weather.js'), { Econ, eventLink } = require('./econ.js'), { News, linkOk } = require('./news.js'), { Quick } = require('./quick.js'), U = require('./update.js'), { Feed } = require('./feed.js');
const { createDock } = require('./dockmain.js');
let dock = null, restored = false;
const WIN = process.platform === 'win32';
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('daybar.island');
app.commandLine.appendSwitch('no-proxy-server'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND'); // the window itself stays offline

const asset = n => { const p = path.join(__dirname, n); return fs.existsSync(p) || !require.main ? p : path.join(path.dirname(require.main.filename), n); };
const script = path.join(__dirname, 'bridge.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
let win, tray, store, data = null, dirty = null, rect = null, inside = false, media = { active: false }, art = '', artKey = '', full = false;
let quick, weather, econ, news, feed, index, bridges = [], open = false, tucked = false;

const send = (c, d) => { if (win && !win.isDestroyed()) win.webContents.send(c, d); };
const set = () => ({ ...Island.DEF, ...((data || {}).settings || {}) });
const area = () => screen.getPrimaryDisplay().workArea;
function place() { if (!win || win.isDestroyed()) return; const b = Island.frame(area()); win.setBounds(b); }
function top() { if (win && !win.isDestroyed() && win.isVisible()) { win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop(); } }
// Clicks pass through the empty part of the window; only the island itself takes them.
function pointer() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const now = Island.over(screen.getCursorScreenPoint(), win.getBounds(), rect);
  if (now !== inside) { inside = now; win.setIgnoreMouseEvents(!now); send('pointer', now); if (now) top(); }
}
function visible() { if (dock) dock.full(!!full && set().fullHide); if (!win) return; const hide = tucked || (full && set().fullHide && !open); if (hide && win.isVisible()) win.hide(); else if (!hide && !win.isVisible()) { win.showInactive(); top(); } }
function summon(view) { tucked = false; open = true; visible(); win.show(); top(); win.focus(); send('summon', view || 'search'); }

const touch = () => { if (dirty || !data) return; dirty = setTimeout(flush, 250); };
function flush() { clearTimeout(dirty); dirty = null; if (!data) return true; try { store.save(data); return true; } catch { send('flash', "Couldn't save. Check your disk space."); return false; } }

function apply() {
  const s = set();
  if (WIN && app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!s.startup });
  globalShortcut.unregisterAll(); let ok = false; try { ok = globalShortcut.register(s.shortcut, () => summon('search')); } catch {}
  weather.set(s.place, true); econ.set(!!s.markets); news.enable(s.markets && open ? ['delta', 'trump', 'bloomberg', 'wsj'] : []); feed.set(true);
  return { shortcutOk: ok };
}

function sendMedia(m) {
  if (!m) m = { active: false };
  if (m.active) { if (m.key === artKey) delete m.art; else artKey = m.key; } else artKey = '';
  if (m.art !== undefined) art = m.art; if (!m.active) art = '';
  media = { ...m, art }; delete media.key; send('media', media); return media;
}
async function pollMedia(b) { if (app.isQuitting) return; if (WIN) sendMedia(await b.ask('state')); setTimeout(() => pollMedia(b), b.fails >= 3 ? 60000 : media.active ? 2000 : 5000); }
const isFile = p => typeof p === 'string' && path.isAbsolute(p) && !/^\\\\/.test(p) && fs.existsSync(p);
const toast = (title, body) => { if (Notification.isSupported()) { const n = new Notification({ title, body, icon: asset('icon.png') }); n.on('click', () => summon('home')); n.show(); } };

const h = (c, f) => ipcMain.handle(c, (e, ...a) => e.sender === win.webContents ? f(...a) : null);
function handlers(mediaBridge) {
  h('load', () => { const d = store.load(); data = d; return { data: d, recovered: store.recovered, media, quick: quick.state(), weather: weather.state(), econ: econ.state(), news: news.state(), version: global.daybarBoot ? global.daybarBoot.version : app.getVersion(), windows: WIN }; });
  h('save', (d, now) => { data = d; if (now) return flush(); touch(); return true; });
  h('settings', () => apply());
  h('rect', (r, isOpen) => { if (r && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(r[k]))) rect = r; if (!!isOpen !== open) { open = !!isOpen; news.enable(set().markets && open ? ['delta', 'trump', 'bloomberg', 'wsj'] : []); quick.use({ quick: true, full: true }); if (open) quick.tick(); visible(); } return true; });
  h('keys', on => { if (on) { win.show(); win.focus(); } else if (win.isFocused()) win.blur(); });
  h('search', async q => ({ items: await index.search(String(q), (data || {}).opened || {}, 8), ready: index.ready }));
  h('open', async p => isFile(p) ? await shell.openPath(p) : 'This file has been moved or deleted.');
  h('reveal', p => { if (isFile(p)) shell.showItemInFolder(p); });
  h('copy', t => clipboard.writeText(String(t)));
  h('media', async c => ['play', 'pause', 'next', 'prev'].includes(c) && WIN ? sendMedia(await mediaBridge.ask(c)) : null);
  h('quick', async o => { if (!['volume', 'mute', 'panel', 'power', 'radio', 'night', 'dark'].includes(o && o.what)) return false; const ok = await quick.set(o); if (!['volume', 'panel'].includes(o.what)) setTimeout(() => quick.tick(), 300); return ok; });
  h('win-open', k => { const to = { wifi: 'ms-availablenetworks:', power: 'ms-settings:powersleep', bluetooth: 'ms-settings:bluetooth' }[k]; if (WIN && to) shell.openExternal(to); });
  h('power', async what => { if (!WIN || !['sleep', 'restart', 'shutdown'].includes(what)) return false; flush(); return await quick.ask('dopower', { what }, 10000) !== false; });
  h('lock', () => { if (WIN) spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { stdio: 'ignore' }).on('error', () => {}); });
  h('import', async () => { const r = await dialog.showOpenDialog(win, { title: 'Import a calendar file', filters: [{ name: 'Calendar file', extensions: ['ics'] }], properties: ['openFile'] }); if (r.canceled || !r.filePaths[0]) return null; try { if (fs.statSync(r.filePaths[0]).size > 5e6) return { error: 'That file is too big.' }; return Core.parseIcs(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { return { error: "Couldn't read that file." }; } });
  h('find-place', n => weather.find(n)); h('weather', () => weather.tick(true)); h('econ', () => econ.tick(true)); h('news', () => news.tick());
  h('link', u => { if (linkOk(u) || eventLink(u) || u === 'https://open-meteo.com/') shell.openExternal(u); });
  h('notify', (t, b) => toast(String(t).slice(0, 120), String(b).slice(0, 300)));
  h('quit', () => app.quit());
  h('dock', (c, a, b) => dock ? dock.fromIsland(String(c), a, b) : null);
  h('update', async c => {
    if (c === 'check') await feed.check();
    if (c === 'install' && feed.found && feed.found.data) { try { U.install(global.daybarBoot.dir, U.read(feed.found.data)); flush(); app.relaunch(); app.quit(); } catch (e) { return { error: e.message }; } }
    return { found: feed.found && { version: feed.found.version, notes: feed.found.notes, data: !!feed.found.data }, error: feed.error, at: feed.at };
  });
}

app.whenReady().then(() => {
  const ses = session.defaultSession; ses.setSpellCheckerEnabled(false); ses.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  const dir = app.getPath('userData'); store = new Store(dir); data = store.load();
  const folder = n => { try { return app.getPath(n); } catch { return null; } };
  index = new FileIndex([...new Set([...['desktop', 'documents', 'downloads', 'pictures', 'videos', 'music'].map(folder), process.env.OneDrive].filter(Boolean))], WIN ? [process.env.ProgramData, process.env.APPDATA].filter(Boolean).map(p => path.join(p, 'Microsoft', 'Windows', 'Start Menu', 'Programs')) : []);
  index.build(); setInterval(() => index.build(), 10 * 60000);
  const mb = new Bridge(script, 'media'), qb = new Bridge(script, 'quick'); bridges = [mb, qb];
  quick = new Quick((c, x, t) => WIN ? qb.ask(c, x, t) : Promise.resolve(null), (k, v) => { if (k === 'quick') send('quick', quick.state()); if (k === 'full') { full = !!v; visible(); } });
  quick.use({ quick: true, full: true });
  // Battery first: check often while open, rarely while closed.
  let last = 0, lastFull = 0; (async function loop() { try { const now = Date.now(); if (open || now - last > 30000) { last = now; await quick.tick(); } else if (now - lastFull > 4000 && WIN) { lastFull = now; const f = await quick.ask('full'); if (f != null) { full = !!f; visible(); } }
    if (WIN && set().tuck && !open) { const b = await quick.ask('bare', { skip: process.pid }); if (b != null) send('bare', b === '1'); } } catch {} if (!app.isQuitting) setTimeout(loop, 2000); })();
  weather = new Weather({ onChange: () => send('weather', weather.state()) });
  const econFile = path.join(dir, 'econ-cache.json'); econ = new Econ({ onChange: () => send('econ', econ.state()), load: () => JSON.parse(fs.readFileSync(econFile, 'utf8')), keep: d => fs.writeFileSync(econFile, JSON.stringify(d)) });
  news = new News({ onChange: () => send('news', news.state()) });
  feed = new Feed({ version: global.daybarBoot ? global.daybarBoot.version : app.getVersion(), onChange: () => send('update', null) });
  setInterval(() => { weather.tick(); econ.tick(); feed.tick(); }, 60000);
  handlers(mb);

  win = new BrowserWindow({ ...Island.frame(area()), show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, title: 'Daybar Island', icon: asset('icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.setIgnoreMouseEvents(true); win.on('blur', () => send('blur', null));
  win.on('close', e => { if (!app.isQuitting) { e.preventDefault(); } });
  win.once('ready-to-show', () => { win.showInactive(); top(); apply(); setTimeout(() => { const b = global.daybarBoot; if (b) b.ok(); }, 3000); });
  win.loadFile(path.join(__dirname, 'index.html'));
  try { dock = createDock({ script, index, island: summon }); } catch (e) { console.error('Dock:', e); }
  setInterval(pointer, 90); setInterval(top, 4000); pollMedia(mb);
  for (const e of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(e, () => setTimeout(place, 500));
  powerMonitor.on('resume', () => setTimeout(() => { place(); weather.tick(true); }, 5000));
  for (const e of ['on-ac', 'on-battery']) powerMonitor.on(e, () => { send('flash', e === 'on-ac' ? 'Charging' : 'On battery'); setTimeout(() => { quick.slowAt = 0; quick.tick(); }, 1500); });
  try {
    tray = new Tray(nativeImage.createFromPath(asset('icon.png')).resize({ width: 16, height: 16 })); tray.setToolTip('Daybar Island'); tray.on('click', () => summon('home'));
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: () => summon('home') }, { label: 'Hide or show the island', click: () => { tucked = !tucked; visible(); } }, { label: 'Settings', click: () => summon('settings') }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
  } catch {}
});
app.on('second-instance', () => { if (win) summon('home'); });
// The Windows taskbar is put back before anything closes.
app.on('before-quit', e => { app.isQuitting = true; flush(); if (dock && !restored) { e.preventDefault(); restored = true; dock.restore().catch(() => {}).finally(() => app.quit()); return; } for (const b of bridges) b.stop(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {});
