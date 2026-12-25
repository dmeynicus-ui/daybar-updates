// Where the bar goes. Pure geometry in screen units, so it can be tested without a screen.
const PAD_X = 10, PAD_Y = 8, BAR = 88, OPEN = 590, MIN_W = 760, RAIL = 104, SIDE = 880, TALL = 600; // window includes a transparent edge around the bar
const DEF = { mode: 'anchor', v: 'top', h: 'center', margin: 8, width: 900, scale: 1, follow: false, lock: false, display: null, display2: null, dx: 0, dy: 0 };
const num = (x, lo, hi, d) => Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
function clean(p) {
  const o = { ...DEF, ...p };
  return { mode: ['free', 'seam'].includes(o.mode) ? o.mode : 'anchor', v: o.v === 'bottom' || (o.v === 'middle' && o.mode === 'seam') ? o.v : 'top', h: ['left', 'right'].includes(o.h) ? o.h : 'center', margin: num(o.margin, 0, 200, DEF.margin), width: num(o.width, MIN_W, 1800, DEF.width), scale: num(o.scale, .8, 1.5, 1), follow: !!o.follow, lock: !!o.lock, display: o.display || null, display2: o.display2 || null, dx: num(o.dx, -1e5, 1e5, 0), dy: num(o.dy, -1e5, 1e5, 0) };
}
const remember = d => ({ id: d.id, label: d.label || '', ...d.bounds });
// Windows can renumber monitors after a restart, so fall back to name and size, then position.
function find(saved, displays, primaryId) {
  const main = displays.find(d => d.id === primaryId) || displays[0]; if (!saved) return { d: main, missing: false };
  const size = d => d.bounds.width === saved.width && d.bounds.height === saved.height, at = d => d.bounds.x === saved.x && d.bounds.y === saved.y;
  const d = displays.find(d => d.id === saved.id) || displays.find(d => saved.label && d.label === saved.label && size(d) && at(d)) || displays.find(d => saved.label && d.label === saved.label && size(d)) || displays.find(d => size(d) && at(d));
  return { d: d || main, missing: !d };
}
// Edges where two monitors touch. Side by side: a is left, b is right. Stacked: a is above b.
function seams(ds) {
  const out = [], near = (m, n) => Math.abs(m - n) <= 60, span = (a, b, k, l) => { const lo = Math.max(a[k], b[k]), hi = Math.min(a[k] + a[l], b[k] + b[l]); return hi - lo > 150; };
  for (const a of ds) for (const b of ds) if (a !== b) {
    const A = a.bounds, B = b.bounds;
    if (near(A.x + A.width, B.x) && span(A, B, 'y', 'height')) out.push({ a, b, axis: 'side' });
    else if (near(A.y + A.height, B.y) && span(A, B, 'x', 'width')) out.push({ a, b, axis: 'stack' });
  }
  return out;
}
// One entry per bar to show.
function plan(p, displays, primaryId) {
  if (p.mode === 'seam') {
    const all = seams(displays), a = p.display && find(p.display, displays, primaryId), b = p.display2 && find(p.display2, displays, primaryId);
    const s = (a && b && !a.missing && !b.missing && all.find(x => x.a.id === a.d.id && x.b.id === b.d.id)) || (!p.display && all[0]);
    if (s) return { bars: [{ d: s.a, seam: s, first: true }, { d: s.b, seam: s, first: false }], missing: false };
    return { bars: [{ d: find(null, displays, primaryId).d }], missing: true };
  }
  const { d, missing } = find(p.display, displays, primaryId); return { bars: [{ d }], missing };
}
// Upright bar on a side-by-side inner edge. Its panel opens away from the edge.
function rail(p, d, open, bit) {
  const a = d.workArea, zoom = Math.min(p.scale, a.height / TALL, a.width / (RAIL + SIDE + 6)), px = PAD_X * zoom, py = PAD_Y * zoom, r = Math.round;
  const A = bit.seam.a.workArea, B = bit.seam.b.workArea, lo = Math.max(A.y, B.y), hi = Math.min(A.y + A.height, B.y + B.height), len = Math.min(Math.max(p.width * zoom, TALL * zoom), a.height) + 2 * py - (p.width * zoom >= a.height ? 2 * Math.min(p.margin, 40) : 0);
  let y = p.v === 'middle' ? (lo + hi - len) / 2 : p.v === 'bottom' ? hi - len + py - p.margin : lo - py + p.margin; y = Math.max(a.y - py, Math.min(y, a.y + a.height - len + py));
  const thin = RAIL * zoom, w = open ? (RAIL + SIDE + 6) * zoom : thin, m = Math.min(p.margin, 100), edge = bit.first ? a.x + a.width + px - m : a.x - px + m, at = q => ({ x: r(bit.first ? edge - q : edge), y: r(y), width: r(q), height: r(len) });
  const b = at(thin); return { bounds: at(w), up: false, zoom, vert: true, bar: { x: b.x + px, y: b.y + py, width: b.width - 2 * px, height: b.height - 2 * py, vert: true } };
}
function layout(p, d, open, bit) {
  if (bit && bit.seam && bit.seam.axis === 'side') return rail(p, d, open, bit);
  const a = d.workArea, zoom = Math.min(p.scale, a.height / OPEN, a.width / MIN_W), px = PAD_X * zoom, py = PAD_Y * zoom;
  const w = Math.min(p.width * zoom, a.width) + 2 * px, bar = BAR * zoom, full = OPEN * zoom;
  let x, y; const seam = bit && bit.seam;
  if (seam) {
    const A = seam.a.workArea, B = seam.b.workArea, lo = (k) => Math.max(A[k], B[k]), hi = (k, l) => Math.min(A[k] + A[l], B[k] + B[l]);
    { y = bit.first ? a.y + a.height - bar + py - p.margin : a.y - py + p.margin; const l = lo('x'), m = hi('x', 'width'); x = p.h === 'left' ? l - px + p.margin : p.h === 'right' ? m - w + px - p.margin : (l + m - w) / 2; }
  } else
  if (p.mode === 'free') { x = a.x + p.dx; y = a.y + p.dy; }
  else {
    x = p.h === 'left' ? a.x - px + p.margin : p.h === 'right' ? a.x + a.width - w + px - p.margin : a.x + (a.width - w) / 2;
    y = p.v === 'top' ? a.y - py + p.margin : a.y + a.height - bar + py - p.margin;
  }
  const lowX = a.x - px, highX = a.x + a.width - w + px, lowY = a.y - py, highY = h => a.y + a.height - h + py;
  x = Math.max(lowX, Math.min(x, highX)); y = Math.max(lowY, Math.min(y, highY(bar)));
  let up = false, top = y;
  if (open) { if (y <= highY(full)) up = false; else if (y + bar - full >= lowY) { up = true; top = y + bar - full; } else top = Math.max(lowY, highY(full)); }
  const r = Math.round; return { bounds: { x: r(x), y: r(top), width: r(w), height: r(open ? full : bar) }, up, zoom, vert: false, bar: { x: r(x + px), y: r(y + py), width: r(w - 2 * px), height: r(bar - 2 * py), vert: false } };
}
// The slim strip, and the thin zone that brings a hidden bar back. r is the bar's full layout.
// Both sit flush against the edge the bar belongs to, or in place if it floats in the middle.
function slim(r, d, bit) {
  const a = d.workArea, m = d.bounds, b = r.bar, z = r.zoom, R = o => ({ x: Math.round(o.x), y: Math.round(o.y), width: Math.round(o.width), height: Math.round(o.height) });
  if (r.vert) { const w = 14 * z, h = Math.min(b.height, 360 * z), right = bit && bit.first, y = b.y + (b.height - h) / 2, x = right ? a.x + a.width - w : a.x; return { bounds: R({ x, y, width: w, height: h }), zone: R({ x: right ? a.x + a.width - 5 : a.x, y: b.y, width: 5, height: b.height }), hard: false }; }
  const h = 24 * z, w = Math.min(b.width, 340 * z), mid = b.y + b.height / 2, near = 60 * z, top = b.y - a.y < near, bottom = a.y + a.height - (b.y + b.height) < near, side = b.x + b.width / 2 - (a.x + a.width / 2), x = Math.abs(side) < 40 ? b.x + (b.width - w) / 2 : side < 0 ? b.x : b.x + b.width - w;
  const y = top ? a.y : bottom ? a.y + a.height - h : mid - h / 2, hard = (top && a.y === m.y) || (bottom && !top && a.y + a.height === m.y + m.height), t = hard ? 2 : 6; return { bounds: R({ x, y, width: w, height: h }), zone: R({ x: b.x, y: top ? a.y : bottom ? a.y + a.height - t : mid - t / 2, width: b.width, height: t }), hard };
}
// Turn a dragged window position back into a saved spot.
function dropped(p, b, d, open, up) { const zoom = layout(p, d, false).zoom; return { ...p, mode: 'free', display: remember(d), dx: b.x - d.workArea.x, dy: (open && up ? b.y + b.height - BAR * zoom : b.y) - d.workArea.y }; }
module.exports = { slim, DEF, clean, find, seams, plan, layout, dropped, remember, PAD_X, PAD_Y };
