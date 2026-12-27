'use strict';
// Screens that live in their own windows, plus the Widgets and Display panels.
const fill = { background: 'var(--lichen)' };
const minned = () => !!(PANES && (PANES.list.find(x => x.kind === KIND) || {}).min);
function paneHead() {
  const m = minned(), key = D.settings.showKeys && keyOf(KIND), n = NAMES[KIND], head = $('#head'); document.body.classList.toggle('min', m); head.hidden = false; head.onclick = m ? () => api.min(KIND, false) : null; head.title = m ? `Restore ${n}` : '';
  head.replaceChildren(h('b', { class: 'grow cut' }, n), key ? h('button', { class: 'keycap', title: `${m ? 'Restore' : 'Minimize'} ${n} (${keyName(key)})`, 'aria-label': `${m ? 'Restore' : 'Minimize'} ${n}, ${keyName(key)}`, onclick: e => { e.stopPropagation(); api.min(KIND, !m); } }, keyName(key).replace(/ /g, '')) : '', key ? '' : ib(m ? 'up' : 'min', `${m ? 'Restore' : 'Minimize'} ${n}`, () => api.min(KIND, !m)), m ? '' : ib('x', `Hide ${n}`, () => api.widget(KIND, false)));
}
// Drag a pane's edge or corner on the desktop. The panes on that side follow as you go.
function edgeGrips() {
  for (const side of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const g = h('i', { class: 'wedge ' + side, 'aria-hidden': 'true' }); document.body.append(g);
    g.addEventListener('pointerdown', async e => {
      if (e.button || D.settings.edgeDrag === false) return; e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch {} const x = e.screenX, y = e.screenY; let next = null, busy = false, moved = false, over = false, old = null; g.classList.add('on');
      const send = async () => { if (busy) return; busy = true; while (next) { const q = next; next = null; await api.panes(q); } busy = false; }, msg = (m, o) => ({ edge: KIND, side, dx: m.screenX - x, dy: m.screenY - y, ...o });
      const mv = m => { if (over || (!moved && Math.abs(m.screenX - x) + Math.abs(m.screenY - y) < 4)) return; next = msg(m, moved ? {} : { start: true }); if (!moved && !busy) { moved = true; busy = true; const first = next; next = null; api.panesSaved().then(async s => { old = s; await api.panes(first); busy = false; send(); }); } else send(); };
      const end = async (m, cancel) => { if (over) return; over = true; g.classList.remove('on'); removeEventListener('keydown', key, true); g.removeEventListener('pointermove', mv); if (!moved) return; next = null; while (busy) await new Promise(r => setTimeout(r, 10)); await api.panes(msg(m, cancel ? { cancel: true } : { end: true })); if (!cancel) toast('Panes resized', () => api.panes({ restore: old })); };
      const key = k => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(e, true); } }; addEventListener('keydown', key, true); g.addEventListener('pointermove', mv); g.addEventListener('pointerup', m => end(m), { once: true }); g.addEventListener('pointercancel', () => end(e, true), { once: true });
    });
  }
}
// Ctrl and the wheel over a pane's title changes how see-through that pane is.
function ownOpacity(k, v) { const s = D.settings, o = { ...s.paneOpacity }; if (v == null) delete o[k]; else o[k] = Math.min(100, Math.max(20, v)); s.paneOpacity = o; applyLook(); save(); return o[k]; }
addEventListener('wheel', e => { if (ROLE !== 'widget' || !e.ctrlKey || !e.target.closest || !e.target.closest('#head')) return; e.preventDefault(); toast(`${NAMES[KIND]} opacity ${ownOpacity(KIND, design('pane').opacity + (e.deltaY < 0 ? 5 : -5))}%`); }, { passive: false });
function gotPanes(p) { if (!p) return; PANES = p; if (ROLE === 'widget') paneHead(); if (ROLE === 'keys') render(); if (ui.panel === 'settings' && tab === 'Panes') { const l = document.activeElement && document.activeElement.getAttribute('aria-label'); render(); if (l) { const b = [...document.querySelectorAll('#panel [aria-label]')].find(x => x.getAttribute('aria-label') === l); if (b) b.focus(); } } }
let paneMode = 'move', sized = null;
const setPanes = async o => gotPanes(await api.panes(o));
function panesTab() {
  if (!PANES) return []; const P = PANES, ms = P.monitors, on = P.list.filter(x => x.on), many = ms.length > 1, short = i => `monitor ${i + 1}`;
  const preset = async (ids, msg) => { const old = await api.panesSaved(); picked = null; await setPanes({ preset: ids }); toast(msg, () => setPanes({ restore: old })); };
  const x0 = Math.min(...ms.map(d => d.bounds.x)), y0 = Math.min(...ms.map(d => d.bounds.y)), w = Math.max(...ms.map(d => d.bounds.x + d.bounds.width)) - x0, ht = Math.max(...ms.map(d => d.bounds.y + d.bounds.height)) - y0, k = Math.min(840 / w, 236 / ht);
  const drop = (kind, d, slot) => { picked = null; setPanes({ move: kind, display: d.id, slot }); };
  const where = (d, s) => { const n = d.slots.indexOf(s), c = n % d.cols, r = Math.floor(n / d.cols); return `${d.rows === 2 ? ['top', 'bottom'][r] : (d.rows === 3 ? ['top', 'middle', 'bottom'] : ['row 1', 'row 2', 'row 3', 'row 4'])[r]} ${d.cols === 3 ? ['left', 'centre', 'right'][c] : d.cols === 2 ? ['left', 'right'][c] : 'column ' + (c + 1)}`; };
  const board = h('div', { class: 'board', style: { height: ht * k + 'px' } }, ms.map((d, i) => d.custom ? gridDesk(d, i, on, { left: (d.bounds.x - x0) * k + 'px', top: (d.bounds.y - y0) * k + 'px', width: d.bounds.width * k - 6 + 'px', height: d.bounds.height * k + 'px' }) : h('div', { class: 'desk', style: { left: (d.bounds.x - x0) * k + 'px', top: (d.bounds.y - y0) * k + 'px', width: d.bounds.width * k - 6 + 'px', height: d.bounds.height * k + 'px', gridTemplateColumns: `repeat(${d.cols},1fr)`, gridTemplateRows: `repeat(${d.rows},1fr)` } }, d.slots.map(s => {
    const p = on.find(x => x.display === d.id && x.slot === s), cell = h('button', { class: `cell${p ? ' full' : ''}${p && picked === p.kind ? ' held' : ''}`, draggable: !!p, 'aria-label': `${p ? p.name : 'Empty'}, ${short(i)}, ${where(d, s)}`, 'aria-pressed': String(!!(p && picked === p.kind)),
      onclick: () => { if (picked && !(p && p.kind === picked)) drop(picked, d, s); else { picked = p && picked !== p.kind ? p.kind : null; render(); } },
      ondragstart: e => { held = { c: 0, r: 0 }; drag = p.kind; e.dataTransfer.setData('application/x-daybar-pane', p.kind); e.dataTransfer.effectAllowed = 'move'; }, ondragover: e => { if ([...e.dataTransfer.types].includes('application/x-daybar-pane')) { e.preventDefault(); cell.classList.add('over'); } }, ondragleave: () => cell.classList.remove('over'), ondrop: e => { e.preventDefault(); const q = e.dataTransfer.getData('application/x-daybar-pane'); if (q && !(p && p.kind === q)) drop(q, d, s); } }, p ? p.name : ''); return cell; }))));
  const mode = h('div', { class: 'row' }, [['move', 'Move'], ['size', 'Resize']].map(([v, n]) => h('button', { class: paneMode === v ? 'cur' : '', 'aria-pressed': String(paneMode === v), onclick: () => { paneMode = v; picked = null; render(); } }, n)));
  if (paneMode === 'size') return [mode, ...sizeTab(P, on.filter(x => !x.tile), ms, { x0, y0, k, h: ht })];
  return [mode, h('div', {}, picked ? `Now click where ${NAMES[picked]} should go. If that spot is taken, the two swap.` : 'Drag a pane to a new spot, or click it and then click the spot.' + (ms.some(d => d.custom) ? ' On a monitor with its own grid, drag any edge or corner of a pane to resize it. The arrow keys move it, and Shift with an arrow resizes it.' : '')), board,
    shareBox(P), h('label', {}, h('input', { type: 'checkbox', checked: D.settings.edgeDrag !== false, 'aria-label': 'Drag edges on the desktop', onchange: e => { D.settings.edgeDrag = e.target.checked; applyLook(); save(); } }), 'Let me drag the edges of panes on the desktop to resize them'), h('h2', {}, 'Grid'), ms.map((d, i) => gridRow(d, i, many)),
    many ? h('div', { class: 'row tags' }, ms.map((d, i) => h('span', { class: 'dim', style: { marginRight: '10px' } }, `Monitor ${i + 1}: ${d.label || 'no name'}${d.main ? ' (main)' : ''}`))) : '',
    h('div', { class: 'row', style: { flexWrap: 'wrap' } }, many ? [ms.slice(0, -1).map((d, i) => h('button', { style: fill, onclick: () => preset([d.id, ms[i + 1].id], 'Panes split across both monitors') }, ms.length > 2 ? `Split across ${i + 1} and ${i + 2}` : 'Split across both')), ms.map((d, i) => h('button', { style: fill, onclick: () => preset([d.id], `All panes moved to ${short(i)}`) }, `All on ${short(i)}`))] : h('button', { style: fill, onclick: () => preset([ms[0].id], 'Default positions restored') }, 'Use default positions')),
    P.list.some(x => x.moved) ? h('div', {}, 'A monitor is missing, so its panes are on the main one for now. They go back when it returns.') : '',
    h('div', { class: 'row shows' }, h('span', {}, 'Show'), P.list.map(x => h('label', {}, h('input', { type: 'checkbox', checked: x.on, 'aria-label': `Show ${x.name}`, onchange: e => api.widget(x.kind, e.target.checked) }), x.name))),
    h('label', {}, h('input', { type: 'checkbox', checked: P.cols === 4, 'aria-label': 'Four columns', onchange: e => setPanes({ cols: e.target.checked ? 4 : 3 }) }), 'Use four columns on automatic monitors (busy ones add columns and rows by themselves)'),
    slider('Space between', 0, 40, 2, P.gap, ' px', null, v => setPanes({ gap: v })),
    h('label', {}, h('input', { type: 'checkbox', checked: P.fill, 'aria-label': 'Stretch panes', onchange: e => setPanes({ fill: e.target.checked }) }), 'Stretch panes to fill empty columns on automatic monitors'),
    h('label', {}, h('input', { type: 'checkbox', checked: P.top, 'aria-label': 'Panes on top', onchange: e => setPanes({ top: e.target.checked }) }), 'Keep panes above other windows')];
}

