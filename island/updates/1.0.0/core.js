// Shared logic: dates, quick entry, recurrence, .ics, search queries. No DOM, no Node APIs.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Core = make(); })(this, function () {
  const p2 = n => String(n).padStart(2, '0');
  const DAY = 86400000, MIN = 60000;
  const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const iso = d => `${ymd(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const parse = s => { const m = /^(\d+)-(\d+)-(\d+)(?:T(\d+):(\d+))?/.exec(s); return new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
  const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);
  const weekStart = d => addDays(midnight(d), -((d.getDay() + 6) % 7)); // Monday
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const opts = { h24: false };
  const hourLabel = h => opts.h24 ? p2(h) + ':00' : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  function fmtTime(d) { if (opts.h24) return p2(d.getHours()) + ':' + p2(d.getMinutes()); const h = d.getHours() % 12 || 12, m = d.getMinutes(); return `${h}${m ? ':' + p2(m) : ''} ${d.getHours() < 12 ? 'am' : 'pm'}`; }

  /* ---- quick entry: "physio shift Thu 2-6pm" ---- */
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DOWRE = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
  const MONRE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const to24 = (h, ap) => ap === 'pm' ? (h % 12) + 12 : ap === 'am' ? h % 12 : h;
  function parseQuick(text, now) {
    let s = ' ' + text.trim() + ' ', date = null, start = null, end = null, dur = null, repeat = null, m;
    const today = midnight(now);
    const take = re => { const r = re.exec(s); if (r) s = s.slice(0, r.index) + ' ' + s.slice(r.index + r[0].length); return r; };
    const nextDow = w => addDays(today, (w - today.getDay() + 7) % 7);
    const valid = (y, mo, d) => { const x = new Date(y, mo, d); return x.getMonth() === mo && x.getDate() === d ? x : null; };

    if (take(/\s(?:every\s?day|daily)(?=\s)/i)) repeat = { freq: 'daily', interval: 1 };
    else if (take(/\severy weekday(?=\s)/i)) repeat = { freq: 'weekly', interval: 1, byday: [1, 2, 3, 4, 5] };
    else if (take(/\s(?:every week|weekly)(?=\s)/i)) repeat = { freq: 'weekly', interval: 1 };
    else if (take(/\s(?:every month|monthly)(?=\s)/i)) repeat = { freq: 'monthly', interval: 1 };
    else if ((m = take(new RegExp('\\severy ' + DOWRE + '(?=\\s)', 'i')))) { repeat = { freq: 'weekly', interval: 1 }; date = nextDow(DOW.indexOf(m[1].slice(0, 3).toLowerCase())); }

    if ((m = take(/\sfor (\d+(?:\.\d+)?)\s?(m|mins?|minutes?|h|hrs?|hours?)(?=\s)/i))) dur = Math.round(m[1] * (/^h/i.test(m[2]) ? 60 : 1));
    if ((m = take(/\s(?:on )?(\d{4})-(\d\d?)-(\d\d?)(?=\s)/i))) date = valid(+m[1], m[2] - 1, +m[3]);
    else if ((m = take(new RegExp('\\s(?:on )?' + MONRE + '\\.? (\\d\\d?)(?:st|nd|rd|th)?(?=[\\s,])', 'i'))) || (m = take(new RegExp('\\s(?:on )?(\\d\\d?)(?:st|nd|rd|th)? ' + MONRE + '(?=[\\s,])', 'i')))) {
      const num = /^\d/.test(m[1]) ? 1 : 2, mo = MON.indexOf(m[3 - num].slice(0, 3).toLowerCase());
      date = valid(today.getFullYear(), mo, +m[num]);
      if (date && date < today) date = valid(today.getFullYear() + 1, mo, +m[num]);
    } else if (take(/\s(?:tomorrow|tmrw?)(?=\s)/i)) date = addDays(today, 1);
    else if (take(/\stoday(?=\s)/i)) date = today;
    else if ((m = take(/\sin (\d+) (day|week)s?(?=\s)/i))) date = addDays(today, m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1));
    else if (!date && (m = take(new RegExp('\\s(?:on )?(next )?' + DOWRE + '(?=[\\s,])', 'i')))) {
      date = nextDow(DOW.indexOf(m[2].slice(0, 3).toLowerCase()));
      if (m[1] && dayDiff(today, date) === 0) date = addDays(date, 7);
      else if (m[1] && date < addDays(weekStart(today), 7)) date = addDays(date, 7);
    }
    const T = '(\\d\\d?)(?::(\\d\\d))?\\s?(am|pm)?';
    m = new RegExp('\\s(from |at )?' + T + '\\s?(?:-|\u2013|to)\\s?' + T + '(?=[\\s,])', 'i').exec(s);
    if (m && (m[1] || m[3] || m[4] || m[6] || m[7]) && +m[2] < 24 && +m[5] < 25) {
      let a1 = (m[4] || '').toLowerCase(), a2 = (m[7] || '').toLowerCase();
      let h1 = +m[2], h2 = +m[5];
      if (!a1 && !a2 && h1 < 8 && h2 <= 12 && !/^0/.test(m[2])) a1 = a2 = 'pm';
      if (a2 && !a1 && h1 <= 12) a1 = (to24(h1, a2) * 60 + +(m[3] || 0)) < to24(h2, a2) * 60 + +(m[6] || 0) ? a2 : (a2 === 'pm' ? 'am' : 'pm');
      start = to24(h1, a1) * 60 + +(m[3] || 0); end = to24(h2, a2) * 60 + +(m[6] || 0);
      if (a1 && !a2 && end <= start) end += 720;
      if (end <= start) end += 1440;
      s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    } else if ((m = take(/\s(?:at )?(noon|midnight)(?=\s)/i))) start = m[1].toLowerCase() === 'noon' ? 720 : 0;
    else {
      m = /\s(?:at )?(\d\d?)(?::(\d\d))?\s?(am|pm)(?=[\s,])/i.exec(s) || /\s(?:at )?(\d\d?):(\d\d)(?=[\s,])/.exec(s) || /\sat (\d\d?)(?=[\s,])/i.exec(s);
      if (m && +m[1] < 24 && +(m[2] || 0) < 60) {
        let ap = (m[3] || '').toLowerCase(); if (!ap && !m[2] && +m[1] < 8) ap = 'pm';
        start = to24(+m[1], ap) * 60 + +(m[2] || 0);
        s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
      }
    }
    const title = s.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s(on|at|from)$/i, '');
    if (date == null && start == null) return { title, found: false, repeat };
    if (!date) date = start != null && today.getTime() + start * MIN < now.getTime() ? addDays(today, 1) : today;
    const at = min => iso(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, min));
    if (start == null) return { title, found: true, allDay: true, start: ymd(date), end: ymd(date), repeat };
    if (end == null) end = start + (dur || 60);
    return { title, found: true, allDay: false, start: at(start), end: at(end), repeat };
  }

  /* ---- recurrence. All-day events have an inclusive end date. ---- */
  function expand(events, from, to) {
    const out = [];
    for (const e of events) {
      const s = parse(e.start), n = parse(e.end), span = dayDiff(s, n), r = e.repeat;
      const push = d => {
        const a = new Date(d.getFullYear(), d.getMonth(), d.getDate(), s.getHours(), s.getMinutes());
        const b = new Date(d.getFullYear(), d.getMonth(), d.getDate() + span + (e.allDay ? 1 : 0), n.getHours(), n.getMinutes());
        if (a < to && b > from && !(e.exdates || []).includes(ymd(a))) out.push({ ev: e, start: a, end: b, allDay: !!e.allDay, day: ymd(a) });
      };
      if (!r) { push(s); continue; }
      const iv = r.interval || 1, wk0 = weekStart(s), s0 = midnight(s);
      const hit = d => {
        if (r.freq === 'daily') return dayDiff(s0, d) % iv === 0;
        if (r.freq === 'weekly') return (dayDiff(wk0, weekStart(d)) / 7) % iv === 0 && (r.byday && r.byday.length ? r.byday : [s.getDay()]).includes(d.getDay());
        const months = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth();
        return d.getDate() === s.getDate() && months % (r.freq === 'yearly' ? 12 * iv : iv) === 0;
      };
      const until = r.until ? parse(r.until) : null;
      let d = s0, count = 0;
      if (!r.count) { const early = addDays(midnight(from), -span - 1); if (early > d) d = early; }
      for (; d < to; d = addDays(d, 1)) {
        if (until && d > until) break;
        if (!hit(d)) continue;
        if (r.count && ++count > r.count) break;
        push(d);
      }
    }
    return out.sort((a, b) => a.start - b.start || b.end - a.end);
  }

  // Side-by-side columns for overlapping events.
  function layout(list) {
    const res = []; let group = [], edge = -1;
    const flush = () => { const cols = []; for (const x of group) { let c = cols.findIndex(e => e <= x.start); if (c < 0) c = cols.length; cols[c] = x.end; x.col = c; } group.forEach(x => { x.cols = cols.length; res.push(x); }); group = []; };
    for (const o of list.map(x => ({ ...x }))) { if (group.length && o.start >= edge) { flush(); edge = -1; } group.push(o); edge = Math.max(edge, o.end); }
    flush(); return res;
  }

  /* ---- .ics ---- */
  const unesc = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  function zoned(y, mo, d, h, mi, tz) { // wall time in tz -> local Date
    try {
      const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      const want = Date.UTC(y, mo, d, h, mi); let t = want;
      for (let i = 0; i < 2; i++) { const o = {}; f.formatToParts(new Date(t)).forEach(x => o[x.type] = +x.value); t += want - Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute); }
      return new Date(t);
    } catch { return new Date(y, mo, d, h, mi); } // unknown zone name: keep the wall time
  }
  function icsDate(v, params) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d*(Z)?)?/.exec(v); if (!m) return null;
    if (!m[4]) return { allDay: true, d: new Date(+m[1], m[2] - 1, +m[3]) };
    const a = [+m[1], m[2] - 1, +m[3], +m[4], +m[5]], tz = (/TZID="?([^";]+)"?/.exec(params) || [])[1];
    return { allDay: false, d: m[6] ? new Date(Date.UTC(...a)) : tz ? zoned(...a, tz) : new Date(...a) };
  }
  function parseIcs(text) {
    const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), events = [], overrides = []; let cur = null, skip = 0, simplified = 0;
    for (const l of lines) {
      if (l === 'BEGIN:VEVENT') { cur = { ex: [] }; skip = 0; continue; }
      if (!cur) continue;
      if (/^BEGIN:/.test(l)) { skip++; continue; }
      if (skip) { if (/^END:/.test(l)) skip--; continue; }
      if (l === 'END:VEVENT') {
        const c = cur; cur = null; if (!c.s || c.cancelled) { if (c.rid && c.uid) overrides.push([c.uid, ymd(c.rid.d)]); continue; }
        let end = c.e ? c.e.d : c.dur ? new Date(+c.s.d + c.dur) : c.s.allDay ? addDays(c.s.d, 1) : new Date(+c.s.d);
        if (c.s.allDay) { end = addDays(end, -1); if (end < c.s.d) end = c.s.d; }
        const f = c.s.allDay ? ymd : iso;
        const ev = { id: 'ics-' + (c.uid || uid()) + (c.rid ? '-' + ymd(c.rid.d) : ''), title: c.title || 'Untitled', start: f(c.s.d), end: f(end), allDay: c.s.allDay, cat: 'blue', remind: null, repeat: null, exdates: c.ex };
        if (c.rid) overrides.push([c.uid, ymd(c.rid.d)]);
        else if (c.rule) { ev.repeat = rule(c.rule); if (!ev.repeat) simplified++; }
        events.push(ev); continue;
      }
      const m = /^([A-Z-]+)((?:;(?:[^":;]|"[^"]*")*)*):(.*)$/.exec(l); if (!m) continue;
      const [, k, pr, v] = m;
      if (k === 'SUMMARY') cur.title = unesc(v); else if (k === 'UID') cur.uid = v;
      else if (k === 'DTSTART') cur.s = icsDate(v, pr); else if (k === 'DTEND') cur.e = icsDate(v, pr);
      else if (k === 'DURATION') { const x = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(v); if (x) cur.dur = ((+(x[1] || 0) * 7 + +(x[2] || 0)) * 1440 + +(x[3] || 0) * 60 + +(x[4] || 0)) * MIN; }
      else if (k === 'RRULE') cur.rule = v; else if (k === 'RECURRENCE-ID') cur.rid = icsDate(v, pr);
      else if (k === 'EXDATE') v.split(',').forEach(x => { const d = icsDate(x, pr); if (d) cur.ex.push(ymd(d.d)); });
      else if (k === 'STATUS' && v === 'CANCELLED') cur.cancelled = true;
    }
    for (const [u, d] of overrides) { const e = events.find(x => x.id === 'ics-' + u); if (e) e.exdates.push(d); }
    return { events, simplified };
  }
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function rule(s) {
    const o = Object.fromEntries(s.split(';').map(x => x.split('='))), freq = (o.FREQ || '').toLowerCase();
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq) || o.BYSETPOS || (o.BYDAY && freq !== 'weekly') || (o.BYMONTHDAY && !/^\d+$/.test(o.BYMONTHDAY)) || (o.BYMONTH && freq !== 'yearly')) return null;
    const r = { freq, interval: +(o.INTERVAL || 1) };
    if (o.BYDAY) r.byday = o.BYDAY.split(',').map(x => BY.indexOf(x)).filter(x => x >= 0);
    if (o.COUNT) r.count = +o.COUNT; if (o.UNTIL) r.until = ymd(icsDate(o.UNTIL, '').d);
    return r;
  }
  function toIcs(events) {
    const c = s => s.replace(/[-:]/g, ''), esc = s => s.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daybar//EN'];
    for (const e of events) {
      const D = e.allDay ? ';VALUE=DATE:' : ':', f = s => e.allDay ? c(s.slice(0, 10)) : c(s) + '00';
      L.push('BEGIN:VEVENT', 'UID:' + e.id.replace(/^ics-/, ''), 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART' + D + f(e.start), 'DTEND' + D + f(e.allDay ? ymd(addDays(parse(e.end), 1)) : e.end), 'SUMMARY:' + esc(e.title));
      const r = e.repeat;
      if (r) L.push('RRULE:FREQ=' + r.freq.toUpperCase() + ';INTERVAL=' + (r.interval || 1) + (r.byday ? ';BYDAY=' + r.byday.map(x => BY[x]).join(',') : '') + (r.count ? ';COUNT=' + r.count : '') + (r.until ? ';UNTIL=' + c(r.until) + (e.allDay ? '' : 'T235959') : ''));
      (e.exdates || []).forEach(x => L.push('EXDATE' + D + (e.allDay ? c(x) : c(x) + 'T' + c(e.start.slice(11)) + '00')));
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.map(l => l.replace(/(.{60})(?=.)/gu, '$1\r\n ')).join('\r\n') + '\r\n';
  }

  /* ---- file search ---- */
  const EXT = new Set('pdf doc docx xls xlsx csv ppt pptx txt md rtf jpg jpeg png gif webp svg heic mp4 mov mkv mp3 wav m4a zip rar 7z html css js ts py ipynb json exe msi psd ai epub'.split(' '));
  function parseSearch(q, now) {
    const t = midnight(now), r = { words: [], exts: [], in: null, after: null, before: null };
    q = q.toLowerCase().replace(/\b(today|yesterday|this week|last week|this month)\b/, m => {
      const w = weekStart(now);
      if (m === 'today') r.after = +t; else if (m === 'yesterday') { r.after = +addDays(t, -1); r.before = +t; }
      else if (m === 'this week') r.after = +w; else if (m === 'last week') { r.after = +addDays(w, -7); r.before = +w; }
      else r.after = +new Date(t.getFullYear(), t.getMonth(), 1);
      return ' ';
    });
    for (const w of q.split(/\s+/).filter(Boolean)) {
      if (w.startsWith('in:')) { if (w.length > 3) r.in = w.slice(3); }
      else if (/^\.[a-z0-9]+$/.test(w)) r.exts.push(w.slice(1));
      else if (EXT.has(w)) r.exts.push(w); else r.words.push(w);
    }
    return r;
  }
  // Higher is better; -1 is no match. `name` and `dir` are lower case.
  function score(name, dir, q, opened, now) {
    if (q.in && !dir.includes(q.in)) return -1;
    const dot = name.lastIndexOf('.'), ext = dot > 0 ? name.slice(dot + 1) : '';
    if (q.exts.length && !q.exts.includes(ext)) return -1;
    let s = 0;
    for (const w of q.words) {
      const i = name.indexOf(w); if (i < 0) return -1;
      s += i === 0 ? 30 : /[a-z0-9]/.test(name[i - 1]) ? 8 : 20;
    }
    s += Math.max(0, 12 - name.length / 6);
    if (ext === 'lnk') s += 14; // installed apps
    if (opened) s += Math.min(20, opened.n * 4) + Math.max(0, 20 - (now - opened.t) / DAY);
    return s;
  }
  /* ---- colours: a full readable palette from one background and one accent ---- */
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = a => '#' + a.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const W = '#ffffff', K = '#000000', isHex = x => /^#[0-9a-f]{6}$/i.test(x);
  function theme(base, accent) {
    if (!isHex(base)) base = '#12322f'; if (!isHex(accent)) accent = '#f5b83d';
    const dark = lum(base) < .2, far = dark ? W : K, near = dark ? K : W; let pine, moss, lichen, mist;
    for (let i = 0; i < 40; i++, base = mix(base, near, .1)) { // mid-tones move until text is readable on every surface
      pine = base; moss = mix(base, far, .07); lichen = mix(base, far, dark ? .2 : .16); mist = mix(far, base, .08);
      if (contrast(mist, lichen) >= 5.5) break;
    }
    const until = (c, min) => { for (let i = 0; i < 40 && Math.min(contrast(c, pine), contrast(c, moss), contrast(c, lichen)) < min; i++) c = mix(c, mist, .1); return c; };
    return { dark, pine, moss, lichen, mist, fog: until(mix(mist, pine, .35), 4.5), lamp: accent, lamptext: until(accent, 4.5), onlamp: contrast(K, accent) >= contrast(W, accent) ? '#1a1a1a' : W };
  }
  // Arithmetic for the launcher: + - * / ^ % and brackets. Returns null unless it's a sum.
  function calc(src) {
    const s = src.replace(/,/g, '').replace(/[\u00d7x]/gi, '*').replace(/\u00f7/g, '/').replace(/\s+/g, ''); if (/^\d+(-\d+){2,}$/.test(s) || !/^[-+*/^%().\d]+$/.test(s) || !/\d[)%]*[-+*/^]|\d%/.test(s)) return null; let i = 0;
    const num = () => { if (s[i] === '-') { i++; return -pow(); } if (s[i] === '+') { i++; return pow(); } if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') throw 0; return v; } const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0]; };
    const post = () => { let v = num(); while (s[i] === '%') { i++; v /= 100; } return v; }, pow = () => { const v = post(); if (s[i] === '^') { i++; return v ** pow(); } return v; };
    const mul = () => { let v = pow(); while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * pow() : v / pow(); return v; }, sum = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + mul() : v - mul(); return v; };
    try { const v = sum(); return i === s.length && Number.isFinite(v) ? +v.toPrecision(12) : null; } catch { return null; }
  }
  return { opts, hourLabel, calc, mix, theme, contrast, ymd, iso, parse, addDays, midnight, dayDiff, weekStart, uid, fmtTime, parseQuick, expand, layout, parseIcs, toIcs, parseSearch, score, DAY, MIN, p2 };
});
