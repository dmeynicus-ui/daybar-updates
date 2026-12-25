// Keeps the Quick settings and Notifications panes current. Readings live only in memory.
const line = l => { const [def, muted, vol, id, ...n] = String(l).split('|'); return { id, name: n.join('|'), def: def === '1', muted: muted === '1', vol: +vol }; };
function parseQuick(r, old) {
  const arr = x => [].concat(x || []), mix = new Map(); for (const m of arr(r.mixer)) { const o = mix.get(m.name); if (o) { o.pids.push(m.pid); o.vol = Math.max(o.vol, m.vol); o.muted = o.muted && m.muted; } else mix.set(m.name, { name: m.name, pids: [m.pid], vol: m.vol, muted: m.muted }); }
  return { out: arr(r.out).map(line), inp: arr(r.inp).map(line), mixer: [...mix.values()], power: r.power || null, wifi: r.wifi || null, bluetooth: r.bluetooth || null, net: r.net || null, wireless: !!r.wireless, bars: r.bars ?? null, hotspot: r.hotspot || null, battery: r.battery ?? null, charging: !!r.charging,
    night: r.night ?? null, dark: r.dark ?? null, project: r.project || 0, sticky: r.sticky ?? null, motion: r.motion ?? null, off: r.off ?? -1, sleep: r.sleep ?? -1,
    bright: r.bright ? arr(r.bright).map(l => { const [x, y, v] = String(l).split('|').map(Number); return { x, y, v }; }) : (old && old.bright) || [], panel: 'panel' in r ? r.panel : old ? old.panel : null };
}
const PHONE = /yourphone|phone\s?link/i;
const parseNotices = r => ({ access: r.access, items: [].concat(r.items || []).filter(n => n.aumid !== 'daybar.desktop').map(n => ({ id: String(n.id), app: n.app || 'Windows', aumid: n.aumid || '', t: +n.t || 0, text: [].concat(n.text || []).map(String), phone: PHONE.test(n.aumid + ' ' + n.app) })).sort((a, b) => b.t - a.t) });
class Quick {
  constructor(ask, on) { Object.assign(this, { ask, on, q: null, n: null, full: '', want: {}, slowAt: 0, queue: new Map(), busy: false, failed: 0 }); }
  // want: { quick, notices, full } says which readings are needed right now
  use(want) { const was = this.want; this.want = want; if (want.quick && !was.quick) this.slowAt = 0; if (!want.quick) this.q = null; if (!want.notices) this.n = null; if (!want.full && this.full) { this.full = ''; this.on('full', ''); } }
  async tick(now = Date.now()) {
    if (this.busy) return; this.busy = true;
    try {
      if (this.want.full) { const f = await this.ask('full'); if (f != null && f !== this.full && this.want.full) { this.full = f; this.on('full', f); } }
      if (this.want.quick && !this.queue.size) { const slow = now - this.slowAt > 60000, r = await this.ask('quick', { slow }, 12000); if (slow && r) this.slowAt = now; if (!this.queue.size && this.want.quick) { this.failed = r ? 0 : this.failed + 1; if (r) this.q = parseQuick(r, this.q); this.on('quick', this.state()); } }
      if (this.want.notices) { const r = await this.ask('notices', {}, 10000); if (this.want.notices) { const n = r ? parseNotices(r) : { access: 'Unavailable', items: [] }; if (JSON.stringify(n) !== JSON.stringify(this.n)) { this.n = n; this.on('notices', n); } } }
    } finally { this.busy = false; }
  }
  // Sliders send many values; only the latest of each kind is worth applying.
  set(o) { const key = [o.what, o.flow, o.x, o.y, (o.pids || []).join()].join(':'); return new Promise(done => { const old = this.queue.get(key); if (old) old.done(true); this.queue.set(key, { o, done }); this.drain(); }); }
  async drain() { if (this.draining) return; this.draining = true; while (this.queue.size) { const [k, x] = this.queue.entries().next().value; this.queue.delete(k); if (['bright', 'panel'].includes(x.o.what)) this.slowAt = 0; x.done(await this.ask('setq', x.o, 15000) === true); } this.draining = false; }
  // Saved Wi-Fi networks or paired Bluetooth devices, read only when their list is open.
  async near(kind) { const r = await this.ask('near', { kind }, 15000); return r ? [].concat(r).filter(x => x && x.name).map(x => ({ name: String(x.name), on: !!x.on, can: !!x.can })) : null; }
  async dismiss(ids) { await this.ask('dismiss', ids ? { ids } : { all: true }); this.n = null; return this.tick(); }
  state() { return { data: this.q, failed: this.failed > 2 }; }
}
module.exports = { Quick, parseQuick, parseNotices };
