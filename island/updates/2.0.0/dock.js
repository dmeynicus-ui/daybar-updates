'use strict';
const api = window.dock, C = window.DockCore, $ = s => document.querySelector(s), bar = $('#bar'), tip = $('#tip'), menu = $('#menu');
let S = { items: [], magnify: true }, key = '', over = false, drag = null, hideT = null, menuFor = null;
const pics = new Map(), el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } e.append(...kids); return e; };
const GLYPH = { start: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', downloads: 'M12 4v11M7 11l5 5 5-5M5 20h14', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13' };
function glyph(k) { const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', GLYPH[k]); s.append(p); return s; }
function picture(x) {
  const have = pics.get(x.id); if (have) return el('img', { src: have, alt: '' });
  const s = el('span', { class: 'letter' }, (/[\p{L}\p{N}]/u.exec(x.name) || ['?'])[0].toUpperCase());
  api.icon(x.id).then(src => { if (!src) return; pics.set(x.id, src); if (s.isConnected) s.replaceWith(el('img', { src, alt: '' })); });
  return s;
}
function item(x) {
  const b = el('button', { class: 'it' + (x.front ? ' front' : ''), 'aria-label': x.name + (x.n ? ', open' : ''), 'data-name': x.name, 'data-id': x.id, draggable: x.pinned,
    onclick: () => { closeMenu(); api.press(x.id); }, oncontextmenu: e => { e.preventDefault(); appMenu(x, b); }, onauxclick: e => { if (e.button === 1) api.act('new', x.id); },
    ondragstart: e => { drag = x.id; e.dataTransfer.setData('text/plain', x.id); }, ondragend: () => { drag = null; }, ondragover: e => { if (drag && x.pinned && drag !== x.id) { e.preventDefault(); b.classList.add('over'); } }, ondragleave: () => b.classList.remove('over'), ondrop: e => { e.preventDefault(); if (drag) api.act('before', drag, x.id); } },
    picture(x), x.n ? el('i', { class: 'run' }) : '');
  return b;
}
const fixed = (k, name) => el('button', { class: 'it', 'aria-label': name, 'data-name': name, onclick: () => { closeMenu(); api.go(k); }, oncontextmenu: e => { e.preventDefault(); dockMenu(e.currentTarget); } }, glyph(k));
function draw() {
  const k = JSON.stringify(S.items); if (k === key) return report(); key = k;
  const pinned = S.items.filter(x => x.pinned), other = S.items.filter(x => !x.pinned);
  bar.replaceChildren(fixed('start', 'Start'), el('span', { class: 'sep' }), ...pinned.map(item), ...(other.length ? [el('span', { class: 'sep' }), ...other.map(item)] : []), el('span', { class: 'sep' }), fixed('downloads', 'Downloads'), fixed('bin', 'Recycle Bin'));
  size(null); report();
}
// Icons shrink when there are many, and swell under the pointer.
const base = () => { const n = bar.querySelectorAll('.it').length || 1; return Math.max(26, Math.min(44, Math.floor((innerWidth - 140) / n) - 6)); };
function size(x) {
  const b = base(), big = Math.min(68, b * 1.55), list = [...bar.querySelectorAll('.it')];
  const mids = list.map(e => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; });
  list.forEach((e, i) => { const d = x == null || !S.magnify ? 1 : Math.min(1, Math.abs(mids[i] - x) / (b * 2.6)), s = b + (big - b) * Math.cos(d * Math.PI / 2) ** 2 * (d < 1 ? 1 : 0); e.style.width = e.style.height = Math.round(s) + 'px'; });
}
function report() {
  const away = document.body.classList.contains('away'), r = bar.getBoundingClientRect(), rects = [];
  if (!away) rects.push({ x: r.x, y: innerHeight - 6 - (over ? 82 : 62), width: r.width, height: (over ? 82 : 62) + 6 });
  if (!menu.hidden) { const m = menu.getBoundingClientRect(); rects.push({ x: m.x, y: m.y, width: m.width, height: m.height + 16 }); }
  api.rects(rects, r.width, menu.hidden ? 0 : asking ? 2 : 1);
}
function closeMenu() { if (menu.hidden) return; menu.hidden = true; menuFor = null; asking = false; report(); }
function openMenu(anchor, rows) {
  if (rows.length && !String(rows[0]).startsWith('Hide the Windows taskbar and')) asking = false;
  tip.hidden = true; menu.replaceChildren(...rows.map(r => r === '-' ? el('hr') : typeof r === 'string' ? el('p', {}, r) : el('button', { role: 'menuitem', title: r[0], onclick: () => { closeMenu(); r[1](); } }, r[0])));
  menu.hidden = false; const a = anchor.getBoundingClientRect(); menu.style.left = Math.max(8, Math.min(innerWidth - 268, a.x + a.width / 2 - 130)) + 'px'; report();
}
async function appMenu(x, anchor) {
  menuFor = x.id; const ws = x.n ? await api.windows(x.id) : []; if (menuFor !== x.id) return;
  openMenu(anchor, [x.name, ...ws.map(w => [(w.front ? '• ' : '') + (w.title || x.name), () => api.act('front', x.id, w.h)]), ws.length ? '-' : null,
    x.other ? null : [x.n ? 'Open a new window' : 'Open', () => api.act('new', x.id)], x.other ? null : [x.pinned ? 'Remove from Dock' : 'Keep in Dock', () => api.act(x.pinned ? 'unpin' : 'pin', x.id)],
    ws.length ? [ws.length > 1 ? 'Close all windows' : 'Close window', () => api.act('close', x.id)] : null].filter(Boolean));
}
function dockMenu(anchor) {
  openMenu(anchor, [[S.taskbar === true ? 'Show the Windows taskbar' : 'Hide the Windows taskbar', () => api.set('taskbar', S.taskbar !== true)], [S.away ? 'Keep the Dock on screen' : 'Move out of the way of windows', () => api.set('away', !S.away)], [S.magnify ? 'Turn off magnification' : 'Turn on magnification', () => api.set('magnify', !S.magnify)], '-', ['Add apps and settings', () => api.go('settings')]]);
}
let asked = false, asking = false;
function apply(s) {
  S = s; draw();
  // Asked once. Until there's an answer, the Windows taskbar is left as it is.
  if (S.windows && S.taskbar == null && !asked && S.items.length && !document.body.classList.contains('away')) { asked = true; asking = true; openMenu(bar.firstElementChild, ['Hide the Windows taskbar and use this Dock instead? Tray icons are hidden with it. Right-click Start on the Dock to change this.', ['Hide the taskbar', () => api.set('taskbar', true)], ['Keep both', () => api.set('taskbar', false)]]); }
}
bar.addEventListener('pointermove', e => {
  if (!over) { over = true; report(); }
  const t = e.target.closest('.it'); size(e.clientX);
  if (t && menu.hidden) { const r = t.getBoundingClientRect(); tip.textContent = t.dataset.name; tip.style.left = Math.max(70, Math.min(innerWidth - 70, r.x + r.width / 2)) + 'px'; tip.hidden = false; }
});
const leave = () => { if (!over) return; over = false; tip.hidden = true; size(null); setTimeout(report, 120); };
bar.addEventListener('pointerleave', leave);
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) closeMenu(); });
api.on('dock', apply); api.on('pointer', on => { if (!on) leave(); }); api.on('close', closeMenu);
api.on('shown', v => { document.body.classList.toggle('away', !v); if (!v) { closeMenu(); leave(); } setTimeout(() => apply(S), 280); });
api.load().then(s => { document.body.classList.toggle('away', !s.shown); apply(s); });
