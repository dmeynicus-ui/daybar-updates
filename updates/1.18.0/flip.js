// How cards and pages move, and how apps sit in pages and folders. Pure functions, no DOM.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Flip = make(); })(this, function () {
  const CARDS = [['stack', 'Stack'], ['flow', 'Cover flow'], ['wheel', 'Wheel'], ['strip', 'Strip'], ['deck', 'Deck'], ['list', 'List']];
  const PAGES = [['slide', 'Slide'], ['fade', 'Fade'], ['cube', 'Cube'], ['turn', 'Turn over'], ['stack', 'Stack'], ['zoom', 'Zoom'], ['none', 'Instant']];
  const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['off', 'Off']], ms = s => ({ slow: 480, normal: 240, fast: 120, off: 0 })[s] ?? 240;
  const r = n => Math.round(n * 100) / 100;
  // o: how far a card is from the selected one. flat: cards run sideways.
  function card(style, o, flat, k = 1) {
    const a = Math.abs(o), s = Math.sign(o), size = flat ? 256 : 300, mv = (m, c = 0) => flat ? `translate(${r(m * k)}px,${r(c * k)}px)` : `translate(${r(c * k)}px,${r(m * k)}px)`, out = (t, opacity, z = 20 - a) => ({ t: 'translate(-50%,-50%) ' + t, opacity: r(opacity), z });
    if (style === 'flow') return out(`${mv(o ? s * (size * .56 + (a - 1) * 62) : 0)} ${flat ? 'rotateY' : 'rotateX'}(${o ? (flat ? -s : s) * 52 : 0}deg) scale(${r((o ? .88 : 1) * k)})`, a > 3 ? 0 : 1 - a * .15);
    if (style === 'wheel') { const g = o * 24 * Math.PI / 180, R = 620; return out(`${mv(Math.sin(g) * R, (flat ? 1 : -1) * (1 - Math.cos(g)) * R)} rotate(${(flat ? 1 : -1) * o * 14}deg) scale(${r((1 - a * .06) * k)})`, a > 3 ? 0 : 1 - a * .22); }
    if (style === 'strip') return out(`${mv(o * (size + 14))} scale(${r(k)})`, a > 3 ? 0 : 1);
    if (style === 'deck') return o < 0 ? out(`${mv(-size * 1.15)} rotate(${flat ? -8 : 0}deg) scale(${r(k)})`, 0, 30) : out(`${mv(o * 20, 0)} scale(${r((1 - a * .06) * k)})`, a > 3 ? 0 : 1 - a * .18);
    return out(`${mv(o ? s * ((flat ? 180 : 172) + (a - 1) * (flat ? 70 : 56)) : 0)} scale(${r((1 - a * .1) * k)})`, a > 2 ? 0 : 1 - a * .3);
  }
  // o: how far a page is from the open one, limited to one step either way.
  function page(style, o, vert) {
    const s = Math.max(-1, Math.min(1, o)), ax = vert ? 'Y' : 'X', T = v => `translate${ax}(${v}%)`, open = s === 0;
    if (style === 'fade') return { t: 'none', opacity: open ? 1 : 0, z: open ? 2 : 1 };
    if (style === 'cube') return { t: `${T(s * 100)} rotate${vert ? 'X' : 'Y'}(${(vert ? -1 : 1) * s * 90}deg)`, opacity: open ? 1 : 0, z: open ? 2 : 1, origin: vert ? (s > 0 ? '50% 0' : '50% 100%') : (s > 0 ? '0 50%' : '100% 50%') };
    if (style === 'turn') return { t: `rotate${vert ? 'X' : 'Y'}(${s * 180}deg)`, opacity: 1, z: open ? 2 : 1, back: true };
    if (style === 'stack') return { t: s > 0 ? T(100) : s < 0 ? 'scale(.86)' : 'none', opacity: s < 0 ? 0 : 1, z: s > 0 ? 3 : open ? 2 : 1 };
    if (style === 'zoom') return { t: `scale(${s > 0 ? 1.35 : s < 0 ? .7 : 1})`, opacity: open ? 1 : 0, z: open ? 2 : 1 };
    return { t: T(s * 100), opacity: 1, z: open ? 2 : 1 };
  }
  // Signed distance from the selected item, going the short way round when looping.
  const offset = (i, sel, n, loop) => { let o = i - sel; if (loop && n > 4) { if (o > n / 2) o -= n; else if (o < -n / 2) o += n; } return o; };
  const step = (sel, d, n, loop) => n ? (loop && n > 1 ? ((sel + d) % n + n) % n : Math.max(0, Math.min(n - 1, sel + d))) : 0;

  /* ---- apps: a list of apps and folders, each with a page number ---- */
  const flat = items => items.flatMap(x => x.folder ? x.apps : [x]);
  const tidy = items => { const ps = [...new Set(items.map(x => x.page || 0))].sort((a, b) => a - b); return items.map(x => { const p = ps.indexOf(x.page || 0); return (x.page || 0) === p && 'page' in x ? x : { ...x, page: p }; }); };
  // What to draw: a full page spills onto another one straight after it.
  function pages(items, cap) { const by = []; for (const x of items) (by[x.page || 0] ||= []).push(x); const out = []; by.forEach((l, page) => { for (let i = 0; i < l.length; i += cap) out.push({ page, items: l.slice(i, i + cap) }); }); return out.length ? out : [{ page: 0, items: [] }]; }
  function take(items, id) {
    const top = items.find(x => x.id === id); if (top) return [items.filter(x => x !== top), top];
    for (const f of items) if (f.folder) { const a = f.apps.find(x => x.id === id); if (a) { const left = f.apps.filter(x => x !== a); return [items.flatMap(x => x !== f ? [x] : left.length > 1 ? [{ ...f, apps: left }] : left.map(y => ({ ...y, page: f.page }))), a]; } }
    return [items, null];
  }
  const remove = (items, id) => tidy(take(items, id)[0]);
  // how: 'into' makes or fills a folder, 'before' and 'after' reorder.
  function drop(items, id, on, how, newId) {
    if (id === on) return items; const [rest, it] = take(items, id), t = rest.find(x => x.id === on); if (!it || !t) return items;
    if (how === 'into' && !it.folder) { const a = { id: it.id, name: it.name }; return tidy(rest.map(x => x !== t ? x : t.folder ? { ...t, apps: [...t.apps, a] } : { id: newId, folder: true, name: 'New folder', apps: [{ id: t.id, name: t.name }, a], page: t.page || 0 })); }
    const i = rest.indexOf(t) + (how === 'before' ? 0 : 1); return tidy([...rest.slice(0, i), { ...it, page: t.page || 0 }, ...rest.slice(i)]);
  }
  function toPage(items, id, page) { const [rest, it] = take(items, id); return it ? tidy([...rest, { ...it, page }]) : items; }
  const add = (items, a, page) => flat(items).some(x => x.id === a.id) ? items : [...items, { id: a.id, name: a.name, page: page ?? Math.max(0, ...items.map(x => x.page || 0)) }];
  return { CARDS, PAGES, SPEEDS, ms, card, page, offset, step, flat, pages, remove, drop, toPage, add, tidy };
});
