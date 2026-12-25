// Decides when the bar shrinks out of the way and when it comes back. No windows here, so it can be tested.
class Idle {
  constructor(now = 0) { this.small = false; this.used = now; this.since = null; this.away = false; }
  // o: mode ('full', 'slim' or 'hide'), onlyMin, delay (ms), dwell (ms), over (pointer on the bar, or on its
  // strip or edge when small), busy (settings open or a message showing), allMin (every pane minimized)
  step(now, o) {
    const may = !o.busy && (this.away || (o.mode !== 'full' && (!o.onlyMin || o.allMin)));
    if (!may) { this.small = false; this.since = null; this.used = Math.max(this.used, now); return 'full'; }
    if (!this.small) { this.since = null; if (o.over) this.used = Math.max(this.used, now); else if (now - this.used >= o.delay) this.small = true; }
    else if (!o.over) this.since = null; // only passing through
    else if (this.since == null) this.since = now;
    else if (now - this.since >= o.dwell) this.wake(now);
    return this.small ? (o.mode === 'slim' ? 'slim' : 'hide') : 'full';
  }
  wake(now, stay = 0) { this.small = false; this.since = null; this.used = now + stay; }
  // The key: put the bar away now, or bring it back and leave the settings in charge.
  key(now, showing) { if (showing) { this.away = true; this.small = true; this.since = null; } else { this.away = false; this.wake(now, 2000); } }
}
module.exports = Idle;
