// Colours and links taken from the PC: wallpaper palette, Brave location and bookmarks.
const path = require('path'), C = require('./core.js');
const hex = (r, g, b) => '#' + [r, g, b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
const sat = (r, g, b) => { const m = Math.max(r, g, b); return m ? (m - Math.min(r, g, b)) / m : 0; };
// Background and accent from one colour, such as the Windows accent.
const fromAccent = (a, dark) => ({ base: C.mix(a, dark ? '#000000' : '#ffffff', dark ? .78 : .86), accent: a });
// px: BGRA bytes. The background follows the overall colour, the accent the strongest one.
// Dark or light follows the picture itself, so text stays readable over glass.
function palette(px, tone) {
  const bins = new Map(); let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i + 3 < px.length; i += 4) { const b = px[i], g = px[i + 1], r = px[i + 2]; R += r; G += g; B += b; n++; const k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5, o = bins.get(k) || [0, 0, 0, 0]; o[0] += r; o[1] += g; o[2] += b; o[3]++; bins.set(k, o); }
  if (!n) return null; const avg = hex(R / n, G / n, B / n), dark = tone ?? C.contrast(avg, '#ffffff') > 3.2; let best = null, top = 0;
  for (const [r, g, b, c] of bins.values()) { const a = [r / c, g / c, b / c], v = Math.max(...a) / 255, s = sat(...a) ** 1.5 * v * v * (c / n) ** .3; if (c / n > .003 && s > top) { top = s; best = a; } }
  let accent = best && top > .02 ? hex(...best) : dark ? '#d8dee6' : '#33404d';
  for (let i = 0; i < 12 && C.contrast(accent, dark ? '#101418' : '#f4f6f8') < 4; i++) accent = C.mix(accent, dark ? '#ffffff' : '#000000', .12);
  let base = avg; for (let i = 0; i < 20 && (dark ? C.contrast(base, '#ffffff') < 11 : C.contrast(base, '#000000') < 14); i++) base = C.mix(base, dark ? '#000000' : '#ffffff', .15);
  return { base, accent, avg };
}
const webUrl = u => { try { const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[\w.-]+:\d/.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) && (x.hostname.includes('.') || x.hostname === 'localhost') ? x.href : null; } catch { return null; } };
const bravePaths = env => [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map(p => path.win32.join(p, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'));
function bookmarks(json) {
  const out = [], seen = new Set(), walk = (n, folder) => { if (!n || out.length >= 1000) return; if (n.type === 'url') { const u = webUrl(n.url); if (u && !seen.has(u)) { seen.add(u); out.push({ name: n.name || new URL(u).hostname, url: u, folder }); } } else for (const c of n.children || []) walk(c, n.type === 'folder' && n.name ? n.name : folder); };
  const r = JSON.parse(json).roots || {}; for (const k of ['bookmark_bar', 'other', 'synced']) walk(r[k], ''); return out;
}
const appId = s => typeof s === 'string' && s.length > 0 && s.length < 400 && !/["<>|\r\n\0]/.test(s) && !/^[-/]/.test(s);
module.exports = { palette, fromAccent, webUrl, bravePaths, bookmarks, appId };
