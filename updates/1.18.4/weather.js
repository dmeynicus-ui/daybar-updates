// Forecasts from Open-Meteo: free for personal use, no account. Data is CC BY 4.0, so the pane credits it.
// Warnings come straight from the services that issue them: Environment Canada and the US National Weather Service. The Weather
// Network passes on Environment Canada's warnings, but its terms don't let other software collect them from its site.
const API = 'https://api.open-meteo.com/v1/forecast', GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const CANADA = 'https://api.weather.gc.ca/collections/weather-alerts/items', USA = 'https://api.weather.gov/alerts/active';
const num = x => Number.isFinite(x) ? x : null;
function shape(j) {
  const c = j.current || {}, h = j.hourly || {}, d = j.daily || {}, at = (o, k, i) => o[k] && o[k][i] != null ? o[k][i] : null; if (num(c.temperature_2m) == null || !(d.time || []).length) throw Error('shape');
  return { offset: num(j.utc_offset_seconds), now: { time: c.time, temp: c.temperature_2m, feels: num(c.apparent_temperature), code: c.weather_code, day: !!c.is_day, wind: num(c.wind_speed_10m), gust: num(c.wind_gusts_10m), dir: num(c.wind_direction_10m), humid: num(c.relative_humidity_2m) },
    hours: (h.time || []).slice(0, 24).map((t, i) => ({ time: t, temp: at(h, 'temperature_2m', i), rain: at(h, 'precipitation_probability', i), code: at(h, 'weather_code', i), day: !!at(h, 'is_day', i) })),
    days: d.time.map((t, i) => ({ date: t, code: at(d, 'weather_code', i), max: at(d, 'temperature_2m_max', i), min: at(d, 'temperature_2m_min', i), rain: at(d, 'precipitation_probability_max', i), mm: at(d, 'precipitation_sum', i), rise: at(d, 'sunrise', i), set: at(d, 'sunset', i), uv: at(d, 'uv_index_max', i) })) };
}
const keyOf = p => p.lat + ',' + p.lon, fine = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon);
// Your saved places. The first is home, the one the bar shows; versions before 1.18.4 only had that one.
function placesOf(s) { const l = [s && s.place, ...(s && Array.isArray(s.places) ? s.places : [])].filter(fine), seen = new Set(); return l.filter(p => !seen.has(keyOf(p)) && seen.add(keyOf(p))).slice(0, 10); }
const country = p => { const c = String(p.cc || '').toUpperCase(), r = String(p.region || ''); return c === 'CA' || (!c && /(^|, )Canada$/.test(r)) ? 'ca' : c === 'US' || (!c && /(^|, )United States$/.test(r)) ? 'us' : null; };
const ms = t => { const n = Date.parse(t); return Number.isFinite(n) ? n : null; }, RANK = { red: 0, orange: 1, yellow: 2 };
const tidy = l => { const seen = new Set(); return l.filter(a => a.name && !seen.has(a.name + a.text) && seen.add(a.name + a.text)).sort((a, b) => (RANK[a.level] ?? 3) - (RANK[b.level] ?? 3)).slice(0, 12); };
const cap = s => { s = String(s || '').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }, late = (...l) => l.some(x => x != null) ? Math.max(...l.filter(x => x != null)) : null;
// Environment Canada keeps a warning in the list for a while after it ends, marked "ended". Every other status is still in force.
function fromCanada(j) {
  if (!Array.isArray(j.features)) throw Error('shape');
  return tidy(j.features.map(f => f.properties || {}).filter(p => p.status_en !== 'ended').map(p => ({ name: cap(p.alert_name_en), level: p.risk_colour_en in RANK ? p.risk_colour_en : null, from: ms(p.validity_datetime), until: ms(p.event_end_datetime), gone: late(ms(p.event_end_datetime), ms(p.expiration_datetime)), area: p.feature_name_en || '', by: 'Environment Canada', text: String(p.alert_text_en || '').trim().slice(0, 6000) })));
}
function fromUSA(j) {
  if (!Array.isArray(j.features)) throw Error('shape'); const flow = s => String(s || '').replace(/([^\n])\n(?=[^\n*])/g, '$1 ').trim(); // their lines are cut at 70 letters
  return tidy(j.features.map(f => f.properties || {}).filter(p => p.status === 'Actual' && p.messageType !== 'Cancel').map(p => ({ name: cap(p.event), level: { Extreme: 'red', Severe: 'orange', Moderate: 'yellow' }[p.severity] || null, from: ms(p.onset || p.effective), until: ms(p.ends || p.expires), gone: late(ms(p.ends), ms(p.expires)), area: '', by: 'US National Weather Service', text: [flow(p.description), flow(p.instruction)].filter(Boolean).join('\n\n').slice(0, 6000) })));
}
class Weather {
  constructor({ fetch: f = fetch, onChange = () => {} } = {}) { Object.assign(this, { fetch: f, onChange, list: [], pane: false, bar: false }); }
  async get(base, q) { const r = await this.fetch(base + '?' + new URLSearchParams(q), { headers: { 'User-Agent': 'Daybar/1.5 (personal desktop app)' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status === 429 ? 'busy' : 'status'); return r.json(); }
  async find(name) { name = String(name || '').trim().slice(0, 80); if (name.length < 2) return { items: [] }; try { const j = await this.get(GEO, { name: name.split(',')[0].trim(), count: '10', language: 'en', format: 'json' }), want = name.toLowerCase().split(',').slice(1).map(x => x.trim()).filter(Boolean); const all = (j.results || []).map(p => ({ name: p.name, region: [p.admin1, p.country].filter((x, i, a) => x && x !== p.name && a.indexOf(x) === i).join(', '), lat: p.latitude, lon: p.longitude, cc: p.country_code || '' })), hit = all.filter(p => want.every(w => p.region.toLowerCase().includes(w))); return { items: hit.length ? hit : all }; } catch { return { error: "Can't look up places right now. Check your internet connection." }; } }
  // The bar only needs home's forecast. While the pane is open, every saved place is kept current, along with its warnings.
  set(places, pane, bar) {
    const was = this.list.map(r => keyOf(r.place)).join(), old = new Map(this.list.map(r => [keyOf(r.place), r]));
    this.list = places.map(place => Object.assign(old.get(keyOf(place)) || { data: null, at: null, error: null, due: 0, fails: 0, busy: false, warn: { items: [], at: null, error: false, due: 0, fails: 0, busy: false } }, { place }));
    this.pane = pane; this.bar = bar; if (was !== this.list.map(r => keyOf(r.place)).join()) this.onChange(); return this.tick();
  }
  tick(force) { const l = this.pane ? this.list : this.bar ? this.list.slice(0, 1) : []; return Promise.all(l.flatMap(r => [this.forecast(r, force), this.pane ? this.warnings(r, force) : null])); }
  // The refresh button. Anything checked in the last minute is left alone.
  refresh() { const old = x => !x.at || Date.now() - x.at > 60000; return Promise.all(this.list.flatMap(r => [old(r) ? this.forecast(r, true) : null, old(r.warn) ? this.warnings(r, true) : null])); }
  async forecast(r, force) {
    const now = Date.now(); if (r.busy || (!force && now < r.due)) return; r.busy = true; r.due = now + 15 * 60000;
    try { r.data = shape(await this.get(API, { latitude: r.place.lat, longitude: r.place.lon, timezone: 'auto', forecast_days: '7', forecast_hours: '24', current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m', hourly: 'temperature_2m,precipitation_probability,weather_code,is_day', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max' })); r.at = Date.now(); r.error = null; r.fails = 0; }
    catch (e) { r.fails++; r.error = e.message === 'busy' ? 'The weather service is busy.' : e.message === 'shape' ? "The weather service sent something Daybar can't read." : "The weather service can't be reached."; r.due = Date.now() + Math.min(15, 2 ** (r.fails - 1)) * 60000; }
    r.busy = false; if (this.list.includes(r)) this.onChange();
  }
  async warnings(r, force) {
    const v = r.warn, c = country(r.place), now = Date.now(), { lat, lon } = r.place; if (!c || v.busy || (!force && now < v.due)) return; v.busy = true; v.due = now + 5 * 60000;
    try { v.items = c === 'ca' ? fromCanada(await this.get(CANADA, { f: 'json', lang: 'en', skipGeometry: 'true', limit: '50', bbox: [lon - .01, lat - .01, lon + .01, lat + .01].map(x => x.toFixed(4)).join() })) : fromUSA(await this.get(USA, { point: `${+lat.toFixed(4)},${+lon.toFixed(4)}` })); v.at = Date.now(); v.error = false; v.fails = 0; }
    catch { v.fails++; v.error = true; v.due = Date.now() + Math.min(5, 2 ** (v.fails - 1)) * 60000; }
    v.busy = false; if (this.list.includes(r)) this.onChange();
  }
  state() {
    const now = Date.now(), l = this.list.map(r => ({ place: r.place, data: r.data, at: r.at, error: r.error, warn: { from: country(r.place), at: r.warn.at, error: r.warn.error, items: r.warn.items.filter(a => a.gone == null || a.gone > now) } })), { place = null, data = null, at = null, error = null } = l[0] || {};
    return { place, data, at, error, places: l };
  }
}
module.exports = { Weather, shape, placesOf, fromCanada, fromUSA };
