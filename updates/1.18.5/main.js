const { protocol, app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, shell, clipboard, dialog, screen, Notification, nativeImage, session, safeStorage, powerMonitor, nativeTheme, systemPreferences } = require('electron');
const path = require('path'), fs = require('fs');
const Store = require('./store.js'), FileIndex = require('./files.js'), Bridge = require('./bridge.js'), Place = require('./place.js');
const { News, wants, linkOk } = require('./news.js'), { Spotify, startQuietly } = require('./spotify.js'), Rates = require('./rates.js'), Panes = require('./panes.js'), Desk = require('./desktop.js'), { Weather, placesOf } = require('./weather.js'), { Econ, due: econDue, eventLink } = require('./econ.js'), { Quick } = require('./quick.js'), Idle = require('./idle.js'), ScreenWatch = require('./wake.js'), { Running, match, parse } = require('./running.js'), { spawn, execFile } = require('child_process'), os = require('os');
const WIN = process.platform === 'win32';
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('daybar.desktop');
// The windows themselves stay offline, including Electron's own spell-check download.
// Windows have no internet access, with one exception: TradingView's own calendar, in the Economic calendar pane, while
// that view is chosen. It runs in a separate frame (tv.html) that can't reach Daybar's data.
// Otherwise only news.js, spotify.js, weather.js, econ.js and feed.js use the internet, from this process, to a fixed list of sites.
protocol.registerSchemesAsPrivileged([{ scheme: 'daybar-tv', privileges: { standard: true, secure: true } }]); // its own origin, so the browser keeps that frame apart from Daybar's pages
app.commandLine.appendSwitch('no-proxy-server'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE *.tradingview.com, EXCLUDE *.tradingview-widget.com');
let win, twin, tray, index, store, media, search, news, spotify, rates, sysBridge, artKey = '', state = null, art = '', spot = Place.clean(), roam = null, ready = false, data = null, dirty = null, shell2 = {};
const recs = new Map(); // webContents id -> { win, role, kind, open, up, last }
const TITLES = { calendar: 'Calendar', tasks: 'Tasks', files: 'Files', spotify: 'Spotify', system: 'System', news: 'News', apps: 'Apps', links: 'Links', weather: 'Weather', quick: 'Quick settings', notices: 'Notifications', econ: 'Economic calendar' };
const KEYS = { calendar: 'Control+Alt+1', tasks: 'Control+Alt+2', files: 'Control+Alt+3', spotify: 'Control+Alt+4', system: 'Control+Alt+5', news: 'Control+Alt+6', apps: 'Control+Alt+7', links: 'Control+Alt+8', weather: 'Control+Alt+9', quick: 'Control+Alt+Q', notices: 'Control+Alt+N', econ: 'Control+Alt+E', bar: 'Control+Alt+B', all: 'Control+Alt+0', prompt: 'Control+Alt+K' };
let quick = null, running = null, weather = null, econ = null, wantFocus = null; const mins = new Set(); // minimized panes; launching always starts with none
let cfg = null, launching = null; // cfg: the saved pane arrangement
// Updates from GitHub are text only; pictures and the key helper then come from the program itself.
const asset = n => { const p = path.join(__dirname, n); return fs.existsSync(p) || !require.main ? p : path.join(path.dirname(require.main.filename), n); };
const icon = asset('icon.png'), helper = asset('winkey.exe').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
const script = path.join(__dirname, 'bridge.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);

const displays = () => screen.getAllDisplays();
function plan() {
  const all = displays(), main = screen.getPrimaryDisplay().id;
  if (spot.follow && roam && spot.mode !== 'seam') { const d = all.find(x => x.id === roam); if (d) return { bars: [{ d }], missing: false }; }
  return Place.plan(spot, all, main);
}
const rec = w => w && !w.isDestroyed() && recs.get(w.webContents.id);
function put(w, bounds) { w.setBounds(bounds); const b = w.getBounds(); if (b.width !== bounds.width || b.height !== bounds.height || b.x !== bounds.x || b.y !== bounds.y) w.setBounds(bounds); geo(w, bounds); }
// Each window's place on its monitor, so frosted glass can line up with the wallpaper behind it.
function geo(w, b = w.getBounds()) { const d = screen.getDisplayMatching(b), g = { x: b.x - d.bounds.x, y: b.y - d.bounds.y, w: d.bounds.width, h: d.bounds.height, id: d.id, zoom: w.webContents.getZoomFactor() }, c = rec(w); if (c) c.geo = g; send(w, 'geo', g); return g; } // mixed scaling can need a second pass
function placeBar(w, bit) { const c = rec(w); if (!c) return; const r = Place.layout(spot, bit.d, c.open, bit), to = c.mode === 'slim' && !c.open ? Place.slim(r, bit.d, bit).bounds : r.bounds; c.up = r.up; c.last = to; c.full = r; c.vert = r.vert; c.bar = r.bar; c.bit = bit; w.webContents.setZoomFactor(r.zoom); put(w, to); }
let tucked = false; // hidden from the tray menu
// Slim or hide the bar while nobody needs it. Each bar decides for itself, so only the one you point at grows.
const idleOpts = () => ({ mode: 'slim', onlyMin: true, delay: 3, ...(((data || {}).settings || {}).idle || {}) });
function setMode(c, m) { if ((c.mode || 'full') === m) return; c.mode = m; if (m === 'hide') { c.win.hide(); return; } send(c.win, 'bar-mode', m); placeBar(c.win, c.bit); if (!c.win.isVisible()) c.win.showInactive(); raise(); }
const inside = (p, r) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
function idleTick() {
  if (!ready || launching || tucked || !cfg) return; const o = idleOpts(), p = screen.getCursorScreenPoint(), now = Date.now(), allMin = Panes.KINDS.every(k => !openWidget(k) || mins.has(k));
  for (const w of [win, twin]) { const c = rec(w); if (!c || !c.bit || !c.full || aside.has(w)) continue; c.idle ||= new Idle(now + 3000); const small = c.mode && c.mode !== 'full' ? Place.slim(c.full, c.bit.d, c.bit) : null;
    setMode(c, c.idle.step(now, { mode: o.mode, onlyMin: o.onlyMin, delay: o.delay * 1000, dwell: c.mode === 'hide' && small.hard ? 400 : 250, over: inside(p, !small ? c.last : c.mode === 'slim' ? small.bounds : small.zone), busy: c.open, allMin })); }
}
function wakeBar(ms = 3000) { tucked = false; for (const w of [win, twin]) { const c = rec(w); if (!c || !c.idle) continue; c.idle.away = false; c.idle.wake(Date.now(), ms); if (c.bit && !aside.has(w)) setMode(c, 'full'); } }
function barKey() { if (!ready || launching) return; if (tucked) return showBar(); const c = rec(win), showing = !c || (c.mode || 'full') === 'full'; for (const w of [win, twin]) { const q = rec(w); if (q) (q.idle ||= new Idle(Date.now())).key(Date.now(), showing); } idleTick(); }

function place() {
  if (!win || win.isDestroyed()) return;
  const { bars } = plan(); placeBar(win, bars[0]);
  if (bars[1]) { if (!twin) { twin = makeWindow('mirror'); } else placeBar(twin, bars[1]); }
  else if (twin) { const t = twin; twin = null; t.destroy(); }
  arrange();
}
function placement(c) {
  const { bars, missing } = plan(), all = displays(), main = screen.getPrimaryDisplay().id;
  return { spot, up: c.up, missing, current: bars.map(b => b.d.id), rail: c.vert ? (c.bit.first ? 'right' : 'left') : null, displays: all.map(x => ({ id: x.id, label: x.label || '', main: x.id === main, scale: x.scaleFactor, bounds: x.bounds })), seams: Place.seams(all).map(x => ({ a: x.a.id, b: x.b.id, axis: x.axis })) };
}
const send = (w, c, d) => { if (w && !w.isDestroyed()) w.webContents.send(c, d); };
const all = (c, d, not) => { for (const [id, r] of recs) if (id !== not) send(r.win, c, d); };
function tell() { if (ready) for (const w of [win, twin]) if (rec(w)) send(w, 'placement', placement(rec(w))); }
function screensChanged() { if (!ready) return; place(); tell(); readLook(true); all('panes', panesState()); if (files()) dock(files()); if (rates.list) rates.refresh(); }

function makeWindow(role, kind = '') {
  const bar = role === 'bar' || role === 'mirror', side = role === 'files', clear = bar || side;
  const w = new BrowserWindow({ width: bar ? 920 : side ? 340 : 600, height: bar ? 88 : side ? 720 : 480, show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: clear, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, icon, title: kind ? `Daybar ${TITLES[kind]}` : 'Daybar',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false } });
  const id = w.webContents.id, c = { win: w, role, kind, open: false, up: false, last: null }; recs.set(id, c);
  w.webContents.setWindowOpenHandler(({ url }) => { if (kind === 'econ' && /^https:\/\/([\w-]+\.)*tradingview\.com\//.test(url)) shell.openExternal(url); return { action: 'deny' }; }); w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => recs.delete(id));
  if (role === 'widget') { w.on('focus', settle); w.on('show', () => { if (!launching) settle(); }); }
  if (role === 'widget') w.on('close', e => { if (!app.isQuitting && cfg.at[kind].on) { e.preventDefault(); setPane(kind, false); } });
  if (role === 'launch' || role === 'keys') { w.setAlwaysOnTop(true, 'pop-up-menu'); w.on('blur', () => { if (w.isVisible()) w.hide(); }); }
  if (bar || role === 'launch' || role === 'keys') w.on('close', e => { if (!app.isQuitting) { e.preventDefault(); w.hide(); } });
  w.loadFile(path.join(__dirname, 'index.html'), { query: { role, kind } });
  return w;
}
/* ---- panes ---- */
const textZoom = () => Math.min(1.4, Math.max(.8, (((data || {}).settings || {}).textSize || 100) / 100));
const main = () => screen.getPrimaryDisplay().id, openWidget = k => [...recs.values()].find(r => r.role === 'widget' && r.kind === k);
const barRects = () => { const bars = {}; for (const b of plan().bars) bars[b.d.id] = Place.layout(spot, b.d, false, b).bar; return bars; };
function paneLayout() { return Panes.layout(cfg, displays(), main(), barRects()); }
function panesState() { if (!cfg) return null; const { at, bounds } = paneLayout(), all = displays(); return { gap: cfg.gap, fill: cfg.fill, top: cfg.top, share: cfg.share, cols: cfg.cols, list: Panes.KINDS.map(k => ({ kind: k, name: TITLES[k], on: cfg.at[k].on, min: mins.has(k), w: Panes.pct(cfg.at[k].w), h: Panes.pct(cfg.at[k].h), rect: bounds[k], ...(at[k] || {}) })), monitors: Panes.order(all).map(d => ({ id: d.id, label: d.label || '', main: d.id === main(), bounds: d.bounds, work: d.workArea, snaps: Panes.snaps(cfg, d.id, all, main()), ...Panes.grid(d, at.cols[d.id]), custom: at.grids[d.id] || null })) }; }
// Open, close and position panes so the screen matches the saved arrangement.
function arrange() {
  if (!cfg) return; const { bounds } = paneLayout();
  for (const k of Panes.KINDS) { const o = openWidget(k), b = bounds[k]; if (b && !o) makeWindow('widget', k); else if (b) { fit(o.win, k, b); o.win.setAlwaysOnTop(cfg.top, 'floating'); } else if (o) o.win.destroy(); }
  sink();
}
const tabs = () => ((data || {}).settings || {}).minTabs !== false;
// A minimized pane shrinks to a small tab in its own spot, or disappears if tabs are turned off.
function fit(w, k, b) { const z = textZoom(); w.webContents.setZoomFactor(z); const m = mins.has(k); put(w, m && tabs() ? { x: b.x, y: b.y, width: Math.min(b.width, Math.round(230 * z)), height: Math.round(34 * z) } : b); if (m && !tabs()) w.hide(); }
// The bar, its settings and pop-ups stay above the panes, whichever pane was used last.
const topmost = () => ((data || {}).settings || {}).onTop !== false || !!(cfg && cfg.top);
function raise() { if (launching) return; for (const w of [win, twin]) if (w && !w.isDestroyed() && w.isVisible()) { w.setAlwaysOnTop(topmost(), 'pop-up-menu'); w.moveTop(); } for (const p of ['launch', 'keys']) { const w = popup(p); if (w && w.isVisible()) w.moveTop(); } }
// Panes stay behind every open window unless "Keep panes above other windows" is on. Windows lifts a pane whenever it's
// shown or clicked and Electron can't send one back, so a helper does. The pane keeps the keyboard, so typing still works.
let sinkBridge = null, sinking = false;
function sink() { if (!WIN || !sinkBridge || sinking || !cfg || cfg.top) return; sinking = true; setImmediate(() => { sinking = false; if (cfg.top) return; const l = [...recs.values()].filter(r => r.role === 'widget' && !r.win.isDestroyed() && r.win.isVisible()).map(r => String(r.win.getNativeWindowHandle().readBigUInt64LE())); if (l.length) sinkBridge.ask('sink', { windows: l }); }); }
const settle = () => cfg && cfg.top ? raise() : sink();
const front = w => { w.show(); if (cfg.top) w.moveTop(); w.focus(); settle(); };
function setMin(k, on) { const o = openWidget(k); if (!o || mins.has(k) === on) return; if (on) mins.add(k); else mins.delete(k); arrange(); if (!on) o.win.showInactive(); all('panes', panesState()); if (on && o.win.isFocused()) o.win.blur(); }
function restore(k) { setMin(k, false); const o = openWidget(k); if (o) front(o.win); }
// One key per pane: bring it up, or minimize it if it's already the one in use.
function paneKey(k) { if (!ready) return; const o = openWidget(k); if (!cfg.at[k].on || !o) { mins.delete(k); wantFocus = k; setPane(k, true); } else if (mins.has(k) || !o.win.isVisible()) restore(k); else if (o.win.isFocused()) setMin(k, true); else front(o.win); if (popup('keys')) popup('keys').hide(); }
function allKey() { if (!ready) return; const open = Panes.KINDS.filter(openWidget), up = open.filter(k => !mins.has(k)); if (up.length) up.forEach(k => mins.add(k)); else open.forEach(k => mins.delete(k)); arrange(); if (!up.length) open.forEach(k => { const w = openWidget(k).win; w.showInactive(); if (cfg.top) w.moveTop(); }); settle(); all('panes', panesState()); }
function panesChanged() { touch(); arrange(); raise(); all('panes', panesState()); newsOn(); weatherOn(); econOn(); quickOn(); }
function setPane(k, on) { if (!TITLES[k]) return; if (!on) { mins.delete(k); if (k === 'apps' && running) running.forget(); } if (on && cfg.at[k].on) { const o = openWidget(k); if (o) restore(k); return; } cfg = Panes.bake(Panes.show(cfg, k, on, displays(), main()), displays(), main()); panesChanged(); }
function shown(c) { // at launch, wait until everything is drawn, then show it in one go
  if (!launching) { if (c.role === 'widget') { if (wantFocus === c.kind) { wantFocus = null; front(c.win); } else c.win.showInactive(); } return; }
  launching.ready.add(c.role + c.kind); if ([...launching.need].every(x => launching.ready.has(x))) reveal();
}
function reveal() { if (!launching) return; clearTimeout(launching.timer); launching = null; for (const r of recs.values()) if (r.role === 'widget') r.win.showInactive(); sink(); for (const w of [twin, win]) if (w) w.showInactive(); raise(); setTimeout(() => { const b = global.daybarBoot; if (!b) return; b.ok(); if (b.failed) toast(`Daybar ${Up.nice(b.failed)} didn't start properly`, `Daybar went back to ${Up.nice(b.version)}. Your data is unchanged.`, () => {}); b.failed = null; upTick(); }, 3000); }

/* ---- matching Windows and the wallpaper ---- */
let look = { accent: null, dark: true, wall: [], palette: null, system: null }, wallKey = '';
const SEES = ['frost', 'mica']; // finishes made from the wallpaper
async function readLook(force) {
  const s = (data || {}).settings || {}, d = s.design || {}, need = s.colors === 'desktop' || [d.bar, d.pane].some(x => x && (x.frost || SEES.includes(x.finish))) || Object.values(s.paneFinish || {}).some(x => SEES.includes(x)), next = { ...look };
  next.dark = nativeTheme.shouldUseDarkColors; try { const a = systemPreferences.getAccentColor(); next.accent = /^[0-9a-f]{6}/i.test(a) ? '#' + a.slice(0, 6) : null; } catch {}
  next.system = next.accent ? Desk.fromAccent(next.accent, next.dark) : null;
  if (need) {
    const lines = [].concat(WIN ? await shellBridge.ask('wallpaper', {}, 12000) || [] : []), themed = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
    const key = JSON.stringify([lines, next.dark, lines.map(l => { try { return fs.statSync(l.split('|').slice(6).join('|') || themed).mtimeMs; } catch { return 0; } })]);
    if (key !== wallKey || force) {
      wallKey = key; const seen = {}, wall = []; next.palette = null;
      for (const l of lines) {
        const [x, y, w, hh, pos, color, ...f] = l.split('|'), file = f.join('|'); let img = seen[file];
        if (img === undefined) { img = null; if (file) for (const p of [file, themed]) { try { if (fs.statSync(p).size > 80e6) continue; const i = nativeImage.createFromBuffer(fs.readFileSync(p)); if (!i.isEmpty()) { const z = i.getSize(), small = i.resize({ width: Math.min(320, z.width), quality: 'good' }); img = { src: small.toDataURL(), w: z.width, h: z.height, px: small.toBitmap() }; break; } } catch {} } seen[file] = img; }
        const m = displays().find(q => { const p = screen.dipToScreenPoint ? screen.dipToScreenPoint({ x: q.bounds.x, y: q.bounds.y }) : q.bounds; return Math.abs(p.x - x) < 3 && Math.abs(p.y - y) < 3; });
        wall.push({ id: m ? m.id : null, pos: +pos, color, scale: m ? m.scaleFactor : 1, ...(img && { src: img.src, w: img.w, h: img.h }) });
        if (!next.palette || (+x === 0 && +y === 0)) { const c = parseInt(color.slice(1), 16); next.palette = Desk.palette(img ? img.px : Buffer.from([c & 255, c >> 8 & 255, c >> 16, 255])); }
      }
      next.wall = wall;
    }
  }
  if (JSON.stringify(next) !== JSON.stringify(look)) { look = next; all('look', look); }
}

const files = () => { const r = [...recs.values()].find(r => r.role === 'files'); return r && r.win; };
function dock(w) {
  const d = spot.follow ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) : plan().bars[0].d, a = d.workArea, height = Math.min(760, a.height), left = ((data || {}).settings || {}).side === 'left';
  put(w, { width: 340, height, x: left ? a.x : a.x + a.width - 340, y: Math.round(a.y + (a.height - height) / 2) });
}
function showFiles() { const o = openWidget('files'); if (o) { restore('files'); send(o.win, 'summon'); return; } let w = files(); if (!w) { makeWindow('files'); return; } dock(w); w.show(); w.moveTop(); w.focus(); send(w, 'summon'); }
/* ---- launcher and the Windows key ---- */
const popup = role => { const r = [...recs.values()].find(r => r.role === role); return r && r.win; }, launcher = () => popup('launch');
function togglePrompt() { if (!ready) return; const w = popup('keys'); if (!w) makeWindow('keys'); else if (w.isVisible()) w.hide(); else openLaunch(w, 620, 480); }
function toggleLaunch() {
  if (!ready) return; const w = launcher(); if (!w) return void makeWindow('launch'); if (w.isVisible()) return w.hide(); openLaunch(w);
}
function openLaunch(w, W = 700, H = 600) { const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, width = Math.min(W, a.width), height = Math.min(H, a.height); put(w, { width, height, x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) * .38) }); w.show(); w.moveTop(); w.focus(); send(w, 'summon'); }
let keys = null, keyFails = 0, keyWant = false;
function winKey(on) {
  keyWant = on && WIN; if (!keyWant) { if (keys) { keys.stdin.end(); keys = null; } return false; }
  if (keys) return true; if (keyFails >= 3 || !fs.existsSync(helper)) return false;
  const p = keys = spawn(helper, [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }), gone = () => { if (keys !== p) return; keys = null; keyFails++; if (keyWant && !app.isQuitting) setTimeout(() => winKey(keyWant), 2000); if (keyFails >= 3) all('keys', false); };
  p.stdin.on('error', () => {}); p.on('error', gone); p.on('exit', gone); return true;
}
function summon() {
  if (!ready) return;
  if (spot.follow) { roam = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id; place(); tell(); }
  raise(); showFiles();
}
function showBar() { for (const r of recs.values()) if (r.role === 'widget' && (tabs() || !mins.has(r.kind))) { r.win.showInactive(); if (cfg && cfg.top) r.win.moveTop(); }
  sink();
  wakeBar(); for (const w of [win, twin]) if (w && !aside.has(w)) w.show(); raise(); }
function apply(s) {
  raise(); quickOn();
  if (WIN && app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!s.startup });
  globalShortcut.unregisterAll(); let ok = false; try { ok = globalShortcut.register(s.shortcut, summon); } catch {}
  let key = false; if (s.winKey !== false && WIN) { try { key = globalShortcut.register('F24', toggleLaunch); } catch {} } key = winKey(key);
  const keys = { ...KEYS, ...s.keys }, bad = [], used = new Set([s.shortcut]); for (const k in KEYS) { const a = keys[k]; if (!a) continue; let y = false; if (!used.has(a)) { used.add(a); try { y = globalShortcut.register(a, k === 'all' ? allKey : k === 'prompt' ? togglePrompt : k === 'bar' ? barKey : () => paneKey(k)); } catch {} } if (!y) bad.push(k); }
  if (files()) dock(files());
  return { shortcutOk: ok, keyOk: key, badKeys: bad, canStartup: WIN && app.isPackaged };
}
// Saving: this process holds the one true copy, writes it shortly after a change, and tells other windows.
const touch = () => { if (dirty || !data) return; dirty = setTimeout(flush, 250); };
function flush() { clearTimeout(dirty); dirty = null; if (!data) return true; try { store.save({ ...data, placement: spot, shell: { panes: cfg } }); return true; } catch { all('save-failed'); return false; } }
// The bar can show some panes' information without the pane being open.
const onBar = k => (((data || {}).settings || {}).bar || []).includes(k);
function newsOn() { const s = (data || {}).settings || {}, a = s.alerts || {}, off = s.newsOff || [], keys = ['delta', 'trump', 'bloomberg', 'wsj'].filter(k => !off.includes(k) && (openWidget('news') || onBar('news') || (a.src || []).includes(k))), was = [...news.on].sort().join(); if (keys.slice().sort().join() !== was) { news.enable(keys); all('news', news.state()); } }
function quickOn() { if (quick) quick.use({ quick: !!openWidget('quick') || onBar('volume'), notices: !!openWidget('notices') || onBar('notices'), full: ((data || {}).settings || {}).stepAside !== false && topmost() }); }
const physical = d => screen.dipToScreenPoint ? screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y }) : d.bounds, near = (d, x, y) => { const p = physical(d); return Math.abs(p.x - x) < 3 && Math.abs(p.y - y) < 3; };
// A full-screen video or game gets its monitor to itself; everything returns when it ends.
const aside = new Set();
function stepAside(at) {
  const [x, y] = at ? at.split('|').map(Number) : [], d = at && displays().find(q => near(q, x, y)); for (const w of aside) if (!w.isDestroyed()) w.showInactive(); aside.clear();
  if (d) for (const r of recs.values()) if (r.win.isVisible() && ['bar', 'mirror', 'widget'].includes(r.role) && r.win.isAlwaysOnTop() && screen.getDisplayMatching(r.win.getBounds()).id === d.id) { r.win.hide(); aside.add(r.win); }
  if (!d) raise();
}
const quickState = () => { const s = quick.state(); return { ...s, data: s.data && { ...s.data, bright: s.data.bright.map(b => { const d = displays().find(q => near(q, b.x, b.y)); return { ...b, name: d && d.label || '' }; }) } }; };
const tvHost = u => /^(https|wss):\/\/([\w-]+\.)*tradingview(-widget)?\.com\//.test(u);
const econSet = () => ((data || {}).settings || {}).econ || {};
function econOn() { if (econ) econ.set(!!openWidget('econ') || onBar('econ') || +econSet().remind > 0); }
const econTold = new Set();
function econTick() {
  if (!econ || !data) return; econ.tick(); const l = econDue(econ.items, econSet(), Date.now(), econTold); if (!l.length) return; const m = Math.max(1, Math.round((l[0].t - Date.now()) / 60000));
  toast(l.length > 1 ? `${l.length} high-impact events in ${m} min` : `${l[0].country}: ${l[0].title}`, l.length > 1 ? l.map(x => `${x.country}: ${x.title}`).join('\n').slice(0, 220) : `High impact, in ${m} min.${l[0].forecast ? ` Forecast ${l[0].forecast}` : ''}${l[0].previous ? `${l[0].forecast ? ', previous' : ' Previous'} ${l[0].previous}` : ''}`, () => setPane('econ', true));
}
function weatherOn() { if (weather) weather.set(placesOf((data || {}).settings), !!openWidget('weather'), onBar('weather')); }
const toast = (title, body, click) => { if (Notification.isSupported()) { const n = new Notification({ title, body, icon }); n.on('click', click); n.show(); } };
async function poll() {
  if (!WIN) return;
  const m = await media.ask('state'); sendMedia(m);
  if (!app.isQuitting) setTimeout(poll, media.fails >= 3 ? 60000 : m && m.active ? 2000 : 4000);
}
function sendMedia(m) {
  if (m && m.active && expect && m.playing !== expect.playing && Date.now() < expect.until) return state; expect = null; // from before the player reacted to play or pause
  if (!m) m = { active: false, unavailable: media.fails >= 3 };
  if (m.active) { if (m.key === artKey && (m.art === undefined || m.art === art)) delete m.art; else artKey = m.key; } else artKey = '';
  if (m.art !== undefined) art = m.art; if (!m.active) art = '';
  state = m; all('media-state', m); return m;
}
// After a press, look again a few times: the player takes a moment to react.
let pressed = 0, expect = null; const pause = ms => new Promise(r => setTimeout(r, ms));
async function follow(id = ++pressed) { for (const ms of [150, 250, 400, 700, 1000]) { await pause(ms); if (id !== pressed || app.isQuitting) return; const m = await media.ask('state'); if (id !== pressed) return; if (m) sendMedia(m); } }
async function press(c) { const id = ++pressed; expect = c === 'play' || c === 'pause' ? { playing: c === 'play', until: Date.now() + 2000 } : null; const m = await media.ask(c); if (id !== pressed) return state; follow(id); return sendMedia(m); }
const isFile = p => typeof p === 'string' && path.isAbsolute(p) && !/^\\\\/.test(p) && fs.existsSync(p);

