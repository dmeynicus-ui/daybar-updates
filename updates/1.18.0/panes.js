// Fixed pane positions. Each monitor has two or three rows of three or four slots (tall ones are turned sideways); every pane owns one. Pure geometry, no windows.
const Place = require('./place.js');
const KINDS = ['calendar', 'tasks', 'files', 'spotify', 'system', 'news', 'apps', 'links', 'weather', 'quick', 'notices', 'econ'];
// A slot is row * 4 + column.
const SPLIT = { calendar: [0, 0], tasks: [0, 4], files: [0, 1], apps: [0, 5], spotify: [1, 1], system: [1, 5], news: [1, 2], links: [1, 6], weather: [1, 0], quick: [0, 2], notices: [0, 6], econ: [1, 4] }, ONE = { calendar: 0, tasks: 4, spotify: 1, system: 5, news: 2, files: 6, apps: 3, links: 7, weather: 8, quick: 9, notices: 10, econ: 11 };
const tall = d => d.workArea.height > d.workArea.width, slots = (n, m = 2) => Array.from({ length: m * 4 }, (_, s) => s).filter(s => s % 4 < n), cell = (d, s) => tall(d) ? { col: s >> 2, row: s % 4 } : { col: s % 4, row: s >> 2 };
const grid = (d, [n, m] = [3, 2]) => { const g = tall(d) ? { cols: m, rows: n } : { cols: n, rows: m }; return { ...g, slots: slots(n, m).sort((a, b) => cell(d, a).row - cell(d, b).row || cell(d, a).col - cell(d, b).col) }; };
const order = ds => [...ds].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
// ids: one monitor for everything, or two to split across.
function preset(cfg, ids, displays) {
  const on = k => !cfg || !cfg.at || !cfg.at[k] || cfg.at[k].on !== false, ds = ids.map(i => displays.find(d => d.id === i)).filter(Boolean), at = {};
  for (const k of KINDS) { const two = ds.length > 1, d = two ? ds[SPLIT[k][0]] : ds[0]; at[k] = { ...(cfg && cfg.at && cfg.at[k]), on: on(k), slot: two ? SPLIT[k][1] : ONE[k], display: Place.remember(d) }; }
  return { ...cfg, grids: [], at: Object.fromEntries(Object.entries(at).map(([k, { tile, ...p }]) => [k, p])) };
}
function clean(cfg, displays) {
  const c = { gap: 10, fill: false, top: false, cols: 3, ...cfg }; c.cols = c.cols === 4 ? 4 : 3;
  if (c.at && c.v !== 2) c.at = Object.fromEntries(Object.entries(c.at).map(([k, p]) => [k, { ...p, slot: Math.floor(p.slot / 3) * 4 + p.slot % 3 }])); c.v = 2; // version 1.3 had six slots
  c.gap = Number.isFinite(c.gap) ? Math.min(60, Math.max(0, c.gap)) : 10; c.fill = !!c.fill; c.top = !!c.top; c.share = c.share !== false;
  c.grids = (Array.isArray(c.grids) ? c.grids : []).filter(g => g && g.display && g.cols > 0 && g.rows > 0).map(g => ({ display: g.display, cols: int(g.cols, 1, MOST.cols), rows: int(g.rows, 1, MOST.rows) }));
  if (!c.at) { const o = order(displays), s = Place.seams(displays).find(x => x.axis === 'side'); return preset(c, s ? [s.a.id, s.b.id] : o.slice(0, 2).map(d => d.id), displays); }
  for (const k of KINDS) if (!c.at[k]) { // a pane that's new in this version goes to whichever monitor in use has the most room
    const l = displays.map(d => ({ d, on: KINDS.filter(x => c.at[x] && c.at[x].on !== false && c.at[x].display && Place.find(c.at[x].display, displays, (displays[0] || {}).id).d.id === d.id && !Place.find(c.at[x].display, displays, (displays[0] || {}).id).missing) })).filter(x => x.on.length).sort((a, b) => a.on.length - b.on.length)[0], free = l && slots(3).find(s => !l.on.some(x => c.at[x].slot === s));
    if (l) c.at[k] = { on: true, slot: free ?? ONE[k], display: Place.remember(l.d) }; }
  for (const k of KINDS) { const p = c.at[k]; if (!p || !(p.slot >= 0 && p.slot < 12)) c.at[k] = { on: true, slot: ONE[k], display: null, ...(p && { on: p.on !== false }) }; }
  for (const k of KINDS) { const t = c.at[k].tile; if (t && !['c', 'r', 'w', 'h'].every(x => Number.isFinite(t[x]))) delete c.at[k].tile; }
  return c;
}
// Where each visible pane is right now. If its monitor is unplugged, it borrows a free slot on the main one.
function resolve(cfg, displays, primary, first) {
  const grids = {}, lists = {}; for (const d of displays) { const g = gridOf(cfg, d, displays, primary); if (g) { grids[d.id] = g; lists[d.id] = []; } }
  const want = {}, cols = {}; for (const k of KINDS) if (cfg.at[k].on) { const id = Place.find(cfg.at[k].display, displays, primary).d.id; want[id] = (want[id] || 0) + 1; } for (const d of displays) { const n = want[d.id] || 0, m = Object.values(cfg.at).some(p => p.on && p.slot > 7 && p.display && Place.find(p.display, displays, primary).d.id === d.id) || n > 8 ? 3 : 2; cols[d.id] = [n > (m === 3 ? 9 : 6) ? 4 : cfg.cols, m]; } // a busy monitor gets a fourth column, then a third row
  const out = {}, used = new Set(), late = [], put = (k, id, slot, moved) => { used.add(id + ':' + slot); out[k] = { display: id, slot, moved }; };
  for (const k of KINDS) { const p = cfg.at[k]; if (!p.on) continue; const { d, missing } = Place.find(p.display, displays, primary), to = missing ? primary : d.id; if (grids[to]) lists[to].push({ k, tile: missing ? null : p.tile, moved: missing }); else if (missing || !slots(...cols[d.id]).includes(p.slot) || used.has(d.id + ':' + p.slot)) late.push([k, missing ? primary : d.id, missing]); else put(k, d.id, p.slot, false); }
  for (const [k, id, m] of late) { const ids = [id, ...displays.map(d => d.id)]; for (const i of ids) { if (grids[i]) { lists[i].push({ k, tile: null, moved: m }); break; } const s = slots(...cols[i]).find(s => !used.has(i + ':' + s)); if (s != null) { put(k, i, s, m); break; } } }
  for (const id in lists) { const l = lists[id].sort((a, b) => (b.k === first) - (a.k === first)), x = pack(l, grids[id]); grids[id] = x.grid; for (const { k, moved } of l) out[k] = { display: +id === +id ? +id : id, slot: cfg.at[k].slot, tile: x.tiles[k], moved }; }
  Object.defineProperty(out, 'grids', { value: grids, enumerable: false }); Object.defineProperty(out, 'cols', { value: cols, enumerable: false }); return out;
}
// Leave room for the bar, so panes never sit under it.
function room(d, bar, gap) {
  const a = { ...d.workArea }; if (bar) {
    const r = bar.x + bar.width, b = bar.y + bar.height, W = a.x + a.width, H = a.y + a.height;
    if (bar.vert) { if (bar.x - a.x > W - r) a.width = bar.x - a.x; else { a.x = r; a.width = W - r; } }
    else { const mid = (bar.y + b) / 2 - a.y; if (mid < a.height / 3) { a.y = b; a.height = H - b; } else if (mid > a.height * 2 / 3) a.height = bar.y - a.y; }
  }
  return { x: a.x + gap, y: a.y + gap, width: a.width - gap * 2, height: a.height - gap * 2 };
}
// Split a length between wants, where 1 is an even share and 0 is an empty column. A bigger want
// takes empty space first, then borrows from the rest. A smaller one leaves a gap around itself.
function divide(wants, n = wants.length) {
  const alloc = wants.map(w => Math.max(1, w)); let over = alloc.reduce((a, b) => a + b, 0) - n; const slack = alloc.map((a, i) => a - wants[i]), free = slack.reduce((a, b) => a + b, 0);
  if (over > 0 && free > 0) { const cut = Math.min(1, over / free); slack.forEach((x, i) => { alloc[i] -= x * cut; }); over -= Math.min(over, free); }
  if (over <= 1e-9) return wants.map((w, i) => ({ room: alloc[i] / n, size: Math.min(w, alloc[i]) / n }));
  const small = new Set(), least = i => Math.min(wants[i], .45); let k = 1; // everything shrinks to fit, but no pane below a usable size
  for (let again = true; again;) { again = false; let held = 0, rest = 0; alloc.forEach((a, i) => { if (small.has(i)) held += least(i); else rest += a; }); k = rest ? (n - held) / rest : 1; alloc.forEach((a, i) => { if (!small.has(i) && wants[i] && a * k < least(i)) { small.add(i); again = true; } }); }
  return wants.map((w, i) => { const s = small.has(i) ? least(i) : alloc[i] * k; return { room: s / n, size: s / n }; });
}
/* ---- a monitor with its own grid ---- */
// Instead of sharing columns, each pane covers a block of cells: { c, r, w, h }, counted from the top left.
const MOST = { cols: 12, rows: 8 }, int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(+v) ? +v : lo)));
const gridOf = (cfg, d, displays, primary) => { const g = (cfg.grids || []).find(g => { const f = Place.find(g.display, displays, primary); return !f.missing && f.d.id === d.id; }); return g ? { cols: g.cols, rows: g.rows } : null; };
const hits = (a, b) => a.c < b.c + b.w && b.c < a.c + a.w && a.r < b.r + b.h && b.r < a.r + a.h, inside = (t, g) => { const w = int(t.w, 1, g.cols), h = int(t.h, 1, g.rows); return { c: int(t.c, 0, g.cols - w), r: int(t.r, 0, g.rows - h), w, h }; };
const usual = g => ({ c: 0, r: 0, w: Math.max(1, Math.round(g.cols / 3)), h: Math.max(1, Math.round(g.rows / 2)) });
// Give every pane a block without overlaps. Earlier panes keep theirs; one that's in the way moves to the
// nearest space that suits it, shrinks if it must, and if the grid is full it shares the largest pane's block.
function pack(list, size) {
  const g = { ...size }, out = {}; while (g.cols * g.rows < list.length) g.rows++; const free = t => !Object.values(out).some(o => hits(o, t)), late = [];
  for (const { k, tile } of list) { const t = inside(tile || usual(g), g); if (tile && free(t)) out[k] = t; else late.push([k, t]); }
  for (const [k, t] of late) {
    let best = null, top = -1e9; for (let h = t.h; h; h--) for (let w = t.w; w; w--) { const area = w * h / (t.w * t.h) * 3; if (area <= top) break; for (let r = 0; r + h <= g.rows; r++) for (let c = 0; c + w <= g.cols; c++) { const s = area - (Math.abs(c - t.c) + Math.abs(r - t.r)) / (g.cols + g.rows); if (s > top && free({ c, r, w, h })) { top = s; best = { c, r, w, h }; } } }
    if (!best) { const big = Object.values(out).sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (big.w >= big.h) { const n = big.w >> 1; big.w -= n; best = { ...big, c: big.c + big.w, w: n }; } else { const n = big.h >> 1; big.h -= n; best = { ...big, r: big.r + big.h, h: n }; } }
    out[k] = best;
  }
  return { tiles: out, grid: g };
}
// Save where things ended up, so panes stay put from now on.
function bake(cfg, displays, primary, first) {
  const now = resolve(cfg, displays, primary, first), at = { ...cfg.at }; for (const [k, p] of Object.entries(now)) if (p.tile && !p.moved) { const own = Place.find(at[k].display, displays, primary); if (!own.missing && own.d.id === p.display) at[k] = { ...at[k], tile: p.tile }; } return { ...cfg, at };
}
// Turn a monitor's grid on, change its size, or turn it off (null). Panes keep roughly the place and size they have.
function setGrid(cfg, d, size, displays, primary, bars = {}) {
  const now = layout(cfg, displays, primary, bars), grids = (cfg.grids || []).filter(g => { const f = Place.find(g.display, displays, primary); return f.missing || f.d.id !== d.id; }), at = { ...cfg.at }, mine = Object.keys(now.at).filter(k => now.at[k].display === d.id && !now.at[k].moved);
  if (!size) { for (const k of mine) { const { tile, ...p } = at[k]; at[k] = p; } return { ...cfg, grids, at }; }
  const g = { cols: int(size.cols, 1, MOST.cols), rows: int(size.rows, 1, MOST.rows) }, a = room(d, bars[d.id], cfg.gap), cw = (a.width + cfg.gap) / g.cols, ch = (a.height + cfg.gap) / g.rows;
  for (const k of mine) { const b = now.bounds[k], c = Math.round((b.x - a.x) / cw), r = Math.round((b.y - a.y) / ch); at[k] = { ...at[k], display: Place.remember(d), tile: inside({ c, r, w: Math.round((b.x + b.width + cfg.gap - a.x) / cw) - c, h: Math.round((b.y + b.height + cfg.gap - a.y) / ch) - r }, g) }; }
  return bake({ ...cfg, grids: [...grids, { display: Place.remember(d), ...g }], at }, displays, primary);
}
// Put a pane on some cells. When moving onto one other pane, that pane takes the old place.
function tileTo(cfg, k, d, tile, displays, primary) {
  const g = gridOf(cfg, d, displays, primary); if (!g) return cfg; const now = resolve(cfg, displays, primary), was = now[k], old = was && was.display === d.id && !was.moved ? was.tile : null, t = inside({ ...usual(g), ...old, ...tile }, g), at = { ...cfg.at };
  const hit = Object.keys(now).filter(o => o !== k && now[o].display === d.id && !now[o].moved && hits(now[o].tile, t)); if (old && hit.length === 1 && old.w === t.w && old.h === t.h && !hits(old, t)) at[hit[0]] = { ...at[hit[0]], tile: old };
  at[k] = { ...at[k], on: true, display: Place.remember(d), tile: t }; return bake({ ...cfg, at }, displays, primary, k);
}
// Resizing where the neighbours take part. Panes that meet along the edge being dragged move with it. Beyond
// that, a pane slides into empty space if there is any, then gets smaller, then pushes the next one along.
const flipT = (t, g) => ({ ...t, c: g.cols - t.c - t.w }), turnT = t => ({ c: t.r, r: t.c, w: t.h, h: t.w }), over = (a, b) => a.r < b.r + b.h && b.r < a.r + a.h;
function slide(tiles, k, to, cols) { // moves the right edge of k, or gives null if there is no room
  const T = Object.fromEntries(Object.entries(tiles).map(([n, t]) => [n, { ...t }])), all = Object.values(T), end = t => t.c + t.w, from = end(T[k]), A = new Set([T[k]]), B = new Set();
  for (let more = true; more;) { more = false; for (const t of all) { if (!B.has(t) && t.c === from && [...A].some(a => over(a, t))) { B.add(t); more = true; } if (!A.has(t) && end(t) === from && [...B].some(b => over(b, t))) { A.add(t); more = true; } } }
  let ok = true; const push = (t, at) => { if (t.c >= at || !ok) return; const e = end(t), next = all.filter(o => o !== t && o.c >= e && over(o, t)), stop = Math.max(at + 1, e, Math.min(at + t.w, cols, ...next.map(o => o.c))); if (stop > cols) { ok = false; return; } t.c = at; t.w = stop - at; for (const o of next) push(o, stop); };
  const way = to > from ? all.filter(t => !A.has(t) && t.c >= from && [...A].some(a => over(a, t))) : []; if (to < from) for (const b of B) { b.w += from - to; b.c = to; } for (const a of A) { a.w = to - a.c; if (a.w < 1) return null; } for (const t of way) push(t, to);
  return ok && all.every((a, i) => a.c >= 0 && end(a) <= cols && all.every((b, j) => j <= i || !hits(a, b))) ? T : null;
}
function reshape(tiles, k, want, g) {
  const run = (T, to, cols) => { const from = T[k].c + T[k].w; for (let x = to; x !== from; x += Math.sign(from - x)) { const n = slide(T, k, x, cols); if (n) return n; } return T; }, map = (T, f) => Object.fromEntries(Object.entries(T).map(([n, t]) => [n, f(t)])), old = tiles[k], f = t => flipT(t, g), q = { cols: g.rows, rows: g.cols }, fq = t => flipT(t, q); let T = tiles;
  if (want.c + want.w !== old.c + old.w) T = run(T, want.c + want.w, g.cols); if (want.c !== old.c) T = map(run(map(T, f), g.cols - want.c, g.cols), f);
  T = map(T, turnT); if (want.r + want.h !== old.r + old.h) T = run(T, want.r + want.h, g.rows); if (want.r !== old.r) T = map(run(map(T, fq), g.rows - want.r, g.rows), fq); return map(T, turnT);
}
// Change one pane's cells and let the rest of that monitor adjust.
function sizeTo(cfg, k, d, tile, displays, primary) {
  const now = resolve(cfg, displays, primary), was = now[k], g = now.grids[d.id]; if (cfg.share === false || !g || !was || was.moved || was.display !== d.id) return tileTo(cfg, k, d, tile, displays, primary);
  const mine = Object.entries(now).filter(([, p]) => p.display === d.id), T = reshape(Object.fromEntries(mine.map(([n, p]) => [n, p.tile])), k, inside({ ...was.tile, ...tile }, g), g), at = { ...cfg.at }; for (const [n, p] of mine) if (!p.moved) at[n] = { ...at[n], tile: T[n] }; return bake({ ...cfg, at }, displays, primary, k);
}
const pct = x => Number.isFinite(x) ? Math.min(400, Math.max(40, Math.round(x * 10) / 10)) : 100;
function layout(cfg, displays, primary, bars = {}) {
  const at = resolve(cfg, displays, primary), out = {}, g = cfg.gap, r = Math.round;
  for (const d of displays) {
    if (at.grids[d.id]) { const q = at.grids[d.id], a = room(d, bars[d.id], g), cw = (a.width + g) / q.cols, ch = (a.height + g) / q.rows; for (const [k, p] of Object.entries(at)) if (p.display === d.id) { const t = p.tile, x = r(a.x + t.c * cw), y = r(a.y + t.r * ch); out[k] = { x, y, width: r(a.x + (t.c + t.w) * cw - g) - x, height: r(a.y + (t.r + t.h) * ch - g) - y }; } continue; }
    const mine = Object.entries(at).filter(([, p]) => p.display === d.id).map(([k, p]) => ({ k, w: pct(cfg.at[k].w) / 100, h: pct(cfg.at[k].h) / 100, ...cell(d, p.slot) })); if (!mine.length) continue;
    const { cols, rows } = grid(d, at.cols[d.id]), a = room(d, bars[d.id], g), used = [...new Set(mine.map(m => m.col))].sort(), list = cfg.fill ? used : Array.from({ length: cols }, (_, i) => i), W = a.width + g, H = a.height + g; // each share carries its own gap
    const col = divide(list.map(c => Math.max(0, ...mine.filter(m => m.col === c).map(m => m.w)))); let x = a.x;
    list.forEach((c, ci) => {
      const ps = mine.filter(m => m.col === c).sort((p, q) => p.row - q.row), side = list.length > 1 ? ci / (list.length - 1) : 0, row = divide(ps.map(p => p.h)); let y = a.y;
      ps.forEach((p, i) => { // smaller panes hug the nearest screen edge
        const w = Math.min(col[ci].size, p.w / list.length) * W - g, h = row[i].size * H - g, end = ps.length > 1 ? i / (ps.length - 1) : rows > 1 ? p.row / (rows - 1) : 0;
        out[p.k] = { x: r(x + (col[ci].room * W - g - w) * side), y: r(y + (row[i].room * H - g - h) * end), width: r(w), height: r(h) }; y += row[i].room * H;
      });
      x += col[ci].room * W;
    });
  }
  return { bounds: out, at };
}
const resize = (cfg, k, w, h) => ({ ...cfg, at: { ...cfg.at, [k]: { ...cfg.at[k], w: pct(w ?? cfg.at[k].w), h: pct(h ?? cfg.at[k].h) } } });
// Give one share a new size: empty space is used first, then the others make up the difference in proportion.
function give(now, i, want, n) {
  const least = now.map(x => Math.min(.45, x)), low = least.reduce((a, x, j) => a + (j === i ? 0 : x), 0), t = Math.min(n - low, Math.max(.4, want)), sum = now.reduce((a, b) => a + b, 0), out = [...now]; let rest = Math.min(n, sum + Math.max(0, t - now[i])) - t; out[i] = t;
  let open = now.map((_, j) => j).filter(j => j !== i); while (open.length) { const have = open.reduce((a, j) => a + now[j], 0), k = rest / have, small = open.filter(j => now[j] * k < least[j] - 1e-9); if (!small.length) { for (const j of open) out[j] = now[j] * k; break; } for (const j of small) { out[j] = least[j]; rest -= least[j]; } open = open.filter(j => !small.includes(j)); } return out;
}
// Resize a pane on an automatic monitor and let its column, and the other columns, adjust to fit.
function settle(cfg, k, w, h, displays, primary) {
  const p = resolve(cfg, displays, primary)[k]; if (cfg.share === false || !p || p.tile) return resize(cfg, k, w, h); const { cols, n } = columnsOf(cfg, p.display, displays, primary), i = cols.findIndex(c => c.includes(k)), at = { ...cfg.at }, get = (x, d) => pct(cfg.at[x][d]) / 100, size = (l, m) => divide([...l, ...Array(Math.max(0, m - l.length)).fill(0)]).slice(0, l.length).map(x => x.size * m), put = (x, d, v) => { at[x] = { ...at[x], [d]: pct(v * 100) }; };
  if (Number.isFinite(w) && pct(w) !== pct(cfg.at[k].w)) { const now = size(cols.map(c => Math.max(...c.map(x => get(x, 'w')))), n), next = give(now, i, Math.min(now[i], get(k, 'w')) * pct(w) / pct(cfg.at[k].w), n); cols.forEach((c, j) => c.forEach(x => put(x, 'w', next[j]))); }
  if (Number.isFinite(h) && pct(h) !== pct(cfg.at[k].h)) { const c = cols[i], now = size(c.map(x => get(x, 'h')), c.length), j = c.indexOf(k), next = give(now, j, now[j] * pct(h) / pct(cfg.at[k].h), c.length); c.forEach((x, m) => put(x, 'h', next[m])); } return { ...cfg, at };
}
// Snap layouts: column shapes for however many columns a monitor is using. Applying one leaves no gaps.
const SNAPS = { 1: [['full', 'Full width', [1]]], 2: [['even', 'Even', [1, 1]], ['left', 'Wide left', [2, 1]], ['right', 'Wide right', [1, 2]]], 3: [['even', 'Even', [1, 1, 1]], ['left', 'Wide left', [2, 1, 1]], ['middle', 'Wide middle', [1, 2, 1]], ['right', 'Wide right', [1, 1, 2]]], 4: [['even', 'Even', [1, 1, 1, 1]], ['left', 'Wide left', [2, 1, 1, 1]], ['middle', 'Wide middle', [1, 2, 2, 1]], ['right', 'Wide right', [1, 1, 1, 2]]] };
const ROWS = { even: () => 1, top: i => i ? 1 : 1.6, bottom: (i, n) => i === n - 1 ? 1.6 : 1 };
function columnsOf(cfg, id, displays, primary) {
  const at = resolve(cfg, displays, primary), d = displays.find(x => x.id === id), by = {}; if (!d || at.grids[id]) return { cols: [], n: 0 };
  for (const [k, p] of Object.entries(at)) if (p.display === id) { const c = cell(d, p.slot); (by[c.col] ||= []).push({ k, row: c.row }); }
  const cols = Object.keys(by).sort((a, b) => a - b).map(c => by[c].sort((a, b) => a.row - b.row).map(x => x.k)); return { cols, n: cfg.fill ? cols.length : grid(d, at.cols[id]).cols };
}
const snaps = (cfg, id, displays, primary) => { const { cols } = columnsOf(cfg, id, displays, primary); return (SNAPS[cols.length] || []).map(([k, name, w]) => ({ id: k, name, w, rows: cols.map(c => c.length) })); };
// With no shape or rows given, current proportions are kept and only the gaps are filled.
function snap(cfg, id, shape, rows, displays, primary) {
  const { cols, n } = columnsOf(cfg, id, displays, primary), get = (k, p) => pct(cfg.at[k][p]), found = (SNAPS[cols.length] || []).find(x => x[0] === shape), w = found ? found[2] : cols.map(c => Math.max(...c.map(k => get(k, 'w')))), W = w.reduce((a, b) => a + b, 0), at = { ...cfg.at };
  cols.forEach((c, i) => { const h = c.map((k, j) => ROWS[rows] ? ROWS[rows](j, c.length) : get(k, 'h')), H = h.reduce((a, b) => a + b, 0); c.forEach((k, j) => { at[k] = { ...at[k], w: pct(100 * n * w[i] / W), h: pct(100 * c.length * h[j] / H) }; }); }); return { ...cfg, at };
}
// Make one pane take up whatever its column has spare.
function fit(cfg, k, displays, primary) { const p = resolve(cfg, displays, primary)[k]; if (!p || p.tile) return cfg; const c = columnsOf(cfg, p.display, displays, primary).cols.find(c => c.includes(k)), rest = c.filter(x => x !== k); return resize(cfg, k, Math.max(100, ...c.map(x => pct(cfg.at[x].w))), 100 * c.length - rest.reduce((a, x) => a + pct(cfg.at[x].h), 0)); }
const evenOut = cfg => ({ ...cfg, at: Object.fromEntries(Object.entries(cfg.at).map(([k, { w, h, ...p }]) => [k, p])) });
// Move a pane to a slot. Whatever was there swaps into the pane's old slot.
function move(cfg, k, display, slot, displays, primary) {
  const now = resolve(cfg, displays, primary), there = KINDS.find(o => o !== k && now[o] && now[o].display === display.id && now[o].slot === slot), at = { ...cfg.at };
  if (there) { const from = now[k]; if (from) at[there] = { ...at[there], display: Place.remember(displays.find(d => d.id === from.display)), slot: from.slot, tile: from.tile }; else { const free = slots(...now.cols[display.id]).find(s => s !== slot && !Object.values(now).some(p => p.display === display.id && p.slot === s)); if (free != null) at[there] = { ...at[there], slot: free }; } }
  at[k] = { ...at[k], on: true, display: Place.remember(display), slot }; return { ...cfg, at };
}
function show(cfg, k, on, displays, primary) {
  const at = { ...cfg.at, [k]: { ...cfg.at[k], on } }, next = { ...cfg, at }; if (on) { const p = resolve(next, displays, primary)[k]; if (p && !p.moved && (p.slot !== at[k].slot || !at[k].display)) at[k] = { ...at[k], on, slot: p.slot, display: Place.remember(displays.find(d => d.id === p.display)) }; } return next;
}
// Drag one edge of a pane on the desktop, by dx or dy pixels. Only the panes on that side take part, nearest first.
function pull(now, i, dir, delta, n) {
  const side = now.map((_, j) => j).filter(j => dir > 0 ? j > i : j < i).sort((a, b) => Math.abs(a - i) - Math.abs(b - i)), least = now.map(x => Math.min(.45, x)), out = [...now], free = Math.max(0, n - now.reduce((a, b) => a + b, 0));
  if (delta < 0) { const t = Math.min(-delta, now[i] - least[i]); if (side.length && t > 0) { out[i] -= t; out[side[0]] += t; } return out; }
  let left = Math.min(delta, free + side.reduce((a, j) => a + now[j] - least[j], 0)); out[i] += left; left -= Math.min(left, free); for (const j of side) { const t = Math.min(left, now[j] - least[j]); out[j] -= t; left -= t; } return out;
}
function edge(cfg, k, side, dx, dy, displays, primary, bars = {}) {
  const L = layout(cfg, displays, primary, bars), p = L.at[k], b = L.bounds[k]; if (!p || !b || p.moved) return cfg; const d = displays.find(x => x.id === p.display), a = room(d, bars[d.id], cfg.gap), W = a.width + cfg.gap, H = a.height + cfg.gap, has = q => side.includes(q); if (!has('e') && !has('w')) dx = 0; if (!has('n') && !has('s')) dy = 0;
  if (p.tile) {
    const g = L.at.grids[d.id], t = p.tile, x = v => Math.round((v - a.x) / W * g.cols), y = v => Math.round((v - a.y) / H * g.rows), R = t.c + t.w, B = t.r + t.h, c = has('w') ? int(x(b.x + dx), 0, R - 1) : t.c, r = has('n') ? int(y(b.y + dy), 0, B - 1) : t.r;
    const z = { c, r, w: (has('e') ? int(x(b.x + b.width + cfg.gap + dx), t.c + 1, g.cols) : R) - c, h: (has('s') ? int(y(b.y + b.height + cfg.gap + dy), t.r + 1, g.rows) : B) - r }; return ['c', 'r', 'w', 'h'].every(q => z[q] === t[q]) ? cfg : sizeTo(cfg, k, d, z, displays, primary);
  }
  const { cols, n } = columnsOf(cfg, d.id, displays, primary), i = cols.findIndex(c => c.includes(k)), c = cols[i], at = { ...cfg.at }, get = (x, q) => pct(cfg.at[x][q]) / 100, size = (l, m) => divide([...l, ...Array(Math.max(0, m - l.length)).fill(0)]).slice(0, l.length).map(x => x.size * m), put = (x, q, v) => { at[x] = { ...at[x], [q]: pct(v * 100) }; };
  if (cfg.share === false) return resize(cfg, k, dx ? pct(cfg.at[k].w) * (b.width + (has('w') ? -dx : dx)) / b.width : null, dy ? pct(cfg.at[k].h) * (b.height + (has('n') ? -dy : dy)) / b.height : null);
  if (dx) { const next = pull(size(cols.map(q => Math.max(...q.map(x => get(x, 'w')))), n), i, has('w') ? -1 : 1, (has('w') ? -dx : dx) * n / W, n); cols.forEach((q, j) => q.forEach(x => put(x, 'w', next[j]))); }
  if (dy) { const next = pull(size(c.map(x => get(x, 'h')), c.length), c.indexOf(k), has('n') ? -1 : 1, (has('n') ? -dy : dy) * c.length / H, c.length); c.forEach((x, m) => put(x, 'h', next[m])); } return { ...cfg, at };
}
module.exports = { edge, pull, sizeTo, reshape, settle, give, MOST, setGrid, tileTo, bake, pack, snaps, snap, fit, divide, resize, evenOut, pct, KINDS, clean, preset, resolve, layout, move, show, grid, order };
