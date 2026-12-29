// The Dock's decisions, kept apart from Windows and the screen so they can be tested.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.DockCore = make(); })(this, function () {
  const EXPLORER = 'Microsoft.Windows.Explorer', low = s => String(s || '').toLowerCase();
  const DEF = { on: true, taskbar: null, away: true, magnify: true, pins: null, was: -1 }; // taskbar: true hides it, null hasn't been asked
  // First run: start from what's pinned to the Windows taskbar, with File Explorer first.
  function firstPins(apps, names) {
    const by = new Map(apps.map(a => [low(a.name), a])), out = [{ id: EXPLORER, name: 'File Explorer' }];
    for (const n of names) { const a = by.get(low(n)); if (a && !out.some(x => low(x.id) === low(a.id) || low(x.name) === low(a.name))) out.push({ id: a.id, name: a.name }); }
    if (out.length === 1) for (const n of ['microsoft edge', 'brave', 'settings', 'notepad']) { const a = by.get(n); if (a) out.push({ id: a.id, name: a.name }); }
    return out;
  }
  // Pinned apps in their order, then anything else that's open.
  function items(pins, running) {
    const pinned = pins.map(p => ({ id: p.id, name: p.name, pinned: true, n: (running[p.id] || {}).n || 0, front: !!(running[p.id] || {}).front })), have = new Set(pins.map(p => p.id));
    return [...pinned, ...Object.entries(running).filter(([id, r]) => !have.has(id) && r.n > 0).map(([id, r]) => ({ id, name: r.name, pinned: false, n: r.n, front: !!r.front, other: !!r.other }))];
  }
  // What a click does: open it, bring it forward, or put it away if it's already in front.
  function click(windows) {
    if (!windows.length) return { do: 'launch' };
    const front = windows.find(w => w.front && !w.min); if (front) return { do: 'min', h: front.h };
    return { do: 'front', h: (windows.find(w => !w.min) || windows[0]).h };
  }
  function move(pins, id, before) { const p = [...pins], a = p.findIndex(x => x.id === id), b = p.findIndex(x => x.id === before); if (a < 0 || b < 0 || a === b) return pins; const [m] = p.splice(a, 1); p.splice(b, 0, m); return p; }
  // Out of sight during full screen, or while a window needs the room, unless it's being used.
  const shown = s => s.on && !s.full && (!s.away || !s.under || s.peek || s.menu);
  const inside = (pt, win, rects, slack = 2) => rects.some(r => { const x = pt.x - win.x, y = pt.y - win.y; return x >= r.x - slack && x <= r.x + r.width + slack && y >= r.y - slack && y <= r.y + r.height + slack; });
  // The pointer pushed against the bottom edge, under where the Dock sits.
  const edge = (pt, win, width) => pt.y >= win.y + win.height - 2 && Math.abs(pt.x - (win.x + win.width / 2)) <= Math.max(200, width / 2);
  // App search: names that start with what's typed come first, then words, then initials ("vsc"), then anywhere.
  function search(apps, query, used = {}, limit = 8) {
    const q = low(query).trim();
    const score = a => { const n = low(a.name), w = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!q) return 1; return n.startsWith(q) ? 5 : w.some(x => x.startsWith(q)) ? 4 : w.map(x => x[0]).join('').startsWith(q) ? 3 : n.includes(q) ? 2 : 0; };
    return apps.map(a => [a, score(a)]).filter(x => x[1]).sort((a, b) => b[1] - a[1] || (used[b[0].id] || 0) - (used[a[0].id] || 0) || a[0].name.localeCompare(b[0].name)).slice(0, limit).map(x => x[0]);
  }
  return { EXPLORER, DEF, search, firstPins, items, click, move, shown, inside, edge };
});
