// Shared by the main process and the window: sizes, default settings, and what the closed island shows. No DOM, no Node.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Island = make(); })(this, function () {
  const WIN_W = 720, WIN_H = 560, TOP = 6;
  const DEF = { accent: '#7cc4ff', h24: false, hover: true, tuck: false, fullHide: true, startup: false, focus: 25, rest: 5, place: null, units: 'c', shortcut: 'Control+Shift+Space', markets: true };
  // The window sits centred at the top of the screen. It's bigger than the island so the island can grow smoothly.
  function frame(area) { const width = Math.min(WIN_W, area.width), height = Math.min(WIN_H, area.height); return { x: Math.round(area.x + (area.width - width) / 2), y: area.y, width, height }; }
  // Is the pointer over the island? rect is inside the window; a few pixels of slack, and the screen's top edge counts.
  function over(point, win, rect, slack = 4) {
    if (!rect) return false; const x = point.x - win.x, y = point.y - win.y;
    return x >= rect.x - slack && x <= rect.x + rect.width + slack && y >= (rect.y <= TOP + 1 ? -1 : rect.y - slack) && y <= rect.y + rect.height + slack;
  }
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  // One thing at a time, most urgent first: a message, a running timer, low battery, the next event, music, plugging in.
  function activity(s, now) {
    if (s.flash && s.flash.until > now) return { kind: 'flash', text: s.flash.text };
    if (s.timer && s.timer.pausedLeft == null) return { kind: 'timer', text: clock(s.timer.endsAt - now), sub: s.timer.mode === 'break' ? 'Break' : 'Focus' };
    if (s.battery != null && !s.charging && s.battery <= 20) return { kind: 'low', text: `Battery ${s.battery}%` };
    const n = s.next; if (n && n.start - now > 0 && n.start - now <= 15 * 60000) return { kind: 'event', text: n.title, sub: `in ${Math.max(1, Math.ceil((n.start - now) / 60000))} min` };
    if (s.media && s.media.active && s.media.playing) return { kind: 'music', text: s.media.title || 'Playing', sub: s.media.artist || '' };
    return null;
  }
  return { WIN_W, WIN_H, TOP, DEF, frame, over, clock, activity };
});
