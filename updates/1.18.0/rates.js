// Monitor refresh rates. A change is temporary until kept, and undoes itself after 15 seconds.
class Rates {
  constructor(ask, onChange = () => {}, timers = { set: setTimeout, clear: clearTimeout, now: Date.now }) { Object.assign(this, { ask, onChange, T: timers, list: null, pending: null, warm: {}, confirmed: new Set() }); }
  parse(a) { return [].concat(a || []).map(l => { const [name, adapter, x, y, w, h, bpp, hz, saved, all] = String(l).split('|'); return { name, adapter, x: +x, y: +y, w: +w, h: +h, bpp: +bpp, hz: +hz, saved: +saved, rates: [...new Set(all.split(',').map(Number))].filter(n => n > 1).sort((a, b) => a - b) }; }); }
  async refresh() { const r = await this.ask('list'); if (r) this.list = this.parse(r); this.onChange(); return this.state(); }
  state() { return { list: this.list, pending: this.pending && { name: this.pending.name, hz: this.pending.hz, until: this.pending.until }, warm: Object.fromEntries(Object.entries(this.warm).map(([k, v]) => [k, { hz: v.hz, back: v.back, until: v.until }])), confirmed: [...this.confirmed] }; }
  async put(name, hz, keep) { const r = await this.ask('set', { name, hz, keep: !!keep }); return r === 0 || r === '0'; }
  async set(name, hz, minutes) {
    if (this.pending) await this.revert(); await this.refresh();
    const m = (this.list || []).find(x => x.name === name); if (!m) return { error: "That monitor isn't connected." }; if (!m.rates.includes(hz)) return { error: `This monitor doesn't support ${hz} Hz at its current resolution.` };
    const w = this.warm[name], back = w ? w.back : m.hz; if (w) { this.T.clear(w.timer); delete this.warm[name]; }
    if (!await this.put(name, hz)) { if (w) await this.put(name, back); await this.refresh(); return { error: `Windows didn't accept ${hz} Hz. Nothing was changed.` }; }
    if (minutes && this.confirmed.has(name + '@' + hz)) { this.warming(name, hz, back, minutes); await this.refresh(); return { ok: true }; }
    this.pending = { name, hz, back, minutes, until: this.T.now() + 15000, timer: this.T.set(() => this.revert(), 15000) }; await this.refresh(); return { ok: true };
  }
  warming(name, hz, back, minutes) { this.warm[name] = { hz, back, until: this.T.now() + minutes * 60000, timer: this.T.set(() => this.endWarm(name), minutes * 60000) }; }
  async keep() { const p = this.pending; if (!p) return this.state(); this.T.clear(p.timer); this.pending = null; this.confirmed.add(p.name + '@' + p.hz); if (p.minutes) this.warming(p.name, p.hz, p.back, p.minutes); else await this.put(p.name, p.hz, true); return this.refresh(); }
  async revert() { const p = this.pending; if (!p) return this.state(); this.T.clear(p.timer); this.pending = null; await this.put(p.name, p.back); return this.refresh(); }
  async endWarm(name) { const w = this.warm[name]; if (!w) return this.state(); this.T.clear(w.timer); delete this.warm[name]; await this.put(name, w.back); return this.refresh(); }
  async restore() { await this.revert(); for (const n of Object.keys(this.warm)) await this.endWarm(n); }
}
module.exports = Rates;
