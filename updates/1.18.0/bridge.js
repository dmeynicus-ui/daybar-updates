// Runs bridge.ps1 as a helper process. Everything still works if it can't start.
const { spawn } = require('child_process');
class Bridge {
  constructor(script, mode, cmd = 'powershell.exe', args = null) { Object.assign(this, { script, mode, cmd, args, seq: 0, wait: new Map(), fails: 0, error: null }); }
  start() {
    if (this.proc || this.fails >= 3) return;
    const p = this.proc = spawn(this.cmd, this.args || ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.script, '-Mode', this.mode], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = ''; p.stdout.setEncoding('utf8');
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) this.reply(l); } });
    p.stderr.setEncoding('utf8'); p.stderr.on('data', d => { this.error = String(d).slice(0, 400); });
    p.stdin.on('error', () => {});
    const gone = e => { if (this.proc !== p) return; this.proc = null; this.fails++; if (e && e.message) this.error = e.message; for (const w of this.wait.values()) w.done(null); };
    p.on('error', gone); p.on('exit', gone);
  }
  reply(l) { let m; try { m = JSON.parse(l); } catch { return; } const w = this.wait.get(m.id); if (!w) return; if (m.ok) { this.fails = 0; this.error = null; } else this.error = m.error; w.done(m.ok ? m.data : null); }
  ask(cmd, extra = {}, ms = 6000) {
    this.start(); if (!this.proc) return Promise.resolve(null);
    const id = ++this.seq;
    return new Promise(res => {
      const t = setTimeout(() => done(null), ms), done = v => { clearTimeout(t); this.wait.delete(id); res(v); };
      this.wait.set(id, { done }); this.proc.stdin.write(JSON.stringify({ id, cmd, ...extra }) + '\n');
    });
  }
  stop() { const p = this.proc; this.proc = null; this.fails = 3; if (p) { p.stdin.end(); p.kill(); } }
}
module.exports = Bridge;
