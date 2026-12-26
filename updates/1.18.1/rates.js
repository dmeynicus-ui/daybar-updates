// Monitor refresh rates. A change is temporary until kept, and undoes itself after 15 seconds.
// Windows can refuse a change (monitor asleep, game running) or drop one by itself (sleep, unplugging), so nothing here
// assumes a change worked: the monitor's real rate decides, and a rate that still has to go back is tried until it does.
const near = (a, b) => Math.abs(a - b) <= 1; // Windows may call 60 Hz 59, or 144 Hz 143
const AGAIN = [5, 10, 20, 40, 60], LIMIT = 72e5, copy = o => ({ hz: o.hz, back: o.back, until: o.until });
class Rates {
  constructor(ask, onChange = () => {}, timers = { set: setTimeout, clear: clearTimeout, now: Date.now }, saved = {}) {
    Object.assign(this, { ask, onChange, T: timers, list: null, pending: null, warm: {}, owed: {}, confirmed: new Set(), line: Promise.resolve(), keepNote: saved.keep || (() => {}) });
    // Left over from a crash in the middle of a warm-up: put it back once the monitors can be read.
    let old = null; try { old = saved.load && saved.load(); } catch {} for (const [n, o] of Object.entries(old || {})) if (o && o.hz > 1 && o.back > 1) this.owed[n] = { hz: o.back, from: o.hz, tries: 0, until: this.T.now() + LIMIT, timer: null };
  }
  // One thing at a time, so a timer and a click can't cross.
  run(f) { const p = this.line.then(f, f); this.line = p.catch(() => {}); return p; }
  parse(a) { return [].concat(a || []).map(l => { const [name, adapter, x, y, w, h, bpp, hz, saved, all] = String(l).split('|'); return { name, adapter, x: +x, y: +y, w: +w, h: +h, bpp: +bpp, hz: +hz, saved: +saved, rates: [...new Set(all.split(',').map(Number))].filter(n => n > 1).sort((a, b) => a - b) }; }); }
  find(name) { return (this.list || []).find(x => x.name === name); }
  state() { return { list: this.list, pending: this.pending && { name: this.pending.name, hz: this.pending.hz, until: this.pending.until }, warm: Object.fromEntries(Object.entries(this.warm).map(([k, v]) => [k, copy(v)])), owed: Object.fromEntries(Object.entries(this.owed).filter(([k, o]) => { const m = this.find(k); return m && near(m.hz, o.from); }).map(([k, o]) => [k, o.hz])), confirmed: [...this.confirmed] }; }
  note() { const o = {}; for (const [n, x] of Object.entries(this.owed)) o[n] = { hz: x.from, back: x.hz }; for (const [n, w] of Object.entries(this.warm)) o[n] = { hz: w.hz, back: w.back }; if (this.pending) o[this.pending.name] = { hz: this.pending.hz, back: this.pending.back }; const k = JSON.stringify(o); if (k !== this.noted) { this.noted = k; try { this.keepNote(o); } catch {} } }
  async read() { const r = await this.ask('list'); if (!r) return false; this.list = this.parse(r); return true; }
  async put(name, hz, keep) { const r = await this.ask('set', { name, hz, keep: !!keep }); return r === 0 || r === '0'; }
  // Reads the monitors, then does whatever is still outstanding for them.
  async look() {
    if (await this.read()) {
      for (const [n, w] of Object.entries(this.warm)) { const m = this.find(n); if (!m) w.gone = true; else if (w.gone) { w.gone = false; if (!near(m.hz, w.hz) && near(m.hz, w.back) && await this.put(n, w.hz)) m.hz = w.hz; } } // plugged in or switched on again
      for (const n of Object.keys(this.owed)) await this.settle(n);
    } else for (const o of Object.values(this.owed)) { this.T.clear(o.timer); if (this.T.now() < o.until) o.timer = this.T.set(() => this.refresh(), AGAIN[Math.min(o.tries++, AGAIN.length - 1)] * 1000); }
    this.note(); this.onChange(); return this.state();
  }
  drop(name) { const o = this.owed[name]; if (o) { this.T.clear(o.timer); delete this.owed[name]; } return o; }
  // Try to return a monitor to its own rate. Left alone if something else has changed it meanwhile.
  async settle(name) {
    const o = this.owed[name], m = this.find(name); if (!o) return; if (this.T.now() > o.until || (m && near(m.hz, o.hz))) return void this.drop(name); if (m && !near(m.hz, o.from)) return;
    if (m && await this.put(name, o.hz)) { m.hz = o.hz; return void this.drop(name); }
    this.T.clear(o.timer); o.timer = this.T.set(() => this.refresh(), AGAIN[Math.min(o.tries++, AGAIN.length - 1)] * 1000);
  }
  owe(name, hz, from) { this.drop(name); if (!near(hz, from)) this.owed[name] = { hz, from, tries: 0, until: this.T.now() + LIMIT, timer: null }; }
  refresh() { return this.run(() => this.look()); }
  set(name, hz, minutes) { return this.run(() => this.change(name, hz, minutes)); }
  async change(name, hz, minutes) {
    if (this.pending) await this.undo(); if (!await this.read() && !this.list) return { error: "Windows hasn't answered yet. Try again in a moment.", later: true };
    const m = this.find(name); if (!m) return { error: "That monitor isn't connected.", later: true }; if (!m.rates.includes(hz)) return { error: `This monitor doesn't support ${hz} Hz at its current resolution.` };
    // The rate to come back to. If the monitor is already at the warm-up rate, that is the one saved in Windows.
    const w = this.warm[name], o = this.owed[name], usual = m.saved > 1 && m.rates.includes(m.saved) ? m.saved : m.hz, back = w ? w.back : o && near(m.hz, o.from) ? o.hz : minutes && near(m.hz, hz) ? usual : m.hz;
    if (minutes && near(back, hz)) { await this.look(); return { error: `${hz} Hz is this monitor's normal rate, so there's nothing to warm up to.` }; }
    if (w) { this.T.clear(w.timer); delete this.warm[name]; } this.drop(name);
    if (!await this.put(name, hz)) { this.owe(name, back, hz); await this.look(); return { error: `Windows didn't accept ${hz} Hz.`, later: true }; }
    if (minutes && this.confirmed.has(name + '@' + hz)) this.warming(name, hz, back, minutes); else this.pending = { name, hz, back, minutes, until: this.T.now() + 15000, timer: this.T.set(() => this.revert(), 15000) };
    await this.look(); return { ok: true };
  }
  warming(name, hz, back, minutes) { this.warm[name] = { hz, back, minutes, until: this.T.now() + minutes * 60000, timer: this.T.set(() => this.endWarm(name), minutes * 60000) }; }
  keep() { return this.run(async () => { const p = this.pending; if (!p) return this.state(); this.T.clear(p.timer); this.pending = null; this.confirmed.add(p.name + '@' + p.hz); if (p.minutes) this.warming(p.name, p.hz, p.back, p.minutes); else await this.put(p.name, p.hz, true); return this.look(); }); }
  async undo() { const p = this.pending; if (!p) return this.state(); this.T.clear(p.timer); this.pending = null; this.owe(p.name, p.back, p.hz); return this.look(); }
  revert() { return this.run(() => this.undo()); }
  async finish(name) { const w = this.warm[name]; if (!w) return this.state(); this.T.clear(w.timer); delete this.warm[name]; this.owe(name, w.back, w.hz); return this.look(); }
  endWarm(name) { return this.run(() => this.finish(name)); }
  // After sleep: Windows has often gone back to the saved rate, and timers may be late.
  wake() { return this.run(async () => { await this.look(); for (const [n, w] of Object.entries(this.warm)) { if (this.T.now() >= w.until) { await this.finish(n); continue; } const m = this.find(n); if (m && near(m.hz, w.back) && await this.put(n, w.hz)) m.hz = w.hz; } this.onChange(); return this.state(); }); }
  restore() { return this.run(async () => { await this.undo(); for (const n of Object.keys(this.warm)) await this.finish(n); for (const n of Object.keys(this.owed)) { const o = this.owed[n]; if (o) this.T.clear(o.timer); } }); }
  busy() { return !!this.pending || Object.keys(this.warm).length > 0 || Object.keys(this.owed).length > 0; }
}
module.exports = Rates;
