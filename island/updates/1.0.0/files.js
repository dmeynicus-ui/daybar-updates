// File name index of the user's own folders plus Start menu apps. Reads names and dates only.
const fs = require('fs/promises'), path = require('path'), Core = require('./core.js');
const SKIP = new Set(['node_modules', '.git', 'appdata', '$recycle.bin', '__pycache__', '.venv', 'venv']);
class FileIndex {
  constructor(roots, appRoots = [], cap = 250000) { Object.assign(this, { roots, appRoots, cap, items: [], ready: false, busy: null }); }
  build() { return this.busy ||= this._build().finally(() => { this.busy = null; }); }
  async _build() {
    const items = [], seen = new Set(); let steps = 0;
    const walk = async (dir, depth, apps) => {
      const key = dir.toLowerCase(); if (seen.has(key) || items.length >= this.cap) return; seen.add(key);
      let list; try { list = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
      if (++steps % 50 === 0) await new Promise(r => setTimeout(r, 2)); // stay light in the background
      const ld = dir.toLowerCase();
      for (const e of list) {
        const n = e.name.toLowerCase();
        if (n === 'desktop.ini' || n.startsWith('~$') || e.isSymbolicLink() || SKIP.has(n)) continue;
        if (e.isDirectory()) { if (!apps && !n.startsWith('.')) items.push({ n, d: ld, p: path.join(dir, e.name), dir: true }); if (depth < 14 && !n.startsWith('.')) await walk(path.join(dir, e.name), depth + 1, apps); }
        else if (!apps || n.endsWith('.lnk')) items.push({ n, d: ld, p: path.join(dir, e.name), dir: false });
      }
    };
    for (const r of this.appRoots) await walk(r, 0, true);
    for (const r of this.roots) await walk(r, 0, false);
    this.items = items; this.ready = true;
  }
  // With nothing typed: files opened from Daybar, then the newest top-level files.
  async recent(opened, limit) {
    const tops = new Set(this.roots.map(r => r.toLowerCase())), mine = Object.entries(opened).sort((a, b) => b[1].t - a[1].t).slice(0, 12).map(x => x[0]);
    const get = async p => { try { const s = await fs.stat(p); return { path: p, name: path.basename(p), dir: s.isDirectory(), mtime: s.mtimeMs }; } catch { return null; } };
    const a = (await Promise.all(mine.map(get))).filter(Boolean), seen = new Set(mine);
    const b = (await Promise.all(this.items.filter(i => !i.dir && tops.has(i.d) && !seen.has(i.p)).slice(0, 600).map(i => get(i.p)))).filter(Boolean).sort((x, y) => y.mtime - x.mtime);
    return [...a, ...b].slice(0, limit);
  }
  async search(text, opened = {}, limit = 30, now = new Date()) {
    const q = Core.parseSearch(text, now);
    if (!q.words.length && !q.exts.length && !q.in && !q.after) return this.recent(opened, limit);
    let hits = [];
    for (const it of this.items) { const s = Core.score(it.n, it.d, q, opened[it.p], +now); if (s >= 0) hits.push({ it, s }); }
    hits.sort((a, b) => b.s - a.s);
    const dated = q.after != null; hits = hits.slice(0, dated ? 5000 : 200);
    const out = [];
    for (let i = 0; i < hits.length; i += 100) out.push(...await Promise.all(hits.slice(i, i + 100).map(async ({ it, s }) => {
      let st; try { st = await fs.stat(it.p); } catch { return null; } // deleted since indexing
      const t = st.mtimeMs;
      if (dated && (it.dir || t < q.after || (q.before && t >= q.before))) return null;
      return { path: it.p, name: path.basename(it.p), dir: it.dir, mtime: t, score: s + Math.max(0, 10 - (now - t) / Core.DAY / 9) };
    })));
    return out.filter(Boolean).sort((a, b) => b.score - a.score || b.mtime - a.mtime).slice(0, limit);
  }
}
module.exports = FileIndex;
