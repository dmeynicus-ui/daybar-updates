'use strict';
const C = Core, I = Island, api = window.daybar, $ = s => document.querySelector(s);
let D = { tasks: [], events: [], opened: {}, settings: {}, timer: null }, S = { ...I.DEF };
let media = { active: false }, QS = null, WX = null, EC = null, NW = null, UP = null, VERSION = '', WINDOWS = true;
let open = false, pinned = false, view = 'home', flash = null, openT, closeT, toastT, dragging = false, shortcutOk = true, bare = false, confirmP = null, found = null;

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') Object.assign(e.style, v);
    else if (['value', 'checked', 'disabled'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter(k => k != null && k !== false).map(k => k.nodeType ? k : String(k))); return e;
}
const ICON = { play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', next: 'M5 5v14l10-7zM19 5v14', prev: 'M19 5v14L9 12zM5 5v14', stop: 'M6 6h12v12H6z', x: 'M6 6l12 12M18 6 6 18', find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500 21 21', note: 'M9 18V5l10-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', pin: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8', sound: 'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M19 5l-1.500 1.500M6.500 17.500 5 19' };
function icon(n) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[n]); s.append(p); return s; }
const ib = (n, label, fn) => h('button', { class: 'icon', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(e); } }, icon(n));
let saveT; const save = () => { D.settings = S; clearTimeout(saveT); saveT = setTimeout(() => api.save(D), 0); };
function toast(text, undo) { const t = $('#toast'); if (!open) { flash = { text, until: Date.now() + 2500 }; return draw(); } t.replaceChildren(h('span', {}, text), undo ? h('button', { onclick: () => { undo(); t.hidden = true; } }, 'Undo') : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 3500); }

/* ---- what's happening ---- */
const nextEvent = now => C.expand(D.events, now, C.addDays(C.midnight(now), 8)).find(o => !o.allDay && o.start > now);
const battery = () => QS && QS.data && QS.data.battery != null ? { pct: QS.data.battery, charging: QS.data.charging } : null;
function battEl() { const b = battery(); if (!b) return ''; const c = b.charging ? ' charging' : b.pct <= 20 ? ' low' : ''; return h('span', { class: 'batt' + c, title: `Battery ${b.pct}%${b.charging ? ', plugged in' : ''}` }, `${b.pct}%`, h('i', {}, h('b', { style: { width: b.pct + '%' } }))); }
const time = now => C.fmtTime(now);
function state(now) { const b = battery(), n = nextEvent(now); return { flash, timer: D.timer, battery: b && b.pct, charging: b && b.charging, media, next: n && { title: n.ev.title, start: +n.start } }; }

/* ---- the closed island ---- */
let pillKey = '';
function drawPill() {
  const now = new Date(), a = I.activity(state(now), +now), key = JSON.stringify([a, time(now), battery(), a && a.kind === 'music' && media.art.length, S.h24]); if (key === pillKey) return; pillKey = key;
  const left = h('b', {}, time(now)), kids = [left];
  if (a) {
    const lead = a.kind === 'music' ? (media.art ? h('img', { src: 'data:image/jpeg;base64,' + media.art, alt: '' }) : icon('note')) : '';
    kids.push(lead, h('span', { class: 'grow cut' + (a.kind === 'low' ? ' low' : '') }, a.text, a.sub && a.kind !== 'timer' ? h('span', { class: 'dim' }, '  ' + a.sub) : ''),
      a.kind === 'music' ? h('span', { class: 'bars' }, h('i'), h('i'), h('i')) : a.kind === 'timer' ? h('span', { class: 'accent' }, a.sub) : '', a.kind === 'low' ? '' : battEl());
  } else kids.push(h('span', { class: 'grow' }), battEl());
  $('#pill').replaceChildren(...kids.filter(Boolean)); if (!open) size();
}
function size() {
  const el = $('#island'), tucked = !open && S.tuck && !flash && !bare; let w, ht;
  el.classList.toggle('open', open); el.classList.toggle('closed', !open); el.classList.toggle('tucked', !!tucked); $('#pill').hidden = open; $('#sheet').hidden = !open;
  if (open) { w = 620; ht = Math.min(500, $('#sheet').scrollHeight); } else if (tucked) { w = 120; ht = 6; } else { const a = I.activity(state(new Date()), Date.now()); w = a ? 360 : battery() ? 190 : 120; ht = 34; }
  el.style.width = w + 'px'; el.style.height = ht + 'px';
  api.rect({ x: Math.round((innerWidth - w) / 2), y: tucked ? 0 : I.TOP, width: w, height: ht }, open);
}