/* ---- a monitor with its own grid ---- */
let held = { c: 0, r: 0 }, gripping = false;
const undoPanes = async (o, msg) => { const old = await api.panesSaved(); await setPanes(o); toast(msg, () => setPanes({ restore: old })); };
function gridRow(d, i, many) {
  const c = d.custom, name = many ? `Monitor ${i + 1}` : 'This monitor', pick = (label, max, key) => h('label', {}, label, h('select', { 'aria-label': `${name} ${label.toLowerCase()}`, onchange: e => setPanes({ grid: d.id, cols: c.cols, rows: c.rows, [key]: +e.target.value }) }, Array.from({ length: max }, (_, n) => { const o = h('option', { value: n + 1 }, String(n + 1)); o.selected = n + 1 === c[key]; return o; })));
  return h('div', { class: 'row wrap' }, h('span', { class: 'lbl' }, name), h('button', { class: c ? '' : 'cur', 'aria-pressed': String(!c), 'aria-label': `${name}: Automatic`, onclick: () => c && undoPanes({ grid: d.id }, `${name} arranges itself again`) }, 'Automatic'), h('button', { class: c ? 'cur' : '', 'aria-pressed': String(!!c), 'aria-label': `${name}: My own grid`, onclick: () => c || undoPanes({ grid: d.id, cols: 6, rows: 4 }, `${name} has its own grid`) }, 'My own grid'), c ? [pick('Columns', 12, 'cols'), pick('Rows', 8, 'rows')] : '');
}
// While dragging, ask how everything would end up, one question at a time, and show the latest answer.
function looker(show) { let busy = false, next = null, live = true, was = ''; const run = async () => { busy = true; while (next && live) { const q = next; next = null; const r = await api.panes({ look: q }); if (live && r && (r.tiles || r.rects)) show(r); } busy = false; }; return { ask: q => { const j = JSON.stringify(q); if (j === was) return; was = j; next = q; if (!busy) run(); }, stop: () => { live = false; } }; }
function gridDesk(d, i, on, style) {
  const g = d.custom, mine = on.filter(x => x.display === d.id && x.tile), P = (v, n) => v / n * 100 + '%', box = t => ({ left: P(t.c, g.cols), top: P(t.r, g.rows), width: P(t.w, g.cols), height: P(t.h, g.rows) }), put = (e, t) => Object.assign(e.style, box(t));
  const els = {}, put2 = (kind, at, resize) => { picked = null; setPanes({ tile: kind, display: d.id, at, ...(resize && { resize: true }) }); }, clamp = t => { const w = Math.min(g.cols, Math.max(1, t.w)), h2 = Math.min(g.rows, Math.max(1, t.h)); return { w, h: h2, c: Math.min(g.cols - w, Math.max(0, t.c)), r: Math.min(g.rows - h2, Math.max(0, t.r)) }; };
  const usual = x => x && x.tile && x.display === d.id ? x.tile : { w: Math.max(1, Math.round(g.cols / 3)), h: Math.max(1, Math.round(g.rows / 2)) }, ghost = h('i', { class: 'ghost', hidden: true }), area = h('div', { class: 'cells' });
  const cellAt = e => { const q = area.getBoundingClientRect(); return { c: Math.min(g.cols - 1, Math.max(0, Math.floor((e.clientX - q.left) / q.width * g.cols))), r: Math.min(g.rows - 1, Math.max(0, Math.floor((e.clientY - q.top) / q.height * g.rows))) }; };
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) if (!mine.some(x => c >= x.tile.c && c < x.tile.c + x.tile.w && r >= x.tile.r && r < x.tile.r + x.tile.h)) { const e = h('button', { class: 'gc', tabindex: picked ? 0 : -1, 'aria-label': `Empty, monitor ${i + 1}, column ${c + 1}, row ${r + 1}`, onclick: () => { if (picked) put2(picked, { c, r }); } }); put(e, { c, r, w: 1, h: 1 }); area.append(e); }
  for (const x of mine) {
    const t = x.tile, e = h('button', { class: `gp${picked === x.kind ? ' held' : ''}`, draggable: true, 'aria-label': `${x.name}, monitor ${i + 1}`, 'aria-pressed': String(picked === x.kind), title: `${x.name}: ${t.w} by ${t.h}, from column ${t.c + 1}, row ${t.r + 1}`,
      onclick: () => { if (picked && picked !== x.kind) put2(picked, { c: t.c, r: t.r }); else { picked = picked === x.kind ? null : x.kind; render(); } },
      ondragstart: ev => { if (gripping) return ev.preventDefault(); const at = cellAt(ev); held = { c: at.c - t.c, r: at.r - t.r }; ev.dataTransfer.setData('application/x-daybar-pane', x.kind); ev.dataTransfer.effectAllowed = 'move'; drag = x.kind; },
      onkeydown: ev => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (!v) return; ev.preventDefault(); ev.stopPropagation(); const n = clamp(ev.shiftKey ? { ...t, w: Math.min(g.cols - t.c, t.w + v[0]), h: Math.min(g.rows - t.r, t.h + v[1]) } : { ...t, c: t.c + v[0], r: t.r + v[1] }); if (JSON.stringify(n) !== JSON.stringify(clamp(t))) put2(x.kind, n, ev.shiftKey); } }, x.name); put(e, t); els[x.kind] = e;
    for (const side of ['n', 's', 'e', 'w', 'ne', 'nw', 'sw', 'se']) {
      const grip = h('i', { class: `edge ${side}`, title: 'Drag to resize' }), has = q => side.includes(q); grip.addEventListener('click', ev => ev.stopPropagation()); e.append(grip);
      grip.addEventListener('pointerdown', ev => {
        ev.preventDefault(); ev.stopPropagation(); gripping = true; e.draggable = false; e.classList.add('sizing'); area.classList.add('busy'); let n = t; const q = area.getBoundingClientRect(), line = (v, a, l, m) => Math.round((v - a) / l * m), R = t.c + t.w, B = t.r + t.h, see = looker(r => { for (const [k, z] of Object.entries(r.tiles || {})) if (els[k]) put(els[k], z); });
        const mv = m => { const X = line(m.clientX, q.left, q.width, g.cols), Y = line(m.clientY, q.top, q.height, g.rows), c = has('w') ? Math.min(R - 1, Math.max(0, X)) : t.c, r2 = has('n') ? Math.min(B - 1, Math.max(0, Y)) : t.r; n = { c, r: r2, w: (has('e') ? Math.min(g.cols, Math.max(t.c + 1, X)) : R) - c, h: (has('s') ? Math.min(g.rows, Math.max(t.r + 1, Y)) : B) - r2 }; see.ask({ tile: x.kind, display: d.id, at: n }); };
        const up = () => { see.stop(); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => { gripping = false; }); if (JSON.stringify(n) !== JSON.stringify({ c: t.c, r: t.r, w: t.w, h: t.h })) put2(x.kind, n, true); else render(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      });
    }
    area.append(e);
  }
  const target = ev => { const at = cellAt(ev), x = on.find(o => o.kind === drag), z = usual(x); return clamp({ w: z.w, h: z.h, c: at.c - held.c, r: at.r - held.r }); };
  area.addEventListener('dragover', ev => { if (![...ev.dataTransfer.types].includes('application/x-daybar-pane')) return; ev.preventDefault(); put(ghost, target(ev)); ghost.hidden = false; }); area.addEventListener('dragleave', ev => { if (!area.contains(ev.relatedTarget)) ghost.hidden = true; });
  area.addEventListener('drop', ev => { ev.preventDefault(); const q = ev.dataTransfer.getData('application/x-daybar-pane'); if (!q) return; drag = q; put2(q, target(ev)); }); area.append(ghost);
  return h('div', { class: 'desk own', style }, area);
}
let drag = null;

