// Spotify sign-in (PKCE, no secret) and playlist control. The sign-in token is encrypted by Windows.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const PORT = 43217, REDIRECT = `http://127.0.0.1:${PORT}/callback`, SCOPE = 'playlist-read-private playlist-read-collaborative user-read-playback-state user-modify-playback-state';
const b64 = b => b.toString('base64url'), sleep = ms => new Promise(r => setTimeout(r, ms));
const uriOf = s => { const m = /(?:open\.spotify\.com\/(?:intl-\w+\/)?|spotify:)(playlist|album|artist|track)[/:]([A-Za-z0-9]{10,40})/.exec(s || ''); return m ? `spotify:${m[1]}:${m[2]}` : null; };
class Spotify {
  constructor({ dir, crypt, open, fetch: f = fetch, onChange = () => {}, wait = sleep, port = PORT, wake = () => open('spotify:') }) { Object.assign(this, { file: path.join(dir, 'spotify.json'), listFile: path.join(dir, 'spotify-lists.json'), coverDir: path.join(dir, 'spotify-covers'), saved: null, gen: 0, crypt, open, fetch: f, onChange, wait, port, wake, token: null, clientId: '', lists: null, covers: new Map(), busy: false, server: null }); this.load(); }
  load() { try { const o = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.clientId = o.clientId || ''; if (o.token && this.crypt.isEncryptionAvailable()) this.token = JSON.parse(this.crypt.decryptString(Buffer.from(o.token, 'base64'))); } catch {} try { const o = JSON.parse(fs.readFileSync(this.listFile, 'utf8')); if (o.clientId === this.clientId && Array.isArray(o.lists)) this.saved = o.lists; } catch {} }
  // Forgets the playlists and covers kept on this PC. Raising gen stops a download already under way from saving them again.
  clear() { this.gen++; this.lists = this.saved = null; this.covers.clear(); for (const p of [this.listFile, this.coverDir]) try { fs.rmSync(p, { recursive: true, force: true }); } catch {} }
  store() { const token = this.token && this.crypt.isEncryptionAvailable() ? this.crypt.encryptString(JSON.stringify(this.token)).toString('base64') : null; fs.writeFileSync(this.file, JSON.stringify({ clientId: this.clientId, token })); }
  status() { return { connected: !!this.token, clientId: this.clientId, busy: this.busy, redirect: REDIRECT }; }
  disconnect() { this.token = null; this.clear(); this.store(); this.onChange(); }
  cancel() { if (this.stop) this.stop({ error: 'Sign-in cancelled.' }); }
  async connect(clientId) {
    clientId = String(clientId || '').trim(); if (!/^[0-9a-f]{32}$/i.test(clientId)) return { error: "That doesn't look like a Client ID. It's 32 letters and numbers." };
    if (this.busy) this.cancel();
    this.clientId = clientId; this.busy = true; this.onChange();
    const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(16));
    const got = await new Promise(res => {
      const done = v => { clearTimeout(t); this.stop = null; if (this.server) { this.server.close(); this.server = null; } res(v); }, t = setTimeout(() => done({ error: 'Sign-in timed out. Try again.' }), 180000); this.stop = done;
      this.server = http.createServer((q, r) => {
        const u = new URL(q.url, REDIRECT); if (u.pathname !== '/callback') { r.writeHead(404).end(); return; }
        const ok = u.searchParams.get('state') === state, code = u.searchParams.get('code');
        r.writeHead(ok && code ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(`<!doctype html><title>Daybar</title><p style="font:18px sans-serif;margin:3em">${ok && code ? 'Spotify is connected. You can close this tab.' : "Spotify didn't connect. Close this tab and try again in Daybar."}`);
        if (ok) done(code ? { code } : { error: 'Spotify access was declined.' });
      });
      this.server.on('error', () => done({ error: `Another app is using port ${this.port}. Close it and try again.` }));
      this.server.listen(this.port, '127.0.0.1', () => this.open('https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPE, state, code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()) })));
    });
    let out = got; if (got.code) out = await this.grant({ grant_type: 'authorization_code', code: got.code, redirect_uri: REDIRECT, code_verifier: verifier });
    this.busy = false; this.clear(); this.store(); this.onChange(); return out;
  }
  async grant(body) {
    try {
      const r = await this.fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: this.clientId, ...body }), signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 400 || r.status === 401) this.token = null; return { error: 'Spotify refused the sign-in. Check the Client ID and redirect address, then try again.' }; }
      this.token = { access: j.access_token, refresh: j.refresh_token || (this.token && this.token.refresh), exp: Date.now() + (j.expires_in - 60) * 1000 }; return { ok: true };
    } catch { return { error: "Spotify can't be reached. Check your internet connection." }; }
  }
  async call(method, p, body, again) {
    if (!this.token) return { status: 401 };
    if (Date.now() > this.token.exp) { this.renew ||= this.grant({ grant_type: 'refresh_token', refresh_token: this.token.refresh }).finally(() => { this.renew = null; this.store(); }); await this.renew; if (!this.token) { this.onChange(); return { status: 401 }; } }
    try {
      const r = await this.fetch('https://api.spotify.com/v1' + p, { method, headers: { Authorization: 'Bearer ' + this.token.access, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
      if (r.status === 401 && !again) { this.token.exp = 0; return this.call(method, p, body, true); }
      const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, ok: r.ok, j, reason: j && j.error && j.error.reason };
    } catch { return { status: 0 }; }
  }
  explain(r) { return r.status === 401 ? 'Your Spotify sign-in has expired. Connect again.' : r.status === 403 ? 'Spotify refused. Playing needs Premium, and your account must be added to your Spotify developer app.' : r.status === 429 ? 'Spotify is limiting requests. Wait a minute and try again.' : r.status === 0 ? "Spotify can't be reached. Check your internet connection." : `Spotify returned error ${r.status}. Try again.`; }
  async playlists(force) {
    if (this.lists && !force) return { items: this.lists };
    if (this.saved && this.token && !force) return { items: this.saved, saved: true }; // from last time; the pane shows these, then asks again with force
    const out = [], gen = this.gen;
    for (let o = 0; o < 500; o += 50) { const r = await this.call('GET', `/me/playlists?limit=50&offset=${o}`); if (!r.ok) return { error: this.explain(r) }; out.push(...(r.j.items || []).filter(Boolean)); if (!r.j.next) break; }
    if (gen !== this.gen) return { error: 'Spotify was disconnected.' };
    this.lists = out.map(p => ({ uri: p.uri, name: p.name, by: (p.owner && p.owner.display_name) || '', count: ((p.items || p.tracks || {}).total) ?? null, art: (([...(p.images || [])].sort((a, b) => (a.width || 300) - (b.width || 300)).find(i => (i.width || 300) >= 150) || (p.images || [])[0]) || {}).url || null }));
    this.saved = this.lists; await this.keep(this.listFile, JSON.stringify({ clientId: this.clientId, lists: this.lists }), gen); this.tidy(); return { items: this.lists };
  }
  async keep(f, data, gen) { const t = f + '.tmp'; try { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(t, data); if (gen === this.gen) await fs.promises.rename(t, f); else await fs.promises.rm(t, { force: true }); } catch {} }
  coverFile(url) { return path.join(this.coverDir, crypto.createHash('sha1').update(url).digest('hex')); }
  // Drops saved covers that no playlist uses any more.
  async tidy() { const use = new Set((this.lists || []).filter(x => x.art).map(x => path.basename(this.coverFile(x.art)))); try { for (const n of await fs.promises.readdir(this.coverDir)) if (!use.has(n.replace(/\.tmp$/, ''))) await fs.promises.rm(path.join(this.coverDir, n), { force: true }); } catch {} }
  // One page of a playlist's songs. `at` is the song's place in the playlist, which is what playing from it needs.
  async tracks(uri, from = 0) {
    const m = /^spotify:playlist:([A-Za-z0-9]{10,40})$/.exec(uri || ''); if (!m) return { error: "That isn't a playlist." }; from = Math.max(0, Math.floor(+from) || 0);
    const r = await this.call('GET', `/playlists/${m[1]}/items?limit=100&offset=${from}`);
    if (!r.ok) return { error: r.status === 404 || r.status === 403 ? "Spotify doesn't share this playlist's songs with other apps. That's usual for playlists Spotify makes itself. You can still play it." : this.explain(r) };
    const l = (r.j && r.j.items) || [];
    return { items: l.map((x, i) => { const t = x && (x.item || x.track); return t && t.name ? { at: from + i, uri: t.uri, name: t.name, by: (t.artists || []).map(a => a.name).filter(Boolean).join(', ') || (t.show && t.show.name) || '', ms: t.duration_ms || 0, local: !!(x.is_local || t.is_local) } : null; }).filter(Boolean), total: r.j.total || 0, next: r.j.next && l.length ? from + l.length : null };
  }
  async cover(url) {
    let u; try { u = new URL(url); } catch { return null; } if (u.protocol !== 'https:' || !/(^|\.)(scdn\.co|spotifycdn\.com)$/.test(u.hostname)) return null;
    if (!this.covers.has(url)) { const p = this.getCover(url); this.covers.set(url, p); p.then(v => { if (!v && this.covers.get(url) === p) this.covers.delete(url); }); } // a failed download can be tried again
    return this.covers.get(url);
  }
  async getCover(url) {
    const f = this.coverFile(url), gen = this.gen; let b = null; try { b = await fs.promises.readFile(f); } catch {}
    if (!b || !b.length) { try { const r = await this.fetch(url, { signal: AbortSignal.timeout(15000) }); b = Buffer.from(await r.arrayBuffer()); if (!r.ok || !b.length || b.length >= 2e6) return null; } catch { return null; } await this.keep(f, b, gen); }
    return `data:${b[0] === 0x89 ? 'image/png' : 'image/jpeg'};base64,${b.toString('base64')}`;
  }
  async device() { const r = await this.call('GET', '/me/player/devices'); const d = ((r.j && r.j.devices) || []).filter(x => !x.is_restricted); return (d.find(x => x.is_active) || d.find(x => x.type === 'Computer') || d[0] || {}).id; }
  async play(uri, shuffle, at) {
    uri = uriOf(uri); if (!uri) return { error: "That isn't a Spotify link." };
    if (!this.token) { this.open(uri); return { opened: true }; }
    let id = await this.device();
    if (!id) { this.wake(); for (let i = 0; i < 8 && !id; i++) { await this.wait(1500); id = await this.device(); } }
    if (!id) return { error: 'Open Spotify on this PC, then try again.' };
    if (shuffle != null) await this.call('PUT', `/me/player/shuffle?state=${!!shuffle}&device_id=${id}`);
    const r = await this.call('PUT', `/me/player/play?device_id=${id}`, uri.startsWith('spotify:track') ? { uris: [uri] } : { context_uri: uri, ...(Number.isInteger(at) && at >= 0 ? { offset: { position: at } } : {}) });
    return r.ok ? { ok: true } : { error: this.explain(r) };
  }
}
// Starts Spotify, or any app, out of the way. Spotify is asked to start minimized, and since apps don't always listen, the new
// window is minimized once too. A window that was already open, or that you bring back, is left alone.
const isSpot = l => { const [h, min, , id, exe] = String(l).split('|'); return /(^|\\)spotify\.exe$/i.test(exe) || /^spotifyab\.spotifymusic_/i.test(id) ? { h, min: min === '1' } : null; };
async function startQuietly({ ask, launch, wait = sleep, is = isSpot }) {
  const list = async () => { const r = await ask('windows', {}); return r ? [].concat(r.windows || []).map(is).filter(Boolean) : []; };
  const seen = new Set((await list()).map(w => w.h)); launch(); let left = 40;
  while (left-- > 0) { await wait(300); for (const w of await list()) if (!seen.has(w.h)) { seen.add(w.h); left = Math.min(left, 10); if (!w.min) await ask('show', { h: w.h, how: 'min' }); } }
}
module.exports = { Spotify, uriOf, REDIRECT, startQuietly };