/* ---- opening and closing ---- */
function setOpen(on, v) {
  clearTimeout(openT); clearTimeout(closeT); if (v) view = v; const was = open; open = on;
  if (!on) { pinned = false; confirmP = null; if (document.activeElement) document.activeElement.blur(); api.keys(false); $('#toast').hidden = true; pillKey = ''; size(); return drawPill(); }
  if (!was && !v) view = 'home'; draw();
}
const typing = () => { const a = document.activeElement; return !!a && a.tagName === 'INPUT' && a.type === 'text' && !!a.value; };
function pointer(over) {
  clearTimeout(openT); clearTimeout(closeT);
  if (over && !open && S.hover) openT = setTimeout(() => setOpen(true), 160);
  if (!over && open && !pinned && !dragging && !typing()) closeT = setTimeout(() => setOpen(false), 550);
}

/* ---- timer ---- */
const left = () => !D.timer ? S.focus * 60000 : D.timer.pausedLeft != null ? D.timer.pausedLeft : Math.max(0, D.timer.endsAt - Date.now());
function start(mode) { const ms = (mode === 'focus' ? S.focus : S.rest) * 60000; D.timer = { mode, endsAt: Date.now() + ms, pausedLeft: null }; save(); draw(); }
function toggle() { const t = D.timer; if (!t) return start('focus'); if (t.pausedLeft != null) { t.endsAt = Date.now() + t.pausedLeft; t.pausedLeft = null; } else t.pausedLeft = left(); save(); draw(); }
function checkTimer() {
  const t = D.timer; if (!t || t.pausedLeft != null || Date.now() < t.endsAt) return;
  const late = Date.now() - t.endsAt > 120000; // the laptop was asleep: don't announce something long over
  if (t.mode === 'focus' && !late) { api.notify('Focus session finished', `Break for ${S.rest} minutes.`); start('break'); } else { if (!late) api.notify('Break finished', 'Start the next session when you are ready.'); D.timer = null; save(); draw(); }
}
const reminded = new Set();
function remind() { const now = new Date(); for (const o of C.expand(D.events, C.midnight(now), C.addDays(now, 2))) { const m = o.ev.remind; if (m == null || o.allDay) continue; const at = o.start - m * 60000, k = o.ev.id + o.day; if (+now >= at && +now - at < 90000 && !reminded.has(k)) { reminded.add(k); api.notify(o.ev.title, m ? `Starts at ${C.fmtTime(o.start)}` : 'Starting now'); } } }

