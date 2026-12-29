// The Dock: a second window along the bottom of the main screen. It can stand in for the Windows taskbar.
const { app, BrowserWindow, ipcMain, screen, shell, nativeImage } = require('electron');
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const Bridge = require('./bridge.js'), D = require('./dockcore.js'), { Running, isPrivate } = require('./running.js');
const WIN = process.platform === 'win32', HEIGHT = 420, safeId = s => typeof s === 'string' && s.length > 0 && s.length < 400 && !/["<>|\r\n\0]/.test(s) && !/^[-/]/.test(s);

function createDock({ script, index, island }) {
  const file = path.join(app.getPath('userData'), 'dock.json');
  let cfg = { ...D.DEF }; try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {}
  const keep = () => { try { fs.writeFileSync(file + '.tmp', JSON.stringify(cfg)); fs.renameSync(file + '.tmp', file); } catch {} };
  const ab = new Bridge(script, 'apps'), sb = new Bridge(script, 'shell'), ask = (c, x, t) => WIN ? ab.ask(c, x, t) : Promise.resolve(null);
  let win = null, rects = [], width = 600, inside = false, full = false, under = false, peek = false, menu = false, sticky = false, shown = false, apps = [], appsAt = 0, watched = false, leaving = 0, stopped = false;
  const icons = new Map(), send = (c, d) => { if (win && !win.isDestroyed()) win.webContents.send(c, d); };

  // Which program each Start menu shortcut opens, to recognise apps that don't give Windows an ID.
  let from = null, links = {};
  function startLinks() {
    if (WIN && index.ready && from !== index.items) { from = index.items; links = {}; for (const i of index.items) if (i.n.endsWith('.lnk') && index.appRoots.some(r => i.p.startsWith(r))) { try { const l = shell.readShortcutLink(i.p), m = /--processStart[ =]"?([^" ]+)/i.exec(l.args || ''); if (l.target) links[i.n.slice(0, -4)] = m ? { exe: l.target, starts: m[1].toLowerCase() } : { exe: l.target }; } catch {} } }
    return links;
  }
  const running = new Running(ask, () => draw());
  async function listApps() {
    if (WIN && (!apps.length || Date.now() - appsAt > 6e5)) { const r = await sb.ask('apps', {}, 20000); if (r) { appsAt = Date.now(); apps = [].concat(r).filter(a => a.name && safeId(a.id)).sort((a, b) => a.name.localeCompare(b.name)); } }
    if (!cfg.pins && apps.length) { let names = []; try { names = fs.readdirSync(path.join(process.env.APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar')).filter(n => /\.lnk$/i.test(n)).map(n => n.slice(0, -4)); } catch {} cfg.pins = D.firstPins(apps, names); keep(); draw(); }
    return apps;
  }
  const state = () => ({ items: D.items(cfg.pins || [], running.state()), magnify: cfg.magnify, away: cfg.away, taskbar: cfg.taskbar, on: cfg.on, windows: WIN });
  const draw = () => { send('dock', state()); };
  const look = () => running.tick([...apps, ...(cfg.pins || [])], startLinks());

  function frame() { const a = screen.getPrimaryDisplay().workArea, w = Math.min(1200, a.width), h = Math.min(HEIGHT, a.height); return { x: Math.round(a.x + (a.width - w) / 2), y: a.y + a.height - h, width: w, height: h }; }
  function place() { if (win && !win.isDestroyed()) win.setBounds(frame()); }
  function update() {
    if (!win || win.isDestroyed()) return;
    const now = D.shown({ on: cfg.on, full, away: cfg.away, under, peek, menu });
    if (!cfg.on || full) { if (win.isVisible()) win.hide(); } else if (!win.isVisible()) { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); }
    if (now !== shown) { shown = now; send('shown', now); if (now && win.isVisible()) win.moveTop(); }
  }
  // Clicks pass through everywhere except the Dock and its menu.
  function pointer() {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds(), over = shown && D.inside(p, b, rects);
    if (!shown && D.edge(p, b, width)) { peek = true; leaving = 0; update(); }
    else if ((peek || menu) && !sticky) { if (over || (peek && D.edge(p, b, width))) leaving = 0; else if (!leaving) leaving = Date.now(); else if (Date.now() - leaving > 700) { peek = false; menu = false; leaving = 0; send('close'); update(); } }
    if (over !== inside) { inside = over; win.setIgnoreMouseEvents(!over); send('pointer', over); }
  }

  /* ---- the Windows taskbar ---- */
  // A second, separate helper brings the taskbar back if Daybar Island is ever ended without saying goodbye.
  function watch() {
    if (watched || !WIN) return; watched = true;
    try { spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', script, '-Mode', 'watch', '-Parent', String(process.pid), '-Was', String(cfg.was)], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => { watched = false; }).unref(); } catch { watched = false; }
  }
  async function taskbar() {
    if (!WIN) return; const hide = cfg.on && cfg.taskbar === true; if (!hide && cfg.was < 0) return;
    const r = await ask('taskbar', { hide, was: cfg.was }); if (r == null) return;
    const was = hide ? Number(r) : -1; if (was !== cfg.was) { cfg.was = was; keep(); }
    if (hide) watch(); else watched = false;
  }
  async function restore() { stopped = true; if (WIN && cfg.was >= 0) await ask('taskbar', { hide: false, was: cfg.was }, 4000).then(r => { if (r != null) { cfg.was = -1; keep(); } }); ab.stop(); sb.stop(); }

  async function set(k, v) {
    if (!['on', 'taskbar', 'away', 'magnify'].includes(k)) return; cfg[k] = !!v; keep(); draw(); update(); await taskbar(); setTimeout(place, 800);
  }
  const find = id => (cfg.pins || []).find(p => p.id === id) || (running.by[id] && { id, name: running.by[id].name });
  const launch = id => { if (WIN && safeId(id)) spawn('explorer.exe', ['shell:AppsFolder\\' + id], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); };
  async function press(id) {
    if (!find(id)) return; await look(); const ws = (running.by[id] || {}).windows || [], a = D.click(ws);
    if (a.do === 'launch') launch(id); else if (a.do === 'min') await running.act('min', id, a.h); else await running.front(a.h);
    running.n = 0; setTimeout(look, 400);
  }
  async function icon(id) {
    if (icons.has(id)) return icons.get(id);
    const got = (async () => {
      const x = running.by[id];
      if (x && x.other) { try { return (await app.getFileIcon(x.windows[0].exe, { size: 'large' })).toDataURL(); } catch { return null; } }
      if (!WIN || !safeId(id)) return null; const r = await sb.ask('icon', { app: id }, 15000); return r ? 'data:image/png;base64,' + r : null;
    })();
    icons.set(id, got); got.then(r => { if (!r) icons.delete(id); }); return got;
  }

  const mine = (c, f) => ipcMain.handle(c, (e, ...a) => win && e.sender === win.webContents ? f(...a) : null);
  mine('d-load', () => ({ ...state(), shown }));
  mine('d-rects', (list, w, open) => { rects = [].concat(list).filter(r => r && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(r[k]))).slice(0, 4); if (Number.isFinite(w)) width = w; sticky = open === 2; if (!!open !== menu) { menu = !!open; leaving = 0; update(); } });
  mine('d-press', id => press(String(id)));
  // App search. The Dock only takes the keyboard while the search box is open.
  function keys(on) { if (!win || win.isDestroyed()) return; win.setFocusable(on); win.setSkipTaskbar(true); if (on) { win.show(); win.focus(); } else if (win.isFocused()) win.blur(); }
  mine('d-keys', on => keys(!!on));
  mine('d-find', async q => { await listApps(); const pinned = new Set((cfg.pins || []).map(p => p.id)); return { ready: apps.length > 0, items: D.search(apps, String(q).slice(0, 100), cfg.used || {}).map(a => ({ id: a.id, name: a.name, pinned: pinned.has(a.id) })) }; });
  mine('d-open', async id => {
    id = String(id); if (!apps.some(a => a.id === id)) return; cfg.used ||= {}; cfg.used[id] = (cfg.used[id] || 0) + 1; keep(); keys(false);
    await look(); const ws = (running.by[id] || {}).windows || []; if (ws.length) await running.front((ws.find(w => !w.min) || ws[0]).h); else launch(id); setTimeout(look, 600);
  });
  mine('d-pin', async id => { const x = (await listApps()).find(a => a.id === id); if (!x) return; cfg.pins ||= []; if (!cfg.pins.some(p => p.id === x.id)) cfg.pins.push({ id: x.id, name: x.name }); keep(); draw(); });
  mine('d-icon', id => icon(String(id)));
  mine('d-windows', async id => { await look(); return (((running.by[String(id)] || {}).windows) || []).slice(0, 8).map(w => ({ h: w.h, title: isPrivate(w.title) ? 'Private window' : w.title, front: w.front })); });
  mine('d-act', async (what, id, h) => {
    id = String(id);
    if (what === 'front') return running.front(String(h));
    if (what === 'new') return launch(id);
    if (what === 'close') { const r = await running.act('close', id, h ? String(h) : undefined); draw(); return r; }
    const x = find(id); if (!x || !cfg.pins) return;
    if (what === 'pin' && safeId(id) && !(running.by[id] || {}).other && !cfg.pins.some(p => p.id === id)) cfg.pins.push({ id, name: x.name });
    else if (what === 'unpin') cfg.pins = cfg.pins.filter(p => p.id !== id);
    else if (what === 'before') cfg.pins = D.move(cfg.pins, id, String(h));
    keep(); draw();
  });
  mine('d-go', async what => {
    if (what === 'start') return ask('start');
    if (what === 'downloads') return shell.openPath(app.getPath('downloads'));
    if (what === 'bin' && WIN) spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    if (what === 'settings') island('settings');
  });
  mine('d-set', set);

  // The island's settings page reads and changes the Dock through this.
  async function fromIsland(cmd, a, b) {
    if (cmd === 'set') await set(a, b);
    if (cmd === 'add') { const x = (await listApps()).find(v => v.id === a); if (x) { cfg.pins ||= []; if (!cfg.pins.some(p => p.id === x.id)) cfg.pins.push({ id: x.id, name: x.name }); keep(); draw(); } }
    await listApps(); return { on: cfg.on, taskbar: cfg.taskbar === true, away: cfg.away, magnify: cfg.magnify, apps: apps.filter(x => !(cfg.pins || []).some(p => p.id === x.id)).map(x => ({ id: x.id, name: x.name })) };
  }

  win = new BrowserWindow({ ...frame(), show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, hasShadow: false, title: 'Daybar Dock',
    webPreferences: { preload: path.join(__dirname, 'dockpreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.setIgnoreMouseEvents(true); win.on('blur', () => send('close')); win.on('close', e => { if (!app.isQuitting) e.preventDefault(); });
  win.once('ready-to-show', () => { update(); listApps(); });
  win.loadFile(path.join(__dirname, 'dock.html'));
  setInterval(pointer, 60);
  (async function loop() { try { if (cfg.on && !full) { await listApps(); await look(); } await taskbar(); } catch {} if (!stopped) setTimeout(loop, 1500); })();
  (async function room() { try { if (WIN && cfg.on && cfg.away) { const r = await ask('under', { px: Math.round(78 * screen.getPrimaryDisplay().scaleFactor), skip: process.pid }); if (r != null && (r === '1') !== under) { under = r === '1'; if (under) peek = false; update(); } } } catch {} if (!stopped) setTimeout(room, 700); })();
  for (const e of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(e, () => setTimeout(place, 600));
  return { fromIsland, restore, full(v) { full = v; update(); }, get needsRestore() { return WIN && cfg.was >= 0; } };
}
module.exports = { createDock };
