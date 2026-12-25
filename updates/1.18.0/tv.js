// TradingView's own Economic Calendar widget, unchanged, in a frame that can't reach the rest of Daybar.
const q = new URLSearchParams(location.search), dark = q.get('dark') !== '0', msg = document.getElementById('msg'), tag = 'tv-economic-calendar';
document.documentElement.style.colorScheme = dark ? 'dark' : 'light'; document.body.className = dark ? '' : 'light';
const fail = () => { if (customElements.get(tag)) return; const b = document.createElement('button'); b.textContent = 'Try again'; b.onclick = () => location.reload(); msg.replaceChildren("TradingView can't be reached. Check your internet connection.", document.createElement('br'), b); msg.hidden = false; };
const e = document.createElement(tag); e.setAttribute('countries', (q.get('countries') || '').replace(/[^a-z,]/g, '')); e.setAttribute('theme', dark ? 'dark' : 'light'); e.setAttribute('transparent', '');
const s = document.createElement('script'); s.type = 'module'; s.src = 'https://widgets.tradingview-widget.com/w/en/tv-economic-calendar.js'; s.onerror = fail; setTimeout(fail, 20000);
customElements.whenDefined(tag).then(() => { msg.hidden = true; e.highImportanceOnly = q.get('top') === '1'; document.body.append(e); }); document.head.append(s);