/* ---- views ---- */
const media_ = c => async () => { if (c === 'play' || c === 'pause') { media.playing = c === 'play'; draw(); } await api.media(c); };
function wxText() { const n = WX && WX.data && WX.data.now; if (!n) return null; const T = v => Math.round(S.units === 'f' ? v * 9 / 5 + 32 : v) + '°', c = n.code, what = c === 0 ? 'Clear' : c < 3 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c < 50 ? 'Fog' : c < 70 ? 'Rain' : c < 80 ? 'Snow' : c < 85 ? 'Showers' : c < 90 ? 'Snow showers' : 'Thunderstorms', d = WX.data.days[0] || {}; return { temp: T(n.temp), what, range: d.max != null ? `High ${T(d.max)}, low ${T(d.min)}` : '', rain: d.rain }; }
const VIEWS = {
  home() {
    const now = new Date(), w = wxText(), n = nextEvent(now), t = D.timer, running = t && t.pausedLeft == null, b = battery(), todo = D.tasks.filter(x => !x.done);
    return h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'big' }, time(now)), h('div', { class: 'row' }, h('span', { class: 'dim grow' }, now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })), battEl())),
      h('button', { class: 'card item', onclick: () => S.place ? null : go('settings') }, w ? [h('div', { class: 'big' }, w.temp), h('div', { class: 'cut' }, `${w.what} in ${S.place.name}`), h('div', { class: 'dim cut' }, w.range + (w.rain ? `, ${w.rain}% rain` : ''))] : h('div', { class: 'dim' }, S.place ? (WX && WX.error) || 'Getting the forecast' : 'Choose a town to see the weather')),
      h('div', { class: 'card wide row' }, h('div', { class: 'art' }, media.active && media.art ? h('img', { src: 'data:image/jpeg;base64,' + media.art, alt: '' }) : icon('note')), h('div', { class: 'grow' }, h('div', { class: 'mid cut' }, media.active ? media.title || 'Unknown title' : 'Nothing playing'), h('div', { class: 'dim cut' }, media.active ? media.artist : 'Start something in Spotify or your browser')),
        media.active ? [ib('prev', 'Previous track', media_('prev')), ib(media.playing ? 'pause' : 'play', media.playing ? 'Pause' : 'Play', media_(media.playing ? 'pause' : 'play')), ib('next', 'Next track', media_('next'))] : ''),
      h('button', { class: 'card item', onclick: () => go('calendar') }, h('div', { class: 'dim' }, 'Next up'), h('div', { class: 'mid cut' }, n ? n.ev.title : 'Nothing scheduled'), h('div', { class: 'dim cut' }, n ? `${C.ymd(n.start) === C.ymd(now) ? 'Today' : n.start.toLocaleDateString('en-CA', { weekday: 'short' })} at ${C.fmtTime(n.start)}` : todo.length ? `${todo.length} task${todo.length > 1 ? 's' : ''} open` : 'This week is clear')),
      h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('div', { class: 'dim' }, t && t.mode === 'break' ? 'Break' : 'Focus'), h('div', { class: 'mid', id: 'left' }, I.clock(left()))), ib(running ? 'pause' : 'play', running ? 'Pause timer' : 'Start timer', toggle), t ? ib('stop', 'Stop timer', () => { D.timer = null; save(); draw(); }) : ''));
  },
  tasks() {
    const add = h('input', { type: 'text', placeholder: 'Add a task and press Enter', 'aria-label': 'Add a task', onkeydown: e => { if (e.key !== 'Enter' || !add.value.trim()) return; D.tasks.push({ id: C.uid(), title: add.value.trim(), done: false, created: Date.now() }); save(); draw(); $('#view input').focus(); } });
    const rows = [...D.tasks].sort((a, b) => a.done - b.done).slice(0, 60);
    return h('div', {}, h('div', { class: 'field' }, add), rows.length ? h('div', { class: 'list' }, rows.map(t => h('div', { class: 'item' + (t.done ? ' done' : '') }, h('button', { class: 'tick', role: 'checkbox', 'aria-checked': String(t.done), 'aria-label': t.title, onclick: () => { t.done = !t.done; save(); draw(); } }), h('span', { class: 'grow cut name' }, t.title), ib('x', `Delete ${t.title}`, () => { const i = D.tasks.indexOf(t); D.tasks.splice(i, 1); save(); draw(); toast('Task deleted', () => { D.tasks.splice(i, 0, t); save(); draw(); }); })))) : h('div', { class: 'empty' }, 'No tasks yet.'));
  },
  calendar() {
    const now = new Date(), add = h('input', { type: 'text', placeholder: 'Add an event, like "lab Thu 2-4pm"', 'aria-label': 'Add an event', onkeydown: e => { if (e.key !== 'Enter') return; const q = C.parseQuick(add.value, new Date()); if (!q.title || !q.found) return toast('Add a day or a time, like "Friday 3pm".'); D.events.push({ id: C.uid(), title: q.title, start: q.start, end: q.end, allDay: !!q.allDay, cat: 'blue', remind: q.allDay ? null : 10, repeat: q.repeat || null, exdates: [] }); save(); draw(); toast(`Added ${q.title}`); $('#view input').focus(); } });
    const list = C.expand(D.events, C.midnight(now), C.addDays(C.midnight(now), 14)).filter(o => o.end > now).slice(0, 40); let day = '';
    return h('div', {}, h('div', { class: 'field' }, add), list.length ? h('div', { class: 'list' }, list.map(o => { const key = C.ymd(o.start < now ? now : o.start), head = key !== day ? h('div', { class: 'head' }, key === C.ymd(now) ? 'Today' : key === C.ymd(C.addDays(now, 1)) ? 'Tomorrow' : C.parse(key).toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })) : ''; day = key;
      return [head, h('div', { class: 'item' }, h('span', { class: 'dim', style: { width: '92px' } }, o.allDay ? 'All day' : C.fmtTime(o.start)), h('span', { class: 'grow cut' }, o.ev.title), ib('x', `Delete ${o.ev.title}`, () => { const i = D.events.indexOf(o.ev); D.events.splice(i, 1); save(); draw(); toast(o.ev.repeat ? 'Repeating event deleted' : 'Event deleted', () => { D.events.splice(i, 0, o.ev); save(); draw(); }); }))]; })) : h('div', { class: 'empty' }, 'Nothing in the next two weeks.'),
      h('div', { class: 'row', style: { padding: '8px' } }, h('button', { class: 'btn', onclick: importIcs }, 'Import a calendar file')));
  },
  search() {
    let hits = [], sel = 0, seq = 0; const list = h('div', { class: 'list' });
    const paint = () => list.replaceChildren(...(hits.length ? hits.map((x, i) => h('button', { class: 'item' + (i === sel ? ' sel' : ''), onclick: () => x.go() }, h('span', { class: 'grow' }, h('div', { class: 'cut' }, x.name), x.sub ? h('div', { class: 'dim cut' }, x.sub) : ''), h('span', { class: 'dim' }, x.kind))) : [h('div', { class: 'empty' }, inp.value.trim() ? 'No matches.' : 'Type to find apps and files, or do a sum.')]));
    const run = async () => {
      const q = inp.value.trim(), id = ++seq, sum = C.calc(q), r = await api.search(q); if (id !== seq) return;
      hits = [...(sum != null ? [{ name: String(sum), sub: 'Press Enter to copy', kind: 'Answer', go: () => { api.copy(String(sum)); toast('Copied'); } }] : []), ...r.items.map(f => { const app = /\.lnk$/i.test(f.name); return { name: app ? f.name.slice(0, -4) : f.name, sub: app ? '' : f.path.slice(0, -f.name.length - 1), kind: app ? 'App' : f.dir ? 'Folder' : 'File', path: f.path, go: async () => { const o = D.opened[f.path] || { n: 0 }; D.opened[f.path] = { n: o.n + 1, t: Date.now() }; save(); const err = await api.open(f.path); if (err) toast(err); else setOpen(false); } }; })]; sel = 0; paint(); if (open && view === 'search') size();
    };
    const inp = h('input', { type: 'text', placeholder: 'Search apps and files', 'aria-label': 'Search apps and files', spellcheck: 'false', oninput: run, onkeydown: e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); paint(); list.children[sel] && list.children[sel].scrollIntoView({ block: 'nearest' }); } else if (e.key === 'Enter' && hits[sel]) { if (e.ctrlKey && hits[sel].path) api.reveal(hits[sel].path); else hits[sel].go(); } } });
    paint(); run(); return h('div', {}, h('div', { class: 'field' }, icon('find'), inp), list);
  },
  controls() {
    const q = QS && QS.data; if (!q) return h('div', { class: 'empty' }, !WINDOWS ? 'Controls work on Windows.' : QS && QS.failed ? "Windows didn't answer. Daybar will keep trying." : 'Reading your laptop settings');
    const set = async (o, name) => { if (await api.quick(o) === false) toast(`Windows didn't allow that change to ${name}.`); };
    const slider = (label, ic, val, fn, muted) => h('div', { class: 'row' }, muted || h('span', { class: 'icon' }, icon(ic)), h('input', { type: 'range', min: 0, max: 100, value: val, 'aria-label': label, oninput: e => fn(+e.target.value), onpointerdown: () => { dragging = true; }, onpointerup: () => { dragging = false; } }));
    const out = q.out.find(x => x.def), tile = (label, on, fn) => h('button', { class: 'btn' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: fn }, label);
    const radio = (k, kind) => () => { const on = q[k] !== 'On'; q[k] = on ? 'On' : 'Off'; draw(); set({ what: 'radio', kinds: [kind], value: on }, kind); }, flip = k => () => { q[k] = !q[k]; draw(); set({ what: k, value: q[k] }, k === 'night' ? 'night light' : 'dark mode'); };
    const power = a => () => { if (a !== 'sleep' && confirmP !== a) { confirmP = a; return draw(); } confirmP = null; setOpen(false); api.power(a); };
    return h('div', { class: 'grid' },
      h('div', { class: 'card wide' }, out ? slider('Volume', '', out.vol, v => { out.vol = v; set({ what: 'volume', flow: 0, value: v }, 'volume'); }, ib(out.muted ? 'mute' : 'sound', out.muted ? 'Unmute' : 'Mute', () => { out.muted = !out.muted; draw(); set({ what: 'mute', flow: 0, value: out.muted }, 'sound'); })) : h('div', { class: 'dim' }, 'No sound device'),
        q.panel != null ? slider('Brightness', 'sun', q.panel, v => { q.panel = v; set({ what: 'panel', value: v }, 'brightness'); }) : ''),
      h('div', { class: 'card wide row', style: { flexWrap: 'wrap' } }, q.wifi ? tile(q.wifi === 'On' && q.wireless && q.net ? q.net : 'Wi-Fi', q.wifi === 'On', radio('wifi', 'WiFi')) : '', q.bluetooth ? tile('Bluetooth', q.bluetooth === 'On', radio('bluetooth', 'Bluetooth')) : '', q.night != null ? tile('Night light', q.night, flip('night')) : '', q.dark != null ? tile('Dark mode', q.dark, flip('dark')) : ''),
      h('div', { class: 'card wide row' }, h('span', { class: 'grow' }, battery() ? `Battery ${q.battery}%${q.charging ? ', plugged in' : ''}` : 'Power'), q.power ? h('select', { 'aria-label': 'Power mode', onchange: e => { q.power = e.target.value; e.target.blur(); set({ what: 'power', value: q.power }, 'power mode'); } }, [['saver', 'Best battery life'], ['balanced', 'Balanced'], ['fast', 'Best performance']].map(([v, l]) => { const o = h('option', { value: v }, l); o.selected = v === q.power; return o; })) : ''),
      h('div', { class: 'card wide row' }, h('button', { class: 'btn', onclick: () => { setOpen(false); api.lock(); } }, 'Lock'), h('button', { class: 'btn', onclick: power('sleep') }, 'Sleep'), h('button', { class: 'btn' + (confirmP === 'restart' ? ' warn' : ''), onclick: power('restart') }, confirmP === 'restart' ? 'Click again to restart' : 'Restart'), h('button', { class: 'btn' + (confirmP === 'shutdown' ? ' warn' : ''), onclick: power('shutdown') }, confirmP === 'shutdown' ? 'Click again to shut down' : 'Shut down')));
  },
  markets() {
    const now = Date.now(), ev = ((EC && EC.items) || []).filter(x => x.t > now - 3600000 && (x.level === 'High' || x.level === 'Medium')).slice(0, 6), items = [...((NW && NW.items) || [])].slice(0, 12), names = Object.fromEntries(((NW && NW.sources) || []).map(s => [s.id, s.name]));
    const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
    return h('div', { class: 'list' }, h('div', { class: 'head' }, 'Economic calendar'), ev.length ? ev.map(x => h('button', { class: 'item', onclick: () => api.link('https://www.forexfactory.com/calendar') }, h('span', { class: 'dot ' + x.level, title: x.level + ' impact' }), h('span', { class: 'dim', style: { width: '110px' } }, `${new Date(x.t).toLocaleDateString('en-CA', { weekday: 'short' })} ${C.fmtTime(new Date(x.t))}`), h('span', { class: 'grow cut' }, `${x.country}: ${x.title}`))) : h('div', { class: 'empty' }, (EC && EC.error) || 'No high or medium impact events left this week.'),
      h('div', { class: 'head' }, 'Headlines'), items.length ? items.map(x => h('button', { class: 'item', title: x.title, onclick: () => x.link && api.link(x.link) }, h('span', { class: 'grow' }, h('div', {}, x.title), h('div', { class: 'dim' }, `${names[x.src] || 'News'}, ${ago(x.t)}`)))) : h('div', { class: 'empty' }, 'Loading headlines'));
  },
  settings() {
    const check = (label, k) => h('label', { class: 'setting' }, h('span', {}, label), h('input', { type: 'checkbox', checked: !!S[k], onchange: e => { S[k] = e.target.checked; apply(); } }));
    const num = (label, k, l) => h('label', { class: 'setting' }, h('span', {}, label), h('select', { 'aria-label': label, onchange: e => { S[k] = +e.target.value; apply(); } }, l.map(v => { const o = h('option', { value: v }, `${v} min`); o.selected = v === S[k]; return o; })));
    const hits = h('div', { class: 'list' }), town = h('input', { type: 'text', placeholder: 'Town or city, then Enter', 'aria-label': 'Weather place', onkeydown: async e => { if (e.key !== 'Enter') return; const r = await api.findPlace(town.value); hits.replaceChildren(...(r.items && r.items.length ? r.items.slice(0, 5).map(p => h('button', { class: 'item', onclick: () => { S.place = p; town.value = ''; apply(); toast(`Weather set to ${p.name}`); } }, h('span', { class: 'grow' }, p.name), h('span', { class: 'dim' }, p.region))) : [h('div', { class: 'empty' }, r.error || 'No place by that name.')])); size(); } });
    return h('div', {},
      h('div', { class: 'setting' }, h('span', {}, 'Accent'), ['#7cc4ff', '#f5b83d', '#8fe0c0', '#c4a8ff', '#ff9d7a', '#f4f5f7'].map(c => h('button', { class: 'swatch', style: { background: c }, 'aria-label': 'Accent ' + c, 'aria-pressed': String(S.accent === c), onclick: () => { S.accent = c; apply(); } }))),
      dockSettings(),
      check('Open when I point at it', 'hover'), check('Tuck into the top edge while windows are open', 'tuck'), check('Hide during full-screen video and games', 'fullHide'), check('Show market news and events', 'markets'), check('24-hour clock', 'h24'), check('Start with Windows', 'startup'),
      h('label', { class: 'setting' }, h('span', {}, 'Temperature'), h('select', { 'aria-label': 'Temperature', onchange: e => { S.units = e.target.value; apply(); } }, [['c', 'Celsius'], ['f', 'Fahrenheit']].map(([v, l]) => { const o = h('option', { value: v }, l); o.selected = v === S.units; return o; }))),
      num('Focus length', 'focus', [15, 25, 45, 50, 60]), num('Break length', 'rest', [5, 10, 15]),
      h('div', { class: 'setting' }, h('span', {}, 'Weather place'), h('span', { class: 'dim' }, S.place ? S.place.name : 'Not set')), h('div', { class: 'field' }, town), hits,
      h('div', { class: 'setting' }, h('span', { class: 'dim' }, shortcutOk ? 'Ctrl + Shift + Space opens search. Esc closes.' : 'Ctrl + Shift + Space is used by another program.'), h('button', { class: 'btn', onclick: () => api.quit() }, 'Quit')),
      h('div', { class: 'setting' }, h('span', { class: 'dim' }, `Version ${VERSION}. ${UP && UP.found ? `Version ${UP.found.version} is available.` : UP && UP.error ? UP.error : UP && UP.at ? 'Up to date.' : ''}`), UP && UP.found && UP.found.data ? h('button', { class: 'btn on', onclick: () => api.update('install') }, 'Install and restart') : h('button', { class: 'btn', onclick: async () => { UP = await api.update('check'); draw(); } }, 'Check for updates')));
  }
};
let DK = null;
function dockSettings() {
  const box = h('div', {});
  const fill = () => {
    if (!DK) return; const tick = (label, k) => h('label', { class: 'setting' }, h('span', {}, label), h('input', { type: 'checkbox', checked: !!DK[k], onchange: async e => { DK = await api.dock('set', k, e.target.checked); fill(); } }));
    box.replaceChildren(tick('Show the Dock', 'on'), tick('Hide the Windows taskbar (and its tray icons)', 'taskbar'), tick('Move the Dock out of the way of windows', 'away'), tick('Magnify icons', 'magnify'),
      h('label', { class: 'setting' }, h('span', {}, 'Add an app to the Dock'), h('select', { 'aria-label': 'Add an app to the Dock', onchange: async e => { DK = await api.dock('add', e.target.value); fill(); toast('Added to the Dock.'); } }, h('option', { value: '' }, 'Choose'), DK.apps.map(a => h('option', { value: a.id }, a.name)))));
  };
  fill(); api.dock('state').then(s => { if (s) { DK = s; fill(); } }); return box;
}
async function importIcs() { const r = await api.import(); if (!r) return; if (r.error) return toast(r.error); const have = new Set(D.events.map(e => e.id)), fresh = r.events.filter(e => !have.has(e.id)); D.events.push(...fresh); save(); draw(); toast(`Imported ${fresh.length} event${fresh.length === 1 ? '' : 's'}`); }
function apply() { C.opts.h24 = S.h24; document.documentElement.style.setProperty('--accent', S.accent); save(); setTimeout(async () => { const r = await api.settings(); shortcutOk = r.shortcutOk; }, 50); draw(); }

