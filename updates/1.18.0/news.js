// Live headlines from public feeds: titles, links, and the feed's own short summary if it has one. Full articles open in the browser.
const SOURCES = {
  delta: { name: 'DeltaOne', url: 'https://t.me/s/WalterBloomberg', every: 30, kind: 'telegram', hosts: ['t.me'] },
  trump: { name: 'Trump posts', url: 'https://www.trumpstruth.org/feed?limit=30', every: 60, kind: 'rss', hosts: ['trumpstruth.org', 'truthsocial.com'] },
  bloomberg: { name: 'Bloomberg', url: 'https://www.bloomberg.com/feeds/markets/news.rss', every: 90, kind: 'rss', hosts: ['bloomberg.com'] },
  wsj: { name: 'WSJ', url: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain', every: 90, kind: 'rss', hosts: ['wsj.com', 'dowjones.io', 'marketwatch.com', 'barrons.com'] },
};
const hostOk = (u, hosts) => { try { const x = new URL(u); return x.protocol === 'https:' && hosts.some(h => x.hostname === h || x.hostname.endsWith('.' + h)); } catch { return false; } };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
const plain = s => decode(decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<br\s*\/?>|<\/p>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const cut = s => s.length > 400 ? s.slice(0, 397).trimEnd() + '\u2026' : s;
const long = (title, more) => title.length > 400 ? title.slice(0, 4000) : more && more !== title ? more.slice(0, 1200) : ''; // what opening a headline adds
function parseRss(xml, src) {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([b]) => {
    const tag = t => { const m = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i').exec(b); return m ? plain(m[1]) : ''; };
    let title = tag('title'); if (!title || /^\[?no title/i.test(title) || src === 'trump') title = tag('description') || title;
    const more = tag('description'), link = tag('link'), t = Date.parse(tag('pubDate') || tag('dc:date'));
    return { id: src + ':' + (tag('guid') || link || title), src, title: cut(title), link, t: Number.isFinite(t) ? t : null, more: long(title, more) };
  }).filter(x => x.title);
}
function parseTelegram(html, src) {
  return html.split(/(?=<div[^>]*class="tgme_widget_message_wrap)/).map(b => {
    const post = (/data-post="([\w/]+)"/.exec(b) || [])[1], text = (/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(b) || [])[1], t = Date.parse((/<time[^>]*datetime="([^"]+)"/.exec(b) || [])[1]);
    if (!post || !text) return null;
    const title = plain(text).replace(/\s*\(?@WalterBloomberg\)?\s*$/i, '').replace(/^\*+/, '');
    return title ? { id: src + ':' + post, src, title: cut(title), link: 'https://t.me/' + post, t: Number.isFinite(t) ? t : null, more: long(title, '') } : null;
  }).filter(Boolean);
}
class News {
  constructor({ fetch: f = fetch, onChange = () => {}, onNew = () => {} } = {}) { Object.assign(this, { fetch: f, onChange, onNew, items: [], known: new Set(), st: {}, on: new Set(), timer: null }); for (const k in SOURCES) this.st[k] = { due: 0, fails: 0, ok: null, error: null, tag: {}, primed: false }; }
  enable(keys) { this.on = new Set(keys.filter(k => SOURCES[k])); clearInterval(this.timer); this.timer = null; if (this.on.size) { this.timer = setInterval(() => this.tick(), 5000); this.timer.unref?.(); this.tick(); } }
  tick(now = Date.now()) { return Promise.all([...this.on].filter(k => this.st[k].due <= now && !this.st[k].busy).map(k => this.pull(k, now))); }
  async pull(k, now = Date.now()) {
    const s = SOURCES[k], st = this.st[k]; st.busy = true; st.due = now + s.every * 1000;
    try {
      const r = await this.fetch(s.url, { headers: { 'User-Agent': 'Daybar/1.2 (personal desktop widget)', Accept: 'application/rss+xml, text/html;q=0.8', ...st.tag }, signal: AbortSignal.timeout(15000) });
      if (r.url && !hostOk(r.url, s.hosts)) throw Error('sent us to a different site');
      if (r.status !== 304) {
        if (!r.ok) throw Error(r.status === 429 ? 'asked us to slow down' : r.status === 403 || r.status === 401 ? 'refused the request' : `returned error ${r.status}`);
        const body = await r.text(); if (body.length > 5e6) throw Error('sent too much data');
        const got = (s.kind === 'telegram' ? parseTelegram : parseRss)(body, k); if (!got.length) throw Error("sent a page Daybar can't read");
        st.tag = {}; const e = r.headers.get('etag'), l = r.headers.get('last-modified'); if (e) st.tag['If-None-Match'] = e; if (l) st.tag['If-Modified-Since'] = l;
        this.add(k, got, now);
      }
      st.fails = 0; st.error = null; st.ok = now;
    } catch (e) { st.fails++; st.error = /slow down|refused|error|different|read|too much/.test(e.message) ? e.message : "can't be reached"; st.due = now + Math.min(900, s.every * 2 ** st.fails) * 1000; }
    st.busy = false; this.onChange();
  }
  add(k, got, now) {
    const st = this.st[k], fresh = got.filter(x => !this.known.has(x.id)); fresh.forEach(x => { this.known.add(x.id); x.t = Math.min(x.t ?? now, now); x.isNew = st.primed; if (!hostOk(x.link, SOURCES[k].hosts)) x.link = ''; });
    this.items = [...fresh, ...this.items].sort((a, b) => b.t - a.t).slice(0, 200);
    if (st.primed && fresh.length) this.onNew(fresh); st.primed = true;
  }
  state() { return { items: this.items, sources: Object.entries(SOURCES).map(([id, s]) => ({ id, name: s.name, on: this.on.has(id), ok: this.st[id].ok, error: this.st[id].error })) }; }
}
const wants = (item, alerts) => { if (!alerts || !(alerts.src || []).includes(item.src)) return false; const w = words(alerts.words); return !w.length || matches(item.title, w); };
const words = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
const matches = (t, w) => w.some(x => new RegExp('(^|[^\\p{L}\\p{N}])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\p{N}])', 'iu').test(t));
module.exports = { News, SOURCES, parseRss, parseTelegram, hostOk, wants, linkOk: u => Object.values(SOURCES).some(s => hostOk(u, s.hosts)) };