// Resize mode: the map shows every pane at its true size. Drag the corner, or use the sliders.
const share = v => Math.min(400, Math.max(40, v));
function snapPic(s) { const n = 'http://www.w3.org/2000/svg', v = document.createElementNS(n, 'svg'), W = s.w.reduce((a, b) => a + b, 0); v.setAttribute('viewBox', '0 0 64 38'); v.setAttribute('class', 'snapic'); v.setAttribute('aria-hidden', 'true'); let x = 1; s.w.forEach((w, i) => { const cw = 62 * w / W, m = s.rows[i]; for (let j = 0; j < m; j++) { const e = document.createElementNS(n, 'rect'); Object.entries({ x: x + 1, y: 1 + j * 36 / m + 1, width: cw - 2, height: 36 / m - 2, rx: 2 }).forEach(([a, b]) => e.setAttribute(a, b)); v.append(e); } x += cw; }); return v; }
// Pull a dragged edge onto a nearby pane edge, the monitor edge, or a half, third or quarter.
function snapTo(v, list, within) { let best = null; for (const t of list) if (Math.abs(t - v) <= within && (best == null || Math.abs(t - v) < Math.abs(best - v))) best = t; return best; }
const shareBox = P => h('label', {}, h('input', { type: 'checkbox', checked: P.share !== false, 'aria-label': 'Share resizing', onchange: e => setPanes({ share: e.target.checked }) }), 'When I resize a pane, the others shift to fit');
function sizeTab(P, on, ms, { x0, y0, k, h: ht }) {
  if (!on.some(x => x.kind === sized)) sized = on.length ? on[0].kind : null; const cur = on.find(x => x.kind === sized), put = o => setPanes({ size: sized, ...o });
  const undoable = async (o, msg) => { const old = await api.panesSaved(); await setPanes(o); toast(msg, () => setPanes({ restore: old })); };
  const boxes = {}, map = h('div', { class: 'board', style: { height: ht * k + 'px' } }, ms.map(d => h('div', { class: 'desk plain', style: { left: (d.bounds.x - x0) * k + 'px', top: (d.bounds.y - y0) * k + 'px', width: d.bounds.width * k + 'px', height: d.bounds.height * k + 'px' } })), on.filter(x => x.rect).map(x => {
    const q = x.rect, mon = ms.find(m => m.id === x.display), d = mon.bounds, me = x.kind === sized, west = q.x + q.width / 2 > d.x + d.width * .6, north = q.y + q.height / 2 > d.y + d.height * .6;
    const e = h('button', { class: `sizer${me ? ' cur' : ''}`, 'aria-label': `Resize ${x.name}`, 'aria-pressed': String(me), style: { left: (q.x - x0) * k + 'px', top: (q.y - y0) * k + 'px', width: q.width * k - 2 + 'px', height: q.height * k - 2 + 'px' }, onclick: () => { if (!me) { sized = x.kind; render(); } } }, x.name); boxes[x.kind] = e;
    if (me) { const grip = h('i', { class: `grip ${north ? 'n' : 's'}${west ? 'w' : 'e'}` }); grip.addEventListener('pointerdown', ev => {
      ev.preventDefault(); ev.stopPropagation(); const sx = ev.clientX, sy = ev.clientY, a = mon.work || d, others = on.filter(o => o !== x && o.rect && o.display === x.display).map(o => o.rect), part = (s, l) => [0, .25, 1 / 3, .5, 2 / 3, .75, 1].map(f => s + l * f), xs = [...others.flatMap(o => [o.x, o.x + o.width]), ...part(a.x, a.width)], ys = [...others.flatMap(o => [o.y, o.y + o.height]), ...part(a.y, a.height)];
      const gx = h('i', { class: 'guide v', hidden: true }), gy = h('i', { class: 'guide h', hidden: true }); map.append(gx, gy);
      const at = m => { const dx = (m.clientX - sx) / k, dy = (m.clientY - sy) / k; let ex = west ? q.x + dx : q.x + q.width + dx, ey = north ? q.y + dy : q.y + q.height + dy; const tx = m.altKey ? null : snapTo(ex, xs, 6 / k), ty = m.altKey ? null : snapTo(ey, ys, 6 / k); if (tx != null) ex = tx; if (ty != null) ey = ty; return { w: Math.max(80, west ? q.x + q.width - ex : ex - q.x), h: Math.max(60, north ? q.y + q.height - ey : ey - q.y), tx, ty }; };
      const pc = (v, o, p, exact) => { const n = p * v / o; return share(exact ? Math.round(n * 10) / 10 : Math.round(n / 5) * 5); };
      const size = z => ({ w: Math.abs(z.w - q.width) < 1 ? x.w : pc(z.w, q.width, x.w, z.tx != null), h: Math.abs(z.h - q.height) < 1 ? x.h : pc(z.h, q.height, x.h, z.ty != null) }), see = looker(r => { for (const [n, b] of Object.entries(r.rects || {})) if (boxes[n]) Object.assign(boxes[n].style, { left: (b.x - x0) * k + 'px', top: (b.y - y0) * k + 'px', width: b.width * k - 2 + 'px', height: b.height * k - 2 + 'px' }); });
      const mv = m => { const z = at(m); if (P.share !== false) see.ask({ size: x.kind, ...size(z) }); else { e.style.width = z.w * k + 'px'; e.style.height = z.h * k + 'px'; if (west) e.style.left = (q.x + q.width - z.w - x0) * k + 'px'; if (north) e.style.top = (q.y + q.height - z.h - y0) * k + 'px'; } gx.hidden = z.tx == null; gy.hidden = z.ty == null; if (z.tx != null) gx.style.left = (z.tx - x0) * k + 'px'; if (z.ty != null) gy.style.top = (z.ty - y0) * k + 'px'; }, up = m => { see.stop(); removeEventListener('pointermove', mv); gx.remove(); gy.remove(); if (Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) < 3) return render(); put(size(at(m))); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up, { once: true }); }); e.append(grip); }
    return e; }));
  const bar = (label, v, key) => { const l = slider(label, 40, 400, 5, Math.round(v), '%', null, n => put({ [key]: n })); l.querySelector('input').setAttribute('aria-label', label); return l; };
  const mon = cur && ms.find(m => m.id === cur.display), many = ms.length > 1, snapIt = (o, msg) => undoable({ snap: mon.id, ...o }, msg);
  const snapRow = mon && mon.snaps ? [h('h2', {}, many ? `Snap layouts for monitor ${ms.indexOf(mon) + 1}` : 'Snap layouts'), h('div', { class: 'row wrap' }, mon.snaps.map(s => h('button', { class: 'snapb', 'aria-label': `Snap: ${s.name}`, onclick: () => snapIt({ shape: s.id }, `${s.name} layout applied`) }, snapPic(s), s.name))),
    h('div', { class: 'row wrap' }, h('button', { style: fill, onclick: () => snapIt({}, 'Gaps filled') }, 'Fill the gaps'), mon.snaps.some(s => s.rows.some(n => n > 1)) ? [['even', 'Even heights'], ['top', 'Tall top row'], ['bottom', 'Tall bottom row']].map(([v, n]) => h('button', { onclick: () => snapIt({ rows: v }, `${n} applied`) }, n)) : '')] : '';
  if (!cur && ms.some(m => m.custom)) return [h('div', {}, 'These monitors have their own grid. Drag a pane\u2019s edges under Move to resize it.')];
  return [h('div', {}, (ms.some(m => m.custom) ? 'Panes on a monitor with its own grid are resized under Move. ' : '') + 'Click a pane, then drag its corner. Edges snap to other panes and to halves, thirds and quarters; hold Alt to move freely.'), map, shareBox(P), snapRow,
    cur ? [h('div', { class: 'row' }, h('h2', { style: { margin: 0 } }, cur.name), h('span', { class: 'dim' }, cur.rect ? `${cur.rect.width} \u00d7 ${cur.rect.height} px` : '')), bar('Width', cur.w, 'w'), bar('Height', cur.h, 'h'), h('div', { class: 'row' }, [['Small', 70], ['Normal', 100], ['Large', 150]].map(([n, v]) => h('button', { class: cur.w === v && cur.h === v ? 'cur' : '', onclick: () => put({ w: v, h: v }) }, n)), h('button', { onclick: () => undoable({ fit: cur.kind }, `${cur.name} fits its column`) }, 'Fit its column'), h('button', { style: fill, onclick: () => undoable({ evenOut: true }, 'All panes back to normal size') }, 'Reset all sizes')),
      h('div', { class: 'dim' }, P.share === false ? 'A bigger pane takes empty space first, then borrows from its neighbours. A smaller one leaves a gap. Sizes stay with a pane when you move it.' : 'Panes in the same column share its width. The others grow or shrink to fit, but never below a usable size. Sizes stay with a pane when you move it.')] : h('div', { class: 'dim' }, 'Show a pane first, under Move.')];
}