const TABS = [['home', 'Home'], ['tasks', 'Tasks'], ['calendar', 'Calendar'], ['search', 'Search'], ['controls', 'Controls'], ['markets', 'Markets']];
function go(v) { view = v; confirmP = null; pinned = pinned || v !== 'home'; draw(); const i = $('#view input[type=text]'); if (i && v !== 'settings') { api.keys(true); i.focus(); } }
function draw() {
  pillKey = ''; drawPill(); if (!open) return size();
  $('#pill').hidden = true; $('#sheet').hidden = false;
  if (view === 'markets' && !S.markets) view = 'home';
  $('#tabs').replaceChildren(...TABS.filter(t => S.markets || t[0] !== 'markets').map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(view === k), onclick: () => { pinned = true; go(k); } }, l)), h('span', { class: 'grow' }),
    h('button', { class: 'icon', 'aria-label': pinned ? 'Unpin' : 'Keep open', title: pinned ? 'Unpin' : 'Keep open', 'aria-pressed': String(pinned), style: { color: pinned ? 'var(--accent)' : 'var(--dim)' }, onclick: () => { pinned = !pinned; draw(); } }, icon('pin')), ib('gear', 'Settings', () => { pinned = true; go('settings'); }), ib('x', 'Close', () => setOpen(false)));
  const v = $('#view'), y = v.dataset.view === view ? v.scrollTop : 0; v.dataset.view = view; v.replaceChildren(VIEWS[view]()); v.scrollTop = y; size();
}
// Fresh readings redraw the open view, but never while something is being typed, chosen or dragged.
function refresh(...views) { drawPill(); if (!open || !views.includes(view) || dragging) return; const a = document.activeElement; if (a && /INPUT|SELECT/.test(a.tagName)) return; draw(); }