app.whenReady().then(() => {
  const ses = session.defaultSession; ses.setSpellCheckerDictionaryDownloadURL('https://blocked.invalid/'); ses.setSpellCheckerEnabled(false);
  store = new Store(app.getPath('userData'));
  media = new Bridge(script, 'media'); search = new Bridge(script, 'search');
  const dir = n => { try { return app.getPath(n); } catch { return null; } };
  const roots = [...new Set([...['desktop', 'documents', 'downloads', 'pictures', 'videos', 'music'].map(dir), process.env.OneDrive].filter(Boolean))];
  const apps = WIN ? [process.env.ProgramData, process.env.APPDATA].filter(Boolean).map(p => path.join(p, 'Microsoft', 'Windows', 'Start Menu', 'Programs')) : [];
  index = new FileIndex(roots, apps); index.build(); setInterval(() => index.build(), 5 * 60000);

  news = new News({ onChange: () => all('news', news.state()), onNew: items => { const hit = items.filter(i => wants(i, ((data || {}).settings || {}).alerts)); if (hit.length > 3) toast(`${hit.length} new headlines`, hit[0].title, () => setPane('news', true)); else for (const i of hit) toast(news.state().sources.find(x => x.id === i.src).name, i.title, () => i.link ? shell.openExternal(i.link) : setPane('news', true)); } });
  weather = new Weather({ onChange: () => all('weather', weather.state()) }); setInterval(() => { weather.tick(); econTick(); }, 30000);
  const econFile = path.join(app.getPath('userData'), 'econ-cache.json'); econ = new Econ({ onChange: () => all('econ', econ.state()), load: () => JSON.parse(fs.readFileSync(econFile, 'utf8')), keep: d => fs.writeFileSync(econFile, JSON.stringify(d)) }); setInterval(idleTick, 120);
  spotify = new Spotify({ dir: app.getPath('userData'), crypt: safeStorage, open: u => shell.openExternal(u), onChange: () => all('spotify', spotify.status()), wake: wakeSpotify });
  setTimeout(async () => { try { if (!WIN || !spotify.token || !((data || {}).settings || {}).spotEarly) return; const r = await running.ask('windows', { programs: true }); if (r && ![].concat(r.programs || []).some(p => /\\spotify\.exe$/i.test(p))) wakeSpotify(); } catch {} }, 6000);
  const qb = new Bridge(script, 'quick'); bridges.push(qb); quick = new Quick((c, x, t) => WIN ? qb.ask(c, x, t) : Promise.resolve(null), (k, v) => k === 'full' ? stepAside(v) : all(k, k === 'quick' ? quickState() : v));
  (async function loop() { try { if (ready) await quick.tick(); } catch {} setTimeout(loop, 2000); })();
  const ab = new Bridge(script, 'apps'); bridges.push(ab); running = new Running((c, x, t) => WIN ? ab.ask(c, x, t) : Promise.resolve(null), (k, v) => { const o = openWidget('apps'); if (o) send(o.win, k, v); });
  (async function loop() { try { if (ready && !launching && openWidget('apps') && !mins.has('apps') && openWidget('apps').win.isVisible()) await running.tick([...(await listApps()), ...((data || {}).apps || []).flatMap(a => a.folder ? a.apps : [a])], startLinks()); else running.last = ''; } catch {} setTimeout(loop, 2500); })();
  sinkBridge = new Bridge(script, 'sink'); bridges.push(sinkBridge); sinkBridge.start(); // started early, so it's ready for the first pane
  const db = new Bridge(script, 'display'); sysBridge = new Bridge(script, 'system'); shellBridge = new Bridge(script, 'shell'); bridges.push(media, search, db, sysBridge, shellBridge);
  nativeTheme.on('updated', () => readLook()); try { systemPreferences.on('accent-color-changed', () => readLook()); } catch {} setInterval(() => ready && readLook(), 60000);
  const ratesFile = path.join(app.getPath('userData'), 'rates-return.json'); // what to put back if Daybar is cut off during a warm-up
  rates = new Rates((c, x) => WIN ? db.ask(c, x, c === 'list' && !rates.list ? 40000 : 15000) : Promise.resolve(null), () => all('rates', ratesState()), undefined, { load: () => JSON.parse(fs.readFileSync(ratesFile, 'utf8')), keep: o => fs.writeFileSync(ratesFile, JSON.stringify(o)) });
  powerMonitor.on('resume', () => woke(8000));
  // A screen that only blanked while you were away comes back without the PC having slept.
  const screenWatch = new ScreenWatch(() => db.ask('screen', {}, 40000), () => woke(5000));
  setInterval(() => { if (WIN && ready && Object.values(((data || {}).settings || {}).warm || {}).some(x => x && x.auto)) screenWatch.tick(); }, 3000);
  session.defaultSession.protocol.handle('daybar-tv', q => { const u = new URL(q.url), type = { '/tv.html': 'text/html; charset=utf-8', '/tv.js': 'text/javascript; charset=utf-8' }[u.pathname]; return u.host === 'widget' && type ? new Response(fs.readFileSync(path.join(__dirname, u.pathname.slice(1))), { headers: { 'content-type': type } }) : new Response('', { status: 404 }); });
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) => { const c = recs.get(d.webContentsId); cb({ cancel: !(c && c.kind === 'econ' && econSet().view === 'tv' && tvHost(d.url)) }); });
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  win = makeWindow('bar');
  win.on('moved', () => { // only a drag counts, not our own repositioning
    const c = rec(win), b = win.getBounds(), l = c.last; if (!ready || spot.mode === 'seam' || (l && Math.abs(b.x - l.x) < 3 && Math.abs(b.y - l.y) < 3)) return;
    const d = screen.getDisplayMatching(b); roam = d.id; spot = Place.dropped(spot, b, d, c.open, c.up); touch(); place(); tell();
  });
  for (const e of ['display-metrics-changed', 'display-removed', 'display-added']) screen.on(e, () => setTimeout(screensChanged, 400));

  try {
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })); tray.setToolTip('Daybar'); tray.on('click', showBar);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Show Daybar', click: showBar }, { label: 'Hide Daybar', click: () => { tucked = true; for (const r of recs.values()) r.win.hide(); } }, { label: 'Search', click: toggleLaunch }, { label: 'Search files', click: summon }, { label: 'Minimize or restore all panes', click: allKey }, { label: 'Shrink or show the bar', click: barKey }, { label: 'Panes', submenu: Panes.KINDS.map(k => ({ label: TITLES[k], click: () => { mins.delete(k); wantFocus = k; setPane(k, true); const o = openWidget(k); if (o) { arrange(); front(o.win); } } })) }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
  } catch {}
  poll();
});
// The website version of Spotify and the Microsoft Store version start from different places.
let waking = false;
function wakeSpotify() {
  const front = () => shell.openExternal('spotify:'), env = process.env, there = p => { try { fs.lstatSync(p); return true; } catch { return false; } };
  const exe = WIN && [path.join(env.APPDATA || '', 'Spotify', 'Spotify.exe'), path.join(env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe')].find(there);
  if (waking) return; waking = true; startQuietly({ ask: running.ask, launch: () => { if (!exe) return front(); try { spawn(exe, ['--minimized'], { detached: true, stdio: 'ignore' }).on('error', front).unref(); } catch { front(); } } }).catch(() => {}).finally(() => { waking = false; });
}
let shellBridge = null; const bridges = []; let restored = false;
const ratesState = () => { const s = rates.state(); if (s.list) for (const m of s.list) { const d = displays().find(x => { const p = WIN ? screen.dipToScreenPoint({ x: x.bounds.x, y: x.bounds.y }) : x.bounds; return Math.abs(p.x - m.x) < 3 && Math.abs(p.y - m.y) < 3; }); m.label = d && d.label || m.adapter; m.main = m.x === 0 && m.y === 0; } return s; };
let wakeT = null, warmRun = 0;
// Waking from sleep and the screen coming back can both happen at once; together they count as one.
function woke(ms) { clearTimeout(wakeT); wakeT = setTimeout(async () => { await rates.wake(); autoWarm(); }, ms); }
// Starting up and waking are when Windows is slowest to answer and monitors may still be coming on, so this keeps trying for a few minutes.
async function autoWarm() {
  const run = ++warmRun, s = (data || {}).settings || {}; (s.okRates || []).forEach(x => rates.confirmed.add(x)); let todo = Object.entries(s.warm || {}).filter(([n, x]) => x && x.auto && rates.confirmed.has(n + '@' + x.hz)); if (Object.keys(rates.owed).length) await rates.refresh();
  for (const wait of [0, 5, 10, 20, 40, 60, 60]) { if (!todo.length) return; if (wait) await new Promise(r => setTimeout(r, wait * 1000)); if (run !== warmRun) return; const left = []; for (const [n, x] of todo) { if (rates.pending) { left.push([n, x]); continue; } const r = await rates.set(n, x.hz, x.minutes); if (r.later) left.push([n, x]); } todo = left; }
}
app.on('second-instance', showBar);
app.on('before-quit', e => {
  app.isQuitting = true; flush();
  if (!restored && rates && rates.busy()) { e.preventDefault(); Promise.race([rates.restore(), new Promise(r => setTimeout(r, 6000))]).finally(() => { restored = true; app.quit(); }); } // put refresh rates back first
});
app.on('will-quit', () => { winKey(false); globalShortcut.unregisterAll(); bridges.forEach(b => b.stop()); });
app.on('window-all-closed', () => app.quit());

const h = (c, f) => ipcMain.handle(c, (_e, ...a) => f(...a)), hw = (c, f) => ipcMain.handle(c, (e, ...a) => f(recs.get(e.sender.id), ...a));
let keyFirst = true; // the launcher loads hidden, ready for the first press
hw('init', c => {
  let recovered = false;
  if (c.role === 'bar') {
    if (!ready) { data = store.load(); recovered = store.recovered; spot = Place.clean(data && data.placement); shell2 = (data && data.shell) || {}; if (data) { delete data.placement; delete data.shell; } cfg = Panes.clean(shell2.panes, displays()); ready = true;
      launching = { ready: new Set(['bar']), need: new Set(['bar']), timer: setTimeout(reveal, 6000) }; }
    c.open = false; place(); if (launching) { if (twin) launching.need.add('mirror'); for (const r of recs.values()) if (r.role === 'widget') launching.need.add('widget' + r.kind); shown(c); }
    setTimeout(() => { newsOn(); weatherOn(); econOn(); quickOn(); autoWarm(); readLook(); if (!launcher()) makeWindow('launch'); }, 300);
  } else if (c.role === 'mirror') { const b = plan().bars[1]; if (b) placeBar(c.win, b); c.win.setAlwaysOnTop(topmost(), 'pop-up-menu'); if (launching) shown(c); else c.win.showInactive(); }
  else if (c.role === 'launch') { if (keyFirst) { keyFirst = false; } else openLaunch(c.win); }
  else if (c.role === 'keys') openLaunch(c.win, 620, 480);
  else if (c.role === 'files') { dock(c.win); c.win.show(); c.win.focus(); } else { const b = paneLayout().bounds[c.kind]; if (b) { fit(c.win, c.kind, b); c.win.setAlwaysOnTop(cfg.top, 'floating'); shown(c); } }
  return { data, recovered, placement: placement(c), media: state && { ...state, art }, panes: panesState(), news: news.state(), weather: weather.state(), econ: econ.state(), quick: quickState(), notices: quick.n, spotify: spotify.status(), rates: ratesState(), look, geo: c.geo };
});
hw('save', (c, d, quiet) => { const old = (data || {}).settings || {}, sig = x => JSON.stringify([x.colors, x.design, x.paneFinish]), z = old.textSize; data = d; if (!quiet) { all('data', d, c.win.webContents.id); newsOn(); weatherOn(); econOn(); quickOn(); if (d.settings.runPics === false) running.pics.clear(); if (sig(old) !== sig(d.settings)) readLook(); if (z !== d.settings.textSize || (old.minTabs !== false) !== (d.settings.minTabs !== false)) { arrange(); if (d.settings.minTabs !== false) for (const k of mins) openWidget(k)?.win.showInactive(); } } touch(); return true; });
hw('hold', (c, ms) => { if (c.idle) { c.idle.wake(Date.now(), Math.min(10000, +ms || 0)); if (c.bit && !aside.has(c.win) && !tucked) setMode(c, 'full'); } });
hw('resize', (c, o) => { c.open = !!o; if (c.open && c.mode && c.mode !== 'full') { c.idle.wake(Date.now()); setMode(c, 'full'); } if (c.bit) placeBar(c.win, c.bit); return { up: c.up }; });
hw('place', (c, o) => {
  if (o.reset) spot = Place.clean();
  else {
    const { displayId, displayId2, ...rest } = o; spot = Place.clean({ ...spot, ...rest }); const get = i => displays().find(x => x.id === i);
    if (displayId != null && get(displayId)) { spot.display = Place.remember(get(displayId)); roam = displayId; }
    spot.display2 = displayId2 != null && get(displayId2) ? Place.remember(get(displayId2)) : spot.mode === 'seam' ? spot.display2 : null;
  }
  touch(); place(); tell(); return placement(c);
});
h('widget', (k, on) => setPane(k, !!on));
let grab = null;
h('panes', o => {
  const ds = displays();
  if (o.look) { // what a resize would do, for showing it while you drag
    const x = o.look, d = ds.find(z => z.id === x.display), next = x.tile && d && TITLES[x.tile] ? Panes.sizeTo(cfg, x.tile, d, x.at || {}, ds, main()) : TITLES[x.size] ? Panes.settle(cfg, x.size, x.w, x.h, ds, main()) : cfg, l = Panes.layout(next, ds, main(), barRects());
    return { rects: l.bounds, tiles: Object.fromEntries(Object.entries(l.at).filter(([, p]) => p.tile).map(([k, p]) => [k, p.tile])) }; }
  if (o.edge) { // an edge being dragged on the desktop: always worked out from where it started
    if (!TITLES[o.edge]) return false; if (!grab || grab.k !== o.edge || o.start) grab = { k: o.edge, cfg }; cfg = o.cancel ? grab.cfg : Panes.edge(grab.cfg, o.edge, String(o.side), +o.dx || 0, +o.dy || 0, ds, main(), barRects());
    if (o.end || o.cancel) { grab = null; cfg = Panes.bake(cfg, ds, main()); panesChanged(); } else arrange(); return true; }
  if (o.preset) { const gs = cfg.grids || []; cfg = Panes.preset(cfg, o.preset, ds); if (Panes.KINDS.some(k => Panes.pct(cfg.at[k].w) !== 100 || Panes.pct(cfg.at[k].h) !== 100)) for (const i of o.preset) cfg = Panes.snap(cfg, i, null, null, ds, main()); // custom sizes carry over without leaving gaps
    for (const g of gs) { const f = Place.find(g.display, ds, main()); if (!f.missing) cfg = Panes.setGrid(cfg, f.d, g, ds, main(), barRects()); } }
  else if (o.grid) { const d = ds.find(x => x.id === o.grid); if (d) cfg = Panes.setGrid(cfg, d, o.cols ? o : null, ds, main(), barRects()); }
  else if (o.tile) { const d = ds.find(x => x.id === o.display); if (d && TITLES[o.tile]) cfg = (o.resize ? Panes.sizeTo : Panes.tileTo)(cfg, o.tile, d, o.at || {}, ds, main()); }
  else if (o.move) { const d = ds.find(x => x.id === o.display); if (d && Panes.KINDS.includes(o.move) && o.slot >= 0 && o.slot < 12) cfg = Panes.move(cfg, o.move, d, o.slot, ds, main()); }
  else if (o.size) { if (TITLES[o.size]) cfg = Panes.settle(cfg, o.size, o.w, o.h, ds, main()); }
  else if (o.snap) cfg = Panes.snap(cfg, o.snap, o.shape, o.rows, ds, main());
  else if (o.fit) { if (TITLES[o.fit]) cfg = Panes.fit(cfg, o.fit, ds, main()); }
  else if (o.evenOut) cfg = Panes.evenOut(cfg);
  else if (o.restore) cfg = Panes.clean(o.restore, ds);
  else cfg = Panes.clean({ ...cfg, ...('gap' in o && { gap: +o.gap }), ...('fill' in o && { fill: o.fill }), ...('top' in o && { top: o.top }), ...('share' in o && { share: !!o.share }), ...('cols' in o && { cols: o.cols }) }, ds);
  cfg = Panes.bake(cfg, ds, main()); panesChanged(); return panesState();
});
h('panes-saved', () => JSON.parse(JSON.stringify(cfg)));
h('files', () => { const w = files(); if (w && w.isVisible()) w.hide(); else showFiles(); });
hw('hide', c => { if (['files', 'launch', 'keys'].includes(c.role)) c.win.hide(); });
h('launch', toggleLaunch);
const env = process.env, brave = () => WIN ? Desk.bravePaths(env).find(p => fs.existsSync(p)) : null;
h('web', (u, hidden) => { // Brave if it's installed, otherwise the default browser
  const url = Desk.webUrl(String(u || '')); if (!url) return "That isn't a web address."; const b = brave();
  if (b) spawn(b, hidden ? ['--incognito', url] : [url], { detached: true, stdio: 'ignore' }).on('error', () => shell.openExternal(url)).unref(); else shell.openExternal(url); return b ? null : 'Brave was not found, so this opened in your default browser.';
});
h('check-url', u => Desk.webUrl(String(u || '')));
h('bookmarks', () => { const root = path.join(env.LOCALAPPDATA || '', 'BraveSoftware', 'Brave-Browser', 'User Data'); try { for (const p of ['Default', ...fs.readdirSync(root).filter(x => /^Profile \d+$/.test(x))]) { const f = path.join(root, p, 'Bookmarks'); if (fs.existsSync(f)) return { items: Desk.bookmarks(JSON.parse(fs.readFileSync(f, 'utf8'))) }; } } catch {} return { error: "Daybar couldn't find any Brave bookmarks on this PC." }; });
let appList = null, appAt = 0;
async function listApps(again) { if (WIN && (!appList || again || Date.now() - appAt > 6e5)) { const r = await shellBridge.ask('apps', {}, 20000); if (r) { appAt = Date.now(); appList = [].concat(r).filter(a => a.name && Desk.appId(a.id)).sort((a, b) => a.name.localeCompare(b.name)); } } return appList || []; }
h('apps', listApps);
// Which program each Start menu shortcut opens, to recognise apps that don't give Windows an ID.
let linkFrom = null, linkMap = {};
function startLinks() { if (WIN && index.ready && linkFrom !== index.items) { linkFrom = index.items; linkMap = {}; for (const i of index.items) if (i.n.endsWith('.lnk') && index.appRoots.some(r => i.p.startsWith(r))) { try { const l = shell.readShortcutLink(i.p), m = /--processStart[ =]"?([^" ]+)/i.exec(l.args || ''); if (l.target) linkMap[i.n.slice(0, -4)] = { exe: l.target, starts: m ? m[1] : '' }; } catch {} } } return linkMap; }
h('preview', id => running.preview(String(id), ((data || {}).settings || {}).runPics !== false)); h('preview-stop', () => running.stop());
h('front', (hw, i) => running.front(hw, i)); h('switch-app', id => running.open(String(id)));
h('app-act', (what, id, hw, i) => running.act(String(what), String(id), hw, i));
h('app-admin', id => WIN && Desk.appId(id) ? shellBridge.ask('admin', { app: id }, 60000).then(x => x === true) : false);
h('app-where', (id, name) => { const l = startLinks()[String(name).toLowerCase()], p = running.where(String(id)) || (l && l.exe) || ''; if (!p || !fs.existsSync(p)) return false; shell.showItemInFolder(p); return true; });
const icons = new Map();
h('app-icon', id => { if (!WIN || !Desk.appId(id)) return null; if (!icons.has(id)) icons.set(id, shellBridge.ask('icon', { app: id }, 15000).then(x => { if (!x) { icons.delete(id); return null; } return 'data:image/png;base64,' + x; })); return icons.get(id); });
h('run-app', (id, quiet, name) => { if (!WIN || !Desk.appId(id)) return false; const go = () => spawn('explorer.exe', ['shell:AppsFolder\\' + id], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  if (quiet) startQuietly({ ask: running.ask, launch: go, is: l => { const w = parse(l); return match([{ id, name }], [w], null, startLinks())[id] ? { h: w.h, min: w.min } : null; } }).catch(() => {}); else go(); return true; });
h('win-settings', u => { if (WIN && /^ms-settings:[\w-]*$/.test(u)) shell.openExternal(u); });
// The power menu. Daybar's own data is written first. No answer isn't a failure: the PC may already be asleep.
const POWER = ['screens', 'sleep', 'hibernate', 'switch', 'signout', 'restart', 'shutdown', 'full', 'recovery', 'bios', 'uprestart', 'upshut'];
h('power', async what => { if (!WIN || !quick) return null; if (what === 'options') return quick.ask('poweroptions', {}, 12000); if (!POWER.includes(what)) return false; flush(); if (what === 'screens') await new Promise(r => setTimeout(r, 600)); return await quick.ask('dopower', { what }, what === 'bios' ? 60000 : 10000) !== false; });
h('lock', () => { if (WIN) spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { stdio: 'ignore' }); });
h('fonts', async () => { const r = WIN ? await shellBridge.ask('fonts', {}, 15000) : null; return [].concat(r || []).filter(f => typeof f === 'string' && !/["\\;{}<>]/.test(f)); });
const REG = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', regRun = a => new Promise(res => WIN ? execFile('reg.exe', a, { windowsHide: true }, (e, out) => res(e ? null : out)) : res(null));
h('taskbar-search', async v => { // the search box on the taskbar: 0 hides it
  if (Number.isInteger(v) && v >= 0 && v <= 3) await regRun(['add', REG, '/v', 'SearchboxTaskbarMode', '/t', 'REG_DWORD', '/d', String(v), '/f']);
  const m = /SearchboxTaskbarMode\s+REG_DWORD\s+0x(\w+)/i.exec(await regRun(['query', REG, '/v', 'SearchboxTaskbarMode']) || ''); return m ? parseInt(m[1], 16) : null;
});
h('news', () => { for (const k of news.on) if (news.st[k].due - Date.now() > 0 && Date.now() - (news.st[k].ok || 0) > 15000) news.st[k].due = 0; return news.tick().then(() => news.state()); });
h('link', u => { if (linkOk(u) || eventLink(u) || ['https://open-meteo.com/', 'https://www.theweathernetwork.com/', 'https://weather.gc.ca/', 'https://www.weather.gov/'].includes(u)) shell.openExternal(u); });
h('quick', async o => { const w = o && o.what; if (!['volume', 'mute', 'device', 'app', 'bright', 'panel', 'power', 'radio', 'hotspot', 'night', 'dark', 'project', 'sticky', 'motion', 'off', 'sleep', 'join', 'bt', 'tool'].includes(w)) return false; const ok = await quick.set(o); if (!['volume', 'app', 'bright', 'panel'].includes(w)) setTimeout(() => quick.tick(), 300); return ok; });
h('near', k => ['wifi', 'bluetooth'].includes(k) ? quick.near(k) : null);
h('dismiss', ids => quick.dismiss(Array.isArray(ids) ? ids.filter(i => /^\d+$/.test(i)) : null));
const OPEN = { networks: 'ms-availablenetworks:', cast: 'ms-settings-connectabledevices:devicediscovery', center: 'ms-actioncenter:' };
h('win-open', k => { if (!WIN) return; if (OPEN[k]) shell.openExternal(OPEN[k]); else if (k === 'project') spawn('DisplaySwitch.exe', [], { stdio: 'ignore' }).on('error', () => {}); });
h('econ', () => econ.tick(true));
h('places', n => weather.find(n));
h('weather', () => weather.refresh());
h('min', (k, on) => { if (TITLES[k]) on ? setMin(k, true) : restore(k); });
h('pane-key', k => k === 'all' ? allKey() : k === 'bar' ? barKey() : TITLES[k] && paneKey(k));
h('prompt', togglePrompt);
h('spotify', async (c, a, b, d) => c === 'connect' ? spotify.connect(a) : c === 'cancel' ? spotify.cancel() : c === 'disconnect' ? spotify.disconnect() : c === 'playlists' ? spotify.playlists(a) : c === 'cover' ? spotify.cover(a) : c === 'play' ? spotify.play(a, b, d).then(r => { if (r.ok && WIN) follow(); return r; }) : c === 'tracks' ? spotify.tracks(a, b) : c === 'dashboard' ? shell.openExternal('https://developer.spotify.com/dashboard') : null);
h('rates', async (c, a = {}) => { let r = null; if (c === 'refresh') await rates.refresh(); else if (c === 'set') r = await rates.set(a.name, a.hz, a.minutes); else if (c === 'keep') await rates.keep(); else if (c === 'revert') await rates.revert(); else if (c === 'endWarm') await rates.endWarm(a.name); else if (c === 'windows' && WIN) shell.openExternal('ms-settings:display-advanced'); return { ...ratesState(), error: r && r.error }; });
let cpu0 = null;
// The bars and the System pane share one reading.
let sysAt = 0, sysLast = null;
h('system', () => { if (!sysLast || Date.now() - sysAt > 1500) { sysAt = Date.now(); sysLast = readSystem(); } return sysLast; });
const readSystem = async () => {
  const t = os.cpus().reduce((a, c) => { const x = Object.values(c.times).reduce((m, n) => m + n, 0); return { all: a.all + x, idle: a.idle + c.times.idle }; }, { all: 0, idle: 0 }), cpu = cpu0 && t.all > cpu0.all ? Math.round((1 - (t.idle - cpu0.idle) / (t.all - cpu0.all)) * 100) : null; cpu0 = t;
  const more = WIN ? await sysBridge.ask('system', {}, 10000) : null;
  return { cpu, cpuName: (os.cpus()[0] || {}).model, mem: os.totalmem() - os.freemem(), memAll: os.totalmem(), up: os.uptime(), ...(more ? { ...more, up: os.uptime(), sent: more.up } : {}) };
};
h('thumb', async p => {
  if (!isFile(p)) return null; let i = null;
  if (/\.(png|jpe?g|gif|webp|bmp|heic|svg|pdf|mp4|mov|mkv|docx?|pptx?|xlsx?|psd|ai)$/i.test(p)) { try { i = await nativeImage.createThumbnailFromPath(p, { width: 320, height: 320 }); if (!i.isEmpty()) return { src: i.toDataURL(), full: true }; } catch {} }
  try { i = await app.getFileIcon(p, { size: 'large' }); return i.isEmpty() ? null : { src: i.toDataURL(), full: false }; } catch { return null; }
});
h('search', async (q, opened) => ({ items: await index.search(String(q), opened), ready: index.ready }));
h('contents', async words => {
  if (!WIN || !words.length) return [];
  const r = await search.ask('search', { words, limit: 15 }, 5000);
  return [].concat(r || []).filter(isFile).map(p => ({ path: p, name: path.basename(p), dir: false, inside: true }));
});
h('open', async p => isFile(p) ? await shell.openPath(p) : 'This file has been moved or deleted.');
h('reveal', p => { if (isFile(p)) shell.showItemInFolder(p); });
h('copy', t => clipboard.writeText(String(t)));
ipcMain.on('drag', (e, p) => { if (isFile(p)) e.sender.startDrag({ file: p, icon: nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }) }); });
h('media', async c => ['play', 'pause', 'next', 'prev'].includes(c) && WIN ? press(c) : null);
h('notify', (title, body) => toast(title, body, showBar));
h('apply', apply);
// Small update files (see update.js). Nothing is installed until you say so.
const Up = require('./update.js'), boot = global.daybarBoot || null, version = boot ? boot.version : require('../package.json').version;
const { Feed } = require('./feed.js'), feed = new Feed({ version, onChange: () => { all('update', null); upTick(); } }), feedOn = () => !!boot && ((data || {}).settings || {}).autoUpdate !== false;
setInterval(() => { if (ready && !launching) { feed.set(feedOn()); feed.tick(); } }, 30000);
const upBest = () => { const a = upScan(), b = feed.found; return upPick || (b && (!a || !Up.newer(a.version, b.version)) ? b : a); }, upRead = f => f.data || fs.readFileSync(f.path);
let upPick = null, upSeen = new Map(), upTold = false;
function upScan() { // the newest update waiting in Downloads
  let best = null, dir; try { dir = app.getPath('downloads'); } catch { return null; } let l = []; try { l = fs.readdirSync(dir).filter(n => /^daybar.*\.daybar$/i.test(n)).slice(0, 50); } catch {}
  for (const n of l) { const p = path.join(dir, n); try { const st = fs.statSync(p), k = `${p}|${st.size}|${+st.mtime}`; if (!upSeen.has(k)) { let v = null; try { if (st.size < 2e7) { const u = Up.read(fs.readFileSync(p)); v = { path: p, name: n, version: u.version, shell: u.shell, notes: u.notes }; } } catch {} upSeen.set(k, v); } const v = upSeen.get(k); if (v && Up.newer(v.version, version) && (!best || Up.newer(v.version, best.version))) best = v; } catch {} } return best;
}
const upState = () => { const f = upBest(), old = boot && Up.before(boot.dir, version, boot.built); return { version: Up.nice(version), can: !!boot, back: old && old !== version ? Up.nice(old) : null, checked: feed.at, feedError: feed.error, found: f && { version: Up.nice(f.version), name: f.name, online: f.name === 'GitHub', notes: f.notes, big: f.shell > (boot ? boot.shell : 1) } }; };
function upTick() { if (upTold || !ready || !boot) return; const f = upBest(); if (f && !Up.load(boot.dir).bad.includes(f.version)) { upTold = true; toast(`Daybar ${Up.nice(f.version)} is ready to install`, 'Click to see what is new and install it.', () => { showBar(); send(win, 'open-settings'); }); } }
setInterval(upTick, 60000);
function restart() { app.relaunch({ args: process.argv.slice(1).filter(a => !a.startsWith('--went-back=')) }); app.quit(); }
h('update', async c => {
  if (c === 'pick') { const r = await dialog.showOpenDialog(win, { title: 'Choose a Daybar update', filters: [{ name: 'Daybar update', extensions: ['daybar'] }], properties: ['openFile'] }); if (r.canceled || !r.filePaths[0]) return upState(); try { const u = Up.read(fs.readFileSync(r.filePaths[0])); if (!Up.newer(u.version, version)) return { ...upState(), error: `That file is Daybar ${Up.nice(u.version)}. You already have ${Up.nice(version)}.` }; upPick = { path: r.filePaths[0], name: path.basename(r.filePaths[0]), version: u.version, shell: u.shell, notes: u.notes }; } catch (e) { return { ...upState(), error: e.message }; } return upState(); }
  if (c === 'install') { const f = upBest(); if (!f || !boot) return { ...upState(), error: 'There is no update to install.' }; try { if (f.shell > boot.shell) throw Error('This update needs the full Daybar download.'); const u = Up.read(upRead(f)); if (u.version !== f.version || !Up.newer(u.version, version)) throw Error('That file changed. Choose it again.'); if (f.shell > boot.shell || u.shell > boot.shell) throw Error('This update needs the full Daybar download.'); if (!flush()) throw Error("Your data couldn't be saved, so nothing was changed."); Up.install(boot.dir, u); } catch (e) { return { ...upState(), error: /[A-Z].* /.test(e.message) && !e.code ? e.message : "The update couldn't be written to disk." }; } restart(); return { ...upState(), going: true }; }
  if (c === 'back') { const v = boot && Up.before(boot.dir, version, boot.built); if (!v) return upState(); flush(); Up.use(boot.dir, v === boot.built ? null : v); restart(); return { ...upState(), going: true }; }
  if (c === 'check') await feed.check();
  if (c === 'cancel') upPick = null; return upState();
});
h('import-ics', async () => {
  const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || win, { title: 'Import a calendar file', filters: [{ name: 'Calendar file', extensions: ['ics'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 30e6) return { error: 'That file is over 30 MB, which is too large to import.' };
  return { text: fs.readFileSync(r.filePaths[0], 'utf8') };
});
h('export-ics', async text => { const r = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow() || win, { title: 'Export calendar', defaultPath: 'daybar-calendar.ics' }); if (r.canceled) return false; fs.writeFileSync(r.filePath, text); return true; });
h('data-folder', () => shell.openPath(app.getPath('userData')));
h('quit', () => app.quit());
