// One JSON file, replaced atomically, with a daily backup.
const fs = require('fs'), path = require('path');
class Store {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, 'daybar-data.json'); this.bak = path.join(dir, 'daybar-data.backup.json'); }
  load() {
    this.recovered = false;
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) {
      if (e.code !== 'ENOENT') { try { fs.renameSync(this.file, path.join(this.dir, `daybar-data.damaged-${Date.now()}.json`)); } catch {} }
    }
    try { const d = JSON.parse(fs.readFileSync(this.bak, 'utf8')); this.recovered = true; return d; } catch { return null; }
  }
  save(data) {
    fs.mkdirSync(this.dir, { recursive: true });
    let age = Infinity; try { age = Date.now() - fs.statSync(this.bak).mtimeMs; } catch {}
    if (age > 86400000 && fs.existsSync(this.file)) fs.copyFileSync(this.file, this.bak);
    const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, this.file);
  }
}
module.exports = Store;