async function boot() {
  const r = await api.load(); if (r.data) D = { ...D, ...r.data }; S = { ...I.DEF, ...D.settings }; D.settings = S; C.opts.h24 = S.h24; document.documentElement.style.setProperty('--accent', S.accent);
  media = r.media; QS = r.quick; WX = r.weather; EC = r.econ; NW = r.news; VERSION = r.version; WINDOWS = r.windows;
  $('#pill').addEventListener('click', () => { pinned = true; setOpen(true); });
  $('#sheet').addEventListener('pointerdown', e => { if (!e.target.closest('button, input, select')) return; pinned = pinned || !!e.target.closest('input, select'); if (e.target.closest('input[type=text]')) api.keys(true); });
  addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  api.on('pointer', pointer); api.on('blur', () => { if (open) setOpen(false); });
  api.on('summon', v => { pinned = true; setOpen(true, v); go(v); });
  api.on('media', m => { const changed = m.title !== media.title || m.playing !== media.playing || m.active !== media.active || m.art !== media.art; media = m; if (changed) refresh('home'); });
  api.on('quick', q => { QS = q; refresh('home', 'controls'); }); api.on('weather', w => { WX = w; refresh('home'); }); api.on('econ', e => { EC = e; refresh('markets'); }); api.on('news', n => { NW = n; refresh('markets'); });
  api.on('update', async () => { UP = await api.update('state'); refresh('settings'); });
  api.on('bare', b => { if (b === bare) return; bare = b; if (!open) { size(); } });
  api.on('flash', t => { flash = { text: t, until: Date.now() + 2500 }; draw(); setTimeout(draw, 2600); });
  const s = await api.settings(); shortcutOk = s.shortcutOk;
  if (r.recovered) flash = { text: 'Restored your data from a backup', until: Date.now() + 5000 };
  let minute = new Date().getMinutes();
  setInterval(() => { checkTimer(); remind(); drawPill(); const l = $('#left'); if (l) l.textContent = I.clock(left()); const m = new Date().getMinutes(); if (m !== minute) { minute = m; refresh('home', 'calendar', 'markets'); } }, 1000);
  draw();
}
boot();
