// Small updates: a .daybar file holds Daybar's own code (not the 150 MB engine around it), squeezed into a few hundred KB.
// Each one is unpacked beside your data and started instead of the built-in copy, so nothing in the program folder changes
// and going back is just a matter of starting the older copy again.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const SHELL = 1; // what this program folder offers. Raised only when an update needs a new engine or loader.
const MUST = ['island.js', 'dockmain.js', 'dockcore.js', 'dock.js', 'dock.html', 'dock.css', 'dockpreload.js', 'running.js', 'main.js', 'preload.js', 'index.html', 'app.js', 'style.css', 'bridge.ps1'], sha = b => crypto.createHash('sha256').update(b).digest('hex'), VER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, NAME = /^[\w-][\w.-]{0,60}$/;
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const nice = v => String(v).replace(/\.0$/, '');
function pack(version, files, notes = [], shell = SHELL) { return zlib.gzipSync(JSON.stringify({ app: 'Daybar', format: 1, version, shell, notes, files: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, { sha: sha(b), data: Buffer.from(b).toString('base64') }])) }), { level: 9 }); }
function read(buf) {
  let j; try { if (buf.length > 2e7) throw 0; j = JSON.parse(zlib.gunzipSync(buf, { maxOutputLength: 6e7 }).toString('utf8')); } catch { throw Error("This isn't a Daybar update, or it didn't download completely."); }
  if (!j || j.app !== 'Daybar' || j.format !== 1 || !VER.test(j.version) || !j.files || typeof j.files !== 'object') throw Error("This isn't a Daybar update."); const files = {};
  for (const [n, f] of Object.entries(j.files)) { const b = Buffer.from(String((f || {}).data || ''), 'base64'); if (!NAME.test(n) || n.includes('..') || sha(b) !== (f || {}).sha) throw Error('This update file is damaged. Download it again.'); files[n] = b; }
  if (!MUST.every(n => files[n])) throw Error('This update file is damaged. Download it again.'); return { version: j.version, shell: +j.shell || 1, notes: (Array.isArray(j.notes) ? j.notes : []).slice(0, 12).map(x => String(x).slice(0, 300)), files };
}
const stateFile = d => path.join(d, 'state.json');
const load = d => { try { const s = JSON.parse(fs.readFileSync(stateFile(d), 'utf8')); return { use: VER.test(s.use) ? s.use : null, tries: +s.tries || 0, bad: Array.isArray(s.bad) ? s.bad : [], good: VER.test(s.good) ? s.good : null }; } catch { return { use: null, tries: 0, bad: [], good: null }; } };
const store = (d, s) => { fs.mkdirSync(d, { recursive: true }); const t = stateFile(d) + '.tmp'; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, stateFile(d)); };
// Every file has to be there and unchanged, or the copy isn't used.
function whole(d, v) { try { const p = path.join(d, v), m = JSON.parse(fs.readFileSync(path.join(p, 'files.json'), 'utf8')); return m.shell <= SHELL && MUST.every(n => m.files[n]) && Object.entries(m.files).every(([n, h]) => NAME.test(n) && sha(fs.readFileSync(path.join(p, n))) === h); } catch { return false; } }
const copies = d => { try { return fs.readdirSync(d).filter(n => VER.test(n)).sort((a, b) => newer(a, b) ? -1 : 1); } catch { return []; } };
function install(d, pkg) {
  fs.mkdirSync(d, { recursive: true }); const to = path.join(d, pkg.version), tmp = path.join(d, 'new-' + process.pid); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
  for (const [n, b] of Object.entries(pkg.files)) fs.writeFileSync(path.join(tmp, n), b); fs.writeFileSync(path.join(tmp, 'files.json'), JSON.stringify({ version: pkg.version, shell: pkg.shell, files: Object.fromEntries(Object.entries(pkg.files).map(([n, b]) => [n, sha(b)])) }));
  fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(tmp, to); if (!whole(d, pkg.version)) throw Error("The update couldn't be written to disk."); const s = load(d); store(d, { use: pkg.version, tries: 0, bad: s.bad.filter(v => v !== pkg.version), good: s.good });
}
// Which copy to start: the chosen one if it is newer than the program itself, complete, and hasn't failed.
function choose(d, built) { const s = load(d); if (!s.use || !newer(s.use, built) || s.bad.includes(s.use) || !whole(d, s.use)) return null; return { version: s.use, path: path.join(d, s.use), tries: s.tries }; }
// What "go back" would start: the newest older copy, or the built-in one.
const before = (d, now, built) => { const s = load(d); return copies(d).find(v => newer(now, v) && newer(v, built) && !s.bad.includes(v) && whole(d, v)) || (newer(now, built) ? built : null); };
const use = (d, v) => { const s = load(d); store(d, { ...s, use: v, tries: 0 }); };
const trying = d => { const s = load(d); store(d, { ...s, tries: s.tries + 1 }); };
const worked = (d, v) => { const s = load(d); if (s.use === v) store(d, { ...s, tries: 0, good: v }); for (const x of copies(d).filter(x => x !== v).slice(2)) fs.rmSync(path.join(d, x), { recursive: true, force: true }); };
const reject = (d, v, built) => { const s = load(d), b = before(d, v, built); store(d, { ...s, use: b === built ? null : b, tries: 0, bad: [...new Set([...s.bad, v])].slice(-20) }); };
module.exports = { SHELL, MUST, pack, read, install, choose, before, use, trying, worked, reject, newer, nice, load, whole };
