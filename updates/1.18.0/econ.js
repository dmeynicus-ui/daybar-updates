// The economic calendar: this week's events with Forex Factory's own impact ratings, from its free weekly export.
// The export changes at most once an hour and turns away anyone who asks more often, so a copy is kept on disk.
const URL_ = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json', HOUR = 36e5;
const LEVELS = ['High', 'Medium', 'Low', 'Holiday'], str = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
function parse(j) {
  if (!Array.isArray(j)) throw Error('shape'); const seen = new Set(), out = [];
  for (const x of j) {
    const t = Date.parse(x && x.date), title = str(x && x.title, 160), country = str(x && x.country, 6), level = LEVELS.find(l => l.toLowerCase() === str(x && x.impact, 20).toLowerCase()) || 'Low'; if (!Number.isFinite(t) || !title || !/^[A-Za-z]{2,4}$/.test(country)) continue;
    const id = [t, country, title].join('|'); if (seen.has(id)) continue; seen.add(id); out.push({ id, t, day: String(x.date).slice(0, 10), title, country: country.toUpperCase(), level, forecast: str(x.forecast, 24), previous: str(x.previous, 24) });
  }
  if (j.length && !out.length) throw Error('shape'); return out.sort((a, b) => a.t - b.t || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.country.localeCompare(b.country));
}
// High-impact events about to happen in the chosen countries, once each.
function due(items, s, now, told) {
  const min = +(s && s.remind) || 0; if (!min) return []; const off = (s.off || []); const hit = items.filter(x => x.level === 'High' && !off.includes(x.country) && x.t > now && x.t - now <= min * 60000 && !told.has(x.id)); hit.forEach(x => told.add(x.id)); return hit;
}
class Econ {
  constructor({ fetch: f = fetch, onChange = () => {}, load = () => null, keep = () => {} } = {}) {
    Object.assign(this, { fetch: f, onChange, keep, items: [], at: null, error: null, on: false, due: 0, fails: 0, asked: 0, busy: false });
    try { const c = load(); if (c && Array.isArray(c.items) && Number.isFinite(c.at) && c.at <= Date.now() && Date.now() - c.at < 7 * 24 * HOUR && c.items.every(x => x && Number.isFinite(x.t) && LEVELS.includes(x.level) && typeof x.title === 'string' && typeof x.country === 'string')) { this.items = c.items; this.at = c.at; this.due = c.at + HOUR; } } catch {}
  }
  set(on) { this.on = !!on; return this.tick(); }
  // `force` is the refresh button. Even then, ten minutes have to pass.
  async tick(force, now = Date.now()) {
    if (this.busy || (!force && (!this.on || now < this.due)) || (force && now - this.asked < 6e5)) return false; this.busy = true; this.asked = now; this.due = now + HOUR;
    try {
      const r = await this.fetch(URL_, { headers: { 'User-Agent': 'Daybar/1.15 (personal desktop widget)', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) }); if (r.status === 429) throw Error('busy'); if (!r.ok) throw Error('status');
      const body = await r.text(); if (body.length > 2e6) throw Error('shape'); if (/^\s*</.test(body)) throw Error('busy'); let j; try { j = JSON.parse(body); } catch { throw Error('shape'); }
      this.items = parse(j); this.at = now; this.error = null; this.fails = 0; try { this.keep({ at: now, items: this.items }); } catch {}
    } catch (e) { this.fails++; this.error = e.message === 'busy' ? 'Forex Factory asked Daybar to wait before checking again.' : e.message === 'shape' ? "Forex Factory sent something Daybar can't read." : "Forex Factory can't be reached."; this.due = now + Math.min(60, 10 * this.fails) * 60000; }
    this.busy = false; this.onChange(); return true;
  }
  state() { return { items: this.items, at: this.at, error: this.error }; }
}
const eventLink = u => /^https:\/\/www\.forexfactory\.com\/calendar(\?day=[a-z]{3}\d{1,2}\.\d{4})?$/.test(u);
module.exports = { Econ, parse, due, eventLink };
