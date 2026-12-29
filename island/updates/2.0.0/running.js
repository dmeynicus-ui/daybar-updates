// Works out which windows belong to which apps. Pure functions, no windows here.
const wait = ms => new Promise(r => setTimeout(r, ms)), low = s => String(s || '').toLowerCase(), base = p => low(p).split('\\').pop();
const parse = l => { const [h, min, front, aumid, exe, ...t] = String(l).split('|'); return { h, min: min === '1', max: min === '2', front: front === '1', aumid, exe, title: t.join('|') }; };
// Private browsing stays private: no tabs, titles or pictures.
const isPrivate = t => /(\(|[-\u2013\u2014] ?)[^()\u2013\u2014-]*\b(private|incognito|inprivate|tor)\b[^()]*\)?$/i.test(t);
const cleanTab = n => String(n || '').replace(/\s[-\u2013\u2014]\s(memory usage|part of group|audio (playing|muted)|inactive tab|camera|microphone|crashed)\b.*$/i, '').trim() || 'Untitled tab';
const HOSTS = new Set(['textinputhost.exe', 'shellexperiencehost.exe', 'searchhost.exe', 'startmenuexperiencehost.exe', 'lockapp.exe', 'applicationframehost.exe', 'daybar.exe', 'daybar island.exe']);
// Tests for one app: how sure we are that a window or program is this app (0 is no).
function tester(app, link) {
  const id = low(app.id), pack = /^([^\\!]+)_([a-z0-9]{13})!/.exec(id), tail = /^\{[0-9a-f-]+\}\\(.+)$/.exec(id), full = /^[a-z]:\\/.test(id) ? id : null, target = link && low(link.exe), starts = link && low(link.starts), home = target && target.slice(0, target.lastIndexOf('\\') + 1);
  const path = e => !e ? 0 : (full && e === full) || (tail && e.endsWith('\\' + tail[1])) ? 3 : pack && e.includes(`\\windowsapps\\${pack[1]}_`) && e.includes('__' + pack[2]) ? 3 : target && !starts && e === target ? 2 : starts && e.startsWith(home) && base(e) === starts ? 2 : 0;
  return { path, window: w => { const a = low(w.aumid); if (a && a === id) return 5; if (a && a.startsWith(id + '.') && !a.includes('_crx_')) return 4; if (a.includes('_crx_')) return 0; if (id === 'microsoft.windows.explorer') return base(w.exe) === 'explorer.exe' ? 3 : 0; return path(low(w.exe)); } };
}
// apps: everything installed or pinned. links: Start menu shortcuts, name -> { exe, starts }.
function match(apps, windows, programs, links = {}) {
  const uniq = [...new Map(apps.map(a => [low(a.id), a])).values()].map(a => ({ a, t: tester(a, links[low(a.name)]) })), by = {}, others = new Map();
  for (const w of windows) { if (HOSTS.has(base(w.exe))) { if (!w.aumid) continue; } let best = null, top = 0; for (const x of uniq) { const s = x.t.window(w); if (s > top) { top = s; best = x.a; } } if (best) (by[best.id] ||= { name: best.name, windows: [] }).windows.push(w); else if (w.exe) { const k = 'exe:' + low(w.exe); if (!others.has(k)) others.set(k, { name: base(w.exe).replace(/\.exe$/, '').replace(/^./, c => c.toUpperCase()), windows: [], other: true }); others.get(k).windows.push(w); } }
  if (programs) { const run = programs.map(low).filter(e => !HOSTS.has(base(e)) && !/^[a-z]:\\windows\\/.test(e)); for (const x of uniq) if (!by[x.a.id]) { const paths = run.filter(e => x.t.path(e)); if (paths.length) by[x.a.id] = { name: x.a.name, windows: [], bg: true, paths }; } } // Windows' own programs run all the time, so they don't count
  for (const [k, v] of others) by[k] = v; return by;
}
class Running {
  constructor(ask, push) { Object.assign(this, { ask, push, by: {}, programs: null, n: 0, tabs: new Map(), pics: new Map(), seq: 0, last: '' }); }
  async tick(apps, links) {
    this.args = [apps, links];
    const r = await this.ask('windows', { programs: this.n++ % 4 === 0 }); if (!r) return; if (r.programs) this.programs = [].concat(r.programs);
    this.by = match(apps, [].concat(r.windows || []).map(parse), this.programs, links); const s = this.state(), j = JSON.stringify(s); if (j !== this.last) { this.last = j; this.push('running', s); }
    const live = new Set(Object.values(this.by).flatMap(x => x.windows.map(w => w.h))); for (const k of this.pics.keys()) if (!live.has(k.split('|')[0])) this.pics.delete(k); // forget closed windows
  }
  state() { return Object.fromEntries(Object.entries(this.by).map(([k, v]) => [k, { name: v.name, n: v.windows.length, front: v.windows.some(w => w.front), bg: !!v.bg, other: !!v.other }])); }
  keep(k, v) { this.pics.delete(k); this.pics.set(k, v); if (this.pics.size > 80) this.pics.delete(this.pics.keys().next().value); }
  // The window list comes back at once; tabs and pictures follow as they're read.
  preview(id, pictures) {
    const me = ++this.seq, ws = ((this.by[id] || {}).windows || []).slice(0, 8), out = { id, windows: ws.map(w => isPrivate(w.title) ? { h: w.h, title: 'Private window', min: w.min, max: w.max, priv: true, tabs: [], done: true } : { h: w.h, title: w.title, min: w.min, max: w.max, tabs: [], done: false }) };
    (async () => { for (const o of out.windows) { if (o.priv) continue; const raw = [].concat(await this.ask('tabs', { h: o.h }, 7000) || []).map(l => ({ on: l[0] === '1', raw: l.slice(2) })); if (me !== this.seq) return; this.tabs.set(o.h, raw.map(t => t.raw)); const names = raw.map(t => cleanTab(t.raw)), cur = names[raw.findIndex(t => t.on)] || o.title; o.title = cur;
      if (pictures && !o.min) { const p = await this.ask('picture', { h: o.h }, 6000); if (me !== this.seq) return; if (p) this.keep(o.h + '|' + cur, 'data:image/jpeg;base64,' + p); }
      const pic = n => pictures ? this.pics.get(o.h + '|' + n) || null : null; o.img = pic(cur); o.tabs = raw.length > 1 ? raw.map((t, i) => ({ name: names[i], on: t.on, img: t.on ? null : pic(names[i]) })) : []; o.done = true; this.push('preview', out); } })();
    return out;
  }
  stop() { this.seq++; }
  async front(h, index) { const w = Object.values(this.by).flatMap(x => x.windows).find(w => w.h === String(h)); if (!w) return false; const t = Number.isInteger(index) ? (this.tabs.get(w.h) || [])[index] : null; return await this.ask('front', t != null ? { h: w.h, index, tab: t } : { h: w.h }, 8000) === true; }
  find(h) { return Object.values(this.by).flatMap(x => x.windows).find(w => w.h === String(h)); }
  // Closing, sizing, moving and ending. Only ever acts on windows and programs from the latest list.
  // Answers: done, open (still there, so probably asking something), denied, gone.
  async act(what, id, h, index) {
    const x = this.by[id]; if (!x) return 'gone'; const ws = h ? x.windows.filter(w => w.h === String(h)) : x.windows, look = async () => { this.n = 0; await this.tick(...this.args); };
    if (what === 'closetab') { const t = ws.length && h ? (this.tabs.get(ws[0].h) || [])[index] : null; if (t == null) return 'gone'; const ok = await this.ask('closetab', { h: ws[0].h, index, tab: t }, 8000); await wait(250); await look(); return ok ? 'done' : 'denied'; }
    if (!ws.length && !(what === 'end' && x.paths)) return 'gone'; let ok = true;
    if (['min', 'max', 'restore', 'move'].includes(what)) { for (const w of ws) if (!await this.ask(what === 'move' ? 'move' : 'show', { h: w.h, how: what })) ok = false; await wait(200); await look(); return ok ? 'done' : 'denied'; }
    if (what === 'end') { ok = false; if (ws.length) { for (const w of ws) if (await this.ask('end', { h: w.h })) ok = true; } else for (const p of x.paths) if (await this.ask('end', { path: p })) ok = true; await wait(500); await look(); return ok ? 'done' : 'denied'; }
    if (what !== 'close') return 'gone';
    for (const w of ws) if (!await this.ask('close', { h: w.h })) ok = false;
    let left = ws; for (let i = 0; i < 6 && left.length; i++) { await wait(300); await look(); left = ws.filter(w => this.find(w.h)); }
    if (!left.length) return 'done'; if (!ok) return 'denied'; await this.front(left[0].h); return 'open';
  }
  where(id) { const w = ((this.by[id] || {}).windows || [])[0]; return w ? w.exe : ''; }
  open(id) { const w = ((this.by[id] || {}).windows || [])[0]; return w ? this.front(w.h) : Promise.resolve(false); }
  forget() { this.seq++; this.pics.clear(); this.tabs.clear(); }
}
module.exports = { Running, match, parse, isPrivate, cleanTab };
