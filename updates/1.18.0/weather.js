// Forecasts from Open-Meteo: free for personal use, no account. Data is CC BY 4.0, so the pane credits it.
const API = 'https://api.open-meteo.com/v1/forecast', GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const num = x => Number.isFinite(x) ? x : null;
function shape(j) {
  const c = j.current || {}, h = j.hourly || {}, d = j.daily || {}, at = (o, k, i) => o[k] && o[k][i] != null ? o[k][i] : null; if (num(c.temperature_2m) == null || !(d.time || []).length) throw Error('shape');
  return { now: { time: c.time, temp: c.temperature_2m, feels: num(c.apparent_temperature), code: c.weather_code, day: !!c.is_day, wind: num(c.wind_speed_10m), gust: num(c.wind_gusts_10m), dir: num(c.wind_direction_10m), humid: num(c.relative_humidity_2m) },
    hours: (h.time || []).slice(0, 24).map((t, i) => ({ time: t, temp: at(h, 'temperature_2m', i), rain: at(h, 'precipitation_probability', i), code: at(h, 'weather_code', i), day: !!at(h, 'is_day', i) })),
    days: d.time.map((t, i) => ({ date: t, code: at(d, 'weather_code', i), max: at(d, 'temperature_2m_max', i), min: at(d, 'temperature_2m_min', i), rain: at(d, 'precipitation_probability_max', i), mm: at(d, 'precipitation_sum', i), rise: at(d, 'sunrise', i), set: at(d, 'sunset', i), uv: at(d, 'uv_index_max', i) })) };
}
class Weather {
  constructor({ fetch: f = fetch, onChange = () => {} } = {}) { Object.assign(this, { fetch: f, onChange, place: null, data: null, at: null, error: null, on: false, due: 0, fails: 0, seq: 0 }); }
  async get(base, q) { const r = await this.fetch(base + '?' + new URLSearchParams(q), { headers: { 'User-Agent': 'Daybar/1.5 (personal desktop app)' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status === 429 ? 'busy' : 'status'); return r.json(); }
  async find(name) { name = String(name || '').trim().slice(0, 80); if (name.length < 2) return { items: [] }; try { const j = await this.get(GEO, { name: name.split(',')[0].trim(), count: '10', language: 'en', format: 'json' }), want = name.toLowerCase().split(',').slice(1).map(x => x.trim()).filter(Boolean); const all = (j.results || []).map(p => ({ name: p.name, region: [p.admin1, p.country].filter((x, i, a) => x && x !== p.name && a.indexOf(x) === i).join(', '), lat: p.latitude, lon: p.longitude })), hit = all.filter(p => want.every(w => p.region.toLowerCase().includes(w))); return { items: hit.length ? hit : all }; } catch { return { error: "Can't look up places right now. Check your internet connection." }; } }
  set(place, on) { const ok = place && Number.isFinite(place.lat) && Number.isFinite(place.lon) ? place : null, k = p => p && p.lat + ',' + p.lon; if (k(ok) !== k(this.place)) { this.place = ok; this.data = this.at = this.error = null; this.due = 0; this.fails = 0; this.seq++; this.onChange(); } this.on = on; return this.tick(); }
  async tick(force) {
    const now = Date.now(); if (!this.on || !this.place || (this.busy === this.seq && this.busy) || (!force && now < this.due)) return; const id = this.busy = this.seq; this.due = now + 15 * 60000;
    try { const j = await this.get(API, { latitude: this.place.lat, longitude: this.place.lon, timezone: 'auto', forecast_days: '7', forecast_hours: '24', current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m', hourly: 'temperature_2m,precipitation_probability,weather_code,is_day', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max' }), d = shape(j); if (id === this.seq) { this.data = d; this.at = Date.now(); this.error = null; this.fails = 0; } }
    catch (e) { if (id === this.seq) { this.fails++; this.error = e.message === 'busy' ? 'The weather service is busy.' : e.message === 'shape' ? "The weather service sent something Daybar can't read." : "The weather service can't be reached."; this.due = Date.now() + Math.min(15, 2 ** (this.fails - 1)) * 60000; } }
    this.busy = null; this.onChange(); if (id !== this.seq) return this.tick();
  }
  state() { return { place: this.place, data: this.data, at: this.at, error: this.error }; }
}
module.exports = { Weather, shape };
