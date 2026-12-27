// Notices the screen coming back on after it turned off. Windows only tells a PC that slept that it woke, so for a screen
// that just blanked while you were away, the display helper keeps a count and this watches it go up.
class ScreenWatch {
  constructor(ask, onWake) { Object.assign(this, { ask, onWake, seen: null, busy: false }); }
  async tick() {
    if (this.busy) return; this.busy = true;
    try { const n = await this.ask(); if (typeof n !== 'number' || n < 0) return; const woke = this.seen != null && n > this.seen; this.seen = n; if (woke) this.onWake(); } // a restarted helper counts from 0 again
    finally { this.busy = false; }
  }
}
module.exports = ScreenWatch;