/* ---- file search carousel ---- */
let findSeq = 0; const POP = new URLSearchParams(location.search).get('role') === 'files'; const thumbs = new Map();
function filesPanel(p) {
  const inp = h('input', { value: ui.q, placeholder: 'Search, or + to capture', 'aria-label': 'Search files and apps, or type + to capture', spellcheck: 'false', oninput: () => { ui.q = inp.value; ui.sel = 0; run(); }, onkeydown: key });
  const stage = h('div', { class: 'stage', role: 'listbox', 'aria-label': 'Results', onwheel: e => { if (D.settings.scroll.style === 'list') return; const n = Date.now(); if (Math.abs(e.deltaY) < 4 || n - (stage.at || 0) < 90) return; stage.at = n; step(Math.sign(e.deltaY)); } }), count = h('div', { class: 'count dim' });
  p.replaceChildren(h('div', { class: 'find row' }, inp, POP ? ib('x', 'Close search', () => api.hide()) : ''), count, stage); if (POP || document.hasFocus()) { inp.focus(); inp.select(); } stage.style.setProperty('--ms', Flip.ms(D.settings.scroll.speed) + 'ms'); run(); stage.redraw = () => draw(); 
  const step = d => { const n = ui.hits.length; if (!n) return; ui.sel = Flip.step(ui.sel, d, n, D.settings.scroll.loop); draw(); };
  function done(m) { ui.q = inp.value = ''; ui.sel = 0; run(); toast(m); }
  function capture(text) {
    const q = C.parseQuick(text.replace(/(^|\s)#[\p{L}\d_-]+/gu, ' '), new Date()), a = [{ id: 't', kind: 'Task', name: text, where: 'Add to your tasks', act: 'Add task', go: () => { if (addTask(text)) done('Task added'); } }];
    if (q.found && q.title) a.push({ id: 'e', kind: 'Event', name: q.title, where: when(q) + (q.repeat ? ', ' + repName(q.repeat) : ''), act: 'Add to calendar', go: () => { addEvent(q); done('Event added'); } });
    return a;
  }
  async function run() {
    const q = ui.q.trim(), id = ++findSeq;
    if (q[0] === '+') { const t = q.slice(1).trim(); ui.hits = t ? capture(t) : []; return draw(t ? '' : 'Type a task. Add #tags to sort it, or a date to put it on your calendar.'); }
    const r = await api.search(q, D.opened); if (id !== findSeq) return;
    const found = r.items.map(file); ui.hits = found; draw(r.ready ? (q ? 'No files match. Check the spelling, or try fewer words.' : 'Type a file or app name. Try pdf anatomy, in:downloads or last week.') : 'Still building the file list.');
    if (!r.ready) setTimeout(() => { if (id === findSeq) run(); }, 1000);
    const w = C.parseSearch(q, new Date()); if (w.words.join('').length < 3 || w.exts.length || w.in || w.after) return;
    await new Promise(s => setTimeout(s, 250)); if (id !== findSeq) return;
    const more = await api.contents(w.words); if (id !== findSeq) return;
    const seen = new Set(r.items.map(x => x.path.toLowerCase())), add = more.filter(x => !seen.has(x.path.toLowerCase())).map(file); if (add.length) { ui.hits = [...found, ...add]; draw(); }
  }
  function file(f) { const lnk = /\.lnk$/i.test(f.name), kind = f.dir ? 'Folder' : lnk ? 'App' : (/\.([^.]{1,5})$/.exec(f.name) || [, 'File'])[1].toUpperCase(); return { id: f.path, path: f.path, kind, name: lnk ? f.name.slice(0, -4) : f.name, where: (f.inside ? 'Text match in ' : '') + (lnk ? 'Start menu' : f.path.slice(0, -f.name.length - 1).split(/[\\/]/).slice(-2).join(' / ')), date: f.mtime && !lnk ? dateName(new Date(f.mtime)) : '', act: 'Open', go: async () => { const o = D.opened[f.path] || { n: 0 }; D.opened[f.path] = { n: o.n + 1, t: Date.now() }; save(); const err = await api.open(f.path); if (err) toast(err); else if (POP) api.hide(); } }; }
  const old = new Map();
  function draw(empty) {
    const n = ui.hits.length; ui.sel = Math.max(0, Math.min(ui.sel, n - 1)); count.textContent = n ? `${ui.sel + 1} of ${n}${ui.q.trim() ? '' : ' recent'}` : '';
    if (!n) { old.clear(); return stage.replaceChildren(h('div', { class: 'hint' }, empty || 'No files match. Check the spelling, or try fewer words.')); }
    const S = D.settings.scroll, pick = i => e => { if (e.target.closest('button')) return; if (i === ui.sel) ui.hits[i].go(); else { ui.sel = i; draw(); } };
    if (S.style === 'list') { old.clear(); stage.replaceChildren(h('div', { class: 'rows' }, ui.hits.map((x, i) => { const e = row(x); e.setAttribute('aria-selected', String(i === ui.sel)); e.onclick = pick(i); return e; }))); const e = stage.querySelector('[aria-selected=true]'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); return; }
    if (!old.size) stage.replaceChildren();
    const keep = new Set(), W = stage.clientWidth, H = stage.clientHeight, flat = S.dir === 'side' || (S.dir !== 'down' && W > H * 1.15), tight = Math.min(1, H ? H / 316 : 1, W ? W / 272 : 1);
    ui.hits.forEach((x, i) => {
      const o = Flip.offset(i, ui.sel, n, S.loop); if (Math.abs(o) > 4) return; keep.add(x.id); let c = old.get(x.id);
      if (!c || c.hit !== x) { const e = card(x); if (c) c.e.replaceWith(e); else stage.append(e); c = { e, hit: x }; old.set(x.id, c); }
      const f = Flip.card(S.style, o, flat, tight), s = c.e.style; s.transform = f.t; s.opacity = f.opacity; s.zIndex = f.z; s.pointerEvents = f.opacity ? '' : 'none'; c.e.setAttribute('aria-selected', String(!o)); c.e.onclick = pick(i);
    });
    for (const [k, c] of old) if (!keep.has(k)) { c.e.remove(); old.delete(k); }
  }
  function card(x) {
    const pic = h('div', { class: 'pic' }, h('span', {}, x.kind)), set = t => { if (t) pic.replaceChildren(h('img', { src: t.src, alt: '', class: t.full ? 'full' : '', draggable: false })); };
    if (x.path) { if (thumbs.has(x.path)) set(thumbs.get(x.path)); else api.thumb(x.path).then(t => { if (thumbs.size > 200) thumbs.clear(); thumbs.set(x.path, t); set(t); }); }
    return h('div', { class: 'card', role: 'option', title: x.path || '', draggable: !!x.path, ondragstart: e => { e.preventDefault(); api.drag(x.path); } }, pic, h('div', { class: 'nm' }, x.name), h('div', { class: 'where cut' }, x.where), x.path ? h('div', { class: 'where' }, [x.kind, x.date].filter(Boolean).join(', ')) : '',
      h('div', { class: 'row acts' }, h('button', { class: 'main grow', onclick: x.go }, x.act), x.path ? [ib('plus', 'Make a task with this file', () => { addTask(x.name, [x.path]); toast('Task added'); }), ib('folder', 'Show in folder', () => api.reveal(x.path)), ib('copy', 'Copy path', () => { api.copy(x.path); toast('Path copied'); })] : ''));
  }
  function row(x) { return h('div', { class: 'hit', role: 'option', title: x.path || '', draggable: !!x.path, ondragstart: e => { e.preventDefault(); if (x.path) api.drag(x.path); } }, h('span', { class: 'kind cut' }, x.kind), h('div', { class: 'grow' }, h('div', { class: 'cut' }, x.name), h('div', { class: 'where cut' }, x.where)), x.path ? h('div', { class: 'acts' }, ib('plus', 'Make a task with this file', () => { addTask(x.name, [x.path]); toast('Task added'); }), ib('folder', 'Show in folder', () => api.reveal(x.path))) : ''); }
  function key(e) { const m = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key]; if (m) { e.preventDefault(); step(m); } else if (e.key === 'Enter' && ui.hits[ui.sel]) { const x = ui.hits[ui.sel]; if (e.ctrlKey && x.path) api.reveal(x.path); else x.go(); } }
}

/* ---- system ---- */
let SYS = null; const HIST = { cpu: [], gpu: [], mem: [] };
const size = b => b >= 1e12 ? (b / 1099511627776).toFixed(1) + ' TB' : b >= 1e9 ? (b / 1073741824).toFixed(b < 1e11 ? 1 : 0) + ' GB' : b >= 1e6 ? Math.round(b / 1048576) + ' MB' : Math.round(b / 1024) + ' KB';
async function pollSystem() { try { const s = await api.system(); SYS = s; const add = (k, v) => { if (v != null) { HIST[k].push(v); if (HIST[k].length > 60) HIST[k].shift(); } }; add('cpu', s.cpu); add('gpu', s.gpu); add('mem', s.mem / s.memAll * 100); render(); } catch {} setTimeout(pollSystem, 3000); }
function spark(v) { const n = 'http://www.w3.org/2000/svg', s = document.createElementNS(n, 'svg'), p = document.createElementNS(n, 'path'); s.setAttribute('viewBox', '0 0 59 30'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'spark'); s.setAttribute('aria-hidden', 'true'); const x0 = 60 - v.length; if (v.length > 1) p.setAttribute('d', v.map((y, i) => `${i ? 'L' : 'M'}${x0 + i} ${(29 - y / 100 * 28).toFixed(1)}`).join('')); s.append(p); return s; }
function systemPanel(p) {
  const s = SYS; if (!s) return p.replaceChildren(h('div', { class: 'hint' }, 'Taking the first reading.'));
  const meter = (name, v, note, hist) => h('div', { class: 'meter' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, name), h('b', {}, v == null ? 'Measuring' : Math.round(v) + '%')), spark(hist), h('div', { class: 'dim cut' }, note));
  const apps = [...new Map((s.apps || []).map(a => [a.name, a])).values()].sort((a, b) => b.cpu - a.cpu || b.mem - a.mem).slice(0, 7), d = Math.floor(s.up / 86400), hrs = Math.floor(s.up % 86400 / 3600);
  p.replaceChildren(h('div', { class: 'scroll sys' }, meter('Processor', s.cpu, s.cpuName || '', HIST.cpu), meter('Memory', s.mem / s.memAll * 100, `${size(s.mem)} of ${size(s.memAll)}`, HIST.mem), s.gpu != null ? meter('Graphics', s.gpu, s.gpuName || '', HIST.gpu) : '',
    s.down != null ? h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Network'), h('span', {}, `${size(s.down)}/s down, ${size(s.sent || 0)}/s up`)) : '',
    [].concat(s.disks || []).map(x => { const used = 1 - x.free / x.size; return h('div', {}, h('div', { class: 'row' }, h('span', { class: 'grow' }, `Drive ${x.name}`), h('span', { class: 'dim' }, `${size(x.free)} free of ${size(x.size)}`)), h('div', { class: 'track' }, h('i', { class: used > .9 ? 'hot' : '', style: { width: used * 100 + '%' } }))); }),
    s.battery != null ? h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Battery'), h('span', {}, `${s.battery}%${s.charging ? ', plugged in' : ''}`)) : '',
    apps.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Busiest apps'), h('th', {}, 'CPU'), h('th', {}, 'Memory'))), h('tbody', {}, apps.map(a => h('tr', {}, h('td', { class: 'cut' }, a.name), h('td', {}, a.cpu.toFixed(a.cpu < 10 ? 1 : 0) + '%'), h('td', {}, size(a.mem)))))) : '', h('div', { class: 'dim' }, `On for ${d ? d + (d > 1 ? ' days ' : ' day ') : ''}${hrs} h`)));
}

/* ---- Spotify ---- */
let spq = '', spShuffle = false, spOpen = null, spFind = '', spScroll = 0; const spTracks = new Map(); // playlist link -> { items, total, next, error, busy }
function nowPlaying() {
  markSong(); const b = $('#now'); if (!b) return;
  b.replaceChildren(art && media.active ? h('img', { src: art, alt: '' }) : h('div', { class: 'noart' }, icon('note')), h('div', { class: 'grow' }, h('div', { class: 'ttl' }, media.active ? media.title || 'Unknown title' : 'Nothing playing'), h('div', { class: 'dim cut' }, media.active ? media.artist : 'Pick a playlist to start.'),
    media.active ? h('div', { class: 'row' }, ib('prev', 'Previous track', () => api.media('prev')), ib(media.playing ? 'pause' : 'play', media.playing ? 'Pause music' : 'Play music', () => { media.playing = !media.playing; api.media(media.playing ? 'play' : 'pause'); nowPlaying(); }), ib('next', 'Next track', () => api.media('next'))) : ''));
}
async function playIt(uri, name, at) { toast(`Starting ${name}`); const r = await api.spotify('play', uri, SP.connected ? spShuffle : null, at); if (r && r.error) toast(r.error); else if (r && r.opened) toast(`Opened ${name} in Spotify`); else toast(`Playing ${name}`); }
// Covers already seen are drawn straight away. One that didn't download is tried again a few times while it's on screen.
const COVERS = new Map();
function putCover(im, url, n = 0) { if (!url) return; const set = s => im.replaceChildren(h('img', { src: s, alt: '' })); if (COVERS.has(url)) return set(COVERS.get(url)); api.spotify('cover', url).then(s => { if (s) { if (SP.connected) COVERS.set(url, s); set(s); } else if (n < 3) setTimeout(() => { if (im.isConnected) putCover(im, url, n + 1); }, [5000, 30000, 120000][n]); }); }
/* ---- inside a playlist ---- */
const len = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
function markSong(rows = document.querySelectorAll('.song')) { const n = v => String(v || '').toLowerCase().trim(); for (const b of rows) b.classList.toggle('on', !!media.active && n(b.dataset.name) === n(media.title) && (!media.artist || !b.dataset.by || n(b.dataset.by).split(', ').some(x => n(media.artist).includes(x)))); }
function openList(x) { const s = $('.scroll.spot'); spScroll = s ? s.scrollTop : 0; spOpen = x; spFind = ''; render(); loadSongs(x); const b = $('[aria-label="Back to playlists"]'); if (b) b.focus({ preventScroll: true }); }
function closeList() { const x = spOpen; spOpen = null; render(); const s = $('.scroll.spot'); if (s) s.scrollTop = spScroll; const b = x && [...document.querySelectorAll('.tile button')].find(b => b.getAttribute('aria-label') === `Open ${x.name}`); if (b) b.focus({ preventScroll: true }); }
// Loads 100 songs at a time for as long as the playlist stays open.
async function loadSongs(x, force) {
  if (force) spTracks.delete(x.uri); let t = spTracks.get(x.uri); if (!t) spTracks.set(x.uri, t = { items: [], total: x.count, next: 0 }); if (t.busy || t.next == null) return; t.busy = true; t.error = null;
  while (t.next != null && spOpen && spOpen.uri === x.uri && spTracks.get(x.uri) === t) { const r = await api.spotify('tracks', x.uri, t.next); if (!r || r.error) { t.error = (r && r.error) || "Spotify can't be reached."; break; } t.items.push(...r.items); t.total = r.total; t.next = r.next; if (spTracks.get(x.uri) === t) songList(); }
  t.busy = false; if (spTracks.get(x.uri) === t) songList();
}
let spDrawn = null; // what the list shows now, so newly loaded songs are added below it instead of drawing it all again
function songList() {
  const box = $('#songs'), x = spOpen; if (!box || !x) return; const t = spTracks.get(x.uri) || { items: [], next: 0 }, q = spFind.toLowerCase().trim(), d = spDrawn, more = !!d && d.box === box && d.t === t && d.q === q, l = t.items.slice(more ? d.n : 0).filter(s => !q || (s.name + ' ' + s.by).toLowerCase().includes(q)), found = l.length + (more ? d.found : 0), held = !more && box.contains(document.activeElement) ? document.activeElement.dataset.at : null;
  const rows = l.map(s => h('button', { class: 'song', disabled: s.local, 'data-at': s.at, 'data-name': s.name, 'data-by': s.by, title: s.local ? 'A file on one of your devices. Play it from the Spotify app.' : `${s.name}, ${s.by}`, 'aria-label': `Play ${s.name} by ${s.by || 'unknown artist'}`, onclick: () => playIt(x.uri, s.name, s.at) }, h('span', { class: 'num dim' }, String(s.at + 1)), h('span', { class: 'grow' }, h('span', { class: 'cut' }, s.name), h('span', { class: 'cut dim' }, s.by)), h('span', { class: 'dim' }, s.ms ? len(s.ms) : ''))),
    note = t.error ? h('div', { class: 'row' }, h('span', { class: 'grow' }, t.error), h('button', { style: fill, onclick: () => { loadSongs(x); songList(); } }, 'Try again')) : t.next != null ? h('div', { class: 'dim' }, t.items.length ? `Loading songs, ${t.items.length} of ${t.total} so far.` : 'Loading songs.') : !t.items.length ? h('div', { class: 'dim' }, 'This playlist is empty.') : h('div', { class: 'dim' }, found ? '' : 'No songs match.');
  if (more) box.lastElementChild.replaceWith(...rows, note); else box.replaceChildren(...rows, note); spDrawn = { box, t, q, found, n: t.items.length };
  const n = $('#songcount'); if (n) n.textContent = [t.total != null ? `${t.total} songs` : '', x.by].filter(Boolean).join(', by '); if (held != null) { const b = box.querySelector(`[data-at="${held}"]`); if (b) b.focus({ preventScroll: true }); } markSong(rows);
}
function listView(shuffle) {
  const x = spOpen, im = h('div', { class: 'cover' }, icon('note')); putCover(im, x.art);
  const q = h('input', { class: 'grow', value: spFind, placeholder: 'Find a song or artist', 'aria-label': 'Find a song or artist', oninput: () => { spFind = q.value; songList(); } });
  return [h('div', { class: 'row plhead' }, ib('left', 'Back to playlists', closeList), im, h('div', { class: 'grow' }, h('div', { class: 'ttl cut' }, x.name), h('div', { class: 'dim cut', id: 'songcount' })), h('button', { class: 'main', onclick: () => playIt(x.uri, x.name) }, 'Play')), h('div', { class: 'row' }, q, shuffle, ib('refresh', 'Reload songs', () => { loadSongs(x, true); songList(); })), h('div', { id: 'songs' })];
}
// Shows the playlists saved last time, then checks Spotify and redraws only if something changed.
let spTiles = null;
async function loadLists(force) {
  SP.loading = true; SP.error = null; let r = await api.spotify('playlists', force), saved = null;
  if (r.saved && SP.connected) { SP.lists = r.items; saved = JSON.stringify(r.items); if (!spOpen) render(); r = await api.spotify('playlists', true); }
  SP.loading = false; if (!SP.connected) return; SP.error = r.error; if (r.items) SP.lists = r.items; if (spOpen || (saved && !r.error && JSON.stringify(r.items) === saved)) return;
  if (saved && !r.error && r.items.length && spTiles) return spTiles(); const typing = (document.activeElement || {}).ariaLabel === 'Find a playlist'; render(); if (typing) { const q = $('[aria-label="Find a playlist"]'); if (q) q.focus(); }
}
function spotifyPanel(p) {
  const pins = D.pins || [], tile = (x, extra) => { const im = h('div', { class: 'cover' }, icon('note')); putCover(im, x.art); return h('div', { class: 'tile' }, h('button', { 'aria-label': `${SP.connected ? 'Open' : 'Play'} ${x.name}`, title: x.name, onclick: () => SP.connected ? openList(x) : playIt(x.uri, x.name) }, im, h('div', { class: 'cut' }, x.name), h('div', { class: 'dim cut' }, x.count != null ? `${x.count} songs` : x.by || '')), SP.connected ? ib('play', `Play ${x.name}`, () => playIt(x.uri, x.name), 'go') : '', extra || ''); };
  const now = h('div', { id: 'now', class: 'row' + (SP.connected && spOpen ? ' small' : '') }); let body;
  if (SP.connected) {
    if (!SP.lists && !SP.loading && !SP.error) loadLists();
    const q = h('input', { class: 'grow', value: spq, placeholder: 'Find a playlist', 'aria-label': 'Find a playlist', oninput: () => { spq = q.value; spTiles(); } }), tiles = () => (SP.lists || []).filter(x => x.name.toLowerCase().includes(spq.toLowerCase().trim())).map(x => tile(x)), grid = h('div', { class: 'tiles' }, tiles()); spTiles = () => grid.replaceChildren(...tiles());
    const sh = ib('shuffle', 'Shuffle playlists', () => { spShuffle = !spShuffle; sh.setAttribute('aria-pressed', String(spShuffle)); }); sh.setAttribute('aria-pressed', String(spShuffle));
    body = spOpen ? listView(sh) : [h('div', { class: 'row' }, q, sh, ib('refresh', 'Reload playlists', () => loadLists(true))), SP.error ? h('div', { class: 'row' }, h('span', { class: 'grow' }, SP.error), h('button', { style: fill, onclick: () => { SP.error = null; loadLists(true); render(); } }, 'Try again')) : '', SP.loading && !SP.lists ? h('div', { class: 'dim' }, 'Loading your playlists.') : '', SP.lists && !SP.lists.length ? h('div', { class: 'dim' }, 'You have no playlists yet. Make one in Spotify, then reload.') : '', grid, h('label', { class: 'dim' }, h('input', { type: 'checkbox', checked: D.settings.spotEarly, onchange: e => { D.settings.spotEarly = e.target.checked; save(); } }), ' Start Spotify in the background when Daybar starts'), h('div', {}, h('button', { class: 'dim', onclick: () => api.spotify('disconnect') }, 'Disconnect Spotify'))];
  } else {
    const id = h('input', { class: 'grow', value: SP.clientId || '', placeholder: 'Client ID', 'aria-label': 'Client ID', spellcheck: 'false' }), go = async () => { const r = await api.spotify('connect', id.value); if (r && r.error) toast(r.error); else if (r) toast('Spotify connected'); };
    const link = h('input', { class: 'grow', placeholder: 'Paste a playlist link', 'aria-label': 'Playlist link' }), nm = h('input', { placeholder: 'Name', 'aria-label': 'Playlist name', style: { width: '110px' } });
    const pin = () => { const m = /(?:open\.spotify\.com\/(?:intl-\w+\/)?|spotify:)(playlist|album|artist|track)[/:]([A-Za-z0-9]{10,40})/.exec(link.value); if (!m) return toast('Paste a link copied from Spotify, using Share, then Copy link.'); D.pins.push({ uri: `spotify:${m[1]}:${m[2]}`, name: nm.value.trim() || `Saved ${m[1]}` }); save(); render(); };
    body = [h('h2', {}, 'Saved links'), h('div', { class: 'dim' }, 'Works right away. Clicking one opens it in the Spotify app.'), pins.length ? h('div', { class: 'tiles' }, pins.map(x => tile(x, ib('x', `Remove ${x.name}`, () => removeFrom('pins', x, 'Link removed'), 'rm')))) : '', h('div', { class: 'row' }, link, nm, h('button', { style: fill, onclick: pin }, 'Save link')),
      h('h2', { style: { marginTop: '14px' } }, 'Show all my playlists'), h('div', { class: 'dim' }, 'Needs Spotify Premium and a one-time setup:'), h('ol', {}, h('li', {}, h('button', { class: 'lnk', onclick: () => api.spotify('dashboard') }, 'Open the Spotify developer dashboard'), ' and create an app. Tick Web API.'), h('li', {}, 'Set its redirect address to ', h('button', { class: 'lnk', title: 'Copy', onclick: () => { api.copy(SP.redirect); toast('Address copied'); } }, SP.redirect || ''), ' (click to copy).'), h('li', {}, "Paste the app's Client ID here. You don't need the secret.")),
      h('div', { class: 'row' }, id, SP.busy ? h('button', { style: fill, onclick: () => api.spotify('cancel') }, 'Cancel') : h('button', { class: 'main', onclick: go }, 'Connect')), SP.busy ? h('div', { class: 'dim' }, 'Finish signing in to Spotify in your browser.') : ''];
  }
  p.replaceChildren(now, h('div', { class: 'scroll spot' }, body)); if (spOpen) songList(); nowPlaying();
}

/* ---- news ---- */
let newsSrc = null, newsSeen = Date.now(), newsOnly = false;
const watch = () => (D.settings.alerts.words || '').split(',').map(x => x.trim()).filter(Boolean), hot = t => watch().some(x => new RegExp('(^|[^\\p{L}\\p{N}])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\p{N}])', 'iu').test(t));
const ago = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : dateName(new Date(t)); };
let newsCfg = false, newsOpen = null;
function newsPanel(p) {
  const src = (NEWS && NEWS.sources) || [], s = D.settings;
  p.replaceChildren(h('div', { class: 'row tags newsbar' }, h('button', { class: !newsSrc && !newsOnly ? 'cur' : '', onclick: () => { newsSrc = null; newsOnly = false; render(); } }, 'All'), src.filter(x => !s.newsOff.includes(x.id)).map(x => h('button', { class: newsSrc === x.id ? 'cur' : '', onclick: () => { newsSrc = x.id; newsOnly = false; render(); } }, x.name)), watch().length ? h('button', { class: newsOnly ? 'cur' : '', onclick: () => { newsOnly = true; newsSrc = null; render(); } }, 'Watched') : '', h('span', { class: 'grow' }), ib('refresh', 'Check for news now', () => api.news()), ib('gear', 'News settings', () => { newsCfg = !newsCfg; render(); })),
    newsCfg ? h('div', { class: 'cfg' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Source'), h('th', {}, 'Show'), h('th', {}, 'Alert me'))), h('tbody', {}, src.map(x => h('tr', {}, h('td', {}, x.name), h('td', {}, h('input', { type: 'checkbox', 'aria-label': `Show ${x.name}`, checked: !s.newsOff.includes(x.id), onchange: e => { s.newsOff = e.target.checked ? s.newsOff.filter(q => q !== x.id) : [...s.newsOff, x.id]; save(); render(); } })), h('td', {}, h('input', { type: 'checkbox', 'aria-label': `Alerts from ${x.name}`, checked: s.alerts.src.includes(x.id), onchange: e => { s.alerts = { ...s.alerts, src: e.target.checked ? [...s.alerts.src, x.id] : s.alerts.src.filter(q => q !== x.id) }; save(); } })))))),
      h('label', {}, 'Watch words, separated by commas', h('input', { value: s.alerts.words, placeholder: 'NVDA, Fed, tariffs', onchange: e => { s.alerts = { ...s.alerts, words: e.target.value }; save(); newsList(); } })), h('div', { class: 'dim' }, 'Matching headlines are marked. If you add words, alerts only appear for matches.'),
      h('div', { class: 'dim' }, 'DeltaOne comes from the @WalterBloomberg Telegram channel. Trump posts come from trumpstruth.org, an unofficial archive of his Truth Social account.')) : '', h('div', { class: 'issues' }), h('div', { class: 'scroll feed' }));
  newsList();
}
function newsList() {
  const f = $('.feed'); if (!f || !NEWS) return; const off = D.settings.newsOff, name = Object.fromEntries(NEWS.sources.map(x => [x.id, x.name])), bad = NEWS.sources.filter(x => x.error && !off.includes(x.id)), y = f.scrollTop, was = f.scrollHeight;
  $('.issues').replaceChildren(...bad.map(x => h('div', {}, `${x.name} ${x.error}. Daybar will keep trying.`)));
  const it = NEWS.items.filter(x => !off.includes(x.src) && (!newsSrc || x.src === newsSrc) && (!newsOnly || hot(x.title)));
  f.replaceChildren(...(it.length ? it.map(x => h('article', { class: newsOpen === x.id ? 'opened' : '' }, h('button', { 'aria-expanded': String(newsOpen === x.id), class: `item${hot(x.title) ? ' hot' : ''}${x.isNew && Date.now() - x.t < 600000 ? ' new' : ''}`, onclick: () => { newsOpen = newsOpen === x.id ? null : x.id; newsList(); const b = [...document.querySelectorAll('.feed .item')][it.indexOf(x)]; if (b) b.focus({ preventScroll: true }); } }, h('span', { class: 'meta' }, h('span', { class: 'src ' + x.src }, name[x.src]), h('span', { class: 'dim' }, ago(x.t))), h('span', { class: 'txt' }, x.title)), newsOpen === x.id ? h('div', { class: 'opn' }, x.more ? h('p', {}, x.more) : h('p', { class: 'dim' }, 'This source only sends the headline.'), x.link ? h('div', { class: 'row' }, h('button', { style: fill, onclick: () => api.link(x.link) }, x.src === 'trump' || x.src === 'delta' ? 'Open post' : 'Open article'), h('button', { onclick: () => { api.copy(x.link); toast('Link copied'); } }, 'Copy link')) : '') : '')) : [h('div', { class: 'hint' }, newsOnly ? 'No headlines match your watch words yet.' : NEWS.sources.some(x => x.ok) ? 'No headlines from this source yet.' : 'Getting the latest headlines.')]));
  if (y > 20) f.scrollTop = y + (newsOpen === newsList.was ? f.scrollHeight - was : 0); newsList.was = newsOpen; // don't jump while reading
}

/* ---- refresh rates ---- */
let ratesT;
function gotRates(r) { if (!r) return; RATES = r; const ok = r.confirmed || []; if (ok.some(x => !D.settings.okRates.includes(x))) { D.settings.okRates = [...new Set([...D.settings.okRates, ...ok])]; if (LEAD) save(); } if (r.error) toast(r.error); if (ui.panel === 'settings' && tab === 'Display') { const a = document.activeElement; if (!a || a.tagName !== 'SELECT') render(); } }
const rate = async (c, a) => gotRates(await api.rates(c, a));
function displayTab() {
  const r = RATES, s = D.settings; if (!r || !r.list) return [h('div', { class: 'dim' }, 'Reading your monitors. This takes a few seconds the first time.'), h('div', {}, h('button', { style: fill, onclick: () => api.rates('windows') }, 'Open Windows display settings'))];
  clearTimeout(ratesT); if (r.pending || Object.keys(r.warm).length) ratesT = setTimeout(function tick() { if (ui.panel !== 'settings' || tab !== 'Display') return; for (const e of document.querySelectorAll('[data-until]')) e.textContent = +e.dataset.min ? `${Math.ceil(left(+e.dataset.until) / 60)} min` : `${left(+e.dataset.until)} seconds`; ratesT = setTimeout(tick, 1000); }, 1000); // only the numbers change, so a click is never lost to a redraw
  const left = t => Math.max(0, Math.ceil((t - Date.now()) / 1000)), timer = (t, min) => h('span', { 'data-until': t, 'data-min': +min }, min ? `${Math.ceil(left(t) / 60)} min` : `${left(t)} seconds`);
  return [r.pending ? h('div', { class: 'ask row', role: 'alert' }, h('span', { class: 'grow' }, `Keep ${r.pending.hz} Hz? It changes back in `, timer(r.pending.until), '.'), h('button', { class: 'main', onclick: () => rate('keep') }, 'Keep'), h('button', { onclick: () => rate('revert') }, 'Change back')) : '',
    r.list.map((m, i) => { const w = r.warm[m.name], cfg = s.warm[m.name] || { hz: m.rates[0], minutes: 15, auto: false }, put = o => { s.warm = { ...s.warm, [m.name]: { ...cfg, ...o } }; save(); render(); }, pick = (v, list, label, f, on) => h('select', { 'aria-label': label, onchange: e => { e.target.blur(); on(+e.target.value); } }, list.map(x => { const o = h('option', { value: x }, f(x)); o.selected = x === v; return o; })), can = r.confirmed.includes(m.name + '@' + cfg.hz) || s.okRates.includes(m.name + '@' + cfg.hz);
      return h('div', { class: 'monitor' }, h('h2', {}, `${m.label || 'Monitor ' + (i + 1)}${m.main ? ' (main)' : ''}`), h('div', { class: 'dim' }, `${m.w} \u00d7 ${m.h}, ${m.hz} Hz now, ${m.adapter}`),
        h('div', { class: 'row hz' }, m.rates.map(x => h('button', { 'aria-pressed': String(x === m.hz), onclick: () => rate('set', { name: m.name, hz: x }) }, `${x} Hz`))),
        (r.owed || {})[m.name] ? h('div', { class: 'dim', role: 'status' }, `Windows hasn\u2019t let this monitor go back to ${r.owed[m.name]} Hz yet. Daybar keeps trying.`) : '',
        m.rates.length < 2 ? h('div', { class: 'dim' }, 'This monitor has only one refresh rate at its current resolution.') : w ? h('div', { class: 'row' }, h('span', { class: 'grow' }, Math.abs(m.hz - w.hz) <= 1 ? `Warming up at ${w.hz} Hz. Back to ${w.back} Hz in ` : `Warm-up is set to ${w.hz} Hz, but Windows or another app has this monitor at ${m.hz} Hz. Ends in `, timer(w.until, true), '.'), h('button', { style: fill, onclick: () => rate('endWarm', { name: m.name }) }, `Go to ${w.back} Hz now`))
          : [h('div', { class: 'row' }, 'Warm up at', pick(cfg.hz, m.rates, 'Warm-up rate', x => `${x} Hz`, hz => put({ hz })), 'for', pick(cfg.minutes, [5, 10, 15, 20, 30, 45, 60], 'Warm-up length', x => `${x} min`, minutes => put({ minutes })), h('button', { style: fill, disabled: cfg.hz === m.hz && Math.abs(m.saved - cfg.hz) <= 1, onclick: () => { put({}); rate('set', { name: m.name, hz: cfg.hz, minutes: cfg.minutes }); } }, 'Start warm-up')),
            h('label', {}, h('input', { type: 'checkbox', checked: cfg.auto && can, disabled: !can, onchange: e => put({ auto: e.target.checked }) }), can ? 'Warm up when Daybar starts, when the PC wakes and when the screen comes back on' : 'Warm up automatically (run it once and choose Keep first)')]); }),
    h('div', { class: 'row' }, h('button', { style: fill, onclick: () => api.rates('windows') }, 'Open Windows display settings'), h('button', { onclick: () => rate('refresh') }, 'Read monitors again'))];
}

addEventListener('resize', () => { const s = document.querySelector('.stage'); if (s && s.redraw) s.redraw(); const b = document.querySelector('.book'); if (b && b.redraw && !openFolder) { clearTimeout(resizeT); resizeT = setTimeout(render, 120); } }); let resizeT;
