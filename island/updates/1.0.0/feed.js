// Looks for new versions in Daybar's GitHub repository, about once a day. It only reads public files there; nothing is sent.
// Each release is signed. Whoever changes the repository without the signing key can't get anything into Daybar.
const crypto = require('crypto'), U = require('./update.js');
const BASE = 'https://raw.githubusercontent.com/dmeynicus-ui/daybar-updates/main/island/', DAY = 864e5, HOUR = 36e5;
const KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAhW0k7AOnHJ3yV0gVxKmA6YfQszFMZqTCQqvkKro6qq0=
-----END PUBLIC KEY-----`;
// Everything that matters is under the signature, so no part of a release can be swapped for another's.
const signed = r => Buffer.from(JSON.stringify(['Daybar release', r.version, r.shell, r.notes, r.files.map(f => [f.name, f.sha, f.parts])]));
const genuine = (r, key = KEY) => { try { return crypto.verify(null, signed(r), key, Buffer.from(String(r.sig), 'base64')); } catch { return false; } };
function release(j, key) {
  if (!j || typeof j !== 'object' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(j.version) || !Number.isInteger(j.shell) || !Array.isArray(j.notes) || j.notes.length > 12 || !j.notes.every(x => typeof x === 'string' && x.length <= 300) || !Array.isArray(j.files) || !j.files.length || j.files.length > 200 || !j.files.every(f => f && typeof f.name === 'string' && /^[0-9a-f]{64}$/.test(f.sha) && Array.isArray(f.parts) && f.parts.length > 0 && f.parts.length < 50 && f.parts.every(p => typeof p === 'string' && /^updates\/[\w.-]+\/[\w.-]+$/.test(p) && !p.includes('..')))) throw Error('shape');
  if (!genuine(j, key)) throw Error('signature'); return j;
}
class Feed {
  constructor({ fetch: f = fetch, version, key = KEY, base = BASE, onChange = () => {} }) { Object.assign(this, { fetch: f, version, key, base, onChange, on: false, due: 0, at: null, error: null, found: null, busy: null }); }
  set(on) { this.on = !!on; }
  async get(p, max) { const r = await this.fetch(this.base + p, { signal: AbortSignal.timeout(20000), redirect: 'error', cache: 'no-store' }); if (r.status === 404 && p === 'latest.json') throw Error('none'); if (!r.ok) throw Error('status'); const t = await r.text(); if (t.length > max) throw Error('shape'); return t; }
  tick(now = Date.now()) { return this.on && now >= this.due ? this.check(now) : false; }
  check(now = Date.now()) { return this.busy ||= this.look(now).finally(() => { this.busy = null; this.onChange(); }); }
  async look(now) {
    this.due = now + DAY;
    try {
      let j; try { j = JSON.parse(await this.get('latest.json', 60000)); } catch (e) { throw e instanceof SyntaxError ? Error('shape') : e; } const r = release(j, this.key);
      if (U.newer(r.version, this.version) && !(this.found && this.found.version === r.version)) {
        if (r.shell > U.SHELL) this.found = { version: r.version, shell: r.shell, notes: r.notes, name: 'GitHub', data: null };
        else { // plain text files, big ones in pieces; each one is checked before it counts
          const files = {}; for (const f of r.files) { let t = ''; for (const p of f.parts) t += await this.get(p, 80000); const b = Buffer.from(t); if (crypto.createHash('sha256').update(b).digest('hex') !== f.sha) throw Error('damaged'); files[f.name] = b; }
          const data = U.pack(r.version, files, r.notes, r.shell); try { U.read(data); } catch { throw Error('damaged'); } this.found = { version: r.version, shell: r.shell, notes: r.notes, name: 'GitHub', data }; }
      }
      this.at = now; this.error = null;
    } catch (e) { if (e.message === 'none') { this.at = now; this.error = null; return true; } this.due = now + 2 * HOUR; this.error = e.message === 'signature' ? "The update on GitHub isn't signed with Daybar's key, so it was ignored." : e.message === 'damaged' || e.message === 'shape' ? "The update on GitHub couldn't be read. Daybar will try again later." : "GitHub can't be reached. Daybar will try again later."; }
    return true;
  }
}
module.exports = { Feed, release, signed, genuine };
