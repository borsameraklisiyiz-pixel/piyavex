/* Sinanla Finans — canlı veri uygulaması
   Kaynaklar: Binance (kripto, WebSocket, anahtarsız) · TradingView (widget) · Finnhub (isteğe bağlı, Nasdaq) */
{
'use strict';
/* yalnız site sahibine görünen bölümler (yeşil ışık): #sayac ile işaretlenen tarayıcı */
try { if (location.hash === '#sayac' || localStorage.getItem('pvx.owner')) document.documentElement.classList.add('own'); } catch (_) { /* yok */ }
// site her açılışta ana sayfadan, en üstten başlar: önceki bölüm ya da grafik ekranı geri gelmez
try { history.scrollRestoration = 'manual'; if (location.hash && !/^#(sayac|destek)$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); window.scrollTo(0, 0); } catch (_) { /* yok */ }
const THM = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
// fiyat alarmları durumu (aşağıdaki "fiyat alarmları" bölümü kullanır; favoriler erken çizildiği için burada)
const ALM_KEY = 'pvx-alarms';
let alarms = [], almK = null;
try { const a = JSON.parse(localStorage.getItem(ALM_KEY)); if (Array.isArray(a)) alarms = a.filter(x => x && typeof x.k === 'string' && isFinite(x.v)).slice(0, 100); } catch { /* yok */ }
window.PVX_OK = 1;

/* ---------- yardımcılar ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (d) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const F = { 0: nf(0), 1: nf(1), 2: nf(2), 4: nf(4), 6: nf(6) };
const pxDigits = p => p >= 1000 ? 2 : p >= 1 ? (p >= 10 ? 2 : 4) : 6;
const fmtPx = p => (p == null || isNaN(p)) ? '—' : F[pxDigits(p)].format(p);
const fmtQty = q => q >= 1000 ? F[0].format(q) : q >= 1 ? F[2].format(q) : F[4].format(q);
const fmtBig = v => {
  if (v == null || isNaN(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return F[2].format(v / 1e9) + ' mr';
  if (a >= 1e6) return F[2].format(v / 1e6) + ' mn';
  if (a >= 1e4) return F[0].format(v);
  return F[2].format(v);
};
const fmtPct = p => (p > 0 ? '+' : '') + F[2].format(p) + '%';
const hhmmss = t => new Date(t).toLocaleTimeString('tr-TR', { hour12: false });
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* depolama kapalı */ } }
};
$('#yr').textContent = new Date().getFullYear();

const REST = ['https://data-api.binance.vision', 'https://api.binance.com'];
const WSS = ['wss://data-stream.binance.vision', 'wss://stream.binance.com:9443'];
function fetchT(u, ms = 12000) {
  if (typeof AbortController === 'undefined') return fetch(u);
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  return fetch(u, { signal: c.signal }).then(r => { clearTimeout(t); return r; }, e => { clearTimeout(t); throw e; });
}
async function binance(path) {
  for (const h of REST) {
    try { const r = await fetchT(h + path, 8000); if (r.ok) return await r.json(); } catch { /* sonraki sunucu */ }
  }
  throw new Error('Binance REST ulaşılamadı');
}

/* kendini yeniden bağlayan WebSocket */
function liveSocket(streams, onMsg, onState) {
  let ws, host = 0, closed = false, retry = 1000, timer;
  const open = () => {
    ws = new WebSocket(`${WSS[host]}/stream?streams=${streams.join('/')}`);
    ws.onopen = () => { retry = 1000; onState && onState('live'); };
    ws.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch { /* bozuk mesaj */ } };
    ws.onerror = () => { try { ws.close(); } catch {} };
    ws.onclose = () => {
      if (closed) return;
      onState && onState('err');
      host = (host + 1) % WSS.length;
      timer = setTimeout(open, retry);
      retry = Math.min(retry * 2, 15000);
    };
  };
  open();
  return { close() { closed = true; clearTimeout(timer); try { ws.close(); } catch {} } };
}

/* ---------- gezinme ---------- */
const nav = $('#nav'), menuBtn = $('#menuBtn');
menuBtn.addEventListener('click', () => {
  const o = nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', o);
});
const ddClose = except => $$('.nav-dd').forEach(d => { if (d !== except) { d.classList.remove('open'); $('.nav-dd-btn', d).setAttribute('aria-expanded', 'false'); } });
nav.addEventListener('click', e => {
  const sb = e.target.closest('.nav-dd-sub');
  if (sb && matchMedia('(max-width:900px)').matches) { const o = sb.parentNode.classList.toggle('open'); sb.setAttribute('aria-expanded', o); return; }
  const b = e.target.closest('.nav-dd-btn');
  if (b) { const d = b.parentNode, o = d.classList.toggle('open'); b.setAttribute('aria-expanded', o); ddClose(d); return; }
  if (e.target.closest('a')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); ddClose(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
});
document.addEventListener('click', e => { if (!e.target.closest('.nav-dd')) ddClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') ddClose(); });
const navObs = new IntersectionObserver(es => {
  es.forEach(en => {
    if (!en.isIntersecting) return;
    $$('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id && !a.dataset.mkt && !a.dataset.chart && !a.dataset.go));
    $$('.nav-dd').forEach(d => $('.nav-dd-btn', d).classList.toggle('on', !!$('a.on', d) || (en.target.id === 'borsa' && !!$('a[href="#borsa"]', d))));
  });
}, { rootMargin: '-45% 0px -50% 0px' });
$$('main > section').forEach(s => navObs.observe(s));

/* ---------- TradingView widget ---------- */
const HOME = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
/* TradingView kutuları ekrana yaklaşınca yüklenir: telefonda bellek ve hız için (aynı anda 14 iframe yerine 1-2) */
const tvPending = new Map();
const tvObs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const a = tvPending.get(e.target.id);
  tvObs.unobserve(e.target); tvPending.delete(e.target.id);
  if (a) tvMount(e.target, a[0], a[1]);
}), { rootMargin: '300px 0px' }) : null;
function tv(id, file, cfg) {
  const box = document.getElementById(id);
  if (!box) return;
  if (tvObs && !box.dataset.tvOn) {
    box.innerHTML = '';
    tvPending.set(id, [file, cfg]);
    tvObs.unobserve(box); tvObs.observe(box);
    return;
  }
  tvMount(box, file, cfg);
}
const TVX_MA = [5, 8, 13, 20, 50, 100, 200];
// TradingView'in üst araç çubuğu gizlenir (kendi “Göstergeler” düğmesi 2 gösterge sınırı koyuyor); periyot ve grafik türü bizim menüde
const TVX_IV = [['1', '1 dk'], ['5', '5 dk'], ['15', '15 dk'], ['30', '30 dk'], ['60', '1 saat'], ['240', '4 saat'], ['D', 'Günlük'], ['W', 'Haftalık'], ['M', 'Aylık']];
const TVX_STY = [['1', 'Mum'], ['9', 'İçi boş mum'], ['8', 'Heikin Ashi'], ['0', 'Çubuk'], ['2', 'Çizgi'], ['3', 'Alan']];
// TradingView grafiğine ayarla verilen göstergeler: grafiğin kendi menüsündeki 2 gösterge sınırına takılmaz
const TVX_ST = [
  ['Para girişi / çıkışı (hacim akışı)', [['MF', 'MFI (para akışı endeksi)'], ['CMF', 'Chaikin para akışı (CMF)'], ['ACCD', 'Biriktirme / dağıtım (A/D)'], ['OBV', 'OBV (denge hacmi)'],
    ['PriceVolumeTrend', 'Fiyat-hacim trendi (PVT)'], ['EFI', 'Elder kuvvet endeksi'], ['ChaikinOscillator', 'Chaikin osilatörü'], ['EaseOfMovement', 'Hareket kolaylığı (EOM)']]],
  ['Trend ve bantlar', [['BB', 'Bollinger bantları'], ['IchimokuCloud', 'Ichimoku bulutu'], ['PSAR', 'Parabolic SAR'], ['VWAP', 'VWAP (hacim ağırlıklı ortalama)'],
    ['PivotPointsStandard', 'Pivot noktaları'], ['LinearRegression', 'Doğrusal regresyon kanalı'], ['DONCH', 'Donchian kanalı'], ['VSTOP', 'Oynaklık stopu (VStop)'], ['WilliamsAlligator', 'Williams Alligator'], ['ZigZag', 'ZigZag']]],
  ['Ortalamalar', [['MAWeighted', 'WMA (ağırlıklı ortalama)'], ['hullMA', 'Hull ortalaması'], ['DoubleEMA', 'DEMA (çift üssel)'], ['TripleEMA', 'TEMA (üçlü üssel)'], ['MAVolumeWeighted', 'VWMA (hacim ağırlıklı)']]],
  ['Osilatörler', [['RSI', 'RSI'], ['MACD', 'MACD'], ['Stochastic', 'Stokastik'], ['StochasticRSI', 'Stokastik RSI'], ['CCI', 'CCI'], ['DM', 'DMI / ADX'], ['WilliamR', 'Williams %R'], ['MOM', 'Momentum'],
    ['AwesomeOscillator', 'Awesome Oscillator'], ['ROC', 'ROC (değişim hızı)'], ['UltimateOsc', 'Ultimate Oscillator'], ['AROON', 'Aroon'], ['KST', 'KST'], ['Trix', 'TRIX'], ['PriceOsc', 'PPO (yüzde fiyat osilatörü)'],
    ['DetrendedPriceOscillator', 'DPO (trendden arındırılmış)'], ['CRSI', 'Connors RSI'], ['SMIErgodicIndicator', 'SMI Ergodic'], ['ChoppinessIndex', 'Choppiness (yatay piyasa)']]],
  ['Oynaklık', [['ATR', 'ATR (ortalama gerçek aralık)'], ['HV', 'Tarihsel oynaklık'], ['VolatilityIndex', 'Göreceli oynaklık endeksi (RVI)'], ['BollingerBandsWidth', 'Bollinger bant genişliği'], ['BollingerBandsR', 'Bollinger %B']]]
];
function tvxCfg(cfg) {
  const s = bcSet(), I = store.get('pvx.bcInd', []) || [], col = k => (bcIndOf(k) || [0, 0, '#2563eb'])[2];
  const st = I.filter(k => /^(sma|ema)\d+$/.test(k)).map(k => { const n = +k.replace(/\D/g, ''); return { id: k[0] === 's' ? 'MASimple@tv-basicstudies' : 'MAExp@tv-basicstudies', inputs: { length: n }, overrides: { 'plot.color': col(k), 'plot.linewidth': 2 } }; });
  const xs = (store.get('pvx.tvSt', []) || []).filter(k => TVX_ST.some(g => g[1].some(x => x[0] === k))).map(k => ({ id: k + '@tv-basicstudies' }));
  const o = Object.assign({}, cfg); const all = (cfg.studies || []).concat(st, xs).filter((x, i, A) => !x.inputs ? A.findIndex(y => y.id === x.id && !y.inputs) === i : true);
  if (all.length) o.studies = all;
  o.hide_top_toolbar = true;
  const iv = store.get('pvx.tvIv', null), sty = store.get('pvx.tvSty', null);
  if (iv && TVX_IV.some(x => x[0] === iv)) { o.interval = iv; if (/^\d+$/.test(iv)) delete o.range; }
  if (sty && TVX_STY.some(x => x[0] === sty)) o.style = sty;
  if (bcHex(s.bg)) o.backgroundColor = s.bg;
  if (s.grid === false) o.gridColor = 'rgba(0,0,0,0)';
  const up = bcHex(s.up) || BC_SET_DEF.up, dn = bcHex(s.dn) || BC_SET_DEF.dn;
  o.overrides = Object.assign({ 'mainSeriesProperties.candleStyle.upColor': up, 'mainSeriesProperties.candleStyle.downColor': dn, 'mainSeriesProperties.candleStyle.borderUpColor': up, 'mainSeriesProperties.candleStyle.borderDownColor': dn, 'mainSeriesProperties.candleStyle.wickUpColor': up, 'mainSeriesProperties.candleStyle.wickDownColor': dn, 'mainSeriesProperties.hollowCandleStyle.upColor': up, 'mainSeriesProperties.hollowCandleStyle.downColor': dn, 'mainSeriesProperties.barStyle.upColor': up, 'mainSeriesProperties.barStyle.downColor': dn }, cfg.overrides || {});
  return o;
}
function tvxBar(box, file, cfg) {
  const I = store.get('pvx.bcInd', []) || [], s = bcSet(), m = I.filter(k => /^(sma|ema)\d+$/.test(k)).length, XS = store.get('pvx.tvSt', []) || [];
  const grp = (t, p) => `<div class="bc-indg"><span>${t}</span>${TVX_MA.map(n => { const k = p + n, d = bcIndOf(k); return d ? `<label><input type="checkbox" value="${k}"${I.includes(k) ? ' checked' : ''}><i data-ck="${k}" title="Rengi değiştir" style="background:${d[2]}"></i>${d[1]}</label>` : ''; }).join('')}</div>`;
  const bar = document.createElement('div'); bar.className = 'tvx';
  const ivN = store.get('pvx.tvIv', null) || cfg.interval || 'D', syN = store.get('pvx.tvSty', null) || cfg.style || '1';
  bar.innerHTML = `<span class="tvx-sel"><select data-tv="iv" aria-label="Periyot">${TVX_IV.map(x => `<option value="${x[0]}"${x[0] === ivN ? ' selected' : ''}>${x[1]}</option>`).join('')}</select><select data-tv="sty" aria-label="Grafik türü">${TVX_STY.map(x => `<option value="${x[0]}"${x[0] === syN ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></span><details class="bc-indw bc-maw"><summary><svg class="bc-fx" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-1 5-9 9-9s5 5 9 3"/><path d="M3 20c5-2 7-6 10-6s5 2 8 1" opacity=".55"/></svg><span class="bc-indl">Ortalamalar</span><b>${m ? ` (${m})` : ''}</b></summary><div class="bc-indm bc-mam">${grp('Basit ortalama (SMA)', 'sma')}${grp('Üstel ortalama (EMA)', 'ema')}<p class="note">Buradan eklenen göstergelerde sayı sınırı yok.</p></div></details>
    <details class="bc-indw tvx-stw"><summary><svg class="bc-fx" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5"/><path d="M4 19h16"/><path d="M7 15l4-5 3 3 5-6"/></svg><span class="bc-indl">Göstergeler</span><b>${XS.length ? ` (${XS.length})` : ''}</b></summary><div class="bc-indm tvx-stm"><div class="bc-indq"><input type="search" placeholder="Gösterge ara (RSI, MACD…)" aria-label="Gösterge ara"></div><div class="bc-ion"><b>Grafikteki göstergeler</b><div class="bc-ionl"></div></div><div class="bc-ich" role="group" aria-label="Kategori"><button type="button" class="on" data-cat="">Tümü</button>${[...new Set(TVX_ST.map(g => bcCat(g[0])))].map(c => `<button type="button" data-cat="${c}">${c}</button>`).join('')}</div>${TVX_ST.map(g => `<div class="bc-indg"><span>${g[0]}</span>${g[1].map(x => `<label data-cat="${bcCat(g[0])}" data-n="${esc(x[1])}" data-q="${esc((x[1] + ' ' + x[0] + ' ' + g[0]).toLocaleLowerCase('tr'))}"><input type="checkbox" value="${x[0]}"${XS.includes(x[0]) ? ' checked' : ''}><span class="bc-nm">${x[1]}</span><em>${bcCat(g[0])}${bcOver(x[0], g[0]) ? '' : ' · ayrı panel'}</em><s class="bc-sw" aria-hidden="true"></s></label>`).join('')}</div>`).join('')}<p class="note">Seçtikleriniz menü kapanınca grafiğe uygulanır.</p></div></details>
    <details class="bc-indw tvx-col"><summary><svg class="bc-fx" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.4"/><circle cx="12" cy="7.5" r="1.4"/><circle cx="16" cy="10" r="1.4"/></svg><span class="bc-indl">Renkler</span></summary><div class="bc-indm tvx-cm">
      <label>Yükselen mum <input type="color" data-c="up" value="${bcHex(s.up) || BC_SET_DEF.up}"></label>
      <label>Düşen mum <input type="color" data-c="dn" value="${bcHex(s.dn) || BC_SET_DEF.dn}"></label>
      <label>Arka plan <input type="color" data-c="bg" value="${bcHex(s.bg) || (THM() === 'dark' ? '#0f0f0f' : '#ffffff')}"></label>
      <label class="tvx-g"><input type="checkbox" data-c="grid"${s.grid === false ? '' : ' checked'}> Izgara çizgileri</label>
      <button type="button" class="btn small ghost" data-c="reset">Varsayılana dön</button>
      <p class="note">Renkler Borsa İstanbul ve fon grafikleriyle ortaktır.</p></div></details>`;
  box._tvx = () => tvSwap(box, file, cfg);
  // menü yerinde kalır; grafik arkada yeniden kurulur, hazır olunca eskisiyle değiştirilir (ekran gidip gelmez)
  const redo = () => { clearTimeout(box._tvxT); box._tvxT = setTimeout(() => tvSwap(box, file, cfg), 450); };
  // gösterge ve renk seçimleri menü açıkken grafiği yenilemez; menü kapanınca tek seferde uygulanır
  let pend = false; const later = () => { pend = true; };
  bar.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { if (!d.open && pend) { pend = false; redo(); } }));
  document.addEventListener('pointerdown', e => { if (!bar.isConnected) return; bar.querySelectorAll('details[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
  bar.querySelector('.bc-mam').addEventListener('change', () => { const keep = (store.get('pvx.bcInd', []) || []).filter(k => !/^(sma|ema)\d+$/.test(k) || !TVX_MA.includes(+k.replace(/\D/g, ''))); store.set('pvx.bcInd', keep.concat($$('.bc-mam input:checked', bar).map(x => x.value).filter(v => bcIndOf(v)))); const n = $$('.bc-mam input:checked', bar).length, sb = bar.querySelector('.bc-maw summary b'); if (sb) sb.textContent = n ? ` (${n})` : ''; later(); });
  bar.querySelector('.tvx-sel').addEventListener('change', e => { const k = e.target.dataset.tv; if (!k) return; store.set(k === 'iv' ? 'pvx.tvIv' : 'pvx.tvSty', e.target.value); redo(); });
  bcIndUp(bar);
  bar.querySelector('.tvx-stm').addEventListener('change', () => { const v = $$('.tvx-stm input:checked', bar).map(x => x.value).filter(v => bcIndOf(v)); store.set('pvx.tvSt', v); const sb = bar.querySelector('.tvx-stw summary b'); if (sb) sb.textContent = v.length ? ` (${v.length})` : ''; later(); });
  bar.querySelector('.tvx-cm').addEventListener('change', e => { const c = e.target.dataset.c; if (!c) return; const v = Object.assign({}, store.get('pvx.bcSet', {}) || {}); v[c] = c === 'grid' ? e.target.checked : e.target.value; store.set('pvx.bcSet', v); later(); });
  bar.querySelector('[data-c="reset"]').addEventListener('click', () => { store.set('pvx.bcSet', {}); redo(); });
  return bar;
}
function tvSwap(box, file, cfg) {
  const old = box.querySelector(':scope > .tradingview-widget-container');
  if (!old || !box.isConnected) { tvMount(box, file, cfg); return; }
  box.querySelectorAll(':scope > .tradingview-widget-container.tv-next').forEach(x => x.remove());
  const c = tvBox(file, cfg, true); c.classList.add('tv-next');
  box.appendChild(c);
  let done = false;
  const fin = () => { if (done) return; done = true; clearInterval(iv); if (old.isConnected) old.remove(); c.classList.remove('tv-next'); };
  const iv = setInterval(() => { const f = c.querySelector('iframe'); if (f && !f._w) { f._w = 1; f.addEventListener('load', () => setTimeout(fin, 1300)); } }, 100);
  setTimeout(fin, 7000);
}
// Binance'te işlem görmeyen coinler (LEO, XMR vb.) TradingView'de “Hatalı sembol” verir: bunları TradingView kripto endeksine (CRYPTO:XUSD) yönlendir
var BIN_SET = new Set();
const BIN_TOP = new Set('BTC ETH BNB SOL XRP DOGE ADA TRX AVAX LINK DOT LTC BCH SHIB TON SUI NEAR APT UNI PEPE ICP ETC FIL ATOM ARB OP HBAR XLM INJ RENDER AAVE'.split(' '));
function tvCry(sym) {
  const m = /^BINANCE:([A-Z0-9]+)USDT$/.exec(sym || ''); if (!m) return sym;
  const ok = BIN_SET.size > 80 ? BIN_SET.has(m[1]) : BIN_TOP.has(m[1]);
  return ok ? sym : `CRYPTO:${m[1]}USD`;
}
function tvBox(file, cfg, adv) {
  if (cfg && cfg.symbol) { cfg = Object.assign({}, cfg, { symbol: tvCry(cfg.symbol) }); if (Array.isArray(cfg.compareSymbols)) cfg.compareSymbols = cfg.compareSymbols.map(x => x && x.symbol ? Object.assign({}, x, { symbol: tvCry(x.symbol) }) : x); }
  const c = document.createElement('div');
  c.className = 'tradingview-widget-container';
  c.style.height = '100%';
  const w = document.createElement('div');
  w.className = 'tradingview-widget-container__widget';
  w.style.height = '100%';
  c.appendChild(w);
  const s = document.createElement('script');
  s.src = `https://s3.tradingview.com/external-embedding/embed-widget-${file}.js`;
  s.async = true;
  s.textContent = JSON.stringify(Object.assign({ locale: 'tr' }, HOME ? { largeChartUrl: HOME, symbolUrl: HOME } : {}, adv ? tvxCfg(cfg) : cfg, { colorTheme: THM(), theme: THM() }));
  if (adv) c.style.height = 'calc(100% - 38px)';
  c.appendChild(s);
  return c;
}
function tvMount(box, file, cfg) {
  box.dataset.tvOn = '1';
  box.innerHTML = '';
  const adv = file === 'advanced-chart' && cfg && !cfg.noTvx;
  if (adv) { box.classList.add('has-tvx'); const bar = tvxBar(box, file, cfg); box.appendChild(bar); const oi = box._tvxOpen; box._tvxOpen = -1; if (oi >= 0) { const d = bar.querySelectorAll('details')[oi]; if (d) d.open = true; } }
  box.appendChild(tvBox(file, cfg, adv));
}
/* grafikte fiyat alarmı: açık grafiğin sembolü için (hisse, endeks, döviz, emtia, ETF, kripto) */
var chSym = '';
var CH_MAP = { 'BIST:USDTRY': 'x:USDTRY', 'BIST:EURTRY': 'x:EURTRY', 'BIST:XAUTRY': 'x:XAUTRYG', 'FOREXCOM:NSXUSD': 'x:NDX', 'FOREXCOM:SPXUSD': 'x:SPX', 'FOREXCOM:DJI': 'x:DJI' };
function chKey(sym) {
  if (!sym) return null;
  if (CH_MAP[sym]) return CH_MAP[sym];
  const [ex, s0] = sym.includes(':') ? sym.split(':') : ['', sym], s = (s0 || '').toUpperCase();
  if (ex === 'BINANCE' && /USDT$/.test(s)) return 'c:' + s.slice(0, -4);
  if (ex === 'FON') return 't:' + s;
  if (ex === 'BIST') { const x = (mkt.brows || []).find(r => r.s === s); return x ? favKey(x) : 'b:' + s; }
  if (mkt.bist && mkt.bist.fx && mkt.bist.fx[s]) return 'x:' + s;
  if (/^(FX_IDC|FX|TVC|SP|DJ|CBOE|OANDA|FOREXCOM)$/.test(ex)) return 'x:' + s;
  return 'u:' + s;
}
function almBar(k) {
  let x = null; try { x = favInfo(k); } catch { x = null; }
  const own = alarms.filter(a => a.k === k && !a.done), n = own.length;
  const lst = own.slice(0, 3).map(a => `${a.op === 'u' ? '▲' : '▼'} ${x ? almPx(x, a.v) : a.v}`).join(' · ');
  return `<button type="button" class="ch-alm${n ? ' on' : ''}" data-chalm="${esc(k)}"><span aria-hidden="true">${n ? '🔔' : '🔕'}</span> ${n ? `${n} alarm: ${lst}` : 'Fiyat alarmı kur'}${x && x.s ? ` · <b>${esc(x.s)}</b>` : ''}${x && x.p != null ? ` <small>${almPx(x, x.p)}</small>` : ''}</button>`;
}
function chAlmRender() {
  const box = document.getElementById('chAlm');
  if (box) { const k = chKey(chSym); box.innerHTML = k ? almBar(k) : ''; }
  const bb = document.getElementById('bAlmBar');
  if (bb && bb.dataset.k) bb.innerHTML = almBar(bb.dataset.k);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-chalm]'); if (b) { e.stopPropagation(); almOpen(b.dataset.chalm); } }, true);
document.addEventListener('pvx:live', () => chAlmRender());
/* grafiği büyüt: tüm piyasaların tek yerde olduğu grafik ekranını açar */
document.getElementById('chMax').addEventListener('click', () => gwOpen(chSym));
tv('tvNdx', 'single-quote', { symbol: 'FOREXCOM:NSXUSD', width: '100%', isTransparent: true });
const chart = sym => {
  chSym = sym; setTimeout(chAlmRender, 0);
  if (/^FON:/.test(sym)) { const c = sym.slice(4); lwKill(document.getElementById('tvChart')); document.getElementById('tvChart')._bcTok = (document.getElementById('tvChart')._bcTok || 0) + 1; Promise.resolve().then(() => { if (chSym === sym) fonChart(c); }); return; }
  if (/^BIST:/i.test(sym)) { document.getElementById('tvChart').classList.remove('fch-on'); const b = sym.slice(5).toUpperCase(); Promise.resolve().then(() => { if (chSym === sym) bcShow('tvChart', b, { cmp: [], list: BC_CMP }); }); return; }
  document.getElementById('tvChart').classList.remove('fch-on');
  const tpl = window.__chTpl && window.__chTpl.sym === sym ? window.__chTpl : null; window.__chTpl = null;
  chartInto('tvChart', sym, () => Object.assign({
    autosize: true, symbol: sym, interval: 'D', timezone: 'Europe/Istanbul', theme: THM(), style: '1', locale: 'tr',
    allow_symbol_change: true, hide_side_toolbar: false, hide_top_toolbar: false, withdateranges: true, save_image: true,
    calendar: false, hide_volume: false, support_host: 'https://www.tradingview.com'
  }, tpl ? Object.assign({ interval: tpl.iv || 'D' }, tpl.st ? { studies: tpl.st.map(id => ({ id })) } : {}, tpl.cmp ? { compareSymbols: tpl.cmp.map(x => ({ symbol: x, position: 'SameScale' })), style: '2', range: '12M' } : {}) : {}), () => chSym === sym);
};
/* grafik araması: TradingView'in gömülü grafiği BIST hisselerini göstermediği için kendi aramamız.
   BIST hisse/endeks/fon → sitenin kendi grafiği; ABD hisse ve ETF → TradingView; kripto → Binance paritesi */
var chSugL = [], chSugI = 0;
function chSugFind(q0, lim) {
  const q = q0.trim().toLocaleUpperCase('tr').replace(/^(BIST|NASDAQ|NYSE|AMEX|BINANCE):/, ''); if (!q) return [];
  const C = [], sc = (s, n) => s === q ? 10 : s.startsWith(q) ? 6 - Math.min(3, s.length - q.length) * 0.5 : s.includes(q) ? 2 : String(n || '').toLocaleUpperCase('tr').includes(q) ? 1 : 0;
  for (const x of (typeof mkt !== 'undefined' && mkt.brows) || []) { const r = sc(x.s, x.n); if (r) C.push([r + 0.3 + Math.min(1, (x.tv || 0) / 1e10), 'BIST:' + x.s, x.s, cleanCo(x.n), x.t === 'X' ? 'BIST endeksi' : x.t === 'E' ? 'Borsa İstanbul fonu' : 'Borsa İstanbul']); }
  for (const x of (typeof mkt !== 'undefined' && mkt.rows) || []) { const r = sc(x.s, x.n); if (r) C.push([r + Math.min(1, (x.cap || x.aum / 1e6 || 0) / 1e6), x.s, x.s, cleanCo(x.n), x.t === 'E' ? 'ABD ETF' : 'ABD hissesi']); }
  for (const s of Object.keys(prices)) { const r = sc(s, coinName(s)); if (r) C.push([r + (rankOf(s) <= 50 ? 0.8 : 0), `BINANCE:${s}USDT`, s, coinName(s), 'Kripto']); }
  if (tf && tf.j) for (const f of tf.j.f) { const r = sc(f[0], f[1]); if (r) C.push([r - 0.2, 'FON:' + f[0], f[0], f[1].replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').slice(0, 50), f[6] === 'E' ? 'Emeklilik fonu' : 'Yatırım fonu']); }
  C.sort((a, b) => b[0] - a[0]);
  const seen = new Set(); return C.filter(c => !seen.has(c[1]) && seen.add(c[1])).slice(0, lim || 8);
}
function chSugShow() {
  const ul = $('#chSug'), q = $('#chQ').value; chSugL = chSugFind(q); chSugI = 0;
  const wait = q.trim() && !chSugL.length && !(mkt.brows || []).length;
  ul.innerHTML = chSugL.map((c, i) => `<li role="option" data-sym="${esc(c[1])}" class="${i === chSugI ? 'on' : ''}" aria-selected="${i === chSugI}"><b>${esc(c[2])}</b><span>${esc(c[3])}</span><small>${esc(c[4])}</small></li>`).join('')
    || (q.trim() ? `<li class="none">${wait ? 'Liste yükleniyor…' : 'Bulunamadı'}</li>` : '');
  ul.hidden = !ul.innerHTML; $('.ch-srch').setAttribute('aria-expanded', !ul.hidden);
}
function chGo(sym, label) {
  $('#chQ').value = ''; $('#chSug').hidden = true; $('.ch-srch').setAttribute('aria-expanded', false);
  $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s === sym));
  chart(sym); $('#tvChart').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// fon grafiği: KAP aylık raporlarındaki ay sonu pay fiyatları (günlük fiyat yalnızca TEFAS'ta)
var fonChRng = 36;
async function fonChart(code) {
  const box = document.getElementById('tvChart'); box._bc = null; box.classList.add('fch-on');
  box.innerHTML = '<p class="note fch-wait">Fon grafiği yükleniyor…</p>';
  await tfInit().catch(() => null);
  const fp = await loadFP(code).catch(() => null);
  if (chSym !== 'FON:' + code) return;
  const r = tf && tf.by && tf.by.get(code), M = ((fp && fp.m) || []).filter(x => x[3]);
  const name = r ? r[1] : code, kind = r ? (r[6] === 'E' ? 'Emeklilik fonu (BES)' : r[5] ? 'Serbest fon' : 'Yatırım fonu') : 'Fon';
  const last = M[M.length - 1], pc = v => v == null ? '<span class="mute">—</span>' : `<span class="chg ${v >= 0 ? 'up' : 'down'}">${fmtPct(v)}</span>`;
  const head = `<div class="fch-h"><div><b>${esc(code)}</b> <small>${esc(kind)}</small><p>${esc(name)}</p></div>
    ${last ? `<div class="fch-r"><span><small>Pay fiyatı (${esc(ayAd(last[0], true))} sonu)</small><b>${fmtPx(last[3])} ₺</b></span><span><small>1 ay</small>${pc(last[4])}</span><span><small>Yılbaşı</small>${pc(last[5])}</span><span><small>1 yıl</small>${pc(last[6])}</span></div>` : ''}
    <div class="fch-a"><button type="button" class="btn small" data-fgo="${esc(code)}">Fon sayfası</button><a class="btn ghost-d small" href="${esc(tefasUrl(code))}" target="_blank" rel="noopener">TEFAS ↗</a></div></div>`;
  if (M.length < 2) {
    box.innerHTML = head + `<p class="note fch-wait">${r && r[6] === 'E' ? 'Emeklilik fonlarının fiyat ve getirileri KAP’ta yayımlanmıyor, yalnızca TEFAS’ta var.' : M.length ? 'Grafik için en az iki aylık rapor gerekiyor; fonun geçmiş raporları KAP’tan sırayla aktarılıyor.' : 'Bu fonun aylık raporları henüz işlenmedi.'} Günlük fiyat grafiği için <a href="${esc(tefasUrl(code))}" target="_blank" rel="noopener">TEFAS’ta ${esc(code)} ↗</a>.</p>`;
    return;
  }
  if (await loadLW()) {
    if (chSym !== 'FON:' + code) return;
    box.innerHTML = head + '<div class="fch-lw"></div>';
    lwShow($('.fch-lw', box), 'FON:' + code, { cmp: [], list: ['TUFE', 'XU100', 'USDTRY', 'XAUTRY'], fund: 1 });
    return;
  }
  const P = M.slice(-fonChRng - 1), W = Math.max(300, box.clientWidth || 640), H = 330, L = 8, RR = 70, T = 14, B = 26;
  const t0 = 0, t1 = P.length - 1;
  let mn = Math.min(...P.map(x => x[3])), mx = Math.max(...P.map(x => x[3])); const pad = (mx - mn) * 0.08 || mx * 0.03 || 1; mn -= pad; mx += pad;
  const X = i => L + (i - t0) / ((t1 - t0) || 1) * (W - L - RR), Y = v => T + (mx - v) / (mx - mn) * (H - T - B);
  let g = niceTicks(mn, mx).map(v => `<line x1="${L}" x2="${W - RR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="bc-grid"/><text x="${W - RR + 6}" y="${(Y(v) + 4).toFixed(1)}" class="bc-ax">${fmtPx(v)}</text>`).join('');
  const step = Math.max(1, Math.ceil(P.length / Math.max(2, Math.floor((W - L - RR) / 70))));
  P.forEach((x, i) => { if ((i % step === 0 && t1 - i >= step * 0.6) || i === t1) g += `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === t1 ? 'end' : 'middle'}" class="bc-ax">${esc(ayAd(x[0], true))}</text>`; });
  const up = P[t1][3] >= P[0][3], col = up ? 'var(--cu,#0f8a5f)' : 'var(--cd,#c8243f)', pts = P.map((x, i) => `${X(i).toFixed(1)},${Y(x[3]).toFixed(1)}`).join(' ');
  g += `<polygon points="${X(0).toFixed(1)},${H - B} ${pts} ${X(t1).toFixed(1)},${H - B}" fill="${col}" opacity=".08"/><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.2"/>`;
  g += P.map((x, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(x[3]).toFixed(1)}" r="2.6" fill="var(--card)" stroke="${col}" stroke-width="1.6"><title>${esc(ayAd(x[0]))}: ${fmtPx(x[3])} ₺</title></circle>`).join('');
  const chg = (P[t1][3] / P[0][3] - 1) * 100;
  box.innerHTML = head + `<div class="fch-bar"><div class="seg2" role="group" aria-label="Dönem">${[[12, '1 yıl'], [36, '3 yıl'], [60, '5 yıl']].map(([n, l]) => `<button type="button" data-fr="${n}" class="${n === fonChRng ? 'on' : ''}">${l}</button>`).join('')}</div><span>${esc(ayAd(P[0][0], true))} – ${esc(ayAd(P[t1][0], true))}: ${pc(chg)}</span></div>
    <svg class="fch-svg" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(code)} ay sonu pay fiyatı">${g}</svg>
    <p class="note fch-n">Ay sonu pay fiyatları (KAP aylık portföy raporları). Günlük fiyat yalnızca TEFAS’ta yayımlanır.</p>`;
}
document.getElementById('tvChart').addEventListener('click', e => {
  const b = e.target.closest('[data-fr]'); if (b && /^FON:/.test(chSym)) { fonChRng = +b.dataset.fr; fonChart(chSym.slice(4)); return; }
  const f = e.target.closest('[data-fgo]'); if (f) openFund(f.dataset.fgo);
});
$('#chQ').addEventListener('focus', () => { bvStart(); const re = () => { if (document.activeElement === $('#chQ')) chSugShow(); }; loadBist().then(re); tfInit().then(re).catch(() => {}); });
$('#chQ').addEventListener('input', chSugShow);
$('#chQ').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!chSugL.length) return; e.preventDefault(); chSugI = (chSugI + (e.key === 'ArrowDown' ? 1 : chSugL.length - 1)) % chSugL.length; $$('#chSug li').forEach((li, i) => { li.classList.toggle('on', i === chSugI); li.setAttribute('aria-selected', i === chSugI); }); }
  else if (e.key === 'Enter') { e.preventDefault(); if (chSugL[chSugI]) chGo(chSugL[chSugI][1]); }
  else if (e.key === 'Escape') { $('#chSug').hidden = true; }
});
$('#chSug').addEventListener('mousedown', e => { const li = e.target.closest('li[data-sym]'); if (li) { e.preventDefault(); chGo(li.dataset.sym); } });
$('#chQ').addEventListener('blur', () => setTimeout(() => { $('#chSug').hidden = true; }, 150));
{ // ilk grafik: kayıtlı piyasa alanının ilk sekmesi
  const a0 = null;
  const c0 = { us: 'FOREXCOM:NSXUSD', etf: 'AMEX:SPY', fon: 'BIST:USDTRY', kripto: 'BINANCE:BTCUSDT' }[a0] || 'BIST:XU100';
  chart(c0); $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s === c0));
}
$('#chartTabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#chartTabs button').forEach(x => x.classList.toggle('on', x === b));
  chart(b.dataset.s);
});
tv('tvHeat', 'stock-heatmap', { dataSource: 'NASDAQ100', blockSize: 'market_cap_basic', blockColor: 'change', grouping: 'sector', hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, width: '100%', height: '100%' });
tv('tvHot', 'hotlists', { exchange: 'US', showChart: true, width: '100%', height: '100%', isTransparent: false, plotLineColorGrowing: '#0f8a5f', plotLineColorFalling: '#c8243f', gridLineColor: 'rgba(41,98,255,0.06)', scaleFontColor: '#6f5960', belowLineFillColorGrowing: 'rgba(15,138,95,0.12)', belowLineFillColorFalling: 'rgba(200,36,63,0.12)', symbolActiveColor: 'rgba(41,98,255,0.08)' });
tv('tvNewsCrypto', 'timeline', { feedMode: 'market', market: 'crypto', isTransparent: true, displayMode: 'regular', width: '100%', height: '100%' });
tv('tvNewsStock', 'timeline', { feedMode: 'market', market: 'stock', isTransparent: true, displayMode: 'regular', width: '100%', height: '100%' });

/* ---------- canlı kripto fiyatları: Binance'teki tüm USDT pariteleri, yedek CoinGecko ---------- */
const COLORS = { BTC: '#f2931a', ETH: '#5b6dd8', SOL: '#14a37f', BNB: '#d9a400', XRP: '#23292f', DOGE: '#b89a35', ADA: '#0033ad', AVAX: '#e84142', LINK: '#2a5ada', LTC: '#345d9d', TRX: '#c4232f', DOT: '#e6007a', TON: '#0098ea', SHIB: '#e4572e', PEPE: '#3c9a3c', USDC: '#2775ca' };
const NAMES = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', BNB: 'BNB', XRP: 'XRP', DOGE: 'Dogecoin', ADA: 'Cardano', AVAX: 'Avalanche', LINK: 'Chainlink', LTC: 'Litecoin', TRX: 'TRON', DOT: 'Polkadot', TON: 'Toncoin', SHIB: 'Shiba Inu', PEPE: 'Pepe', SUI: 'Sui', NEAR: 'NEAR Protocol', APT: 'Aptos', ARB: 'Arbitrum', OP: 'Optimism', UNI: 'Uniswap', AAVE: 'Aave', ATOM: 'Cosmos', FIL: 'Filecoin', ETC: 'Ethereum Classic', BCH: 'Bitcoin Cash', XLM: 'Stellar', HBAR: 'Hedera', ICP: 'Internet Computer', INJ: 'Injective', FET: 'Fetch.ai', RENDER: 'Render', WIF: 'dogwifhat', BONK: 'Bonk', FLOKI: 'Floki', TAO: 'Bittensor', SEI: 'Sei', TIA: 'Celestia', ENA: 'Ethena', ONDO: 'Ondo', WLD: 'Worldcoin', JUP: 'Jupiter', TRUMP: 'Official Trump', USDC: 'USD Coin', FDUSD: 'First Digital USD' };
const TOP = ['BTC', 'ETH', 'XRP', 'BNB', 'SOL', 'DOGE', 'TRX', 'ADA', 'LINK', 'AVAX', 'SUI', 'XLM', 'TON', 'HBAR', 'BCH', 'SHIB', 'LTC', 'DOT'];
const prices = {};      // 'BTC' -> {p, c, h, l, q}
const cgMeta = {};      // 'BTC' -> {name, rank}
let usdtry = null, cryptoSrc = '', cryptoAt = 0;
const status = $('#status');
const setStatus = s => {
  status.className = 'status ' + (s === 'live' ? 'live' : s === 'err' ? 'err' : '');
  $('span', status).textContent = s === 'live' ? 'Canlı' : s === 'err' ? 'Yeniden bağlanıyor' : 'Bağlanıyor';
};
const coinName = s => cgMeta[s]?.name || NAMES[s] || s;
const coinColor = s => COLORS[s] || `hsl(${[...s].reduce((a, c) => a + c.charCodeAt(0) * 37, 0) % 360} 42% 36%)`;
const rankOf = s => cgMeta[s]?.rank ?? (TOP.includes(s) ? TOP.indexOf(s) + 1 : 1e6);
/* logolar: hisse için FMP → Parqet, kripto için CoinGecko → açık kaynak ikon seti; hiçbiri yoksa baş harfler */
const logoMemo = new Map();
const logoUrls = (s, coin) => coin
  ? [cgMeta[s]?.img, `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${s.toLowerCase()}.png`].filter(Boolean)
  : [`https://financialmodelingprep.com/image-stock/${s.replace('.', '-')}.png`, `https://assets.parqet.com/logos/symbol/${encodeURIComponent(s)}?format=png`];
function logo(s, coin, cls = '') {
  const key = (coin ? 'c:' : 's:') + s, memo = logoMemo.get(key);
  const label = esc(s.replace(/[^A-Z0-9]/gi, '').slice(0, coin ? 3 : 2));
  if (memo === 'none') return `<span class="lg txt ${cls}" style="--c:${coinColor(s)}" data-t="${label}" aria-hidden="true"></span>`;
  const urls = memo ? [memo] : logoUrls(s, coin);
  return `<span class="lg ${cls}" style="--c:${coinColor(s)}" data-t="${label}" aria-hidden="true"><img class="lgi" src="${esc(urls[0])}" data-k="${esc(key)}" data-f="${esc(urls.slice(1).join('|'))}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
}
document.addEventListener('error', e => {
  const i = e.target;
  if (!(i instanceof HTMLImageElement) || !i.classList.contains('lgi')) return;
  const rest = (i.dataset.f || '').split('|').filter(Boolean);
  if (rest.length) { i.dataset.f = rest.slice(1).join('|'); i.src = rest[0]; return; }
  logoMemo.set(i.dataset.k, 'none');
  i.parentElement.classList.add('txt'); i.remove();
}, true);
document.addEventListener('load', e => {
  const i = e.target;
  if (i instanceof HTMLImageElement && i.classList.contains('lgi') && !logoMemo.has(i.dataset.k)) logoMemo.set(i.dataset.k, i.currentSrc || i.src);
}, true);

let lastLive = 0;
const srcLabel = src => src === 'CoinGecko' ? 'CoinGecko, dakikalık' : `${src}, saniyelik`;
function afterPrices(prevBTC) {
  cryptoAt = Date.now();
  if (cryptoSrc === 'CoinGecko') { if (Date.now() - lastLive > 15000) { status.className = 'status live'; $('span', status).textContent = 'Dakikalık'; } }
  else { lastLive = Date.now(); setStatus('live'); }
  if (prices.BTC) { renderHeroCard(prevBTC); hero.live(prices.BTC.p); }
  scheduleCrypto(); schedulePortfolio();
}
/* Günlük değişim TradingView gibi gün açılışına göre (UTC 00:00 = TSİ 03:00), 24 saatlik kayan pencereye göre değil. */
const dayOpen = {};
let dayOpenDay = '', dayOpenBusy = false;
async function loadDayOpen() {
  const today = new Date().toISOString().slice(0, 10);
  if (dayOpenBusy) return;
  if (today !== dayOpenDay) { for (const k in dayOpen) delete dayOpen[k]; dayOpenDay = today; }
  const need = Object.keys(prices).filter(s => prices[s].src === 'Binance' && !dayOpen[s]);
  if (!need.length) return;
  dayOpenBusy = true;
  try {
    for (let i = 0; i < need.length; i += 100) {
      const syms = JSON.stringify(need.slice(i, i + 100).map(s => s + 'USDT'));
      try {
        const rows = await binance(`/api/v3/ticker/tradingDay?type=MINI&symbols=${encodeURIComponent(syms)}`);
        if (Array.isArray(rows)) rows.forEach(r => { if (+r.openPrice) dayOpen[r.symbol.slice(0, -4)] = +r.openPrice; });
      } catch { /* bu grup sonra yeniden denenir */ }
    }
  } finally { dayOpenBusy = false; }
}
setInterval(loadDayOpen, 60000);
function ingestBinance(list, mini) {
  const prevBTC = prices.BTC?.p;
  for (const d of list) {
    const sym = mini ? d.s : d.symbol;
    const last = +(mini ? d.c : d.lastPrice);
    if (sym === 'USDTTRY') { usdtry = last; continue; }
    if (!sym || !sym.endsWith('USDT')) continue;
    const s = sym.slice(0, -4);
    if (!s || (s.length > 4 && /(UP|DOWN|BULL|BEAR)$/.test(s))) continue;
    if (!mini && (+d.count === 0 || !last)) continue;
    if (last) BIN_SET.add(s);
    const o = dayOpen[s] || +(mini ? d.o : d.openPrice);
    const cur = prices[s];
    if (cur && cur.tAt && Date.now() - cur.tAt < 3000) {   // işlem akışı daha taze: fiyatı ezme
      Object.assign(cur, { h: +(mini ? d.h : d.highPrice), l: +(mini ? d.l : d.lowPrice), q: +(mini ? d.q : d.quoteVolume) });
      continue;
    }
    prices[s] = { p: last, c: o ? (last - o) / o * 100 : 0, h: +(mini ? d.h : d.highPrice), l: +(mini ? d.l : d.lowPrice), q: +(mini ? d.q : d.quoteVolume), src: 'Binance', at: Date.now() };
  }
  cryptoSrc = 'Binance';
  if (dayOpenDay !== new Date().toISOString().slice(0, 10) || !dayOpenDay) loadDayOpen();
  afterPrices(prevBTC);
}
liveSocket(['!miniTicker@arr'], m => Array.isArray(m.data) && ingestBinance(m.data, true), st => { if (st === 'err' && Date.now() - lastLive < 15000) return; if (st === 'live' && cryptoSrc !== 'Binance') return; setStatus(st); });
binance('/api/v3/ticker/24hr').then(j => Array.isArray(j) && ingestBinance(j, false)).catch(() => {});

async function coingecko(usePrices) {
  try {
    let j = [];
    for (let pg = 1; pg <= 4; pg++) {
      if (pg > 1) await new Promise(ok => setTimeout(ok, 2500));
      let r = null; try { r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${pg}&price_change_percentage=7d,30d,1y`); } catch { r = null; }
      if (!r || !r.ok) { if (pg === 1) return; break; }
      const part = await r.json(); if (!Array.isArray(part) || !part.length) break;
      j = j.concat(part);
    }
    const prevBTC = prices.BTC?.p, seen = new Set();
    j.forEach((c, i) => {
      const s = String(c.symbol || '').toUpperCase();
      if (!s || seen.has(s)) return;
      seen.add(s);
      cgMeta[s] = { cp: c.current_price || null, cc: c.price_change_percentage_24h ?? null, cv: c.total_volume || null, ch: c.high_24h || null, cl: c.low_24h || null, name: c.name, rank: c.market_cap_rank || i + 1, img: /^https:\/\//.test(c.image || '') ? c.image : '', cap: c.market_cap || null, p7: c.price_change_percentage_7d_in_currency ?? null, p30: c.price_change_percentage_30d_in_currency ?? null, p1y: c.price_change_percentage_1y_in_currency ?? null, athd: c.ath_change_percentage ?? null };
      const cur = prices[s];
      if (usePrices && c.current_price && !(cur && cur.src !== 'CoinGecko' && Date.now() - cur.at < 60000)) prices[s] = { p: c.current_price, c: c.price_change_percentage_24h || 0, h: c.high_24h, l: c.low_24h, q: c.total_volume, src: 'CoinGecko', at: Date.now() };
    });
    if (usePrices) {
      if (cryptoSrc !== 'OKX' && cryptoSrc !== 'Binance') cryptoSrc = 'CoinGecko';
      try { const t = await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=try')).json(); if (t.tether?.try) usdtry = t.tether.try; } catch {}
      afterPrices(prevBTC);
    } else scheduleCrypto();
  } catch { /* CoinGecko ulaşılamadı */ }
}
coingecko(false);
/* Binance'e ulaşılamazsa: OKX'ten saniyelik (ana coinler) + CoinGecko'dan dakikalık (ilk 250) */
const OKX_COINS = TOP.concat(['PEPE', 'NEAR', 'APT', 'ARB', 'OP', 'UNI', 'AAVE', 'ATOM', 'FIL', 'ETC', 'WIF', 'TAO', 'ENA', 'ONDO', 'WLD', 'TRUMP', 'INJ', 'SEI', 'BONK', 'FLOKI']);
function okxTickers() {
  let ws, ping;
  try { ws = new WebSocket('wss://ws.okx.com:8443/ws/v5/public'); } catch { return; }
  ws.onopen = () => {
    ws.send(JSON.stringify({ op: 'subscribe', args: OKX_COINS.map(c => ({ channel: 'tickers', instId: c + '-USDT' })) }));
    ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 20000);
  };
  ws.onmessage = e => {
    if (e.data === 'pong' || cryptoSrc === 'Binance') return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (!m.data || !m.arg || m.arg.channel !== 'tickers') return;
    const prevBTC = prices.BTC?.p;
    for (const d of m.data) {
      const c = String(d.instId).replace('-USDT', ''), last = +d.last, o = +d.sodUtc0 || +d.open24h;
      if (last) prices[c] = { p: last, c: o ? (last - o) / o * 100 : 0, h: +d.high24h, l: +d.low24h, q: +d.volCcy24h, src: 'OKX', at: Date.now() };
    }
    cryptoSrc = 'OKX';
    afterPrices(prevBTC);
  };
  ws.onclose = () => { clearInterval(ping); if (cryptoSrc !== 'Binance') setTimeout(okxTickers, 4000); };
}
setTimeout(() => {
  if (cryptoSrc === 'Binance') return;
  okxTickers();
  coingecko(true);
  const cgT = setInterval(() => { if (cryptoSrc === 'Binance') clearInterval(cgT); else coingecko(true); }, 45000);
}, 7000);
setTimeout(() => { if (!prices.BTC) { $('#blocked').hidden = false; setStatus('err'); $('span', status).textContent = 'Veri yok'; } }, 16000);

function renderHeroCard(prev) {
  const b = prices.BTC; if (!b) return;
  $('#blocked').hidden = true;
  const card = $('#qBTC');
  const px = $('[data-f=px]', card);
  px.textContent = '$' + fmtPx(b.p);
  if (prev && prev !== b.p) { px.classList.remove('up', 'down'); px.classList.add(b.p > prev ? 'up' : 'down'); clearTimeout(px._t); px._t = setTimeout(() => px.classList.remove('up', 'down'), 700); }
  const ch = $('[data-f=chg]', card);
  ch.textContent = fmtPct(b.c); ch.className = 'chg ' + (b.c >= 0 ? 'up' : 'down');
  $('[data-f=hi]', card).textContent = '$' + fmtPx(b.h);
  $('[data-f=lo]', card).textContent = '$' + fmtPx(b.l);
  $('[data-f=vol]', card).textContent = '$' + fmtBig(b.q);
  $('[data-f=try]', card).textContent = usdtry ? '₺' + fmtBig(b.p * usdtry) : '—';
  $('#updBTC').textContent = `Son güncelleme ${hhmmss(b.at || Date.now())} · ${srcLabel(b.src || cryptoSrc)}`;
  $('#qBTC small').textContent = `BTC / USDT · ${b.src || cryptoSrc}`;
  if (document.body.dataset.area === 'kripto') document.title = `$${fmtPx(b.p)} BTC · Sinanla Finans`;
}

/* kripto tabloları */
let cLimit = 50, cTimer = null;
const scheduleCrypto = () => { if (!cTimer) cTimer = setTimeout(() => { cTimer = null; renderCrypto(); }, 1000); };
const coinRow = (s, i, full) => {
  const v = prices[s];
  return `<tr data-s="${esc(s)}" tabindex="0">
    ${full ? `<td class="hide-m num">${i + 1}</td>` : ''}
    <td><span class="asset">${logo(s, true, 'sm')}<span>${esc(coinName(s))}<small>${esc(s)}</small></span></span></td>
    <td class="num cpx">${esc(fmtPx(v.p))}</td><td class="num cch ${v.c >= 0 ? 'up-t' : 'down-t'}">${esc(fmtPct(v.c))}</td>
    ${full ? `<td class="num hide-s">${esc(fmtPx(v.h))}</td><td class="num hide-s">${esc(fmtPx(v.l))}</td><td class="num hide-s">${esc(fmtBig(v.q))}</td>` : ''}
    ${full ? `<td class="num hide-m">${usdtry ? '₺' + esc(fmtPx(v.p * usdtry)) : '—'}</td>` : ''}
  </tr>`;
};
/* İlk sıradaki coinler her işlemde güncellenir: tablo ile grafik aynı anda aynı fiyatı gösterir. */
const FAST = TOP.slice(0, 12), fastDirty = new Set();
let fastT = null;
liveSocket(FAST.map(c => c.toLowerCase() + 'usdt@aggTrade'), m => {
  const d = m.data; if (!d || !d.s || !d.p) return;
  const c = d.s.slice(0, -4), v = prices[c], p = +d.p;
  if (!v || v.src !== 'Binance' || !p) return;
  const o = dayOpen[c] || v.p / (1 + v.c / 100);
  if (c === 'BTC' && fastPrevBTC == null) fastPrevBTC = v.p;
  v.p = p; if (o) v.c = (p - o) / o * 100; v.at = v.tAt = Date.now();
  fastDirty.add(c);
  if (!fastT) fastT = setTimeout(paintFast, 250);
});
let fastPrevBTC = null;
function paintFast() {
  fastT = null;
  for (const c of fastDirty) {
    const v = prices[c];
    $$(`#cryptoRows tr[data-s="${c}"], #cRows tr[data-s="${c}"]`).forEach(tr => {
      const a = tr.querySelector('.cpx'), b = tr.querySelector('.cch');
      if (a) a.textContent = fmtPx(v.p);
      if (b) { b.textContent = fmtPct(v.c); b.className = 'num cch ' + (v.c >= 0 ? 'up-t' : 'down-t'); }
    });
  }
  if (fastDirty.has('BTC')) { renderHeroCard(fastPrevBTC); hero.live(prices.BTC.p); fastPrevBTC = null; }
  fastDirty.clear();
}
function renderCrypto() {
  const all = Object.keys(prices);
  if (!all.length) return;
  const byMc = (a, b) => rankOf(a) - rankOf(b) || prices[b].q - prices[a].q;
  $('#cryptoRows').innerHTML = all.slice().sort(byMc).slice(0, 10).map((s, i) => coinRow(s, i, false)).join('');
  const q = $('#cSearch').value.trim().toLowerCase(), sort = $('#cSort').value;
  let list = q ? all.filter(s => s.toLowerCase().includes(q) || coinName(s).toLowerCase().includes(q)) : all;
  const cmp = { mc: byMc, vol: (a, b) => prices[b].q - prices[a].q, up: (a, b) => prices[b].c - prices[a].c, down: (a, b) => prices[a].c - prices[b].c, az: (a, b) => a.localeCompare(b) }[sort];
  list.sort(q ? (a, b) => (b.toLowerCase() === q) - (a.toLowerCase() === q) || (b.toLowerCase().startsWith(q)) - (a.toLowerCase().startsWith(q)) || cmp(a, b) : cmp);
  $('#cRows').innerHTML = list.length ? list.slice(0, cLimit).map((s, i) => coinRow(s, i, true)).join('') : '<tr><td colspan="8" class="note">Bu aramaya uyan coin yok.</td></tr>';
  $('#cMore').hidden = list.length <= cLimit;
  $('#cCount').textContent = `${F[0].format(list.length)} coin`;
  $('#cMeta').textContent = cryptoSrc === 'Binance'
    ? `Binance’te işlem gören ${F[0].format(all.length)} coin, saniyelik. Son güncelleme ${hhmmss(cryptoAt)}.`
    : `${F[0].format(all.length)} coin. Binance’e ulaşılamadığı için ana coinler OKX’ten saniyelik, diğerleri CoinGecko’dan dakikalık güncellenir. Son güncelleme ${hhmmss(cryptoAt)}.`;
}
$('#cSearch').addEventListener('input', () => { cLimit = 50; renderCrypto(); });
$('#cSort').addEventListener('change', () => { cLimit = 50; renderCrypto(); });
$('#cMore').addEventListener('click', () => { cLimit += 100; renderCrypto(); });
const pickRow = tr => {
  if (!tr) return;
  const s = tr.dataset.s, v = s.toLowerCase() + 'usdt';
  const sel = $('#flowSym');
  if (![...sel.options].some(o => o.value === v)) sel.add(new Option(`${coinName(s)} (${s})`, v));
  sel.value = v; sel.dispatchEvent(new Event('change'));
  location.hash = 'alim-satim';
};
for (const id of ['#cryptoRows', '#cRows']) {
  $(id).addEventListener('click', e => pickRow(e.target.closest('tr[data-s]')));
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') pickRow(e.target.closest('tr[data-s]')); });
}

/* ---------- hero görseli: mum grafiği şehri + canlı BTC çizgisi ---------- */
const hero = (() => {
  const box = $('#heroFig');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  box.appendChild(svg);
  let pts = [];      // [t, close]
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    const pb = parseFloat(getComputedStyle($('.hero-in')).paddingBottom) || 200;
    const Z = Math.max(140, pb - 24);
    let seed = 7;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    let out = `<defs>
      <linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <radialGradient id="glow"><stop offset="0" stop-color="#ffd9e1" stop-opacity=".9"/><stop offset="1" stop-color="#ffd9e1" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="${W * 0.82}" cy="${H * 0.12}" r="${Math.max(W, H) * 0.28}" fill="url(#glow)" opacity=".18"/>`;
    // üç katman mum-kule
    const layers = [
      { k: 0.95, w: 34, fill: 'rgba(255,255,255,.05)', edge: 'rgba(255,255,255,.08)', win: 0 },
      { k: 0.7, w: 44, fill: 'rgba(40,2,12,.35)', edge: 'rgba(255,255,255,.10)', win: 0.10 },
      { k: 0.45, w: 56, fill: '#2a030d', edge: 'rgba(244,185,198,.35)', win: 0.22 }
    ];
    layers.forEach((L, li) => {
      let x = -rnd() * L.w;
      while (x < W) {
        const w = L.w * (0.6 + rnd() * 0.7), h = Z * L.k * (0.25 + rnd() * 0.75);
        const y = H - h, wick = 8 + rnd() * 26;
        out += `<line x1="${x + w / 2}" y1="${y - wick}" x2="${x + w / 2}" y2="${y}" stroke="${L.edge}" stroke-width="2"/>`;
        out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${L.fill}"/>`;
        out += `<rect x="${x}" y="${y}" width="2" height="${h}" fill="${L.edge}"/>`;
        if (L.win) {
          for (let wy = y + 10; wy < H - 8; wy += 13) for (let wx = x + 7; wx < x + w - 9; wx += 11)
            if (rnd() < L.win) out += `<rect x="${wx}" y="${wy}" width="5" height="6" fill="${rnd() < 0.5 ? '#b7c8ff' : '#ffe9b0'}" opacity="${0.35 + rnd() * 0.5}"/>`;
        }
        x += w + 4 + rnd() * (li === 2 ? 26 : 10);
      }
    });
    // canlı fiyat çizgisi
    if (pts.length > 2) {
      const top = H - Z, bot = H - Z * 0.3, x0 = W * 0.04, x1 = W - Math.max(90, W * 0.1);
      const vs = pts.map(p => p[1]), mn = Math.min(...vs), mx = Math.max(...vs), rg = (mx - mn) || 1;
      const X = i => x0 + (x1 - x0) * i / (pts.length - 1), Y = v => bot - (bot - top) * (v - mn) / rg;
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
      const lx = X(pts.length - 1), ly = Y(pts[pts.length - 1][1]);
      out += `<path d="${d}L${lx},${H}L${x0},${H}Z" fill="url(#hg)"/>`;
      out += `<path d="${d}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`;
      out += `<circle cx="${lx}" cy="${ly}" r="14" fill="#fff" opacity=".18"><animate attributeName="r" values="8;18;8" dur="2s" repeatCount="indefinite"/></circle><circle cx="${lx}" cy="${ly}" r="5" fill="#fff"/>`;
      out += `<text x="${lx + 12}" y="${ly - 12}" fill="#fff" font-size="15" font-weight="700" font-family="'Plus Jakarta Sans',sans-serif" style="paint-order:stroke;stroke:#4a0717;stroke-width:4px">$${esc(fmtPx(pts[pts.length - 1][1]))}</text>`;
      out += `<text x="${x0}" y="${top - 14}" fill="#b7c8ff" font-size="13" font-family="'Plus Jakarta Sans',sans-serif">Bitcoin · son 12 saat, canlı</text>`;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
  };
  const heroRO = new ResizeObserver(draw); heroRO.observe(box);
  let pending = false;
  return {
    seed(rows) { pts = rows; draw(); },
    live(p) {
      if (!pts.length) return;
      const now = Date.now(), last = pts[pts.length - 1];
      if (now - last[0] >= 300000) { pts.push([now, p]); if (pts.length > 144) pts.shift(); } else last[1] = p;
      if (!pending) { pending = true; setTimeout(() => { pending = false; draw(); }, 1000); }
    }
  };
})();
binance('/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=144')
  .then(k => hero.seed(k.map(r => [r[0], +r[4]])))
  .catch(async () => {
    try {
      const j = await (await fetch('https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=1')).json();
      const pts = j.prices || [];
      hero.seed(pts.filter((_, i) => i % 2 === 0).slice(-144).map(p => [p[0], p[1]]));
    } catch { /* grafik verisi yok */ }
  });

/* ---------- alım-satım akışı ---------- */
const flow = { sym: 'btcusdt', paused: false, buf: [], win: [], wb: 0, ws: 0, n: 0, max: null, sock: null, rows: [] };
const whaleMin = () => +$('#whaleMin').value;
const tradeBody = $('#tradeRows'), whaleList = $('#whaleList');
const ARROW = (b) => `<svg class="whale-ico" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17" fill="${b ? '#e6f5ee' : '#fbe6ea'}"/><path d="${b ? 'M17 24V10m-6 6l6-6 6 6' : 'M17 10v14m-6-6l6 6 6-6'}" fill="none" stroke="${b ? '#0f8a5f' : '#c8243f'}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function startFlow() {
  if (flow.sock) flow.sock.close();
  Object.assign(flow, { buf: [], win: [], wb: 0, ws: 0, n: 0, max: null, rows: [] });
  tradeBody.innerHTML = '<tr><td colspan="5" class="note">İşlemler bekleniyor…</td></tr>';
  whaleList.innerHTML = '<li class="empty">Eşiği aşan işlem bekleniyor…</li>';
  $('#asks').innerHTML = $('#bids').innerHTML = ''; $('#spread').textContent = '—';
  renderPressure();
  $('#stSrc').textContent = 'bağlanıyor…';
  flow.sock = flowSocket(flow.sym, onTrade, onDepth, src => { $('#stSrc').textContent = src; });
}
/* işlem akışı kaynakları: Binance (2 adres) → OKX → Coinbase; veri gelmezse sıradakine geçer */
function flowSocket(sym, onT, onD, onSrc) {
  const SRC = ['Binance', 'Binance', 'OKX', 'Coinbase'];
  const base = sym.replace(/usdt$/, '').toUpperCase();
  let idx = 0, ws = null, closed = false, got = false, timer = null, ping = null;
  const cleanup = () => { clearTimeout(timer); clearInterval(ping); if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch {} } };
  const next = () => { cleanup(); idx = (idx + 1) % SRC.length; setTimeout(open, 600); };
  const open = () => {
    if (closed) return;
    got = false;
    try {
      if (idx < 2) {
        ws = new WebSocket(`${WSS[idx]}/stream?streams=${sym}@aggTrade/${sym}@depth20@100ms`);
        ws.onmessage = e => {
          const m = JSON.parse(e.data); if (!m.data) return;
          got = true;
          if (m.stream.endsWith('aggTrade')) onT({ t: m.data.T, p: +m.data.p, q: +m.data.q, buy: !m.data.m });
          else onD({ asks: m.data.asks, bids: m.data.bids });
        };
      } else if (idx === 2) {
        ws = new WebSocket('wss://ws.okx.com:8443/ws/v5/public');
        ws.onopen = () => {
          ws.send(JSON.stringify({ op: 'subscribe', args: [{ channel: 'trades', instId: base + '-USDT' }, { channel: 'books5', instId: base + '-USDT' }] }));
          ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 20000);
        };
        ws.onmessage = e => {
          if (e.data === 'pong') return;
          const m = JSON.parse(e.data); if (!m.data || !m.arg) return;
          got = true;
          if (m.arg.channel === 'trades') m.data.forEach(d => onT({ t: +d.ts, p: +d.px, q: +d.sz, buy: d.side === 'buy' }));
          else if (m.data[0]) onD({ asks: m.data[0].asks, bids: m.data[0].bids });
        };
      } else {
        ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
        ws.onopen = () => ws.send(JSON.stringify({ type: 'subscribe', product_ids: [base + '-USD'], channels: ['matches'] }));
        ws.onmessage = e => {
          const m = JSON.parse(e.data);
          if (m.type === 'match' || m.type === 'last_match') { got = true; onT({ t: Date.parse(m.time), p: +m.price, q: +m.size, buy: m.side === 'sell' }); }
        };
      }
      onSrc(SRC[idx] + (idx === 3 ? ' (emir defteri yok)' : ''));
      ws.onerror = () => {};
      ws.onclose = () => { if (!closed) next(); };
      timer = setTimeout(() => { if (!got) next(); }, 7000);
    } catch { next(); }
  };
  open();
  return { close() { closed = true; cleanup(); } };
}
function onTrade(t) {
  t.usd = t.p * t.q; domTrade(t);
  flow.win.push(t); flow.n++;
  if (!flow.max || t.usd > flow.max.usd) flow.max = t;
  if (t.usd >= whaleMin()) {
    t.buy ? flow.wb++ : flow.ws++;
    if (!flow.paused) addWhale(t);
  }
  if (!flow.paused) flow.buf.push(t);
}
const base = () => flow.sym.replace('usdt', '').toUpperCase();
function addWhale(t) {
  if ($('.empty', whaleList)) whaleList.innerHTML = '';
  const li = document.createElement('li');
  li.className = t.buy ? 'b' : 's';
  li.innerHTML = `${ARROW(t.buy)}<b>${t.buy ? 'Alım' : 'Satım'} · $${esc(fmtBig(t.usd))}</b><b>${esc(fmtQty(t.q))} ${esc(base())}</b><small>${esc(hhmmss(t.t))} · fiyat $${esc(fmtPx(t.p))}</small>`;
  whaleList.prepend(li);
  while (whaleList.children.length > 40) whaleList.lastChild.remove();
}
function renderTrades() {
  if (!flow.buf.length) return;
  const big = whaleMin();
  flow.rows = flow.buf.slice(-20).reverse().concat(flow.rows).slice(0, 20);
  const fresh = Math.min(flow.buf.length, 20);
  flow.buf = [];
  tradeBody.innerHTML = flow.rows.map((t, i) => `<tr class="${i < fresh ? 'new' + (t.buy ? '' : ' sr') : ''}${t.usd >= big ? ' big' : ''}">
    <td>${esc(hhmmss(t.t))}</td><td><span class="side ${t.buy ? 'b' : 's'}">${t.buy ? 'Alış' : 'Satış'}</span></td>
    <td class="num ${t.buy ? 'up-t' : 'down-t'}">${esc(fmtPx(t.p))}</td><td class="num">${esc(fmtQty(t.q))}</td><td class="num">${esc(fmtBig(t.usd))}</td></tr>`).join('');
}
function renderPressure() {
  const cut = Date.now() - 300000;
  while (flow.win.length && flow.win[0].t < cut) flow.win.shift();
  let bu = 0, se = 0, bq = 0, sq = 0;
  for (const t of flow.win) { if (t.buy) { bu += t.usd; bq += t.q; } else { se += t.usd; sq += t.q; } }
  const tot = bu + se, bp = tot ? bu / tot * 100 : 50;
  $('#buyVal').textContent = tot ? '$' + fmtBig(bu) : '—';
  $('#sellVal').textContent = tot ? '$' + fmtBig(se) : '—';
  $('#buyQty').textContent = tot ? `${fmtQty(bq)} ${base()}` : '';
  $('#sellQty').textContent = tot ? `${fmtQty(sq)} ${base()}` : '';
  $('#prBuy').style.width = bp + '%'; $('#prSell').style.width = (100 - bp) + '%';
  $('#prLabel').textContent = !tot ? '—' : bp >= 55 ? `Alıcılar güçlü · %${F[0].format(bp)}` : bp <= 45 ? `Satıcılar güçlü · %${F[0].format(100 - bp)}` : 'Dengede';
  $('#stCount').textContent = F[0].format(flow.n);
  $('#stWB').textContent = F[0].format(flow.wb);
  $('#stWS').textContent = F[0].format(flow.ws);
  $('#stMax').textContent = flow.max ? `$${fmtBig(flow.max.usd)} ${flow.max.buy ? 'alım' : 'satım'}` : '—';
}
let lastDepth = null;
function onDepth(d) { lastDepth = d; }
function renderDepth() {
  const d = lastDepth; if (!d || flow.paused) return;
  const N = 10;
  const asks = d.asks.slice(0, N).map(([p, q]) => [+p, +q]);
  const bids = d.bids.slice(0, N).map(([p, q]) => [+p, +q]);
  let ca = 0, cb = 0;
  const A = asks.map(([p, q]) => [p, q, ca += q]), B = bids.map(([p, q]) => [p, q, cb += q]);
  const mx = Math.max(ca, cb) || 1;
  const row = ([p, q, c]) => `<div class="book-r" style="--w:${(c / mx * 100).toFixed(1)}%"><span>${esc(fmtPx(p))}</span><span>${esc(fmtQty(q))}</span><span>${esc(fmtQty(c))}</span></div>`;
  $('#asks').innerHTML = A.slice().reverse().map(row).join('');
  $('#bids').innerHTML = B.map(row).join('');
  if (asks[0] && bids[0]) {
    const sp = asks[0][0] - bids[0][0];
    $('#spread').textContent = `Orta fiyat $${fmtPx((asks[0][0] + bids[0][0]) / 2)} · fark ${F[2].format(sp)} (${F[4].format(sp / asks[0][0] * 100)}%)`;
  }
}
setInterval(() => { renderTrades(); renderDepth(); }, 300);
/* ---- Kademe (DOM): fiyat merdiveni; derin emir defteri REST ile 1 sn'de bir; kademeye tıklayınca alarm ---- */
const dom = { on: false, step: 0, book: null, vol: new Map(), last: null, busy: false, t: 0, sym: '' };
function domStepAuto(p) { const r = p * 0.0002, e = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map(k => k * e).find(v => v >= r) || 10 * e; }
function domTrade(t) {
  dom.last = t; const st = dom.step || domStepAuto(t.p), k = Math.round(t.p / st) * st;
  const v = dom.vol.get(k) || [0, 0]; v[t.buy ? 0 : 1] += t.q; dom.vol.set(k, v);
}
async function domFetch() {
  if (!dom.on || dom.busy || document.hidden) return; dom.busy = true;
  const b = flow.sym.replace(/usdt$/, '').toUpperCase();
  try {
    let a = null, d = null;
    try { const j = await (await fetchT(`https://www.okx.com/api/v5/market/books?instId=${b}-USDT&sz=400`, 6000)).json(); if (j.data && j.data[0]) { a = j.data[0].asks; d = j.data[0].bids; $('#domSrc').textContent = 'OKX'; } } catch { /* Binance'e geç */ }
    if (!a) { const j = await binance(`/api/v3/depth?symbol=${b}USDT&limit=500`); a = j.asks; d = j.bids; $('#domSrc').textContent = 'Binance'; }
    if (dom.sym !== flow.sym) { dom.sym = flow.sym; dom.vol.clear(); }
    dom.book = { asks: a.map(r => [+r[0], +r[1]]), bids: d.map(r => [+r[0], +r[1]]) }; domRender();
  } catch { $('#domBody').innerHTML = '<p class="note">Kademe verisi şu an alınamadı.</p>'; }
  dom.busy = false;
}
function domRender() {
  const B = dom.book; if (!B || !B.asks.length || !B.bids.length) return;
  const mid = (B.asks[0][0] + B.bids[0][0]) / 2, st = dom.step || domStepAuto(mid), R = 14;
  const lv = new Map(), add = (p, q, side) => { const k = side ? Math.ceil(p / st - 1e-9) * st : Math.floor(p / st + 1e-9) * st; const v = lv.get(+k.toFixed(10)) || [0, 0]; v[side] += q; lv.set(+k.toFixed(10), v); };
  B.bids.forEach(([p, q]) => add(p, q, 0)); B.asks.forEach(([p, q]) => add(p, q, 1));
  const c0 = Math.round(mid / st), rows = [];
  for (let i = R; i >= -R; i--) rows.push(+((c0 + i) * st).toFixed(10));
  const qs = rows.map(k => lv.get(k) || [0, 0]), mx = Math.max(...qs.flat(), 1e-12);
  const vm = Math.max(...rows.map(k => { const v = dom.vol.get(k); return v ? v[0] + v[1] : 0; }), 1e-12);
  const top = qs.map(q => Math.max(q[0], q[1])).sort((x, y) => y - x)[2] || mx;
  const lp = dom.last && dom.last.p, lk = lp ? +(Math.round(lp / st) * st).toFixed(10) : null;
  let sb = 0, sa = 0; B.bids.slice(0, 50).forEach(r => sb += r[1]); B.asks.slice(0, 50).forEach(r => sa += r[1]);
  const imb = sb + sa ? sb / (sb + sa) * 100 : 50;
  $('#domImb').innerHTML = `<span class="up-t">Alış %${F[0].format(imb)}</span><i style="--w:${imb.toFixed(1)}%"></i><span class="down-t">Satış %${F[0].format(100 - imb)}</span>`;
  $('#domBody').innerHTML = rows.map((k, i) => {
    const [bq, aq] = qs[i], v = dom.vol.get(k), vt = v ? v[0] + v[1] : 0;
    const cls = (k === lk ? ' last' : '') + (k < mid ? ' bz' : ' az') + (Math.max(bq, aq) >= top && Math.max(bq, aq) > 0 ? ' wall' : '');
    return `<div class="dom-r${cls}" data-p="${k}" tabindex="0" title="Bu fiyata alarm kur">
      <span class="dom-b" style="--w:${(bq / mx * 100).toFixed(1)}%">${bq ? esc(fmtQty(bq)) : ''}</span>
      <span class="dom-p">${esc(fmtPx(k))}</span>
      <span class="dom-a" style="--w:${(aq / mx * 100).toFixed(1)}%">${aq ? esc(fmtQty(aq)) : ''}</span>
      <span class="dom-v" style="--w:${(vt / vm * 100).toFixed(1)}%">${vt ? esc(fmtQty(vt)) : ''}</span></div>`;
  }).join('');
}
function domShow(on) {
  dom.on = on; $$('#bookMode button').forEach(b => b.classList.toggle('on', (b.dataset.bm === 'dom') === on));
  $('#bookList').hidden = on; $('#domBox').hidden = !on;
  if (on) { $('#domBody').innerHTML = '<p class="note">Kademeler yükleniyor…</p>'; domFetch(); }
}
setInterval(domFetch, 1200);
$('#bookMode').addEventListener('click', e => { const b = e.target.closest('[data-bm]'); if (b) domShow(b.dataset.bm === 'dom'); });
$('#domStep').addEventListener('change', e => { dom.step = +e.target.value; dom.vol.clear(); domRender(); });
const domAlarm = r => {
  const p = +r.dataset.p, k = 'c:' + flow.sym.replace(/usdt$/, '').toUpperCase(), now = dom.book ? (dom.book.asks[0][0] + dom.book.bids[0][0]) / 2 : dom.last ? dom.last.p : p;
  almOpen(k); $('#almVal').value = String(p); almOpSel = p >= now ? 'u' : 'd'; almOpSet = true; almOpUi(); almDirTxt();
};
$('#domBody').addEventListener('click', e => { const r = e.target.closest('.dom-r'); if (r) domAlarm(r); });
$('#domBody').addEventListener('keydown', e => { const r = e.target.closest('.dom-r'); if (r && e.key === 'Enter') domAlarm(r); });
setInterval(renderPressure, 1000);
$('#flowSym').addEventListener('change', e => { flow.sym = e.target.value; startFlow(); });
$('#pauseBtn').addEventListener('click', e => {
  flow.paused = !flow.paused;
  e.currentTarget.textContent = flow.paused ? 'Akışı sürdür' : 'Akışı durdur';
  e.currentTarget.setAttribute('aria-pressed', flow.paused);
});
startFlow();

/* ---------- Finnhub (isteğe bağlı): Nasdaq işlem bandı, hisse fiyatı, haber ---------- */
let fhKey = store.get('pvx.fh', '');
let usSock = null;
const ust = { rows: [], last: null, buy: 0, sell: 0 };
function renderUSFlow() {
  const box = $('#usFlow');
  { const pn = box.closest('.us-flow'); if (pn) pn.hidden = !fhKey; }
  if (!fhKey) {
    box.innerHTML = `<div class="us-cta"><svg viewBox="0 0 110 80" aria-hidden="true"><rect x="4" y="10" width="102" height="62" rx="10" fill="#fbe7ec"/><g fill="#2962ff">${[12, 26, 40, 54, 68, 82].map((x, i) => `<rect x="${x + 4}" y="${50 - [8, 18, 12, 28, 22, 36][i]}" width="9" height="${[8, 18, 12, 28, 22, 36][i] + 10}" rx="2" opacity="${0.45 + i * 0.1}"/>`).join('')}</g></svg>
      <div><p>Hisselerde her işlemi saniyesinde görmek için ücretsiz bir Finnhub anahtarı ekleyin. ABD borsaları alıcı/satıcı kimliği paylaşmaz; yönü fiyat hareketinden (tik kuralı) tahmin ederiz.</p><button class="btn small" id="openKey">Anahtar ekle</button></div></div>`;
    $('#openKey').onclick = () => { const s = $('#settings'); s.open = true; s.scrollIntoView({ behavior: 'smooth' }); $('#fhKey').focus(); };
    return;
  }
  const tot = ust.buy + ust.sell, bp = tot ? ust.buy / tot * 100 : 50;
  box.innerHTML = `<div class="pr-meter"><i style="width:${bp}%;background:var(--up)"></i><i style="width:${100 - bp}%;background:var(--down)"></i></div>
    <p class="note">Tahmini alım $${esc(fmtBig(ust.buy))} · tahmini satım $${esc(fmtBig(ust.sell))} (oturum açıldığından beri)</p>
    <div class="scroll"><table class="tr-table"><thead><tr><th>Saat</th><th>Yön</th><th class="r">Fiyat</th><th class="r">Adet</th><th class="r">Tutar ($)</th></tr></thead><tbody>
    ${ust.rows.length ? ust.rows.map(t => `<tr><td>${esc(hhmmss(t.t))}</td><td><span class="side ${t.buy ? 'b' : 's'}">${t.buy ? 'Alış' : 'Satış'}</span></td><td class="num">${esc(fmtPx(t.p))}</td><td class="num">${esc(fmtQty(t.v))}</td><td class="num">${esc(fmtBig(t.p * t.v))}</td></tr>`).join('') : '<tr><td colspan="5" class="note">İşlem bekleniyor. ABD seansı dışında akış durgun olabilir.</td></tr>'}
    </tbody></table></div>`;
}
function startUS() {
  if (usSock) { try { usSock.close(); } catch {} usSock = null; }
  Object.assign(ust, { rows: [], last: null, buy: 0, sell: 0 });
  renderUSFlow();
  if (!fhKey) return;
  const sym = $('#usSym').value;
  usSock = new WebSocket('wss://ws.finnhub.io?token=' + encodeURIComponent(fhKey));
  usSock.onopen = () => usSock.send(JSON.stringify({ type: 'subscribe', symbol: sym }));
  usSock.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type !== 'trade' || !m.data) return;
    for (const t of m.data) {
      const buy = ust.last == null ? true : t.p >= ust.last;
      ust.last = t.p;
      const r = { t: t.t, p: t.p, v: t.v, buy };
      buy ? ust.buy += t.p * t.v : ust.sell += t.p * t.v;
      ust.rows.unshift(r);
      stockPx[t.s] = t.p;
    }
    ust.rows = ust.rows.slice(0, 15);
  };
}
setInterval(() => { if (fhKey) renderUSFlow(); }, 700);
$('#usSym').addEventListener('change', startUS);
$('#fhKey').value = fhKey ? '••••••••' : '';
// anahtar hesaba da kaydedilir (users/{uid}.fh): her cihazda, ana ekran uygulamasında tekrar sorulmaz
function fhApply(v, msg) {
  v = typeof v === 'string' ? v.trim().slice(0, 80) : '';
  if (v === fhKey) return;
  fhKey = v; store.set('pvx.fh', v);
  $('#fhKey').value = v ? '••••••••' : '';
  if (msg) $('#keyMsg').textContent = msg;
  startUS(); if (v) pollStocks();
}
// hesapta 'k:<anahtar>' kaydı; 'k:' = kullanıcı anahtarı sildi
const fhEntry = () => fhKey ? 'k:' + fhKey : store.get('pvx.fhx', 0) ? 'k:' : null;
function fhCloud(v) { store.set('pvx.fhx', v ? 0 : 1); if (fbUser) fbSave(true); }
$('#keyForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#fhKey').value.trim();
  if (!v || v.startsWith('•')) return;
  fhApply(v); fhCloud(fhKey);
  $('#keyMsg').textContent = fbUser ? 'Anahtar kaydedildi ve hesabınıza eklendi; diğer cihazlarınızda da sorulmayacak.' : 'Anahtar bu tarayıcıya kaydedildi. Giriş yaparsanız tüm cihazlarınızda kullanılır.';
});
$('#fhClear').addEventListener('click', () => {
  fhApply(''); fhCloud('');
  $('#keyMsg').textContent = 'Anahtar silindi.';
});
startUS();


/* ---------- ABD borsası durumu ---------- */
function usMarket() {
  const now = new Date();
  const ny = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Istanbul' }));
  const diff = Math.round((ist - ny) / 60000);
  const tr = m => { m = ((m + diff) % 1440 + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const d = ny.getDay(), m = ny.getHours() * 60 + ny.getMinutes();
  const open = `TSİ ${tr(570)}–${tr(960)}`;
  if (d === 0 || d === 6) return { on: false, t: `ABD borsası kapalı (hafta sonu). Seans: hafta içi ${open}. Hisse fiyatları son kapanışı gösterir.` };
  if (m >= 570 && m < 960) return { on: true, t: `ABD borsası açık. Kapanış TSİ ${tr(960)}. Hisse fiyatları canlı.` };
  if (m >= 240 && m < 570) return { on: false, t: `ABD borsası henüz açılmadı (açılış öncesi işlemler sürüyor). Açılış TSİ ${tr(570)}. Ana seansta fiyatlar canlı akar.` };
  if (m >= 960 && m < 1200) return { on: false, t: `ABD borsası kapandı (kapanış sonrası işlemler sürüyor). Sonraki açılış TSİ ${tr(570)}.` };
  return { on: false, t: `ABD borsası kapalı. Açılış TSİ ${tr(570)}. Hisse fiyatları son kapanışı gösterir.` };
}
const paintMarket = () => {
  const s = usMarket();
  $$('[data-mstat]').forEach(el => { el.textContent = s.t; el.classList.toggle('open', s.on); });
};
paintMarket(); setInterval(paintMarket, 30000);

/* ---------- tüm ABD hisseleri ve ETF'ler ---------- */
const SECTOR_TR = { Technology: 'Teknoloji', 'Health Care': 'Sağlık', Finance: 'Finans', 'Consumer Discretionary': 'Tüketici ürünleri', Industrials: 'Sanayi', Energy: 'Enerji', 'Real Estate': 'Gayrimenkul', Utilities: 'Kamu hizmetleri', 'Basic Materials': 'Temel malzemeler', Telecommunications: 'Telekom', 'Consumer Staples': 'Temel tüketim', Miscellaneous: 'Diğer', 'Process Industries': 'Proses sanayi', 'Producer Manufacturing': 'İmalat', 'Consumer Non-Durables': 'Dayanıksız tüketim', 'Non-Energy Minerals': 'Madencilik ve metal', 'Consumer Services': 'Tüketici hizmetleri', 'Consumer Durables': 'Dayanıklı tüketim', 'Electronic Technology': 'Elektronik teknoloji', 'Technology Services': 'Teknoloji hizmetleri', 'Health Technology': 'Sağlık teknolojisi', 'Health Services': 'Sağlık hizmetleri', 'Retail Trade': 'Perakende', Transportation: 'Ulaştırma', 'Energy Minerals': 'Enerji', 'Distribution Services': 'Dağıtım', 'Industrial Services': 'Sanayi hizmetleri', 'Commercial Services': 'Ticari hizmetler', Communications: 'İletişim' };
const POP_ETF = ['SPY', 'QQQ', 'VOO', 'IVV', 'VTI', 'TQQQ', 'SQQQ', 'SOXL', 'SMH', 'IWM', 'DIA', 'SCHD', 'JEPI', 'JEPQ', 'XLK', 'XLF', 'XLE', 'VUG', 'VGT', 'ARKK', 'GLD', 'SLV', 'TLT', 'HYG', 'EEM', 'VEA', 'VWO', 'IBIT', 'FBTC', 'ETHA', 'BITO', 'GBTC', 'SOXX', 'KWEB', 'UVXY'];
const us = { data: [], bySym: new Map(), type: '', sector: '', limit: 30, sel: null };
const tvSym = r => (r[2] && r[2] !== 'CBOE' ? r[2] + ':' : '') + r[0];
const fmtCap = m => !m ? '' : m >= 1e6 ? F[2].format(m / 1e6) + '\u00a0tn\u00a0$' : m >= 1e3 ? F[2].format(m / 1e3) + '\u00a0mr\u00a0$' : F[0].format(m) + '\u00a0mn\u00a0$';
const usQuote = {};     // Finnhub önbelleği: sym -> {c, dp, t}

async function loadUS() {
  try {
    let rows = window.PVX_US;
    for (let i = 0; !rows && i < 3; i++) { try { const r = await fetchT('data/us.json' + (i ? '?r=' + i : ''), 25000); if (r.ok) rows = await r.json(); } catch { /* yeniden dene */ } }
    if (!rows) throw new Error('us');
    const rank = s => { const i = POP_ETF.indexOf(s); return i < 0 ? 1e6 : i; };
    us.data = rows.map(r => r).sort((a, b) => (b[5] - a[5]) || (rank(a[0]) - rank(b[0])) || a[0].localeCompare(b[0]));
    us.data.forEach(r => us.bySym.set(r[0], r));
    const secs = [...new Set(us.data.map(r => r[4]).filter(Boolean))].sort();
    $('#uSector').insertAdjacentHTML('beforeend', secs.map(s => `<option value="${esc(s)}">${esc(SECTOR_TR[s] || s)}</option>`).join(''));
    renderUS(); selectUS(us.sel || 'AAPL', false); openWanted();
    $('#symList').innerHTML = us.data.slice(0, 400).map(r => `<option value="${esc(r[0])}">${esc(r[1])}</option>`).join('');
  } catch { $('#uCount').textContent = 'Sembol listesi yüklenemedi. Sayfayı yenileyin.'; openWanted(); }
}
function usFiltered() {
  const q = $('#uSearch').value.trim().toUpperCase();
  let list = us.data;
  if (us.type) list = list.filter(r => r[3] === us.type);
  if (us.sector) list = list.filter(r => r[4] === us.sector);
  if (us.type === 'E' && !q) {
    const rank = s => { const i = POP_ETF.indexOf(s); return i < 0 ? 1e6 : i; };
    list = list.slice().sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
  }
  if (q) {
    const score = r => r[0] === q ? 0 : r[0].startsWith(q) ? 1 : r[1].toUpperCase().startsWith(q) ? 2 : r[1].toUpperCase().includes(q) ? 3 : 9;
    list = list.map(r => [score(r), r]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  }
  return list;
}
function renderUS() {
  if (!us.data.length) { $('#uCount').textContent = 'Hisse ve ETF listesi yükleniyor…'; $('#uRows').innerHTML = ''; return; }
  const list = usFiltered();
  $('#uCount').textContent = `${F[0].format(list.length)} sonuç · toplam ${F[0].format(us.data.length)} hisse ve ETF`;
  $('#uRows').innerHTML = list.length ? list.slice(0, us.limit).map(r => {
    const qv = usQuote[r[0]];
    return `<li><button type="button" data-s="${esc(r[0])}" class="${us.sel === r[0] ? 'on' : ''}">
      ${logo(r[0], false, 'sm')}<b>${esc(r[0])}</b><span class="nm">${esc(r[1])}</span>
      <em class="q ${qv ? (qv.dp >= 0 ? 'up-t' : 'down-t') : ''}" data-q="${esc(r[0])}">${qv ? '$' + esc(fmtPx(qv.c)) + ' ' + esc(fmtPct(qv.dp)) : ''}</em>
      <small>${esc(r[2] || 'ABD')} · ${r[3] === 'E' ? 'ETF' : 'Hisse'}${r[4] ? ' · ' + esc(SECTOR_TR[r[4]] || r[4]) : ''}${r[5] ? ' · ' + esc(fmtCap(r[5])) : ''}</small>
    </button></li>`;
  }).join('') : '<li class="empty">Bu aramaya uyan hisse veya ETF yok.</li>';
  $('#uMore').hidden = list.length <= us.limit;
  quoteVisible(list.slice(0, us.limit).map(r => r[0]));
}
let qBusy = false;
async function quoteVisible(syms) {
  if (!fhKey || qBusy) return;
  qBusy = true;
  for (const s of syms.slice(0, 20)) {
    if (usQuote[s] && Date.now() - usQuote[s].t < 60000) continue;
    try {
      const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}&token=${encodeURIComponent(fhKey)}`);
      if (r.status === 429) break;
      const j = await r.json();
      if (j.c) {
        usQuote[s] = { c: j.c, dp: j.dp || 0, t: Date.now() }; stockPx[s] = j.c;
        const el = $(`[data-q="${CSS.escape(s)}"]`);
        if (el) { el.textContent = `$${fmtPx(j.c)} ${fmtPct(j.dp || 0)}`; el.className = 'q ' + ((j.dp || 0) >= 0 ? 'up-t' : 'down-t'); }
      }
    } catch { /* atla */ }
    await new Promise(res => setTimeout(res, 1100));
  }
  qBusy = false;
}
/* Hisse haberleri: Türkçe haber az olan hisselerde İngilizce akışa geçilebilir (seçim hatırlanır). */
let newsLang = store.get('pvx.newsLang', 'tr');
const newsShown = {};
function symNews(id, r, mode) {
  newsShown[id] = [r, mode];
  const etf = r[3] === 'E';
  tv(id, 'timeline', Object.assign({ locale: newsLang, isTransparent: true, displayMode: mode, width: '100%', height: '100%' },
    etf ? { feedMode: 'market', market: 'stock' } : { feedMode: 'symbol', symbol: tvSym(r) }));
}
const paintLang = () => $$('.news-lang button').forEach(b => b.classList.toggle('on', b.dataset.l === newsLang));
document.addEventListener('click', e => {
  const b = e.target.closest('.news-lang button'); if (!b || b.dataset.l === newsLang) return;
  newsLang = b.dataset.l; store.set('pvx.newsLang', newsLang); paintLang();
  Object.entries(newsShown).forEach(([id, [r, mode]]) => symNews(id, r, mode));
});
paintLang();
function selectUS(sym, scroll) {
  const r = us.bySym.get(sym) || [sym, '', '', 'H', '', 0];
  us.sel = r[0];
  $('#dSym').innerHTML = logo(r[0], false) + esc(r[0]);
  $('#dName').textContent = [r[1], r[2], r[3] === 'E' ? 'ETF' : 'Hisse'].filter(Boolean).join(' · ');
  try { $('#dFav').innerHTML = favStar('u:' + r[0]); $('#dAlm').innerHTML = almBtn('u:' + r[0]); } catch { /* favoriler henüz hazır değil */ }
  tv('tvInfo', 'symbol-info', { symbol: tvSym(r), width: '100%', isTransparent: true });
  if (r[3] !== 'E') setTimeout(() => { usIdxTag(r[0]); usRat(r[0]); usFin(r[0]); }, 0); else { $('#dRat').hidden = true; $('#dFin').hidden = true; }
  { const ts = tvSym(r), s0 = r[0]; chartInto('tvDet', ts, () => ({ autosize: true, symbol: ts, interval: 'D', timezone: 'Europe/Istanbul', theme: THM(), style: '1', allow_symbol_change: false, hide_side_toolbar: false, calendar: false, support_host: 'https://www.tradingview.com' }), () => us.sel === s0); }
  const etf = r[3] === 'E';
  $('#dNewsH').textContent = etf ? 'ABD borsası haberleri' : 'Bu hisseyle ilgili haberler';
  symNews('tvDetNews', r, 'compact');
  $$('#uRows button').forEach(b => b.classList.toggle('on', b.dataset.s === r[0]));
  if (scroll && matchMedia('(max-width: 900px)').matches) $('.us-detail').scrollIntoView({ behavior: 'smooth' });
}
let usT = null;
$('#uSearch').addEventListener('input', () => { clearTimeout(usT); usT = setTimeout(() => { us.limit = 30; renderUS(); }, 150); });
$('#uSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { const f = usFiltered()[0]; if (f) selectUS(f[0], true); } });
$('#uType').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  us.type = b.dataset.t; us.limit = 30;
  $$('#uType button').forEach(x => x.classList.toggle('on', x === b));
  renderUS();
});
$('#uSector').addEventListener('change', e => { us.sector = e.target.value; us.limit = 30; renderUS(); });
$('#uMore').addEventListener('click', () => { us.limit += 30; renderUS(); });
$('#uRows').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (b) selectUS(b.dataset.s, true); });
$('#dPf').addEventListener('click', () => {
  const s = us.sel; if (!s) return;
  const f = $('#pfForm');
  f.querySelector('input[value=stock]').checked = true;
  f.dispatchEvent(new Event('change', { bubbles: true }));
  f.classList.add('stock');
  $('#fSym').value = s; $('#fQty').value = ''; $('#fCost').value = usQuote[s]?.c || '';
  $('#fMsg').textContent = `${s} için adet ve alış fiyatını girin.`;
  f.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#fQty').focus({ preventScroll: true });
});
/* TradingView'de tıklanan sembol sitenin içinde açılır (?tvwidgetsymbol=...) */
function openWanted() {
  const want = new URLSearchParams(location.search).get('tvwidgetsymbol');
  if (!want) return;
  const parts = want.toUpperCase().split(':'), raw = parts.pop(), ex = parts[0] || '';
  history.replaceState(null, '', location.pathname);
  const stockEx = ['', 'NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'ARCA', 'NYSEARCA', 'BATS'];
  if (stockEx.includes(ex) && us.bySym.has(raw)) {
    selectUS(raw, false);
    setTimeout(() => $('#hisseler').scrollIntoView(), 300);
  } else {
    chart(want);
    $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s.toUpperCase() === want.toUpperCase()));
    setTimeout(() => $('#piyasalar').scrollIntoView(), 300);
  }
}
selectUS('AAPL', false);
const usReady = loadUS();

function openChart(sym) {
  chartTabFor(sym);
  chart(sym);
  $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s === sym));
  $('#piyasalar').scrollIntoView({ behavior: 'smooth' });
}
for (const [id, sym] of [['#qBTC', 'BINANCE:BTCUSDT'], ['#qNDX', 'FOREXCOM:NSXUSD']]) {
  $(id).addEventListener('click', () => openChart(sym));
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') openChart(sym); });
}

/* ---------- ETF sayfası: içindeki şirketler, en ağır 5, kuruluş ---------- */
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const IDX_NAME = { SPX: 'S&P 500', NDX: 'Nasdaq-100', DJI: 'Dow Jones Sanayi Ortalaması' };
const SPDR = 'State Street (SPDR)';
const ETF_META = {
  SPY: { i: 'SPX', w: 'cap', since: '1993-01', by: SPDR }, IVV: { i: 'SPX', w: 'cap', since: '2000-05', by: 'BlackRock (iShares)' },
  VOO: { i: 'SPX', w: 'cap', since: '2010-09', by: 'Vanguard' }, RSP: { i: 'SPX', w: 'eq', since: '2003-04', by: 'Invesco' },
  QQQ: { i: 'NDX', w: 'cap', since: '1999-03', by: 'Invesco' }, QQQM: { i: 'NDX', w: 'cap', since: '2020-10', by: 'Invesco' },
  TQQQ: { i: 'NDX', w: 'cap', since: '2010-02', by: 'ProShares', lev: 'Günlük 3 kat kaldıraçlı; endeksi türev araçlarla takip eder.' },
  SQQQ: { i: 'NDX', w: 'cap', since: '2010-02', by: 'ProShares', lev: 'Günlük 3 kat ters (düşüşten kazanır); endeksi türev araçlarla takip eder.' },
  DIA: { i: 'DJI', w: 'price', since: '1998-01', by: SPDR },
  XLK: { i: 'SPX', sec: 'Bilgi teknolojileri', since: '1998-12', by: SPDR }, XLF: { i: 'SPX', sec: 'Finans', since: '1998-12', by: SPDR },
  XLV: { i: 'SPX', sec: 'Sağlık', since: '1998-12', by: SPDR }, XLY: { i: 'SPX', sec: 'Tüketici ürünleri', since: '1998-12', by: SPDR },
  XLP: { i: 'SPX', sec: 'Temel tüketim', since: '1998-12', by: SPDR }, XLE: { i: 'SPX', sec: 'Enerji', since: '1998-12', by: SPDR },
  XLI: { i: 'SPX', sec: 'Sanayi', since: '1998-12', by: SPDR }, XLB: { i: 'SPX', sec: 'Malzemeler', since: '1998-12', by: SPDR },
  XLU: { i: 'SPX', sec: 'Kamu hizmetleri', since: '1998-12', by: SPDR }, XLRE: { i: 'SPX', sec: 'Gayrimenkul', since: '2015-10', by: SPDR },
  XLC: { i: 'SPX', sec: 'İletişim hizmetleri', since: '2018-06', by: SPDR }
};
const DUAL = [['GOOGL', 'GOOG'], ['FOXA', 'FOX'], ['NWSA', 'NWS']];
let etfData = null;
const etfReady = (async () => {
  try { etfData = window.PVX_ETF || await (await fetch('data/etf.json')).json(); } catch { etfData = null; }
})();
const fmtSince = s => { const [y, m] = s.split('-'); return `${AY[+m - 1]} ${y}`; };
/* ETF'nin şirketleri ve yaklaşık ağırlıkları: [sym, ad, ağırlık%, piyasaDeğeri(mn $), kuruluş, sektör] */
function holdings(sym) {
  const m = ETF_META[sym]; if (!m || !etfData) return null;
  let rows = etfData.idx[m.i].map(r => r.slice());
  if (m.sec) rows = rows.filter(r => r[4] === m.sec);
  const syms = new Set(rows.map(r => r[0]));
  const cap = r => { const pair = DUAL.find(p => p.includes(r[0])); return pair && pair.every(x => syms.has(x)) ? r[2] / 2 : r[2]; };
  const val = r => m.w === 'eq' ? 1 : m.w === 'price' ? (r[5] || 0) : cap(r);
  const tot = rows.reduce((a, r) => a + val(r), 0) || 1;
  return rows.map(r => [r[0], r[1], val(r) / tot * 100, r[2], r[3], r[4]]).sort((a, b) => b[2] - a[2]);
}
// ETF portföyü: en ağır 30 şirket, fon sayfasındaki hisse portföyü görünümünde
function etfEq(h, m) {
  const L = h.slice(0, 30), mx = L[0][2] || 1, sum = L.reduce((a, x) => a + x[2], 0);
  const row = (x, i) => `<li data-u="${esc(x[0])}" tabindex="0"><span class="fq-n">${i + 1}.</span><span class="fq-s">${logo(x[0], false, 'sm')}<b>${esc(x[0])}</b></span>
    <span class="fq-b"><i style="width:${(x[2] / mx * 100).toFixed(1)}%"></i></span><span class="fq-w">%${F[2].format(x[2])}</span><span class="fq-r">${esc((x[5] || '').slice(0, 14))}</span></li>`;
  const half = Math.ceil(L.length / 2), R2 = L.map(row);
  return `<section class="panel fq"><div class="fq-h"><h3>Portföy dağılımı <small>(ilk ${L.length} şirket · ETF’in %${F[1].format(sum)}’i · toplam ${F[0].format(h.length)} şirket)</small></h3></div>
    <div class="fq-cols"><ol class="fq-l">${R2.slice(0, half).join('')}</ol><ol class="fq-l">${R2.slice(half).join('')}</ol></div>
    <p class="note">Ağırlıklar, ETF’in takip ettiği endeksin ${m && m.w === 'eq' ? 'eşit ağırlık' : m && m.w === 'price' ? 'fiyat ağırlığı' : 'piyasa değeri ağırlığı'} kuralıyla şirketlerin güncel verisinden hesaplanır; ihraççının günlük bildirdiği ağırlıklardan biraz farklı olabilir.</p></section>`;
}
document.addEventListener('click', e => { const li = e.target.closest('.fq-l li[data-u]'); if (li && typeof openSym === 'function') openSym(li.dataset.u); });
let eList = [], eLimit = 25, eSym = '', eHasChg = false;
/* içindeki şirketlerin toplam piyasa değeri (mn $); aynı şirketin iki hisse sınıfı bir kez sayılır */
const capTotal = rows => {
  const syms = new Set(rows.map(x => x[0]));
  return rows.reduce((a, x) => a + (DUAL.some(p => p[1] === x[0] && syms.has(p[0])) ? 0 : x[3] || 0), 0);
};
const sheet = $('#etfSheet');
function openEtf(sym) {
  const r = us.bySym.get(sym) || [sym, '', '', 'E', '', 0];
  const m = ETF_META[sym];
  eSym = sym; eLimit = 25; $('#eSearch').value = '';
  $('#eTopH').textContent = 'En ağır 5 şirket';
  $('#eTitle').innerHTML = logo(sym, false, 'lg-big') + esc(sym);
  $('#eFav').innerHTML = favStar('u:' + sym); $('#eAlm').innerHTML = almBtn('u:' + sym);
  $('#eName').textContent = r[1];
  const h = holdings(sym);
  eList = h || []; eHasChg = false;
  $('#eFq').innerHTML = h ? etfEq(h, m) : '';
  $('#eGone').hidden = true;
  const facts = [
    ['Kuruluş', m ? fmtSince(m.since) : 'Bilgi yok'],
    ['İhraççı', m ? m.by : '—'],
    ['Takip ettiği endeks', m ? IDX_NAME[m.i] + (m.sec ? ` · ${m.sec} sektörü` : '') : '—'],
    ['Şirket sayısı', h ? F[0].format(h.length) : '—'],
    ['Fon büyüklüğü', '…'],
    ['Şirketlerin toplam piyasa değeri', h ? fmtCap(capTotal(h)) : '—'],
    ['İşlem gördüğü borsa', r[2] || '—']
  ];
  $('#eFacts').innerHTML = facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd${k === 'Fon büyüklüğü' ? ' id="eNet"' : ''}>${esc(v)}</dd></div>`).join('');
  if (h) {
    const max = h[0][2] || 1;
    $('#eTop5').innerHTML = h.slice(0, 5).map((x, i) => `<li>
      <span class="rk">${i + 1}</span>
      <div class="t5-main"><div class="t5-h">${logo(x[0], false)}<div><b>${esc(x[1])}</b><small>${esc(x[0])}${x[5] ? ' · ' + esc(x[5]) : ''}</small></div></div>
        <span class="bar"><i style="width:${(x[2] / max * 100).toFixed(1)}%"></i></span></div>
      <dl><div><dt>Ağırlık</dt><dd>%${esc(F[2].format(x[2]))}</dd></div><div><dt>Piyasa değeri</dt><dd>${esc(fmtCap(x[3]) || '—')}</dd></div><div><dt>Kuruluş</dt><dd>${x[4] ? esc(x[4]) : '—'}</dd></div></dl>
    </li>`).join('');
    $('#eNote').textContent = (m.lev ? m.lev + ' ' : '') + `Şirket listesi ${IDX_NAME[m.i]} endeksinden (${etfData.asOf.split('-').reverse().join('.')}). Ağırlıklar ${m.w === 'price' ? 'hisse fiyatlarına göre (endeks fiyat ağırlıklıdır)' : m.w === 'eq' ? 'eşit dağıtılmıştır (fon eşit ağırlıklıdır)' : 'piyasa değerine göre'} yaklaşık hesaplanmıştır; fonun resmi ağırlıkları biraz farklı olabilir.`;
    $('#eAllBox').hidden = false;
    renderEtfRows();
    etfChanges(sym);
  } else {
    $('#eTop5').innerHTML = '<li class="empty">ETF bilgileri yükleniyor…</li>';
    $('#eNote').textContent = '';
    $('#eAllBox').hidden = true;
    etfExtra(sym, r);
  }
  tv('eInfo', 'symbol-info', { symbol: tvSym(r), width: '100%', isTransparent: true });
  etfChart(sym); etfReturns(sym); etfInfo(sym);
  sheet.hidden = false;
  document.body.classList.add('noscroll');
  sheet.scrollTop = 0;
  $('#eClose').focus();
}
/* ---------- listede olmayan ETF'ler: SEC portföy raporu (N-PORT), ihraççı ve tek hisseye bağlı kaldıraçlı fonlar ---------- */
const ISSUER = [
  [/^iShares/i, 'BlackRock (iShares)'], [/^Vanguard/i, 'Vanguard'], [/SPDR|^Select Sector/i, 'State Street (SPDR)'], [/^Invesco/i, 'Invesco'],
  [/^Schwab/i, 'Charles Schwab'], [/^ProShares/i, 'ProShares'], [/^Direxion/i, 'Direxion'], [/^ARK\b/i, 'ARK Invest (Cathie Wood)'],
  [/^Global X/i, 'Global X (Mirae Asset)'], [/^FT Vest|^FT Cboe/i, 'First Trust (FT Vest)'], [/^First Trust/i, 'First Trust'], [/^VanEck/i, 'VanEck'],
  [/^WisdomTree/i, 'WisdomTree'], [/^J\.? ?P\.? ?Morgan|^JPMorgan/i, 'J.P. Morgan Asset Management'], [/^Fidelity/i, 'Fidelity'],
  [/^Franklin|^Templeton/i, 'Franklin Templeton'], [/^Grayscale/i, 'Grayscale'], [/^Roundhill/i, 'Roundhill Investments'], [/^Defiance/i, 'Defiance ETFs'],
  [/^GraniteShares/i, 'GraniteShares'], [/^Tradr/i, 'Tradr ETFs'], [/^T-?Rex/i, 'REX Financial ve Tuttle Capital'], [/^REX\b/i, 'REX Financial'],
  [/^YieldMax/i, 'YieldMax (Tidal Financial)'], [/^Amplify/i, 'Amplify ETFs'], [/^Pacer/i, 'Pacer ETFs'], [/^Xtrackers/i, 'DWS (Xtrackers)'],
  [/^Goldman/i, 'Goldman Sachs Asset Management'], [/^Dimensional/i, 'Dimensional Fund Advisors'], [/^Avantis/i, 'American Century (Avantis)'],
  [/^Capital Group/i, 'Capital Group'], [/^Bitwise/i, 'Bitwise'], [/^21Shares/i, '21Shares'], [/^Simplify/i, 'Simplify Asset Management'],
  [/^KraneShares/i, 'KraneShares'], [/^Leverage Shares/i, 'Leverage Shares (Themes Management)'], [/^Themes/i, 'Themes Management'],
  [/^MicroSectors/i, 'MicroSectors (REX / BMO)'], [/^Tuttle/i, 'Tuttle Capital Management'], [/^Kurv/i, 'Kurv Investment'], [/^NEOS/i, 'NEOS Investments'],
  [/^Nuveen/i, 'Nuveen'], [/^Columbia/i, 'Columbia Threadneedle'], [/^Hartford/i, 'Hartford Funds'], [/^John Hancock/i, 'John Hancock'],
  [/^Principal/i, 'Principal'], [/^BNY/i, 'BNY Mellon'], [/^Alerian|^ALPS/i, 'ALPS'], [/^Sprott/i, 'Sprott'], [/^abrdn/i, 'abrdn'],
  [/^U\.?S\.? Global/i, 'U.S. Global Investors'], [/^Cambria/i, 'Cambria'], [/^AdvisorShares/i, 'AdvisorShares'], [/^Innovator/i, 'Innovator ETFs'],
  [/^iPath/i, 'Barclays (iPath)'], [/^Volatility Shares/i, 'Volatility Shares'], [/^Teucrium/i, 'Teucrium'], [/^United States .*Fund/i, 'USCF'],
  [/^Morgan Stanley|^Calvert/i, 'Morgan Stanley'], [/^Janus/i, 'Janus Henderson'], [/^Strive/i, 'Strive Asset Management'], [/^Matthews/i, 'Matthews Asia'],
  [/^Harbor/i, 'Harbor Capital'], [/^Putnam/i, 'Putnam'], [/^Federated/i, 'Federated Hermes'], [/^Neuberger/i, 'Neuberger Berman'],
  [/^T\.? ?Rowe/i, 'T. Rowe Price'], [/^BlackRock/i, 'BlackRock'], [/^Valkyrie|^CoinShares/i, 'CoinShares'], [/^Calamos/i, 'Calamos'],
  [/^Main\b/i, 'Main Management'], [/^Range\b/i, 'Range Fund Holdings'], [/^Ark\b/i, 'ARK Invest'], [/^Sprott/i, 'Sprott'], [/^Hashdex/i, 'Hashdex'],
  [/^Franklin/i, 'Franklin Templeton'], [/^VictoryShares|^Victory/i, 'Victory Capital'], [/^Virtus/i, 'Virtus'], [/^Xtrackers/i, 'DWS'],
  [/^Toroso|^Tidal/i, 'Tidal Financial'], [/^Rayliant/i, 'Rayliant'], [/^SoFi/i, 'SoFi'], [/^Robinhood/i, 'Robinhood'], [/^Schwab/i, 'Charles Schwab']
];
const issuerOf = (name, reg) => (ISSUER.find(([re]) => re.test(name || '')) || [0, ''])[1] || (reg ? reg + ' (fon tröstü)' : '—');
const ETF_STOP = new Set(['ETF', 'ETN', 'ETFS', 'USD', 'US', 'USA', 'AI', 'DAILY', 'LONG', 'SHORT', 'BULL', 'BEAR', 'II', 'III', 'IV', 'SPDR', 'MSCI', 'REIT', 'ESG', 'NASDAQ', 'NYSE', 'TR', 'REX', 'ARK', 'FT', 'CBOE', 'SP', 'S&P', 'UCITS', 'ADR', 'EM', 'TIPS', 'LLC', 'INC', 'CORP', 'PLUS', 'MAX', 'MINI', 'NEXT', 'GEN', 'ONE', 'ALL', 'BUY', 'SELL', 'INCOME', 'TARGET', 'SHARES']);
function singleStock(name) {
  if (!name) return null;
  const lev = name.match(/(-?\d+(?:\.\d+)?)\s*[xX]\b/);
  const short = /\b(short|bear|inverse)\b/i.test(name);
  const income = /option income|weeklypay|covered call|income strategy|option strategy/i.test(name);
  const toks = [...new Set((name.match(/\b[A-Z][A-Z0-9.]{1,5}\b/g) || []).filter(t => !ETF_STOP.has(t) && us.bySym.get(t)?.[3] === 'H'))];
  if (!toks.length || !(lev || income || /\b(daily|target)\b/i.test(name))) return null;
  let u = toks[0];
  if (toks.length > 1) {
    const near = toks.find(t => new RegExp(`(long|short|bull|bear|daily)\\s+${t.replace('.', '\\.')}\\b|\\b${t.replace('.', '\\.')}\\s+(bull|bear|option|daily|weekly)`, 'i').test(name));
    if (!near) return null;
    u = near;
  }
  return { u, x: lev ? Math.abs(+lev[1]) : 1, short, income };
}
const ASSET_TR = { EC: 'Hisse senedi', EP: 'İmtiyazlı hisse', DBT: 'Tahvil / borçlanma', STIV: 'Kısa vadeli fon (nakit)', RE: 'Gayrimenkul', COMM: 'Emtia', DE: 'Türev (hisse swap’ı vb.)', DFE: 'Türev (döviz)', DIR: 'Türev (faiz)', DCO: 'Türev (emtia)', DCR: 'Türev (kredi)', DO: 'Türev (diğer)', LON: 'Kredi', OTHER: 'Diğer', 'ABS-MBS': 'İpotekli menkul kıymet', 'ABS-O': 'Varlığa dayalı menkul', 'ABS-CBDO': 'Varlığa dayalı menkul', SN: 'Yapılandırılmış ürün' };
const nameLogo = (n, cls = '') => `<span class="lg txt ${cls}" style="--c:${coinColor(n)}" data-t="${esc(String(n).replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?')}" aria-hidden="true"></span>`;
let foundedMap = null;
const foundedOf = s => {
  if (!foundedMap) { foundedMap = new Map(); Object.values(etfData?.idx || {}).forEach(rows => rows.forEach(r => foundedMap.set(r[0], r[3]))); }
  return foundedMap.get(s) || '';
};
const niceName = n => /[a-z]/.test(n) ? n : String(n).toLowerCase().replace(/(^|[\s\-/&(.])([a-zçğıöşü])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Inc|Corp|Co|Ltd|Plc|Llc|Lp|Etf|Ag|Sa|Nv|Se)\b/g, w => w === 'Etf' ? 'ETF' : w);
const cleanCo = n => String(n).replace(/\s+(-\s+)?(Class [A-Z] )?(Common Stock|Ordinary Shares|Common Shares|Capital Stock)\b.*$/i, '').replace(/\s*\((new|the)\)/gi, '').trim();
const holdRow = (t, name, pct, cat, chg) => {
  const r = t ? us.bySym.get(t) : null;
  return [t || '', r ? cleanCo(r[1]) : niceName(name), pct, r ? r[5] : 0, t ? foundedOf(t) : '', r ? (SECTOR_TR[r[4]] || r[4] || 'Hisse senedi') : (ASSET_TR[cat] || cat || '—'), false, chg];
};
/* önceki N-PORT raporuna göre değişim: {w: şimdiki ağırlık, p: önceki ağırlık (null = yeni girdi), s: adet değişimi %} */
const holdChg = (d, h) => d?.prevRep ? { w: h[2], p: h[5] ?? null, s: h[6] ?? null } : undefined;
const fmtDate = d => String(d || '').split('-').reverse().join('.');
function chgHtml(c, big) {
  if (!c) return '<span class="hc none">—</span>';
  if (c.p == null) return '<span class="hc new">Yeni girdi</span>';
  const d = c.w - c.p, pp = F[2].format(Math.abs(d));
  const main = Math.abs(d) < 0.005 ? '<span class="hc flat">Değişmedi</span>'
    : `<span class="hc ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ −'}${pp} puan</span>`;
  const adet = c.s == null ? '' : Math.abs(c.s) < 0.05 ? 'adet aynı' : `adet ${c.s > 0 ? '+' : '−'}%${F[1].format(Math.abs(c.s))}`;
  return main + (adet ? `<small class="hc-s${c.s > 0.05 ? ' up-t' : c.s < -0.05 ? ' down-t' : ''}">${adet}</small>` : '') + (big ? `<small class="hc-s">önce %${F[2].format(c.p)}</small>` : '');
}
function renderGone(d) {
  const g = d?.prevRep ? (d.gone || []) : [];
  const el = $('#eGone');
  el.hidden = !g.length;
  el.innerHTML = g.length ? `<b>Fondan tamamen çıkanlar</b> <small>(${fmtDate(d.prevRep)} raporunda vardı, son raporda yok)</small><span class="gone-list">${g.map(x => {
    const r = x[0] ? us.bySym.get(x[0]) : null;
    return `<span class="gone">${x[0] ? logo(x[0], false, 'xs') : nameLogo(x[1], 'xs')}${esc(r ? cleanCo(r[1]) : niceName(x[1]))}<small>önce %${esc(F[2].format(x[2]))}</small></span>`;
  }).join('')}</span>` : '';
}
/* SEC'e hisse listesi vermeyen, varlığı doğrudan tutan fonlar (spot bitcoin, ether, altın, gümüş) */
function directAsset(name) {
  const c = [[/bitcoin/i, 'BTC', 'Bitcoin'], [/\bether(eum)?\b/i, 'ETH', 'Ethereum'], [/solana/i, 'SOL', 'Solana'], [/\bxrp\b/i, 'XRP', 'XRP'],
    [/litecoin/i, 'LTC', 'Litecoin'], [/dogecoin/i, 'DOGE', 'Dogecoin']].find(([re]) => re.test(name));
  if (c) return [c[1], c[2], 100, 0, '', 'Kripto para', true];
  const m = [[/\bgold\b/i, 'Altın (fiziki)'], [/\bsilver\b/i, 'Gümüş (fiziki)'], [/platinum/i, 'Platin (fiziki)'], [/palladium/i, 'Paladyum (fiziki)']].find(([re]) => re.test(name));
  return m && /trust|shares|etf/i.test(name) && !/miners?|mining/i.test(name) ? ['', m[1], 100, 0, '', 'Değerli metal', false] : null;
}
async function etfExtra(sym, r) {
  const d = await repoGet(`data/etf/${ckey(sym)}.json`);
  if (eSym !== sym) return;
  const ss = singleStock(r[1] || d?.series);
  const facts = [
    ['Kuruluş', d?.first ? fmtSince(d.first) : 'Bilgi yok'],
    ['Fonu çıkaran', issuerOf(r[1] || d?.series, d?.reg)],
    ['Takip ettiği', ss ? `${ss.u} hissesi` : '—'],
    ['Fon büyüklüğü', d?.net ? fmtCap(d.net / 1e6) : '—'],
    ['Varlık sayısı', d?.n ? F[0].format(d.n) : '—'],
    ['Şirketlerin toplam piyasa değeri', !ss && d?.capSum ? fmtCap(d.capSum) : '—'],
    ['İşlem gördüğü borsa', r[2] || '—']
  ];
  $('#eFacts').innerHTML = facts.filter(f => !(['Takip ettiği', 'Şirketlerin toplam piyasa değeri'].includes(f[0]) && f[1] === '—')).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('#eTopH').textContent = ss ? 'Bağlı olduğu hisse' : (!(d?.h || []).length && directAsset(r[1] || '')) ? 'Fonun tuttuğu varlık' : 'En büyük 5 varlık';
  let top = [];
  if (ss) {
    const u = us.bySym.get(ss.u);
    const exp = ss.income ? 100 : ss.x * 100 * (ss.short ? -1 : 1);
    top = [[ss.u, u ? u[1] : ss.u, exp, u ? u[5] : 0, foundedOf(ss.u), u ? (SECTOR_TR[u[4]] || u[4] || '') : '']];
  }
  const raw = d?.h || [];
  const eqFirst = [...raw.filter(h => h[3] === 'EC' && h[2] > 0), ...raw.filter(h => !(h[3] === 'EC' && h[2] > 0))];
  const held = eqFirst.map(h => holdRow(h[0], h[1], h[2], h[3], holdChg(d, h)));
  if (!ss) top = held.filter(x => x[2] > 0).slice(0, 5);
  const asset = !ss && !raw.length ? directAsset(r[1] || '') : null;
  if (asset) top = [asset];
  if (top.length) {
    const max = Math.max(...top.map(x => Math.abs(x[2]))) || 1;
    $('#eTop5').innerHTML = top.map((x, i) => `<li>
      <span class="rk">${i + 1}</span>
      <div class="t5-main"><div class="t5-h">${x[6] ? logo(x[0], true) : x[0] ? logo(x[0], false) : nameLogo(x[1])}<div><b>${esc(x[1])}</b><small>${esc(x[0] || '')}${x[5] ? (x[0] ? ' · ' : '') + esc(x[5]) : ''}</small></div></div>
        <span class="bar"><i style="width:${(Math.abs(x[2]) / max * 100).toFixed(1)}%"></i></span></div>
      <dl><div><dt>${ss ? 'Maruziyet' : 'Ağırlık'}</dt><dd>${x[2] < 0 ? '−' : ''}%${esc(F[2].format(Math.abs(x[2])))}</dd></div>${x[7] !== undefined ? `<div><dt>Değişim</dt><dd>${chgHtml(x[7], true)}</dd></div>` : ''}<div><dt>Piyasa değeri</dt><dd>${esc(fmtCap(x[3]) || '—')}</dd></div><div><dt>Kuruluş</dt><dd>${x[4] ? esc(x[4]) : '—'}</dd></div></dl>
    </li>`).join('');
  } else {
    $('#eTop5').innerHTML = `<li class="empty">${d ? 'Bu ETF’nin SEC raporunda şirket listesi bulunamadı (fon hisse yerine tahvil, emtia ya da vadeli işlem tutuyor olabilir).' : 'Bu ETF’nin bilgileri hazırlanıyor. Sinanla Finans tüm ETF’lerin SEC raporlarını sırayla topluyor; kısa süre içinde burada görünecek.'}</li>`;
  }
  const notes = [];
  if (ss) notes.push(ss.income
    ? `Bu ETF, ${ss.u} hissesi üzerine opsiyon satarak düzenli gelir (dağıtım) üretmeyi hedefler. Hisse yükseldiğinde kazancın bir kısmından vazgeçer.`
    : `Bu ETF, ${ss.u} hissesinin günlük getirisinin ${F[0].format(ss.x)} katını${ss.short ? ' tersine' : ''} hedefler (kaldıraçlı, günlük). Fon hisseyi çoğunlukla doğrudan değil, swap sözleşmeleriyle tutar. Uzun vadede getirisi, hissenin ${F[0].format(ss.x)} katından belirgin şekilde sapabilir.`);
  if (!ss && /\b\d+(\.\d+)?\s*x\b|ultra|leveraged/i.test(r[1] || '') && raw.length) notes.push('Bu fon kaldıraçlıdır: endeksin günlük getirisinin katını hedeflemek için hisselerin yanında swap sözleşmeleri ve nakit tutar. Bu yüzden listede nakit ve türevler de görünür.');
  if (asset) notes.push(`Bu fon ${asset[1].replace(' (fiziki)', '')} varlığını doğrudan (fiziki) tutar; içinde şirket hissesi yoktur. Fonun değeri bu varlığın fiyatıyla birlikte hareket eder.`);
  if (d?.rep) notes.push(`Varlık listesi: fonun SEC’e verdiği resmî portföy raporu (N-PORT), ${d.rep.split('-').reverse().join('.')} itibarıyla.${d.n > held.length ? ` En büyük ${held.length} varlık gösteriliyor (toplam ${F[0].format(d.n)}).` : ''}`);
  if (d?.prevRep && held.length) notes.push(`Değişim: ${fmtDate(d.prevRep)} tarihli önceki rapora göre ağırlık farkı (yüzde puan). “Adet” fonun elindeki hisse sayısının değişimidir; artı ise fon o hisseden almış, eksi ise satmıştır.`);
  if (!ss && d?.capSum) notes.push(`Şirketlerin toplam piyasa değeri: fonun içindeki şirketlerin borsa değerlerinin toplamı${d.capCov < 95 ? ` (fonun %${F[0].format(d.capCov)}’lik hisse kısmı için hesaplandı)` : ''}; fonun kendi büyüklüğü değildir.`);
  if (d?.netSrc) notes.push(`Fon büyüklüğü: ${d.netSrc}.`);
  if (d?.first) notes.push(`Kuruluş: fonun borsada işlem görmeye başladığı ay.`);
  $('#eNote').textContent = notes.join(' ');
  eList = held;
  eHasChg = !!d?.prevRep;
  $('#eAllBox').hidden = !held.length;
  if (held.length) renderEtfRows();
  renderGone(d);
}
/* endeksten hesaplanan ETF'lerde (SPY, QQQ…) değişim bilgisi fonun SEC raporundan eklenir */
async function etfChanges(sym) {
  const d = await repoGet(`data/etf/${ckey(sym)}.json`);
  if (eSym !== sym) return;
  const net = $('#eNet');
  if (net) net.textContent = d?.net ? fmtCap(d.net / 1e6) : '—';
  if (d?.netSrc) $('#eNote').textContent += ` Fon büyüklüğü: ${d.netSrc}.`;
  if (!d?.prevRep) return;
  const m = new Map((d.h || []).filter(h => h[0] && h[3] === 'EC').map(h => [h[0], holdChg(d, h)]));
  eList.forEach(x => { x[7] = m.get(x[0]) || { w: 0, p: 0, s: null, out: true }; });
  eHasChg = true;
  const top = $$('#eTop5 > li');
  eList.slice(0, 5).forEach((x, i) => {
    const dl = top[i] && $('dl', top[i]);
    if (dl && m.has(x[0])) dl.children[0].insertAdjacentHTML('afterend', `<div><dt>Değişim</dt><dd>${chgHtml(x[7], true)}</dd></div>`);
  });
  $('#eNote').textContent += ` Değişim: fonun SEC’e verdiği son iki raporun (${fmtDate(d.prevRep)} → ${fmtDate(d.rep)}) karşılaştırması, yüzde puan; “adet” fonun elindeki hisse sayısının değişimidir.`;
  renderEtfRows();
  renderGone(d);
}
function renderEtfRows() {
  const q = $('#eSearch').value.trim().toLowerCase();
  const list = q ? eList.filter(x => x[0].toLowerCase().includes(q) || String(x[1]).toLowerCase().includes(q)) : eList;
  $('#eAllH').textContent = `Tüm şirketler (${F[0].format(eList.length)})`;
  $('#eChgTh').hidden = !eHasChg;
  $('#eRows').innerHTML = list.slice(0, eLimit).map(x => `<tr>
    <td data-l="#">${eList.indexOf(x) + 1}</td>
    <td data-l="Şirket"><span class="asset">${x[0] ? logo(x[0], false, 'sm') : nameLogo(x[1], 'sm')}<span><b>${esc(x[0] || x[1])}</b><small>${x[0] ? esc(x[1]) : ''}</small></span></span></td>
    <td class="num" data-l="Ağırlık">${x[2] < 0 ? '−' : ''}%${esc(F[2].format(Math.abs(x[2])))}</td>
    ${eHasChg ? `<td class="num hc-td" data-l="Değişim">${x[7]?.out ? '<span class="hc none">SEC raporunun ilk 60’ında değil</span>' : chgHtml(x[7])}</td>` : ''}
    <td class="num" data-l="Piyasa değeri">${esc(fmtCap(x[3]) || '—')}</td>
    <td data-l="Sektör">${esc(x[5] || '—')}</td>
    <td class="num" data-l="Kuruluş">${x[4] ? esc(x[4]) : '—'}</td></tr>`).join('') || `<tr><td colspan="${eHasChg ? 7 : 6}" class="note">Bu aramaya uyan şirket yok.</td></tr>`;
  $('#eMore').hidden = list.length <= eLimit;
}
const closeEtf = () => { sheet.hidden = true; document.body.classList.remove('noscroll'); };
$('#eClose').addEventListener('click', closeEtf);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeEtf(); });
$('#eSearch').addEventListener('input', renderEtfRows);
$('#eMore').addEventListener('click', () => { eLimit = 1e4; renderEtfRows(); });
$('#eCmp').addEventListener('click', () => { closeEtf(); cmpSetKind('E'); cmpAdd(eSym); $('#karsilastir').scrollIntoView({ behavior: 'smooth' }); });
/* liste, takip listesi ve şeritte ETF'ye tıklanınca ETF sayfası açılır */
$('#uRows').addEventListener('click', e => {
  const b = e.target.closest('button[data-s]');
  if (b && us.bySym.get(b.dataset.s)?.[3] === 'E') etfReady.then(() => openEtf(b.dataset.s));
});

/* ---------- karşılaştırma: 2-5 ETF, hisse ya da kripto ---------- */
const CMP_DEF = { E: ['SPY', 'QQQ', 'DIA'], H: ['AAPL', 'MSFT', 'NVDA'], C: ['BTC', 'ETH', 'SOL'] };
const cmp = { k: 'E', sel: store.get('pvx.cmp', CMP_DEF) };
const cmpTv = s => cmp.k === 'C' ? `BINANCE:${s}USDT` : tvSym(us.bySym.get(s) || [s, '', '']);
function cmpSetKind(k) {
  cmp.k = k;
  $$('#cmpTabs button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $('#cmpIn').placeholder = k === 'C' ? 'Coin ekle: BTC, ETH, SOL…' : k === 'E' ? 'ETF ekle: QQQ, SPY, VOO…' : 'Hisse ekle: AAPL, TSLA…';
  const opts = k === 'C' ? Object.keys(prices).sort((a, b) => rankOf(a) - rankOf(b)).slice(0, 300).map(s => [s, coinName(s)])
    : us.data.filter(r => r[3] === k).slice(0, 400).map(r => [r[0], r[1]]);
  $('#cmpList').innerHTML = opts.map(([s, n]) => `<option value="${esc(s)}">${esc(n)}</option>`).join('');
  $('#cmpMsg').textContent = '';
  renderCmp(true);
}
function cmpAdd(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/USDT$/, '');
  if (!s) return;
  const list = cmp.sel[cmp.k];
  const ok = cmp.k === 'C' ? !!prices[s] || !Object.keys(prices).length : us.bySym.get(s)?.[3] === cmp.k;
  if (!ok) { $('#cmpMsg').textContent = cmp.k === 'C' ? `${s} bulunamadı.` : `${s} bir ${cmp.k === 'E' ? 'ETF' : 'hisse'} değil ya da listede yok.`; return; }
  if (list.includes(s)) { $('#cmpMsg').textContent = `${s} zaten listede.`; return; }
  if (list.length >= 5) { $('#cmpMsg').textContent = 'En fazla 5 sembol karşılaştırılabilir. Önce birini çıkarın.'; return; }
  list.push(s); store.set('pvx.cmp', cmp.sel); $('#cmpMsg').textContent = '';
  renderCmp(true);
}
$('#cmpTabs').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) cmpSetKind(b.dataset.k); });
$('#cmpForm').addEventListener('submit', e => { e.preventDefault(); cmpAdd($('#cmpIn').value); $('#cmpIn').value = ''; });
$('#cmpSel').addEventListener('click', e => {
  const b = e.target.closest('button[data-x]'); if (!b) return;
  cmp.sel[cmp.k] = cmp.sel[cmp.k].filter(x => x !== b.dataset.x); store.set('pvx.cmp', cmp.sel); renderCmp(true);
});
function overlap(a, b) {
  const ha = holdings(a), hb = holdings(b); if (!ha || !hb) return null;
  const mb = new Map(hb.map(x => [x[0], x[2]]));
  return ha.reduce((t, x) => t + Math.min(x[2], mb.get(x[0]) || 0), 0);
}
const idxOf = s => etfData ? ['SPX', 'NDX', 'DJI'].filter(k => etfData.idx[k].some(r => r[0] === s)).map(k => IDX_NAME[k]).join(', ') || '—' : '—';
function renderCmp(full) {
  const list = cmp.sel[cmp.k];
  $('#cmpSel').innerHTML = list.map(s => `<span class="chip-x">${esc(s)}<button type="button" data-x="${esc(s)}" aria-label="${esc(s)} çıkar">×</button></span>`).join('') || '<span class="note">Karşılaştırmak için en az 2 sembol ekleyin.</span>';
  if (!list.length) { $('#cmpTable').innerHTML = ''; return; }
  let rows = [];
  if (cmp.k === 'C') {
    const v = s => prices[s] || {};
    rows = [
      ['Coin', s => esc(coinName(s))],
      ['Fiyat ($)', s => esc(fmtPx(v(s).p))],
      ['Fiyat (₺, USDT/TL)', s => usdtry && v(s).p ? '₺' + esc(fmtPx(v(s).p * usdtry)) : '—'],
      ['Bugünkü değişim (TSİ 03:00’ten beri)', s => v(s).c != null ? `<span class="${v(s).c >= 0 ? 'up-t' : 'down-t'}">${esc(fmtPct(v(s).c))}</span>` : '—'],
      ['24s yüksek', s => esc(fmtPx(v(s).h))], ['24s düşük', s => esc(fmtPx(v(s).l))],
      ['24s işlem hacmi', s => '$' + esc(fmtBig(v(s).q))],
      ['Piyasa değeri sırası', s => cgMeta[s] ? '#' + cgMeta[s].rank : (rankOf(s) < 1e6 ? '#' + rankOf(s) : '—')],
      ['Kaynak', s => esc(v(s).src || '—')]
    ];
  } else {
    const r = s => us.bySym.get(s) || [s, '', '', '', '', 0];
    rows = [['Ad', s => esc(r(s)[1])], ['Borsa', s => esc(r(s)[2] || '—')]];
    if (cmp.k === 'H') {
      const f = s => etfData?.idx.SPX.find(x => x[0] === s)?.[3] || etfData?.idx.NDX.find(x => x[0] === s)?.[3];
      rows.push(['Sektör', s => esc(SECTOR_TR[r(s)[4]] || r(s)[4] || '—')], ['Piyasa değeri', s => esc(fmtCap(r(s)[5]) || '—')],
        ['Kuruluş yılı', s => esc(f(s) || '—')], ['Endeks üyeliği', s => esc(idxOf(s))],
        ['Fiyat (Finnhub)', s => usQuote[s] ? '$' + esc(fmtPx(usQuote[s].c)) + ` <span class="${usQuote[s].dp >= 0 ? 'up-t' : 'down-t'}">${esc(fmtPct(usQuote[s].dp))}</span>` : '<span class="mute">yukarıda canlı</span>']);
    } else {
      const m = s => ETF_META[s];
      rows.push(['Kuruluş', s => m(s) ? esc(fmtSince(m(s).since)) : '—'], ['İhraççı', s => esc(m(s)?.by || '—')],
        ['Takip ettiği endeks', s => m(s) ? esc(IDX_NAME[m(s).i] + (m(s).sec ? ' · ' + m(s).sec : '')) : '—'],
        ['Şirket sayısı', s => { const h = holdings(s); return h ? esc(F[0].format(h.length)) : '—'; }],
        ['En ağır 5 şirket', s => { const h = holdings(s); return h ? '<ol class="mini5">' + h.slice(0, 5).map(x => `<li>${esc(x[0])} <span class="mute">%${esc(F[2].format(x[2]))}</span></li>`).join('') + '</ol>' : '—'; }],
        [`${list[0]} ile ortak ağırlık`, s => { if (s === list[0]) return '—'; const o = overlap(list[0], s); return o == null ? '—' : '%' + esc(F[0].format(o)); }]);
    }
  }
  $('#cmpTable').innerHTML = `<thead><tr><th></th>${list.map(s => `<th class="r"><span class="cmp-th">${logo(s, cmp.k === 'C')}${esc(s)}</span></th>`).join('')}</tr></thead><tbody>${rows.map(([k, fn]) => `<tr><th scope="row">${esc(k)}</th>${list.map(s => `<td class="num">${fn(s)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  if (!full) return;
  $('#cmpLive').hidden = cmp.k === 'C';
  if (cmp.k !== 'C') tv('cmpLive', 'tickers', { symbols: list.map(s => ({ proName: cmpTv(s), title: s })), isTransparent: true, showSymbolLogo: true });
  tv('cmpChart', 'advanced-chart', {
    autosize: true, symbol: cmpTv(list[0]), interval: 'D', range: '12M', timezone: 'Europe/Istanbul', theme: THM(), style: '2',
    allow_symbol_change: false, hide_side_toolbar: true, calendar: false, support_host: 'https://www.tradingview.com',
    compareSymbols: list.slice(1).map(s => ({ symbol: cmpTv(s), position: 'SameScale' }))
  });
}
setInterval(() => { if (cmp.k === 'C') renderCmp(false); }, 2000);
etfReady.then(() => { const wait = () => us.data.length ? cmpSetKind('E') : setTimeout(wait, 300); wait(); });

/* ---------- portföy ---------- */
const SAMPLE = [
  { id: 1, kind: 'crypto', sym: 'BTC', qty: 0.25, cost: 62000, sample: true },
  { id: 2, kind: 'crypto', sym: 'ETH', qty: 2, cost: 2900, sample: true },
  { id: 3, kind: 'stock', sym: 'NVDA', qty: 15, cost: 118, px: null, sample: true },
  { id: 4, kind: 'stock', sym: 'AAPL', qty: 10, cost: 195, px: null, sample: true }
];
// birden çok portföy: liste pvx.pfs; ilk portföy eski anahtarda (pvx.pf) kalır, diğerleri pvx.pf.<id>
let pfs = store.get('pvx.pfs', null);
if (!pfs || !Array.isArray(pfs.L) || !pfs.L.length) pfs = { act: 'p1', L: [{ id: 'p1', ad: 'Portföyüm' }] };
if (!pfs.L.some(x => x.id === pfs.act)) pfs.act = pfs.L[0].id;
const pfKey = id => id === 'p1' ? 'pvx.pf' : 'pvx.pf.' + id;
const pfLoad = id => store.get(pfKey(id), null) || (id === 'p1' ? SAMPLE : []);
let pf = pfLoad(pfs.act);
let cur = store.get('pvx.cur', 'USD');
let editId = null, lastDeleted = null;
const stockPx = {}, extraPx = {};
const PAL = ['#2962ff', '#c8243f', '#f2931a', '#0f8a5f', '#5b6dd8', '#b5577a', '#2a5ada', '#8a6d3b', '#14a37f', '#142a6b'];
const save = () => store.set(pfKey(pfs.act), pf);
const isTry = h => h.kind === 'bist' || h.kind === 'fon';
const mq = () => { try { return mkt; } catch { return null; } };   // piyasa verisi (sayfa açılırken henüz tanımlı değil)
const PF_KIND = { crypto: 'Kripto', stock: 'ABD hissesi', etf: 'ETF', bist: 'Borsa İstanbul', fon: 'Fon' };
// fiyat varlığın kendi para biriminde: ABD ve kripto $, Borsa İstanbul ₺
const priceOf = h => h.kind === 'crypto' ? (prices[h.sym]?.p ?? extraPx[h.sym] ?? null)
  : isTry(h) ? (mq()?.bist?.q?.[h.sym]?.[0] ?? h.px ?? null)
  : (mq()?.live?.q?.[h.sym]?.[0] ?? stockPx[h.sym] ?? h.px ?? null);
const toUsd = (h, v) => v == null ? null : isTry(h) ? (usdtry ? v / usdtry : null) : v;
const moneyH = (h, v) => v == null ? '—' : isTry(h) ? (cur === 'TRY' ? '₺' + F[2].format(v) : usdtry ? '$' + F[2].format(v / usdtry) : '—') : money(v);
const pfLogo = h => h.kind === 'crypto' ? logo(h.sym, true, 'sm') : isTry(h) ? bLogo(h.sym, mq()?.bist?.n?.[h.sym]?.[2], 'sm') : logo(h.sym, false, 'sm');
const money = v => {
  if (v == null || isNaN(v)) return '—';
  if (cur === 'TRY') return usdtry ? '₺' + F[2].format(v * usdtry) : '₺ —';
  return '$' + F[2].format(v);
};
let pfTimer = null;
const schedulePortfolio = () => { if (!pfTimer) pfTimer = setTimeout(() => { pfTimer = null; renderPortfolio(); }, 1000); };
const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const ICON_DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
// TL ve dolar getirisi: maliyet alış günündeki kurla, değer bugünkü kurla çevrilir
const pfTwo = (h, p) => {
  const fx0 = h.fx > 0 ? h.fx : usdtry, cN = h.cost * h.qty, vN = p != null ? p * h.qty : null;
  if (!fx0 || !usdtry) return null;
  const tr = isTry(h);
  const cT = tr ? cN : cN * fx0, cU = tr ? cN / fx0 : cN;
  const vT = vN == null ? null : tr ? vN : vN * usdtry, vU = vN == null ? null : tr ? vN / usdtry : vN;
  return { cT, cU, vT, vU, noFx: !(h.fx > 0) };
};
const tlS = v => (v >= 0 ? '+' : '−') + '₺' + F[2].format(Math.abs(v)), usS = v => (v >= 0 ? '+' : '−') + '$' + F[2].format(Math.abs(v));
const twoCell = (pl, c, f, lab) => pl == null || !c ? '<td class="num" data-l="' + lab + '">—</td>' : `<td class="num ${pl >= 0 ? 'up-t' : 'down-t'}" data-l="${lab}"><span>${esc(f(pl))}<br><small>${esc(fmtPct(pl / c * 100))}</small></span></td>`;
function renderPortfolio() {
  let tv = 0, tc = 0, sT = { c: 0, v: 0 }, sU = { c: 0, v: 0 }, noFx = 0;
  const rows = pf.map(h => {
    const p = priceOf(h), val = toUsd(h, p != null ? p * h.qty : null), two = pfTwo(h, p);
    const cost = two ? two.cU : toUsd(h, h.cost * h.qty);
    if (val != null) { tv += val; tc += cost || 0; if (two) { sT.c += two.cT; sT.v += two.vT; sU.c += two.cU; sU.v += two.vU; if (two.noFx) noFx++; } }
    return { h, p, val, cost, two, pl: val != null && cost != null ? val - cost : null };
  });
  $('#pfRows').innerHTML = rows.length ? rows.map(({ h, p, val, two }) => `<tr>
    <td data-l="Varlık"><span class="asset">${pfLogo(h)}<span>${esc(h.sym)}<small>${PF_KIND[h.kind] || ''}${h.sample ? ' · örnek' : ''}</small></span></span></td>
    <td class="num" data-l="Adet">${esc(fmtQty(h.qty))}</td>
    <td class="num" data-l="Alış">${esc(moneyH(h, h.cost))}</td>
    <td class="num" data-l="Güncel">${p != null ? esc(moneyH(h, p)) : '<span class="tag">' + (h.kind === 'crypto' ? 'fiyat yok' : 'fiyatı elle girin') + '</span>'}</td>
    <td class="num" data-l="Değer"><b>${esc(money(val))}</b></td>
    ${two && two.vT != null ? twoCell(two.vT - two.cT, two.cT, tlS, 'TL getiri') + twoCell(two.vU - two.cU, two.cU, usS, '$ getiri') : '<td class="num" data-l="TL getiri">—</td><td class="num" data-l="$ getiri">—</td>'}
    <td class="acts"><button class="icon-btn" data-edit="${h.id}" aria-label="${esc(h.sym)} düzenle">${ICON_EDIT}</button> <button class="icon-btn" data-del="${h.id}" aria-label="${esc(h.sym)} sil">${ICON_DEL}</button></td>
  </tr>`).join('') : '<tr><td colspan="8" class="note">Portföyünüz boş. Yukarıdaki formdan ilk varlığınızı ekleyin.</td></tr>';
  $('#pfTotal').textContent = money(tv);
  { const v = pf.length && tv ? money(tv) : '', e = $('#pfBtnV'); if (e.textContent !== v) { const was = !e.textContent; e.textContent = v; if (was !== !v) fitHdr(); } }
  const useT = cur === 'TRY' && sT.c > 0, S = useT ? sT : sU, plv = S.v - S.c, plEl = $('#pfPL');
  $('#pfCost').textContent = S.c ? (useT ? '₺' + F[2].format(S.c) : '$' + F[2].format(S.c)) : money(tc);
  plEl.textContent = S.c ? `${(useT ? tlS : usS)(plv)} (${fmtPct(plv / S.c * 100)})` : '—';
  plEl.className = plv >= 0 ? 'up' : 'down';
  const pT = sT.c ? (sT.v / sT.c - 1) * 100 : null, pU = sU.c ? (sU.v / sU.c - 1) * 100 : null;
  $('#pfTwo').innerHTML = pT == null ? '' : `<div class="${pT >= 0 ? 'up' : 'down'}"><small>TL getirisi</small><b>${esc(fmtPct(pT))}</b><span>${esc(tlS(sT.v - sT.c))}</span></div><div class="${pU >= 0 ? 'up' : 'down'}"><small>Dolar getirisi</small><b>${esc(fmtPct(pU))}</b><span>${esc(usS(sU.v - sU.c))}</span></div>${noFx ? `<p>${noFx} varlıkta alış tarihi yok; dolar getirisi bugünkü kurla hesaplandı. Düzenle'ye basıp tarihi girin.</p>` : ''}`;
  const parts = rows.filter(r => r.val > 0).sort((a, b) => b.val - a.val);
  $('#pfAlloc').innerHTML = parts.map((r, i) => `<i style="width:${(r.val / tv * 100).toFixed(2)}%;background:${PAL[i % PAL.length] === '#2962ff' ? '#b7c8ff' : PAL[i % PAL.length]}" title="${esc(r.h.sym)}"></i>`).join('');
  $('#pfLegend').innerHTML = parts.map((r, i) => `<li><i style="background:${PAL[i % PAL.length] === '#2962ff' ? '#b7c8ff' : PAL[i % PAL.length]}"></i>${esc(r.h.sym)} %${esc(F[0].format(r.val / tv * 100))}</li>`).join('');
  $$('.pf-cur button').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
}
const form = $('#pfForm');
const kind = () => form.querySelector('input[name=kind]:checked').value;
const PF_HINT = { crypto: 'BTC, ETH, SOL…', stock: 'AAPL, NVDA, MSFT…', etf: 'SPY, QQQ, VOO…', bist: 'THYAO, ASELS, GARAN…', fon: 'GLDTR, USDTR ya da TEFAS fon kodu…' };
let pfListK = '';
function syncKind() {
  const k = kind(), tl = k === 'bist' || k === 'fon';
  form.classList.toggle('stock', k !== 'crypto');
  $('#fSym').placeholder = PF_HINT[k];
  $('#fCostL').textContent = tl ? 'Alış fiyatı (₺)' : 'Alış fiyatı ($)';
  $('#fPxL').textContent = tl ? 'Güncel fiyat (₺)' : 'Güncel fiyat ($)';
  // öneri listesi seçilen türe göre
  const opts = k === 'crypto' ? Object.keys(prices).sort((a, b) => rankOf(a) - rankOf(b)).slice(0, 200).map(s => [s, coinName(s)])
    : k === 'stock' || k === 'etf' ? us.data.filter(r => r[3] === (k === 'etf' ? 'E' : 'H')).slice(0, 400).map(r => [r[0], r[1]])
    : ((mq()?.brows || []).filter(x => k === 'fon' ? x.t === 'E' : x.t === 'H').sort((a, b) => (b.tv || 0) - (a.tv || 0)).slice(0, 600).map(x => [x.s, x.n]));
  const key = k + opts.length;
  if (key !== pfListK) { pfListK = key; $('#symList').innerHTML = opts.map(([s, n]) => `<option value="${esc(s)}">${esc(n)}</option>`).join(''); }
}
form.addEventListener('change', e => { if (e.target.name === 'kind') syncKind(); });
// alış gününün dolar kuru: Borsa İstanbul geçmişindeki USDTRY kapanışı
let fxHist = null;
const fxAt = ds => {
  if (!fxHist) fxHist = liveGet('bh/USDTRY.json', 36e5).then(j => { if (!j || !j.c || !j.c.length) return null; let d = j.d0; const t = [d]; for (const x of j.dd) { d += x; t.push(d); } return { t, c: j.c }; }).catch(() => null);
  return fxHist.then(H => {
    const day = Math.floor(Date.parse(ds + 'T12:00:00Z') / 864e5);
    if (!H || !isFinite(day)) return null;
    if (day >= Math.floor(Date.now() / 864e5)) return usdtry || H.c[H.c.length - 1];
    if (day < H.t[0]) return null;
    let lo = 0, hi = H.t.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (H.t[m] <= day) lo = m; else hi = m - 1; }
    return H.c[lo];
  });
};
const todayIso = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
$('#fDate').max = todayIso();
$('#fDate').addEventListener('change', () => {
  const ds = $('#fDate').value; if (!ds) return;
  fxAt(ds).then(v => { if ($('#fDate').value !== ds) return; if (v) { $('#fFx').value = (+v).toFixed(4); $('#fMsg').textContent = ''; } else { $('#fFx').value = ''; $('#fMsg').textContent = 'Bu tarihin kuru bulunamadı; o günkü dolar kurunu elle yazın.'; } });
});
function resetForm() {
  editId = null; form.reset(); syncKind();
  $('#fDate').value = todayIso(); $('#fFx').value = usdtry ? (+usdtry).toFixed(4) : '';
  $('#pfFormTitle').textContent = 'Varlık ekle'; $('#fSubmit').textContent = 'Portföye ekle'; $('#fCancel').hidden = true;
}
form.addEventListener('submit', e => {
  e.preventDefault();
  const k = kind();
  let sym = $('#fSym').value.trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');
  if (k === 'crypto') sym = sym.replace(/USDT$/, '');
  const qty = parseFloat($('#fQty').value), cost = parseFloat($('#fCost').value), pxIn = parseFloat($('#fPx').value);
  if (!sym || !(qty > 0) || !(cost >= 0)) { $('#fMsg').textContent = 'Sembol, adet ve alış fiyatını kontrol edin.'; return; }
  const hasPx = pxIn > 0;
  if ((k === 'stock' || k === 'etf') && us.data.length && !hasPx) {
    const r = us.bySym.get(sym);
    if (!r) { $('#fMsg').textContent = `${sym} ABD listesinde bulunamadı. Sembolü kontrol edin ya da güncel fiyatı elle girin.`; return; }
    if ((r[3] === 'E') !== (k === 'etf')) { $('#fMsg').textContent = k === 'etf' ? `${sym} bir ETF değil; “ABD hissesi” seçin.` : `${sym} bir ETF; “ETF” seçin.`; return; }
  }
  if ((k === 'bist' || k === 'fon') && mq()?.brows.length && !hasPx) {
    const x = mq().brows.find(r => r.s === sym);
    if (!x) { $('#fMsg').textContent = k === 'fon' ? `${sym} borsada işlem gören fonlarda yok. TEFAS fonuysa güncel fiyatı elle girin (TEFAS’taki son fiyat).` : `${sym} Borsa İstanbul listesinde bulunamadı.`; return; }
    if ((x.t === 'E') !== (k === 'fon')) { $('#fMsg').textContent = k === 'fon' ? `${sym} bir fon değil; “BIST hissesi” seçin.` : `${sym} bir fon; “Fon” seçin.`; return; }
  }
  const fxIn = parseFloat($('#fFx').value), dIn = $('#fDate').value;
  const h = { id: editId || Date.now(), kind: k, sym, qty, cost, px: k !== 'crypto' && hasPx ? pxIn : null, fx: fxIn > 0 ? fxIn : (usdtry || null), dt: /^\d{4}-\d{2}-\d{2}$/.test(dIn) ? dIn : null };
  if (editId) pf = pf.map(x => x.id === editId ? h : x); else pf.push(h);
  $('#fMsg').textContent = editId ? `${sym} güncellendi.` : `${sym} portföye eklendi.`;
  save(); resetForm(); refreshPrices(); renderPortfolio();
});
$('#fCancel').addEventListener('click', () => { resetForm(); $('#fMsg').textContent = ''; });
if (!$('#fDate').value) { $('#fDate').value = todayIso(); }

/* ---- portföy: son 12 ayın aylık değeri ve getirisi (TL ve $) ---- */
const pfm = { sort: 'd', key: '', at: 0, rows: null, miss: [] };
const MON_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const pfHist = h => {
  if (h.kind === 'crypto') {
    const k = 'CM:' + h.sym;
    if (!bhCache[k]) bhCache[k] = binance(`/api/v3/klines?symbol=${h.sym}USDT&interval=1d&limit=400`).then(a => Array.isArray(a) && a.length ? { t: a.map(r => Math.floor(r[0] / 864e5)), c: a.map(r => +r[4]) } : null).catch(() => null);
    return bhCache[k];
  }
  return loadBH(isTry(h) ? h.sym : 'W:' + h.sym).catch(() => null);
};
const atDay = (H, day) => { if (!H || !H.t || !H.t.length || day < H.t[0]) return null; let lo = 0, hi = H.t.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (H.t[m] <= day) lo = m; else hi = m - 1; } return H.c[lo]; };
async function pfMonthly(force) {
  const box = $('#pfMon'); if (!box) return;
  const key = JSON.stringify(pf.map(h => [h.kind, h.sym, h.qty, h.cost, h.fx, h.dt])) + (usdtry ? 1 : 0);
  if (!force && key === pfm.key && Date.now() - pfm.at < 6e4 && pfm.rows) { pfMonRender(); return; }
  pfm.key = key; pfm.at = Date.now();
  if (!pf.length) { box.innerHTML = '<p class="note">Portföyünüze varlık ekleyince aylık tablo burada çıkar.</p>'; return; }
  if (!fxHist) fxAt(todayIso());
  const FX = await fxHist, HS = await Promise.all(pf.map(pfHist));
  const today = Math.floor((Date.now() + 3 * 36e5) / 864e5), now = new Date(today * 864e5);
  // 13 ay sonu: 12 ayın başlangıcı ve sonları; son satır bu ay (canlı fiyat)
  const ends = [];
  for (let i = 12; i >= 0; i--) { const d = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 0); ends.push(i === 0 ? today : Math.floor(d / 864e5)); }
  const miss = new Set();
  const valAt = (h, H, ei) => {
    const day = ends[ei], live = ei === ends.length - 1;
    const px = live ? priceOf(h) : atDay(H, day);
    const fx = live ? usdtry : atDay(FX, day);
    if (px == null || !fx) { miss.add(h.sym); return null; }
    const vN = px * h.qty; return isTry(h) ? [vN, vN / fx] : [vN * fx, vN];
  };
  const active = (h, ei) => !h.dt || Math.floor(Date.parse(h.dt + 'T12:00:00Z') / 864e5) <= ends[ei];
  const rows = [];
  for (let ei = 1; ei < ends.length; ei++) {
    let eT = 0, eU = 0, sT = 0, sU = 0, ok = 0;
    pf.forEach((h, i) => {
      if (!active(h, ei)) return;
      const e = valAt(h, HS[i], ei); if (!e) return;
      let st = active(h, ei - 1) ? valAt(h, HS[i], ei - 1) : null;
      if (!st) { const fx0 = h.fx > 0 ? h.fx : (atDay(FX, ends[ei]) || usdtry), cN = h.cost * h.qty; st = isTry(h) ? [cN, cN / fx0] : [cN * fx0, cN]; }
      eT += e[0]; eU += e[1]; sT += st[0]; sU += st[1]; ok++;
    });
    const d = new Date(ends[ei] * 864e5);
    rows.push({ i: ei, ad: MON_TR[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + (ei === ends.length - 1 ? ' (bu ay)' : ''), vT: ok ? eT : null, vU: ok ? eU : null, rT: ok && sT ? (eT / sT - 1) * 100 : null, rU: ok && sU ? (eU / sU - 1) * 100 : null });
  }
  pfm.rows = rows; pfm.miss = [...miss]; pfMonRender();
}
function pfMonRender() {
  const box = $('#pfMon'), R0 = pfm.rows; if (!box || !R0) return;
  const R = R0.filter(r => r.vT != null);
  if (!R.length) { box.innerHTML = '<p class="note">Aylık tablo için fiyat geçmişi bulunamadı.</p>'; return; }
  const srt = pfm.sort === 't' ? R.slice().sort((a, b) => (b.rT ?? -1e9) - (a.rT ?? -1e9)) : pfm.sort === 'u' ? R.slice().sort((a, b) => (b.rU ?? -1e9) - (a.rU ?? -1e9)) : R.slice().reverse();
  const mx = Math.max(...R.map(r => Math.max(Math.abs(r.rT || 0), Math.abs(r.rU || 0))), 1);
  const cell = v => v == null ? '<td class="num">—</td>' : `<td class="num pfm-c"><span class="pfm-b ${v >= 0 ? 'p' : 'n'}" style="--w:${(Math.abs(v) / mx * 100).toFixed(0)}%"></span><b class="${v >= 0 ? 'up-t' : 'down-t'}">${esc(fmtPct(v))}</b></td>`;
  const tT = R.reduce((a, r) => a * (1 + (r.rT || 0) / 100), 1), tU = R.reduce((a, r) => a * (1 + (r.rU || 0) / 100), 1);
  const upT = R.filter(r => r.rT > 0).length, upU = R.filter(r => r.rU > 0).length;
  box.innerHTML = `<div class="scroll"><table class="pf-table pfm-t"><thead><tr><th>Ay</th><th class="r">Değer (₺)</th><th class="r">Değer ($)</th><th class="r">TL %</th><th class="r">$ %</th></tr></thead><tbody>${srt.map(r => `<tr><td>${esc(r.ad)}</td><td class="num">₺${F[0].format(r.vT)}</td><td class="num">$${F[0].format(r.vU)}</td>${cell(r.rT)}${cell(r.rU)}</tr>`).join('')}</tbody>
    <tfoot><tr><td>${R.length} ay toplam</td><td class="num" colspan="2"><small>TL: ${upT}/${R.length} ay artı · $: ${upU}/${R.length} ay artı</small></td>${cell((tT - 1) * 100)}${cell((tU - 1) * 100)}</tr></tfoot></table></div>
    <p class="note">Getiri, o ay alınan varlıklar için alış fiyatından hesaplanır; alış tarihi girilmeyen varlıklar 12 aydır elinizdeymiş gibi sayılır.${pfm.miss.length ? ` Fiyat geçmişi bulunamayanlar bazı aylarda hesaba katılmadı: ${esc(pfm.miss.slice(0, 6).join(', '))}.` : ''}</p>`;
}
document.addEventListener('click', e => { const b = e.target.closest('#pfMonS [data-ms]'); if (!b) return; pfm.sort = b.dataset.ms; $$('#pfMonS button').forEach(x => x.classList.toggle('on', x === b)); pfMonRender(); });
setInterval(() => { const s0 = $('#portfoy'); if (s0 && s0.classList.contains('open')) pfMonthly(); }, 4000);

/* portföy sekmeleri: yeni, yeniden adlandır, sil; tüm portföylerin özeti */
function pfTabsRender() {
  const T = $('#pfTabs'); if (!T) return;
  T.innerHTML = pfs.L.map(x => `<button type="button" role="tab" aria-selected="${x.id === pfs.act}" class="${x.id === pfs.act ? 'on' : ''}" data-pfid="${esc(x.id)}">${esc(x.ad)}</button>`).join('') + '<button type="button" class="pf-new" data-pfnew="1">+ Yeni portföy</button>';
  $('#pfActs').innerHTML = `<button type="button" class="btn ghost-d small" data-pfren="1">Adını değiştir</button>${pfs.L.length > 1 ? '<button type="button" class="btn ghost-d small" data-pfdel="1">Portföyü sil</button>' : ''}`;
  const S = $('#pfSum');
  if (pfs.L.length < 2) { S.hidden = true; return; }
  const val = H => { let v = 0, c = 0, ok = true; for (const h of H) { const p = priceOf(h); const a = toUsd(h, p == null ? null : p * h.qty), b = toUsd(h, h.cost * h.qty); if (a == null) ok = false; else v += a; if (b != null) c += b; } return { v, c, ok }; };
  const R = pfs.L.map(x => ({ x, ...val(x.id === pfs.act ? pf : pfLoad(x.id)) }));
  const tv = R.reduce((a, r) => a + r.v, 0), tc = R.reduce((a, r) => a + r.c, 0);
  const fm = v => cur === 'TRY' && usdtry ? '₺' + F[0].format(v * usdtry) : '$' + F[0].format(v);
  const plS = (v, c) => c > 0 ? `<em class="${v >= c ? 'up-t' : 'down-t'}">${v >= c ? '+' : ''}${F[1].format((v / c - 1) * 100)}%</em>` : '';
  S.hidden = false;
  S.innerHTML = `<div class="pf-sc all"><small>Tüm portföyler</small><b>${R.every(r => r.ok) || tv ? fm(tv) : '—'}</b>${R.every(r => r.ok) ? plS(tv, tc) : ''}</div>` + R.map(r => `<button type="button" class="pf-sc${r.x.id === pfs.act ? ' on' : ''}" data-pfid="${esc(r.x.id)}"><small>${esc(r.x.ad)}</small><b>${!r.ok && !r.v ? '—' : fm(r.v) + (r.ok ? '' : '*')}</b>${r.ok ? plS(r.v, r.c) : ''}</button>`).join('');
}
function pfSwitch(id) {
  if (id === pfs.act || !pfs.L.some(x => x.id === id)) return;
  save(); pfs.act = id; store.set('pvx.pfs', pfs);
  pf = pfLoad(id); editId = null; lastDeleted = null;
  const u = $('#pfUndo'); if (u) u.hidden = true;
  renderPortfolio(); pfTabsRender();
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pfid],[data-pfnew],[data-pfren],[data-pfdel]'); if (!t || !t.closest('#portfoy')) return;
  if (t.dataset.pfid) { pfSwitch(t.dataset.pfid); return; }
  if (t.dataset.pfnew) {
    const ad = (prompt('Yeni portföyün adı:', 'Portföy ' + (pfs.L.length + 1)) || '').trim().slice(0, 30); if (!ad) return;
    const id = 'p' + Date.now().toString(36); pfs.L.push({ id, ad }); store.set(pfKey(id), []); store.set('pvx.pfs', pfs); pfSwitch(id); pfTabsRender(); return;
  }
  const me = pfs.L.find(x => x.id === pfs.act);
  if (t.dataset.pfren && me) { const ad = (prompt('Portföyün yeni adı:', me.ad) || '').trim().slice(0, 30); if (ad) { me.ad = ad; store.set('pvx.pfs', pfs); pfTabsRender(); } return; }
  if (t.dataset.pfdel && me && pfs.L.length > 1) {
    if (!confirm(`“${me.ad}” portföyü ve içindeki ${pf.length} varlık silinsin mi?`)) return;
    try { localStorage.removeItem(pfKey(me.id)); } catch { /* yok */ }
    if (me.id === 'p1') { const nx = pfs.L.find(x => x.id !== 'p1'); store.set('pvx.pf', pfLoad(nx.id)); try { localStorage.removeItem(pfKey(nx.id)); } catch { /* yok */ } nx.id = 'p1'; pfs.L = pfs.L.filter(x => x !== me); pfs.act = 'p1'; pf = pfLoad('p1'); }
    else { pfs.L = pfs.L.filter(x => x !== me); pfs.act = pfs.L[0].id; pf = pfLoad(pfs.act); }
    store.set('pvx.pfs', pfs); editId = null; renderPortfolio(); pfTabsRender();
  }
});
pfTabsRender();
setInterval(() => { const s0 = $('#portfoy'); if (s0 && s0.classList.contains('open') && pfs.L.length > 1) pfTabsRender(); }, 5000);
$('#pfRows').addEventListener('click', e => {
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) {
    const h = pf.find(x => x.id === +ed.dataset.edit); if (!h) return;
    editId = h.id;
    form.querySelector(`input[value=${h.kind}]`).checked = true; syncKind();
    $('#fSym').value = h.sym; $('#fQty').value = h.qty; $('#fCost').value = h.cost; $('#fPx').value = h.px ?? '';
    $('#fDate').value = h.dt || ''; $('#fFx').value = h.fx > 0 ? h.fx : '';
    $('#pfFormTitle').textContent = h.sym + ' düzenle'; $('#fSubmit').textContent = 'Kaydet'; $('#fCancel').hidden = false;
    $('#fMsg').textContent = ''; form.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#fQty').focus({ preventScroll: true });
  }
  if (del) {
    const i = pf.findIndex(x => x.id === +del.dataset.del); if (i < 0) return;
    lastDeleted = { h: pf[i], i }; pf.splice(i, 1); save(); renderPortfolio();
    const u = $('#pfUndo'); u.hidden = false; u.textContent = `${lastDeleted.h.sym} silindi · geri al`;
  }
});
$('#pfUndo').addEventListener('click', e => {
  if (!lastDeleted) return;
  pf.splice(lastDeleted.i, 0, lastDeleted.h); lastDeleted = null; save(); renderPortfolio();
  e.currentTarget.hidden = true;
});
$('.pf-cur').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  cur = b.dataset.c; store.set('pvx.cur', cur); renderPortfolio();
});
async function refreshPrices() {
  const need = [...new Set(pf.filter(h => h.kind === 'crypto' && !prices[h.sym]).map(h => h.sym))];
  for (const s of need) {
    try { const j = await binance(`/api/v3/ticker/price?symbol=${encodeURIComponent(s)}USDT`); extraPx[s] = +j.price; } catch { /* bilinmeyen sembol */ }
  }
  if (usdtry == null) { try { usdtry = +(await binance('/api/v3/ticker/price?symbol=USDTTRY')).price; } catch {} }
  const M = mq();
  if (M) {
    if (usdtry == null && M.bist?.fx?.USDTRY) usdtry = M.bist.fx.USDTRY[0];
    if (pf.some(h => h.kind === 'stock' || h.kind === 'etf') && !M.live) loadLive();
    if (pf.some(isTry) && !M.bist) loadBist();
  }
  renderPortfolio();
}
async function pollStocks() {
  if (!fhKey) return;
  const syms = [...new Set(pf.filter(h => h.kind === 'stock').map(h => h.sym))];
  for (const s of syms) {
    try {
      const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}&token=${encodeURIComponent(fhKey)}`);
      if (r.ok) { const j = await r.json(); if (j.c) stockPx[s] = j.c; }
    } catch { /* atla */ }
  }
  renderPortfolio();
}
syncKind(); renderPortfolio(); refreshPrices(); pollStocks();
setInterval(refreshPrices, 15000);
setInterval(pollStocks, 20000);

/* sıralama çubukları: ilk 10, çubuk uzunluğu tutarla orantılı, altta toplam ve ilk ikinin payı */
const RB_COL = ['#2962ff', '#089981', '#f7931a', '#7e57c2', '#3b82f6', '#ef5350', '#26a69a', '#00897b', '#5c6bc0', '#43a047'];
function rankBars(el, o) {
  if (!el) return;
  if (!o.rows.length) { el.innerHTML = ''; el.hidden = true; return; }
  const mx = Math.max(...o.rows.map(r => r.v)) || 1, tot = o.rows.reduce((a, r) => a + r.v, 0), top2 = o.rows.slice(0, 2).reduce((a, r) => a + r.v, 0);
  el.hidden = false;
  el.innerHTML = `<div class="rb-h"><div><b>${esc(o.title)}</b><small>${esc(o.sub)}</small></div><span>${esc(o.unit)}</span></div>
    <ol class="rb-l">${o.rows.map((r, i) => `<li data-s="${esc(r.s)}"${r.m ? ` data-m="${r.m}"` : ''} tabindex="0"><span class="rb-n">${String(i + 1).padStart(2, '0')}</span>
      <span class="rb-c">${r.logo || ''}<span><b>${esc(r.s)}</b><em>${esc(r.who)}</em><small>${esc(r.note)}</small></span></span>
      <span class="rb-b"><i style="width:${Math.max(2, r.v / mx * 100).toFixed(1)}%;background:${RB_COL[i % RB_COL.length]}"></i></span>
      <b class="rb-v${i ? '' : ' top'}">${esc(o.fmt(r.v))}</b></li>`).join('')}</ol>
    <div class="rb-f"><div><small>${esc(o.totL)}</small><b>${esc(o.fmt(tot))}</b></div>${o.rows.length > 2 ? `<div class="r"><small>İlk iki sıranın toplamdaki payı</small><b>%${Math.round(top2 / tot * 100)}</b></div>` : ''}</div>
    <p class="note">${esc(o.src)}</p>`;
}
document.addEventListener('click', e => {
  const li = e.target.closest('.rb-l li[data-s]'); if (!li) return;
  if (li.dataset.m === 'bist') openBist(li.dataset.s); else openSym(li.dataset.s);
});
// ABD: Form 4 alımlarını şirket + kişi bazında topla (son 30 gün)
function kaBarsRender(t) {
  const el = $('#kaBars'); if (!t) { if (el) el.hidden = true; return; }
  const buy = ka.topKind === 'buys', M = new Map();
  for (const x of t[ka.topKind] || []) { const k = x[0] + '|' + x[2]; const m = M.get(k) || { s: x[0], who: x[2], role: x[3], v: 0, d: x[1], pl: 0 }; m.v += x[6] || 0; if (x[1] > m.d) m.d = x[1]; if (x[7]) m.pl = 1; M.set(k, m); }
  const rows = [...M.values()].sort((a, b) => b.v - a.v).slice(0, 10).map(m => ({ s: m.s, who: m.who + (m.pl ? ' *' : ''), note: `${String(roleTR(m.role)).split(',')[0]} · Bildirim: ${trDate(m.d)}`, v: m.v, logo: logo(m.s, false, 'sm') }));
  const d1 = new Date(t.asOf.slice(0, 10)), d0 = new Date(d1 - 30 * 864e5), fd = d => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  rankBars(el, { title: `Son 30 günün en büyük içeriden ${buy ? 'alımları' : 'satışları'}`, sub: `${fd(d0)} – ${fd(d1)} · SEC Form 4 · açık piyasa işlemleri`, unit: 'Milyon USD',
    rows, fmt: v => '$' + (v / 1e6).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M', totL: `İlk 10 bildirimin toplam ${buy ? 'alım' : 'satış'} değeri`,
    src: `Kaynak: SEC Form 4. Aynı kişinin aynı hissedeki işlemleri toplandı. Tutarlar yaklaşıktır.${rows.some(r => r.who.endsWith(' *')) ? ' * 10b5-1 önceden planlanmış işlem içerir.' : ''}` });
}
// Borsa İstanbul: son 30 günde en çok geri alım bildirimi yapan şirketler (KAP)
const tlAmt = v => v >= 1e9 ? '₺' + F[1].format(v / 1e9) + ' mr' : v >= 1e6 ? '₺' + F[1].format(v / 1e6) + ' mn' : '₺' + F[0].format(Math.round(v));
const usdAmt = v => v >= 1e9 ? '$' + F[1].format(v / 1e9) + ' mr' : '$' + F[1].format(v / 1e6) + ' mn';
let bbTop;
function gaBarsRender() {
  const el = $('#gaBars'); if (!el) return;
  if (!dv || dv.t !== 'ga' || !caJ) { el.hidden = true; return; }
  el.hidden = false;
  const lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), d1 = new Date(), d0 = new Date(Date.now() - 30 * 864e5), fd = d => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const co = {}; for (const r of caJ.e) if (r[3] === 'ga' && !co[r[2]]) co[r[2]] = cleanCo(r[6]);
  const bLogo = s => { const x = mkt.brows && mkt.brows.find(b => b.s === s); return x ? rowLogo(x) : ''; };
  const gd = caJ.gd && Object.keys(caJ.gd).length ? caJ.gd : null;
  if (gd) {
    // KAP bildirimlerindeki işlem satırları: nominal tutar (TL) × işlem fiyatı
    const rows = Object.entries(gd).map(([s, xs]) => { const y = xs.filter(x => x[0] >= lim); return { s, m: 'bist', who: co[s] || cleanCo((mkt.brows && (mkt.brows.find(b => b.s === s) || {}).n) || ''), v: y.reduce((t, x) => t + x[1] * x[2], 0), n: new Set(y.map(x => x[0])).size, d: y.reduce((t, x) => x[0] > t ? x[0] : t, '') }; })
      .filter(r => r.v > 0).sort((a, b) => b.v - a.v).slice(0, 10).map(r => Object.assign(r, { note: `${r.n} işlem günü · son: ${trDate(r.d)}`, logo: bLogo(r.s) }));
    rankBars($('#gaBarsT'), { title: 'Borsa İstanbul: son 30 günde en çok pay geri alan şirketler', sub: `${fd(d0)} – ${fd(d1)} · KAP geri alım bildirimleri`, unit: 'Geri alım tutarı',
      rows, fmt: tlAmt, totL: 'İlk 10 şirketin toplam geri alımı',
      src: 'Kaynak: KAP. Tutar, bildirimlerdeki her işlemin nominal tutarı × işlem fiyatıdır (yaklaşık, TL).' });
  } else {
    const M = new Map();
    for (const r of caJ.e) { if (r[3] !== 'ga' || r[1] < lim || /elden çıkar|satış/i.test(r[4] + ' ' + r[5])) continue; const m = M.get(r[2]) || { s: r[2], who: cleanCo(r[6]), v: 0, d: r[1] }; m.v++; if (r[1] > m.d) m.d = r[1]; M.set(r[2], m); }
    const rows = [...M.values()].sort((a, b) => b.v - a.v || (b.d > a.d ? 1 : -1)).slice(0, 10).map(m => ({ s: m.s, m: 'bist', who: m.who, note: `Son bildirim: ${trDate(m.d.slice(0, 10))}`, v: m.v, logo: bLogo(m.s) }));
    rankBars($('#gaBarsT'), { title: 'Borsa İstanbul: son 30 günde en çok pay geri alımı yapanlar', sub: `${fd(d0)} – ${fd(d1)} · KAP geri alım bildirimleri`, unit: 'Bildirim sayısı',
      rows, fmt: v => v.toLocaleString('tr-TR') + ' bildirim', totL: 'İlk 10 şirketin toplam geri alım bildirimi',
      src: 'Kaynak: KAP. Tutarlar hazırlanıyor; şimdilik sıralama bildirim sayısına göre.' });
  }
  const us = () => {
    const R2 = (bbTop && bbTop.r || []).slice(0, 10);
    if (!R2.length) { $('#gaBarsU').innerHTML = '<p class="note">Nasdaq geri alım verisi yükleniyor…</p>'; return; }
    const rows = R2.map(r => ({ s: r[0], m: 'us', who: r[1], note: `Çeyrek sonu: ${trDate(r[2])} · ${r[4]}`, v: r[3], logo: logo(r[0], false, 'sm') }));
    rankBars($('#gaBarsU'), { title: 'Nasdaq: son çeyrekte en çok hisse geri alan şirketler', sub: 'Şirketlerin son 10-Q / 10-K raporu', unit: 'Geri alım tutarı',
      rows, fmt: usdAmt, totL: 'İlk 10 şirketin toplam geri alımı',
      src: 'Kaynak: SEC (şirketlerin çeyrek raporları). ABD şirketleri geri alımı günlük değil, çeyrek raporlarında açıklar.' });
  };
  if (bbTop === undefined) { bbTop = null; repoGet('data/bb_top.json').then(j => { bbTop = j || { r: [] }; us(); }).catch(() => { bbTop = { r: [] }; us(); }); }
  us();
}
/* ---------- Kim aldı, kim sattı: şirket geri alımları (SEC XBRL, canlı) ve yönetici işlemleri (Form 4) ---------- */
const SEC_API = 'https://data.sec.gov/api/xbrl/';
const REPO_RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/main/';
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const KA_QUICK = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AVGO', 'JPM', 'NFLX'];
const BUY_TAGS = ['PaymentsForRepurchaseOfCommonStock', 'PaymentsForRepurchaseOfEquity'];
const SELL_TAGS = ['ProceedsFromIssuanceOfCommonStock', 'ProceedsFromIssuanceOrSaleOfEquity'];
const ka = { sym: null, req: 0, ins: null, f: 'PS', lim: 25, kind: 'buy', year: 0, rank: {}, rankLim: 20, rev: null, top: undefined, topKind: 'buys', started: false };
const dayMs = 864e5;
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / dayMs;
const trDate = s => s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '';
const ayYil = s => `${AYK[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
const usd = v => v == null ? '—' : Math.abs(v) >= 1e6 ? (v < 0 ? '−' : '') + fmtCap(Math.abs(v) / 1e6) : F[0].format(Math.round(v)) + ' $';
const adet = v => v == null ? '—' : v >= 1e9 ? F[2].format(v / 1e9) + ' mr' : v >= 1e6 ? F[2].format(v / 1e6) + ' mn' : F[0].format(v);
const ckey = s => s.replace(/[./]/g, '-').toUpperCase();
const pad10 = c => String(c).padStart(10, '0');
let cikP = null;
const cikMap = () => cikP || (cikP = (window.PVX_CIK ? Promise.resolve(window.PVX_CIK)
  : fetch('data/cik.json').then(r => { if (!r.ok) throw new Error('cik'); return r.json(); })).catch(e => { cikP = null; throw e; }));
async function secGet(path) {
  const r = await fetch(SEC_API + path);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('SEC ' + r.status);
  return r.json();
}
async function repoGet(path) {
  for (const base of [REPO_RAW, '']) {
    try {
      const r = await fetch(base + path, { cache: 'no-cache' });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* sıradaki kaynak */ }
  }
  return undefined;
}

/* Nakit akış tablosu yılbaşından bu yana birikimli verilir; çeyrekler farktan çıkarılır. */
function periods(j) {
  const by = new Map();
  (j?.units?.USD || []).forEach(f => {
    if (!f.start || !f.end || !/^10-[KQ]/.test(f.form || '')) return;
    const k = f.start + '|' + f.end, o = by.get(k);
    if (!o || f.filed > o.filed) by.set(k, f);
  });
  const q = new Map(), y = new Map(), g = new Map();
  let last = '';
  for (const f of by.values()) {
    const d = daysBetween(f.start, f.end);
    if (d > 340 && d < 390) y.set(f.end, f.val);
    if (!g.has(f.start)) g.set(f.start, []);
    g.get(f.start).push(f);
    if (f.end > last) last = f.end;
  }
  for (const [start, list] of g) {
    list.sort((a, b) => a.end.localeCompare(b.end));
    let prev = null;
    for (const f of list) {
      const gap = daysBetween(prev ? prev.end : start, f.end);
      if (gap >= 80 && gap <= 100 && !q.has(f.end)) q.set(f.end, Math.max(0, f.val - (prev ? prev.val : 0)));
      prev = f;
    }
  }
  return { q, y, last };
}
function shareCount(j) {
  const m = new Map();
  (j?.units?.shares || []).forEach(f => {
    if (!f.accn || !f.end) return;
    const o = m.get(f.accn) || { end: f.end, v: 0 };
    o.v += f.val; if (f.end > o.end) o.end = f.end;
    m.set(f.accn, o);
  });
  const byEnd = new Map();
  [...m.values()].forEach(o => byEnd.set(o.end, o.v));
  return [...byEnd].map(([end, v]) => ({ end, v })).sort((a, b) => a.end.localeCompare(b.end));
}
function lastYear(p, ref) {
  if (!p.last || daysBetween(p.last, ref) > 200) return 0;
  const from = Date.parse(ref) - 350 * dayMs;
  let s = 0, n = 0;
  p.q.forEach((v, e) => { if (Date.parse(e) > from && e <= ref) { s += v; n++; } });
  if (n >= 4) return s;
  const ye = [...p.y.keys()].filter(e => daysBetween(e, ref) < 100).sort().pop();
  return ye ? p.y.get(ye) : s;
}

const KA_CODE = {
  P: 'Borsadan aldı', S: 'Borsada sattı', A: 'Hisse ödülü aldı', M: 'Opsiyonunu hisseye çevirdi', X: 'Opsiyonunu kullandı',
  O: 'Opsiyonunu kullandı', F: 'Vergi için hisse verdi', D: 'Şirkete geri verdi', C: 'Hisse dönüştürdü', W: 'Miras',
  I: 'Şirket planında işlem', L: 'Küçük alım', Z: 'Vakıf/güven fonu işlemi', K: 'Takas (swap) işlemi', U: 'Şirket devrinde verdi',
  E: 'Opsiyon süresi doldu', H: 'Opsiyon iptal edildi', V: 'Gönüllü bildirim'
};
const codeTR = (c, ad) => c === 'G' ? (ad === 'A' ? 'Hediye aldı' : 'Hediye etti') : c === 'J' ? (ad === 'A' ? 'Diğer (aldı)' : 'Diğer (verdi)') : KA_CODE[c] || c;
function roleTR(t) {
  if (!t) return '';
  return t.split(/,\s*/).map(x => {
    const s = x.toLowerCase();
    const ceo = /\bceo\b|chief executive/.test(s), chair = /chair/.test(s);
    if (ceo && chair) return 'Yönetim kurulu başkanı ve CEO';
    if (ceo) return 'CEO';
    if (/\bcfo\b|chief financial/.test(s)) return 'Finans direktörü (CFO)';
    if (/\bcoo\b|chief operating/.test(s)) return 'Operasyon direktörü (COO)';
    if (/\bcto\b|chief technology/.test(s)) return 'Teknoloji direktörü (CTO)';
    if (/general counsel|chief legal/.test(s)) return 'Hukuk direktörü';
    if (/chief accounting|controller/.test(s)) return 'Muhasebe direktörü';
    if (chair) return 'Yönetim kurulu başkanı';
    if (/^director$/.test(s)) return 'Yönetim kurulu üyesi';
    if (/10% owner/.test(s)) return 'Şirketin %10’undan fazlasının sahibi';
    if (/^(president|pres\.?)$/.test(s)) return 'Başkan';
    if (/vice president|\bsvp\b|\bevp\b/.test(s)) return 'Başkan yardımcısı (' + x + ')';
    return x;
  }).join(', ');
}

function kaHeadHtml(sym) {
  const r = us.bySym.get(sym);
  return `${logo(sym, false, 'lg-big')}<div><h3>${esc(sym)}</h3><p>${esc(r ? r[1] : '')}${r && r[5] ? ' · Piyasa değeri ' + esc(fmtCap(r[5])) : ''}</p></div>`;
}
async function kaLoad(sym, scroll) {
  sym = String(sym || '').trim().toUpperCase();
  if (!sym) return;
  const id = ++ka.req;
  ka.sym = sym; ka.lim = 25; ka.ins = null;
  $('#kaIn').value = sym;
  $$('#kaQuick button').forEach(b => b.classList.toggle('on', b.dataset.s === sym));
  $('#kaHead').innerHTML = kaHeadHtml(sym);
  const nr = us.bySym.get(sym) || [sym, '', '', 'H', '', 0];
  $('#kaNewsH').textContent = nr[3] === 'E' ? 'ABD borsası haberleri' : `${sym} ile ilgili haberler`;
  symNews('tvKaNews', nr, 'regular');
  if (scroll) $('#kim-aldi').scrollIntoView({ behavior: 'smooth' });
  ['#kaChart', '#kaYears', '#kaIns', '#kaSrc'].forEach(s => { $(s).innerHTML = ''; });
  $('#kaInsMore').hidden = true;
  const r = us.bySym.get(sym);
  if (r && r[3] === 'E') {
    $('#kaStats').innerHTML = '<p class="note">Bu bir ETF. ETF’ler şirket gibi kendi hissesini geri almaz ve yönetici işlemi bildirmez. ETF’nin içindeki şirketleri görmek için “Hisse &amp; ETF” bölümünde ETF’ye tıklayın; şirketlerden birini burada arayın.</p>';
    $('#kaInsStats').innerHTML = '';
    return;
  }
  $('#kaStats').innerHTML = '<p class="note">SEC raporları okunuyor…</p>';
  $('#kaInsStats').innerHTML = '<p class="note">Yönetici işlemleri yükleniyor…</p>';
  kaInsider(sym, id);
  let cik;
  try { cik = (await cikMap())[ckey(sym)]; } catch { /* aşağıda */ }
  if (id !== ka.req) return;
  if (!cik) {
    $('#kaStats').innerHTML = '<p class="note">Bu sembol için SEC raporu bulunamadı. Yabancı şirketlerin bir kısmı (ör. ADR’ler) ve fonlar bu raporları vermez.</p>';
    return;
  }
  const pick = a => a.map(periods).filter(p => p.last).sort((x, y) => y.last.localeCompare(x.last))[0] || { q: new Map(), y: new Map(), last: '' };
  // 1) Sitenin her gün SEC'ten topladığı veri (tarayıcıdan SEC'e doğrudan erişim çoğu zaman engellenir)
  const saved = await repoGet(`data/sec/${ckey(sym)}.json`);
  if (id !== ka.req) return;
  if (saved) { kaRender(cik, pick([saved.buy]), pick([saved.sell]), shareCount(saved.sh)); return; }
  // 2) toplanmamış şirketler için SEC'i doğrudan dene
  try {
    const c = 'companyconcept/CIK' + pad10(cik);
    const res = await Promise.all([
      ...BUY_TAGS.map(t => secGet(`${c}/us-gaap/${t}.json`)),
      ...SELL_TAGS.map(t => secGet(`${c}/us-gaap/${t}.json`)),
      secGet(`${c}/dei/EntityCommonStockSharesOutstanding.json`)
    ]);
    if (id !== ka.req) return;
    kaRender(cik, pick(res.slice(0, 2)), pick(res.slice(2, 4)), shareCount(res[4]));
  } catch {
    if (id === ka.req) $('#kaStats').innerHTML = `<p class="note">${saved === null && ka.framesOk
      ? 'Sinanla Finans bu bölümde piyasa değeri 2 milyar doların üzerindeki ABD şirketlerini izler; bu şirket için kayıt yok.'
      : 'Geri alım verileri hazırlanıyor. Kısa süre içinde burada görünecek.'} <a href="https://www.sec.gov/edgar/browse/?CIK=${cik}" target="_blank" rel="noopener">Şirketin raporlarını SEC’te açın</a>.</p>`;
  }
}
function kaRender(cik, buy, sell, sh) {
  const secLink = `<a href="https://www.sec.gov/edgar/browse/?CIK=${cik}" target="_blank" rel="noopener">SEC’te aç</a>`;
  const ref = [buy.last, sell.last].sort().pop();
  if (!ref) {
    $('#kaStats').innerHTML = `<p class="note">Bu şirketin raporlarında hisse geri alımı ya da hisse satışı kalemi yok. ${secLink}</p>`;
    return;
  }
  const b12 = lastYear(buy, ref), s12 = lastYear(sell, ref), net = b12 - s12;
  let shTxt = '';
  if (sh.length) {
    const now = sh[sh.length - 1];
    const old = sh.filter(x => daysBetween(x.end, now.end) >= 5 * 365 - 60).pop();
    if (old && old.v) {
      const ch = (now.v / old.v - 1) * 100;
      shTxt = `<div><span>Dolaşımdaki hisse</span><b>${adet(now.v)}</b><small class="${ch < 0 ? 'up-t' : 'down-t'}">5 yılda ${ch < 0 ? '%' + F[2].format(-ch) + ' azaldı' : '%' + F[2].format(ch) + ' arttı'}</small></div>`;
    } else shTxt = `<div><span>Dolaşımdaki hisse</span><b>${adet(now.v)}</b><small>${trDate(now.end)}</small></div>`;
  }
  $('#kaStats').innerHTML = `
    <div><span>Son 12 ayda geri aldı</span><b class="up-t">${usd(b12)}</b><small>kendi hissesinden</small></div>
    <div><span>Son 12 ayda sattı</span><b class="down-t">${usd(s12)}</b><small>yeni hisse çıkararak</small></div>
    <div><span>Net</span><b class="${net >= 0 ? 'up-t' : 'down-t'}">${usd(Math.abs(net))}</b><small>${net >= 0 ? 'net geri alım' : 'net hisse satışı'}</small></div>${shTxt}`;
  // son 12 çeyrek grafiği
  const ends = [...new Set([...buy.q.keys(), ...sell.q.keys()])].sort().slice(-12);
  if (ends.length) {
    const W = 640, H = 230, top = 16, base = 186, n = ends.length, slot = (W - 20) / n, bw = Math.min(18, slot / 2 - 3);
    const max = Math.max(1, ...ends.map(e => Math.max(buy.q.get(e) || 0, sell.q.get(e) || 0)));
    const hgt = v => (v / max) * (base - top);
    const bars = ends.map((e, i) => {
      const x = 10 + i * slot + slot / 2, bv = buy.q.get(e) || 0, sv = sell.q.get(e) || 0;
      return `<g><rect x="${(x - bw - 1).toFixed(1)}" y="${(base - hgt(bv)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(bv ? 1 : 0, hgt(bv)).toFixed(1)}" rx="2" fill="var(--up)"><title>${esc(ayYil(e))}: geri alım ${esc(usd(bv))}</title></rect>
        <rect x="${(x + 1).toFixed(1)}" y="${(base - hgt(sv)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(sv ? 1 : 0, hgt(sv)).toFixed(1)}" rx="2" fill="var(--down)"><title>${esc(ayYil(e))}: hisse satışı ${esc(usd(sv))}</title></rect>
        <text x="${x.toFixed(1)}" y="${base + 16}" text-anchor="middle">${esc(AYK[+e.slice(5, 7) - 1])}</text><text x="${x.toFixed(1)}" y="${base + 30}" text-anchor="middle" class="yy">${e.slice(0, 4)}</text></g>`;
    }).join('');
    $('#kaChart').innerHTML = `<p class="ka-legend"><i class="lg-up"></i>Geri alım <i class="lg-down"></i>Hisse satışı <span>· son ${n} çeyrek · en yüksek çubuk ${esc(usd(max))}</span></p>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Çeyreklik geri alım ve hisse satışı"><line x1="6" x2="${W - 6}" y1="${base}" y2="${base}" stroke="var(--line)"/>${bars}</svg>`;
  }
  const years = [...new Set([...buy.y.keys(), ...sell.y.keys()])].sort().reverse().slice(0, 6);
  $('#kaYears').innerHTML = years.length ? `<thead><tr><th>Mali yıl sonu</th><th class="r">Geri alım</th><th class="r">Hisse satışı</th><th class="r">Net</th></tr></thead><tbody>${years.map(e => {
    const bv = buy.y.get(e) || 0, sv = sell.y.get(e) || 0;
    return `<tr><td>${esc(ayYil(e))}</td><td class="num up-t">${esc(usd(bv))}</td><td class="num down-t">${esc(usd(sv))}</td><td class="num">${esc(usd(bv - sv))}</td></tr>`;
  }).join('')}</tbody>` : '';
  $('#kaSrc').innerHTML = `Kaynak: SEC EDGAR, şirketin 10-K ve 10-Q raporları (nakit akış tablosu). Son rapor dönemi: ${esc(trDate(ref))}. ${secLink}`;
}

async function kaInsider(sym, id) {
  const j = await repoGet(`data/insider/${ckey(sym)}.json`);
  if (id !== ka.req) return;
  ka.ins = j; renderIns();
}
function renderIns() {
  const j = ka.ins;
  if (!j) {
    $('#kaInsStats').innerHTML = `<p class="note">${ka.top === null || ka.top === undefined
      ? 'Yönetici işlem verileri hazırlanıyor. Kısa süre içinde burada görünecek.'
      : 'Bu şirket için yönetici işlemi kaydı yok. Bu bölüm piyasa değeri 10 milyar doların üzerindeki ABD şirketlerini ve S&amp;P 500, Nasdaq-100 üyelerini izler.'}</p>`;
    $('#kaIns').innerHTML = ''; $('#kaInsMore').hidden = true;
    return;
  }
  const P = j.rows.filter(r => r[3] === 'P'), S = j.rows.filter(r => r[3] === 'S');
  const val = rs => rs.reduce((s, r) => s + r[5] * r[6], 0);
  const people = rs => new Set(rs.map(r => r[1])).size;
  const sv = val(S), planned = val(S.filter(r => r[8]));
  $('#kaInsStats').innerHTML = `
    <div><span>Son 12 ayda borsadan aldılar</span><b class="up-t">${usd(val(P))}</b><small>${people(P)} kişi, ${P.length} işlem</small></div>
    <div><span>Son 12 ayda borsada sattılar</span><b class="down-t">${usd(sv)}</b><small>${people(S)} kişi, ${S.length} işlem</small></div>
    <div><span>Önceden planlı satış</span><b>${sv ? '%' + F[0].format(planned / sv * 100) : '—'}</b><small>10b5-1 planıyla otomatik</small></div>`;
  const f = ka.f;
  const rows = j.rows.filter(r => !f || f.includes(r[3]));
  $('#kaIns').innerHTML = rows.length ? `<thead><tr><th>Tarih</th><th>Kim</th><th>İşlem</th><th class="r">Tutar</th></tr></thead><tbody>${rows.slice(0, ka.lim).map(r => {
    const link = `https://www.sec.gov/Archives/edgar/data/${j.cik}/${r[9].replace(/-/g, '')}/`;
    return `<tr><td class="nw"><a href="${link}" target="_blank" rel="noopener" title="SEC bildirimini aç">${esc(trDate(r[0]))}</a></td>
      <td class="who"><b>${esc(r[1])}</b><small>${esc(roleTR(r[2]))}${r[10] ? ' · dolaylı (aile, vakıf ya da şirketi üzerinden)' : ''}</small></td>
      <td class="${r[4] === 'A' ? 'up-t' : 'down-t'}">${esc(codeTR(r[3], r[4]))}${r[8] && r[3] === 'S' ? ' <span class="tag" title="10b5-1: önceden planlanmış otomatik satış">planlı</span>' : ''}${r[7] != null ? `<small class="sub">sonra elinde ${esc(adet(r[7]))} hisse</small>` : ''}</td>
      <td class="num">${r[6] ? esc(usd(r[5] * r[6])) : esc(adet(r[5])) + ' adet'}${r[6] ? `<small class="sub">${esc(adet(r[5]))} × $${esc(fmtPx(r[6]))}</small>` : ''}</td></tr>`;
  }).join('')}</tbody>` : '<tbody><tr><td class="note">Son 12 ayda bu türde işlem yok.</td></tr></tbody>';
  $('#kaInsMore').hidden = rows.length <= ka.lim;
}

let framesP = null;
const getFrames = () => framesP || (framesP = repoGet('data/sec/_frames.json').then(f => { ka.framesOk = !!f; return f; }));
async function kaYears() {
  const d = new Date(), y0 = d.getFullYear() - (d.getMonth() >= 3 ? 1 : 2);
  let ys = [0, 1, 2, 3].map(i => y0 - i);
  const f = await getFrames();
  if (f && Object.keys(f.buy || {}).length) ys = Object.keys(f.buy).map(Number).sort((a, b) => b - a);
  if (!ys.includes(ka.year)) ka.year = ys[0];
  $('#kaYear').innerHTML = ys.map(y => `<option value="${y}"${y === ka.year ? ' selected' : ''}>${y} yılı</option>`).join('');
}
async function kaRank() {
  $('#kaRank').innerHTML = '<tbody><tr><td class="note">Veriler okunuyor…</td></tr></tbody>';
  try {
    await kaYears();
    const key = ka.kind + ka.year;
    if (!ka.rank[key]) {
      const [f, cm] = await Promise.all([getFrames(), cikMap(), usReady]);
      if (!ka.rev) { ka.rev = new Map(); us.data.forEach(r => { const c = cm[ckey(r[0])]; if (c && r[3] === 'H' && !ka.rev.has(c)) ka.rev.set(c, r); }); }
      let rows = f?.[ka.kind]?.[ka.year]?.map(x => ({ cik: x[0], val: x[1], end: x[2] }));
      if (!rows) {
        const tag = ka.kind === 'buy' ? BUY_TAGS[0] : SELL_TAGS[0];
        rows = (await secGet(`frames/us-gaap/${tag}/USD/CY${ka.year}.json`))?.data || [];
      }
      ka.rank[key] = rows.filter(d => d.val > 0 && ka.rev.has(d.cik)).sort((a, b) => b.val - a.val).map(d => ({ v: d.val, end: d.end, r: ka.rev.get(d.cik) }));
    }
    renderRank();
  } catch {
    $('#kaRank').innerHTML = '<tbody><tr><td class="note">Sıralama verileri hazırlanıyor. Kısa süre içinde burada görünecek.</td></tr></tbody>';
  }
}
function renderRank() {
  const list = ka.rank[ka.kind + ka.year] || [], buy = ka.kind === 'buy';
  const max = list[0]?.v || 1;
  $('#kaRank').innerHTML = list.length ? `<thead><tr><th>#</th><th>Şirket</th><th class="r">${buy ? 'Geri aldı' : 'Hisse sattı'}</th><th class="r hide-s" title="Tutarın şirketin bugünkü piyasa değerine oranı">Piyasa değerine oranı</th></tr></thead><tbody>${list.slice(0, ka.rankLim).map((x, i) => `
    <tr data-s="${esc(x.r[0])}"><td>${i + 1}</td><td><div class="asset">${logo(x.r[0], false, 'sm')}<span><b>${esc(x.r[0])}</b><small>${esc(x.r[1])}</small></span></div><span class="bar"><i style="width:${(x.v / max * 100).toFixed(1)}%;background:var(${buy ? '--up' : '--down'})"></i></span></td>
    <td class="num ${buy ? 'up-t' : 'down-t'}" title="Dönem sonu ${esc(trDate(x.end))}">${esc(usd(x.v))}</td><td class="num hide-s">${x.r[5] ? '%' + F[2].format(x.v / (x.r[5] * 1e6) * 100) : '—'}</td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="note">Bu yıl için veri yok.</td></tr></tbody>';
  $('#kaRankMore').hidden = list.length <= ka.rankLim;
}
async function kaTop() {
  if (ka.top === undefined) {
    ka.top = await repoGet('data/insider/_son.json');
    if (ka.top === undefined) ka.top = null;
    if (ka.sym && !ka.ins) renderIns();
  }
  const t = ka.top;
  if (!t) {
    $('#kaTop').innerHTML = '';
    $('#kaTopNote').textContent = 'Yönetici işlem verileri hazırlanıyor. Kısa süre içinde burada görünecek.';
    return;
  }
  kaBarsRender(t);
  const list = t[ka.topKind] || [], buy = ka.topKind === 'buys';
  $('#kaTop').innerHTML = list.length ? `<thead><tr><th>Şirket</th><th>Kim</th><th class="r">Tutar</th><th class="r hide-s">Tarih</th></tr></thead><tbody>${list.slice(0, 20).map(x => `
    <tr data-s="${esc(x[0])}"><td><div class="asset">${logo(x[0], false, 'sm')}<b>${esc(x[0])}</b></div></td>
    <td class="who"><b>${esc(x[2])}</b><small>${esc(roleTR(x[3]))}</small></td>
    <td class="num ${buy ? 'up-t' : 'down-t'}">${esc(usd(x[6]))}${x[7] && !buy ? ' <span class="tag" title="10b5-1: önceden planlanmış otomatik satış">planlı</span>' : ''}<small class="sub">${esc(adet(x[4]))} adet × $${esc(fmtPx(x[5]))}</small></td>
    <td class="num hide-s">${esc(trDate(x[1]))}</td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="note">Son 30 günde bu türde işlem yok.</td></tr></tbody>';
  $('#kaTopNote').textContent = `Son güncelleme: ${trDate(t.asOf.slice(0, 10))}. ${F[0].format(t.companies || 0)} şirket izleniyor. Yalnızca borsada yapılan alım ve satışlar.`;
}

$('#kaQuick').innerHTML = KA_QUICK.map(s => `<button type="button" data-s="${s}">${logo(s, false, 'xs')}${s}</button>`).join('');
$('#kaQuick').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (b) kaLoad(b.dataset.s); });
$('#kaForm').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('#kaIn').value.trim().toUpperCase(); if (!q) return;
  const hit = us.bySym.has(q) ? q : (us.data.find(r => r[1].toUpperCase().startsWith(q)) || [q])[0];
  kaLoad(hit);
});
$('#kaFilter').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  ka.f = b.dataset.f; ka.lim = 25;
  $$('#kaFilter button').forEach(x => x.classList.toggle('on', x === b));
  renderIns();
});
$('#kaInsMore').addEventListener('click', () => { ka.lim += 50; renderIns(); });
$('#kaRankKind').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  ka.kind = b.dataset.k; ka.rankLim = 20;
  $$('#kaRankKind button').forEach(x => x.classList.toggle('on', x === b));
  kaRank();
});
$('#kaYear').addEventListener('change', e => { ka.year = +e.target.value; ka.rankLim = 20; kaRank(); });
$('#kaRankMore').addEventListener('click', () => { ka.rankLim += 30; renderRank(); });
$('#kaTopKind').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  ka.topKind = b.dataset.k;
  $$('#kaTopKind button').forEach(x => x.classList.toggle('on', x === b));
  kaTop();
});
['#kaRank', '#kaTop'].forEach(s => $(s).addEventListener('click', e => {
  if (e.target.closest('a')) return;
  const tr = e.target.closest('tr[data-s]'); if (tr) kaLoad(tr.dataset.s, true);
}));
function kaStart() {
  if (ka.started) return;
  ka.started = true;
  kaTop(); kaRank();
  if (!ka.sym) kaLoad('AAPL');
}
new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { kaStart(); o.disconnect(); } }, { rootMargin: '600px 0px' }).observe($('#kim-aldi'));

/* ---------- en altta kayan söz bandı: ünlü yatırımcılardan sözler ---------- */
const QUOTES = [
  ['Başkaları açgözlüyken korkun, başkaları korkarken açgözlü olun.', 'Warren Buffett'],
  ['Fiyat ödediğinizdir, değer ise aldığınızdır.', 'Warren Buffett'],
  ['Kural 1: Asla para kaybetme. Kural 2: Asla 1. kuralı unutma.', 'Warren Buffett'],
  ['Borsa, sabırsızın parasını sabırlıya aktaran bir araçtır.', 'Warren Buffett'],
  ['Risk, ne yaptığınızı bilmemekten gelir.', 'Warren Buffett'],
  ['On yıl elinde tutmayı düşünmediğin bir hisseyi on dakika bile tutmayı düşünme.', 'Warren Buffett'],
  ['Harika bir şirketi makul bir fiyata almak, vasat bir şirketi harika bir fiyata almaktan çok daha iyidir.', 'Warren Buffett'],
  ['Büyük para alıp satmakta değil, beklemektedir.', 'Charlie Munger'],
  ['Kısa vadede borsa bir oylama makinesidir; uzun vadede ise bir tartı.', 'Benjamin Graham'],
  ['Yatırımcının en büyük sorunu, hatta en büyük düşmanı, büyük ihtimalle kendisidir.', 'Benjamin Graham'],
  ['Neye sahip olduğunuzu ve neden sahip olduğunuzu bilin.', 'Peter Lynch'],
  ['Boğa piyasaları kötümserlikle doğar, şüphecilikle büyür, iyimserlikle olgunlaşır ve coşkuyla ölür.', 'John Templeton'],
  ['Yatırımda en tehlikeli dört kelime: “Bu sefer farklı olacak.”', 'John Templeton'],
  ['Samanlıkta iğne aramayın; samanlığın tamamını satın alın.', 'John Bogle'],
  ['Borsa, her şeyin fiyatını bilip hiçbir şeyin değerini bilmeyen insanlarla doludur.', 'Philip Fisher'],
  ['Kristal küreyle yaşayan, kırık cam yemeye mahkûmdur.', 'Ray Dalio'],
  ['Yatırım, boyanın kurumasını ya da çimin büyümesini izlemek gibi olmalı. Heyecan istiyorsan Las Vegas’a git.', 'Paul Samuelson']
];
(() => {
  const one = QUOTES.map(([q, who]) => `<span class="qt"><q>${esc(q)}</q><b>${esc(who)}</b></span>`).join('');
  $('#quotesTrack').innerHTML = one + `<span aria-hidden="true" style="display:contents">${one}</span>`;
})();

/* ======================= BORSALAR: ABD ve Borsa İstanbul — genel bakış, tarayıcı, en çok yükselen/düşen ======================= */
const LIVE_RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/';
const mkt = { live: null, perf: null, pf: null, spark: null, aum: null, fund: null, bfund: null, rows: [], bist: null, brows: [] };
async function liveGet(f, bucketMs) {
  try { const r = await fetchT(`${LIVE_RAW}${f}?v=${Math.floor(Date.now() / bucketMs)}`, 20000); if (r.ok) return await r.json(); } catch { /* yok */ }
  return null;
}
const onceP = {};
const memo = (k, f) => onceP[k] || (onceP[k] = f());
const loadPerf = () => memo('perf', () => liveGet('perf.json', 36e5).then(j => { mkt.perf = j; mkRows(); return j; }));
const loadPf = () => memo('pf', () => liveGet('pf.json', 6e5).then(j => { mkt.pf = j; mkRows(); return j; }));
const loadSpark = () => memo('spark', () => liveGet('spark.json', 36e5).then(j => { mkt.spark = j?.sp || {}; return mkt.spark; }));
const loadAum = () => memo('aum', () => repoGet('data/etf/_aum.json').then(j => { mkt.aum = j || {}; mkRows(); return mkt.aum; }));
const loadFund = m => memo('fund' + m, () => liveGet(m === 'bist' ? 'bist_fund.json' : 'fund.json', 36e5).then(j => {
  if (j) for (const g of ['h', 'e']) if (j[g]) j[g].ix = Object.fromEntries(j[g].cols.map((c, i) => [c, i]));
  if (m === 'bist') { mkt.bfund = j; mkBRows(); } else { mkt.fund = j; mkRows(); }
  return j;
}));
async function loadLive() {
  const j = await liveGet('live.json', 6e4);
  if (j?.q) { mkt.live = j; mkRows(); document.dispatchEvent(new Event('pvx:live')); }
  return j;
}
setTimeout(() => { const hq = (new URLSearchParams(location.search).get('h') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (hq) loadBist().then(() => setTimeout(() => openBist(hq), 300)).catch(() => {}); }, 0); // doğrudan hisse linki: ?h=KCHOL
async function loadBist() {
  const j = await liveGet('bist.json', 6e4);
  if (j?.q) { mkt.bist = j; mkBRows(); document.dispatchEvent(new Event('pvx:bist')); }
  return j;
}
const PER_TR = { G: 'Günlük', '1H': 'Haftalık', '1A': '1 ay', '3A': '3 ay', '5A': '5 ay', '6A': '6 ay', YB: 'Yılbaşından', '1Y': '1 yıl', '5Y': '5 yıl' };
const PER_CHIPS = ['G', '1H', '1A', '3A', '6A', '1Y', '5Y'];
/* ABD sembolü için dönem getirisi: önce TradingView (pf.json), yoksa kendi kapanış geçmişimiz (perf.json) */
function perOf(s, k) {
  if (k === 'G') return mkt.live?.q?.[s]?.[1] ?? null;
  for (const p of [mkt.pf, mkt.perf]) {
    const a = p?.a?.[s]; if (!a) continue;
    const i = p.periods.indexOf(k); if (i >= 0 && a[i] != null) return a[i];
  }
  return null;
}
const fmtNum = n => n == null || !isFinite(n) ? '—' : n >= 1e12 ? F[2].format(n / 1e12) + ' tn' : n >= 1e9 ? F[2].format(n / 1e9) + ' mr' : n >= 1e6 ? F[2].format(n / 1e6) + ' mn' : n >= 1e3 ? F[1].format(n / 1e3) + ' bin' : F[0].format(n);
const pctSpan = v => v == null ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span>`;
const fmtCapC = (m, cur) => !m ? '—' : m >= 1e6 ? F[2].format(m / 1e6) + ' tn ' + cur : m >= 1e3 ? F[2].format(m / 1e3) + ' mr ' + cur : F[0].format(m) + ' mn ' + cur;
function sparkSvg(arr, live) {
  const a = (arr || []).slice();
  if (live && a.length && Math.abs(a[a.length - 1] - live) / live > 1e-4) { a.push(live); if (a.length > 8) a.shift(); }
  if (a.length < 2) return '<span class="mute">—</span>';
  const mn = Math.min(...a), mx = Math.max(...a), w = 100, h = 32, k = (mx - mn) || 1;
  const pts = a.map((v, i) => `${(i / (a.length - 1) * w).toFixed(1)},${(h - 3 - (v - mn) / k * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="spark ${a[a.length - 1] >= a[0] ? 'up' : 'down'}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}
function bLogo(s, id, cls = 'sm') {
  const label = esc(s.replace(/[^A-Z0-9]/gi, '').slice(0, 2));
  if (!id || logoMemo.get('b:' + s) === 'none') return `<span class="lg txt ${cls}" style="--c:${coinColor(s)}" data-t="${label}" aria-hidden="true"></span>`;
  return `<span class="lg ${cls}" style="--c:${coinColor(s)}" data-t="${label}" aria-hidden="true"><img class="lgi" src="https://s3-symbol-logo.tradingview.com/${esc(id)}.svg" data-k="b:${esc(s)}" data-f="" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
}
const rowLogo = (x, cls = 'sm') => x.m === 'bist' ? bLogo(x.s, x.logo, cls) : logo(x.s, x.m === 'kripto', cls);
const TV_SEC_TR = { 'Commercial Services': 'Ticari hizmetler', Communications: 'İletişim', 'Consumer Durables': 'Dayanıklı tüketim', 'Consumer Non-Durables': 'Gıda ve tüketim', 'Consumer Services': 'Tüketici hizmetleri', 'Distribution Services': 'Dağıtım', 'Electronic Technology': 'Elektronik ve savunma', 'Energy Minerals': 'Enerji', Finance: 'Finans', 'Health Services': 'Sağlık hizmetleri', 'Health Technology': 'Sağlık teknolojisi', 'Industrial Services': 'Endüstriyel hizmetler', Miscellaneous: 'Diğer', 'Non-Energy Minerals': 'Madencilik ve metal', 'Process Industries': 'Kimya ve proses', 'Producer Manufacturing': 'İmalat', 'Retail Trade': 'Perakende', 'Technology Services': 'Teknoloji hizmetleri', Transportation: 'Ulaştırma', Utilities: 'Elektrik ve kamu hizmetleri', Government: 'Kamu' };
const secTr = x => x.m === 'bist' ? (TV_SEC_TR[x.sec] || x.sec) : (SECTOR_TR[x.sec] || x.sec);
const curOf = x => x.m === 'bist' ? '₺' : '$';

function mkRows() {
  const q = mkt.live?.q; if (!q || !us.data.length) return;
  const e1y = mkt.live.e1y || {}, av = mkt.pf?.av || mkt.perf?.av || {}, aum = mkt.aum || {}, fe = mkt.fund?.e;
  mkt.rows = us.data.filter(r => q[r[0]]).map(r => {
    const v = q[r[0]], a = av[r[0]] ?? null, ta = fe ? fe.a[r[0]]?.[fe.ix.aum] : null;
    return { m: 'us', s: r[0], n: r[1], t: r[3], sec: r[4], p: v[0], c: v[1], vol: v[2] || null, tv: v[2] ? v[0] * v[2] : null,
      cap: r[3] === 'H' ? (v[3] ?? r[5] ?? null) : null, aum: ta ?? (aum[r[0]] != null ? aum[r[0]] * 1e6 : null), av: a,
      rv: v[4] ?? (v[2] && a ? v[2] / a : null), e1y: e1y[r[0]] ?? null };
  });
}
const BIST_IDX_ORD = ['XU100', 'XU030', 'XU050', 'XUTUM', 'XBANK', 'XUSIN', 'XUMAL', 'XUTEK', 'XUHIZ', 'XHOLD', 'XKTUM', 'XK100', 'XSIST'];
function mkBRows() {
  const b = mkt.bist; if (!b) return;
  const fe = mkt.bfund?.e;
  mkt.brows = Object.entries(b.q).map(([s, v]) => {
    const n = b.n?.[s] || [s, '', '', 'H'], av = b.av?.[s] ?? null, oi = BIST_IDX_ORD.indexOf(s);
    return { m: 'bist', s, n: n[0], t: n[3] === 'Y' ? 'E' : n[3], sub: n[3], sec: n[1], logo: n[2], p: v[0], c: v[1], vol: v[2] || null,
      tv: b.tv?.[s] != null ? b.tv[s] * 1e6 : (v[2] ? v[0] * v[2] : null), cap: n[3] === 'H' ? v[3] : null,
      aum: fe ? fe.a[s]?.[fe.ix.aum] ?? null : null, av, rv: v[4] ?? (v[2] && av ? v[2] / av : null), ord: oi < 0 ? 99 : oi };
  });
}
function rowPer(x, k) {
  if (k === 'G') return x.c;
  if (x.m === 'kripto') return { '1H': x.p7, '1A': x.p30, '1Y': x.p1y }[k] ?? null;
  if (x.m === 'us') return k === '1Y' ? perOf(x.s, k) ?? x.e1y : perOf(x.s, k);
  const b = mkt.bist, i = b?.periods ? b.periods.indexOf(k) : -1;
  return i < 0 ? null : b.pf?.[x.s]?.[i] ?? null;
}
function fundOf(x, k) {
  if (x.m === 'kripto') return null;
  const f = x.m === 'bist' ? mkt.bfund : mkt.fund, g = f?.[x.t === 'H' ? 'h' : 'e'];
  if (!g || g.ix[k] == null) return null;
  return g.a[x.s]?.[g.ix[k]] ?? null;
}

/* ---- göstergeler, biçimleri ve filtre seçenekleri ---- */
function moneyOpts(bins, cur, mul) {
  const b = bins.map(v => v * mul), last = b[b.length - 1], o = [[`${last}-1e18`, `${fmtNum(last)} ${cur} üstü`]];
  for (let i = b.length - 1; i > 0; i--) o.push([`${b[i - 1]}-${b[i]}`, `${fmtNum(b[i - 1])}–${fmtNum(b[i])} ${cur}`]);
  o.push([`0-${b[0]}`, `${fmtNum(b[0])} ${cur} altı`]);
  return o;
}
const curM = m => m === 'bist' ? '₺' : '$', mulOf = m => m === 'bist' ? 10 : 1;
const PN = (a, b) => [['0-1e18', a], ['-1e18-0', b]];
const P_PROF = [['20-1e9', '%20 üstü'], ['10-20', '%10–20'], ['0-10', '%0–10'], ['-1e9-0', 'Negatif']];
const P_MARG = [['30-1e9', '%30 üstü'], ['15-30', '%15–30'], ['0-15', '%0–15'], ['-1e9-0', 'Negatif']];
var XS_O = [['0-0', 'Bugün yukarı kesti'], ['0-5', 'Son 5 günde yukarı kesti'], ['0-20', 'Son 20 günde yukarı kesti'], ['-0.5--0.5', 'Bugün aşağı kesti'], ['-5.5--0.1', 'Son 5 günde aşağı kesti'], ['-20.5--0.1', 'Son 20 günde aşağı kesti']];
const P_GROW = [['25-1e9', '%25 üstü'], ['10-25', '%10–25'], ['0-10', '%0–10'], ['-1e9-0', 'Küçülen']];
const P_CR = [['2-1e9', '2 üstü'], ['1-2', '1–2'], ['0-1', '1 altı']];
const P_RET = [['50-1e9', '+%50 üstü'], ['25-1e9', '+%25 üstü'], ['10-1e9', '+%10 üstü'], ['0-1e9', 'Artıda'], ['-1e9-0', 'Ekside'], ['-1e9--10', '−%10 altı'], ['-1e9--25', '−%25 altı']];
const MET = {
  px: { l: 'Fiyat', f: 'px', o: m => m === 'bist' ? [['0-10', '10 ₺ altı'], ['10-50', '10–50 ₺'], ['50-200', '50–200 ₺'], ['200-1000', '200–1.000 ₺'], ['1000-1e9', '1.000 ₺ üstü']]
    : [['0-5', '5 $ altı'], ['5-20', '5–20 $'], ['20-100', '20–100 $'], ['100-500', '100–500 $'], ['500-1e9', '500 $ üstü']] },
  ch: { l: 'Günlük değişim', f: 'pct', o: [['5-1e9', '+%5 üstü'], ['2-1e9', '+%2 üstü'], ['0-1e9', 'Yükselenler'], ['-1e9-0', 'Düşenler'], ['-1e9--2', '−%2 altı'], ['-1e9--5', '−%5 altı']] },
  per: { l: 'Getiri (seçili dönem)', h: () => PER_TR[bv.per], f: 'pct', o: P_RET },
  tv: { l: 'İşlem değeri', f: 'm', o: m => moneyOpts([1e6, 1e7, 1e8, 1e9], curM(m), mulOf(m)), t: 'Bugün el değiştiren tutar (fiyat × hacim)' },
  vol: { l: 'Hacim', f: 'n0', o: [['1e7-1e15', '10 mn üstü'], ['1e6-1e15', '1 mn üstü'], ['1e5-1e15', '100 bin üstü'], ['0-1e5', '100 bin altı']] },
  rv: { l: 'Göreceli hacim', f: 'rv', o: [['3-1e9', '3 kat üstü'], ['2-1e9', '2 kat üstü'], ['1.5-1e9', '1,5 kat üstü'], ['0-0.7', 'Normalin altında']], t: 'Bugünkü hacim / ortalama hacim' },
  av: { l: 'Ort. hacim', f: 'n0', t: 'Son 30 günün ortalama günlük hacmi' },
  cap: { l: 'Piyasa değeri', f: 'cap', o: m => m === 'bist'
    ? [['500000-1e12', '500 mr ₺ üstü'], ['100000-500000', '100–500 mr ₺'], ['20000-100000', '20–100 mr ₺'], ['5000-20000', '5–20 mr ₺'], ['0-5000', '5 mr ₺ altı']]
    : [['200000-1e12', 'Dev (200 mr $ üstü)'], ['10000-200000', 'Büyük (10–200 mr $)'], ['2000-10000', 'Orta (2–10 mr $)'], ['300-2000', 'Küçük (0,3–2 mr $)'], ['0-300', 'Mikro (0,3 mr $ altı)']] },
  sec: { l: 'Sektör', f: 'sec', o: 'sec' },
  pe: { l: 'F/K', f: 'x', o: [['0-10', '10 altı'], ['10-20', '10–20'], ['20-40', '20–40'], ['40-1e9', '40 üstü'], ['-1e9-0', 'Zararda (negatif)']], t: 'Fiyat / Kazanç (son 12 ay)' },
  pb: { l: 'PD/DD', f: 'x', o: [['0-1', '1 altı'], ['1-3', '1–3'], ['3-10', '3–10'], ['10-1e9', '10 üstü']], t: 'Piyasa değeri / Defter değeri' },
  ps: { l: 'Fiyat/Satış', f: 'x', o: [['0-1', '1 altı'], ['1-5', '1–5'], ['5-1e9', '5 üstü']] },
  evebitda: { l: 'FD/FAVÖK', f: 'x', o: [['0-8', '8 altı'], ['8-15', '8–15'], ['15-30', '15–30'], ['30-1e9', '30 üstü'], ['-1e9-0', 'Negatif']], t: 'Firma değeri / FAVÖK' },
  peg: { l: 'PEG', f: 'x', o: [['0-1', '1 altı'], ['1-2', '1–2'], ['2-1e9', '2 üstü']], t: 'F/K / kâr büyümesi' },
  roe: { l: 'Özkaynak karlılığı', f: '%', o: P_PROF }, roa: { l: 'Aktif karlılığı', f: '%', o: P_PROF },
  roic: { l: 'ROIC', f: '%', o: P_PROF, t: 'Yatırılan sermayenin getirisi' },
  gm: { l: 'Brüt kâr marjı', f: '%', o: P_MARG }, om: { l: 'Faaliyet kâr marjı', f: '%', o: P_MARG }, nm: { l: 'Net kâr marjı', f: '%', o: P_MARG },
  cr: { l: 'Cari oran', f: 'x', o: P_CR }, qr: { l: 'Likidite oranı', f: 'x', o: P_CR },
  de: { l: 'Kaldıraç (Borç/Özkaynak)', f: 'x', o: [['0-0.5', '0,5 altı'], ['0.5-1', '0,5–1'], ['1-2', '1–2'], ['2-1e9', '2 üstü']] },
  nde: { l: 'Net borç/FAVÖK', f: 'x', o: [['-1e9-0', 'Net nakitte'], ['0-1', '0–1'], ['1-3', '1–3'], ['3-1e9', '3 üstü']] },
  float: { l: 'Fiili dolaşım oranı', f: '%', o: [['0-25', '%25 altı'], ['25-50', '%25–50'], ['50-75', '%50–75'], ['75-101', '%75 üstü']] },
  dy: { l: 'Temettü verimi', f: '%', o: [['5-1e9', '%5 üstü'], ['2-5', '%2–5'], ['0.0001-2', '%2 altı'], ['-1-0.0001', 'Temettü yok']] },
  beta: { l: 'Beta', f: 'x', o: [['-1e9-0.8', '0,8 altı (sakin)'], ['0.8-1.2', '0,8–1,2'], ['1.2-1e9', '1,2 üstü (oynak)']] },
  emp: { l: 'Çalışan sayısı', f: 'n0' },
  rev: { l: 'Satışlar (12 ay)', f: 'm', o: m => moneyOpts([1e8, 1e9, 1e10], curM(m), mulOf(m)) },
  revg: { l: 'Satış büyümesi', f: 'pct', o: P_GROW, t: 'Yıllık değişim' },
  ni: { l: 'Net kâr (12 ay)', f: 'm', o: PN('Kârda', 'Zararda') },
  eps: { l: 'Hisse başı kâr', f: 'x' },
  epsg: { l: 'Hisse başı kâr büyümesi', f: 'pct', o: P_GROW },
  ebitda: { l: 'FAVÖK (12 ay)', f: 'm', o: PN('Pozitif', 'Negatif') },
  assets: { l: 'Toplam varlıklar', f: 'm', o: m => moneyOpts([1e8, 1e9, 1e10], curM(m), mulOf(m)) },
  debt: { l: 'Toplam borç', f: 'm', o: m => moneyOpts([1e8, 1e9, 1e10], curM(m), mulOf(m)) },
  ndebt: { l: 'Net borç', f: 'm', o: PN('Net borçlu', 'Net nakitte') },
  fcf: { l: 'Serbest nakit akımı', f: 'm', o: PN('Pozitif', 'Negatif') },
  tgt: { l: 'Ortalama hedef fiyat', f: 'px' },
  up: { l: 'Hedef fiyata potansiyel', f: 'pct', o: [['30-1e9', '%30 üstü'], ['10-30', '%10–30'], ['0-10', '%0–10'], ['-1e9-0', 'Hedefin üstünde']] },
  rec: { l: 'Analist önerisi', f: 'rec', o: [['1-1.5', 'Güçlü al'], ['1.5-2.5', 'Al'], ['2.5-3.5', 'Tut'], ['3.5-5.1', 'Sat']] },
  aum: { l: 'Fon büyüklüğü', f: 'm', o: m => moneyOpts([1e7, 1e8, 1e9, 1e10], curM(m), mulOf(m)) },
  er: { l: 'Gider oranı', f: '%2', o: [['0-0.1', '%0,10 altı'], ['0.1-0.5', '%0,10–0,50'], ['0.5-1', '%0,50–1'], ['1-1e9', '%1 üstü']] },
  f1m: { l: 'Para girişi (1 ay)', f: 'm', o: PN('Para girdi', 'Para çıktı') },
  f3m: { l: 'Para girişi (3 ay)', f: 'm', o: PN('Para girdi', 'Para çıktı') },
  f1y: { l: 'Para girişi (1 yıl)', f: 'm', o: PN('Para girdi', 'Para çıktı') },
  nav: { l: 'NAV farkı', f: 'pct', t: 'Fiyatın fonun net varlık değerine göre primi (+) ya da iskontosu (−)' },
  // teknikler
  rsi: { l: 'RSI (14)', f: 'x1', o: [['0-30', '30 altı (aşırı satım)'], ['30-50', '30–50'], ['50-70', '50–70'], ['70-101', '70 üstü (aşırı alım)']], t: 'Göreceli güç endeksi, günlük' },
  ta: { l: 'Teknik özet', f: 'ta', o: [['0.5-1.1', 'Güçlü al'], ['0.1-0.5', 'Al'], ['-0.1-0.1', 'Nötr'], ['-0.5--0.1', 'Sat'], ['-1.1--0.5', 'Güçlü sat']], t: 'Hareketli ortalamalar ve osilatörlerin toplam sinyali (TradingView)' },
  d50: { l: '50 günlüğe uzaklık', f: 'pct', o: [['0-1e9', 'Ortalamanın üstünde'], ['10-1e9', '%10’dan fazla üstünde'], ['-1e9-0', 'Ortalamanın altında'], ['-1e9--10', '%10’dan fazla altında']], t: 'Fiyatın 50 günlük ortalamaya göre farkı' },
  d200: { l: '200 günlüğe uzaklık', f: 'pct', o: [['0-1e9', 'Ortalamanın üstünde'], ['20-1e9', '%20’den fazla üstünde'], ['-1e9-0', 'Ortalamanın altında'], ['-1e9--20', '%20’den fazla altında']], t: 'Fiyatın 200 günlük ortalamaya göre farkı' },
  h52d: { l: '52 hafta zirvesine uzaklık', f: 'pct', o: [['-3-1e9', 'Zirvede (%3 içinde)'], ['-10--3', '%3–10 aşağıda'], ['-30--10', '%10–30 aşağıda'], ['-1e9--30', '%30’dan fazla aşağıda']] },
  l52d: { l: '52 hafta dibine uzaklık', f: 'pct', o: [['-1e9-3', 'Dipte (%3 içinde)'], ['3-20', '%3–20 yukarıda'], ['20-100', '%20–100 yukarıda'], ['100-1e9', '2 katından fazla']] },
  vola: { l: 'Oynaklık (1 ay)', f: '%', o: [['0-2', '%2 altı (sakin)'], ['2-4', '%2–4'], ['4-1e9', '%4 üstü (oynak)']], t: 'Günlük fiyat hareketinin ortalaması, son 1 ay' },
  p1y: { l: 'Getiri (1 yıl)', f: 'pct', o: [['100-1e9', 'İkiye katlandı (%100+)'], ['50-1e9', '%50 üstü'], ['0-1e9', 'Pozitif'], ['-1e9-0', 'Negatif'], ['-1e9--30', '%30’dan fazla düştü']] },
  // büyüme, marjlar, değerleme
  revq: { l: 'Satış büyümesi (çeyrek)', f: 'pct', o: P_GROW, t: 'Bir önceki çeyreğe göre' },
  epsq: { l: 'Hisse başı kâr büyümesi (çeyrek)', f: 'pct', o: P_GROW, t: 'Bir önceki çeyreğe göre' },
  nig: { l: 'Net kâr büyümesi', f: 'pct', o: P_GROW, t: 'Yıllık değişim' },
  ebg: { l: 'FAVÖK büyümesi', f: 'pct', o: P_GROW, t: 'Yıllık değişim' },
  ptm: { l: 'Vergi öncesi kâr marjı', f: '%', o: P_MARG }, fcfm: { l: 'Serbest nakit akımı marjı', f: '%', o: P_MARG },
  pfcf: { l: 'Fiyat/Serbest nakit akımı', f: 'x', o: [['0-10', '10 altı'], ['10-20', '10–20'], ['20-1e9', '20 üstü'], ['-1e9-0', 'Negatif']] },
  // temettüler
  dps: { l: 'Yıllık hisse başı temettü', f: 'px' },
  payout: { l: 'Temettü dağıtım oranı', f: '%', o: [['0-30', '%30 altı'], ['30-60', '%30–60'], ['60-100', '%60–100'], ['100-1e9', '%100 üstü (kârdan fazla)']], t: 'Kârın temettü olarak dağıtılan payı' },
  dgy: { l: 'Kesintisiz temettü artışı', f: 'yr', o: [['50-1e9', '50+ yıl (temettü kralı)'], ['25-1e9', '25+ yıl (aristokrat)'], ['10-1e9', '10+ yıl'], ['5-1e9', '5+ yıl']], t: 'Temettüyü üst üste kaç yıldır artırıyor' },
  dpy: { l: 'Kesintisiz temettü ödemesi', f: 'yr', o: [['25-1e9', '25+ yıl'], ['10-1e9', '10+ yıl'], ['5-1e9', '5+ yıl']], t: 'Üst üste kaç yıldır temettü ödüyor' },
  dpsg: { l: 'Temettü büyümesi', f: 'pct', o: P_GROW, t: 'Hisse başı temettünün yıllık değişimi' },
  // sinyaller (BIST: günlük kapanışlardan hesaplanır)
  upd: { l: 'Üst üste artı kapanış', f: 'gun', o: [['2-1e9', '2+ gün'], ['3-1e9', '3+ gün'], ['5-1e9', '5+ gün (bir hafta)'], ['7-1e9', '7+ gün'], ['10-1e9', '10+ gün']], t: 'Kaç işlem günüdür üst üste artıda kapanıyor' },
  dnd: { l: 'Üst üste eksi kapanış', f: 'gun', o: [['2-1e9', '2+ gün'], ['3-1e9', '3+ gün'], ['5-1e9', '5+ gün (bir hafta)'], ['7-1e9', '7+ gün']], t: 'Kaç işlem günüdür üst üste ekside kapanıyor' },
  wup: { l: 'Üst üste artı hafta', f: 'hf', o: [['1-1e9', 'Bu hafta artıda'], ['2-1e9', '2+ hafta'], ['3-1e9', '3+ hafta'], ['4-1e9', '4+ hafta'], ['6-1e9', '6+ hafta']], t: 'Kaç haftadır üst üste artıda kapanıyor (bu hafta dahil)' },
  wdn: { l: 'Üst üste eksi hafta', f: 'hf', o: [['1-1e9', 'Bu hafta ekside'], ['2-1e9', '2+ hafta'], ['3-1e9', '3+ hafta'], ['4-1e9', '4+ hafta']] },
  r5: { l: 'Getiri (5 gün)', f: 'pct', o: [['10-1e9', '%10 üstü'], ['5-1e9', '%5 üstü'], ['0-1e9', 'Pozitif'], ['-1e9-0', 'Negatif'], ['-1e9--5', '−%5 altı']] },
  eord: { l: 'EMA 5 / 8 / 13 sıralaması', f: 'ord', o: [['1-1', 'Yükselen (5 > 8 > 13)'], ['-1--1', 'Düşen (5 < 8 < 13)']], t: 'Kısa vadeli üssel ortalamaların dizilişi' },
  eord2: { l: 'EMA 20 / 50 / 200 sıralaması', f: 'ord', o: [['1-1', 'Yükselen (20 > 50 > 200)'], ['-1--1', 'Düşen (20 < 50 < 200)']], t: 'Orta ve uzun vadeli ortalamaların dizilişi' },
  mall: { l: 'Ortalamaların üstünde', f: '%', o: [['100-100', 'Hepsinin üstünde'], ['50-100', 'Çoğunun üstünde'], ['0-50', 'Çoğunun altında'], ['0-0', 'Hepsinin altında']], t: 'Fiyatın üstünde bulunduğu hareketli ortalamaların oranı' },
  x5_13: { l: 'EMA 5 / EMA 13 kesişimi', f: 'xs', o: XS_O, t: 'Kısa ortalamanın uzun ortalamayı kestiği gün' },
  x9_21: { l: 'EMA 9 / EMA 21 kesişimi', f: 'xs', o: XS_O },
  x20_50: { l: 'EMA 20 / EMA 50 kesişimi', f: 'xs', o: XS_O },
  x50_200: { l: 'SMA 50 / SMA 200 kesişimi', f: 'xs', o: [['0-20', 'Altın kesişim (son 20 gün)'], ['0-5', 'Altın kesişim (son 5 gün)'], ['-20.5--0.1', 'Ölüm kesişimi (son 20 gün)'], ['-5.5--0.1', 'Ölüm kesişimi (son 5 gün)']], t: '50 günlük ortalamanın 200 günlüğü yukarı (altın) ya da aşağı (ölüm) kesmesi' },
};
MET.qv = { l: 'İşlem hacmi (24 saat)', f: 'm', o: () => moneyOpts([1e6, 1e7, 1e8, 1e9], '$', 1) };
MET.crk = { l: 'Sıra (piyasa değeri)', f: 'n0', o: [['1-10', 'İlk 10'], ['1-50', 'İlk 50'], ['1-100', 'İlk 100'], ['101-500', '100–500 arası']] };
MET.athd = { l: 'Tüm zamanların zirvesine uzaklık', f: 'pct', o: [['-10-1e9', 'Zirveye yakın (%10 içinde)'], ['-50--10', '%10–50 aşağıda'], ['-80--50', '%50–80 aşağıda'], ['-1e9--80', '%80’den fazla aşağıda']] };
MET.hl = { l: 'Gün içi aralık', f: '%', o: [['0-3', '%3 altı'], ['3-8', '%3–8'], ['8-1e9', '%8 üstü']], t: '24 saatlik en yüksek / en düşük farkı' };
MET.p7 = { l: 'Getiri (7 gün)', f: 'pct', o: [['10-1e9', '%10 üstü'], ['0-1e9', 'Pozitif'], ['-1e9-0', 'Negatif'], ['-1e9--10', '−%10 altı']] };
MET.p30 = { l: 'Getiri (30 gün)', f: 'pct', o: [['20-1e9', '%20 üstü'], ['0-1e9', 'Pozitif'], ['-1e9-0', 'Negatif'], ['-1e9--20', '−%20 altı']] };
var MA_E = [5, 8, 9, 10, 13, 20, 21, 26, 30, 34, 50, 55, 89, 100, 144, 200], MA_S = [5, 10, 20, 30, 50, 100, 150, 200];
var MA_K = MA_E.map(n => 'e' + n).concat(MA_S.map(n => 's' + n));
var MA_O = [['0-1e9', 'Fiyat üstünde'], ['-1e9-0', 'Fiyat altında'], ['xu', 'Fiyat bugün yukarı kesti'], ['xd', 'Fiyat bugün aşağı kesti'],
  ['0-2', 'Fiyat hemen üstünde (%0–2)'], ['-2-0', 'Fiyat hemen altında (%0–2)'], ['5-1e9', 'Fiyat %5’ten fazla üstünde'], ['-1e9--5', 'Fiyat %5’ten fazla altında']];
MA_K.forEach(k => { const e = k[0] === 'e', n = k.slice(1); MET[k] = { l: `${e ? 'EMA' : 'SMA'} ${n}`, f: 'pct', o: m => m === 'bist' ? MA_O : MA_O.filter(o => o[0][0] !== 'x'), t: `Fiyatın ${n} günlük ${e ? 'üssel' : 'basit'} hareketli ortalamaya uzaklığı (%)` }; });
var maLbl = k => MET[k] ? MET[k].l : k;
function taTxt(v) { return v >= 0.5 ? 'Güçlü al' : v >= 0.1 ? 'Al' : v > -0.1 ? 'Nötr' : v > -0.5 ? 'Sat' : 'Güçlü sat'; }
const recTr = v => v <= 1.5 ? 'Güçlü al' : v <= 2.5 ? 'Al' : v <= 3.5 ? 'Tut' : v <= 4.5 ? 'Sat' : 'Güçlü sat';
function fmtMet(k, v, x) {
  if (v == null || (typeof v === 'number' && !isFinite(v))) return '<span class="mute">—</span>';
  switch ((MET[k] || {}).f) {
    case 'pct': return pctSpan(v);
    case '%': return (v < 0 ? '−%' : '%') + F[1].format(Math.abs(v));
    case '%2': return (v < 0 ? '−%' : '%') + F[2].format(Math.abs(v));
    case 'x': return F[2].format(v);
    case 'n0': return fmtNum(v);
    case 'm': return `<span class="${v < 0 ? 'down-t' : ''}">${v < 0 ? '−' : ''}${fmtNum(Math.abs(v))} ${curOf(x)}</span>`;
    case 'px': return fmtPx(v) + ' ' + curOf(x);
    case 'cap': return esc(fmtCapC(v, curOf(x)));
    case 'rv': return `<span class="${v >= 2 ? 'rv-hi' : v >= 1.2 ? 'rv-up' : ''}">${F[2].format(v)}</span>`;
    case 'rec': return `<span class="rec r${Math.round(v)}">${recTr(v)}</span>`;
    case 'x1': return F[1].format(v);
    case 'ta': return `<span class="rec ${v >= 0.1 ? 'r1' : v > -0.1 ? 'r3' : 'r5'}">${taTxt(v)}</span>`;
    case 'yr': return `${F[0].format(v)} yıl`;
    case 'gun': return v ? `<span class="${k === 'dnd' ? 'down-t' : 'up-t'}">${F[0].format(v)} gün</span>` : '<span class="mute">0</span>';
    case 'hf': return v ? `<span class="${k === 'wdn' ? 'down-t' : 'up-t'}">${F[0].format(v)} hafta</span>` : '<span class="mute">0</span>';
    case 'ord': return v > 0 ? '<span class="up-t">Yükselen</span>' : v < 0 ? '<span class="down-t">Düşen</span>' : '<span class="mute">Karışık</span>';
    case 'txt': return esc(String(v));
    case 'dt': return new Date(v * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
    case 'xs': { const g = v >= 0 ? v : -v - 0.5; return `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${v >= 0 ? '↑' : '↓'} ${g ? F[0].format(g) + ' gün önce' : 'bugün'}</span>`; }
  }
  return esc(String(v));
}
const CATS = {
  H: [['pop', 'Popüler filtreler', ['per', 'pe', 'float', 'roe', 'pb', 'evebitda', 'cr', 'nde', 'peg', 'de', 'roic']],
    ['gen', 'Genel bilgiler', ['sec', 'cap', 'float', 'beta', 'emp']],
    ['pv', 'Fiyat ve hacim', ['px', 'ch', 'per', 'tv', 'vol', 'rv']],
    ['tek', 'Teknikler', ['rsi', 'ta', 'd50', 'd200', 'h52d', 'l52d', 'vola', 'p1y']],
    ['ma', 'Hareketli ortalamalar', MA_K, ['e5', 'e8', 'e13', 'e21', 'e50', 'e200', 's50', 's200']],
    ['sig', 'Sinyaller', ['upd', 'dnd', 'wup', 'wdn', 'r5', 'eord', 'eord2', 'mall', 'x5_13', 'x9_21', 'x20_50', 'x50_200']],
    ['mul', 'Değerleme', ['pe', 'pb', 'ps', 'evebitda', 'peg', 'pfcf']],
    ['prof', 'Karlılık', ['roe', 'roa', 'roic', 'gm', 'om', 'nm']],
    ['buy', 'Büyüme', ['revg', 'revq', 'epsg', 'epsq', 'nig', 'ebg']],
    ['marj', 'Marjlar', ['gm', 'om', 'ptm', 'nm', 'fcfm']],
    ['div', 'Temettüler', ['dy', 'dps', 'payout', 'dgy', 'dpy', 'dpsg']],
    ['lev', 'Kaldıraç oranları', ['de', 'nde', 'cr', 'qr']],
    ['inc', 'Gelir tablosu', ['rev', 'revg', 'ni', 'eps', 'epsg', 'ebitda']],
    ['bal', 'Bilanço ve nakit akımı', ['assets', 'debt', 'ndebt', 'fcf']],
    ['tgt', 'Hedef fiyat ve temettü', ['up', 'tgt', 'rec', 'dy']]],
  K: [['pv', 'Fiyat ve hacim', ['ch', 'per', 'qv', 'cap', 'crk', 'hl']], ['perf', 'Performans', ['p7', 'p30', 'p1y', 'athd']]],
  E: [['pv', 'Fiyat ve hacim', ['px', 'ch', 'per', 'tv', 'vol', 'rv']],
    ['fon', 'Fon bilgileri', ['aum', 'er', 'f1m', 'f3m', 'f1y', 'dy', 'nav']]]
};

/* ---- tablo ---- */
/* ---- tema kartları: fon ve ETF listesini tek tıkla bir temaya süzer (altın, teknoloji, yapay zekâ…) ---- */
var TH_IC = {
  altin: 'M3 19h8l-1.6-5H4.6zM13 19h8l-1.6-5h-4.8zM8 12h8l-1.6-5H9.6z',
  gumus: 'M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5',
  tek: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4',
  yz: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  katilim: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  bank: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
  temettu: 'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.7 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3',
  yabanci: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  enerji: 'M13 2L4 14h7l-1 8 9-12h-7z',
  saglik: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  savunma: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z',
  esg: 'M5 19c0-8 5-14 15-15 0 10-6 15-14 15zM5 19l7-7',
  blok: 'M3 3h7v7H3zM14 14h7v7h-7zM10 6.5h4.5V14M6.5 10v4.5H14',
  tarim: 'M12 21V8M12 8c-2-1-3-2.6-3-4.6 2 0 3 1.4 3 3 0-1.6 1-3 3-3 0 2-1 3.6-3 4.6zM12 13c-2.2-.6-3.5-2-3.5-4M12 13c2.2-.6 3.5-2 3.5-4M12 18c-2.2-.6-3.5-2-3.5-4M12 18c2.2-.6 3.5-2 3.5-4',
  doviz: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5',
  pp: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6.5 10v4M17.5 10v4',
  bist: 'M3 20h18M5 16l4-5 3.5 3L19 6M15 6h4v4',
  ihracat: 'M3 15h18l-2.2 5H5.2zM6 15V9h12v6M12 9V4l4 2.5',
  tahvil: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  reit: 'M4 21V9l8-6 8 6v12M9.5 21v-6h5v6',
  btc: 'M8 5v14M8 5h5.5a3.5 3.5 0 0 1 0 7H8m0 0h6.5a3.5 3.5 0 0 1 0 7H8M10.5 3v2M10.5 19v2M13.5 3v2M13.5 19v2',
};
var TH_BG = {
  altin: '#7a4d0c,#c9962f 55%,#e9c46a', gumus: '#3f4652,#8e96a3 55%,#cfd4db', tek: '#14245c,#2f5ec8', yz: '#3b1679,#7c4ddb', katilim: '#10343a,#1f6f66',
  bank: '#262f3d,#566173', temettu: '#064e3b,#0f9f6e', yabanci: '#0b3e5e,#1288c4', enerji: '#7c2d12,#e0701d', saglik: '#7f1233,#d9466b',
  savunma: '#1f2a1c,#56702e', esg: '#14532d,#2f9e56', blok: '#2a2370,#b7791f', tarim: '#5c3a0d,#b8871a', doviz: '#123a7a,#13865a',
  pp: '#0d5a54,#2aa198', bist: '#6b1020,#c8243f', ihracat: '#163a74,#0b8bab', tahvil: '#2b3a55,#5b7bb0', reit: '#4a2e1c,#a0673d', btc: '#5a3300,#e88a0c',
};
var FTH = [
  ['altin', 'Altın', r => r[4] === 'Altın' || /ALTIN(?!CI)/.test(r[1])],
  ['gumus', 'Gümüş ve kıymetli madenler', r => r[4] === 'Gümüş' || r[4] === 'Kıymetli Madenler' || /GÜMÜŞ|KIYMETLİ MADEN|PLATİN/.test(r[1])],
  ['tek', 'Teknoloji', r => r[4] === 'Teknoloji' || /TEKNOLOJ|BİLİŞİM|DİJİTAL|DİGİTAL|YARI ?İLETKEN|SİBER|ROBOT|İNOVASYON/.test(r[1])],
  ['yz', 'Yapay zekâ ve robotik', r => /YAPAY ZEK|ROBOT/.test(r[1])],
  ['katilim', 'Katılım (faizsiz)', r => isKat(r)],
  ['bank', 'Bankacılık ve finans', r => r[4] === 'Bankacılık' || /BANKA|FİNANS/.test(r[1])],
  ['temettu', 'Temettü', r => isDiv(r)],
  ['yabanci', 'Yabancı hisseler', r => r[4] === 'Yabancı' || /YABANCI|AMERİKA|\bABD\b|NASDAQ|GLOBAL/.test(r[1])],
  ['enerji', 'Enerji', r => r[4] === 'Enerji' || /ENERJİ|PETROL|YENİLENEBİLİR/.test(r[1])],
  ['saglik', 'Sağlık', r => r[4] === 'Sağlık' || /SAĞLIK|BİYOTEK|İLAÇ|GENETİK|MEDİKAL/.test(r[1])],
  ['savunma', 'Havacılık ve savunma', r => /SAVUNMA|HAVACILIK/.test(r[1])],
  ['esg', 'Sürdürülebilirlik', r => r[4] === 'Sürdürülebilirlik' || /SÜRDÜRÜLEBİLİR|\bESG\b|İKLİM|YEŞİL/.test(r[1])],
  ['blok', 'Blokzincir ve metaverse', r => /BLOK ?ZİNCİR|BLOCK ?CHA[İI]N|KRİPTO|METAVERSE|FİNTEK|FİNANSAL TEKNOLOJ|DİJİTAL VARLIK/.test(r[1])],
  ['tarim', 'Tarım ve gıda', r => /TARIM|GIDA/.test(r[1])],
  ['doviz', 'Eurobond ve döviz', r => r[4] === 'Eurobond' || r[4] === 'Döviz' || /EUROBOND|DÖVİZ/.test(r[1])],
  ['pp', 'Para piyasası', r => r[4] === 'Para Piyasası' || /PARA PİYASASI/.test(r[1])],
  ['bist', 'BIST endeks', r => r[4] === 'Endeks' || /BIST ?(30|50|100)|ENDEKSİ HİSSE/.test(r[1])],
  ['ihracat', 'İhracatçı şirketler', r => r[4] === 'İhracatçı Şirketler' || /İHRACATÇI/.test(r[1])],
];
var ETH = [
  ['altin', 'Altın', /\bgold\b/i], ['gumus', 'Gümüş ve kıymetli madenler', /silver|precious|platinum|palladium/i],
  ['tek', 'Teknoloji', /technolog|\btech\b|semiconductor|software|internet|cloud|cyber/i], ['yz', 'Yapay zekâ ve robotik', /artificial intelligence|\bAI\b|robotic|automation/i],
  ['katilim', 'İslami (faizsiz)', /islamic|shariah?|halal/i], ['bank', 'Bankacılık ve finans', /\bbank|financial/i],
  ['temettu', 'Temettü', /dividend/i], ['btc', 'Bitcoin ve kripto', /bitcoin|ethereum|\bether\b|crypto|blockchain|solana|\bXRP\b/i],
  ['enerji', 'Enerji', /energy|\boil\b|natural gas|uranium|nuclear|\bMLP\b/i], ['esg', 'Temiz enerji ve ESG', /\bESG\b|sustainab|clean|solar|renewable|climate|\bwind\b/i],
  ['saglik', 'Sağlık', /health|biotech|pharma|medical|genomic/i], ['savunma', 'Havacılık ve savunma', /defen[cs]e|aerospace/i],
  ['bist', 'S&P 500', /S&P 500/i], ['yabanci', 'Gelişen piyasalar', /emerging/i],
  ['tahvil', 'Tahvil', /treasury|\bbonds?\b|aggregate/i], ['reit', 'Gayrimenkul', /real estate|\bREIT/i],
];
function thCard(k, lbl, n, on, ic, u = 'fon') {
  return `<button type="button" class="th-card${on ? ' on' : ''}" data-th="${k}" style="--g:linear-gradient(135deg,${TH_BG[ic] || TH_BG.bank})" aria-pressed="${on}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TH_IC[ic] || TH_IC.bank}"/></svg><b>${esc(lbl)}</b><small>${F[0].format(n)} ${u}</small></button>`;
}
function thEtfKey(x) { const e = mkt.etfx && mkt.etfx[x.s]; return `${x.n || ''} ${e && e[4] || ''}`; }
function etfTheme(x, k) { const t = ETH.find(z => z[0] === k); return !t || t[2].test(thEtfKey(x)); }
function thLoadEtfx() { return memo('etfx', () => liveGet('etfx.json', 36e5).then(j => (mkt.etfx = j && j.a || {}))); }
function bvThRender() {
  const box = $('#bvTh'); if (!box) return;
  const show = bv.m === 'us' && bv.tab === 'E';
  box.hidden = !show; if (!show) return;
  if (!mkt.etfx) { thLoadEtfx().then(() => { if (bv.m === 'us' && bv.tab === 'E') renderBV(); }); }
  const rows = srcRows().filter(x => x.t === 'E' && liquid(x));
  box.innerHTML = ETH.map(([k, l, re]) => [k, l, rows.filter(x => re.test(thEtfKey(x))).length]).filter(t => t[2] > 0)
    .map(([k, l, n]) => thCard(k, l, n, bv.th === k, k, 'ETF')).join('');
}
function tfThRender() {
  const box = $('#tfTh'); if (!box || !tf || !tf.j) return;
  const rows = tf.j.f.filter(r => r[6] === tf.g && (tf.g !== 'Y' || tf.serb || !r[5]));
  box.innerHTML = FTH.map(([k, l, fn]) => [k, l, rows.filter(fn).length]).filter(t => t[2] > 0).map(([k, l, n]) => thCard(k, l, n, tf.th === k, k)).join('');
}
const bv = { m: 'us', tab: 'H', per: '1A', lim: 20, q: '', fq: '', th: '', f: { kind: 'H' }, cat: 'pop',
  sort: { 'us:H': ['cap', -1], 'us:E': ['aum', -1], 'us:S': ['tv', -1], 'bist:H': ['cap', -1], 'bist:X': ['ord', 1], 'bist:E': ['tv', -1], 'bist:S': ['tv', -1], 'kripto:S': ['cap', -1] } };
const TABS = { us: [['H', 'Hisseler'], ['E', 'ETF'], ['S', 'Tarayıcı']], bist: [['H', 'Hisseler'], ['X', 'Endeksler'], ['E', 'Fonlar (BYF)'], ['S', 'Tarayıcı']], kripto: [['S', 'Kripto tarayıcı']] };
const skey = () => `${bv.m}:${bv.tab}`;
const kindNow = () => bv.tab === 'S' ? bv.f.kind : bv.tab;
const srcRows = () => bv.m === 'bist' ? mkt.brows : bv.m === 'kripto' ? cRows() : mkt.rows;
/* kripto tarayıcı satırları: canlı fiyat (Binance/OKX/CoinGecko) + CoinGecko piyasa değeri ve getiriler */
let crC = null, crT = 0;
function cRows() {
  if (crC && Date.now() - crT < 5000) return crC;
  const out = [];
  const STB = new Set(['USDT', 'USDC', 'FDUSD', 'TUSD', 'DAI', 'USDP', 'BUSD', 'USDE', 'USDS', 'PYUSD', 'USD1', 'EUR', 'EURI', 'AEUR', 'TRY', 'BRL', 'USDD', 'RLUSD', 'GUSD', 'FRAX', 'LUSD', 'USDB', 'USDX', 'BFUSD', 'XUSD', 'USDF', 'USD0', 'SUSDE', 'SUSDS']);
  const keys = new Set(Object.keys(prices)); for (const k in cgMeta) if (cgMeta[k].cp) keys.add(k);
  for (const s of keys) {
    if (STB.has(s) || /^(UP|DOWN|BULL|BEAR)$|(UP|DOWN)$/.test(s) && s.length > 4 && !cgMeta[s]) continue;
    const r = rankOf(s), g = cgMeta[s] || {};
    let q = prices[s];
    if (!q || !q.p) { if (!g.cp) continue; q = { p: g.cp, c: g.cc || 0, q: g.cv, h: g.ch, l: g.cl }; }
    if (r >= 1e6 && !(q.q > 2e4)) continue;
    out.push({ m: 'kripto', t: 'H', s, n: coinName(s), p: q.p, c: q.c, qv: q.q || null, cap: g.cap ? g.cap / 1e6 : null, crk: r < 1e6 ? r : null,
      p7: g.p7 ?? null, p30: g.p30 ?? null, p1y: g.p1y ?? null, athd: g.athd ?? null, hl: q.h && q.l ? (q.h / q.l - 1) * 100 : null });
  }
  crC = out; crT = Date.now(); return out;
}
/* ---- Coin sepetleri: tema bazlı eşit ağırlıklı gruplar ---- */
const BSK = [
  ['L1', 'Layer 1 liderleri', 'Kendi blokzinciri olan büyük ağlar', ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'TRX', 'AVAX', 'SUI', 'TON', 'DOT', 'NEAR', 'APT', 'ATOM', 'ALGO', 'HBAR', 'XLM', 'LTC', 'BCH', 'ETC', 'SEI', 'KAS', 'EGLD', 'XTZ', 'FTM', 'S']],
  ['AI', 'Yapay zeka', 'Yapay zeka, veri ve hesaplama ağları', ['FET', 'RENDER', 'TAO', 'NEAR', 'ICP', 'GRT', 'WLD', 'VIRTUAL', 'AKT', 'ARKM', 'IO', 'AIOZ', 'OCEAN', 'AGIX', 'AI16Z', 'PHB', 'NMR', 'CTXC', 'GLM', 'THETA', 'KAITO', 'COOKIE']],
  ['DeFi', 'DeFi', 'Merkeziyetsiz borsa, borç verme ve türev protokolleri', ['UNI', 'AAVE', 'LINK', 'HYPE', 'MKR', 'INJ', 'PENDLE', 'ENA', 'LDO', 'CRV', 'COMP', 'SNX', 'SUSHI', 'CAKE', 'DYDX', 'JUP', 'RUNE', '1INCH', 'GMX', 'RAY', 'MORPHO', 'ETHFI', 'JTO', 'AERO', 'BAL', 'YFI']],
  ['MEME', 'Meme coinler', 'Topluluk ve mizah kökenli coinler', ['DOGE', 'SHIB', 'PEPE', 'WIF', 'BONK', 'FLOKI', 'TRUMP', 'FARTCOIN', 'POPCAT', 'BRETT', 'MEW', 'BOME', 'NEIRO', 'PNUT', 'TURBO', 'MOG', 'PENGU', 'SPX', 'DOGS', 'MEME', 'BABYDOGE', 'PEOPLE', '1000SATS', 'ACT', 'GOAT']],
  ['L2', 'Layer 2 ve ölçekleme', 'Ethereum ve Bitcoin üzerinde çalışan hızlı ağlar', ['ARB', 'OP', 'POL', 'STRK', 'IMX', 'MNT', 'ZK', 'METIS', 'STX', 'BLAST', 'MANTA', 'SKL', 'LRC', 'CELO', 'ZRO', 'TAIKO', 'SCR', 'BOBA', 'CTSI']],
  ['GAME', 'Oyun ve metaverse', 'Blokzincir oyunları ve sanal dünyalar', ['IMX', 'SAND', 'MANA', 'AXS', 'GALA', 'BEAM', 'APE', 'ILV', 'ENJ', 'PIXEL', 'YGG', 'RON', 'NOT', 'MAGIC', 'SUPER', 'PRIME', 'ALICE', 'GMT', 'BIGTIME', 'XAI', 'PORTAL']],
  ['RWA', 'Gerçek varlık ve altın', 'Altın, tahvil ve gerçek varlıkları blokzincire taşıyan projeler', ['ONDO', 'PAXG', 'XAUT', 'OM', 'LINK', 'PLUME', 'CFG', 'POLYX', 'TRU', 'SYRUP', 'RSR', 'GFI', 'MPL', 'CPOOL', 'DUSK', 'LTO']],
  ['INFRA', 'Altyapı, depolama ve oracle', 'Veri, depolama, oracle ve ağ altyapısı', ['LINK', 'FIL', 'AR', 'PYTH', 'BAND', 'API3', 'STORJ', 'HNT', 'IOTX', 'QNT', 'TRB', 'FLUX', 'ANKR', 'W', 'TIA', 'EIGEN', 'JASMY', 'IOTA', 'VET']],
  ['CEX', 'Borsa tokenları', 'Kripto borsalarının kendi tokenları', ['BNB', 'OKB', 'CRO', 'LEO', 'KCS', 'GT', 'BGB', 'MX', 'HT', 'WOO']],
  ['PRIV', 'Gizlilik coinleri', 'İşlemleri gizli tutmaya odaklanan ağlar', ['XMR', 'ZEC', 'DASH', 'ROSE', 'SCRT', 'ZEN', 'DCR', 'ARRR', 'BEAM', 'FIRO']] ];
var bsk = { p: 'c', open: new Set() };
const bskHas = s => (prices[s] && prices[s].p) || (cgMeta[s] && cgMeta[s].cp);
function bskRender() {
  const box = $('#bskG'); if (!box) return;
  const P = bsk.p, val = s => P === 'c' ? (prices[s] && prices[s].p ? prices[s].c : cgMeta[s] && cgMeta[s].cc) : (cgMeta[s] && cgMeta[s][P]);
  const html = BSK.map(([tag, name, sub, L]) => {
    const C = L.filter(bskHas), op = bsk.open.has(tag), N = 10;
    if (C.length < 2) return '';
    const v = C.map(val).filter(x => x != null && isFinite(x)), avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    const srt = C.slice().sort((a, b) => (val(b) ?? -1e9) - (val(a) ?? -1e9)), mx = Math.max(...v.map(Math.abs), 1);
    const up = v.filter(x => x > 0).length;
    return `<div class="bsk-c ${avg == null ? '' : avg >= 0 ? 'up' : 'dn'}">
      <div class="bsk-h"><span class="bsk-t">${tag}</span><span><b>${esc(name)}</b><small>${esc(sub)}</small></span><span class="bsk-a">${avg == null ? '—' : pctSpan(avg)}</span></div>
      <div class="bsk-l">${(op ? srt : srt.slice(0, N)).map(s => { const x = val(s); return `<button type="button" class="bsk-r" data-bsk="${s}">${logo(s, true, 'sm')}<b>${esc(s)}</b><i style="--w:${x == null ? 0 : (Math.abs(x) / mx * 50).toFixed(1)}%" class="${x >= 0 ? 'p' : 'n'}"></i>${x == null ? '<span class="mute">—</span>' : pctSpan(x)}</button>`; }).join('')}${srt.length > N ? `<button type="button" class="bsk-more" data-bskmore="${tag}">${op ? 'Daha az göster' : `Tümünü göster (${srt.length} coin)`}</button>` : ''}</div>
      <div class="bsk-f"><small>${up}/${v.length} coin artıda</small><button type="button" class="bsk-fav" data-bskfav="${tag}">☆ Favorilere ekle</button></div></div>`;
  }).join('');
  box.innerHTML = html || '<p class="note">Coin verileri yükleniyor…</p>';
}
document.addEventListener('click', e => {
  const r = e.target.closest('[data-bsk]'); if (r) { openChart('BINANCE:' + r.dataset.bsk + 'USDT'); return; }
  const mo = e.target.closest('[data-bskmore]'); if (mo) { const t = mo.dataset.bskmore; bsk.open.has(t) ? bsk.open.delete(t) : bsk.open.add(t); bskRender(); return; }
  const f = e.target.closest('[data-bskfav]');
  if (f) { const g = BSK.find(b => b[0] === f.dataset.bskfav); g[3].filter(bskHas).forEach(s => { if (!favs.includes('c:' + s)) favToggle('c:' + s); }); f.textContent = '★ Favorilere eklendi'; return; }
  const b = e.target.closest('#bskPer [data-p]'); if (b) { bsk.p = b.dataset.p; $$('#bskPer button').forEach(x => x.classList.toggle('on', x === b)); bskRender(); }
});
setInterval(() => { const sec = $('#coin-sepetleri'); if (sec && sec.offsetParent !== null) bskRender(); }, 5000);
setTimeout(bskRender, 2500);
/* BIST sinyalleri: bist_sig.json (EMA/SMA uzaklıkları, üst üste artı kapanış, kesişimler) */
function loadSig() { return memo('bsig', () => liveGet('bist_sig.json', 6e5).then(j => { if (j && j.a) { j.ix = Object.fromEntries(j.cols.map((c, i) => [c, i])); mkt.bsig = j; } return j; })); }
function sigOf(x, k) {
  const j = mkt.bsig; if (x.m !== 'bist' || !j || !(k in j.ix)) return undefined;
  const r = j.a[x.s]; if (!r) return undefined; return r[j.ix[k]];
}
const maD = (x, k) => bvVal(x, k);
// fiyat bugün ortalamayı kesti mi: 'xu' yukarı, 'xd' aşağı (yalnızca BIST)
function maCross(x, k) {
  const j = mkt.bsig, i = MA_K.indexOf(k); if (x.m !== 'bist' || !j || i < 0) return null;
  const r = j.a[x.s]; if (!r) return null;
  return r[j.ix.xu] & (1 << i) ? 'xu' : r[j.ix.xd] & (1 << i) ? 'xd' : '';
}
var SIG_D = {
  eord: x => { const a = maD(x, 'e5'), b = maD(x, 'e8'), c = maD(x, 'e13'); return a == null || b == null || c == null ? null : a < b && b < c ? 1 : a > b && b > c ? -1 : 0; },
  eord2: x => { const a = maD(x, 'e20'), b = maD(x, 'e50'), c = maD(x, 'e200'); return a == null || b == null || c == null ? null : a < b && b < c ? 1 : a > b && b > c ? -1 : 0; },
  mall: x => { const v = MA_K.map(k => maD(x, k)).filter(d => d != null); return v.length < 4 ? null : v.filter(d => d > 0).length / v.length * 100; },
};
// ortalama karşılaştırma kuralı: 'cmp:e5>e13' → EMA 5, EMA 13'ün üstünde (uzaklığı küçük olan ortalama daha yüksektir)
function cmpOk(x, k) {
  const m = k.match(/^cmp:(\w+)([<>])(\w+)$/); if (!m) return true;
  const a = maD(x, m[1]), b = maD(x, m[3]); if (a == null || b == null) return false;
  return m[2] === '>' ? a < b : a > b;
}
/* Borsa İstanbul getirileri dolar bazında: (1 + TL getirisi) / (1 + dolar/TL değişimi) − 1 */
const bvUsd = () => bv.cur === '$' && bv.m === 'bist';
function usdPer(r, k) {
  if (r == null) return r;
  const f = mkt.bist && mkt.bist.fx && mkt.bist.fx.USDTRY, P = mkt.bist && mkt.bist.periods || [];
  if (!f) return null;
  const i = k === 'G' ? 1 : P.indexOf(k) < 0 ? -1 : 2 + P.indexOf(k), fx = i < 0 ? null : f[i];
  return fx == null ? null : ((1 + r / 100) / (1 + fx / 100) - 1) * 100;
}
function bvVal(x, k) {
  if (k.startsWith('x_')) return xVal(x, k);
  if (bvUsd() && x.m === 'bist' && (k === 'per' || k.startsWith('p:') || k === 'ch' || k === 'p1y')) {
    const pk = k === 'per' ? bv.per : k === 'ch' ? 'G' : k === 'p1y' ? '1Y' : k.slice(2);
    return usdPer(pk === 'G' ? x.c : rowPer(x, pk), pk);
  }
  if (k === 'per') return rowPer(x, bv.per);
  if (k.startsWith('p:')) return rowPer(x, k.slice(2));
  if (k === 'ch') return x.c;
  if (k === 'px') return x.p;
  if (k === 'up') { const t = fundOf(x, 'tgt'); return t && x.p ? (t / x.p - 1) * 100 : null; }
  if (k === 'd50' || k === 'd200' || k === 'h52d' || k === 'l52d') { const t = fundOf(x, { d50: 's50', d200: 's200', h52d: 'h52', l52d: 'l52' }[k]) || (k === 'h52d' ? xVal(x, 'x_price_52_week_high') : k === 'l52d' ? xVal(x, 'x_price_52_week_low') : null); return t && x.p ? (x.p / t - 1) * 100 : null; }
  if (k === 'p1y') return rowPer(x, '1Y');
  if (k === 'sec') return secTr(x);
  if (k in SIG_D) return SIG_D[k](x);
  { const v = sigOf(x, k); if (v !== undefined) return v; }
  if (/^[es]\d+$/.test(k)) { const t = fundOf(x, k === 's50' || k === 's200' ? k : (k[0] === 'e' ? 'ema' : 'sma') + k.slice(1)); return t && x.p ? (x.p / t - 1) * 100 : null; }
  if (k in x) return x[k];
  return fundOf(x, k);
}
function bvCols() {
  const k = kindNow();
  if (bv.tab === 'X') return ['name', 'px', 'p:1H', 'p:1A', 'p:3A', 'p:6A', 'p:YB', 'p:1Y', 'p:5Y', 'spark'];
  if (bv.tab === 'S') {
    preSync();
    const cmpK = Object.keys(bv.f).filter(f => f.startsWith('cmp:') && bv.f[f]).flatMap(f => f.slice(4).split(/[<>]/));
    const act = Object.keys(bv.f).filter(f => f !== 'kind' && !f.startsWith('cmp:') && bv.f[f] && (MET[f] || f === 'sec'));
    const uc = userCols();
    if (uc.some(c => c.startsWith('x_'))) xMeta();
    const extra = [...new Set([...uc, ...act, ...cmpK])].filter(c => c !== 'px' && c !== 'ch' && metHas(c));
    extra.forEach(c => { if (c.startsWith('x_')) xNeed(c); });
    const sk = (bv.sort[skey()] || [])[0]; if (sk && sk.startsWith('x_') && extra.includes(sk)) xNeed(sk);
    return ['rank', 'name', 'px', ...extra, 'add'];
  }
  if (k === 'E') return bv.m === 'us' ? ['rank', 'name', 'px', 'per', 'aum', 'er', 'f1m', 'av', 'spark'] : ['rank', 'name', 'px', 'per', 'tv', 'vol', 'er', 'spark'];
  // hisse listesi: seçili görünümün sütunları (Genel bakış varsayılan)
  if (k === 'H' && bv.m !== 'kripto') {
    const w = BV_VIEWS.find(x => x[0] === (bv.view || 'gen'));
    const cols = (bv.view || 'gen') === 'gen' ? ['per', 'tv', 'vol', 'rv', 'cap', 'pe', 'eps', 'epsg', 'dy', 'sec', 'rec'] : bvViewCols(w);
    const ex = cols.filter(c => c !== 'px' && c !== 'ch' && metHas(c)); ex.forEach(c => { if (c.startsWith('x_')) xNeed(c); });
    return ['rank', 'name', 'px', ...ex, 'spark'];
  }
  return ['rank', 'name', 'px', 'per', 'tv', 'vol', 'rv', 'cap', 'pe', 'sec', 'spark'];
}
// bu piyasada hiç verisi olmayan ölçüt gizlenir (ör. ABD'de EMA 8, BIST'te temettü süreklilik yılı)
const metHasC = {};
function metHas(f) {
  if (f.startsWith('x_')) return xHas(f);
  const kd = kindNow(), rows = srcRows(), key = `${bv.m}|${kd}|${f}|${rows.length}|${mkt.bsig ? 1 : 0}|${bv.m === 'bist' ? (mkt.bfund ? 1 : 0) : (mkt.fund ? 1 : 0)}|${bv.m === 'kripto' ? Object.keys(cgMeta).length : ''}`;
  if (!(key in metHasC)) metHasC[key] = f === 'sec' ? bv.m !== 'kripto' : (!MET[f] && !f.startsWith('p:')) || rows.some(x => x.t === kd && bvVal(x, f) != null);
  return metHasC[key];
}
const inRange = (v, spec) => { if (!spec) return true; if (v == null) return false; const m = spec.match(/^(-?[\d.e]+)-(-?[\d.e]+)$/); return !m || (v >= +m[1] && v <= +m[2]); };
const liquid = x => x.m === 'kripto' ? (x.qv || 0) >= 1e6 : x.m === 'bist'
  ? (x.t === 'H' ? (x.cap || 0) >= 1000 && (x.tv || 0) >= 5e6 : (x.tv || 0) >= 1e5)
  : (x.t === 'H' ? (x.cap || 0) >= 300 && (x.vol || 0) >= 50000 : (x.aum || 0) >= 5e7 || (x.av || 0) >= 50000);
function bvList() {
  const kind = kindNow(), q = bv.q.trim().toLocaleUpperCase('tr');
  let list = srcRows().filter(x => x.t === kind);
  if (q) list = list.filter(x => x.s.includes(q) || String(x.n).toLocaleUpperCase('tr').includes(q));
  if (bv.th && kind === 'E' && bv.m === 'us' && bv.tab === 'E') list = list.filter(x => etfTheme(x, bv.th));
  if (bv.tab === 'S') for (const [k, spec] of Object.entries(bv.f)) {
    if (k === 'kind' || !spec) continue;
    list = list.filter(x => k === 'sec' ? spec.split('|').includes(x.sec) : k.startsWith('cmp:') ? cmpOk(x, k) : spec === 'xu' || spec === 'xd' ? maCross(x, k) === spec : inRange(bvVal(x, k), spec));
  }
  const [k, dir] = bv.sort[skey()];
  if ((bv.tab === 'H' || bv.tab === 'E') && !q && (k === 'c' || k === 'rv' || k === 'per' || k.startsWith('p:'))) list = list.filter(liquid);
  const str = k === 'n' || k === 'sec' || (MET[k] || {}).f === 'txt';
  return list.slice().sort((a, b) => {
    const va = bvVal(a, k), vb = bvVal(b, k);
    if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
    return (str ? String(va).localeCompare(String(vb), 'tr') : va - vb) * dir;
  });
}
const sparkOf = x => x.m === 'bist' ? mkt.bist?.sp?.[x.s] : mkt.spark?.[x.s];
function colHead(c) {
  if (c === 'rank') return { h: '#', cls: 'hide-m' };
  if (c === 'name') { const k = kindNow(); return { h: bv.m === 'kripto' ? 'Kripto' : k === 'X' ? 'Endeks' : k === 'E' ? (bv.m === 'bist' ? 'Fon' : 'ETF') : 'Hisse', k: 'n', cls: 'stick' }; }
  if (c === 'px') return { h: 'Fiyat (%)', k: 'c', r: 1 };
  if (c === 'spark') return { h: '7 gün', cls: 'hide-s' };
  if (c === 'add') return { h: '', cls: 'col-add' };
  const usd = bvUsd() && (c === 'per' || c === 'ch' || c === 'p1y' || c.startsWith('p:')) ? ' ($)' : '';
  if (c.startsWith('p:')) return { h: PER_TR[c.slice(2)] + usd, k: c, r: 1 };
  if (c === 'sec') return { h: 'Sektör', k: 'sec', cls: 'hide-s' };
  const d = MET[c] || { l: c };
  return { h: (d.h ? d.h() : d.l) + usd, k: c, r: 1, title: d.t };
}
function bvCell(c, x, i) {
  switch (c) {
    case 'rank': return `<td class="hide-m mute">${i + 1}</td>`;
    case 'add': return '<td class="col-add"></td>';
    case 'name': return `<td class="stick"><span class="asset">${favStar(favKey(x))}${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n))}</small></span></span></td>`;
    case 'px': return `<td class="num"><b>${fmtPx(x.p)}</b><small class="${x.c >= 0 ? 'up-t' : 'down-t'}">${fmtPct(x.c)}</small></td>`;
    case 'spark': return `<td class="hide-s sp-td">${sparkSvg(sparkOf(x), x.p)}</td>`;
    case 'sec': return `<td class="hide-s">${esc(secTr(x) || '—')}</td>`;
  }
  if (c.startsWith('p:')) return `<td class="num">${pctSpan(bvVal(x, c))}</td>`;
  return `<td class="num">${fmtMet(c, bvVal(x, c), x)}</td>`;
}
const BV_QUICK = {
  'us:H': [['cap', -1, 'Piyasa değeri'], ['c', -1, 'En çok artanlar'], ['c', 1, 'En çok azalanlar'], ['tv', -1, 'En çok işlem gören'], ['rv', -1, 'Hacmi patlayanlar']],
  'us:E': [['aum', -1, 'Fon büyüklüğü'], ['c', -1, 'En çok artanlar'], ['c', 1, 'En çok azalanlar'], ['f1m', -1, 'En çok para giren'], ['f1m', 1, 'En çok para çıkan'], ['p:1Y', -1, '1 yılda en çok artan'], ['p:1Y', 1, '1 yılda en çok düşen']],
  'bist:H': [['cap', -1, 'Piyasa değeri'], ['c', -1, 'En çok artanlar'], ['c', 1, 'En çok azalanlar'], ['tv', -1, 'En çok işlem gören'], ['rv', -1, 'Hacmi patlayanlar']],
  'bist:X': [['ord', 1, 'Ana endeksler'], ['c', -1, 'Bugün en çok artan'], ['c', 1, 'Bugün en çok düşen'], ['p:1Y', -1, '1 yılda en çok artan']],
  'bist:E': [['tv', -1, 'En çok işlem gören'], ['c', -1, 'En çok artanlar'], ['c', 1, 'En çok azalanlar'], ['p:1Y', -1, '1 yılda en çok artan'], ['p:1Y', 1, '1 yılda en çok düşen']]
};
function renderQuick() {
  const qs = BV_QUICK[skey()] || [], [k, d] = bv.sort[skey()];
  $('#bvQuick').hidden = !qs.length;
  $('#bvQuick').innerHTML = qs.map(([qk, qd, n]) => `<button type="button" data-k="${qk}" data-d="${qd}" class="${qk === k && qd === d ? 'on' : ''}">${esc(n)}</button>`).join('');
}
function optsOf(f) {
  const o = MET[f]?.o; if (!o) return null;
  if (o === 'sec') {
    const secs = [...new Set(srcRows().filter(x => x.t === 'H').map(x => x.sec).filter(Boolean))];
    return secs.map(s => [s, secTr({ m: bv.m, sec: s })]).sort((a, b) => a[1].localeCompare(b[1], 'tr'));
  }
  return typeof o === 'function' ? o(bv.m) : o;
}
/* hazır taramalar: tek tıkla filtre seti (değerler filtre seçeneklerindeki aralıklarla aynı) */
/* hazır taramalar: [kimlik, ad, açıklama, filtre kategorisi, filtreler, sıralama, sütunlar]
   ilk altısı harf düğmesi olarak görünür (H, E, E, E, Y, S), gerisi "Daha fazla" menüsünde */
const TECH_SEC = m => m === 'bist' ? 'Electronic Technology|Technology Services' : 'Technology';
const XCASH = 'x_cash_n_short_term_invest_fq';
const BV_PRE = [
  ['all', 'Hisse', 'Bütün hisseler, piyasa değerine göre', 'pop', {}, ['cap', -1]],
  ['cap', 'En kapitalize', 'Piyasa değeri en büyük şirketler', 'gen', m => ({ cap: m === 'bist' ? '50000-1e12' : '10000-1e12' }), ['cap', -1], ['cap', 'vol', 'pe', 'eps', 'dy', 'sec', 'rec']],
  ['ni', 'En yüksek net gelir', 'Son 12 ayda en çok net kâr eden şirketler', 'inc', { ni: '0-1e18' }, ['ni', -1], ['ni', 'nm', 'rev', 'revg', 'eps', 'x_earnings_release_date', 'sec']],
  ['cash', 'En yüksek nakit', 'Kasasında en çok nakit ve kısa vadeli yatırım olan şirketler', 'lev', {}, () => xHas(XCASH) ? [XCASH, -1] : ['ndebt', 1], [XCASH, 'ndebt', 'debt', 'cr', 'cap', 'sec']],
  ['yzd', 'Yeni zirveye yakın ve değerinin altında', 'Yıllık zirveye %5’ten yakın, F/K 15 altı', 'tek', { h52d: '-5-1e9', pe: '0-15' }, ['h52d', -1], ['h52d', 'pe', 'peg', 'p1y', 'cap', 'sec']],
  ['tekno', 'Sağlıklı büyüyen teknoloji hisseleri', 'Teknoloji sektörü; satışlar %10’dan fazla büyüyor, net marj %10 üstü', 'buy', m => ({ sec: TECH_SEC(m), revg: '10-1e9', nm: '10-1e9' }), ['revg', -1], ['revg', 'epsg', 'nm', 'roe', 'pe', 'cap', 'sec']],
  ['karli', 'Yüksek sermaye verimliliğine sahip hisse senetleri', 'Özkaynak kârlılığı %20, yatırılan sermaye kârlılığı %15 üstü', 'prof', { roe: '20-1e9', roic: '15-1e9' }, ['roic', -1], ['roic', 'roe', 'roa', 'nm', 'pe', 'cap', 'sec']],
  ['kucuk', 'Güçlü performans küçük sermayeli şirketler', 'Küçük piyasa değeri, son 1 yılda %50’den fazla yükselen', 'tek', m => ({ cap: m === 'bist' ? '0-5000' : '300-2000', p1y: '50-1e9' }), ['p1y', -1], ['p1y', 'per', 'cap', 'vol', 'rv', 'sec']],
  ['azborc', 'Borç azaltımı ve iş büyümesi', 'Net borç/FAVÖK 1 altı, satış büyümesi %15 üstü', 'buy', { nde: '-1e9-1', revg: '15-1e9' }, ['revg', -1], ['revg', 'nde', 'de', 'ndebt', 'cap', 'sec']],
  ['prens', 'Temettü prensleri', '10 yıl ve üstü kesintisiz temettü artışı', 'div', { dgy: '10-1e9' }, ['dgy', -1], ['dgy', 'dy', 'payout', 'dpsg', 'cap', 'sec']],
  ['kral', 'Temettü kralları', '50 yıl ve üstü kesintisiz temettü artışı', 'div', { dgy: '50-1e9' }, ['dgy', -1], ['dgy', 'dy', 'payout', 'dpsg', 'cap', 'sec']],
  ['yukucuz', 'Yükselişte ve değerinin altında', 'Fiyat 50 günlük ortalamanın üstünde, F/K 15 altı', 'tek', { d50: '0-1e9', pe: '0-15' }, ['d50', -1], ['d50', 'd200', 'pe', 'p1y', 'cap', 'sec']],
  ['buyuk', 'Büyük, verimli ve yenilikçi', 'Büyük şirket, özkaynak kârlılığı %15 ve satış büyümesi %10 üstü', 'prof', m => ({ cap: m === 'bist' ? '100000-1e12' : '10000-1e12', roe: '15-1e9', revg: '10-1e9' }), ['cap', -1], ['cap', 'roe', 'revg', 'x_research_and_dev_ratio_ttm', 'pe', 'sec']],
  ['iki', 'İkiye katlandı', 'Son 1 yılda %100’den fazla yükselen', 'tek', { p1y: '100-1e9' }, ['p1y', -1], ['p1y', 'per', 'cap', 'vol', 'sec']],
  ['aristo', 'Temettü aristokratları', '25 yıl ve üstü kesintisiz temettü artışı', 'div', { dgy: '25-1e9' }, ['dgy', -1], ['dgy', 'dy', 'payout', 'dpsg', 'cap', 'sec']],
  ['temettu', 'Yüksek temettü', 'Temettü verimi %5 üstü', 'div', { dy: '5-1e9' }, ['dy', -1], ['dy', 'dps', 'payout', 'pe', 'cap', 'sec']],
  ['ucuz', 'Ucuz hisseler', 'F/K 10 altı ve PD/DD 1 altı', 'mul', { pe: '0-10', pb: '0-1' }, ['pe', 1]],
  ['kalite', 'Kârlı ve ucuz', 'Özkaynak kârlılığı %20 üstü, F/K 10 altı', 'pop', { roe: '20-1e9', pe: '0-10' }, ['roe', -1]],
  ['nakit', 'Borçsuz şirketler', 'Net nakitte, kaldıraç 0,5 altı', 'lev', { nde: '-1e9-0', de: '0-0.5' }, ['cap', -1]],
  ['likit', 'Güçlü bilanço', 'Cari oran 2 üstü, kaldıraç 0,5 altı', 'lev', { cr: '2-1e9', de: '0-0.5' }, ['cr', -1]],
  ['buyume', 'Hızlı büyüyenler', 'Satış ve hisse başı kâr büyümesi %25 üstü', 'inc', { revg: '25-1e9', epsg: '25-1e9' }, ['epsg', -1]],
  ['hedef', 'Hedef fiyata uzak', 'Analist hedef fiyatına %30’dan fazla potansiyel', 'tgt', { up: '30-1e9' }, ['up', -1], ['up', 'tgt', 'rec', 'pe', 'cap', 'sec']],
  ['zirve', '52 hafta zirvesinde', 'Yıllık zirveye %3’ten yakın', 'tek', { h52d: '-3-1e9' }, ['h52d', -1]],
  ['asat', 'Aşırı satımda', 'RSI 30’un altında', 'tek', { rsi: '0-30' }, ['rsi', 1]],
  ['rvol', 'Olağandışı hacim', 'Bugünkü hacim ortalamanın 2 katından fazla', 'pv', { rv: '2-1e9' }, ['rv', -1], ['rv', 'vol', 'tv', 'per', 'cap', 'sec']],
  ['tal', 'Teknik görünüm: güçlü al', 'Ortalamalar ve osilatörler birlikte güçlü al', 'tek', { ta: '0.5-1.1' }, ['ta', -1]],
  ['ema', 'EMA 5-8-13 yükselişte', 'EMA 5 > EMA 8 > EMA 13 ve fiyat EMA 5’in üstünde', 'sig', { eord: '1-1', e5: '0-1e9' }, ['r5', -1]],
  ['hafta', 'Bir haftadır artıda', 'Son 5 işlem günü üst üste artı kapanış', 'sig', { upd: '5-1e9' }, ['upd', -1]],
  ['ustun', 'Tüm ortalamaların üstünde', 'Fiyat bütün EMA ve SMA’ların üstünde', 'sig', { mall: '100-100' }, ['r5', -1]],
  ['altin', 'Altın kesişim', 'SMA 50, son 20 günde SMA 200’ü yukarı kesti', 'sig', { x50_200: '0-20' }, ['x50_200', 1]],
  ['mom', 'Hacimli momentum', 'Fiyat EMA 20’nin üstünde, RSI 50–70, hacim ortalamanın 1,2 katından fazla', 'tek', { e20: '0-1e9', rsi: '50-70', rv: '1.2-1e9' }, ['rv', -1], ['ch', 'rsi', 'rv', 'e20', 'per', 'cap']],
  ['sirali', 'Sıralı ortalamalar', 'EMA 20 > EMA 50 > EMA 200 ve RSI 50–70: düzenli yükselen trend', 'sig', { eord2: '1-1', rsi: '50-70' }, ['r5', -1], ['ch', 'r5', 'rsi', 'd50', 'd200', 'cap']],
  ['guclu', 'Güçlü trend, hacimli gün', 'Fiyat 50 günlüğün %10 üstünde, bugün artıda ve hacim 1,5 kat', 'tek', { d50: '10-1e9', ch: '0-1e9', rv: '1.5-1e9' }, ['rv', -1], ['ch', 'd50', 'rv', 'rsi', 'per', 'cap']],
  ['akilli', 'Hacimle gelen alım', 'Hacim ortalamanın 2 katından fazla ve fiyat %2’den fazla artıda', 'pv', { rv: '2-1e9', ch: '2-1e9' }, ['rv', -1], ['ch', 'rv', 'vol', 'tv', 'rsi', 'cap']],
  ['kirilim', '52 hafta zirvesi kırılımı', 'Yıllık zirvenin %1 yakınında ya da üstünde, hacim 1,5 kat', 'tek', { h52d: '-1-1e9', rv: '1.5-1e9' }, ['rv', -1], ['ch', 'h52d', 'rv', 'p1y', 'cap']],
  ['sert', 'Günün sert yükselenleri', 'Bugün %5’ten fazla artıda ve hacim 2 kat', 'pv', { ch: '5-1e9', rv: '2-1e9' }, ['ch', -1], ['ch', 'rv', 'vol', 'tv', 'rsi', 'cap']],
  ['kisa', 'Kısa vadeli dönüş sinyali', 'EMA 5 bugün EMA 13’ü yukarı kesti', 'sig', { x5_13: '0-0' }, ['rv', -1], ['ch', 'x5_13', 'rv', 'rsi', 'cap']],
  ['hdon', 'Haftalık trend dönüşü', 'EMA 9, son 5 günde EMA 21’i yukarı kesti', 'sig', { x9_21: '0-5' }, ['x9_21', 1], ['ch', 'x9_21', 'r5', 'rsi', 'cap']],
  ['dipdon', 'Dipten dönüş', 'Yıllık dibin %10 yakınında ve bugün %1’den fazla artıda', 'tek', { l52d: '-1e9-10', ch: '1-1e9' }, ['ch', -1], ['ch', 'l52d', 'rsi', 'rv', 'cap']],
  ['destek', '200 günlük ortalama desteği', 'Fiyat 200 günlüğün %0–3 üstünde ve bugün artıda', 'tek', { d200: '0-3', ch: '0-1e9' }, ['d200', 1], ['ch', 'd200', 'd50', 'rsi', 'cap']],
  ['olum', 'Ölüm kesişimi', 'SMA 50, son 20 günde SMA 200’ü aşağı kesti', 'sig', { x50_200: '-20.5--0.1' }, ['x50_200', -1], ['ch', 'x50_200', 'd200', 'rsi', 'cap']],
  ['dushafta', 'Bir haftadır düşüşte', 'Son 5 işlem günü üst üste eksi kapanış', 'sig', { dnd: '5-1e9' }, ['dnd', -1], ['ch', 'dnd', 'r5', 'rsi', 'cap']],
];
/* hazır taramalar ekranı: kategorili kartlar, eşleşen hisse sayısı, tıklayınca tarayıcıda açılır */
const HT_GRP = [
  ['Trend ve momentum', ['mom', 'sirali', 'guclu', 'akilli', 'tal', 'altin', 'kirilim', 'ustun']],
  ['Gün içi ve kısa vade', ['sert', 'rvol', 'kisa', 'hdon', 'ema', 'hafta']],
  ['Dip, dönüş ve zayıflık', ['asat', 'dipdon', 'destek', 'olum', 'dushafta']]
];
const HT_IC = { mom: '⚡', sirali: '⭐', guclu: '🚀', akilli: '💰', tal: '🏄', altin: '✨', kirilim: '📈', ustun: '🏔️', sert: '🔥', rvol: '📊', kisa: '↗️', hdon: '🔄', ema: '〽️', hafta: '📅', asat: '🌙', dipdon: '🪃', destek: '🛡️', olum: '📉', dushafta: '🔻' };
var ht = { m: 'bist' };
function htCount(p, m) {
  const rows = (m === 'bist' ? mkt.brows : mkt.rows) || [];
  if (!rows.length) return null;
  const f = typeof p[4] === 'function' ? p[4](m) : p[4];
  let n = 0;
  for (const x of rows) { if (x.t !== 'H') continue; let ok = true; for (const [k, spec] of Object.entries(f)) { if (k === 'sec' ? !spec.split('|').includes(x.sec) : !inRange(bvVal(x, k), spec)) { ok = false; break; } } if (ok) n++; }
  return n;
}
function htHas(p, m) {
  const rows = ((m === 'bist' ? mkt.brows : mkt.rows) || []).filter(x => x.t === 'H'); if (!rows.length) return true;
  const f = typeof p[4] === 'function' ? p[4](m) : p[4];
  return Object.keys(f).every(k => k === 'sec' || rows.some(x => bvVal(x, k) != null));
}
function htRender() {
  const box = $('#htG'); if (!box) return;
  $$('#htM button').forEach(b => b.classList.toggle('on', b.dataset.m === ht.m));
  box.innerHTML = HT_GRP.map(([g, ids]) => {
    const ps = ids.map(id => BV_PRE.find(p => p[0] === id)).filter(p => p && htHas(p, ht.m));
    if (!ps.length) return '';
    return `<div class="ht-grp"><h3>${esc(g)} <small>${ps.length}</small></h3><div class="ht-cards">${ps.map(p => { const n = htCount(p, ht.m); return `<button type="button" class="ht-card" data-ht="${p[0]}"><i aria-hidden="true">${HT_IC[p[0]] || '🔎'}</i><span><b>${esc(p[1])}</b><small>${esc(p[2])}</small></span><em class="${n ? '' : 'z'}">${n == null ? '…' : F[0].format(n)}<small>hisse</small></em></button>`; }).join('')}</div></div>`;
  }).join('') + (ht.m === 'us' && HT_GRP.some(g => g[1].some(id => { const p = BV_PRE.find(q => q[0] === id); return p && !htHas(p, 'us'); })) ? '<p class="note">ABD hisselerinde RSI ve hareketli ortalama verisi olmadığı için yalnızca fiyat ve hacme dayalı taramalar gösteriliyor.</p>' : '');
}
$('#htM').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (!b) return; ht.m = b.dataset.m; if (ht.m === 'us' && typeof loadLive === 'function') { try { loadLive(); } catch { /* sonra */ } } htRender(); });
$('#htG').addEventListener('click', e => {
  const b = e.target.closest('[data-ht]'); if (!b) return;
  const id = b.dataset.ht, m = ht.m;
  try { setArea(m === 'bist' ? 'bist' : 'us', { keepChart: true }); } catch { /* yok */ }
  bvStart(); setMkt(m); bv.tab = 'S'; bvPreset(id);
  setTimeout(() => $('#borsa').scrollIntoView({ behavior: 'smooth' }), 60);
});
document.addEventListener('pvx:live', () => { if (!$('#taramalar').hidden && $('#taramalar').offsetHeight) htRender(); });
{ const iv = setInterval(() => { const k = $('#taramalar'); if (k && k.offsetHeight > 0) { clearInterval(iv); try { bvStart(); } catch { /* yok */ } htRender(); let c = 0; const t = setInterval(() => { htRender(); if (++c > 12 || (mkt.brows && mkt.brows.length && mkt.rows && mkt.rows.length)) clearInterval(t); }, 2500); } }, 800); }
const PRE_MAIN = 6;
const preF = p => typeof p[4] === 'function' ? p[4](bv.m) : p[4];
const preS = p => typeof p[5] === 'function' ? p[5](bv.m) : p[5];
function preMatch(p) {
  const f = Object.entries(bv.f).filter(([k, v]) => k !== 'kind' && v), q = preF(p);
  return Object.keys(q).length === f.length && f.every(([k, v]) => q[k] === v);
}
// seçili tarama: açıkça seçilen (filtreleri değişmediyse) ya da filtreleri birebir tutan
function bvPreOn() {
  const c = bv.pre && BV_PRE.find(p => p[0] === bv.pre);
  if (c && preMatch(c)) return c;
  return BV_PRE.find(p => Object.keys(preF(p)).length && preMatch(p)) || (preMatch(BV_PRE[0]) ? BV_PRE[0] : undefined);
}
// tarama değişince sütunları da onunkine çevir (kullanıcı sütunla oynarsa onunki kalır)
function preSync() {
  const on = bvPreOn(), id = on ? on[0] : null;
  if (id !== bv.pre) { bv.pre = id; if (id) bv.pc = bvViewPc() || on[6] || null; }
}
// verisi hiç gelmeyen ölçütlere dayalı taramalar gizlenir (ör. temettü süreklilik yılı)
const preHas = p => { const rows = srcRows().filter(x => x.t === 'H'); return Object.keys(preF(p)).every(k => k === 'sec' || rows.some(x => bvVal(x, k) != null)); };
const preLet = p => p[1].charAt(0).toLocaleUpperCase('tr');
function bvPreset(id) {
  const p = BV_PRE.find(x => x[0] === id); if (!p) return;
  bv.pre = id; bv.pc = bvViewPc() || p[6] || null;
  bv.f = Object.assign({ kind: 'H' }, preF(p)); if (p[3]) bv.cat = p[3]; bv.sort[skey()] = preS(p); bv.lim = 20; preClose(); renderBV();
  if (typeof p[5] === 'function' || (p[6] || []).some(c => c.startsWith('x_'))) xMeta().then(() => { if (bv.pre === id) { bv.sort[skey()] = preS(p); renderBV(); } });
}
function preRender() {
  const on = bvPreOn(), main = BV_PRE.slice(0, PRE_MAIN), more = BV_PRE.slice(PRE_MAIN).filter(p => p === on || preHas(p));
  $('#preName').textContent = on ? on[1] : Object.keys(bv.f).some(k => k !== 'kind' && bv.f[k]) ? 'Özel tarama' : 'Hisse';
  $('#bvPre').innerHTML = main.map(p => `<button type="button" data-pre="${p[0]}" title="${esc(p[1] + ' — ' + p[2])}" aria-label="${esc(p[1])}" class="${on === p ? 'on' : ''}"><b aria-hidden="true">${esc(preLet(p))}</b><span>${esc(p[1])}</span></button>`).join('');
  const mb = $('#preMore'); mb.hidden = !more.length; mb.classList.toggle('on', !!on && more.includes(on));
  if (!$('#preMenu').hidden) preMenu(preMenuAll);
}
var preMenuAll = false;
function preMenu(allList) {
  preMenuAll = allList;
  const on = bvPreOn(), list = BV_PRE.filter(p => (p === on || preHas(p)) && (allList || BV_PRE.indexOf(p) >= PRE_MAIN)), m = $('#preMenu');
  m.innerHTML = list.map(p => `<button type="button" role="menuitem" data-pre="${p[0]}" class="${on === p ? 'on' : ''}"><span>${esc(p[1])}</span><small>${esc(p[2])}</small></button>`).join('');
  m.hidden = false; $('#preTtl').setAttribute('aria-expanded', allList); $('#preMore').setAttribute('aria-expanded', !allList);
  // masaüstünde menü tıklanan düğmenin altında açılır (mobilde alttan açılan pencere)
  const btn = allList ? $('#preTtl') : $('#preMore'), wrap = $('#bvPreW');
  if (innerWidth > 640) { m.style.top = (btn.offsetTop + btn.offsetHeight + 6) + 'px'; m.style.left = Math.max(0, Math.min(btn.offsetLeft, wrap.clientWidth - m.offsetWidth)) + 'px'; }
  else { m.style.top = ''; m.style.left = ''; }
}
function preClose() { const m = $('#preMenu'); if (m) { m.hidden = true; $('#preTtl').setAttribute('aria-expanded', false); $('#preMore').setAttribute('aria-expanded', false); } }
// "10-1e9" gibi aralıkları okunur yaz: "≥ 10", "≤ 0", "5 – 10"
function specTxt(sp) {
  const m = String(sp).match(/^(-?[\d.e]+)-(-?[\d.e]+)$/); if (!m) return String(sp);
  const a = +m[1], b = +m[2], n = v => F[2].format(v).replace(/,00$/, '');
  return Math.abs(b) >= 1e8 ? '≥ ' + n(a) : Math.abs(a) >= 1e8 ? '≤ ' + n(b) : a === b ? n(a) : n(a) + ' – ' + n(b);
}
function catsNow() { return bv.m === 'kripto' ? CATS.K : CATS[bv.f.kind]; }
function renderFilters() {
  const kind = bv.f.kind, cats = catsNow();
  $('#bvPreW').hidden = kind !== 'H' || bv.m === 'kripto'; preRender();
  if (!cats.some(c => c[0] === bv.cat)) bv.cat = cats[0][0];
  const active = Object.keys(bv.f).filter(f => f !== 'kind' && bv.f[f]);
  $('#bvKind').innerHTML = [['H', 'Hisse'], ['E', bv.m === 'bist' ? 'Fon' : 'ETF']].map(([k, l]) => `<button type="button" data-k="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('');
  $('#bvCats').innerHTML = cats.map(([id, l, ks]) => `<button type="button" data-c="${id}" class="${id === bv.cat ? 'on' : ''}">${esc(l)}${ks.some(f => bv.f[f]) ? ' <i class="dot"></i>' : ''}</button>`).join('');
  const cat = cats.find(c => c[0] === bv.cat);
  if (bv.m === 'bist' && !mkt.bsig && !onceP.bsig) loadSig().then(j => { if (j && bv.tab === 'S' && bv.m === 'bist') renderBV(); });
  // etkin filtreler: çip olarak (tıklayınca kalkar)
  const chips = active.map(f => {
    if (f.startsWith('cmp:')) { const m = f.match(/^cmp:(\w+)([<>])(\w+)$/); return [f, `${maLbl(m[1])} ${m[2] === '>' ? '>' : '<'} ${maLbl(m[3])}`]; }
    if (f === 'sec' && bv.f[f].includes('|')) return [f, 'Sektör: ' + bv.f[f].split('|').map(s => secTr({ m: bv.m, sec: s })).join(', ')];
    const o = (optsOf(f) || []).find(o => o[0] === bv.f[f]); return [f, `${f === 'sec' ? 'Sektör' : MET[f] ? MET[f].l : f}: ${o ? o[1] : specTxt(bv.f[f])}`];
  });
  $('#bvAct').hidden = !chips.length;
  $('#bvAct').innerHTML = chips.map(([f, l]) => `<button type="button" data-fdel="${esc(f)}" title="Filtreyi kaldır">${esc(l)} <i>✕</i></button>`).join('');
  // filtre arama: tüm kategorilerde ada göre (EMA yazınca EMA kartı çıkar)
  const q = flFold(bv.fq || '').trim();
  let fs, mab = [];
  if (q) {
    const all = [...new Set(cats.flatMap(c => c[2]))].filter(f => !MA_K.includes(f));
    fs = all.filter(f => MET[f] && flFold(MET[f].l + ' ' + (MET[f].t || '')).includes(q));
    if (kind === 'H') {
      if ('EMA USTEL HAREKETLI ORTALAMA EXPONENTIAL MOVING AVERAGE'.includes(q) || /^E(MA)?\s*\d+$/.test(q)) mab.push('e');
      if ('SMA BASIT HAREKETLI ORTALAMA SIMPLE MOVING AVERAGE MA'.includes(q) || /^S(MA)?\s*\d+$/.test(q)) mab.push('s');
    }
  } else if (cat[0] === 'ma') { fs = []; mab = ['e', 's']; }
  else fs = cat[2];
  const mabHtml = t => {
    const pre = t === 'e' ? 'EMA' : 'SMA', ks = MA_K.filter(k => k[0] === t && metHas(k));
    if (!ks.length) return '';
    const qn = (q.match(/\d+/) || [])[0], n0 = ks.includes(t + qn) ? t + qn : ks.includes(t + '50') ? t + '50' : ks[0];
    const others = MA_K.filter(metHas);
    return `<div class="bv-mab" data-t="${t}"><b>${pre} · ${t === 'e' ? 'Üssel' : 'Basit'} hareketli ortalama</b><div class="bv-mab-row">
      <label><span>Periyot</span><select class="mab-n">${ks.map(k => `<option value="${k}"${k === n0 ? ' selected' : ''}>${k.slice(1)}</option>`).join('')}</select></label>
      <label><span>Zaman</span><select disabled><option>1 gün</option></select></label>
      <label class="mab-cw"><span>Koşul</span><select class="mab-c"><optgroup label="Fiyata göre">${optsOf(n0).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</optgroup>
        <optgroup label="Şu ortalamanın üstünde">${others.map(k => `<option value="&gt;${k}">${esc(maLbl(k))} üstünde</option>`).join('')}</optgroup>
        <optgroup label="Şu ortalamanın altında">${others.map(k => `<option value="&lt;${k}">${esc(maLbl(k))} altında</option>`).join('')}</optgroup></select></label>
      <button type="button" class="mab-add">Ekle</button></div></div>`;
  };
  $('#bvFl').innerHTML = mab.map(mabHtml).join('') + fs.filter(f => optsOf(f) && metHas(f)).map(f => `<label><span>${esc(MET[f].l)}</span><select data-f="${f}"><option value="">Hepsi</option>${optsOf(f).map(([v, l]) => `<option value="${esc(v)}"${bv.f[f] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('')
    + (q && !mab.length && !fs.length ? '<p class="note">Bu adla filtre bulunamadı.</p>' : '');
  $('#bvReset').textContent = active.length ? `Filtreleri temizle (${active.length})` : 'Filtreleri temizle';
  $('#bvReset').disabled = !active.length;
}
function renderTabs() {
  const at = typeof AREA_TABS !== 'undefined' && AREA_TABS ? AREA_TABS[document.body.dataset.area] : null;
  $('#bvTabs').innerHTML = TABS[bv.m].filter(([t]) => !at || at.includes(t)).map(([t, l]) => `<button type="button" data-t="${t}" class="${t === bv.tab ? 'on' : ''}">${l}</button>`).join('');
  $$('#bvPer button').forEach(b => b.classList.toggle('on', b.dataset.p === bv.per));
  $('#bvPerBox').hidden = bv.tab === 'X';
  { const cb = $('#bvCur'); if (cb) { cb.hidden = bv.m !== 'bist'; $$('#bvCur button').forEach(b => b.classList.toggle('on', b.dataset.cur === (bv.cur || 'TL'))); } }
}
/* tarayıcı: tek dokunuşla sütun görünümleri, etkin filtre etiketleri, sonuç grafikleri */
const BV_VIEWS = [
  ['gen', 'Genel bakış', ['cap', 'pe', 'dy', 'vol', 'rv', 'sec', 'x_country']],
  ['deg', 'Değerleme', ['pe', 'x_price_earnings_forward_fy', 'peg', 'pb', 'ps', 'x_price_sales_forward_fy', 'pfcf', 'evebitda', 'cap']],
  ['fin', 'Finansal', ['rev', 'revg', 'ni', 'nig', 'eps', 'epsg', 'ebitda', 'fcf', 'assets', 'debt', 'ndebt']],
  ['kar', 'Kârlılık', ['gm', 'om', 'nm', 'ptm', 'fcfm', 'roe', 'roa', 'roic', 'x_ebitda_margin_ttm']],
  ['sah', 'Sahiplik', ['x_total_shares_outstanding', 'x_float_shares_outstanding', 'float', 'x_number_of_shareholders', 'emp', 'cap']],
  ['per', 'Performans', ['per', 'p1y', 'x_perf_10y', 'h52d', 'l52d', 'vola', 'beta']],
  ['tek', 'Teknik', ['rsi', 'ta', 'd50', 'd200', 'x_macd_macd', 'x_adx', 'x_atrp', 'x_stoch_k', 'x_cci20', 'rv']],
  ['ev', 'FD ölçümleri', ['x_enterprise_value_current', 'evebitda', 'x_enterprise_value_to_revenue_ttm', 'x_enterprise_value_to_ebit_ttm', 'nde', 'de']],
  ['tem', 'Temettü', ['dy', 'dps', 'payout', 'dgy', 'dpy', 'dpsg']],
  ['an', 'Analist', ['rec', 'tgt', 'up', 'x_price_target_high', 'x_price_target_low', 'x_earnings_release_next_date']],
  ['q', 'Kalite skorları', ['x_piotroski_f_score_ttm', 'x_altman_z_score_ttm', 'roic', 'x_return_on_capital_employed', 'x_debt_to_asset', 'cr', 'qr']],
];
bv.view = '';
function bvViewPc() { const w = bv.view && bv.view !== 'gen' && BV_VIEWS.find(x => x[0] === bv.view); return w ? bvViewCols(w) : null; }
function bvViewCols(v) { return v[2].filter(k => MET[k] && (!k.startsWith('x_') || xHas(k))); }
function bvExtras(list) {
  // görünüm sekmeleri (Genel bakış, Değerleme, Temettü, Analist…) hisse listelerinin hepsinde; filtre çipleri ve grafikler tarayıcıda
  const vOn = bv.f.kind === 'H' && bv.m !== 'kripto', on = vOn && bv.tab === 'S';
  $('#bvViews').hidden = !vOn;
  if (vOn) $('#bvViews').innerHTML = BV_VIEWS.map(v => `<button type="button" data-bvv="${v[0]}" class="${(bv.view || 'gen') === v[0] ? 'on' : ''}">${v[1]}</button>`).join('');
  $('#bvChips').hidden = !on; if (!on) { $('#bvCharts').hidden = true; return; }
  const act = Object.entries(bv.f).filter(([k, v]) => k !== 'kind' && v);
  const lab = (k, v) => { const m = MET[k.replace(/^cmp:/, '')]; let o = m && m.o; if (typeof o === 'function') o = o(bv.m); const hit = Array.isArray(o) && o.find(x => x[0] === v); return `${m ? m.l : k}: ${hit ? hit[1] : k === 'sec' ? v.split('|').map(x => SECTOR_TR[x] || x).join(', ') : v === 'xu' ? 'yukarı kesti' : v === 'xd' ? 'aşağı kesti' : String(v).replace(/1e\d+/g, '∞').replace(/(\d)-/, '$1 – ')}`; };
  $('#bvChips').innerHTML = `<span class="bvc-n"><b>${F[0].format(list.length)}</b> sonuç</span>${act.length ? `<span class="bvc-l">${act.length} filtre</span>` + act.map(([k, v]) => `<button type="button" class="bvc-x" data-bvx="${esc(k)}">${esc(lab(k, v))} <i>✕</i></button>`).join('') + '<button type="button" class="bvc-clr" data-bvx="*">Hepsini temizle</button>' : ''}<button type="button" class="bvc-ch${bv.charts ? ' on' : ''}" data-bvch="1">📊 Grafikler</button>`;
  $('#bvCharts').hidden = !bv.charts; if (bv.charts) bvChartsRender(list);
}
function bvChartsRender(list) {
  const bars = (title, rows, fmt) => { const mx = Math.max(1, ...rows.map(r => r[1])); return `<div class="bvg"><h4>${title}</h4>${rows.map(r => `<div class="bvg-r"><span>${esc(r[0])}</span><em><i style="width:${(r[1] / mx * 100).toFixed(1)}%;${r[2] ? 'background:' + r[2] : ''}"></i></em><b>${fmt ? fmt(r[1]) : F[0].format(r[1])}</b></div>`).join('')}</div>`; };
  const sec = {}; list.forEach(x => { if (x.sec) sec[x.sec] = (sec[x.sec] || 0) + 1; });
  const secR = Object.entries(sec).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => [SECTOR_TR[k] || k, n]);
  const bucket = (k, B) => { const c = B.map(b => [b[0], 0, b[3]]); list.forEach(x => { const v = bvVal(x, k); if (v == null || !isFinite(v)) return; const i = B.findIndex(b => v >= b[1] && v < b[2]); if (i >= 0) c[i][1]++; }); return c; };
  const pe = bucket('pe', [['Zararda', -1e18, 0, '#e5484d'], ['0–10', 0, 10, '#16a34a'], ['10–15', 10, 15, '#22c55e'], ['15–20', 15, 20, '#84cc16'], ['20–30', 20, 30, '#f59e0b'], ['30–50', 30, 50, '#f97316'], ['50+', 50, 1e18, '#ef4444']]);
  const ch = bucket('ch', [['−%5 altı', -1e9, -5, '#dc2626'], ['−%5 / −%2', -5, -2, '#ef4444'], ['−%2 / 0', -2, 0, '#fca5a5'], ['0 / +%2', 0, 2, '#86efac'], ['+%2 / +%5', 2, 5, '#22c55e'], ['+%5 üstü', 5, 1e9, '#15803d']]);
  const capT = {}; list.forEach(x => { if (x.sec && x.cap) capT[x.sec] = (capT[x.sec] || 0) + x.cap; });
  const capR = Object.entries(capT).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [SECTOR_TR[k] || k, v]);
  $('#bvCharts').innerHTML = bars('Sektöre göre şirket sayısı', secR) + bars('F/K dağılımı', pe) + bars('Bugünkü değişim dağılımı', ch) + (capR.length ? bars('Sektöre göre piyasa değeri', capR, fmtCapM) : '');
}
const fmtCapM = v => bv.m === 'bist' ? (v >= 1e6 ? F[2].format(v / 1e6) + ' tn ₺' : F[1].format(v / 1e3) + ' mr ₺') : fmtCap(v);
document.addEventListener('click', e => {
  const v = e.target.closest('#bvViews [data-bvv]');
  if (v) { const w = BV_VIEWS.find(x => x[0] === v.dataset.bvv); bv.view = w[0]; const pc = () => (w[0] === 'gen' ? null : bvViewCols(w)); xMeta().then(() => { bv.pc = pc(); renderBV(); }); bv.pc = pc(); renderBV(); return; }
  const x = e.target.closest('#bvChips [data-bvx]');
  if (x) { if (x.dataset.bvx === '*') bv.f = { kind: bv.f.kind }; else delete bv.f[x.dataset.bvx]; bv.pre = null; bv.lim = 20; renderBV(); return; }
  if (e.target.closest('#bvChips [data-bvch]')) { bv.charts = !bv.charts; renderBV(); }
});
function renderBV() {
  renderTabs(); bvThRender();
  $('#scrBar').hidden = bv.tab !== 'S';
  $('#bvFilters').hidden = bv.tab !== 'S' || !bv.fOpen;
  if (bv.tab === 'S') { renderFilters(); scrRender(); }
  renderQuick();
  if (!srcRows().length) { if (bv.m === 'kripto') { clearTimeout(renderBV._t); renderBV._t = setTimeout(() => { if (bv.m === 'kripto') { renderBV(); bvMeta(); } }, 2000); } $('#bvHead').innerHTML = ''; $('#bvRows').innerHTML = '<tr><td class="note">Veriler yükleniyor…</td></tr>'; $('#bvCount').textContent = ''; $('#bvMore').hidden = true; return; }
  const cols = bvCols(), [sk, sd] = bv.sort[skey()];
  $('#bvHead').innerHTML = '<tr>' + cols.map(c => {
    const d = colHead(c), on = d.k && d.k === sk;
    if (c === 'add') return '<th class="col-add"><button type="button" class="col-add-b" data-coladd="1" aria-label="Sütun ekle" title="Sütun ekle">+</button></th>';
    return `<th class="${d.r ? 'r ' : ''}${d.cls || ''}${d.k ? ' sortable' : ''}${on ? ' on' : ''}"${d.k ? ` data-k="${d.k}"` : ''}${d.title ? ` title="${esc(d.title)}"` : ''}>${esc(d.h)}${on ? (sd < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  }).join('') + '</tr>';
  const list = bvList(), kind = kindNow(), noun = bv.m === 'kripto' ? 'kripto para' : kind === 'X' ? 'endeks' : kind === 'E' ? (bv.m === 'bist' ? 'fon' : 'ETF') : 'hisse';
  $('#bvRows').innerHTML = list.slice(0, bv.lim).map((x, i) => `<tr data-s="${esc(x.s)}">${cols.map(c => bvCell(c, x, i)).join('')}</tr>`).join('') ||
    `<tr><td colspan="${cols.length}" class="note">Bu filtrelere uyan ${noun} yok.</td></tr>`;
  $('#bvMore').hidden = list.length <= bv.lim;
  $('#bvCount').textContent = `${F[0].format(list.length)} ${noun}`;
  try { bvExtras(list); } catch (e) { console.error(e); }
  if (bv.tab === 'S' && !$('#colSheet').hidden) colRender();
}
function bvMeta() {
  if (bv.m === 'kripto') { $('#bvMeta').textContent = `${F[0].format(cRows().length)} kripto para · Fiyatlar canlı (Binance), piyasa değeri ve getiriler: CoinGecko`; return; }
  const l = bv.m === 'bist' ? mkt.bist : mkt.live;
  if (!l) { $('#bvMeta').textContent = 'Veriler yükleniyor…'; return; }
  const t = new Date(l.t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('#bvMeta').textContent = bv.m === 'bist'
    ? `Son güncelleme: ${t} · ${F[0].format(Object.keys(l.q).length)} hisse, fon ve endeks · Kaynak: TradingView (gecikmeli)`
    : `Son güncelleme: ${t} · ${F[0].format(Object.keys(l.q).length)} hisse ve ETF · Kaynak: ${l.src || 'Nasdaq'} (gecikmeli)`;
}
function setMkt(m) {
  if (bv.m !== m) { bv.m = m; bv.tab = m === 'kripto' ? 'S' : 'H'; bv.f = { kind: 'H' }; bv.pre = null; bv.pc = null; bv.lim = 20; bv.q = ''; bv.th = ''; $('#bvSearch').value = ''; }
  $$('#bvMkt button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#bvMkt').hidden = m === 'kripto';
  $('#bvTitle').textContent = m === 'kripto' ? 'Kripto Para Tarayıcısı' : m === 'bist' ? 'Borsa İstanbul’a Genel Bakış' : 'ABD Borsasına Genel Bakış';
  $('#bvSearch').placeholder = m === 'kripto' ? 'Ara: BTC, Ethereum, Solana…' : m === 'bist' ? 'Ara: THYAO, Aselsan, XU100…' : 'Ara: AAPL, Nvidia, SPY…';
  if (m === 'kripto') { bvMeta(); renderBV(); return; }
  if (m === 'bist' && !onceP.bsig) loadSig().then(j => { if (j && bv.m === 'bist') renderBV(); });
  if (m === 'bist' && !mkt.bist) loadBist().then(j => { if (!j && bv.m === 'bist') $('#bvMeta').textContent = 'Borsa İstanbul verisi şu an alınamadı; birazdan yeniden denenecek.'; });
  loadFund(m).then(() => renderBV());
  bvMeta(); renderBV();
}
$('#bvMkt').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) setMkt(b.dataset.m); });
$$('a[data-mkt]').forEach(a => a.addEventListener('click', () => { bvStart(); setMkt(a.dataset.mkt); }));
$('#bvQuick').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  bv.sort[skey()] = [b.dataset.k, +b.dataset.d]; bv.lim = 20; renderBV();
});
$('#bvTabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-t]'); if (!b) return;
  if (b.dataset.t === 'S' && bv.tab !== 'S') bv.f = { kind: bv.tab === 'E' || /^(etf|fon)$/.test(document.body.dataset.area || '') ? 'E' : 'H' };
  bv.tab = b.dataset.t; bv.lim = 20; renderBV();
});
$('#bvHead').addEventListener('click', e => {
  const th = e.target.closest('th[data-k]'); if (!th) return;
  const k = th.dataset.k, c = bv.sort[skey()];
  bv.sort[skey()] = c[0] === k ? [k, -c[1]] : [k, k === 'n' || k === 'sec' ? 1 : -1];
  renderBV();
});
$('#bvSearch').addEventListener('input', e => { bv.q = e.target.value; bv.lim = 20; renderBV(); });
$('#bvTh').addEventListener('click', e => { const b = e.target.closest('[data-th]'); if (!b) return; bv.th = bv.th === b.dataset.th ? '' : b.dataset.th; bv.lim = 20; renderBV(); });
$('#bvCur').addEventListener('click', e => {
  const b = e.target.closest('button[data-cur]'); if (!b) return;
  bv.cur = b.dataset.cur; try { localStorage.setItem('pvx.bvcur', bv.cur); } catch { /* özel mod */ }
  for (const k in metHasC) delete metHasC[k];
  renderBV();
});
try { bv.cur = localStorage.getItem('pvx.bvcur') || 'TL'; } catch { bv.cur = 'TL'; }
$('#bvPer').addEventListener('click', e => {
  const b = e.target.closest('button[data-p]'); if (!b) return;
  bv.per = b.dataset.p; renderBV();
});
$('#bvKind').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b || b.dataset.k === bv.f.kind) return; bv.f = { kind: b.dataset.k }; bv.lim = 20; renderBV(); });
$('#bvPre').addEventListener('click', e => { const b = e.target.closest('button[data-pre]'); if (b) bvPreset(b.dataset.pre); });
$('#preMenu').addEventListener('click', e => { const b = e.target.closest('button[data-pre]'); if (b) bvPreset(b.dataset.pre); });
$('#preTtl').addEventListener('click', e => { e.stopPropagation(); if (!$('#preMenu').hidden && preMenuAll) preClose(); else preMenu(true); });
$('#preMore').addEventListener('click', e => { e.stopPropagation(); if (!$('#preMenu').hidden && !preMenuAll) preClose(); else preMenu(false); });
document.addEventListener('click', e => { const m = $('#preMenu'); if (m && !m.hidden && !m.contains(e.target)) preClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#preMenu').hidden) preClose(); });
$('#bvCats').addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (!b) return; bv.cat = b.dataset.c; renderBV(); });
$('#bvFl').addEventListener('change', e => { const s = e.target.closest('select[data-f]'); if (!s) return; bv.f[s.dataset.f] = s.value; bv.lim = 20; renderBV(); });
function flFold(v) { return String(v || '').toLocaleUpperCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[İIı]/g, 'I'); }
/* ---- takipçi: piyasa seçimi, Filtreler düğmesi, Sütunlar penceresi (TradingView hisse takipçisi gibi) ---- */
var SCR_M = [['bh', 'BIST hisseleri', 'bist', 'H'], ['be', 'BIST fonları (BYF)', 'bist', 'E'], ['uh', 'ABD hisseleri', 'us', 'H'], ['ue', 'ABD ETF’leri', 'us', 'E'], ['kr', 'Kripto', 'kripto', 'H']];
var COL_DEF = { H: ['vol', 'rv', 'cap', 'pe', 'eps', 'epsg', 'dy', 'sec', 'rec', 'per'], uE: ['per', 'aum', 'er', 'f1m', 'tv'], bE: ['per', 'tv', 'vol', 'er'], K: ['per', 'qv', 'cap', 'crk', 'p7'] };
bv.fOpen = false;
bv.cols = (() => { try { const o = JSON.parse(localStorage.getItem('pvx-cols')); if (o && typeof o === 'object') return o; } catch { /* yok */ } return {}; })();
function colKey() { return bv.m === 'kripto' ? 'kripto' : bv.m + ':' + bv.f.kind; }
function colDef() { return bv.m === 'kripto' ? COL_DEF.K : bv.f.kind === 'E' ? (bv.m === 'us' ? COL_DEF.uE : COL_DEF.bE) : COL_DEF.H; }
function userCols() { if (!COL_DEF) return []; if (bv.pc && bv.f.kind === 'H') return bv.pc; const a = (bv.cols || {})[colKey()]; return Array.isArray(a) ? a : colDef(); }
function colsSave(a) { bv.pc = null; if (a) bv.cols[colKey()] = a; else delete bv.cols[colKey()]; try { localStorage.setItem('pvx-cols', JSON.stringify(bv.cols)); } catch { /* özel mod */ } }
function scrRender() {
  if (!SCR_M) return;
  const cur = SCR_M.find(o => o[2] === bv.m && o[3] === bv.f.kind) || SCR_M[0];
  $('#scrM').innerHTML = SCR_M.map(o => `<button type="button" data-sm="${o[0]}" class="${o === cur ? 'on' : ''}">${esc(o[1])}</button>`).join('');
  const n = Object.keys(bv.f).filter(f => f !== 'kind' && bv.f[f]).length;
  $('#scrFn').hidden = !n; $('#scrFn').textContent = n;
  $('#scrF').classList.toggle('on', bv.fOpen); $('#scrF').setAttribute('aria-expanded', bv.fOpen);
  $('#bvPreW').hidden = bv.f.kind !== 'H' || bv.m === 'kripto' || !$('#bvPre').children.length;
}
function scrSet(id) {
  const o = SCR_M.find(x => x[0] === id); if (!o) return;
  if (o[2] !== 'kripto') bvStart();
  if (bv.m !== o[2]) setMkt(o[2]);
  bv.tab = 'S'; bv.f = { kind: o[3] }; bv.lim = 20; renderBV();
}
$('#scrM').addEventListener('click', e => { const b = e.target.closest('[data-sm]'); if (b) scrSet(b.dataset.sm); });
$('#scrF').addEventListener('click', () => { bv.fOpen = !bv.fOpen; renderBV(); if (bv.fOpen) $('#bvFq').focus({ preventScroll: true }); });
// sütun grupları ('@e' ve '@s': ayarlı EMA / SMA sütunu)
var COL_IC = {
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5', pv: 'M7 3v3M7 16v5M5 6h4v10H5zM17 3v5M17 14v7M15 8h4v6h-4z', tek: 'M3 21h18M5 17v2M9 13v6M13 15v4M17 11v8M3 11l5-5 4 4 8-7',
  fin: 'M4 20h16M6 20V12h3v8M11 20V7h3v13M16 20V10h3v10', deg: 'M12 3v9h9a9 9 0 1 1-9-9zM15 3.5A9 9 0 0 1 20.5 9H15z', buy: 'M4 20h16M6 20v-4h3v4M11 20v-7h3v7M16 20V9h3v11M5 12l6-6 3 3 5-5M15 4h4v4',
  marj: 'M3 16c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2zM3 16v3c0 1.1 2.2 2 5 2s5-.9 5-2v-3M15 10l6-6M15.5 4.5a1.5 1.5 0 1 0 0 .01M20.5 9.5a1.5 1.5 0 1 0 0 .01', div: 'M9 3h6l-1.5 3c3 1.5 5.5 5 5.5 9a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5c0-4 2.5-7.5 5.5-9zM12 10v8M14 11.5c0-.8-.9-1.5-2-1.5s-2 .7-2 1.5.9 1.3 2 1.5 2 .7 2 1.5-.9 1.5-2 1.5-2-.7-2-1.5',
  fon: 'M4 7h16v12H4zM8 7V5h8v2M4 12h16',
};
var COL_G = [
  ['info', 'Sembol bilgisi', ['sec', 'cap', 'crk', 'float', 'beta', 'emp', 'rec', 'tgt', 'up']],
  ['pv', 'Piyasa verileri', ['ch', 'per', 'p:1H', 'p:1A', 'p:3A', 'p:6A', 'p:YB', 'p:1Y', 'p:5Y', 'p7', 'p30', 'p1y', 'r5', 'tv', 'vol', 'qv', 'rv', 'av', 'hl', 'h52d', 'l52d', 'athd', 'vola']],
  ['tek', 'Teknikler', ['@e', '@s', 'rsi', 'ta', 'd50', 'd200', 'upd', 'dnd', 'wup', 'wdn', 'eord', 'eord2', 'mall', 'x5_13', 'x9_21', 'x20_50', 'x50_200']],
  ['fin', 'Finansal', ['rev', 'ni', 'eps', 'ebitda', 'assets', 'debt', 'ndebt', 'fcf']],
  ['deg', 'Değerleme', ['pe', 'pb', 'ps', 'evebitda', 'peg', 'pfcf']],
  ['buy', 'Büyüme', ['revg', 'revq', 'epsg', 'epsq', 'nig', 'ebg']],
  ['marj', 'Marjlar ve oranlar', ['gm', 'om', 'ptm', 'nm', 'fcfm', 'roe', 'roa', 'roic', 'cr', 'qr', 'de', 'nde']],
  ['div', 'Temettüler', ['dy', 'dps', 'payout', 'dgy', 'dpy', 'dpsg']],
  ['fon', 'Fon bilgileri', ['aum', 'er', 'f1m', 'f3m', 'f1y', 'nav']],
];
var colSt = { v: 'root', g: '', t: '' };
/* ek sütunlar: katalog data/scr_fields.json ([anahtar, TradingView alanı, grup, ad, biçim]); her alanın verisi canlı daldaki x/{us|bist}/{anahtar}.json */
var XF = { cat: null, ok: null, g: {}, d: {} };
function xMeta() {
  return memo('xmeta', () => Promise.all([repoGet('data/scr_fields.json'), liveGet('x/_ok.json', 6e5)]).then(([c, ok]) => {
    XF.cat = Array.isArray(c) ? c : []; XF.ok = ok || {};
    for (const [k, tv, g, l, f] of XF.cat) { if (!MET[k]) MET[k] = { l, f, t: tv }; (XF.g[g] = XF.g[g] || []).push(k); }
    if (!$('#colSheet').hidden) colRender();
    if (bv.tab === 'S' && userCols().some(c => c.startsWith('x_'))) renderBV();
  }));
}
function xHas(k) {
  if (!XF || !XF.ok || !MET[k] || bv.m === 'kripto' || kindNow() !== 'H') return false;
  const o = XF.ok[bv.m]; return !!(o && o[k]);
}
function xNeed(k) {
  const m = bv.m;
  return memo('x|' + m + '|' + k, () => liveGet(`x/${m}/${k}.json`, 36e5).then(j => { XF.d[m + '|' + k] = j || {}; renderBV(); }));
}
function xVal(x, k) {
  const d = XF && XF.d[x.m + '|' + k]; if (!d) return null;
  const v = d[x.s]; return v == null ? null : v;
}
function colLbl(c) {
  if (c === '@e') return 'Üssel hareketli ortalama (EMA)';
  if (c === '@s') return 'Basit hareketli ortalama (SMA)';
  if (c === 'sec') return 'Sektör';
  if (c.startsWith('p:')) return `Getiri (${PER_TR[c.slice(2)]})`;
  if (c === 'per') return 'Getiri (seçili dönem)';
  return MET[c] ? MET[c].l : c;
}
function colAv(c) { return c[0] === '@' ? MA_K.some(k => k[0] === c[1] && metHas(k)) : metHas(c); }
function colOn(c) { const u = userCols(); return c[0] === '@' ? u.some(k => MA_K.includes(k) && k[0] === c[1]) : u.includes(c); }
function colItem(c) {
  const on = colOn(c), cfg = c[0] === '@';
  return `<button type="button" class="col-it${on ? ' on' : ''}" data-col="${c}"><span>${esc(colLbl(c))}</span><i aria-hidden="true">${cfg ? '›' : on ? '✓' : '+'}</i></button>`;
}
function colRender() {
  const q = flFold($('#colQ').value).trim(), body = $('#colBody');
  $('#colBack').hidden = colSt.v === 'root' && !q;
  if (colSt.v === 'cfg') {
    const t = colSt.t, ks = MA_K.filter(k => k[0] === t && metHas(k)), on = userCols().filter(k => k[0] === t && MA_K.includes(k));
    $('#colTtl').textContent = t === 'e' ? 'Üssel hareketli ortalama' : 'Basit hareketli ortalama';
    $('#colQ').hidden = true;
    const n0 = ks.find(k => !on.includes(k) && k.slice(1) === '50') || ks.find(k => !on.includes(k)) || ks[0];
    body.innerHTML = `<p class="col-lbl">Sütun ayarları</p><div class="col-cfg"><label><span>Periyot</span><select id="colN">${ks.map(k => `<option value="${k}"${k === n0 ? ' selected' : ''}>${k.slice(1)}</option>`).join('')}</select></label>
      <label><span>Zaman</span><select disabled><option>1 gün</option></select></label></div><button type="button" class="col-ok" id="colAddMa">Sütun ekle</button>
      ${on.length ? `<p class="col-lbl">Eklenen sütunlar</p><div class="col-chips">${on.map(k => `<button type="button" data-coldel="${k}">${esc(maLbl(k))} ✕</button>`).join('')}</div>` : ''}
      <p class="note">Ortalamalar günlük kapanışlardan hesaplanır. Tabloda fiyatın ortalamaya uzaklığı (%) görünür: artı ise fiyat ortalamanın üstünde.</p>`;
    return;
  }
  $('#colQ').hidden = false;
  const wait = colWait() ? '<p class="note col-wait">Temel veriler (F/K, EPS, temettü, teknikler…) yükleniyor; liste birazdan tamamlanacak.</p>' : '';
  const gs = COL_G.filter(g => g[0] !== 'fon' || bv.f.kind === 'E').map(([id, l, cs]) => [id, l, [...cs, ...(XF.g[id] || [])].filter(colAv)]).filter(g => g[2].length);
  if (q) {
    $('#colTtl').textContent = 'Sütunlar';
    const hits = [...new Set(gs.flatMap(g => g[2]))].filter(c => flFold(colLbl(c) + ' ' + ((MET[c] || {}).t || '')).includes(q));
    body.innerHTML = wait + (hits.map(colItem).join('') || '<p class="note">Bu adla sütun bulunamadı.</p>');
    return;
  }
  if (colSt.v === 'grp') {
    const g = gs.find(x => x[0] === colSt.g); if (!g) { colSt.v = 'root'; return colRender(); }
    $('#colTtl').textContent = g[1];
    body.innerHTML = wait + g[2].map(colItem).join('');
    return;
  }
  $('#colTtl').textContent = 'Sütunlar';
  body.innerHTML = wait + gs.map(([id, l, cs]) => `<button type="button" class="col-g" data-g="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${COL_IC[id]}"/></svg><span>${esc(l)}</span><small>${cs.length}</small></button>`).join('')
    + `<button type="button" class="col-reset" id="colReset">Varsayılan sütunlara dön</button>`;
}
// temel veri dosyası henüz inmediyse (yavaş bağlantı) bekleniyor
function colWait() { return bv.m !== 'kripto' && !(bv.m === 'bist' ? mkt.bfund : mkt.fund); }
function colOpen() {
  xMeta();
  if (colWait()) loadFund(bv.m).then(() => { if (!$('#colSheet').hidden) colRender(); });
  if (bv.m === 'bist' && !mkt.bsig) loadSig().then(() => { if (!$('#colSheet').hidden) colRender(); }); colSt = { v: 'root', g: '', t: '' }; $('#colQ').value = ''; $('#colSheet').hidden = false; document.body.classList.add('col-lock'); colRender(); }
function colClose() { $('#colSheet').hidden = true; document.body.classList.remove('col-lock'); }
function colToggle(c) {
  const u = userCols().slice(), i = u.indexOf(c);
  if (i < 0) u.push(c); else u.splice(i, 1);
  colsSave(u); renderBV(); colRender();
}
document.addEventListener('click', e => { if (e.target.closest('[data-coladd]')) { e.stopPropagation(); colOpen(); } }, true);
$('#scrC').addEventListener('click', colOpen);
$('#colX').addEventListener('click', colClose);
$('#colSheet').addEventListener('click', e => {
  if (e.target.id === 'colSheet') { colClose(); return; }
  const g = e.target.closest('[data-g]'); if (g) { colSt = { v: 'grp', g: g.dataset.g, t: '' }; colRender(); $('#colBody').scrollTop = 0; return; }
  const it = e.target.closest('[data-col]');
  if (it) { const c = it.dataset.col; if (c[0] === '@') { colSt = { v: 'cfg', g: colSt.g, t: c[1] }; colRender(); } else colToggle(c); return; }
  if (e.target.id === 'colAddMa') { const k = $('#colN').value, u = userCols().slice(); if (!u.includes(k)) { u.push(k); colsSave(u); } renderBV(); colRender(); return; }
  const d = e.target.closest('[data-coldel]'); if (d) { colsSave(userCols().filter(k => k !== d.dataset.coldel)); renderBV(); colRender(); return; }
  if (e.target.id === 'colReset') { colsSave(null); renderBV(); colRender(); }
});
$('#colBack').addEventListener('click', () => { if ($('#colQ').value) $('#colQ').value = ''; else if (colSt.v === 'cfg' && colSt.g) colSt = { v: 'grp', g: colSt.g, t: '' }; else colSt = { v: 'root', g: '', t: '' }; colRender(); });
$('#colQ').addEventListener('input', colRender);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#colSheet').hidden) { e.stopImmediatePropagation(); colClose(); } }, true);
// kripto tarayıcı: fiyatlar canlı, tablo 10 sn'de bir tazelenir (filtre ya da sütun penceresi açıkken dokunulmaz)
setInterval(() => {
  if (bv.m !== 'kripto' || bv.tab !== 'S' || document.visibilityState !== 'visible' || !$('#colSheet').hidden) return;
  const a = document.activeElement; if (a && a.closest && a.closest('#bvFilters, #scrBar')) return;
  const r = $('#borsa').getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
  renderBV(); bvMeta();
}, 10000);
$('#bvFq').addEventListener('input', e => { bv.fq = e.target.value; renderFilters(); });
$('#bvAct').addEventListener('click', e => { const b = e.target.closest('[data-fdel]'); if (!b) return; delete bv.f[b.dataset.fdel]; bv.lim = 20; renderBV(); });
$('#bvFl').addEventListener('click', e => {
  const b = e.target.closest('.mab-add'); if (!b) return;
  const box = b.closest('.bv-mab'), k = box.querySelector('.mab-n').value, c = box.querySelector('.mab-c').value;
  if (c[0] === '>' || c[0] === '<') { if (c.slice(1) === k) return; bv.f['cmp:' + k + c[0] + c.slice(1)] = '1'; }
  else bv.f[k] = c;
  if (!bv.sort[skey()] || !MA_K.includes(bv.sort[skey()][0])) bv.sort[skey()] = [k, c[0] === '<' || c === '-1e9-0' || c === '-2-0' || c === '-1e9--5' || c === 'xd' ? 1 : -1];
  bv.lim = 20; renderBV();
});
$('#bvReset').addEventListener('click', () => { bv.f = { kind: bv.f.kind }; bv.lim = 20; renderBV(); });
$('#bvMore').addEventListener('click', () => { bv.lim += 50; renderBV(); });
function openSym(s) {
  { const want = us.bySym.get(s)?.[3] === 'E' ? 'etf' : 'us'; if (document.body.dataset.area !== want) setArea(want, { keepChart: true }); }
  const r = us.bySym.get(s);
  if (r && r[3] === 'E') etfReady.then(() => openEtf(s));
  else { selectUS(s, false); $('#hisseler').scrollIntoView({ behavior: 'smooth' }); }
}
$('#bvRows').addEventListener('click', e => {
  if (e.target.closest('.fav-star')) return;
  const tr = e.target.closest('tr[data-s]'); if (!tr) return;
  bv.m === 'kripto' ? openChart(`BINANCE:${tr.dataset.s}USDT`) : bv.m === 'bist' ? openBist(tr.dataset.s) : openSym(tr.dataset.s);
});

/* ---- getiri karşılaştırma tablosu (ETF ve Borsa İstanbul sayfaları) ---- */
function retTable(rows) {
  return `<div class="scroll"><table class="rc-table"><thead><tr><th></th>${PER_CHIPS.map(k => `<th>${esc(PER_TR[k])}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) =>
    `<tr class="${i ? '' : 'me'}"><th><span class="asset">${r.icon || ''}<span><b>${esc(r.name)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></span></th>${r.v.map(v => `<td>${pctSpan(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* değerleme oranları kartı (TradingView tarayıcı verisi; Borsa İstanbul ve ABD) */
const RT_DEF = [
  ['pe', 'F/K', 'Fiyat / hisse başı kâr (son 12 ay)', 'x'], ['pb', 'PD/DD', 'Piyasa değeri / defter değeri', 'x'],
  ['evebitda', 'FD/FAVÖK', 'Firma değeri / FAVÖK (son 12 ay)', 'x'], ['ps', 'F/Satışlar', 'Piyasa değeri / satışlar', 'x'],
  ['cap', 'Piyasa değeri', '', 'm'], ['ndebt', 'Net borç', 'Toplam borç − nakit; eksi ise net nakit', 'm'],
  ['float', 'Halka açıklık', 'Fiili dolaşımdaki pay oranı', '%'], ['dy', 'Temettü verimi', 'Son 12 ay', '%'],
  ['roe', 'Özsermaye kârlılığı', 'ROE', '%'], ['nm', 'Net kâr marjı', '', '%'], ['de', 'Borç / özsermaye', '', 'x'], ['beta', 'Beta (1 yıl)', 'Piyasaya göre oynaklık', 'x'],
];
async function rtHtml(m, s) {
  await loadFund(m).catch(() => null);
  const x = { m, s, t: 'H' }, cur = m === 'bist' ? '₺' : '$';
  const row = (m === 'bist' ? mkt.brows : mkt.rows || [])?.find?.(r => r.s === s);
  const it = RT_DEF.map(([k, l, h, f]) => {
    let v = k === 'cap' ? (row?.cap != null ? row.cap * 1e6 : null) : fundOf(x, k);
    if (v == null || !isFinite(v)) return '';
    const t = f === 'm' ? (Math.abs(v) >= 1e12 ? (v / 1e12).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' tn' : fmtBig(v)) + ' ' + cur : f === '%' ? '%' + Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
    const cls = k === 'ndebt' ? (v > 0 ? 'down-t' : 'up-t') : '';
    return `<div title="${esc(h)}"><span>${l}</span><b class="${cls}">${esc(t)}</b></div>`;
  }).filter(Boolean);
  return it.length ? `<h4 class="kp-h">Değerleme ve oranlar</h4><div class="rt-g">${it.join('')}</div>` : '';
}
async function usRat(sym) {
  const el = $('#dRat'); if (!el) return; el.hidden = true;
  const h = await rtHtml('us', sym); if (us.sel !== sym) return;
  el.innerHTML = h; el.hidden = !h;
}
/* ---- ABD hissesi özet finansallar: SEC'e verilen 10-Q / 10-K raporlarından (çeyreklik) ---- */
const UF_IS = [['Satışlar', ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet']], ['Brüt kâr', ['GrossProfit']], ['Faaliyet kârı', ['OperatingIncomeLoss']], ['Net kâr', ['NetIncomeLoss', 'ProfitLoss']]];
const UF_BS = [['Dönen varlıklar', ['AssetsCurrent']], ['Toplam varlıklar', ['Assets']], ['Nakit', ['CashAndCashEquivalentsAtCarryingValue']], ['Uzun vadeli borç', ['LongTermDebtNoncurrent', 'LongTermDebt']], ['Özkaynaklar', ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest']]];
const ufCache = new Map();
const ufDays = x => (Date.parse(x.end) - Date.parse(x.start)) / 864e5;
function ufQuarters(units) {
  // 3 aylık değerler; 4. çeyrek = yıllık − ilk üç çeyrek
  const L = (units || []).filter(x => /^10-[QK]/.test(x.form) && x.val != null), q = new Map(), y = [];
  for (const x of L) { const d = ufDays(x); if (d > 80 && d < 100) q.set(x.end, x.val); else if (d > 350 && d < 380) y.push(x); }
  for (const f of y) {
    if (q.has(f.end)) continue;
    const s = Date.parse(f.start), e = Date.parse(f.end);
    const parts = [...q.entries()].filter(([k]) => { const t = Date.parse(k); return t > s && t < e; });
    if (parts.length === 3) q.set(f.end, f.val - parts.reduce((t, [, v]) => t + v, 0));
  }
  return [...q.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
}
function ufInstant(units) {
  const q = new Map(); for (const x of (units || [])) if (/^10-[QK]/.test(x.form) && x.val != null && !x.start) q.set(x.end, x.val);
  return [...q.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
}
async function ufConcept(cik, tags, inst) {
  for (const t of tags) {
    let j = null; try { j = await secGet(`companyconcept/CIK${pad10(cik)}/us-gaap/${t}.json`); } catch { j = null; }
    const u = j?.units?.USD; if (!u) continue;
    const s = inst ? ufInstant(u) : ufQuarters(u);
    if (s.length >= 2 && Date.parse(s[s.length - 1][0]) > Date.now() - 400 * 864e5) return s;
  }
  return null;
}
const ufQ = d => { const t = new Date(d); return `${Math.floor(t.getUTCMonth() / 3) + 1}Ç ${String(t.getUTCFullYear()).slice(2)}`; };
const ufM = v => v == null ? '–' : (Math.abs(v) >= 1e9 ? (v / 1e9).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' mr $' : (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn $');
const ufP = (a, b) => (a == null || b == null || !b || (a < 0) !== (b < 0)) ? '<span class="mute">–</span>' : (() => { const p = (a / b - 1) * 100 * (b < 0 ? -1 : 1); return `<span class="${p >= 0 ? 'up' : 'down'}">%${p >= 0 ? '+' : ''}${p.toLocaleString('tr-TR', { maximumFractionDigits: 0 })}</span>`; })();
function ufBars(name, s) {
  const L = s.slice(-5), mx = Math.max(...L.map(x => Math.abs(x[1])), 1), hasNeg = L.some(x => x[1] < 0);
  return `<div class="uf-ch"><h5>${esc(name)} <small>çeyreklik</small></h5><div class="uf-bars${hasNeg ? ' neg' : ''}">${L.map(([d, v]) =>
    `<div class="uf-b" title="${esc(ufQ(d))}: ${esc(ufM(v))}"><div class="uf-bw"><i class="${v < 0 ? 'n' : ''}" style="height:${Math.max(2, Math.abs(v) / mx * 100).toFixed(1)}%"></i></div><small>${esc(ufQ(d))}</small></div>`).join('')}</div></div>`;
}
async function usFin(sym) {
  const el = $('#dFin'); if (!el) return; el.hidden = true;
  let cik = null; try { cik = (await cikMap())[ckey(sym)]; } catch { cik = null; }
  if (!cik || us.sel !== sym) return;
  let D = ufCache.get(sym);
  if (!D) {
    el.hidden = false; el.innerHTML = '<p class="note">Özet finansallar yükleniyor…</p>';
    const is = await Promise.all(UF_IS.map(([, t]) => ufConcept(cik, t, false)));
    const bs = await Promise.all(UF_BS.map(([, t]) => ufConcept(cik, t, true)));
    D = { is, bs }; ufCache.set(sym, D);
  }
  if (us.sel !== sym) return;
  const { is, bs } = D;
  if (!is[0] && !is[3] && !bs[1]) { el.hidden = true; return; }
  const last = (is[0] || is[3])?.slice(-1)[0]?.[0];
  const yoy = s => { if (!s || !last) return [null, null]; const m = new Map(s); const t = new Date(last); const p = s.find(([k]) => Math.abs(Date.parse(k) - (t - 365 * 864e5)) < 20 * 864e5); return [m.get(last) ?? null, p ? p[1] : null]; };
  const bl = (bs[1] || bs[4])?.slice(-1)[0]?.[0], bp = (bs[1] || bs[4])?.slice(-2)[0]?.[0];
  const qoq = s => { if (!s || !bl) return [null, null]; const m = new Map(s); return [m.get(bl) ?? null, m.get(bp) ?? null]; };
  const pyQ = last ? ufQ(new Date(Date.parse(last) - 365 * 864e5).toISOString()) : '';
  const tb = (rows, h1, h2) => `<table class="uf-tb"><thead><tr><th></th><th>${h1}</th><th>${h2}</th><th>Değişim</th></tr></thead><tbody>${rows.map(([n, a, b]) => `<tr><th>${esc(n)}</th><td>${ufM(a)}</td><td>${ufM(b)}</td><td>${ufP(a, b)}</td></tr>`).join('')}</tbody></table>`;
  const isRows = UF_IS.map(([n], i) => [n, ...yoy(is[i])]).filter(r => r[1] != null);
  const bsRows = UF_BS.map(([n], i) => [n, ...qoq(bs[i])]).filter(r => r[1] != null);
  // net borç = uzun vadeli borç − nakit
  if (bs[3] && bs[2]) { const [a1, b1] = qoq(bs[3]), [a2, b2] = qoq(bs[2]); if (a1 != null && a2 != null) bsRows.push(['Net borç', a1 - a2, b1 != null && b2 != null ? b1 - b2 : null]); }
  const ch = [[is[0], 'Satışlar'], [is[2], 'Faaliyet kârı'], [is[3], 'Net kâr']].filter(([s]) => s && s.length >= 2);
  el.hidden = false;
  el.innerHTML = `<h4 class="uf-h">${esc(sym)} özet finansallar <small>SEC'e verilen 10-Q / 10-K raporları · dolar</small></h4>
    <div class="uf-g">${isRows.length ? `<div class="uf-c"><h5>Gelir tablosu <small>${esc(last ? ufQ(last) : '')} ile geçen yılın aynı çeyreği</small></h5>${tb(isRows, esc(last ? ufQ(last) : ''), esc(pyQ))}</div>` : ''}
    ${bsRows.length ? `<div class="uf-c"><h5>Bilanço <small>son iki çeyrek sonu</small></h5>${tb(bsRows, esc(bl ? ufQ(bl) : ''), esc(bp ? ufQ(bp) : ''))}</div>` : ''}</div>
    ${ch.length ? `<div class="uf-chs">${ch.map(([s, n]) => ufBars(n, s)).join('')}</div>` : ''}
    <p class="note">Çeyrek, şirketin mali dönemine göre değil rapor bitiş tarihine göre gösterilir. 4. çeyrek, yıllık rapordan ilk üç çeyrek çıkarılarak hesaplanır.</p>`;
}
/* ---- şirket künyesi: KAP ortaklık yapısı, dahil olduğu endeksler (kp dalı) ---- */
let kpP = null;
const kpLoad = () => kpP || (kpP = fetch('https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/kp/profile.json?v=' + Math.floor(Date.now() / 36e5)).then(r => r.ok ? r.json() : null).catch(() => null));
const KP_COL = ['#1f4fd1', '#0f8a5f', '#e07a1f', '#c62f3b', '#7c4dcc', '#0b9bb5', '#b58b00', '#d14f9b', '#5b6b82'];
const kpTitle = t => String(t).toLocaleLowerCase('tr').replace(/(^|[\s(/.-])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr')).replace(/\bA\.ş\./gi, 'A.Ş.').replace(/(^|\s)Aş\.?(?=\s|$)/g, '$1A.Ş.').replace(/\bVe\b/g, 've');
function kpPie(o) {
  let a = -Math.PI / 2; const R = 80, r0 = 46, c = 90;
  const pt = (ang, rr) => `${(c + rr * Math.cos(ang)).toFixed(2)} ${(c + rr * Math.sin(ang)).toFixed(2)}`;
  const tot = o.reduce((t, x) => t + x[1], 0) || 100;
  return `<svg viewBox="0 0 180 180" class="kp-pie" role="img" aria-label="Ortaklık yapısı grafiği">${o.map((x, i) => {
    const f = Math.min(x[1] / tot, 0.9999), b = a + f * 2 * Math.PI, L = f > 0.5 ? 1 : 0;
    const d = `M${pt(a, R)}A${R} ${R} 0 ${L} 1 ${pt(b, R)}L${pt(b, r0)}A${r0} ${r0} 0 ${L} 0 ${pt(a, r0)}Z`; a = b;
    return `<path d="${d}" fill="${KP_COL[i % KP_COL.length]}"><title>${esc(kpTitle(x[0]))}: %${x[1].toLocaleString('tr-TR')}</title></path>`;
  }).join('')}<text x="90" y="86" text-anchor="middle" class="kp-c1">${o.length - (o.some(x => /^Diğer/.test(x[0])) ? 1 : 0)}</text><text x="90" y="104" text-anchor="middle" class="kp-c2">büyük ortak</text></svg>`;
}
async function bOrtShow(x) {
  const P = $('#bOrt'); if (!P) return;
  P.hidden = x.t !== 'H'; if (P.hidden) return;
  const B = $('#bOrtB'); B.innerHTML = '<p class="note">Yükleniyor…</p>';
  const [j, rt] = await Promise.all([kpLoad(), rtHtml('bist', x.s)]); if (bSym !== x.s) return;
  const d = j?.b?.[x.s];
  if (!d) { B.innerHTML = rt + '<p class="note">Bu şirketin ortaklık ve künye bilgisi henüz yok.</p>'; return; }
  const o = (d.o || []).slice().sort((a, b) => /^Diğer/.test(a[0]) - /^Diğer/.test(b[0]) || b[1] - a[1]);
  const main = ['BIST 30', 'BIST 50', 'BIST 100', 'BIST 500', 'BIST TÜM'];
  const e = (d.e || []).slice().sort((a, b) => { const i = main.indexOf(a), k = main.indexOf(b); return (i < 0 ? 99 : i) - (k < 0 ? 99 : k) || a.localeCompare(b, 'tr'); });
  const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
  const web = d.web ? d.web.split(/\s*\/\s*|\s+/).filter(w => /\./.test(w)).slice(0, 2).map(w => `<a href="${esc(/^https?:/.test(w) ? w : 'https://' + w)}" target="_blank" rel="noopener nofollow">${esc(w.replace(/^https?:\/\//, ''))}</a>`).join(' · ') : '';
  B.innerHTML = rt + `${o.length ? `<h4 class="kp-h">Ortaklık yapısı</h4><div class="kp-ort">${kpPie(o)}<table class="kp-tb"><thead><tr><th>Ortak</th><th class="r">Pay (%)</th></tr></thead><tbody>${o.map((r, i) =>
    `<tr><td><i style="background:${KP_COL[i % KP_COL.length]}"></i>${esc(/^Diğer/.test(r[0]) ? 'Diğer (halka açık dahil)' : kpTitle(r[0]))}</td><td class="r num">${r[1].toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${e.length ? `<h4 class="kp-h">Dahil olduğu endeksler <small>${e.length}</small></h4><div class="kp-chips">${e.map(t => `<span class="${main.includes(t) ? 'm' : ''}">${esc(t)}</span>`).join('')}</div>` : ''}
    <h4 class="kp-h">Şirket künyesi</h4><dl class="kp-dl">${row('Sektör', esc(kpTitle(d.sek || '')))}${row('Pazar', esc(kpTitle(d.paz || '')))}${row('Faaliyet konusu', esc(d.fk ? d.fk.charAt(0) + d.fk.slice(1).toLocaleLowerCase('tr') : ''))}${row('Kuruluş (tescil)', esc((d.kur || '').replace(/\//g, '.')))}${row('Ödenmiş sermaye', d.ser ? esc(fmtBig(d.ser)) + ' ₺' : '')}${row('Bağımsız denetim', esc(kpTitle(d.bdk || '')))}${row('Merkez adresi', esc(kpTitle(d.adr || '')))}${row('İnternet adresi', web)}</dl>`;
}
/* ABD hissesi: S&P 500 üyeliği */
async function usIdxTag(sym) {
  const j = await kpLoad(), L = j?.u?.[sym]; const el = $('#dName'); if (!el || us.sel !== sym || !L) return;
  el.insertAdjacentHTML('beforeend', L.map(t => ` <span class="kp-us">${esc(t)}</span>`).join(''));
}
/* ---- yeşil ışık algoritması: 8 teknik koşulun hepsi sağlanınca ---- */
const YS_RULES = [
  ['Fiyat > 50G ort.', 'Fiyat 50 günlük ortalamanın üstünde (orta vade trend)', (x, f) => f('s50') == null ? null : x.p > f('s50')],
  ['Fiyat > 200G ort.', 'Fiyat 200 günlük ortalamanın üstünde (uzun vade trend)', (x, f) => f('s200') == null ? null : x.p > f('s200')],
  ['50G > 200G', '50 günlük ortalama 200 günlüğün üstünde (altın kesişim bölgesi)', (x, f) => f('s50') == null || f('s200') == null ? null : f('s50') > f('s200')],
  ['20G > 50G', '20 günlük ortalama 50 günlüğün üstünde (haftalık momentum)', (x, f) => f('ema20') == null || f('ema50') == null ? null : f('ema20') > f('ema50')],
  ['1 ay artıda', 'Son 1 ayın getirisi pozitif', x => { const v = rowPer(x, '1A'); return v == null ? null : v > 0; }],
  ['3 ay artıda', 'Son 3 ayın getirisi pozitif', x => { const v = rowPer(x, '3A'); return v == null ? null : v > 0; }],
  ['RSI 50–70', 'RSI güçlü bölgede ama aşırı alımda değil', (x, f) => f('rsi') == null ? null : f('rsi') >= 50 && f('rsi') <= 70],
  ['Zirveye yakın', '52 haftalık zirvenin en fazla %15 altında', (x, f) => f('h52') == null ? null : x.p >= f('h52') * 0.85],
];
function ysEval(x) {
  const f = k => { const v = fundOf(x, k); return v == null || !isFinite(v) ? null : v; };
  const r = YS_RULES.map(z => z[2](x, f)), ok = r.filter(v => v === true).length, known = r.filter(v => v != null).length;
  return { r, ok, known };
}
const ysDots = r => `<span class="ys-d">${r.map((v, i) => `<i class="${v === true ? 'g' : v === false ? 'r' : ''}" title="${esc(YS_RULES[i][0])}: ${v === true ? 'yeşil' : v === false ? 'kırmızı' : 'veri yok'}"></i>`).join('')}</span>`;
const ys = { m: 'bist' };
async function ysRender() {
  const A = $('#ysA'); if (!A) return;
  const m = ys.m; $$('#ysM button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#ysLeg').innerHTML = YS_RULES.map((z, i) => `<span title="${esc(z[1])}"><b>${i + 1}</b>${esc(z[0])}</span>`).join('');
  await Promise.all([loadFund(m).catch(() => null), m === 'bist' ? loadBist() : loadLive()].map(p => Promise.resolve(p).catch(() => null)));
  if (ys.m !== m) return;
  // Telegram bildirimiyle aynı evren: BIST'te günlük işlem ≥ 50 mn TL; ABD'de piyasa değeri ≥ 10 mr $, işlem ≥ 50 mn $
  const rows = ((m === 'bist' ? mkt.brows : mkt.rows) || []).filter(x => x.t === 'H' && x.p != null && (m === 'bist' ? (x.tv || 0) >= 5e7 : (x.cap || 0) >= 1e4 && x.p * (x.vol || 0) >= 5e7));
  if (!rows.length) { A.innerHTML = '<p class="note">Veriler yükleniyor…</p>'; setTimeout(ysRender, 3000); return; }
  const g = rows.map(x => Object.assign({ x }, ysEval(x))).filter(e => e.ok === 8).sort((a, b) => (rowPer(b.x, '1A') || 0) - (rowPer(a.x, '1A') || 0));
  const cur = m === 'bist' ? '₺' : '$', F = (x, k) => fundOf(x, k), pc = v => v == null ? '—' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span>`;
  const px = v => v == null ? '—' : fmtPx(v);
  A.innerHTML = g.length ? `<table class="ys-tb ys-full"><thead><tr><th>Hisse</th><th class="r">Fiyat</th><th class="r">50G ort.</th><th class="r">200G ort.</th><th class="r">20G / 50G EMA</th><th class="r">1 ay</th><th class="r">3 ay</th><th class="r">RSI</th><th class="r">Zirveye uzaklık</th><th class="r">Çıkış çizgisi</th><th class="r">Risk</th></tr></thead><tbody>${g.map(e => { const x = e.x, s50 = F(x, 's50'), h52 = F(x, 'h52'), ex = s50 == null ? null : s50 * 0.98, rk = ex == null ? null : (x.p - ex) / x.p * 100;
    return `<tr data-ys="${esc(x.s)}" tabindex="0"><td><span class="asset">${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n)).slice(0, 22)}</small></span></span></td><td class="r num">${fmtPx(x.p)} ${cur}<small class="${x.c >= 0 ? 'up-t' : 'down-t'}">${fmtPct(x.c)}</small></td><td class="r num">${px(s50)}</td><td class="r num">${px(F(x, 's200'))}</td><td class="r num">${px(F(x, 'ema20'))} / ${px(F(x, 'ema50'))}</td><td class="r num">${pc(rowPer(x, '1A'))}</td><td class="r num">${pc(rowPer(x, '3A'))}</td><td class="r num">${F(x, 'rsi') == null ? '—' : F(x, 'rsi').toFixed(1).replace('.', ',')}</td><td class="r num">${h52 ? fmtPct((x.p / h52 - 1) * 100) : '—'}</td><td class="r num"><b>${px(ex)}</b></td><td class="r num${rk > 15 ? ' down-t' : ''}">${rk == null ? '—' : '%' + rk.toFixed(1).replace('.', ',')}</td></tr>`; }).join('')}</tbody></table>` : '<p class="note">Bugün tüm ışıkları yeşil olan hisse yok.</p>';
  $('#ysN1').textContent = g.length;
  $('#ysMeta').textContent = `${rows.length.toLocaleString('tr-TR')} hisse tarandı`;
}
$('#ysM')?.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; ys.m = b.dataset.m; ysRender(); });
document.addEventListener('click', e => { const t = e.target.closest('tr[data-ys]'); if (!t) return; ys.m === 'bist' ? openBist(t.dataset.ys) : openSym(t.dataset.ys); });
{ const k = $('#yesil'); if (k && 'IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); bvStart(); ysRender(); } }, { rootMargin: '800px 0px' }); io.observe(k); } else setTimeout(() => { bvStart(); ysRender(); }, 4000); }
async function bYesShow(x) {
  const P = $('#bYes'); if (!P) return; P.hidden = true;
  if (x.t !== 'H') return;
  await loadFund('bist').catch(() => null); if (bSym !== x.s) return;
  const row = mkt.brows?.find(r => r.s === x.s) || x, e = ysEval(row);
  if (e.known < 5) return;
  const all = e.ok === YS_RULES.length;
  $('#bYesB').innerHTML = `<div class="ys-big ${all ? 'g' : e.ok >= 6 ? 'y' : 'r'}"><b>${e.ok} / ${YS_RULES.length}</b><span>${all ? 'Tüm ışıklar yeşil' : e.ok === 7 ? 'Bir ışık kaldı' : 'Koşullar tamamlanmadı'}</span></div>
    <ul class="ys-list">${YS_RULES.map((z, i) => `<li class="${e.r[i] === true ? 'g' : e.r[i] === false ? 'r' : ''}"><i></i><b>${esc(z[0])}</b><small>${esc(z[1])}</small></li>`).join('')}</ul>
    <p class="note">Birkaç hafta ile 1 ay tutmaya göre kurallar. Yatırım tavsiyesi değildir. <a href="#yesil" data-ysgo>Tüm yeşil ışıklı hisseler →</a></p>`;
  P.hidden = false;
}
document.addEventListener('click', e => { if (e.target.closest('[data-ysgo]')) { document.body.classList.remove('noscroll'); const S = document.getElementById('bSheet'); if (S) S.hidden = true; } });
/* ---- Grafik: kendi verimizden günlük bilgi grafikleri (kaydırmalı) ---- */
const grf = { i: 0, slides: [], busy: false };
const grfH = s => liveGet('bh/' + s + '.json', 36e5).then(j => { if (!j || !j.c) return null; let d = j.d0; const t = [d]; for (const x of j.dd) { d += x; t.push(d); } return { t, c: j.c }; }).catch(() => null);
const grfNum = (v, dg) => v == null || !isFinite(v) ? '—' : v.toLocaleString('tr-TR', { minimumFractionDigits: dg, maximumFractionDigits: dg });
const grfPct = v => (v >= 0 ? '%+' : '%') + grfNum(v, 1).replace('-', '−');
const GRF_AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
function grfLine(S, o) {
  const W = 680, H = 320, L = 52, R = 70, T = 16, B = 34, all = S.flatMap(x => x.v), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08 || 1;
  const y0 = lo - pad, y1 = hi + pad, n = S[0].v.length, X = i => L + i / (n - 1) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = y0 + (y1 - y0) * k / 4, y = Y(v); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="grf-gl"/><text x="${L - 8}" y="${y + 4}" class="grf-ax" text-anchor="end">${o.fy(v)}</text>`; }
  let lm = -1; S[0].t.forEach((d, i) => { const dt = new Date(d * 864e5), m = dt.getUTCMonth(); if (m !== lm && i > 5 && i < n - 8 && m % 2 === 0) g += `<text x="${X(i)}" y="${H - 10}" class="grf-ax" text-anchor="middle">${GRF_AY[m]}${m === 0 ? ' ' + String(dt.getUTCFullYear()).slice(2) : ''}</text>`; lm = m; });
  const ln = S.map(x => { const d = x.v.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(''), lv = x.v[n - 1];
    return `<path d="${d}" fill="none" stroke="${x.col}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${X(n - 1)}" cy="${Y(lv)}" r="4.5" fill="${x.col}" stroke="var(--bg,#fff)" stroke-width="2"/><text x="${X(n - 1) + 9}" y="${Y(lv) + 4}" class="grf-lv" fill="${x.col}">${o.fl(lv)}</text>`; }).join('');
  const leg = S.length > 1 ? `<div class="grf-leg">${S.map(x => `<span><i style="background:${x.col}"></i>${esc(x.n)}</span>`).join('')}</div>` : '';
  return leg + `<svg viewBox="0 0 ${W} ${H}" class="grf-svg" role="img">${g}${ln}</svg>`;
}
function grfBars(I) {
  const mx = Math.max(...I.map(x => Math.abs(x.v))) || 1;
  return `<div class="grf-bars">${I.map(x => `<div class="grf-br"><span class="grf-bl">${esc(x.l)}</span><span class="grf-bt"><i class="${x.v >= 0 ? 'p' : 'n'}" style="width:${Math.max(2, Math.abs(x.v) / mx * 100)}%"></i></span><b class="${x.v >= 0 ? 'up-t' : 'down-t'}">${grfPct(x.v)}</b></div>`).join('')}</div>`;
}
const grfYr = (h, days = 365) => { if (!h) return null; const n = h.t.length, t0 = h.t[n - 1] - days; let i = h.t.findIndex(d => d >= t0); if (i < 0) i = 0; return { t: h.t.slice(i), c: h.c.slice(i) }; };
const grfAlign = (a, b) => { const m = new Map(b.t.map((d, i) => [d, b.c[i]])); const t = [], x = [], y = []; let last = null; a.t.forEach((d, i) => { const v = m.get(d) ?? last; if (v != null) { t.push(d); x.push(a.c[i]); y.push(v); last = v; } }); return { t, x, y }; };
async function grfBuild() {
  if (grf.busy || grf.slides.length) return; grf.busy = true;
  const BL = '#2563eb', OR = '#e5533d', SRC = 'Kaynak: Borsa İstanbul verileri, Sinanla Finans hesaplaması';
  const [xu, usd, xau, xb] = await Promise.all(['XU100', 'USDTRY', 'XAUTRY', 'XBANK'].map(grfH));
  const vx = await fetch('https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/wh/CAPITALCOM_VIX.json?v=' + Math.floor(Date.now() / 36e5)).then(r => r.ok ? r.json() : null).then(j => { if (!j || !j.c) return null; let d = j.d0; const t = [d]; for (const x of j.dd) { d += x; t.push(d); } return { t, c: j.c }; }).catch(() => null);
  const S = [];
  const a = grfYr(xu), u = grfYr(usd);
  if (a && u) { const z = grfAlign(a, u), tl = z.x.map(v => v / z.x[0] * 100), dl = z.x.map((v, i) => v / z.y[i] / (z.x[0] / z.y[0]) * 100);
    S.push({ h: `BIST 100 son bir yılda TL'de ${grfPct(tl[tl.length - 1] - 100)}, dolarda ${grfPct(dl[dl.length - 1] - 100)}`, s: 'Bir yıl önce = 100', b: grfLine([{ n: 'TL bazında', col: BL, v: tl, t: z.t }, { n: 'Dolar bazında', col: OR, v: dl, t: z.t }], { fy: v => grfNum(v, 0), fl: v => grfNum(v, 0) }), src: SRC }); }
  if (u) S.push({ h: `Dolar/TL bir yılda ${grfPct((u.c[u.c.length - 1] / u.c[0] - 1) * 100)}`, s: 'Dolar/TL kuru, günlük kapanış', b: grfLine([{ n: 'USD/TRY', col: BL, v: u.c, t: u.t }], { fy: v => grfNum(v, 1), fl: v => grfNum(v, 2) + ' ₺' }), src: SRC });
  const g = grfYr(xau); if (g) { const gr = g.c.map(v => v / 31.1035);
    S.push({ h: `Gram altın bir yılda ${grfPct((gr[gr.length - 1] / gr[0] - 1) * 100)}`, s: 'Gram altın (TL), ons fiyatı ve kurdan hesaplanır', b: grfLine([{ n: 'Gram altın', col: '#d4a017', v: gr, t: g.t }], { fy: v => grfNum(v, 0), fl: v => grfNum(v, 0) + ' ₺' }), src: SRC }); }
  const b = grfYr(xb); if (a && b) { const z = grfAlign(b, a), bk = z.x.map(v => v / z.x[0] * 100), xi = z.y.map(v => v / z.y[0] * 100);
    S.push({ h: `Bankalar BIST 100'ün ${bk[bk.length - 1] >= xi[xi.length - 1] ? 'önünde' : 'gerisinde'}`, s: 'Son bir yıl, bir yıl önce = 100', b: grfLine([{ n: 'Banka endeksi (XBANK)', col: OR, v: bk, t: z.t }, { n: 'BIST 100', col: BL, v: xi, t: z.t }], { fy: v => grfNum(v, 0), fl: v => grfNum(v, 0) }), src: SRC }); }
  const v1 = grfYr(vx); if (v1 && v1.c.length > 20) { const lv = v1.c[v1.c.length - 1], dur = lv < 15 ? 'sakin' : lv < 20 ? 'normal' : lv < 30 ? 'tedirgin' : 'korku yüksek';
    S.push({ h: `VIX korku endeksi ${grfNum(lv, 1)}: piyasa ${dur}`, s: 'ABD hisse piyasasında beklenen oynaklık. 20 üstü tedirginlik, 30 üstü yüksek korku', b: grfLine([{ n: 'VIX', col: '#7c3aed', v: v1.c, t: v1.t }], { fy: v => grfNum(v, 0), fl: v => grfNum(v, 1) }), note: `<div class="grf-note"><b>VIX nasıl okunur?</b><ul>
<li><b>15'in altı, sakin:</b> yatırımcı rahat, hisseler genelde yükseliş eğiliminde. Çok düşük VIX aşırı rehavet demektir; ani düşüşlere hazırlıklı olmak gerekir.</li>
<li><b>15–20, normal:</b> olağan piyasa. Belirgin bir korku yok.</li>
<li><b>20–30, tedirgin:</b> belirsizlik artmış; dalgalanma büyür, hisseler sert inip çıkabilir. Pozisyonları küçültmek, stop kullanmak önem kazanır.</li>
<li><b>30'un üstü, yüksek korku:</b> panik satışları görülür (2020 salgını, 2008 krizi gibi). Tarihsel olarak çok yüksek VIX çoğu zaman dibe yakın dönemlere denk gelmiştir, ama dibin ne zaman geldiği bilinemez.</li>
<li><b>VIX yükselirse:</b> genelde ABD borsası düşer, dolar ve altın gibi güvenli limanlara talep artar; gelişen piyasalar (BIST dahil) çoğu zaman olumsuz etkilenir.</li>
<li><b>VIX düşerse:</b> risk iştahı artar; hisseler ve gelişen piyasalar genelde olumlu etkilenir.</li></ul><small>VIX, S&P 500 opsiyonlarından hesaplanan, önümüzdeki 30 gün için beklenen yıllık oynaklıktır. Yatırım tavsiyesi değildir.</small></div>`, src: 'Kaynak: CBOE VIX verisi, Sinanla Finans' }); }
  await loadBist().catch(() => null);
  const rows = (mkt.brows || []).filter(x => x.t === 'H' && (x.tv || 0) >= 2e7);
  if (rows.length) {
    const by = {}; rows.forEach(x => { const v = rowPer(x, '1A'), k = secTr(x); if (v != null && k) (by[k] = by[k] || []).push(v); });
    const sec = Object.entries(by).filter(([, v]) => v.length >= 3).map(([l, v]) => ({ l, v: v.reduce((s, x) => s + x, 0) / v.length })).sort((p, q) => q.v - p.v);
    if (sec.length >= 4) S.push({ h: `Borsa İstanbul'da son bir ayda en çok kazandıran sektör: ${sec[0].l}`, s: 'Sektördeki hisselerin ortalama 1 aylık getirisi (işlem hacmi yeterli hisseler)', b: grfBars(sec.slice(0, 5).concat(sec.length > 8 ? sec.slice(-3) : [])), src: SRC });
    const yb = rows.map(x => ({ l: x.s, v: rowPer(x, 'YB') })).filter(x => x.v != null).sort((p, q) => q.v - p.v);
    if (yb.length >= 10) S.push({ h: `Yılbaşından bu yana en çok yükselen hisse: ${yb[0].l} (${grfPct(yb[0].v)})`, s: 'Borsa İstanbul, ilk 10', b: grfBars(yb.slice(0, 10)), src: SRC });
  }
  grf.slides = S; grfShow(0);
  const tmo = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise(r => setTimeout(r, ms))]);
  // ABD sektörleri (piyasa değeri 10 milyar $ üstü hisseler)
  try {
    await tmo(Promise.all([usReady, loadFund('us'), mkt.live || typeof loadLive !== 'function' ? null : loadLive()].map(p => Promise.resolve(p).catch(() => null))), 20000);
    if (typeof mkRows === 'function') mkRows();
    const U = (mkt.rows || []).filter(x => x.t === 'H' && (x.cap || 0) >= 1e4), by = {};
    U.forEach(x => { const v = rowPer(x, '1A'), k = secTr(x); if (v != null && k) (by[k] = by[k] || []).push(v); });
    const sec = Object.entries(by).filter(([, v]) => v.length >= 3).map(([l, v]) => ({ l, v: v.reduce((a, b) => a + b, 0) / v.length })).sort((p, q) => q.v - p.v);
    if (sec.length >= 4) S.push({ h: `ABD'de son bir ayda en çok kazandıran sektör: ${sec[0].l}`, s: 'Sektördeki büyük hisselerin (piyasa değeri 10 milyar $ üstü) ortalama 1 aylık getirisi', b: grfBars(sec.slice(0, 5).concat(sec.length > 8 ? sec.slice(-3) : [])), src: 'Kaynak: ABD borsaları, Sinanla Finans hesaplaması' });
  } catch { /* ABD verisi yok */ }
  // kripto: en büyük 50 coinin 30 günlük getirisi
  for (let i = 0; i < 10 && typeof cRows === 'function' && !cRows().some(x => x.p30 != null); i++) await new Promise(r => setTimeout(r, 800));
  try {
    const C = cRows().filter(x => x.crk && x.crk <= 50 && x.p30 != null).sort((p, q) => q.p30 - p.p30);
    if (C.length >= 10) { const avg = C.reduce((a, x) => a + x.p30, 0) / C.length;
      S.push({ h: `Kriptoda son 30 günün en çok yükseleni: ${C[0].n || C[0].s} (${grfPct(C[0].p30)})`, s: `En büyük ${C.length} coin, ortalama getiri ${grfPct(avg)}. En iyi 5 ve en kötü 3`, b: grfBars(C.slice(0, 5).concat(C.slice(-3)).map(x => ({ l: x.s + (x.n && x.n !== x.s ? ' · ' + x.n : ''), v: x.p30 }))), src: 'Kaynak: kripto borsası verileri, Sinanla Finans hesaplaması' }); }
  } catch { /* kripto verisi yok */ }
  grf.busy = false; grfShow(grf.i);
}
function grfShow(i) {
  const C = $('#grfCard'), n = grf.slides.length; if (!C) return;
  if (!n) { C.innerHTML = '<p class="note">Grafik verisi alınamadı.</p>'; return; }
  grf.i = (i + n) % n; const x = grf.slides[grf.i];
  C.innerHTML = `<div class="grf-in"><h3>${esc(x.h)}</h3><p class="grf-sub">${esc(x.s)}</p>${x.b}${x.note || ''}<p class="grf-src">${esc(x.src)}</p></div>`;
  $('#grfN').textContent = `${grf.i + 1} / ${n}`;
  $('#grfDots').innerHTML = grf.slides.map((_, k) => `<button type="button" data-gi="${k}" class="${k === grf.i ? 'on' : ''}" aria-label="${k + 1}. grafik"></button>`).join('');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-gd]'); if (b) return grfShow(grf.i + +b.dataset.gd); const d = e.target.closest('[data-gi]'); if (d) grfShow(+d.dataset.gi); });
$('#grfCard')?.addEventListener('keydown', e => { if (e.key === 'ArrowRight') grfShow(grf.i + 1); if (e.key === 'ArrowLeft') grfShow(grf.i - 1); });
{ const C = $('#grfCard'); let sx = null; C?.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true }); C?.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) grfShow(grf.i + (dx < 0 ? 1 : -1)); sx = null; });
  const k = $('#gunun-grafikleri'); if (k && 'IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); grfBuild(); } }, { rootMargin: '600px 0px' }); io.observe(k); setTimeout(() => { io.disconnect(); grfBuild(); }, 7000); } else setTimeout(grfBuild, 5000); }
/* ---- Borsa İstanbul hisse / fon / endeks sayfası ---- */
const bSheet = $('#bSheet');
var sheetZ = 81; // en son açılan sayfa (hisse / fon) öne gelir
let bSym = '';
const fxRow = (s, name, sub, icon) => { const v = mkt.bist?.fx?.[s]; return v ? { name, sub, icon, v: [v[1], ...['1H', '1A', '3A', '6A', '1Y', '5Y'].map(k => v[2 + mkt.bist.periods.indexOf(k)] ?? null)] } : null; };
/* hisse sayfası: şirket finansalları, künyesi ve teknik özet (TradingView'in resmi gömülü araçları) */
let bCoX = null, bCoV = 'f';
function bCoShow(x) {
  const P = $('#bCo'); if (!P) return;
  bCoX = x; P.hidden = x.t !== 'H'; if (P.hidden) return;
  $$('#bCoT button').forEach(b => b.classList.toggle('on', b.dataset.v === bCoV));
  const id = 'bCoW' + Date.now().toString(36), sym = 'BIST:' + x.s;
  $('#bCoBox').innerHTML = `<div class="tv-box b-co-w ${bCoV}" id="${id}"></div>`;
  const base = { symbol: sym, width: '100%', height: '100%', isTransparent: true, colorTheme: THM(), locale: 'tr' };
  if (bCoV === 'f') tv(id, 'financials', Object.assign({}, base, { displayMode: 'regular' }));
  else if (bCoV === 'p') tv(id, 'symbol-profile', base);
  else tv(id, 'technical-analysis', Object.assign({}, base, { interval: '1D', showIntervalTabs: true, displayMode: 'single' }));
}
document.addEventListener('click', e => { const b = e.target.closest('#bCoT button[data-v]'); if (b && bCoX) { bCoV = b.dataset.v; bCoShow(bCoX); } });
/* ---- hisse sayfası: teknik hikâye (destek bölgesi, her gelişte ne olduğu, göstergeler) ---- */
const stEma = (a, n) => { const k = 2 / (n + 1), o = []; let e = null; a.forEach((v, i) => { e = e == null ? v : v * k + e * (1 - k); o.push(i >= n - 1 ? e : null); }); return o; };
function stRsi(c, n = 14) {
  const o = new Array(c.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { g += u / n; l += w / n; if (i === n) o[i] = l ? 100 - 100 / (1 + g / l) : 100; }
    else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; o[i] = l ? 100 - 100 / (1 + g / l) : 100; } }
  return o;
}
function stCalc(h) {
  const N = Math.min(h.c.length, 260), off = h.c.length - N;
  const T = h.t.slice(off), O = h.o.slice(off), H = h.h.slice(off), L = h.l.slice(off), C = h.c.slice(off);
  const allC = h.c, e20a = stEma(allC, 20), e50a = stEma(allC, 50), E20 = e20a.slice(off), E50 = e50a.slice(off);
  const n = C.length, P = C[n - 1];
  const tr = C.map((_, i) => i ? Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1])) : H[i] - L[i]);
  const atr = tr.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, n);
  // dönüş dipleri (5 mum sağ-sol; son günlerde sağ taraf kısa olabilir)
  const lows = [];
  for (let i = 3; i < n; i++) { const a = Math.max(0, i - 5), b = Math.min(n - 1, i + 5); let ok = true; for (let j = a; j <= b; j++) if (j !== i && L[j] < L[i]) { ok = false; break; } if (ok && (i < n - 1 || L[i] <= Math.min(...L.slice(-6)))) lows.push(i); }
  // fiyatın altındaki / çevresindeki en çok dokunulan dip kümesi
  const tol = Math.max(atr * 0.9, P * 0.018);
  let best = null;
  for (const i of lows) {
    const ref = L[i]; if (ref > P * 1.04 || ref < P * 0.82) continue;
    const m = lows.filter(j => Math.abs(L[j] - ref) <= tol);
    const sc = m.length * 10 - Math.abs(P - ref) / P * 100;
    if (m.length >= 3 && (!best || sc > best.sc)) best = { sc, m };
  }
  let zone = null, touches = [];
  if (best) {
    const lv = best.m.map(j => L[j]).sort((a, b) => a - b), z0 = lv[0], z1 = Math.max(lv[lv.length - 1], z0 + tol * 0.6);
    zone = [z0, z1];
    // aynı dip bölgesine ardışık gelişleri tek dokunuş say (aralarında bölgeden belirgin uzaklaşma olmalı)
    const idx = best.m.slice().sort((a, b) => a - b);
    for (const i of idx) { const L0 = touches[touches.length - 1]; if (L0 && Math.max(...H.slice(L0.i, i + 1)) < z1 * 1.04) { if (L[i] < L[L0.i]) L0.i = i; continue; } touches.push({ i }); }
    touches.forEach((t, k) => {
      const nx = touches[k + 1] ? touches[k + 1].i : n;
      const inZ = j => L[j] <= z1 * 1.01 && C[j] >= z0 * 0.98 && C[j] <= z1 * 1.03;
      let days = 0; for (let j = t.i; j < nx && inZ(j); j++) days++;
      { let j = t.i - 1; while (j >= 0 && inZ(j)) { days++; j--; } }
      let pk = t.i; for (let j = t.i; j < nx; j++) if (H[j] > H[pk]) pk = j;
      Object.assign(t, { low: L[t.i], days: Math.max(1, days), pk, pkv: H[pk], up: (H[pk] / L[t.i] - 1) * 100, d2p: pk - t.i, open: k === touches.length - 1 && C.slice(t.i).every(v => v < z1 * 1.04) });
    });
  }
  // RSI uyumsuzluğu: son 40 günde iki dip, fiyat daha aşağıda, RSI daha yukarıda
  const R = stRsi(allC).slice(off); let div = null;
  { const lw = lows.filter(i => i >= n - 45); if (lw.length >= 2) { const a = lw[lw.length - 2], b = lw[lw.length - 1]; if (b - a >= 5 && L[b] < L[a] && R[b] != null && R[a] != null && R[b] > R[a] + 1.5) div = { a, b, ra: R[a], rb: R[b] }; } }
  // MACD kesişimi (son 15 gün)
  const m12 = stEma(allC, 12), m26 = stEma(allC, 26), mac = allC.map((v, i) => m12[i] != null && m26[i] != null ? m12[i] - m26[i] : null), sig = stEma(mac.map(v => v == null ? 0 : v), 9);
  let cross = null; for (let i = allC.length - 15; i < allC.length; i++) if (i > 0 && mac[i] != null && sig[i] != null && mac[i - 1] != null) { if (mac[i - 1] < sig[i - 1] && mac[i] >= sig[i]) cross = { i: i - off, up: 1, v: mac[i] }; if (mac[i - 1] > sig[i - 1] && mac[i] <= sig[i]) cross = { i: i - off, up: 0, v: mac[i] }; }
  let hi = 0, lo = 0; for (let i = 0; i < n; i++) { if (H[i] > H[hi]) hi = i; if (L[i] < L[lo]) lo = i; }
  const y0 = new Date(T[n - 1] * 864e5).getUTCFullYear(), iy = T.findIndex(t => new Date(t * 864e5).getUTCFullYear() === y0), ytd = iy > 0 ? (P / C[iy - 1] - 1) * 100 : null;
  return { MAC: mac.slice(off), SIG: sig.slice(off), T, O, H, L, C, E20, E50, n, P, zone, touches, div, R, cross, hi, lo, ytd, wk: n > 5 ? (P / C[n - 6] - 1) * 100 : null };
}
const stD = d => new Date(d * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
const stM = d => new Date(d * 864e5).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
const stN = v => v == null ? '—' : v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const stP = v => v == null ? '—' : 'Yüzde ' + (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
function stSvg(S) {
  const W = 760, Hh = 330, padL = 8, padR = 62, top = 22, bot = 30, n = S.n;
  let mx = Math.max(...S.H), mn = Math.min(...S.L); const pad = (mx - mn) * 0.06; mx += pad; mn -= pad * 1.6;
  const X = i => padL + (i + 0.5) * (W - padL - padR) / n, Y = v => top + (mx - v) / (mx - mn) * (Hh - top - bot), bw = Math.max(1, (W - padL - padR) / n * 0.62);
  let g = '';
  // ızgara ve fiyat ekseni
  for (let k = 0; k <= 4; k++) { const v = mn + (mx - mn) * k / 4; g += `<line x1="${padL}" x2="${W - padR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="st-grid"/><text x="${W - padR + 6}" y="${(Y(v) + 4).toFixed(1)}" class="st-ax">${stN(v)}</text>`; }
  // aylar
  let pm = -1; S.T.forEach((t, i) => { const m = new Date(t * 864e5).getUTCMonth(); if (m !== pm && i > 2) g += `<text x="${X(i).toFixed(1)}" y="${Hh - 10}" class="st-ax">${new Date(t * 864e5).toLocaleDateString('tr-TR', { month: 'short' })}</text>`; pm = m; });
  if (S.zone) g += `<rect x="${padL}" y="${Y(S.zone[1]).toFixed(1)}" width="${W - padL - padR}" height="${Math.max(4, Y(S.zone[0]) - Y(S.zone[1])).toFixed(1)}" class="st-zone"/>`;
  for (let i = 0; i < n; i++) { const up = S.C[i] >= S.O[i], x = X(i).toFixed(1);
    g += `<line x1="${x}" x2="${x}" y1="${Y(S.H[i]).toFixed(1)}" y2="${Y(S.L[i]).toFixed(1)}" class="${up ? 'st-u' : 'st-d'}"/><rect x="${(X(i) - bw / 2).toFixed(1)}" y="${Y(Math.max(S.O[i], S.C[i])).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, Math.abs(Y(S.O[i]) - Y(S.C[i]))).toFixed(1)}" class="${up ? 'st-uf' : 'st-df'}"/>`; }
  const line = (a, cls) => { let d = ''; a.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); }); return d ? `<path d="${d}" class="${cls}"/>` : ''; };
  g += line(S.E50, 'st-e50') + line(S.E20, 'st-e20');
  g += `<text x="${X(S.hi).toFixed(1)}" y="${(Y(S.H[S.hi]) - 6).toFixed(1)}" class="st-lb" text-anchor="middle">${stN(S.H[S.hi])}</text><text x="${X(S.lo).toFixed(1)}" y="${(Y(S.L[S.lo]) + 14).toFixed(1)}" class="st-lb" text-anchor="middle">${stN(S.L[S.lo])}</text>`;
  S.touches.forEach((t, k) => { const x = X(t.i).toFixed(1), y = Math.min(Hh - bot - 10, Y(S.zone[0]) + 22);
    g += `<line x1="${x}" x2="${x}" y1="${Y(t.low).toFixed(1)}" y2="${(y - 9).toFixed(1)}" class="st-dash"/><circle cx="${x}" cy="${y.toFixed(1)}" r="9" class="st-num"/><text x="${x}" y="${(y + 4).toFixed(1)}" class="st-numt" text-anchor="middle">${k + 1}</text>`;
    g += `<text x="${x}" y="${(y + 22).toFixed(1)}" class="st-up" text-anchor="middle">${t.open ? '?' : '%' + Math.round(t.up)}</text>`; });
  const yp = Y(S.P).toFixed(1);
  g += `<line x1="${padL}" x2="${W - padR}" y1="${yp}" y2="${yp}" class="st-now"/><rect x="${W - padR + 2}" y="${(+yp - 9).toFixed(1)}" width="${padR - 4}" height="18" rx="3" class="st-nowb"/><text x="${W - padR + 6}" y="${(+yp + 4).toFixed(1)}" class="st-nowt">${stN(S.P)}</text>`;
  return `<svg class="st-svg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Son 1 yıl günlük grafik, destek bölgesi işaretli">${g}</svg>`;
}
function stInd(S) {
  const W = 760, padL = 8, padR = 62, n = S.n, X = i => padL + (i + 0.5) * (W - padL - padR) / n, bw = Math.max(1, (W - padL - padR) / n * 0.62);
  const path = (a, Y, cls) => { let d = ''; a.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); }); return d ? `<path d="${d}" class="${cls}"/>` : ''; };
  const tag = (y, txt, cls) => `<rect x="${W - padR + 2}" y="${(y - 9).toFixed(1)}" width="${padR - 4}" height="18" rx="3" class="${cls}"/><text x="${W - padR + 6}" y="${(y + 4).toFixed(1)}" class="st-nowt">${txt}</text>`;
  // RSI paneli
  const rv = S.R.filter(v => v != null), rLo = Math.min(25, Math.floor(Math.min(...rv) / 5) * 5), rHi = Math.max(75, Math.ceil(Math.max(...rv) / 5) * 5), h1 = 130, t1 = 18, b1 = 6, Y1 = v => t1 + (rHi - v) / (rHi - rLo) * (h1 - t1 - b1), rl = S.R[n - 1];
  let g = `<text x="${padL + 2}" y="12" class="st-pt st-pr">Güç göstergesi (RSI 14)</text>`;
  g += `<rect x="${padL}" y="${Y1(rHi).toFixed(1)}" width="${W - padL - padR}" height="${(Y1(70) - Y1(rHi)).toFixed(1)}" class="st-ob"/><rect x="${padL}" y="${Y1(30).toFixed(1)}" width="${W - padL - padR}" height="${(Y1(rLo) - Y1(30)).toFixed(1)}" class="st-os"/>`;
  for (const v of [30, 50, 70]) g += `<line x1="${padL}" x2="${W - padR}" y1="${Y1(v).toFixed(1)}" y2="${Y1(v).toFixed(1)}" class="st-grid"/>` + (rl != null && Math.abs(Y1(v) - Y1(rl)) < 14 ? '' : `<text x="${W - padR + 6}" y="${(Y1(v) + 4).toFixed(1)}" class="st-ax">${v}</text>`);
  g += path(S.R, Y1, 'st-rsi');
  if (S.div) { const a = S.div.a, b = S.div.b; g += `<line x1="${X(a).toFixed(1)}" y1="${Y1(S.div.ra).toFixed(1)}" x2="${X(b).toFixed(1)}" y2="${Y1(S.div.rb).toFixed(1)}" class="st-dv"/>` + [[a, S.div.ra], [b, S.div.rb]].map(([i, v]) => `<circle cx="${X(i).toFixed(1)}" cy="${Y1(v).toFixed(1)}" r="4" class="st-dvc"/><text x="${X(i).toFixed(1)}" y="${(Y1(v) + 16).toFixed(1)}" text-anchor="middle" class="st-dvt">${Math.round(v)}</text>`).join(''); }
  if (rl != null) g += tag(Y1(rl), rl.toLocaleString('tr-TR', { maximumFractionDigits: 1 }), 'st-tr');
  // MACD paneli
  const off2 = h1 + 6, h2 = 130, t2 = off2 + 18, b2 = off2 + h2 - 8;
  const hist = S.MAC.map((v, i) => v == null || S.SIG[i] == null ? null : v - S.SIG[i]);
  const vals = S.MAC.concat(S.SIG, hist).filter(v => v != null); let mx = Math.max(...vals.map(Math.abs)) || 1; mx *= 1.1;
  const Y2 = v => t2 + (mx - v) / (2 * mx) * (b2 - t2);
  g += `<line x1="${padL}" x2="${W - padR}" y1="${off2 - 3}" y2="${off2 - 3}" class="st-sep"/><text x="${padL + 2}" y="${off2 + 12}" class="st-pt st-pm">Hız göstergesi (MACD 12-26-9)</text>`;
  g += `<line x1="${padL}" x2="${W - padR}" y1="${Y2(0).toFixed(1)}" y2="${Y2(0).toFixed(1)}" class="st-grid"/><text x="${W - padR + 6}" y="${(Y2(0) + 4).toFixed(1)}" class="st-ax">0</text>`;
  hist.forEach((v, i) => { if (v == null) return; const y = Y2(Math.max(v, 0)), hh = Math.abs(Y2(v) - Y2(0)); g += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, hh).toFixed(1)}" class="${v >= 0 ? 'st-hu' : 'st-hd'}"/>`; });
  g += path(S.SIG, Y2, 'st-sig') + path(S.MAC, Y2, 'st-mac');
  if (S.cross && S.cross.i >= 0) g += `<circle cx="${X(S.cross.i).toFixed(1)}" cy="${Y2(S.MAC[S.cross.i]).toFixed(1)}" r="6" class="st-cx ${S.cross.up ? 'u' : 'd'}"/>`;
  const ml = S.MAC[n - 1]; if (ml != null) g += tag(Y2(ml), stN(ml), 'st-tm');
  return `<svg class="st-svg" viewBox="0 0 ${W} ${off2 + h2}" role="img" aria-label="RSI ve MACD göstergeleri">${g}</svg>`;
}
async function bStory(x) {
  const P = $('#bSt'), B = $('#bStB'); if (!P) return;
  P.hidden = !(x.t === 'H' || x.t === 'X'); if (P.hidden) return;
  stShow(B, x.s, x.n, '₺', () => bSym === x.s);
}
async function stShow(B, key, name, cur, still) {
  B.innerHTML = '<p class="mute">Hesaplanıyor…</p>';
  const h = await loadBH(key).catch(() => null);
  if (!still()) return;
  if (!h || !h.o || !h.h || h.c.length < 80) { B.innerHTML = '<p class="mute">Bu sembol için yeterli günlük mum verisi yok.</p>'; return; }
  const x = { s: key.replace(/^W:/, ''), n: name || key };
  const S = stCalc(h), nm = cleanCo(x.n).replace(/,?\s+(Class [A-Z]|A\.?\s?[SŞ]\.?|A\.?\s?O\.?|Anonim Şirketi|Inc\.?|Corp(oration|\.)?|Ltd\.?|plc|N\.V\.|S\.A\.)(\s|,|$).*$/i, '').trim() || x.s;
  const fromHi = (S.P / S.H[S.hi] - 1) * 100, zt = S.touches, last = zt[zt.length - 1];
  let short;
  if (S.zone && zt.length >= 2) {
    const inZ = last && last.open && S.P <= S.zone[1] * 1.02;
    short = `${esc(nm)}, ${stM(S.T[zt[0].i])}’dan beri ${zt.length - (inZ ? 1 : 0)} kez alıcı bulduğu ${stN(S.zone[0])}–${stN(S.zone[1])} ${cur} bölgesine ${inZ ? `${zt.length}. kez geldi. Bu kez ${last.days} iş günüdür oradan ayrılamıyor.` : `en son ${stD(S.T[last.i])} tarihinde indi; fiyat şu an bölgenin yüzde ${Math.abs((S.P / S.zone[1] - 1) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} üstünde.`}`;
  } else short = `${esc(nm)} son 1 yılda belirgin, tekrar tekrar alıcı bulan bir dip bölgesi oluşturmadı. Fiyat yıllık zirvesinin ${stP(fromHi).toLowerCase().replace('yüzde −', 'yüzde ')} altında.`;
  const facts = [['Yıllık zirveden beri', stP(fromHi), fromHi], ['Yılbaşından beri', stP(S.ytd), S.ytd], ['20 günlük ortalama (EMA)', stN(S.E20[S.n - 1]) + ' ' + cur, S.P - S.E20[S.n - 1]], ['50 günlük ortalama (EMA)', stN(S.E50[S.n - 1]) + ' ' + cur, S.P - S.E50[S.n - 1]], ['Bu hafta', stP(S.wk), S.wk]];
  const notes = [];
  if (S.E20[S.n - 1] && S.E50[S.n - 1]) notes.push(S.P < S.E20[S.n - 1] && S.P < S.E50[S.n - 1] ? `Fiyat hem 20 hem 50 günlük ortalamanın altında: ${stN(S.E20[S.n - 1])} ve ${stN(S.E50[S.n - 1])} ${cur} yukarıda direnç olarak çalışabilir.` : S.P > S.E20[S.n - 1] && S.P > S.E50[S.n - 1] ? 'Fiyat 20 ve 50 günlük ortalamaların üstünde: kısa vadeli eğilim yukarı.' : 'Fiyat 20 ve 50 günlük ortalamaların arasında: yön henüz net değil.');
  if (S.div) notes.push(`<b>Güç göstergesi (RSI 14):</b> fiyatın son dibi (${stD(S.T[S.div.b])}) öncekinden aşağıda, ama RSI’nin dibi daha yukarıda (${Math.round(S.div.ra)} → ${Math.round(S.div.rb)}). Satış gücü azalıyor olabilir.`);
  else if (S.R[S.n - 1] != null) notes.push(`<b>Güç göstergesi (RSI 14):</b> ${Math.round(S.R[S.n - 1])}${S.R[S.n - 1] < 30 ? ' — aşırı satım bölgesinde.' : S.R[S.n - 1] > 70 ? ' — aşırı alım bölgesinde.' : '.'}`);
  if (S.cross) notes.push(`<b>Hız göstergesi (MACD):</b> ${stD(S.T[S.cross.i])} tarihinde sinyal çizgisini ${S.cross.up ? 'yukarı' : 'aşağı'} kesti${S.cross.up && S.cross.v < 0 ? ', hâlâ sıfırın altında' : ''}.`);
  if (S.zone) notes.push(`<b>Bölgenin altı:</b> ${stN(S.zone[0])} ${cur} altında günlük kapanışlar bu desteğin kırıldığını gösterir; zarar kesme (stop) için izlenen seviye budur.`);
  B.innerHTML = `<p class="st-short"><b>Kısaca:</b> ${short}</p>
    <div class="st-facts">${facts.map(([k, v, s]) => `<div><small>${k}</small><b class="${s == null ? '' : s >= 0 ? 'up-t' : 'down-t'}">${v}</b></div>`).join('')}</div>
    <div class="st-chart">${stSvg(S)}${stInd(S)}<div class="st-leg"><span class="l20">20 günlük ortalama</span><span class="l50">50 günlük ortalama</span>${S.zone ? '<span class="lz">Destek bölgesi</span>' : ''}</div></div>
    ${zt.length ? `<h4>Bölgeye her gelişte ne oldu?</h4><div class="scroll"><table class="st-tb"><thead><tr><th></th><th>Dip günü</th><th class="num">Dip</th><th class="num">Bölgede kaldığı</th><th>Sonraki tepe</th><th class="num">Tepeye kadar</th><th class="num">Yükseliş</th></tr></thead><tbody>
      ${zt.map((t, k) => `<tr class="${t.open ? 'now' : ''}"><td><span class="st-n">${k + 1}</span></td><td>${stD(S.T[t.i])}</td><td class="num">${stN(t.low)}</td><td class="num">${t.days} gün</td><td>${t.open ? '?' : stD(S.T[t.pk]) + ', ' + stN(t.pkv)}</td><td class="num">${t.open ? '?' : (t.d2p ? t.d2p + ' iş günü' : 'aynı gün')}</td><td class="num">${t.open ? '<b>Hâlâ burada</b>' : `<b class="up-t">${stP(t.up)}</b>`}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <ul class="st-notes">${notes.map(t => `<li>${t}</li>`).join('')}</ul>`;
}
/* ---- Detaylı hisse analizi bölümü: BIST + ABD ---- */
(() => {
  const Q = $('#dtQ'); if (!Q) return;
  const st = { k: '' };
  const cands = q => {
    q = q.trim().toLocaleUpperCase('tr'); if (!q) return [];
    const out = [];
    for (const x of mkt.brows || []) if ((x.t === 'H' || x.t === 'X') && (x.s.startsWith(q) || String(x.n).toLocaleUpperCase('tr').includes(q))) out.push(['b', x.s, x.n]);
    out.sort((a, b) => (b[1] === q) - (a[1] === q) || (b[1].startsWith(q)) - (a[1].startsWith(q)));
    const us2 = (typeof us !== 'undefined' && us.data) || [];
    for (const r of us2) { if (out.length > 30) break; if (r[3] !== 'E' && (r[0].startsWith(q) || (q.length > 2 && String(r[1]).toLocaleUpperCase('tr').includes(q)))) out.push(['u', r[0], r[1]]); }
    return out.slice(0, 10);
  };
  const show = async (m, sym, name) => {
    st.k = m + sym; Q.value = sym; $('#dtRes').innerHTML = '';
    $('#dtP').hidden = false;
    const tr = m === 'b';
    $('#dtH').innerHTML = `<div><b class="dt-sym">${esc(sym)}</b> <span class="mute">${esc(cleanCo(name || ''))}</span></div><span class="dt-tag">${tr ? 'Borsa İstanbul' : 'ABD'}</span><button type="button" class="btn-sm" id="dtGo">${tr ? 'Hisse sayfası' : 'Grafik'}</button>`;
    $('#dtGo').onclick = () => tr ? openBist(sym) : openSym(sym);
    try { history.replaceState(null, '', '?d=' + sym + '#detay'); } catch {}
    let key = sym;
    if (!tr) { const wl = await whList(); key = wl && wl.us && wl.us.has(sym) ? 'W:' + sym : null; }
    if (!key) { $('#dtB').innerHTML = '<p class="mute">Bu ABD hissesi için günlük mum verisi henüz yok.</p>'; return; }
    stShow($('#dtB'), key, name || sym, tr ? '₺' : '$', () => st.k === m + sym);
  };
  Q.addEventListener('input', () => {
    $('#dtRes').innerHTML = cands(Q.value).map(([m, s0, n]) => `<li><button type="button" data-dm="${m}" data-ds="${esc(s0)}" data-dn="${esc(n)}"><b>${esc(s0)}</b><small>${m === 'b' ? 'BIST' : 'ABD'} · ${esc(cleanCo(n))}</small></button></li>`).join('');
  });
  Q.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#dtRes button'); if (b) b.click(); } });
  $('#dtRes').addEventListener('click', e => { const b = e.target.closest('[data-ds]'); if (b) show(b.dataset.dm, b.dataset.ds, b.dataset.dn); });
  const quick = [['b', 'THYAO'], ['b', 'KCHOL'], ['b', 'ASELS'], ['b', 'GARAN'], ['u', 'AAPL'], ['u', 'NVDA'], ['u', 'TSLA'], ['u', 'MSFT']];
  $('#dtQuick').innerHTML = quick.map(([m, s0]) => `<button type="button" class="chip" data-qm="${m}" data-qs="${s0}">${s0}</button>`).join('');
  $('#dtQuick').addEventListener('click', e => { const b = e.target.closest('[data-qs]'); if (!b) return; const m = b.dataset.qm, s0 = b.dataset.qs;
    const n = m === 'b' ? ((mkt.brows || []).find(r => r.s === s0) || {}).n : (((typeof us !== 'undefined' && us.data) || []).find(r => r[0] === s0) || [])[1];
    show(m, s0, n || s0); });
  // doğrudan link: ?d=KCHOL ya da ?d=AAPL
  const dq = (new URLSearchParams(location.search).get('d') || '').toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  if (dq) loadBist().then(() => { const b = (mkt.brows || []).find(r => r.s === dq); if (b) return show('b', dq, b.n); return (typeof usReady !== 'undefined' ? usReady : Promise.resolve()).then(() => { const r = ((typeof us !== 'undefined' && us.data) || []).find(r => r[0] === dq); show('u', dq, r ? r[1] : dq); }); }).then(() => setTimeout(() => $('#detay').scrollIntoView(), 400)).catch(() => {});
})();

function openBist(s) {
  const x = mkt.brows.find(r => r.s === s); if (!x) return;
  { const want = x.t === 'E' ? 'fon' : 'bist'; if (document.body.dataset.area !== want) setArea(want, { keepChart: true }); }
  bSym = s;
  const kindTr = x.sub === 'X' ? 'Endeks' : x.sub === 'E' ? 'Borsa yatırım fonu' : x.sub === 'Y' ? 'Yatırım ortaklığı' : 'Hisse senedi';
  $('#bKind').textContent = 'Borsa İstanbul · ' + kindTr;
  $('#bTitle').innerHTML = rowLogo(x, 'lg-big') + esc(s);
  $('#bName').textContent = cleanCo(x.n);
  const facts = [['Fiyat', fmtPx(x.p) + (x.sub === 'X' ? '' : ' ₺')], ['Günlük değişim', pctSpan(x.c)]];
  const add = (l, k) => { const v = bvVal(x, k); if (v != null) facts.push([l, fmtMet(k, v, x)]); };
  if (x.t === 'H') { add('Piyasa değeri', 'cap'); add('F/K', 'pe'); add('PD/DD', 'pb'); add('FD/FAVÖK', 'evebitda'); add('Özkaynak karlılığı', 'roe'); add('Fiili dolaşım', 'float'); add('Temettü verimi', 'dy'); }
  if (x.t === 'H' || x.t === 'E') {
    const d = divOf(x);
    if (d.dps != null && x.t === 'H') facts.push(['Yıllık temettü (hisse başı)', dvAmt(d.dps) + ' ₺']);
    if (d.ex != null) facts.push([d.up ? 'Sıradaki temettü' : 'Son temettü', `${d.amt == null ? '' : '<b>' + dvAmt(d.amt) + ' ₺</b> · '}${dvDay(d.ex)}${d.pay != null && d.pay !== d.ex ? ` <small class="mute">(ödeme ${dvDay(d.pay, 1)})</small>` : ''}`]);
  }
  if (x.t === 'E') { add('Fon büyüklüğü', 'aum'); add('Gider oranı', 'er'); add('Para girişi (1 ay)', 'f1m'); add('Para girişi (1 yıl)', 'f1y'); }
  if (x.t !== 'X') { add('İşlem değeri', 'tv'); add('Hacim', 'vol'); }
  if (x.sec) facts.push(['Sektör', esc(secTr(x))]);
  $('#bFacts').innerHTML = facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('');
  const per = r => PER_CHIPS.map(k => rowPer(r, k));
  const find = t => mkt.brows.find(r => r.s === t);
  const rows = [{ name: s, sub: cleanCo(x.n), icon: rowLogo(x), v: per(x) }];
  for (const [t, n] of [['XU100', 'BIST 100'], ['XU030', 'BIST 30']]) { const r = find(t); if (r && t !== s) rows.push({ name: n, sub: 'endeks', icon: rowLogo(r), v: per(r) }); }
  const g = fxRow('XAUTRYG', 'Gram altın', 'TL', '<span class="yc-ic gold">Au</span>') || (find('GLDTR') && { name: 'Altın', sub: 'GLDTR fonu', icon: '<span class="yc-ic gold">Au</span>', v: per(find('GLDTR')) });
  const d = fxRow('USDTRY', 'Dolar/TL', 'kur', '<span class="yc-ic usd">$</span>') || (find('USDTR') && { name: 'Dolar', sub: 'USDTR fonu', icon: '<span class="yc-ic usd">$</span>', v: per(find('USDTR')) });
  const eu = fxRow('EURTRY', 'Euro/TL', 'kur', '<span class="yc-ic try">€</span>');
  for (const r of [g, d, eu]) if (r) rows.push(r);
  $('#bRet').innerHTML = retTable(rows);
  $('#bFav').outerHTML = favStar(favKey(x), 'bFav');
  $('#bAlm').innerHTML = almBtn(favKey(x));
  $('#bAlmBar').dataset.k = favKey(x); $('#bAlmBar').innerHTML = almBar(favKey(x));
  bSheet.hidden = false; bSheet.style.zIndex = String(++sheetZ);
  bFonPos(x); bTekRender(x); kapStock(x);
  bYesShow(x); bOrtShow(x); bCoShow(x); bStory(x);
  bcShow('bChart', s, { cmp: [], list: BC_CMP });
  document.body.classList.add('noscroll');
  bSheet.scrollTop = 0;
  $('#bClose').focus();
}
/* hisse sayfası: teknik göstergeler, pivot noktaları ve mum formasyonları (günlük kapanışlardan hesaplanır) */
const TA = {
  sma: (a, n) => { if (a.length < n) return null; let x = 0; for (let i = a.length - n; i < a.length; i++) x += a[i]; return x / n; },
  emaS(a, n) { const k = 2 / (n + 1), o = []; let e = null; a.forEach((v, i) => { if (i < n - 1) { o.push(null); return; } if (e == null) { e = 0; for (let j = i - n + 1; j <= i; j++) e += a[j]; e /= n; } else e = v * k + e * (1 - k); o.push(e); }); return o; },
  rsi(c, n = 14) { if (c.length <= n) return null; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } g /= n; l /= n; for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); },
  macd(c) { const a = TA.emaS(c, 12), b = TA.emaS(c, 26), m = c.map((_, i) => a[i] != null && b[i] != null ? a[i] - b[i] : null).filter(v => v != null); if (m.length < 9) return null; const sg = TA.emaS(m, 9); return [m[m.length - 1], sg[sg.length - 1]]; },
  stoch(h, l, c, n = 14) { if (c.length < n + 2) return null; const k = i => { const hh = Math.max(...h.slice(i - n + 1, i + 1)), ll = Math.min(...l.slice(i - n + 1, i + 1)); return hh === ll ? 50 : (c[i] - ll) / (hh - ll) * 100; }; const L = c.length - 1; return (k(L) + k(L - 1) + k(L - 2)) / 3; },
  cci(h, l, c, n = 20) { if (c.length < n) return null; const tp = c.map((v, i) => (h[i] + l[i] + v) / 3).slice(-n), m = tp.reduce((a, b) => a + b, 0) / n, md = tp.reduce((a, b) => a + Math.abs(b - m), 0) / n; return md === 0 ? 0 : (tp[n - 1] - m) / (0.015 * md); },
  wr(h, l, c, n = 14) { if (c.length < n) return null; const hh = Math.max(...h.slice(-n)), ll = Math.min(...l.slice(-n)); return hh === ll ? -50 : (hh - c[c.length - 1]) / (hh - ll) * -100; },
};
function taCandles(o, h, l, c) {
  const n = c.length - 1, out = []; if (n < 3) return out;
  const body = i => Math.abs(c[i] - o[i]), rng = i => Math.max(h[i] - l[i], 1e-9), up = i => c[i] > o[i];
  const trendDn = c[n - 1] < c[Math.max(0, n - 6)], trendUp = c[n - 1] > c[Math.max(0, n - 6)];
  const lowSh = Math.min(o[n], c[n]) - l[n], upSh = h[n] - Math.max(o[n], c[n]);
  if (body(n) <= rng(n) * 0.1) out.push(['Doji', 'n', 'Kararsızlık: açılış ve kapanış neredeyse aynı']);
  else if (lowSh >= body(n) * 2 && upSh <= body(n) * 0.5 && trendDn) out.push(['Çekiç', 'a', 'Düşüş sonrası uzun alt gölge: dönüş işareti olabilir']);
  else if (upSh >= body(n) * 2 && lowSh <= body(n) * 0.5 && trendUp) out.push(['Kayan yıldız', 's', 'Yükseliş sonrası uzun üst gölge: zayıflama işareti olabilir']);
  if (!up(n - 1) && up(n) && o[n] <= c[n - 1] && c[n] >= o[n - 1] && body(n) > body(n - 1)) out.push(['Yutan boğa', 'a', 'Yükselen mum bir önceki düşen mumu tamamen kapsıyor']);
  if (up(n - 1) && !up(n) && o[n] >= c[n - 1] && c[n] <= o[n - 1] && body(n) > body(n - 1)) out.push(['Yutan ayı', 's', 'Düşen mum bir önceki yükselen mumu tamamen kapsıyor']);
  if ([n - 2, n - 1, n].every(i => up(i) && body(i) > rng(i) * 0.5) && c[n] > c[n - 1] && c[n - 1] > c[n - 2]) out.push(['Üç beyaz asker', 'a', 'Art arda üç güçlü yükselen mum']);
  if ([n - 2, n - 1, n].every(i => !up(i) && body(i) > rng(i) * 0.5) && c[n] < c[n - 1] && c[n - 1] < c[n - 2]) out.push(['Üç kara karga', 's', 'Art arda üç güçlü düşen mum']);
  return out;
}
let bTekSeq = 0;
async function bTekRender(x) {
  const box = $('#bTek'), seq = ++bTekSeq; box.hidden = true; box.innerHTML = '';
  if (x.t === 'E') return;
  const H = await loadBH(x.s).catch(() => null);
  if (seq !== bTekSeq || !H || H.c.length < 60) return;
  const c = H.c, h = H.h || c, l = H.l || c, o = H.o || c, P = c[c.length - 1], hasHL = !!H.h;
  const sig = (v, al, sat) => v == null ? null : al(v) ? 'a' : sat(v) ? 's' : 'n';
  const osc = [];
  const r = TA.rsi(c); if (r != null) osc.push(['RSI (14)', F[2].format(r), sig(r, v => v < 30, v => v > 70), r > 70 ? 'aşırı alım (>70)' : r < 30 ? 'aşırı satım (<30)' : '30–70 arası']);
  const m = TA.macd(c); if (m) osc.push(['MACD (12, 26, 9)', F[2].format(m[0]), m[0] > m[1] ? 'a' : 's', `sinyal ${F[2].format(m[1])} ${m[0] > m[1] ? 'üstünde' : 'altında'}`]);
  if (hasHL) {
    const st = TA.stoch(h, l, c); if (st != null) osc.push(['Stokastik %K (14, 3)', F[2].format(st), sig(st, v => v < 20, v => v > 80), st > 80 ? 'aşırı alım (>80)' : st < 20 ? 'aşırı satım (<20)' : '20–80 arası']);
    const cc = TA.cci(h, l, c); if (cc != null) osc.push(['CCI (20)', F[2].format(cc), sig(cc, v => v < -100, v => v > 100), cc > 100 ? 'aşırı alım (>100)' : cc < -100 ? 'aşırı satım (<−100)' : '−100 ile 100 arası']);
    const w = TA.wr(h, l, c); if (w != null) osc.push(['Williams %R (14)', F[2].format(w), sig(w, v => v < -80, v => v > -20), w > -20 ? 'aşırı alım (>−20)' : w < -80 ? 'aşırı satım (<−80)' : 'orta bölge']);
  }
  const mom = c.length > 10 ? (P / c[c.length - 11] - 1) * 100 : null; if (mom != null) osc.push(['Momentum (10 gün)', fmtPct(mom), mom > 0 ? 'a' : 's', '10 işlem günü önceye göre']);
  const ma = [];
  for (const n of [10, 20, 50, 100, 200]) {
    const sv = TA.sma(c, n); if (sv != null) ma.push([`Basit ortalama (${n})`, fmtPx(sv), P > sv ? 'a' : 's', `fiyat ${P > sv ? 'üstünde' : 'altında'}`]);
    const e = TA.emaS(c, n).pop(); if (e != null) ma.push([`Üstel ortalama (${n})`, fmtPx(e), P > e ? 'a' : 's', `fiyat ${P > e ? 'üstünde' : 'altında'}`]);
  }
  const cnt = L => ({ a: L.filter(z => z[2] === 'a').length, s: L.filter(z => z[2] === 's').length, n: L.filter(z => z[2] === 'n').length });
  const verdict = k => { const t = k.a + k.s + k.n || 1, d = (k.a - k.s) / t; return d > 0.5 ? ['Güçlü al', 'a'] : d > 0.1 ? ['Al', 'a'] : d < -0.5 ? ['Güçlü sat', 's'] : d < -0.1 ? ['Sat', 's'] : ['Nötr', 'n']; };
  const co = cnt(osc), cm = cnt(ma), ca = { a: co.a + cm.a, s: co.s + cm.s, n: co.n + cm.n };
  const gauge = (t, k) => { const [v, cl] = verdict(k); return `<div class="tek-g ${cl}"><small>${esc(t)}</small><b>${v}</b><span><i class="up">${k.a} al</i> · <i class="down">${k.s} sat</i> · <i>${k.n} nötr</i></span></div>`; };
  const SG = { a: 'Al', s: 'Sat', n: 'Nötr' };
  const tbl = L => `<table class="tbl tek-t"><tbody>${L.map(z => `<tr><td>${esc(z[0])}<small>${esc(z[3])}</small></td><td class="num">${z[1]}</td><td class="num"><span class="tek-s ${z[2]}">${SG[z[2]]}</span></td></tr>`).join('')}</tbody></table>`;
  // pivot: son tamamlanan işlem günü
  const today = Math.floor((Date.now() + 3 * 36e5) / 864e5);
  let i = H.t.length - 1; while (i > 0 && H.t[i] >= today) i--;
  let piv = '';
  if (hasHL) {
    const [ph, pl, pc] = [h[i], l[i], c[i]], pp = (ph + pl + pc) / 3, R = ph - pl;
    const cl = [['R3', ph + 2 * (pp - pl)], ['R2', pp + R], ['R1', 2 * pp - pl], ['Pivot', pp], ['S1', 2 * pp - ph], ['S2', pp - R], ['S3', pl - 2 * (ph - pp)]];
    const fb = [['R3', pp + R], ['R2', pp + 0.618 * R], ['R1', pp + 0.382 * R], ['Pivot', pp], ['S1', pp - 0.382 * R], ['S2', pp - 0.618 * R], ['S3', pp - R]];
    const dt = new Date(H.t[i] * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    piv = `<div class="tek-c"><h4>Pivot noktaları <small class="mute">${esc(dt)} günü yüksek/düşük/kapanışından</small></h4><table class="tbl tek-pv"><thead><tr><th></th><th class="num">Klasik</th><th class="num">Fibonacci</th></tr></thead><tbody>${cl.map((z, k) => `<tr class="${z[0] === 'Pivot' ? 'pv' : z[0][0] === 'R' ? 'r' : 's'}"><td>${z[0] === 'Pivot' ? 'Pivot' : (z[0][0] === 'R' ? 'Direnç ' : 'Destek ') + z[0][1]}</td><td class="num">${fmtPx(z[1])}</td><td class="num">${fmtPx(fb[k][1])}</td></tr>`).join('')}</tbody></table><p class="note">Son fiyat ${fmtPx(P)}: ${P >= pp ? 'pivotun üstünde' : 'pivotun altında'}.</p></div>`;
  }
  const cn = hasHL ? taCandles(o.slice(0, i + 1), h.slice(0, i + 1), l.slice(0, i + 1), c.slice(0, i + 1)) : [];
  const hi52 = Math.max(...(H.h || c).slice(-250)), lo52 = Math.min(...(H.l || c).slice(-250));
  box.hidden = false;
  box.innerHTML = `<h3>Teknik analiz <small class="mute">günlük · ${c.length} işlem günü</small></h3>
    <div class="tek-gs">${gauge('Özet', ca)}${gauge('Osilatörler', co)}${gauge('Hareketli ortalamalar', cm)}</div>
    <div class="tek-52"><span>52 hafta düşük <b>${fmtPx(lo52)}</b></span><div class="tek-bar"><i style="left:${Math.max(0, Math.min(100, (P - lo52) / ((hi52 - lo52) || 1) * 100))}%"></i></div><span>52 hafta yüksek <b>${fmtPx(hi52)}</b></span></div>
    <div class="tek-grid"><div class="tek-c"><h4>Osilatörler</h4>${tbl(osc)}</div><div class="tek-c"><h4>Hareketli ortalamalar</h4>${tbl(ma)}</div>
    ${piv}<div class="tek-c"><h4>Mum formasyonları <small class="mute">son tamamlanan gün</small></h4>${cn.length ? `<ul class="tek-cn">${cn.map(z => `<li><span class="tek-s ${z[1]}">${z[1] === 'a' ? 'Yükseliş' : z[1] === 's' ? 'Düşüş' : 'Nötr'}</span><b>${esc(z[0])}</b><small>${esc(z[2])}</small></li>`).join('')}</ul>` : '<p class="note">Son günde belirgin bir mum formasyonu yok.</p>'}</div></div>
    <p class="note">Göstergeler günlük kapanışlardan otomatik hesaplanır; yatırım tavsiyesi değildir. Son fiyat gecikmeli olabilir.</p>`;
}

/* hisse sayfası: hisseyi portföyünde tutan fonlar (KAP aylık portföy raporlarından) */
async function bFonPos(x) {
  const box = $('#bFonP'); box.hidden = true; box.innerHTML = '';
  if (x.t !== 'H') return;
  const s = x.s;
  const [j] = await Promise.all([fonGet(`fp/hs/${s}.json`, 36e5), tfInit().catch(() => null)]);
  if (bSym !== s) return;
  const L0 = (j && j.f) || [];
  if (!L0.length) { box.hidden = false; box.innerHTML = `<h3>Fon pozisyonu</h3><p class="note">Raporları okunan fonlardan hiçbiri ${esc(s)} tutmuyor ya da bu hissenin raporları henüz işlenmedi.</p>`; return; }
  const ay = L0.map(r => r[4]).sort().pop();
  // son iki ayın raporları sayılır (Fonların Hisse Tercihleri tablosuyla aynı); daha eski raporlu fonlar ayrıca belirtilir
  const L = L0.filter(r => r[4] >= ayAdd(ay, -1)), eski = L0.length - L.length;
  const totTL = L.reduce((a, r) => a + (r[5] || 0), 0), totLot = L.reduce((a, r) => a + (r[2] || 0), 0);
  const up = L.filter(r => r[3] != null && r[2] > r[3] * 1.001).length, dn = L.filter(r => r[3] != null && r[2] < r[3] * 0.999).length;
  const yeni = L.filter(r => r[3] === 0).length;
  const lotCh = r => {
    if (r[3] == null) return '<span class="mute">—</span>';
    if (!r[3]) return '<span class="fpos-new">Yeni</span>';
    const c = (r[2] / r[3] - 1) * 100;
    return Math.abs(c) < 0.1 ? '<span class="mute">Değişmedi</span>' : `<span class="chg ${c > 0 ? 'up' : 'down'}">${c > 0 ? '▲' : '▼'} ${fmtPct(c).replace(/^[+-]/, '')}</span>`;
  };
  const N = 12;
  const row = r => { const f = tf && tf.by.get(r[0]); return `<tr data-f="${esc(r[0])}" tabindex="0"><td><span class="tf-code">${esc(r[0])}</span></td><td class="fpos-n">${esc(f ? f[1] : '')}${r[4] !== ay ? ` <small class="fpos-old">(${esc(ayAd(r[4], true))} raporu)</small>` : ''}</td><td class="num">%${F[2].format(r[1])}</td><td class="num">${r[2] == null ? '—' : fmtBig(r[2])}</td><td class="num">${lotCh(r)}</td><td class="num">${r[5] == null ? '—' : tl(r[5])}</td></tr>`; };
  box.hidden = false;
  box.innerHTML = `<h3>Fon pozisyonu <small class="mute">${esc(ayAd(ay, true))} sonu · KAP portföy raporları</small></h3>
    <div class="fpos-sum"><div><small>Tutan fon</small><b>${L.length}</b></div><div><small>Fonlardaki toplam değer</small><b>${tl(totTL)}</b></div><div><small>Toplam lot</small><b>${fmtBig(totLot)}</b></div><div><small>Önceki aya göre</small><b><span class="up">${up} artırdı</span> · <span class="down">${dn} azalttı</span>${yeni ? ` · ${yeni} yeni` : ''}</b></div></div>
    <div class="tbl-wrap"><table class="tbl fpos-t"><thead><tr><th>Fon</th><th>Fon adı</th><th class="num">Fondaki ağırlık</th><th class="num">Lot</th><th class="num">Lot değişimi</th><th class="num">Değer</th></tr></thead>
    <tbody>${L.slice(0, N).map(row).join('')}</tbody><tbody hidden>${L.slice(N).map(row).join('')}</tbody></table></div>
    ${L.length > N ? `<button type="button" class="btn ghost-d small fpos-more">Tümünü göster (${L.length})</button>` : ''}
    <p class="note">Fonların ay sonu pozisyonlarıdır; fon raporları ayda bir yayımlanır, son raporu daha eski olan fonlarda ay ayrıca yazılır.${eski ? ` Son raporu ${esc(ayAd(ayAdd(ay, -1)))} ayından eski olan ${eski} fon sayılmadı.` : ''} Lot değişimi bir önceki ayın raporuna göredir. Satıra tıklayınca fon sayfası açılır.</p>`;
}
$('#bFonP').addEventListener('click', e => {
  if (e.target.closest('.fpos-more')) { const b = e.target.closest('.fpos-more'); $('#bFonP tbody[hidden]').hidden = false; b.remove(); return; }
  const tr = e.target.closest('tr[data-f]'); if (tr) openFund(tr.dataset.f);
});
$('#bFonP').addEventListener('keydown', e => { const tr = e.target.closest('tr[data-f]'); if (tr && e.key === 'Enter') openFund(tr.dataset.f); });
const closeBist = () => { bSheet.hidden = true; if (fSheet.hidden) document.body.classList.remove('noscroll'); };
$('#bClose').addEventListener('click', closeBist);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !bSheet.hidden) closeBist(); });

/* ---- en çok yükselen / düşen: tüm piyasalar (ana sayfanın ortasında) ---- */
const STABLES = new Set(['USDT', 'USDC', 'FDUSD', 'TUSD', 'DAI', 'USDE', 'BUSD', 'USDP', 'PYUSD', 'EUR', 'EURI', 'USD1', 'XUSD', 'BFUSD']);
// sekmeli görünüm: solda kazananlar, sağda kaybedenler (ilk 10)
var mvT = null;
const MV_N = 10;
function mvRows(items, kind, fund) {
  return items.map((x, i) => `<tr data-k="${kind}" data-s="${esc(x.s)}" tabindex="0">
    <td class="mv2-i"><span class="mv2-r${i < 3 ? ' r' + (i + 1) : ''}">${i + 1}</span></td>
    <td class="mv2-s"><span class="asset">${kind === 'c' ? logo(x.s, true, 'sm') : kind === 't' ? `<span class="mva-fc">${esc(x.s)}</span>` : rowLogo(x)}<span><b>${esc(kind === 't' ? x.s : x.s)}</b><small>${esc(kind === 't' ? x.n : x.n || '')}</small></span></span></td>
    ${fund ? `<td class="mv2-p mv2-k">${esc(x.k || '')}</td>` : `<td class="mv2-p num">${x.p != null ? (kind === 'u' || kind === 'c' ? '$' : '') + fmtPx(x.p) + (kind === 'b' ? ' ₺' : '') : '—'}</td>`}
    <td class="mv2-c num"><span class="${x.c >= 0 ? 'up-t' : 'down-t'}">${x.c >= 0 ? '↗' : '↘'} ${fmtPct(x.c)}</span></td></tr>`).join('');
}
function mvTable(up, list, kind, fund) {
  return `<div class="mv2-col ${up ? 'up' : 'down'}"><h4><span class="mv2-ic">${up ? '↗' : '↘'}</span>${up ? 'Kazananlar' : 'Kaybedenler'}</h4>
    <table class="mv2-t"><thead><tr><th></th><th>Sembol</th><th class="${fund ? '' : 'num'}">${fund ? 'Kurucu' : 'Fiyat'}</th><th class="num">Değişim</th></tr></thead>
    <tbody>${mvRows(list, kind, fund)}</tbody></table></div>`;
}
const FLAG_IMG = new Set('AE AI AL AR AU BB BR CA CH CN CZ DE DM EC EG ES EU FR GB GT HK HT HU IL IN IO JP KR MF MX OM PL PS QA RU SA SD TL TR TW US ZA'.split(' ')); // img/flags (flag-icons, MIT)
function renderMovers() {
  const box = $('#mvGrid'); if (!box) return;
  const nm = l => l.filter(Boolean).map(x => Object.assign({}, x, { n: cleanCo(x.n) }));
  const bi = mkt.brows.filter(x => x.t === 'H' && (x.cap || 0) >= 5000 && (x.tv || 0) >= 1e7);
  const st = mkt.rows.filter(x => x.t === 'H' && x.cap >= 1000);
  const lev = /lever|ultra|2x|3x|daily|inverse|short|bear|bull/i;
  let et = mkt.rows.filter(x => x.t === 'E' && ((x.aum || 0) >= 1e8 || (x.av || 0) >= 100000) && !lev.test(x.n));
  if (et.length < 20) et = mkt.rows.filter(x => x.t === 'E' && !lev.test(x.n) && us.data.indexOf(us.bySym.get(x.s)) < 2000);
  const cr = Object.keys(prices).filter(s => !STABLES.has(s) && rankOf(s) <= 200 && prices[s].p).map(s => ({ s, n: coinName(s), p: prices[s].p, c: prices[s].c }));
  // yatırım fonları: günlük fiyat yok; son aylık rapora göre 1 aylık getiri, 50 mn ₺ üstü herkese açık fonlar
  let fo = [], be = [], ay = '', beY = 0;
  if (tf && tf.j && tf.sum) {
    const S = tf.sum, cnt = {}; for (const v of Object.values(S)) if (v && v[0]) cnt[v[0]] = (cnt[v[0]] || 0) + 1;
    const mx = Math.max(0, ...Object.values(cnt)); ay = Object.keys(cnt).sort().reverse().find(k => cnt[k] >= mx * 0.3) || ''; // çoğu fonun raporladığı en son ay
    const fm = r => ({ s: r[0], n: r[1].replace(/\s+EMEKLİLİK\s+YATIRIM\s+FONU$/, '').replace(/^.*?\b(HAYAT VE EMEKLİLİK|EMEKLİLİK VE HAYAT|YAŞAM VE EMEKLİLİK)\s+A\.?Ş\.?\s+/, '').replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').replace(/\s*\((TL|USD|EUR|DÖVİZ|HİSSE SENEDİ YOĞUN FON)\)\s*/g, ' ').replace(/\s+(YATIRIM\s+|EMEKLİLİK\s+YATIRIM\s+)?FONU?$/, '').trim().slice(0, 60), k: kurShort(tfKur(r)), c: S[r[0]][3] });
    const okF = r => !r[5] && S[r[0]] && S[r[0]][0] === ay && (S[r[0]][1] || 0) >= 5e7 && S[r[0]][3] != null;
    fo = tf.j.f.filter(r => r[6] !== 'E' && okF(r)).map(fm);
    // emeklilik (BES) fonları: aylık raporu okunabilenler; veri yoksa kart gösterilmez
    be = tf.j.f.filter(r => r[6] === 'E' && okF(r)).map(fm);
    if (be.length < 4 && tf.bes && tf.bes.f) {
      const B = tf.bes.f;
      be = tf.j.f.filter(r => r[6] === 'E' && B[r[0]] && B[r[0]][2] === 1).map(r => { const S0 = S[r[0]]; S[r[0]] = [0, 0, 0, B[r[0]][0]]; const o = fm(r); if (S0) S[r[0]] = S0; else delete S[r[0]]; return o; });
      beY = tf.bes.y;
    }
  }
  const T = [
    ['b', 'Hisseler', nm(bi), 'Borsa İstanbul · bugün', ['#borsa', 'bist', 'Tüm hisseler']],
    ['t', 'Fonlar', fo, (ay ? `Yatırım fonları · son 1 ay · ${ayAd(ay, true)} sonu raporu` : 'Yatırım fonları · son 1 ay') + (be.length < 4 ? ' · emeklilik (BES) fonlarının getirileri yalnızca TEFAS’ta' : ''), ['#tum-fonlar', 'fon', 'Tüm fonlar', 'Y']],
    ['e', 'BES', be, beY ? `Emeklilik fonları · ${beY} yılı getirisi · KAP performans sunum raporları` : ay ? `Emeklilik fonları · son 1 ay · ${ayAd(ay, true)} sonu raporu` : 'Emeklilik fonları', ['#tum-fonlar', 'fon', 'Tüm emeklilik fonları', 'E']],
    ['u', 'Yabancı Hisseler', nm(st), 'ABD borsası (Nasdaq, NYSE) · bugün', ['#borsa', 'us', 'Tüm ABD hisseleri']],
    ['f', 'ETF', nm(et), 'Büyük ve likit, kaldıraçsız ETF’ler · bugün', ['#borsa', 'etf', 'Tüm ETF’ler']],
    ['c', 'Kriptolar', cr, 'İlk 200 coin · son 24 saat', ['#kripto', 'kripto', 'Tüm kripto paralar']]
  ];
  // BES: emeklilik fonlarının getirisi yalnızca TEFAS'ta; okunabilen veri yoksa sekme gösterilmez
  if (be.length < 4) T.splice(T.findIndex(t => t[0] === 'e'), 1);
  if (!mvT) mvT = { bist: 'b', fon: 't', us: 'u', etf: 'f', kripto: 'c' }[area] || 'b';
  if (!T.some(t => t[0] === mvT)) mvT = 't';
  { const AT = { bist: ['b'], fon: ['t', 'e'], us: ['u'], etf: ['f'], kripto: ['c'] }[area];
    if (document.body.dataset.home !== '1' && AT) { for (let i = T.length - 1; i >= 0; i--) if (!AT.includes(T[i][0])) T.splice(i, 1); if (!AT.includes(mvT) || !T.some(t => t[0] === mvT)) mvT = (T[0] || [])[0]; } }
  $('#mvTabs').innerHTML = T.map(t => `<button type="button" role="tab" data-t="${t[0]}" class="${t[0] === mvT ? 'on' : ''}" aria-selected="${t[0] === mvT}">${t[1]}</button>`).join('');
  const cur = T.find(t => t[0] === mvT) || T[0];
  const kind = cur[0] === 'e' ? 't' : cur[0] === 'f' ? 'u' : cur[0], fund = kind === 't';
  const L = cur[2].filter(x => x.c != null && isFinite(x.c));
  const more = cur[4];
  const lnk = `<a class="mva-more" href="${more[0]}"${more[1] ? ` data-to="${more[1]}"` : ''}${more[3] ? ` data-ft="${more[3]}"` : ''}>${esc(more[2])} →</a>`;
  if (cur[0] === 'e' && L.length < 4) { box.innerHTML = `<p class="mv2-sub">${esc(cur[3])}</p><p class="note">BES fonlarının günlük fiyat ve getirileri yalnızca TEFAS’ta yayımlanıyor; aylık raporu okunabilen yeterli emeklilik fonu henüz yok. <a href="https://www.tefas.gov.tr/FonKarsilastirma.aspx" target="_blank" rel="noopener">TEFAS’ta BES getirileri ↗</a></p>`; return; }
  if (L.length < 4) { box.innerHTML = `<p class="mv2-sub">${esc(cur[3])}</p><p class="note">Veriler yükleniyor…</p>`; return; }
  const up = L.filter(x => x.c > 0).sort((a, b) => b.c - a.c).slice(0, MV_N), dn = L.filter(x => x.c < 0).sort((a, b) => a.c - b.c).slice(0, MV_N);
  // BES yıllık getiride hepsi artıda olabilir: sağ sütun en az kazandıranlar
  const yr = cur[0] === 'e' && /yılı getirisi/.test(cur[3]);
  let dnH = mvTable(false, dn, kind, fund);
  if (yr && dn.length < MV_N) { const upS = new Set(up.map(x => x.s)); dnH = mvTable(false, L.filter(x => !upS.has(x.s)).sort((a, b) => a.c - b.c).slice(0, MV_N), kind, fund).replace('Kaybedenler', 'En az kazandıranlar'); }
  box.innerHTML = `<p class="mv2-sub">${esc(cur[3])}</p><div class="mv2-grid">${mvTable(true, up, kind, fund)}${dnH}</div>${lnk}`;
}
{
  const go = li => { const k = li.dataset.k, s = li.dataset.s; if ((k === 'u' || k === 'f') && document.body.dataset.home === '1') { try { setHome(false); } catch { /* yok */ } if (k === 'u') setTimeout(() => $('#hisseler').scrollIntoView({ behavior: 'smooth' }), 350); } if (k === 'c') openChart(`BINANCE:${s}USDT`); else if (k === 't') openFund(s); else if (k === 'b') openBist(s); else openSym(s); };
  $('#mvGrid').addEventListener('click', e => { const li = e.target.closest('tr[data-s]'); if (li) go(li); });
  $('#mvGrid').addEventListener('keydown', e => { const li = e.target.closest('tr[data-s]'); if (li && e.key === 'Enter') go(li); });
  $('#mvTabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; mvT = b.dataset.t; renderMovers(); });
  document.addEventListener('pvx:area', () => { mvT = ''; try { renderMovers(); } catch { /* yok */ } });
  document.addEventListener('pvx:area', () => { mvT = null; renderMovers(); });
  const start = () => { bvStart(); tfInit().then(renderMovers); renderMovers(); };
  new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); start(); } }, { rootMargin: '700px 0px' }).observe($('#yukselen-dusen'));
}

document.addEventListener('pvx:live', () => { if (bv.m === 'us') { bvMeta(); renderBV(); } renderMovers(); renderUsPrices(); ycCalc(); renderFav(); });
document.addEventListener('pvx:bist', () => { if (bv.m === 'bist') { bvMeta(); renderBV(); } renderMovers(); renderFav(); });
let bvStarted = false, pfBucket = 0;
function bvStart() {
  if (bvStarted) return; bvStarted = true;
  usReady.then(() => {
    loadLive().then(j => { if (!j && bv.m === 'us') $('#bvMeta').textContent = 'Borsa verisi şu an alınamadı; birazdan yeniden denenecek.'; });
    loadBist();
    loadPf().then(renderBV); loadAum().then(() => { renderBV(); renderMovers(); }); loadSpark().then(renderBV);
    setTimeout(() => loadFund(bv.m).then(renderBV), 1500);
  });
  pfBucket = Math.floor(Date.now() / 6e5);
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    loadLive(); loadBist();
    const b = Math.floor(Date.now() / 6e5);
    if (b !== pfBucket) { pfBucket = b; delete onceP.pf; loadPf().then(renderBV); }
  }, 120000);
  setInterval(() => { const r = $('#mvGrid').getBoundingClientRect(); if (document.visibilityState === 'visible' && r.top < innerHeight && r.bottom > 0) renderMovers(); }, 8000);
}
new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { bvStart(); o.disconnect(); } }, { rootMargin: '900px 0px' }).observe($('#borsa'));
/* sol listedeki hisselere de fiyat ve değişim yaz */
function renderUsPrices() {
  const q = mkt.live?.q; if (!q) return;
  $$('#uRows em[data-q]').forEach(el => {
    const v = q[el.dataset.q]; if (!v || usQuote[el.dataset.q]) return;
    el.textContent = '$' + fmtPx(v[0]) + ' ' + fmtPct(v[1]); el.className = 'q ' + (v[1] >= 0 ? 'up-t' : 'down-t');
  });
}
new MutationObserver(renderUsPrices).observe($('#uRows'), { childList: true });

/* ======================= FAVORİLER: sağ kenarda takip listesi (bu cihazda saklanır) ======================= */
const FAV_KEY = 'pvx-fav';
const FAV_DEF = ['f:XU100', 'f:XU030', 'x:SPX', 'x:NDX', 'x:EURTRY', 'x:USDTRY', 'x:XAUTRYG', 'x:VIX', 'b:ASELS', 'b:GARAN', 'b:THYAO', 'u:AAPL', 'u:NVDA', 'u:SPY', 'c:BTC'];
const FX_NAME = { USDTRY: 'Dolar/TL', EURTRY: 'Euro/TL', GBPTRY: 'Sterlin/TL', EURUSD: 'Euro/Dolar', XAUTRYG: 'Gram altın', XAGTRYG: 'Gram gümüş', GOLD: 'Altın (ons)', SILVER: 'Gümüş (ons)', UKOIL: 'Brent petrol', USOIL: 'WTI petrol', DXY: 'Dolar endeksi', US10Y: 'ABD 10 yıllık faiz', SPX: 'S&P 500', NDX: 'Nasdaq 100', DJI: 'Dow Jones', IXIC: 'Nasdaq Bileşik', RUT: 'Russell 2000', VIX: 'VIX (korku endeksi)' };
const FX_TV = { EURUSD: 'FX:', IXIC: 'NASDAQ:' };
// gömülü TradingView araçlarında TVC / SP / DJ / CBOE verisi gösterilmiyor: gösterilebilen karşılıkları
const FX_TVS = { GOLD: 'OANDA:XAUUSD', SILVER: 'OANDA:XAGUSD', UKOIL: 'OANDA:BCOUSD', USOIL: 'OANDA:WTICOUSD', DXY: 'CAPITALCOM:DXY', US10Y: 'OANDA:USB10YUSD', SPX: 'FOREXCOM:SPXUSD', NDX: 'FOREXCOM:NSXUSD', DJI: 'FOREXCOM:DJI', RUT: 'FOREXCOM:US2000', VIX: 'CAPITALCOM:VIX' };
let favs = (() => { try { const a = JSON.parse(localStorage.getItem(FAV_KEY)); if (Array.isArray(a)) return a; } catch { /* yok */ } return FAV_DEF.slice(); })();
let favEdit = false;
(() => {
  try {
    const w = JSON.parse(localStorage.getItem('pvx.watch'));
    if (Array.isArray(w)) { for (const x of w) if (typeof x === 'string' && !favs.includes('u:' + x)) favs.push('u:' + x); localStorage.setItem(FAV_KEY, JSON.stringify(favs)); localStorage.removeItem('pvx.watch'); }
  } catch { /* yok */ }
})();
const favVix = f => { try { if (localStorage.getItem(f)) return false; localStorage.setItem(f, '1'); } catch { return false; } if (!favs.includes('x:VIX')) { const i = favs.indexOf('x:XAUTRYG'); favs.splice(i < 0 ? favs.length : i + 1, 0, 'x:VIX'); return true; } return false; };
if (favVix('pvx.favVixL')) try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch { /* yok */ }
const favSave = () => { try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch { /* özel mod */ } fbSave(); };
const favKey = x => (x.m === 'kripto' ? 'c:' : x.m === 'bist' ? (x.t === 'X' ? 'f:' : 'b:') : 'u:') + x.s;
const favStar = (k, id) => `<button type="button" class="fav-star${favs.includes(k) ? ' on' : ''}" data-fav="${esc(k)}"${id ? ` id="${id}"` : ''} aria-label="Favorilere ekle ya da çıkar" title="Favoriler">${favs.includes(k) ? '★' : '☆'}</button>`;
function favToggle(k) {
  const i = favs.indexOf(k); i < 0 ? favs.push(k) : favs.splice(i, 1); favSave();
  $$(`.fav-star[data-fav="${CSS.escape(k)}"]`).forEach(b => { const on = favs.includes(k); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; });
  renderFav();
}
document.addEventListener('click', e => { const b = e.target.closest('.fav-star'); if (b) { e.stopPropagation(); favToggle(b.dataset.fav); } }, true);
$('#dFav').innerHTML = favStar('u:' + (us.sel || 'AAPL'));
$('#dAlm').innerHTML = almBtn('u:' + (us.sel || 'AAPL'));
function favInfo(k) {
  const [t, s] = [k.slice(0, 1), k.slice(2)];
  if (t === 'b' || t === 'f') { const x = mkt.brows.find(r => r.s === s); return { g: t === 'f' ? 'Endeksler ve döviz' : 'Borsa İstanbul', s, n: x ? cleanCo(x.n) : '', icon: x ? rowLogo(x) : bLogo(s, ''), p: x?.p, c: x?.c, cur: t === 'f' ? '' : '₺', t: mkt.bist?.t }; }
  if (t === 't') {
    // TEFAS/KAP fonu: son aylık rapordaki pay fiyatı ve 1 aylık getiri
    const r = tf && tf.by.get(s), m = tf && tf.sum && tf.sum[s];
    if (!r && !favTfAsked) { favTfAsked = true; tfInit().then(() => { renderFav(); }); }
    return { g: 'Fonlar', s, n: r ? r[1] : '', icon: `<span class="fav-fon">${esc(s.slice(0, 3))}</span>`, p: m ? m[2] : null, c: m ? m[3] : null, cur: '₺', sub: m ? 'ay sonu' : '' };
  }
  if (t === 'x') { const v = xQuote(s); return { g: 'Endeksler ve döviz', s: xName(s), n: WX_IDX[s] ? 'Endeks · ' + s : s, icon: bLogo(s, ''), p: v?.[0], c: v?.[1], cur: '', t: mkt.bist?.t }; }
  if (t === 'u') { const v = mkt.live?.q?.[s], r = us.bySym.get(s); return { g: 'ABD borsası', s, n: r ? cleanCo(r[1]) : '', icon: logo(s, false, 'sm'), p: v?.[0], c: v?.[1], cur: '$', t: mkt.live?.t }; }
  const c = prices[s]; return { g: 'Kripto', s, n: coinName(s), icon: logo(s, true, 'sm'), p: c?.p, c: c?.c, cur: '$', live: true };
}
let favTfAsked = false;
const WX_IDX = { SPX: ['S&P 500', 'FOREXCOM:SPXUSD'], NDX: ['Nasdaq 100', 'FOREXCOM:NSXUSD'], DJI: ['Dow Jones', 'FOREXCOM:DJI'], IXIC: ['Nasdaq Bileşik', 'NASDAQ:IXIC'],
  RUT: ['Russell 2000', 'FOREXCOM:US2000'], VIX: ['VIX (korku endeksi)', 'CAPITALCOM:VIX'], DXY: ['Dolar endeksi', 'CAPITALCOM:DXY'],
  DAX: ['DAX (Almanya)', 'XETR:DAX'], UKX: ['FTSE 100 (İngiltere)', 'OANDA:UK100GBP'], PX1: ['CAC 40 (Fransa)', 'EURONEXT:PX1'], SX5E: ['Euro Stoxx 50', 'OANDA:EU50EUR'],
  IBC: ['IBEX 35 (İspanya)', 'BME:IBC'], SMI: ['SMI (İsviçre)', 'SIX:SMI'], NI225: ['Nikkei 225 (Japonya)', 'OANDA:JP225USD'], HSI: ['Hang Seng (Hong Kong)', 'OANDA:HK33HKD'],
  '000001': ['Şanghay Bileşik (Çin)', 'SSE:000001'], KOSPI: ['KOSPI (G. Kore)', 'KRX:KOSPI'], SENSEX: ['Sensex (Hindistan)', 'BSE:SENSEX'], XJO: ['ASX 200 (Avustralya)', 'OANDA:AU200AUD'],
  TAIEX: ['TAIEX (Tayvan)', 'TWSE:TAIEX'], TASI: ['Tadawul (S. Arabistan)', 'TADAWUL:TASI'], DFMGI: ['Dubai Genel', 'DFM:DFMGI'], FADGI: ['Abu Dabi Genel', 'ADX:FADGI'],
  TA35: ['TA-35 (İsrail)', 'TASE:TA35'], GNRI: ['QE Genel (Katar)', 'QSE:GNRI'], EGX30: ['EGX 30 (Mısır)', 'EGX:EGX30'], J203: ['JSE Tüm Hisseler (G. Afrika)', 'JSE:J203'] };
const xName = s => (WX_IDX[s] && WX_IDX[s][0]) || FX_NAME[s] || s;
const xQuote = s => (mkt.bist && mkt.bist.fx && mkt.bist.fx[s]) || (mkt.bist && mkt.bist.wx && mkt.bist.wx[s]) || null;
const FAV_G = ['Endeksler ve döviz', 'Borsa İstanbul', 'Fonlar', 'ABD borsası', 'Kripto'];
/* ---- grafik çalışma alanı: solda arama, favoriler ve piyasa listeleri; ortada grafik (tüm piyasalar tek yerde) ---- */
const GW_FXG = [["Başlıca pariteler", [["FX:EURUSD", "EUR/USD", "Euro / Dolar"], ["FX:GBPUSD", "GBP/USD", "Sterlin / Dolar"], ["FX:USDJPY", "USD/JPY", "Dolar / Japon yeni"], ["FX:USDCHF", "USD/CHF", "Dolar / İsviçre frangı"], ["FX:AUDUSD", "AUD/USD", "Avustralya doları / Dolar"], ["FX:USDCAD", "USD/CAD", "Dolar / Kanada doları"], ["FX:NZDUSD", "NZD/USD", "Yeni Zelanda doları / Dolar"]]], ["Türk lirası", [["BIST:USDTRY", "USD/TRY", "Dolar / TL"], ["BIST:EURTRY", "EUR/TRY", "Euro / TL"], ["FX_IDC:GBPTRY", "GBP/TRY", "Sterlin / TL"], ["FX_IDC:CHFTRY", "CHF/TRY", "İsviçre frangı / TL"], ["FX_IDC:JPYTRY", "JPY/TRY", "Japon yeni / TL"], ["FX_IDC:AUDTRY", "AUD/TRY", "Avustralya doları / TL"], ["FX_IDC:CADTRY", "CAD/TRY", "Kanada doları / TL"], ["FX_IDC:CNYTRY", "CNY/TRY", "Çin yuanı / TL"], ["FX_IDC:AEDTRY", "AED/TRY", "BAE dirhemi / TL"], ["FX:EURTRY", "EUR/TRY (FX)", "Euro / TL, piyasa"]]], ["Çapraz pariteler", [["FX:EURGBP", "EUR/GBP", "Euro / Sterlin"], ["FX:EURJPY", "EUR/JPY", "Euro / Yen"], ["FX:GBPJPY", "GBP/JPY", "Sterlin / Yen"], ["FX:EURCHF", "EUR/CHF", "Euro / Frank"], ["FX:AUDJPY", "AUD/JPY", "Avustralya doları / Yen"], ["FX:EURAUD", "EUR/AUD", "Euro / Avustralya doları"], ["FX:EURCAD", "EUR/CAD", "Euro / Kanada doları"], ["FX:GBPCHF", "GBP/CHF", "Sterlin / Frank"], ["FX:CADJPY", "CAD/JPY", "Kanada doları / Yen"], ["FX:CHFJPY", "CHF/JPY", "Frank / Yen"], ["FX:GBPAUD", "GBP/AUD", "Sterlin / Avustralya doları"], ["FX:AUDNZD", "AUD/NZD", "Avustralya / Yeni Zelanda doları"]]], ["Gelişen ülke kurları", [["FX:USDCNH", "USD/CNH", "Dolar / Çin yuanı"], ["FX:USDMXN", "USD/MXN", "Dolar / Meksika pesosu"], ["FX:USDZAR", "USD/ZAR", "Dolar / Güney Afrika randı"], ["FX_IDC:USDINR", "USD/INR", "Dolar / Hindistan rupisi"], ["FX_IDC:USDBRL", "USD/BRL", "Dolar / Brezilya reali"], ["FX_IDC:USDRUB", "USD/RUB", "Dolar / Rus rublesi"], ["FX:USDPLN", "USD/PLN", "Dolar / Polonya zlotisi"], ["FX:USDHUF", "USD/HUF", "Dolar / Macar forinti"], ["FX:USDSEK", "USD/SEK", "Dolar / İsveç kronu"], ["FX:USDNOK", "USD/NOK", "Dolar / Norveç kronu"], ["FX_IDC:USDSGD", "USD/SGD", "Dolar / Singapur doları"], ["FX:USDHKD", "USD/HKD", "Dolar / Hong Kong doları"], ["FX_IDC:USDKRW", "USD/KRW", "Dolar / Güney Kore wonu"], ["FX_IDC:USDSAR", "USD/SAR", "Dolar / Suudi riyali"], ["FX_IDC:USDAED", "USD/AED", "Dolar / BAE dirhemi"]]], ["Emtia", [["BIST:XAUTRY", "Gram altın", "Gram altın / TL"], ["OANDA:XAUUSD", "XAU/USD", "Ons altın"], ["OANDA:XAGUSD", "XAG/USD", "Ons gümüş"], ["OANDA:XPTUSD", "XPT/USD", "Platin"], ["OANDA:XPDUSD", "XPD/USD", "Paladyum"], ["OANDA:XCUUSD", "Bakır", "Bakır (USD)"], ["OANDA:BCOUSD", "Brent", "Brent petrol"], ["OANDA:WTICOUSD", "WTI", "Ham petrol (WTI)"], ["OANDA:NATGASUSD", "Doğalgaz", "Doğalgaz (USD)"]]], ["Endeksler", [["CAPITALCOM:DXY", "DXY", "Dolar endeksi"], ["FOREXCOM:SPXUSD", "S&P 500", "ABD"], ["FOREXCOM:NSXUSD", "Nasdaq 100", "ABD"], ["CAPITALCOM:VIX", "VIX", "Korku endeksi (S&P 500 oynaklığı)"], ["OANDA:US30USD", "Dow Jones", "ABD"], ["OANDA:DE30EUR", "DAX", "Almanya"], ["OANDA:UK100GBP", "FTSE 100", "İngiltere"], ["OANDA:FR40EUR", "CAC 40", "Fransa"], ["OANDA:EU50EUR", "Euro Stoxx 50", "Avrupa"], ["OANDA:JP225USD", "Nikkei 225", "Japonya"], ["OANDA:HK33HKD", "Hang Seng", "Hong Kong"], ["OANDA:CN50USD", "China A50", "Çin"]]], ["Kripto", [["BINANCE:BTCUSDT", "BTC", "Bitcoin"], ["BINANCE:ETHUSDT", "ETH", "Ethereum"], ["BINANCE:SOLUSDT", "SOL", "Solana"], ["BINANCE:XRPUSDT", "XRP", "Ripple"]]]];
const GW_FX = GW_FXG.flatMap(g => g[1]);
// altın çeşitleri: has altın gram karşılığı (ağırlık × ayar); gram altın fiyatından hesaplanır, işçilik hariç
const GOLD_T = [['Gram altın (24 ayar)', 1, 'Gram fiyatı'], ['Has altın (gram)', 0.995], ['22 ayar bilezik (gram)', 0.916], ['18 ayar (gram)', 0.75], ['14 ayar (gram)', 0.585],
  ['Çeyrek altın', 1.754 * 0.916], ['Yarım altın', 3.508 * 0.916], ['Tam altın', 7.016 * 0.916], ['Cumhuriyet altını', 7.216 * 0.916], ['Ata altın', 7.216 * 0.916],
  ['Gremse altın', 2.5 * 7.016 * 0.916], ['İkibuçuk altın', 2.5 * 7.216 * 0.916], ['Beşli altın', 5 * 7.216 * 0.916], ['Ons altın (₺)', 31.1035, 'Ons fiyatı TL']];
const GW_MK = [['fav', 'Favoriler'], ['altin', 'Altın'], ['bist', 'BIST'], ['us', 'ABD'], ['etf', 'ETF'], ['fon', 'Fon'], ['forex', 'Forex'], ['kripto', 'Kripto']];
var gw = { mk: 'fav', home: null, t: 0 };
// favori anahtarından grafik sembolü
function gwSymOf(k) {
  const t = k[0], s = k.slice(2);
  if (t === 'b' || t === 'f') return 'BIST:' + s;
  if (t === 't') return 'FON:' + s;
  if (t === 'u') return s;
  if (t === 'c') return `BINANCE:${s}USDT`;
  const rev = Object.keys(CH_MAP).find(x => CH_MAP[x] === k); if (rev) return rev;
  return FX_TVS[s] || (FX_TV[s] || 'FX_IDC:') + s;
}
// listedeki mini grafik: BIST ve ABD için veri dosyasındaki son kapanışlar, kripto için Binance günlük mumları (son 14 gün)
var gwSpC = new Map(), gwSpQ = new Set(), gwSpBusy = 0;
function gwSpark(k, live) {
  if (!k) return '';
  const t = k.slice(0, 1), s = k.slice(2);
  let a = null;
  if (t === 'b' || t === 'f') a = mkt.bist && mkt.bist.sp && mkt.bist.sp[s];
  else if (t === 'u') { if (!mkt.spark) loadSpark().then(() => gwList()); a = mkt.spark && mkt.spark[s]; }
  else if (t === 'c') { a = gwSpC.get(s); if (a === undefined && !gwSpQ.has(s)) { gwSpQ.add(s); gwSpPump(); } }
  return a && a.length > 1 ? `<span class="gw-sp">${sparkSvg(a, live)}</span>` : '<span class="gw-sp"></span>';
}
function gwSpPump() {
  while (gwSpBusy < 3 && gwSpQ.size) {
    const s = gwSpQ.values().next().value; gwSpQ.delete(s); gwSpBusy++;
    binance(`/api/v3/klines?symbol=${s}USDT&interval=1d&limit=14`).then(k => { gwSpC.set(s, Array.isArray(k) ? k.map(r => +r[4]) : null); }, () => gwSpC.set(s, null))
      .then(() => { gwSpBusy--; if (!gwSpQ.size) gwList(); gwSpPump(); });
  }
}
function gwRow(sym, k, name, sub, px) {
  let x = null; try { x = px || (k ? favInfo(k) : null); } catch { x = null; }
  const on = k && favs.includes(k), cur = !px && gwCur() === sym;
  const p = x && x.p != null ? (x.cur === '$' ? '$' : '') + fmtPx(x.p) + (x.cur === '₺' ? ' ₺' : '') : '';
  const c = x && x.c != null ? `<span class="chg ${x.c >= 0 ? 'up' : 'down'}">${fmtPct(x.c)}</span>` : '';
  const ic = x && x.icon ? x.icon : `<span class="gw-ic">${esc(String(name).slice(0, 3))}</span>`;
  return `<li data-sym="${esc(sym)}" class="${cur ? 'on' : ''}" tabindex="0">${ic}<span class="gw-n"><b>${esc(name)}</b><small>${esc(sub || (x && x.n) || '')}</small></span>${gwSpark(k, x && x.p)}<span class="gw-p">${p}${c}</span>${k ? `<button type="button" class="gw-st${on ? ' on' : ''}" data-gk="${esc(k)}" aria-label="${on ? 'Favorilerden çıkar' : 'Favorilere ekle'}" title="${on ? 'Favorilerden çıkar' : 'Favorilere ekle'}">${on ? '★' : '☆'}</button>` : ''}</li>`;
}
function gwItems(mk) {
  const L = [];
  if (mk === 'fav') for (const k of favs) { let x = null; try { x = favInfo(k); } catch { /* yok */ } L.push([gwSymOf(k), k, x ? x.s : k.slice(2), x ? (x.n && x.n !== x.s ? x.n : x.g) : '']);
  } else if (mk === 'bist') {
    const B = mkt.brows || [];
    B.filter(x => x.t === 'X' && ['XU100', 'XU030', 'XBANK', 'XUSIN'].includes(x.s)).forEach(x => L.push(['BIST:' + x.s, favKey(x), x.s, cleanCo(x.n)]));
    B.filter(x => x.t === 'H').sort((a, b) => (b.tv || 0) - (a.tv || 0)).forEach(x => L.push(['BIST:' + x.s, favKey(x), x.s, cleanCo(x.n)]));
    B.filter(x => x.t === 'X' && !['XU100', 'XU030', 'XBANK', 'XUSIN'].includes(x.s)).sort((a, b) => a.s.localeCompare(b.s)).forEach(x => L.push(['BIST:' + x.s, favKey(x), x.s, cleanCo(x.n)]));
  } else if (mk === 'us' || mk === 'etf') {
    const ty = mk === 'us' ? 'H' : 'E';
    (mkt.rows || []).filter(x => x.t === ty).sort((a, b) => ty === 'H' ? (b.cap || 0) - (a.cap || 0) : (b.aum || 0) - (a.aum || 0)).forEach(x => L.push([x.s, 'u:' + x.s, x.s, cleanCo(x.n)]));
  } else if (mk === 'fon') {
    if (tf && tf.j) { const S = tf.sum || {}; tf.j.f.filter(r => r[6] !== 'E' && S[r[0]] && S[r[0]][2] != null).sort((a, b) => (S[b[0]][1] || 0) - (S[a[0]][1] || 0)).forEach(r => L.push(['FON:' + r[0], 't:' + r[0], r[0], r[1].replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').slice(0, 48)])); }
    else tfInit().then(() => gwList()).catch(() => {});
  } else if (mk === 'altin') {
    const f = mkt.bist && mkt.bist.fx && mkt.bist.fx.XAUTRYG;
    if (f) { L.push(['#', 'Gram altından hesaplanır, işçilik hariç']); GOLD_T.forEach(([n, w, sub], i) => L.push(['BIST:XAUTRY', i ? null : 'x:XAUTRYG', n, sub || 'Tahmini değer', { p: f[0] * w, c: f[1], cur: '₺', icon: '<span class="gw-ic gw-au">Au</span>' }])); }
    else if (typeof loadBist === 'function') loadBist().then(() => gwList()).catch(() => {});
  } else if (mk === 'forex') GW_FXG.forEach(([g, G]) => { L.push(['#', g]); G.forEach(([sym, n, sub]) => L.push([sym, chKey(sym), n, sub])); });
  else if (mk === 'kripto') Object.keys(prices).filter(s => !STABLES.has(s)).sort((a, b) => rankOf(a) - rankOf(b)).forEach(s => L.push([`BINANCE:${s}USDT`, 'c:' + s, s, coinName(s)]));
  gwItems.n = L.length;
  return L;
}
function gwList() {
  const box = $('#gwList'); if (!box || $('#gw').hidden) return;
  const q = $('#gwQ').value.trim();
  $('#gwMk').innerHTML = GW_MK.map(([k, l]) => `<button type="button" data-m="${k}" class="${k === gw.mk && !q ? 'on' : ''}" role="tab">${l}</button>`).join('');
  let h = '';
  if (q) {
    const qq = q.toLocaleUpperCase('tr').replace(/\s+/g, '');
    const fx = GW_FX.filter(([sym, n, sub]) => n.replace(/[\s/]/g, '').includes(qq.replace('/', '')) || sub.toLocaleUpperCase('tr').includes(q.toLocaleUpperCase('tr'))).map(([sym, n, sub]) => gwRow(sym, chKey(sym), n, sub + ' · Forex'));
    const r = chSugFind(q, 30).map(c => gwRow(c[1], chKey(c[1]), c[2], `${c[3]} · ${c[4]}`));
    h = fx.concat(r).join('') || `<li class="gw-none">${(mkt.brows || []).length ? 'Bulunamadı.' : 'Liste yükleniyor…'}</li>`;
  } else {
    const L0 = gwItems(gw.mk), L = L0.slice(0, gw.lim || 150);
    h = L.map(x => x[0] === '#' ? `<li class="gw-gh">${esc(x[1])}</li>` : gwRow(...x)).join('') || `<li class="gw-none">${gw.mk === 'fav' ? 'Favori listeniz boş. Aramadan ya da listelerden ☆ ile ekleyin.' : 'Liste yükleniyor…'}</li>`;
  }
  const st = box.scrollTop; box.innerHTML = `<ul>${h}</ul>`; box.scrollTop = st;
  gw.more = !q && gwItems.n > (gw.lim || 150);
}
function gwHead() {
  const cs = gwCur(), k = chKey(cs); let x = null; try { x = k ? favInfo(k) : null; } catch { x = null; }
  const fx = GW_FX.find(f => f[0] === cs);
  const nm = fx ? fx[1] : x ? x.s : String(cs || '').replace(/^[A-Z_]+:/, '');
  $('#gwSym').innerHTML = `<b>${esc(nm)}<svg class="gw-symq" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></b>${x && x.n && x.n !== nm ? `<small>${esc(x.n)}</small>` : fx ? `<small>${esc(fx[2])}</small>` : ''}`;
  $('#gwAct').innerHTML = k ? `<button type="button" class="gw-st big${favs.includes(k) ? ' on' : ''}" data-gk="${esc(k)}" title="Favoriler">${favs.includes(k) ? '★<em> Favorilerde</em>' : '☆<em> Favorilere ekle</em>'}</button><button type="button" class="gw-al" data-chalm="${esc(k)}" title="Fiyat alarmı kur">🔔 Alarm</button>` : '';
}
/* sembol arama penceresi: üstteki sembol adına basınca ya da grafik ekranında harf yazınca açılır */
const GW_SC = [['all', 'Tümü'], ['bh', 'BIST hisse'], ['ix', 'Endeks'], ['us', 'ABD hisse'], ['etf', 'ETF'], ['fon', 'Fon'], ['fx', 'Döviz'], ['em', 'Emtia'], ['cr', 'Kripto']];
const GW_IX = [['FOREXCOM:SPXUSD', 'S&P 500', 'ABD'], ['FOREXCOM:NSXUSD', 'Nasdaq 100', 'ABD'], ['FOREXCOM:DJI', 'Dow Jones', 'ABD'], ['OANDA:UK100GBP', 'FTSE 100', 'İngiltere'], ['OANDA:EU50EUR', 'Euro Stoxx 50', 'Avrupa'], ['OANDA:JP225USD', 'Nikkei 225', 'Japonya'], ['OANDA:HK33HKD', 'Hang Seng', 'Hong Kong'], ['OANDA:AU200AUD', 'ASX 200', 'Avustralya']];
const GW_EM = [['OANDA:XAUUSD', 'Altın', 'ons / dolar'], ['BIST:XAUTRY', 'Gram altın', 'TL'], ['OANDA:XAGUSD', 'Gümüş', 'ons / dolar'], ['OANDA:BCOUSD', 'Brent petrol', 'varil / dolar'], ['OANDA:WTICOUSD', 'WTI petrol', 'varil / dolar'], ['OANDA:XCUUSD', 'Bakır', 'dolar'], ['OANDA:NATGASUSD', 'Doğal gaz', 'dolar'], ['OANDA:WHEATUSD', 'Buğday', 'dolar'], ['PEPPERSTONE:COFFEE', 'Kahve', 'dolar']];
var gss = { c: 'all', i: 0, L: [] };
function gssFind(q0, c) {
  const q = q0.trim().toLocaleUpperCase('tr').replace(/^(BIST|NASDAQ|NYSE|AMEX|BINANCE):/, ''), qs = q.replace(/[\s/]/g, '');
  const sc = (s, n) => { if (!q) return 1; s = String(s).toLocaleUpperCase('tr'); const sn = s.replace(/[\s/]/g, ''); return sn === qs ? 10 : sn.startsWith(qs) ? 6 - Math.min(3, sn.length - qs.length) * 0.5 : sn.includes(qs) ? 2 : String(n || '').toLocaleUpperCase('tr').includes(q) ? 1 : 0; };
  const R = [], add = (r, sym, s, n, ty, ex, w) => { if (r) R.push([r + (w || 0), sym, s, n, ty, ex]); };
  const on = k => c === 'all' || c === k, lim = 1e9;
  const B = (typeof mkt !== 'undefined' && mkt.brows) || [], U = (typeof mkt !== 'undefined' && mkt.rows) || [];
  if (on('bh')) B.filter(x => x.t === 'H').sort((a, b) => (b.tv || 0) - (a.tv || 0)).slice(0, q ? 1e9 : lim).forEach(x => add(sc(x.s, x.n), 'BIST:' + x.s, x.s, cleanCo(x.n), 'Hisse', 'BIST', 0.3 + Math.min(1, (x.tv || 0) / 1e10)));
  if (on('ix')) { B.filter(x => x.t === 'X').forEach(x => add(sc(x.s, x.n), 'BIST:' + x.s, x.s, cleanCo(x.n), 'Endeks', 'BIST', ['XU100', 'XU030', 'XBANK'].includes(x.s) ? 0.9 : 0)); GW_IX.forEach(([sym, n, ex]) => add(sc(n, sym), sym, n, ex + ' endeksi', 'Endeks', ex, 0.8)); }
  if (on('us')) U.filter(x => x.t === 'H').sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, q ? 1e9 : lim).forEach(x => add(sc(x.s, x.n), x.s, x.s, cleanCo(x.n), 'Hisse', x.ex || 'ABD', Math.min(1, (x.cap || 0) / 1e6)));
  if (on('etf')) U.filter(x => x.t === 'E').sort((a, b) => (b.aum || 0) - (a.aum || 0)).slice(0, q ? 1e9 : lim).forEach(x => add(sc(x.s, x.n), x.s, x.s, cleanCo(x.n), 'ETF', x.ex || 'ABD', Math.min(1, (x.aum || 0) / 1e11)));
  if (on('fon') && tf && tf.j) { const S = tf.sum || {}; tf.j.f.slice().sort((a, b) => ((S[b[0]] || [])[1] || 0) - ((S[a[0]] || [])[1] || 0)).slice(0, q ? 1e9 : lim).forEach(r => add(sc(r[0], r[1]), 'FON:' + r[0], r[0], r[1].replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').slice(0, 60), r[6] === 'E' ? 'BES fonu' : 'Fon', 'TEFAS', -0.2)); }
  if (on('fx')) GW_FX.forEach(([sym, n, sub]) => add(sc(n, sub), sym, n, sub, 'Döviz', 'Forex', 0.5));
  if (on('em')) GW_EM.forEach(([sym, n, sub]) => add(sc(n, sym), sym, n, sub, 'Emtia', sym.split(':')[0], 0.5));
  if (on('cr')) Object.keys(prices).filter(s => !STABLES.has(s)).sort((a, b) => rankOf(a) - rankOf(b)).slice(0, q ? 1e9 : lim).forEach(s => add(sc(s, coinName(s)), `BINANCE:${s}USDT`, s, coinName(s), 'Kripto', 'Binance', rankOf(s) <= 50 ? 0.8 : 0));
  if (q) R.sort((a, b) => b[0] - a[0]);
  const seen = new Set(); return R.filter(r => !seen.has(r[1]) && seen.add(r[1]));
}
function gssRender() {
  const q = $('#gssQ').value;
  $('#gssC').innerHTML = GW_SC.map(([k, l]) => `<button type="button" data-c="${k}" class="${k === gss.c ? 'on' : ''}">${l}</button>`).join('');
  gss.L = gssFind(q, gss.c); gss.i = Math.min(gss.i, Math.max(0, gss.L.length - 1));
  const wait = !(mkt.brows || []).length;
  gss.shown = 0; $('#gssL').innerHTML = ''; $('#gssN').textContent = gss.L.length ? `${gss.L.length.toLocaleString('tr-TR')} sembol` : '';
  if (!gss.L.length) { $('#gssL').innerHTML = `<li class="gss-none">${wait ? 'Liste yükleniyor…' : 'Bulunamadı. Farklı yazmayı ya da “Tümü”nü deneyin.'}</li>`; return; }
  gssMore();
}
function gssMore() {
  const a = gss.shown, b = Math.min(gss.L.length, a + 150); if (a >= b) return;
  $('#gssL').insertAdjacentHTML('beforeend', gss.L.slice(a, b).map((r, j) => { const i = a + j;
    let x = null; try { const k = chKey(r[1]); x = k ? favInfo(k) : null; } catch { x = null; }
    const p = x && x.p != null ? (x.cur === '$' ? '$' : '') + fmtPx(x.p) + (x.cur === '₺' ? ' ₺' : '') : '', c = x && x.c != null ? `<span class="chg ${x.c >= 0 ? 'up' : 'down'}">${fmtPct(x.c)}</span>` : '';
    return `<li data-sym="${esc(r[1])}" class="${i === gss.i ? 'on' : ''}" role="option"><b>${esc(r[2])}</b><span class="gss-n">${esc(r[3])}</span><span class="gss-p">${p} ${c}</span><span class="gss-t">${esc(r[4])}</span><small>${esc(r[5])}</small></li>`;
  }).join('')); gss.shown = b;
}
function gssOpen(ch) {
  const m = $('#gss'); if (!m) return;
  m.hidden = false; const i = $('#gssQ'); i.value = ch || ''; gss.i = 0; gssRender(); i.focus();
}
function gssClose() { const m = $('#gss'); if (m) m.hidden = true; }
function gssPick(sym) { gssClose(); if (sym) gwGo(sym); }
(function () {
  const m = $('#gss'); if (!m) return;
  $('#gssQ').addEventListener('input', () => { gss.i = 0; gssRender(); $('#gssL').scrollTop = 0; });
  $('#gssQ').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); gss.i = Math.max(0, Math.min(gss.L.length - 1, gss.i + (e.key === 'ArrowDown' ? 1 : -1))); if (gss.i >= gss.shown - 1) gssMore(); $$('#gssL li').forEach((li, j) => li.classList.toggle('on', j === gss.i)); const li = $$('#gssL li')[gss.i]; if (li) li.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = gss.L[gss.i]; if (r) gssPick(r[1]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gssClose(); }
  });
  $('#gssL').addEventListener('scroll', e => { const el = e.target; if (el.scrollTop + el.clientHeight > el.scrollHeight - 400) gssMore(); });
  $('#gssC').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; gss.c = b.dataset.c; gss.i = 0; gssRender(); $('#gssL').scrollTop = 0; $('#gssQ').focus(); });
  $('#gssL').addEventListener('click', e => { const li = e.target.closest('li[data-sym]'); if (li) gssPick(li.dataset.sym); });
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-gssx]')) gssClose(); });
  $('#gwSym').addEventListener('click', () => gssOpen());
  $('#gwSym').setAttribute('role', 'button'); $('#gwSym').tabIndex = 0; $('#gwSym').title = 'Sembol ara';
  // grafik ekranı açıkken harf ya da rakam yazınca arama penceresi o harfle açılır
  document.addEventListener('keydown', e => {
    if ($('#gw').hidden || !m.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') || (document.activeElement || {}).isContentEditable) return;
    if (e.key.length === 1 && /[0-9A-Za-zÇĞİÖŞÜçğıöşü]/.test(e.key)) { e.preventDefault(); gssOpen(e.key); }
    else if (e.key === '/') { e.preventDefault(); gssOpen(); }
  });
  setInterval(() => { if (m.hidden || $('#gssL').scrollTop > 0) return; if (gssFind($('#gssQ').value, gss.c).length !== (gss.L || []).length) gssRender(); }, 3000);
})();
function gwGo(sym) { gwShow(gw.act, sym); if (!gw.act) $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s === sym)); gwHead(); gwList(); if (innerWidth <= 860) $('#gw').classList.remove('side-on'); }
function gwOpen(sym) {
  const g = $('#gw'), c = $('#tvChart'); if (!g || !c) return;
  if (g.hidden) {
    gw.home = c.parentElement; gw.next = c.nextSibling;
    gw.thm = document.documentElement.dataset.theme || '';
    g.hidden = false; document.body.classList.add('noscroll'); gwBuild(c); gwStat();
    try { if (localStorage.getItem('pvx.gwInfo') === '0') g.classList.add('info-off'); } catch {}
    bvStart(); loadBist().then(gwList); usReady.then(gwList); tfInit().then(gwList).catch(() => {});
    gw.t = setInterval(() => { if (!$('#gw').hidden && !$('#gwQ').matches(':focus')) gwList(); }, 5000);
    if (innerWidth > 860) g.classList.add('side-on');
    if (location.hash !== '#grafik') history.replaceState(null, '', '#grafik');
  }
  gw.act = 0; gwGo(sym || chSym || 'BIST:XU100');
}
/* ---- grafik ekranı sol paneli: sembol özeti, teknik görünüm, istatistikler ve ilgili haberler ---- */
var gwi = { tab: 'o', sig: '', t: 0 };
function gwiData() {
  const el = gwEl(gw.act || 0), L = el && el._lw, B = L && L.bars;
  if (!B || B.length < 3) return null;
  const c = B.map(b => b.close != null ? b.close : b.value).filter(v => v != null), n = c.length;
  const last = B[B.length - 1], prev = c[n - 2], p = c[n - 1];
  const sma = k => n >= k ? c.slice(-k).reduce((a, b) => a + b, 0) / k : null;
  let g = 0, d = 0; for (let i = Math.max(1, n - 14); i < n; i++) { const x = c[i] - c[i - 1]; if (x > 0) g += x; else d -= x; }
  const rsi = d === 0 ? (g ? 100 : 50) : 100 - 100 / (1 + g / d);
  const hs = B.slice(-20).map(b => b.high != null ? b.high : b.close), ls = B.slice(-20).map(b => b.low != null ? b.low : b.close);
  const hh = Math.max(...hs.filter(v => v != null)), ll = Math.min(...ls.filter(v => v != null));
  const vol = B.slice(-20).map(b => b.volume).filter(v => v != null), av = vol.length ? vol.reduce((a, b) => a + b, 0) / vol.length : null;
  const ret = k => n > k ? (p / c[n - 1 - k] - 1) * 100 : null;
  return { B, last, p, prev, ch: prev ? (p / prev - 1) * 100 : null, s20: sma(20), s50: sma(50), s200: sma(200), rsi, hh, ll, av, ret, n, hi: Math.max(...B.slice(-250).map(b => b.high != null ? b.high : b.close).filter(v => v != null)), lo: Math.min(...B.slice(-250).map(b => b.low != null ? b.low : b.close).filter(v => v != null)) };
}
function gwiView(D) {
  let sc = 0; const why = [];
  if (D.s20 != null) { const u = D.p > D.s20; sc += u ? 1 : -1; why.push(`20 dönemlik ortalamanın ${u ? 'üstünde' : 'altında'}`); }
  if (D.s50 != null) { const u = D.p > D.s50; sc += u ? 1 : -1; why.push(`50'liğin ${u ? 'üstünde' : 'altında'}`); }
  if (D.s20 != null && D.s50 != null) sc += D.s20 > D.s50 ? 1 : -1;
  if (D.rsi >= 70) why.push(`RSI ${F[0].format(D.rsi)} (aşırı alım)`); else if (D.rsi <= 30) why.push(`RSI ${F[0].format(D.rsi)} (aşırı satım)`); else { sc += D.rsi >= 55 ? 1 : D.rsi <= 45 ? -1 : 0; why.push(`RSI ${F[0].format(D.rsi)}`); }
  const k = sc >= 2 ? 'pos' : sc <= -2 ? 'neg' : 'neu';
  const lvl = k === 'pos' ? `Fiyat ${fmtPx(D.hh)} üzerinde kalıcı olursa yükseliş ivmesi güçlenebilir.` : k === 'neg' ? `Fiyat ${fmtPx(D.ll)} altına inerse düşüş derinleşebilir.` : `${fmtPx(D.ll)} – ${fmtPx(D.hh)} aralığının dışına çıkış yönü belirleyebilir.`;
  return { k, t: k === 'pos' ? 'Pozitif görünüm' : k === 'neg' ? 'Negatif görünüm' : 'Nötr görünüm', why: 'Fiyat ' + why.join(', ') + '.', lvl };
}
function gwiNews(nm, code) {
  const j = nws && nws.j; if (!j) return '<p class="note">Haberler yükleniyor…</p>';
  const lc = v => String(v || '').toLocaleLowerCase('tr-TR');
  const keys = [code, (nm || '').split(/\s+/)[0]].map(lc).filter(k => k && k.length >= 3);
  let L = j.items.filter(x => keys.some(k => lc(x.h).includes(k)));
  const own = L.length; if (L.length < 6) { const have = new Set(L.map(x => x.u)); L = L.concat(j.items.filter(x => !have.has(x.u)).slice(0, 12 - L.length)); }
  return (own ? '' : '<p class="note">Bu sembolle ilgili yeni haber yok; son piyasa haberleri:</p>') + `<ul class="gwi-nw">${L.slice(0, 12).map(x => `<li><a href="${esc(x.u)}" target="_blank" rel="noopener"><small>${esc(agoTr(x.d))} · ${esc(x.s || '')}</small><b>${esc(x.h)}</b></a></li>`).join('')}</ul>`;
}
function gwiRender(force) {
  const box = $('#gwInfo'); if (!box || $('#gw').hidden || box.offsetParent === null) return;
  const cs = gwCur(), k = chKey(cs); let x = null; try { x = k ? favInfo(k) : null; } catch { x = null; }
  const fx = GW_FX.find(f => f[0] === cs), code = fx ? fx[1] : x ? x.s : String(cs || '').replace(/^[A-Z_]+:/, '');
  const nm = fx ? fx[2] : x && x.n ? x.n : '';
  const D = gwiData(), sig = [cs, gwi.tab, D && D.n, D && D.p, nws && nws.j && nws.j.items.length].join('|');
  if (!force && sig === gwi.sig) return; gwi.sig = sig;
  const cur = x && x.cur === '₺' ? ' ₺' : x && x.cur === '$' ? ' $' : '';
  $('#gwiH').innerHTML = `<b>${esc(code)}</b>${nm ? `<small>${esc(nm)}</small>` : ''}${D ? `<div class="gwi-px"><span>${esc(fmtPx(D.p))}${cur}</span>${D.ch != null ? pctSpan(D.ch) : ''}</div>` : ''}`;
  if (gwi.tab === 'n') { $('#gwiB').innerHTML = gwiNews(nm, code); return; }
  if (!D) { $('#gwiB').innerHTML = '<p class="note">Grafik verisi yükleniyor…</p>'; return; }
  const V = gwiView(D), r = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`, px = v => v == null || !isFinite(v) ? '—' : esc(fmtPx(v)), pc = v => v == null ? '—' : pctSpan(v);
  const lb = D.last;
  $('#gwiB').innerHTML = `<div class="gwi-v ${V.k}"><b>${V.t} <i>${V.k === 'pos' ? '▲' : V.k === 'neg' ? '▼' : '◆'}</i></b><p>${esc(V.lvl)}</p><small>${esc(V.why)} Seçili periyoda göre hesaplanır; yatırım tavsiyesi değildir.</small></div>
    <h4>İstatistikler</h4><div class="gwi-st">
    ${r('Açılış', px(lb.open))}${r('En yüksek', px(lb.high))}${r('En düşük', px(lb.low))}${r('Önceki kapanış', px(D.prev))}
    ${lb.volume != null ? r('Hacim', esc(fmtBig(lb.volume))) : ''}${D.av != null ? r('Ort. hacim (20)', esc(fmtBig(D.av))) : ''}
    ${r('20 dönem en yüksek', px(D.hh))}${r('20 dönem en düşük', px(D.ll))}${r('Son 250 dönem en yüksek', px(D.hi))}${r('Son 250 dönem en düşük', px(D.lo))}
    ${r('Ortalama 20 / 50', px(D.s20) + ' / ' + px(D.s50))}${D.s200 != null ? r('Ortalama 200', px(D.s200)) : ''}${r('RSI (14)', F[0].format(D.rsi))}</div>
    <h4>Getiriler</h4><div class="gwi-st">${r('Son 5 dönem', pc(D.ret(5)))}${r('Son 20 dönem', pc(D.ret(20)))}${r('Son 60 dönem', pc(D.ret(60)))}${r('Son 250 dönem', pc(D.ret(250)))}</div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('#gwInfo [data-gi]'); if (t) { gwi.tab = t.dataset.gi; $$('#gwInfo [data-gi]').forEach(b => b.classList.toggle('on', b === t)); gwiRender(true); return; }
  if (e.target.closest('#gwIb')) { const off = $('#gw').classList.toggle('info-off'); $('#gwIb').setAttribute('aria-pressed', !off); try { localStorage.setItem('pvx.gwInfo', off ? '0' : '1'); } catch {} gwiRender(true); }
});
setInterval(() => gwiRender(), 1500);
/* ---- Al/Sat: site emir iletmez; sembolün ilgili aracı kurum ya da borsa sayfasını yeni sekmede açar ---- */
function gwTrade() {
  const cs = String(gwCur() || ''), code = cs.replace(/^[A-Z_]+:/, '');
  const cr = /^(BINANCE|OKX|BYBIT|COINBASE|BITSTAMP|CRYPTO)/.test(cs) || /USDT$/.test(code);
  const base = code.replace(/USDT$|USD$/, '');
  let L;
  if (cr) L = [['OKX', `https://www.okx.com/tr/trade-spot/${base.toLowerCase()}-usdt`], ['Binance', `https://www.binance.com/tr/trade/${base}_USDT`], ['Bybit', `https://www.bybit.com/tr-TR/trade/spot/${base}/USDT`]];
  else if (/^BIST:/.test(cs)) L = [['Midas', 'https://www.getmidas.com/'], ['İş Yatırım', 'https://www.isyatirim.com.tr/'], ['Garanti BBVA Yatırım', 'https://www.garantibbvayatirim.com.tr/'], ['Yapı Kredi Yatırım', 'https://www.ykyatirim.com.tr/']];
  else L = [['Midas (ABD hisseleri)', 'https://www.getmidas.com/'], ['İş Yatırım', 'https://www.isyatirim.com.tr/'], ['Garanti BBVA Yatırım', 'https://www.garantibbvayatirim.com.tr/']];
  $('#gwTrM').innerHTML = `<b>${esc(cr ? base : code)} al / sat</b><ul class="gw-trl">${L.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener nofollow">${esc(n)}<span>↗</span></a></li>`).join('')}</ul><p class="note">Sinanla Finans emir iletmez. Bağlantı ${cr ? 'borsanın bu coin sayfasını' : 'kurumun sitesini'} yeni sekmede açar; işlemi kendi hesabınızdan yaparsınız. Reklam değildir, yatırım tavsiyesi değildir.</p>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('#gwTrB'), m = $('#gwTrM'); if (!m) return;
  if (b) { const open = m.hidden; if (open) gwTrade(); m.hidden = !open; b.setAttribute('aria-expanded', open); return; }
  if (!e.target.closest('#gwTrM')) { m.hidden = true; const t = $('#gwTrB'); if (t) t.setAttribute('aria-expanded', 'false'); }
});
// alt durum çubuğu: piyasaların açık/kapalı durumu ve saat
function gwStat() {
  const el = $('#gwStat'); if (!el) return;
  const at = tz => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()), g = k => (p.find(x => x.type === k) || {}).value; return { wd: g('weekday'), m: +g('hour') * 60 + +g('minute') }; };
  const open = (tz, a, b) => { const x = at(tz); return !/Sat|Sun/.test(x.wd) && x.m >= a && x.m < b; };
  const dot = (on, t) => `<span class="gws-m${on ? ' on' : ''}"><i></i>${t} ${on ? 'açık' : 'kapalı'}</span>`;
  const tick = () => {
    if ($('#gw').hidden) return;
    el.innerHTML = `<div>${dot(open('Europe/Istanbul', 600, 1090), 'Borsa İstanbul')}<span class="dly">15 dk gecikmeli</span>${dot(open('America/New_York', 570, 960), 'ABD borsaları')}<span class="gws-m on"><i></i>Kripto 7/24</span></div>
      <div><span class="gws-src">Veriler gecikmeli olabilir</span><span class="gws-clk">${new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })} UTC+3</span></div>`;
  };
  clearInterval(gw.st); tick(); gw.st = setInterval(tick, 1000);
}
function gwClose() {
  const g = $('#gw'), c = $('#tvChart'); if (!g || g.hidden) return;
  g.hidden = true; document.body.classList.remove('noscroll'); clearInterval(gw.t); clearInterval(gw.st);
  if (gw.thm != null) { if (gw.thm) document.documentElement.dataset.theme = gw.thm; else delete document.documentElement.dataset.theme; gw.thm = null; }
  gwTear();
  if (gw.home) gw.home.insertBefore(c, gw.next && gw.next.parentNode === gw.home ? gw.next : null);
  chart(chSym);
  if (location.hash === '#grafik') history.replaceState(null, '', location.pathname + location.search);
}
/* çoklu grafik: ekran düzeni (1, 2, 3, 4 grafik) ve kayıtlı düzenler */
const GW_GRIDS = [['1', 1, 'Tek grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/>'], ['2v', 2, 'Yan yana iki grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>'], ['2h', 2, 'Alt alta iki grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>'], ['3', 3, 'Üç grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M13 4v16M13 12h8"/>'], ['4', 4, 'Dört grafik', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 12h18"/>']];
const GW_DEF = ['BIST:XU100', 'FOREXCOM:SPXUSD', 'BINANCE:BTCUSDT', 'FX:EURUSD', 'OANDA:XAUUSD'];
var lwPre = {};
if (!store.get('pvx.lwV2', 0)) { store.set('pvx.lwIv', 'G'); store.set('pvx.lwRng', '1Y'); store.set('pvx.lwV2', 1); }
if (!store.get('pvx.lwV3', 0)) { if (store.get('pvx.lwRng', '6A') === '1Y') store.set('pvx.lwRng', '6A'); store.set('pvx.lwV3', 1); }
gw.grid = store.get('pvx.gwGrid', '1'); gw.panes = store.get('pvx.gwPanes', []); gw.act = 0;
const gwCur = () => gw.act ? gw.panes[gw.act] : chSym;
const gwN = () => (GW_GRIDS.find(g => g[0] === gw.grid) || GW_GRIDS[0])[1];
const gwEl = i => i ? document.getElementById('gwP' + i) : document.getElementById('tvChart');
function gwName(sym) {
  const fx = GW_FX.find(f => f[0] === sym); if (fx) return fx[1];
  const k = chKey(sym); let x = null; try { x = k ? favInfo(k) : null; } catch { x = null; }
  return x && x.s ? x.s : String(sym || '').replace(/^[A-Z_]+:/, '').replace(/USDT$/, '');
}
function gwTvCfg(sym) {
  return { autosize: true, symbol: sym, interval: 'D', timezone: 'Europe/Istanbul', theme: THM(), style: '1', locale: 'tr', allow_symbol_change: true, hide_side_toolbar: false, hide_top_toolbar: false, withdateranges: true, save_image: true, calendar: false, hide_volume: false, support_host: 'https://www.tradingview.com' };
}
function gwShow(i, sym) {
  gw.panes[i] = sym;
  if (!i) chart(sym);
  else {
    const el = gwEl(i); if (!el) return;
    el._bcTok = (el._bcTok || 0) + 1; lwKill(el); el._bc = null; el._lwSt = null; el.innerHTML = ''; delete el.dataset.tvOn;
    if (/^BIST:/.test(sym)) bcShow(el.id, sym.slice(5), { cmp: [], list: BC_CMP });
    else if (/^FON:/.test(sym)) { const tk = el._bcTok; tfInit().catch(() => null).then(() => loadLW()).then(ok => { if (ok && el._bcTok === tk) lwShow(el, sym, { cmp: [], list: ['TUFE', 'XU100', 'USDTRY', 'XAUTRY'], fund: 1 }); }); }
    else chartInto(el.id, sym, () => gwTvCfg(sym), () => gw.panes[i] === sym);
  }
  const h = document.querySelector(`.gw-pane[data-i="${i}"] .gw-ph b`); if (h) h.textContent = gwName(sym);
  store.set('pvx.gwPanes', gw.panes.slice(0, 4));
}
function gwActive(i) {
  gw.act = i; $$('.gw-pane').forEach(p => p.classList.toggle('act', +p.dataset.i === i));
  gwHead(); gwList();
}
// ekran düzenini kur: ilk bölmede sayfanın ana grafiği (#tvChart) durur, diğerleri ayrı grafiklerdir
function gwBuild(c, keep) {
  const box = $('#gwChart'), n = gwN();
  c = c || gwEl(0);
  for (let i = 1; i < 4; i++) { const el = gwEl(i); if (el) { lwKill(el); el.innerHTML = ''; } }
  box.className = 'gw-chart g' + gw.grid;
  box.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div'); p.className = 'gw-pane' + (i === gw.act ? ' act' : ''); p.dataset.i = i;
    p.innerHTML = n > 1 ? `<button type="button" class="gw-ph" title="Bu grafiği seçin; listeden seçtiğiniz sembol burada açılır"><span class="gw-pn">${i + 1}</span><b></b><small>seçili</small></button>` : '';
    if (i === 0) p.appendChild(c); else { const d = document.createElement('div'); d.className = 'tv-chart gw-pc'; d.id = 'gwP' + i; p.appendChild(d); }
    box.appendChild(p);
  }
  if (gw.act >= n) gw.act = 0;
  $$('.gw-pane').forEach(p => p.classList.toggle('act', +p.dataset.i === gw.act));
  const h0 = document.querySelector('.gw-pane[data-i="0"] .gw-ph b'); if (h0) h0.textContent = gwName(chSym);
  for (let i = 1; i < n; i++) {
    let s = keep && keep[i] || gw.panes[i];
    if (!s) s = GW_DEF.find(x => x !== chSym && !gw.panes.slice(0, n).includes(x)) || GW_DEF[i];
    gwShow(i, s);
  }
  if (keep && keep[0]) gwShow(0, keep[0]);
  else if (c.parentElement && gw.home) chart(chSym); // taşınan TradingView çerçevesi yeniden yüklenir
  gw.panes[0] = chSym;
  $$('#gwGrids [data-g]').forEach(b => b.classList.toggle('on', b.dataset.g === gw.grid));
}
function gwTear() { for (let i = 1; i < 4; i++) { const el = gwEl(i); if (el) { lwKill(el); el.innerHTML = ''; el.remove(); } } gw.act = 0; }
// ---- kayıtlı düzenler ----
const gwLays = () => store.get('pvx.layouts', []);
function gwPaneState(i) {
  const el = gwEl(i), sym = i ? gw.panes[i] : chSym; if (!el) return { s: sym };
  const box = el._bc ? el : el.querySelector('.fch-lw'), st = box && box._bc;
  if (!st || !st.lw) return { s: sym };
  return { s: sym, iv: st.iv, rng: st.rng, mode: st.mode, ind: (st.ind || []).slice(), cur: st.cur, d: box._dw ? box._dw.list.slice(-80) : [] };
}
function gwLayRender() {
  const L = gwLays();
  $('#gwLays').innerHTML = L.length ? L.map((l, i) => `<li><button type="button" class="gw-lo" data-lo="${i}"><b>${esc(l.n)}</b><small>${esc(l.p.map(p => gwName(p.s)).join(', '))} · ${esc(new Date(l.t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }))}</small></button><button type="button" class="gw-ld" data-ld="${i}" aria-label="${esc(l.n)} düzenini sil" title="Sil">×</button></li>`).join('')
    : '<li class="note">Henüz kayıtlı düzen yok.</li>';
}
function gwSave(name) {
  const n = gwN(), L = gwLays().filter(l => l.n !== name);
  L.unshift({ n: name, t: Date.now(), g: gw.grid, a: gw.act, p: Array.from({ length: n }, (_, i) => gwPaneState(i)) });
  store.set('pvx.layouts', L.slice(0, 30)); gwLayRender();
}
function gwLoad(l) {
  for (const p of l.p) {
    if (!p.iv) continue;
    const ls = /^BIST:/.test(p.s) ? p.s.slice(5) : p.s;
    lwPre[ls] = { iv: p.iv, rng: p.rng, mode: p.mode, ind: p.ind, cur: p.cur };
    if (p.d) store.set('pvx.drw.' + ls + (p.cur === 'USD' ? ':USD' : ''), p.d);
  }
  gw.grid = l.g || '1'; store.set('pvx.gwGrid', gw.grid); gw.act = 0;
  gwBuild(null, l.p.map(p => p.s));
  if (l.a && l.a < gwN()) gwActive(l.a); else { gwHead(); gwList(); }
}
$('#gwGrids').innerHTML = GW_GRIDS.map(([k, , t]) => `<button type="button" data-g="${k}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${GW_GRIDS.find(g => g[0] === k)[3]}</svg><small>${t}</small></button>`).join('');
{
  const pop = (b, m) => { const o = m.hidden; $$('.gw-menu').forEach(x => { x.hidden = true; }); $$('.gw-tb').forEach(x => x.setAttribute('aria-expanded', false)); m.hidden = !o; b.setAttribute('aria-expanded', o); if (o && m.id === 'gwLayM') { gwLayRender(); $('#gwSaveM').textContent = ''; } };
  $('#gwGridB').addEventListener('click', e => { e.stopPropagation(); pop(e.currentTarget, $('#gwGridM')); });
  $('#gwLayB').addEventListener('click', e => { e.stopPropagation(); pop(e.currentTarget, $('#gwLayM')); });
  document.addEventListener('click', e => { if (!e.target.closest('.gw-pop')) $$('.gw-menu').forEach(x => { x.hidden = true; }); });
  $('#gwGrids').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; gw.grid = b.dataset.g; store.set('pvx.gwGrid', gw.grid); $('#gwGridM').hidden = true; gwBuild(); gwHead(); gwList(); });
  $('#gwChart').addEventListener('click', e => { const h = e.target.closest('.gw-ph'); if (h) gwActive(+h.parentElement.dataset.i); });
  $('#gwSaveF').addEventListener('submit', e => {
    e.preventDefault(); const n = $('#gwSaveN').value.trim().slice(0, 40);
    if (!n) { $('#gwSaveM').textContent = 'Önce bir ad yazın.'; return; }
    gwSave(n); $('#gwSaveN').value = ''; $('#gwSaveM').textContent = `“${n}” kaydedildi.`;
  });
  $('#gwLays').addEventListener('click', e => {
    const d = e.target.closest('[data-ld]'); if (d) { const L = gwLays(); L.splice(+d.dataset.ld, 1); store.set('pvx.layouts', L); gwLayRender(); return; }
    const o = e.target.closest('[data-lo]'); if (o) { const l = gwLays()[+o.dataset.lo]; if (l) { $('#gwLayM').hidden = true; gwLoad(l); } }
  });
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !$('#gw').hidden) { e.preventDefault(); pop($('#gwLayB'), $('#gwLayM')); if (!$('#gwLayM').hidden) $('#gwSaveN').focus(); } });
}
$('#gwClose').addEventListener('click', () => { gwClose(); scrollTo(0, 0); });
document.querySelector('[data-gwhome]').addEventListener('click', () => { gwClose(); scrollTo(0, 0); });
$('#gwLb').addEventListener('click', () => $('#gw').classList.toggle('side-on'));
$('#gwSClose').addEventListener('click', () => $('#gw').classList.remove('side-on'));
$('#gwMk').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; gw.mk = b.dataset.m; gw.lim = 150; $('#gwQ').value = ''; $('#gwList').scrollTop = 0; gwList(); });
// liste aşağı kaydırıldıkça devamı yüklenir (her sekmede tüm semboller)
$('#gwList').addEventListener('scroll', e => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight > el.scrollHeight - 400 && gwItems.n > (gw.lim || 150)) { gw.lim = (gw.lim || 150) + 200; gwList(); } }, { passive: true });
$('#gwQ').addEventListener('input', () => { $('#gwList').scrollTop = 0; gwList(); });
$('#gwQ').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = $('#gwList li[data-sym]'); if (li) { e.preventDefault(); gwGo(li.dataset.sym); } } });
$('#gw').addEventListener('click', e => {
  const st = e.target.closest('[data-gk]');
  if (st) { e.stopPropagation(); favToggle(st.dataset.gk); gwList(); gwHead(); return; }
  const li = e.target.closest('#gwList li[data-sym]'); if (li) gwGo(li.dataset.sym);
});
$('#gw').addEventListener('keydown', e => { const li = e.target.closest('#gwList li[data-sym]'); if (li && e.key === 'Enter') gwGo(li.dataset.sym); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#gw').hidden && $('#almModal').hidden && !document.fullscreenElement) gwClose(); });
document.addEventListener('click', e => { const a = e.target.closest('[data-gw]'); if (!a) return; e.preventDefault(); if (typeof navClose === 'function') navClose(); gwOpen(); });
document.addEventListener('pvx:bist', () => { if (!$('#gw').hidden) gwHead(); });
if (location.hash === '#grafik') setTimeout(() => gwOpen(), 600);
/* ---- fiyat alarmları: tarayıcıda, site açıkken denetlenir ---- */
function almSave() { try { localStorage.setItem(ALM_KEY, JSON.stringify(alarms)); } catch { /* özel mod */ } }
function almOn(k) { return alarms.some(a => a.k === k && !a.done); }
function almBtn(k) { return `<button type="button" class="alm-btn${almOn(k) ? ' on' : ''}" data-alm="${esc(k)}" aria-label="Fiyat alarmı kur" title="Fiyat alarmı">${almOn(k) ? '🔔' : '🔕'}</button>`; }
function almPx(x, v) { return (x.cur === '$' ? '$' : '') + fmtPx(v) + (x.cur === '₺' ? ' ₺' : ''); }
function almRow(a) {
  const x = favInfo(a.k);
  const when = a.done ? ' · gerçekleşti ' + esc(new Date(a.done).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : x.p != null ? ' · şimdi ' + almPx(x, x.p) : '';
  return `<li class="${a.done ? 'done' : ''}"><span class="alm-n"><b>${esc(x.s)}</b><small>${a.op === 'u' ? '≥' : '≤'} ${almPx(x, a.v)}${when}</small></span><button type="button" class="alm-del" data-almdel="${a.id}" aria-label="Alarmı sil">×</button></li>`;
}
function almRender() {
  const sec = $('#almSec'); if (sec) { sec.hidden = !alarms.length; $('#almList').innerHTML = alarms.map(almRow).join(''); }
  if (almK && !$('#almModal').hidden) $('#almOwn').innerHTML = alarms.filter(a => a.k === almK).map(almRow).join('');
  $$('.alm-btn').forEach(b => { const on = almOn(b.dataset.alm); b.classList.toggle('on', on); b.textContent = on ? '🔔' : '🔕'; });
  chAlmRender();
}
var almOpSel = 'u', almOpSet = false;
function almOpUi() { $$('#almOp button').forEach(b => { const on = b.dataset.op === almOpSel; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
function almDirTxt() {
  const x = favInfo(almK), v = parseFloat($('#almVal').value);
  if (!isFinite(v) || v <= 0) { $('#almDir').textContent = ''; return; }
  const ch = x.p ? ` (şimdikinden ${fmtPct((v / x.p - 1) * 100)})` : '';
  const bad = x.p != null && (almOpSel === 'u' ? v <= x.p : v >= x.p);
  $('#almDir').textContent = (almOpSel === 'u' ? `Fiyat ${almPx(x, v)} ve üstüne çıkınca haber verilir${ch}.` : `Fiyat ${almPx(x, v)} ve altına inince haber verilir${ch}.`) + (bad ? ' Fiyat zaten bu seviyede; alarm hemen çalışır.' : '');
}
function almOpen(k) {
  almK = k; const x = favInfo(k);
  $('#almTitle').textContent = `${x.s} fiyat alarmı`;
  $('#almNow').textContent = x.p != null ? `Şimdiki fiyat: ${almPx(x, x.p)}` : 'Şimdiki fiyat henüz yüklenmedi.';
  $('#almVal').value = ''; $('#almDir').textContent = ''; almOpSel = 'u'; almOpSet = false; almOpUi();
  $('#almQ').innerHTML = x.p != null ? [-10, -5, -2, 2, 5, 10].map(p => `<button type="button" data-q="${p}" class="${p < 0 ? 'down' : 'up'}">${p > 0 ? '+' : '−'}%${Math.abs(p)}</button>`).join('') : '';
  $('#almModal').hidden = false; almRender(); $('#almVal').focus();
}
$('#almOp').addEventListener('click', e => { const b = e.target.closest('[data-op]'); if (!b) return; almOpSel = b.dataset.op; almOpSet = true; almOpUi(); almDirTxt(); });
$('#almQ').addEventListener('click', e => {
  const b = e.target.closest('[data-q]'); if (!b) return; const x = favInfo(almK); if (x.p == null) return;
  const p = +b.dataset.q, v = x.p * (1 + p / 100), d = v >= 100 ? 2 : v >= 1 ? 4 : 6;
  $('#almVal').value = String(+v.toFixed(d)); almOpSel = p > 0 ? 'u' : 'd'; almOpSet = true; almOpUi(); almDirTxt();
});
$('#almVal').addEventListener('input', () => {
  const x = favInfo(almK), v = parseFloat($('#almVal').value);
  // yön elle seçilmediyse girilen fiyata göre kendiliğinden
  if (!almOpSet && isFinite(v) && x.p != null) { almOpSel = v >= x.p ? 'u' : 'd'; almOpUi(); }
  almDirTxt();
});
$('#almForm').addEventListener('submit', e => {
  e.preventDefault();
  const x = favInfo(almK), v = parseFloat($('#almVal').value); if (!isFinite(v) || v <= 0) return;
  alarms.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), k: almK, v, op: almOpSel, t: Date.now() });
  almSave(); $('#almVal').value = ''; $('#almDir').textContent = 'Alarm kuruldu.'; almRender();
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
});
// uygulama olarak yükleme (PWA): Android / bilgisayarda tek tıkla, iPhone’da adım adım
{
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua), macSafari = !ios && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);
  const btn = $('#instBtn'), mod = $('#instModal');
  let ev = null;
  const bar = $('#instBar'), nav = $('#instNav');
  const show = on => {
    const v = !!on && !standalone() && location.protocol !== 'file:';
    if (btn) btn.hidden = !v;
    if (nav) nav.hidden = !v;
    // dar ekranda üstte yer yok: bir kez alttan küçük bir şerit (kapatılınca 30 gün gösterilmez)
    if (bar) bar.hidden = !v || Date.now() - (+store.get('pvx.instX', 0) || 0) < 30 * 864e5;
  };
  const open = () => {
    $('#instIos').hidden = !ios; $('#instAnd').hidden = !android || ios; $('#instPc').hidden = ios || android;
    if (ios) {
      // iOS: Safari ve Chrome’da ana ekrana ekleme var; uygulama içi tarayıcıda yok → Safari’de aç
      const chr = /CriOS/.test(ua), oth = /FxiOS|EdgiOS|OPiOS/.test(ua), saf = !chr && !oth && /Safari\//.test(ua) && /Version\//.test(ua);
      const iab = !saf && !chr && !oth;
      $('#instChr').hidden = chr || iab;
      $('#instChrOl').hidden = !chr; $('#instSafOl').hidden = chr; $('#instIab').hidden = !iab;
      if (iab) $('#instSafOl').before($('#instIab'));
    }
    $('#instGo').hidden = !ev; mod.hidden = false; $('#instX').focus();
  };
  const close = () => { mod.hidden = true; };
  const barOff = () => { if (bar) bar.hidden = true; store.set('pvx.instX', Date.now()); };
  const go = async () => {
    if (!ev) { open(); return; }
    const e = ev; ev = null;
    try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') { show(false); close(); return; } } catch (_) {}
    show(false); // istem bir kez kullanılabilir; tarayıcı yenisini verirse düğme yeniden görünür
  };
  if (btn && mod) {
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; show(true); if (!mod.hidden) $('#instGo').hidden = false; });
    window.addEventListener('appinstalled', () => { ev = null; show(false); close(); });
    btn.addEventListener('click', go);
    nav && nav.addEventListener('click', () => { const mb = $('#menuBtn'); if (mb && mb.getAttribute('aria-expanded') === 'true') mb.click(); go(); });
    bar && $('#instBarGo').addEventListener('click', () => { bar.hidden = true; go(); });
    bar && $('#instBarX').addEventListener('click', barOff);
    $('#instGo').addEventListener('click', go);
    $('#instX').addEventListener('click', close);
    $('#instCopy').addEventListener('click', async e => {
      const u = 'https://sinanlafinans.web.app/', b = e.currentTarget;
      try { await navigator.clipboard.writeText(u); b.textContent = 'Kopyalandı ✓'; } catch (_) { prompt('Bağlantı:', u); }
      setTimeout(() => { b.textContent = 'Bağlantıyı kopyala'; }, 2000);
    });
    mod.addEventListener('click', e => { if (e.target === mod) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !mod.hidden) close(); });
    // iPhone/iPad ve Mac Safari’de yükleme istemi yok: düğme rehberi açar
    // tarayıcı yükleme istemi vermese de (uygulama içi tarayıcı, Samsung Internet, Firefox…) düğme görünür; o zaman rehber açılır
    show(true);
    window.pvxInstall = open;
  }
  // çevrimdışı açılışta son sayfayı gösterebilmek ve yüklenebilirlik için hizmet çalışanı
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {}); });
  }
}
const almClose = () => { $('#almModal').hidden = true; almK = null; };
$('#almX').addEventListener('click', almClose);
$('#almModal').addEventListener('click', e => { if (e.target.id === 'almModal') almClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#almModal').hidden) { e.stopImmediatePropagation(); almClose(); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest('.alm-btn'); if (b) { e.stopPropagation(); almOpen(b.dataset.alm); return; }
  const d = e.target.closest('[data-almdel]'); if (d) { e.stopPropagation(); alarms = alarms.filter(a => a.id !== d.dataset.almdel); almSave(); almRender(); }
}, true);
function almChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ac = new AC();
    [880, 1175, 1568].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.16; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.4); });
  } catch { /* ses yok */ }
}
function almToast(msg) {
  const t = document.createElement('div'); t.className = 'alm-toast'; t.setAttribute('role', 'alert');
  t.innerHTML = `<b>🔔 Fiyat alarmı</b><span>${esc(msg)}</span><button type="button" aria-label="Kapat">×</button>`;
  const off = () => { if (t.parentNode) t.parentNode.removeChild(t); };
  document.body.appendChild(t); t.querySelector('button').onclick = off; setTimeout(off, 30000);
}
function almCheck() {
  let hit = false;
  for (const a of alarms) {
    if (a.done) continue;
    const x = favInfo(a.k); if (x.p == null) continue;
    if (a.op === 'u' ? x.p >= a.v : x.p <= a.v) {
      a.done = Date.now(); hit = true;
      const msg = `${x.s} ${a.op === 'u' ? 'yükseldi' : 'düştü'}: ${almPx(x, x.p)} (hedef ${almPx(x, a.v)})`;
      almToast(msg); almChime();
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Sinanla Finans · fiyat alarmı', { body: msg, icon: '/icon-192.png', tag: a.id }); } catch { /* bildirim yok */ }
    }
  }
  if (hit) { almSave(); almRender(); }
}
setInterval(almCheck, 15000);
setTimeout(() => { almCheck(); almRender(); }, 6000);
function renderFav() {
  const box = $('#favList'); if (!box) return;
  const items = favs.map(k => ({ k, ...favInfo(k) }));
  const hm = t => t ? new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
  box.innerHTML = FAV_G.map(g => {
    const it = items.filter(x => x.g === g); if (!it.length) return '';
    return `<li class="fav-g">${esc(g)}</li>` + it.map(x => `<li class="fav-i" data-k="${esc(x.k)}">${x.icon}<span class="fav-n"><b>${esc(x.s)}</b><small>${x.live ? 'canlı' : x.g === 'Fonlar' ? esc(x.sub || '') : esc(hm(x.t))}</small></span>
      <span class="fav-p">${x.p == null ? '—' : (x.cur === '$' ? '$' : '') + fmtPx(x.p) + (x.cur === '₺' ? ' ₺' : '')}</span>
      ${favEdit ? `<button type="button" class="fav-del" data-del="${esc(x.k)}" aria-label="${esc(x.s)} favorilerden çıkar">×</button>` : `<span class="chg ${x.c == null ? '' : x.c >= 0 ? 'up' : 'down'}">${x.c == null ? '—' : fmtPct(x.c)}</span>`}</li>`).join('');
  }).join('') || '<li class="note">Listeniz boş. Kalem simgesine basıp sembol ekleyin ya da tablolardaki ☆ işaretine basın.</li>';
  $('#favAdd').hidden = !favEdit;
  almRender();
}
function favCands(q, keepFav) {
  q = q.trim().toLocaleUpperCase('tr'); if (!q) return [];
  const out = [], qs = q.replace(/[\s&/.-]/g, '');
  const xs = new Set([...Object.keys(mkt.bist?.fx || {}), ...Object.keys(mkt.bist?.wx || {}).filter(k => WX_IDX[k])]);
  for (const s of xs) { const nm = xName(s), nn = nm.toLocaleUpperCase('tr'); if (s.includes(q) || nn.includes(q) || qs.length > 2 && nn.replace(/[\s&/.-]/g, '').includes(qs)) out.push(['x:' + s, nm, WX_IDX[s] ? 'Dünya endeksi' : 'Döviz / emtia']); }
  // BIST: önce endeksler (XU030, XBANK…), sonra hisseler
  for (const x of (mkt.brows || []).filter(r => r.t === 'X').concat((mkt.brows || []).filter(r => r.t !== 'X'))) if (x.s.startsWith(q) || String(x.n).toLocaleUpperCase('tr').includes(q)) out.push([favKey(x), x.s, (x.t === 'X' ? 'BIST endeksi · ' : 'BIST · ') + cleanCo(x.n)]);
  for (const r of us.data) { if (out.length > 40) break; if (r[0].startsWith(q)) out.push(['u:' + r[0], r[0], 'ABD · ' + cleanCo(r[1])]); }
  for (const s of Object.keys(prices)) if (s.startsWith(q) && rankOf(s) <= 300) out.push(['c:' + s, s, 'Kripto · ' + coinName(s)]);
  if (tf && tf.j) { let n = 0; for (const r of tf.j.f) { if (n >= 8) break; if (r[0].startsWith(q) || (q.length > 2 && r[1].includes(q))) { out.push(['t:' + r[0], r[0], 'Fon · ' + r[1]]); n++; } } } else tfInit();
  return (keepFav ? out : out.filter(c => !favs.includes(c[0]))).slice(0, 14);
}
$('#favSearch').addEventListener('input', e => {
  $('#favRes').innerHTML = favCands(e.target.value).map(([k, s, n]) => `<li><button type="button" data-add="${esc(k)}"><b>${esc(s)}</b><small>${esc(n)}</small></button></li>`).join('');
});
$('#favPanel').addEventListener('click', e => {
  const a = e.target.closest('[data-add]'), d = e.target.closest('[data-del]'), it = e.target.closest('.fav-i');
  if (a) { favs.push(a.dataset.add); favSave(); $('#favSearch').value = ''; $('#favRes').innerHTML = ''; renderFav(); return; }
  if (d) { favToggle(d.dataset.del); return; }
  if (it) {
    const k = it.dataset.k, t = k[0], s = k.slice(2);
    if (t === 't') openFund(s);
    else if (t === 'b' || t === 'f') openBist(s);
    else if (t === 'u') openSym(s);
    else if (t === 'c') openChart(`BINANCE:${s}USDT`);
    else openChart(FX_TVS[s] || (FX_TV[s] || 'FX_IDC:') + s);
    if (innerWidth < 1500) favOpen(false);
  }
});
$('#favEdit').addEventListener('click', () => { favEdit = !favEdit; $('#favEdit').classList.toggle('on', favEdit); $('#favEdit').setAttribute('aria-pressed', favEdit); renderFav(); if (favEdit) $('#favSearch').focus(); });
function favOpen(on) {
  document.body.classList.toggle('fav-on', on); $('#favBtn').setAttribute('aria-expanded', on);
  try { localStorage.setItem('pvx-fav-open', on ? '1' : '0'); } catch { /* yok */ }
  if (on) { bvStart(); renderFav(); }
}
$('#favBtn').addEventListener('click', () => favOpen(!document.body.classList.contains('fav-on')));
$('#favClose').addEventListener('click', () => favOpen(false));
(() => { let o = null; try { o = localStorage.getItem('pvx-fav-open'); } catch { /* yok */ } void o; })(); // sağ alttaki favori paneli kaldırıldı: favoriler grafikteki listede ve izleme listelerinde
setInterval(() => { if (document.body.classList.contains('fav-on') && document.visibilityState === 'visible') renderFav(); }, 10000);

/* ======================= GİRİŞ VE HESABA KAYITLI FAVORİLER (Firebase) ======================= */
/* Firebase konsolu > Proje ayarları > Web uygulaması: firebaseConfig. Bu değerler gizli değildir (her sitede açıkça görünür);
   veriyi Firestore güvenlik kuralları korur: herkes yalnızca kendi users/{uid} belgesini okuyup yazabilir. */
const FB_CFG = {
  apiKey: 'AIzaSyAdObnnous_nxUVhoiohXhEGialJ6gVWXU',
  authDomain: 'piyavex-45bc0.firebaseapp.com',
  projectId: 'piyavex-45bc0',
  storageBucket: 'piyavex-45bc0.firebasestorage.app',
  messagingSenderId: '623371162955',
  appId: '1:623371162955:web:07518d6d876995410884ce'
};
const FB_V = '10.14.1';
let fbP = null, fbUser = null, fbUnsub = null, fbSaveT = 0, authSignup = false;
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('yüklenemedi: ' + src)); document.head.appendChild(s); });
function fbInit() {
  if (!FB_CFG) return Promise.resolve(null);
  if (!fbP) fbP = (async () => {
    const base = `https://www.gstatic.com/firebasejs/${FB_V}/`;
    if (!window.firebase) await loadScript(base + 'firebase-app-compat.js');
    await Promise.all([loadScript(base + 'firebase-auth-compat.js'), loadScript(base + 'firebase-firestore-compat.js')]);
    firebase.initializeApp(FB_CFG);
    const auth = firebase.auth(), db = firebase.firestore();
    auth.languageCode = 'tr';
    // oturum bu cihazda kalıcı: çıkış yapılana kadar açık kalır
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    auth.onAuthStateChanged(onUser);
    auth.getRedirectResult().catch(authErr);
    return { auth, db };
  })().catch(e => { console.warn('Firebase', e); fbP = null; authMsg('Giriş servisine şu an ulaşılamıyor. İnternet bağlantınızı ya da reklam engelleyicinizi kontrol edin.'); return null; });
  return fbP;
}
const AUTH_ERR = {
  'auth/invalid-credential': 'E-posta ya da şifre hatalı.', 'auth/wrong-password': 'E-posta ya da şifre hatalı.', 'auth/user-not-found': 'Bu e-postayla kayıtlı hesap yok. “Kayıt olun”a basın.',
  'auth/invalid-login-credentials': 'E-posta ya da şifre hatalı.', 'auth/email-already-in-use': 'Bu e-postayla zaten bir hesap var; giriş yapın.',
  'auth/weak-password': 'Şifre en az 6 karakter olmalı.', 'auth/invalid-email': 'E-posta adresi geçersiz.', 'auth/missing-password': 'Şifrenizi yazın.',
  'auth/too-many-requests': 'Çok fazla deneme yapıldı. Biraz bekleyip yeniden deneyin.', 'auth/network-request-failed': 'Bağlantı hatası. İnternetinizi kontrol edin.',
  'auth/unauthorized-domain': 'Giriş yalnızca sinanlafinans.web.app adresinde çalışır. Siteyi bu adresten açın.',
  'auth/operation-not-allowed': 'Bu giriş yöntemi Firebase’de açılmamış (Authentication > Sign-in method).',
  'auth/account-exists-with-different-credential': 'Bu e-posta başka bir yöntemle kayıtlı. O yöntemle giriş yapın.'
};
function authErr(e) {
  if (!e || e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
  authMsg(AUTH_ERR[e.code] || 'Giriş yapılamadı. Lütfen yeniden deneyin.' + (e.code ? ` (${e.code})` : ''));
}
function authMsg(t, ok) { const m = $('#authMsg'); if (!m) return; m.textContent = t || ''; m.classList.toggle('ok', !!ok); }
const authName = u => u ? (u.displayName || (u.email || '').split('@')[0] || 'Hesabım') : '';
var fbSync = null;      // {ok, t, code}: favorilerin hesaba kaydedilme durumu
function fbSyncSet(ok, e) { fbSync = { ok, t: Date.now(), code: e?.code || '' }; renderAcct(); }
function fbSyncText() {
  if (!fbUser) return '';
  if (!fbSync) return 'Favoriler hesabınıza bağlanıyor…';
  const hm = new Date(fbSync.t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (fbSync.ok) return `✓ Favorileriniz hesabınıza kaydedildi (${hm}).`;
  return fbSync.code === 'permission-denied'
    ? '✗ Favoriler hesaba kaydedilemedi: veritabanı izin vermiyor (Firestore kuralları yayınlanmamış olabilir).'
    : `✗ Favoriler hesaba kaydedilemedi${fbSync.code ? ' (' + fbSync.code + ')' : ''}. Bu cihazda saklanmaya devam ediyor.`;
}
function renderAcct() {
  const b = $('#acctBtn'); if (!b) return;
  b.hidden = !FB_CFG;
  b.classList.toggle('in', !!fbUser);
  b.innerHTML = fbUser
    ? (fbUser.photoURL ? `<img src="${esc(fbUser.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc(authName(fbUser).slice(0, 1).toUpperCase())}</i>`) + `<span>${esc(authName(fbUser))}</span>`
    : '<span>Giriş yap</span>';
  b.setAttribute('aria-label', fbUser ? 'Hesabınız' : 'Giriş yap');
  $('#authOut').hidden = !!fbUser; $('#authIn').hidden = !fbUser;
  if (fbUser) $('#authWho').textContent = fbUser.email || authName(fbUser);
  const st = fbSyncText();
  if ($('#authSync')) { $('#authSync').textContent = st; $('#authSync').className = 'auth-sync' + (fbSync?.ok ? ' ok' : fbSync ? ' bad' : ''); }
  const n = $('#favNote');
  if (n) n.innerHTML = fbUser ? `${esc(st)} (${esc(fbUser.email || authName(fbUser))})`
    : FB_CFG ? 'Liste bu cihazda saklanır. <button type="button" class="link" data-auth>Giriş yapın</button>, tüm cihazlarınızda görünsün.' : 'Liste bu cihazda saklanır.';
}
function onUser(u) {
  fbUser = u; fbSync = null; renderAcct();
  try { if (u) localStorage.setItem('pvx-in', '1'); else localStorage.removeItem('pvx-in'); } catch (_) {}
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  if (!u) return;
  if (!$('#authModal').hidden) { authMsg(''); setTimeout(() => authOpen(false), 900); }
  fbP.then(f => {
    if (!f) return;
    const ref = f.db.collection('users').doc(u.uid);
    let first = true;
    fbUnsub = ref.onSnapshot(snap => {
      const d = snap.exists ? snap.data() : {}, cloud = Array.isArray(d.favs) ? d.favs : null;
      // Finnhub anahtarı: hesapta varsa onu kullan; yoksa bu cihazdakini hesaba yükle
      const ke = cloud && cloud.find(k => typeof k === 'string' && k.startsWith('k:'));
      if (ke != null) { if (!snap.metadata.hasPendingWrites) store.set('pvx.fhx', ke.length > 2 ? 0 : 1); if (!snap.metadata.hasPendingWrites && ke.slice(2) !== fhKey) fhApply(ke.slice(2), ke.length > 2 ? 'Anahtar hesabınızdan yüklendi.' : ''); }
      else if (fhKey && cloud && !snap.metadata.hasPendingWrites) fbSave(true);   // bu cihazdaki anahtar hesaba
      if (first) {
        first = false;
        if (cloud) { favSet(cloud); fbSyncSet(true); } else fbSave(true);       // ilk giriş: bu cihazdaki liste hesaba yüklenir
        return;
      }
      if (cloud && !snap.metadata.hasPendingWrites) favSet(cloud);   // başka cihazda yapılan değişiklik
      fbSyncSet(true);
    }, e => { console.warn('Firestore', e); fbSyncSet(false, e); });
  });
}
function fbSave(now) {
  if (!fbUser || !fbP) return;
  clearTimeout(fbSaveT);
  fbSaveT = setTimeout(() => fbP.then(f => f && f.db.collection('users').doc(fbUser.uid)
    .set({ favs: fhEntry() != null ? [...favs.slice(0, 199), fhEntry()] : favs, email: fbUser.email || null, updated: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true })
    .then(() => fbSyncSet(true), e => { console.warn('Firestore kayıt', e); fbSyncSet(false, e); })), now ? 0 : 600);
}
function favSet(list) {
  favs = list.filter(k => typeof k === 'string' && /^[bfxuct]:[\w.\-]{1,20}$/.test(k)).slice(0, 200);
  if (favVix('pvx.favVixC')) setTimeout(() => favSave(), 0);
  try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch { /* özel mod */ }
  $$('.fav-star[data-fav]').forEach(b => { const on = favs.includes(b.dataset.fav); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; });
  renderFav();
}
function authOpen(on) {
  $('#authModal').hidden = !on;
  document.body.classList.toggle('noscroll', on);
  if (on) { authMsg(''); fbInit(); renderAcct(); setTimeout(() => (fbUser ? $('#authOutBtn') : $('#authGoogle')).focus(), 50); }
}
function authModeSet(signup) {
  authSignup = signup;
  $('#authSubmit').textContent = signup ? 'Kayıt ol' : 'Giriş yap';
  $('#authMode').textContent = signup ? 'Hesabınız var mı? Giriş yapın' : 'Hesabınız yok mu? Kayıt olun';
  $('#authPass').setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
  $('#authReset').hidden = signup; authMsg('');
}
$('#acctBtn').addEventListener('click', () => authOpen(true));
// daha önce giriş yapılmışsa sayfa açılırken oturumu kendiliğinden geri yükle (şifre sorulmaz)
{
  const later = () => { if (window.requestIdleCallback) requestIdleCallback(() => fbInit(), { timeout: 1500 }); else setTimeout(fbInit, 300); };
  try {
    if (localStorage.getItem('pvx-in') === '1') later();   // diğerleri için aşağıda 2,5 sn sonra yüklenir
  } catch (_) {}
}
$('#authX').addEventListener('click', () => authOpen(false));
$('#authModal').addEventListener('click', e => { if (e.target.id === 'authModal') authOpen(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#authModal').hidden) authOpen(false); });
document.addEventListener('click', e => { if (e.target.closest('[data-auth]')) authOpen(true); });
$('#authMode').addEventListener('click', () => authModeSet(!authSignup));
$('#authGoogle').addEventListener('click', async () => {
  authMsg('');
  const f = await fbInit(); if (!f) return;
  const pr = new firebase.auth.GoogleAuthProvider(); pr.setCustomParameters({ prompt: 'select_account' });
  try { await f.auth.signInWithPopup(pr); }
  catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') f.auth.signInWithRedirect(pr).catch(authErr);
    else authErr(e);
  }
});
$('#authForm').addEventListener('submit', async e => {
  e.preventDefault(); authMsg('');
  const f = await fbInit(); if (!f) return;
  const em = $('#authEmail').value.trim(), pw = $('#authPass').value, btn = $('#authSubmit');
  btn.disabled = true;
  try {
    if (authSignup) { await f.auth.createUserWithEmailAndPassword(em, pw); authMsg('Hesabınız oluşturuldu.', true); }
    else await f.auth.signInWithEmailAndPassword(em, pw);
  } catch (er) { authErr(er); } finally { btn.disabled = false; }
});
$('#authReset').addEventListener('click', async () => {
  const em = $('#authEmail').value.trim();
  if (!em) { authMsg('Önce e-posta adresinizi yazın.'); $('#authEmail').focus(); return; }
  const f = await fbInit(); if (!f) return;
  try { await f.auth.sendPasswordResetEmail(em); authMsg('Şifre sıfırlama bağlantısı e-postanıza gönderildi.', true); } catch (er) { authErr(er); }
});
$('#authOutBtn').addEventListener('click', async () => { const f = await fbInit(); if (f) await f.auth.signOut(); authOpen(false); });
renderAcct();
/* oturum açık kalmışsa Firebase'i sayfa açıldıktan biraz sonra yükle (ilk açılışı yavaşlatmasın) */
if (FB_CFG) setTimeout(fbInit, 2500);

/* ======================= BORSA İSTANBUL GRAFİKLERİ =======================
   TradingView, BIST verisini sitelere gömülen grafiklerde göstermiyor; BIST hisse ve endeksleri için
   İş Yatırım'ın günlük kapanışlarıyla (live/bh/*.json) kendi çizgi grafiğimizi çiziyoruz. */
const BH_NAME = { TUFE: 'Enflasyon (TÜFE)', XU100: 'BIST 100', XU030: 'BIST 30', XU050: 'BIST 50', XBANK: 'BIST Banka', USDTRY: 'Dolar/TL', EURTRY: 'Euro/TL', XAUTRY: 'Gram altın' };
const BC_CMP = ['XU100', 'XU030', 'USDTRY', 'EURTRY', 'XAUTRY', 'TUFE'];
const BC_COL = ['#2962ff', '#1d6fd6', '#d99a00', '#0f8a5f', '#7a4bd1', '#e0662b'];
const BC_RNG = [['1A', '1 ay', 31], ['3A', '3 ay', 92], ['6A', '6 ay', 183], ['YB', 'Yılbaşı', 0], ['1Y', '1 yıl', 366], ['3Y', '3 yıl', 1096], ['5Y', '5 yıl', 1830]];
const bhCache = {};
function bistT() { const t = mkt.bist && mkt.bist.t, v = typeof t === 'number' ? t : Date.parse(t || ''); return isFinite(v) ? v : null; }
function bhLive(s) {
  const b = mkt.bist; if (!b) return null;
  if (s === 'USDTRY' || s === 'EURTRY') return b.fx?.[s]?.[0] ?? null;
  if (s === 'XAUTRY') return b.fx?.XAUTRYG?.[0] ?? null;
  return b.q?.[s]?.[0] ?? null;
}
function loadBH(s) {
  // enflasyon: TÜİK TÜFE aylık endeksi, her ay ayın ortasına konur (karşılaştırmada birikimli enflasyon çizgisi)
  if (s === 'TUFE') return bhCache.TUFE || (bhCache.TUFE = loadTufe().then(tf => {
    if (!tf) return null;
    const t = [], c = [];
    for (const [k, v] of tf.by) { const [y, m] = k.split('-').map(Number); t.push(Math.floor(Date.UTC(y, m - 1, 15) / 864e5)); c.push(v); }
    return t.length > 1 ? { t, c } : null;
  }));
  if (/^W:/.test(s) && !bhCache[s]) bhCache[s] = fetchT(WH_RAW + s.slice(2) + '.json?v=' + Math.floor(Date.now() / 36e5), 20000).then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
    if (!j || !j.c || !j.c.length) return null;
    let d = j.d0; const t = [d]; for (const x of j.dd) { d += x; t.push(d); }
    const ok = a => a && a.length === j.c.length ? a : null;
    return ok(j.o) && ok(j.h) && ok(j.l) ? { t, c: j.c, o: j.o, h: j.h, l: j.l, v: ok(j.v) } : { t, c: j.c };
  });
  if (/^W:/.test(s)) return bhCache[s].then(h => whLive(s, h));
  if (!bhCache[s]) bhCache[s] = liveGet('bh/' + s + '.json', 36e5).then(j => {
    if (!j?.c?.length) return null;
    const k = s === 'XAUTRY' ? 1 / 31.1035 : 1;
    let d = j.d0; const t = [d];
    for (const x of j.dd) { d += x; t.push(d); }
    const sc = a => a && a.length === j.c.length ? a.map(v => v * k) : null;
    const o = sc(j.o), hi = sc(j.h), lo = sc(j.l), vv = j.v && j.v.length === j.c.length ? j.v : null;
    return o && hi && lo ? { t, c: j.c.map(v => v * k), o, h: hi, l: lo, v: vv } : { t, c: j.c.map(v => v * k) };
  });
  return bhCache[s].then(h => {
    if (!h) return null;
    // son fiyat bugünün seansından geliyorsa (TSİ 10:00 sonrası) bugünün mumu eklenir; seans açılmadan sahte mum çizilmez
    const v = bhLive(s), qt = (bistT() || Date.now()) + 3 * 36e5, today = Math.min(Math.floor((Date.now() + 3 * 36e5) / 864e5), Math.floor(qt / 864e5));
    if (v == null || today <= h.t[h.t.length - 1] || new Date(today * 864e5).getUTCDay() % 6 === 0 || (!/TRY$/.test(s) && qt % 864e5 < 10 * 36e5)) return h;
    const pc = h.c[h.c.length - 1];
    return h.o ? { t: h.t.concat(today), c: h.c.concat(v), o: h.o.concat(pc), h: h.h.concat(Math.max(pc, v)), l: h.l.concat(Math.min(pc, v)), v: h.v ? h.v.concat(0) : null }
      : { t: h.t.concat(today), c: h.c.concat(v) };
  });
}
const bcDate = (d, long) => new Date(d * 864e5).toLocaleDateString('tr-TR', long ? { day: 'numeric', month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit', timeZone: 'UTC' });
function niceTicks(mn, mx, n = 5) {
  const span = (mx - mn) || Math.abs(mx) || 1, raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) || raw;
  const out = []; for (let v = Math.ceil(mn / step) * step; v <= mx + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function bcNameOf(s) { if (/^[WC]:/.test(s)) return (lwNm[s] && lwNm[s].n) || s.slice(2).replace(/_/g, ':'); return BH_NAME[s] || String(s).replace(/^FON:/, ''); }
// grafik türleri: ilk dördü açılış-yüksek-düşük-kapanış ister
const BC_TYPES = [['cubuk', 'Çubuklar'], ['mum', 'Mumlar'], ['bos', 'İçi boş mumlar'], ['cizgi', 'Çizgi'], ['isaret', 'İşaretli çizgi'], ['adim', 'Adım çizgisi'], ['alan', 'Alan'], ['hlc', 'HLC alanı'], ['base', 'Temel çizgi (baseline)'], ['sutun', 'Sütunlar'], ['hl', 'Yüksek-düşük'], ['ha', 'Heikin Ashi']];
const BC_OHLC = new Set(['mum', 'bos', 'ha', 'cubuk', 'hlc', 'hl']);
// göstergeler: fiyatın üstünde (ortalamalar, bantlar, Ichimoku, SAR) ya da altta ayrı panelde (osilatörler)
const BC_PH = 96; // alt panel yüksekliği
const BC_IND = [
  ['Basit ortalama (SMA)', [['sma5', 'SMA 5', '#f43f5e'], ['sma8', 'SMA 8', '#f97316'], ['sma13', 'SMA 13', '#eab308'], ['sma20', 'SMA 20', '#2563eb'], ['sma50', 'SMA 50', '#f59e0b'], ['sma100', 'SMA 100', '#16a34a'], ['sma200', 'SMA 200', '#7c3aed']]],
  ['Üstel ortalama (EMA)', [['ema5', 'EMA 5', '#ef4444'], ['ema8', 'EMA 8', '#fb923c'], ['ema9', 'EMA 9', '#0ea5e9'], ['ema13', 'EMA 13', '#facc15'], ['ema20', 'EMA 20', '#0891b2'], ['ema50', 'EMA 50', '#db2777'], ['ema100', 'EMA 100', '#65a30d'], ['ema200', 'EMA 200', '#9333ea']]],
  ['Diğer ortalamalar', [
    ['wma20', 'WMA 20 (ağırlıklı)', '#ea580c'], ['hma20', 'Hull MA 20', '#0d9488'], ['dema20', 'DEMA 20 (çift üssel)', '#db2777'], ['tema20', 'TEMA 20 (üçlü üssel)', '#9333ea'], ['vwma20', 'VWMA 20 (hacim ağırlıklı)', '#0891b2']]],
  ['Para girişi / çıkışı (hacim akışı)', [['mfi', 'MFI – para akışı endeksi (14)', '#16a34a'], ['cmf', 'Chaikin para akışı – CMF (20)', '#0891b2'], ['obv', 'OBV – denge hacmi', '#2563eb'], ['ad', 'Biriktirme / dağıtım (A/D)', '#7c3aed'],
    ['pvt', 'Fiyat-hacim trendi (PVT)', '#ea580c'], ['efi', 'Elder kuvvet endeksi (13)', '#db2777'], ['cho', 'Chaikin osilatörü (3, 10)', '#0d9488'], ['eom', 'Hareket kolaylığı – EOM (14)', '#a16207'], ['vwap', 'VWAP (20, hacim ağırlıklı fiyat)', '#f59e0b']]],
  ['Bantlar ve trend', [['boll', 'Bollinger bantları (20, 2)', '#64748b'], ['kelt', 'Keltner kanalı (20, 2)', '#0891b2'], ['donch', 'Donchian kanalı (20)', '#2563eb'],
    ['env', 'Zarf / Envelope (20, %5)', '#a16207'], ['ichi', 'Ichimoku bulutu (9, 26, 52)', '#16a34a'], ['psar', 'Parabolic SAR', '#7c3aed'], ['st', 'SuperTrend (10, 3)', '#16a34a'], ['alpha', 'AlphaTrend (1, 14) – AL/SAT işaretli', '#2962ff'], ['t3', 'Tillson T3 (8, 0.7)', '#f59e0b'], ['sr', 'Otomatik destek ve direnç', '#dc2626'], ['afib', 'Otomatik Fibonacci', '#b45309'], ['pat', 'Otomatik formasyon: mum, ikili dip/tepe, OBO/TOBO; giriş, stop, hedef', '#16a34a'], ['atl', 'Otomatik trend çizgileri (yükselen/düşen)', '#2962ff'], ['piv', 'Pivot noktaları (20 mumluk dönem)', '#64748b'], ['lreg', 'Doğrusal regresyon kanalı (100)', '#2563eb'],
    ['vstop', 'Oynaklık stopu – VStop (20, 2)', '#db2777'], ['allig', 'Williams Alligator', '#16a34a'], ['zz', 'ZigZag (%5)', '#f59e0b']]],
  ['Osilatörler', [['rsi', 'RSI (14)', '#7c3aed'], ['stoch', 'Stokastik (14, 3)', '#0891b2'], ['aso', 'Average Sentiment Oscillator (10) – AL/SAT işaretli', '#16a34a'], ['srsi', 'Stokastik RSI (14, 14, 3, 3)', '#2563eb'], ['macd', 'MACD (12, 26, 9)', '#2563eb'],
    ['cci', 'CCI (20)', '#0891b2'], ['wr', 'Williams %R (14)', '#7c3aed'], ['ao', 'Awesome Oscillator', '#16a34a'], ['uo', 'Ultimate Oscillator (7, 14, 28)', '#db2777'],
    ['cmo', 'Chande Momentum (9)', '#ea580c'], ['mom', 'Momentum (10)', '#2563eb'], ['roc', 'Değişim oranı / ROC (12)', '#0d9488'], ['trix', 'TRIX (15)', '#9333ea'],
    ['kst', 'KST (Know Sure Thing)', '#16a34a'], ['ppo', 'PPO – yüzde fiyat osilatörü (12, 26, 9)', '#2563eb'], ['dpo', 'DPO – trendden arındırılmış (20)', '#7c3aed'], ['crsi', 'Connors RSI (3, 2, 100)', '#db2777'],
    ['smi', 'SMI Ergodic (5, 20, 5)', '#0891b2'], ['chop', 'Choppiness – yatay piyasa (14)', '#a16207']]],
  ['Trend gücü ve oynaklık', [['adx', 'ADX / DMI (14)', '#ea580c'], ['aroon', 'Aroon (25)', '#16a34a'], ['atr', 'ATR (14)', '#64748b'], ['bbp', 'Bollinger %B (20, 2)', '#0891b2'], ['bbw', 'Bollinger bant genişliği', '#7c3aed'], ['hv', 'Tarihsel oynaklık (20, yıllık %)', '#ea580c'], ['rvi', 'Göreceli oynaklık endeksi – RVI (10)', '#2563eb']]],
];
const BC_INDF = BC_IND.flatMap(g => g[1]);
const bcIndOf = k => { const d = BC_INDF.find(x => x[0] === k); if (!d) return d; const c = (store.get('pvx.indCol', {}) || {})[k]; return c ? [d[0], d[1], c] : d; };
// renk noktasına basınca renk seçici: menüde ve grafiğin üstündeki yazıda
function lwHid(k) { return (store.get('pvx.indHide', []) || []).includes(k); }
document.addEventListener('click', e => {
  const ey = e.target.closest('[data-eye]');
  if (ey) { e.preventDefault(); e.stopPropagation(); const k = ey.dataset.eye, h = store.get('pvx.indHide', []) || []; store.set('pvx.indHide', h.includes(k) ? h.filter(x => x !== k) : h.concat(k)); $$('.tv-chart,.fch-lw,.fp-lw,[id]').forEach(b => { if (b._lw && b._lwSt && b._lwSt.ind && b._lwSt.ind.includes(k)) lwDraw(b); }); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm) { e.preventDefault(); e.stopPropagation(); let bx = rm; while (bx && !bx._lwSt && !bx._bc) bx = bx.parentElement; const inp = bx && [...bx.querySelectorAll('.bc-indm input[type=checkbox]')].find(x => x.value === rm.dataset.rm && x.checked); if (inp) { inp.checked = false; inp.dispatchEvent(new Event('change', { bubbles: true })); } return; }
  const sw = e.target.closest('[data-ck]'); if (!sw) return;
  e.preventDefault(); e.stopPropagation();
  const k = sw.dataset.ck, d = bcIndOf(k); if (!d) return;
  const inp = document.createElement('input'); inp.type = 'color'; inp.value = /^#[0-9a-f]{6}$/i.test(d[2]) ? d[2] : '#2563eb';
  inp.style.cssText = 'position:fixed;opacity:0;width:1px;height:1px;left:' + e.clientX + 'px;top:' + e.clientY + 'px';
  document.body.appendChild(inp);
  const box = sw.closest('.tv-chart,.fch-lw,.fp-lw,[id]');
  inp.addEventListener('input', () => { const m = Object.assign({}, store.get('pvx.indCol', {}) || {}); m[k] = inp.value; store.set('pvx.indCol', m); $$(`[data-ck="${k}"]`).forEach(x => { x.style.background = inp.value; }); });
  inp.addEventListener('change', () => {
    inp.remove();
    $$('.tv-chart,.fch-lw,.fp-lw').forEach(b => { if (b._lw && b._lwSt && b._lwSt.ind && b._lwSt.ind.includes(k)) lwDraw(b); });
    const tb = sw.closest('.has-tvx'); if (tb && tb._tvx) tb._tvx();
  });
  inp.click();
}, true);
const BC_MAG = g => /ortalama/i.test(g);
const bcIsMA = k => /^(sma|ema|wma|hma)\d+$/.test(k);
const BC_PAR = { rsi: [['Periyot', 14]], stoch: [['%K', 14], ['%D', 3]], macd: [['Hızlı', 12], ['Yavaş', 26], ['Sinyal', 9]], cci: [['Periyot', 20]], wr: [['Periyot', 14]], mom: [['Periyot', 10]], roc: [['Periyot', 12]],
  mfi: [['Periyot', 14]], atr: [['Periyot', 14]], boll: [['Periyot', 20], ['Sapma', 2]], kelt: [['Periyot', 20], ['ATR çarpanı', 2]], donch: [['Periyot', 20]], cmf: [['Periyot', 20]], aso: [['Periyot', 10]], alpha: [['Çarpan', 1], ['Periyot', 14]], t3: [['Periyot', 8], ['Hacim faktörü', 0.7]] };
const bcParDef = k => { const m = k.match(/^(sma|ema|wma|hma)(\d+)$/); return m ? [['Periyot', +m[2]]] : BC_PAR[k] || null; };
const bcPar = k => { const d = bcParDef(k); if (!d) return []; const v = (store.get('pvx.bcPar', {}) || {})[k] || []; return d.map((x, i) => { const n = +v[i]; return isFinite(n) && n > 0 ? n : x[1]; }); };
const bcOver = (k, g) => /bant|trend|ortalama/i.test(g) || k === 'vwap';
const bcCat = g => /hacim|para/i.test(g) ? 'Hacim' : /osil/i.test(g) ? 'Momentum' : /oynak|güç/i.test(g) ? 'Volatilite' : /ortalama/i.test(g) ? 'Ortalama' : 'Trend';
function bcIndUp(box) {
  const m = $('.bc-indw:not(.bc-maw) .bc-indm', box); if (!m || !$('.bc-ich', m)) return;
  const q = $('.bc-indq input', m); let cat = '';
  const apply = () => { const t = q.value.toLocaleLowerCase('tr').trim(); $$('label', m).forEach(l => { l.hidden = (!!t && !l.dataset.q.includes(t)) || (!!cat && l.dataset.cat !== cat); }); $$('.bc-indg', m).forEach(g => { g.hidden = !$$('label:not([hidden])', g).length; }); };
  q.addEventListener('input', apply);
  $('.bc-ich', m).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cat = b.dataset.cat; $$('.bc-ich button', m).forEach(x => x.classList.toggle('on', x === b)); apply(); });
  const nmOf = i => { const n = i.closest('label').dataset.n.replace(/\s*[(–].*$/, '').replace(/\s*\d+$/, '').trim(), pv = bcPar(i.value); return esc(n) + (pv.length ? ` <small>${pv.join(', ')}</small>` : ''); };
  const ren = () => { const on = $$('label:not(.bc-volr) input:checked', m); $('.bc-ionl', m).innerHTML = on.length ? on.map(i => `<span><i style="background:${(bcIndOf(i.value) || [0, 0, '#2962ff'])[2]}"></i>${nmOf(i)}${bcParDef(i.value) ? `<button type="button" class="bc-pb" data-par="${i.value}" aria-label="Ayarlar" title="Ayarlar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></button>` : ''}<button type="button" data-off="${i.value}" aria-label="Kaldır" title="Kaldır">×</button></span>`).join('') + '<div class="bc-pf" hidden></div>' : '<small>Açık gösterge yok. Aşağıdan anahtarla aç.</small>'; };
  const vol = $('.bc-vol', m); if (vol) vol.addEventListener('change', e => { e.stopPropagation(); store.set('pvx.lwVol', vol.checked); const any = $('label:not(.bc-volr) input', m); if (any) any.dispatchEvent(new Event('change', { bubbles: true })); });
  const reapply = k => { const i = $(`label input[value="${k}"]`, m); if (i) i.dispatchEvent(new Event('change', { bubbles: true })); };
  m.addEventListener('change', () => setTimeout(ren, 0));
  ['change', 'input'].forEach(t => $('.bc-ionl', m).addEventListener(t, e => { if (e.target.closest('.bc-pf')) e.stopPropagation(); }));
  $('.bc-ionl', m).addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.bc-pf')) { e.preventDefault(); const ok = $('.bc-pf [data-pa="ok"]', m); if (ok) ok.click(); } });
  $('.bc-ionl', m).addEventListener('click', e => {
    const pb = e.target.closest('[data-par]');
    if (pb) { e.preventDefault(); const k = pb.dataset.par, f = $('.bc-pf', m), d = bcParDef(k), v = bcPar(k); if (!f) return; if (!f.hidden && f.dataset.k === k) { f.hidden = true; return; }
      f.dataset.k = k; f.hidden = false; f.innerHTML = `<b>${nmOf($(`label input[value="${k}"]`, m))}</b>` + d.map((x, j) => `<label>${esc(x[0])}<input type="number" min="0.1" max="500" step="${String(x[1]).includes('.') || k === 'boll' && j === 1 || k === 'alpha' && j === 0 ? '0.1' : '1'}" value="${v[j]}"></label>`).join('') + '<div><button type="button" class="btn small" data-pa="ok">Uygula</button><button type="button" class="btn small ghost" data-pa="def">Varsayılan</button></div>';
      return; }
    const pa = e.target.closest('[data-pa]');
    if (pa) { e.preventDefault(); const f = $('.bc-pf', m), k = f.dataset.k, P = Object.assign({}, store.get('pvx.bcPar', {}) || {}); if (pa.dataset.pa === 'def') delete P[k]; else P[k] = $$('input', f).map(x => +x.value); store.set('pvx.bcPar', P); f.hidden = true; reapply(k); return; }
    const b = e.target.closest('[data-off]'); if (!b) return; e.preventDefault(); const i = $(`label input[value="${b.dataset.off}"]`, m); if (i) { i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); } });
  ren();
  const dw = m.closest('details');
  if (dw) dw.addEventListener('toggle', () => { m.style.transform = ''; if (!dw.open) return; const r = m.getBoundingClientRect(), vw = document.documentElement.clientWidth; let dx = 0; if (r.right > vw - 8) dx = vw - 8 - r.right; if (r.left + dx < 8) dx = 8 - r.left; if (dx) m.style.transform = `translateX(${dx}px)`; });
}
function bcIndMenu(st, ma) {
  const G = BC_IND.filter(([g]) => !!ma === BC_MAG(g));
  if (ma) return `<details class="bc-indw bc-maw"><summary><svg class="bc-fx" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-1 5-9 9-9s5 5 9 3"/><path d="M3 20c5-2 7-6 10-6s5 2 8 1" opacity=".55"/></svg><span class="bc-indl">Ortalamalar</span><b class="bc-man"></b></summary><div class="bc-indm bc-mam">${G.map(([g, L]) => `<div class="bc-indg"><span>${g}</span>${L.map(([k, l, c]) => `<label data-q="${esc((l + ' ' + k).toLocaleLowerCase('tr'))}"><input type="checkbox" value="${k}"${st.ind.includes(k) ? ' checked' : ''}><i data-ck="${k}" title="Rengi değiştir" style="background:${bcIndOf(k)[2]}"></i>${l}</label>`).join('')}</div>`).join('')}</div></details>`;
  return `<details class="bc-indw"><summary><svg class="bc-fx" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18c3 0 3-12 6-12M5 11h5M13 9l6 8M19 9l-6 8"/></svg><span class="bc-indl">Göstergeler</span><b class="bc-indn"></b></summary><div class="bc-indm"><div class="bc-indq"><input type="search" placeholder="Gösterge ara (RSI, MACD…)" aria-label="Gösterge ara"><button type="button" class="bc-indc">Temizle</button></div><div class="bc-ion"><b>Grafikteki göstergeler</b><div class="bc-ionl"></div></div><label class="bc-volr" data-q="hacim volume çubuk"><input type="checkbox" class="bc-vol"${store.get('pvx.lwVol', true) !== false ? ' checked' : ''}><span class="bc-nm">Hacim <small>grafiğin altında çubuklar</small></span><s class="bc-sw" aria-hidden="true"></s></label><div class="bc-auto"><b>Otomatik çiz</b>${[['sr', 'Destek / direnç'], ['atl', 'Trend'], ['afib', 'Fibonacci'], ['pat', 'Formasyon']].map(([k2, t]) => `<button type="button" data-srk="${k2}" class="${(st.ind || []).includes(k2) ? 'on' : ''}">${t}</button>`).join('')}</div><div class="bc-ich" role="group" aria-label="Kategori"><button type="button" class="on" data-cat="">Tümü</button>${[...new Set(G.map(([g]) => bcCat(g)))].map(c => `<button type="button" data-cat="${c}">${c}</button>`).join('')}</div>${G.map(([g, L]) => `<div class="bc-indg"><span>${g}</span>${L.map(([k, l, c]) => `<label data-cat="${bcCat(g)}" data-n="${esc(l)}" data-q="${esc((l + ' ' + k + ' ' + g).toLocaleLowerCase('tr'))}"><input type="checkbox" value="${k}"${st.ind.includes(k) ? ' checked' : ''}><i data-ck="${k}" title="Rengi değiştir" style="background:${bcIndOf(k)[2]}"></i><span class="bc-nm">${l}</span><em>${bcCat(g)}${bcOver(k, g) ? '' : ' · ayrı panel'}</em><s class="bc-sw" aria-hidden="true"></s></label>`).join('')}</div>`).join('')}<p class="note">Karşılaştırma açıkken göstergeler gizlenir.</p></div></details>`;
}
// --- dizi yardımcıları: başta boş (null) olabilen seriler ---
const nulls = n => Array(n).fill(null);
function offs(a, fn) { const f = a.findIndex(v => v != null); if (f < 0) return nulls(a.length); return nulls(f).concat(fn(a.slice(f))); }
function smaA(a, n) { return offs(a, b => { const o = nulls(b.length); let s = 0; for (let i = 0; i < b.length; i++) { s += b[i]; if (i >= n) s -= b[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }); }
function emaA(a, n) { return offs(a, b => { const o = nulls(b.length), k = 2 / (n + 1); let e = null, s = 0; for (let i = 0; i < b.length; i++) { if (e == null) { s += b[i]; if (i === n - 1) o[i] = e = s / n; } else o[i] = e = b[i] * k + e * (1 - k); } return o; }); }
function rmaA(a, n) { return offs(a, b => { const o = nulls(b.length); let e = null, s = 0; for (let i = 0; i < b.length; i++) { if (e == null) { s += b[i]; if (i === n - 1) o[i] = e = s / n; } else o[i] = e = (e * (n - 1) + b[i]) / n; } return o; }); }
function wmaA(a, n) { return offs(a, b => { const o = nulls(b.length), d = n * (n + 1) / 2; for (let i = n - 1; i < b.length; i++) { let s = 0; for (let j = 0; j < n; j++) s += b[i - j] * (n - j); o[i] = s / d; } return o; }); }
function hmaA(a, n) { const h = wmaA(a, Math.round(n / 2)), f = wmaA(a, n); return wmaA(a.map((_, i) => h[i] != null && f[i] != null ? 2 * h[i] - f[i] : null), Math.round(Math.sqrt(n))); }
function sdA(a, n, m) { return a.map((_, i) => { if (m[i] == null) return null; let q = 0; for (let j = i - n + 1; j <= i; j++) q += (a[j] - m[i]) ** 2; return Math.sqrt(q / n); }); }
function hhA(a, n) { return a.map((_, i) => i < n - 1 ? null : Math.max(...a.slice(i - n + 1, i + 1))); }
function llA(a, n) { return a.map((_, i) => i < n - 1 ? null : Math.min(...a.slice(i - n + 1, i + 1))); }
function trA(h, l, c) { return c.map((_, i) => i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]); }
const zip2 = (a, b, f) => a.map((v, i) => v != null && b[i] != null ? f(v, b[i], i) : null);
const shift = (a, k) => k > 0 ? nulls(k).concat(a.slice(0, a.length - k)) : a.slice(-k).concat(nulls(-k));
function rsiA(a, n = 14) {
  return offs(a, b => {
    const o = nulls(b.length); if (b.length <= n) return o;
    let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = b[i] - b[i - 1]; d > 0 ? g += d : l -= d; } g /= n; l /= n;
    o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    for (let i = n + 1; i < b.length; i++) { const d = b[i] - b[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
    return o;
  });
}
function stochK(c, h, l, n) { const H = hhA(h, n), L = llA(l, n); return c.map((v, i) => H[i] == null ? null : H[i] === L[i] ? 50 : (v - L[i]) / (H[i] - L[i]) * 100); }
function psarA(h, l) {
  const n = h.length, o = nulls(n); if (n < 3) return o;
  let up = h[1] >= h[0], af = 0.02, ep = up ? h[1] : l[1], sar = up ? l[0] : h[0];
  for (let i = 1; i < n; i++) {
    sar = sar + af * (ep - sar);
    if (up) { sar = Math.min(sar, l[i - 1], i > 1 ? l[i - 2] : l[i - 1]); if (l[i] < sar) { up = false; sar = ep; ep = l[i]; af = 0.02; } else if (h[i] > ep) { ep = h[i]; af = Math.min(0.2, af + 0.02); } }
    else { sar = Math.max(sar, h[i - 1], i > 1 ? h[i - 2] : h[i - 1]); if (h[i] > sar) { up = true; sar = ep; ep = h[i]; af = 0.02; } else if (l[i] < ep) { ep = l[i]; af = Math.min(0.2, af + 0.02); } }
    o[i] = sar;
  }
  return o;
}
function superA(h, l, c, n = 10, m = 3) {
  const atr = rmaA(trA(h, l, c), n), U = nulls(c.length), D = nulls(c.length), V = nulls(c.length);
  let fu = null, fd = null, dir = 1;
  for (let i = 0; i < c.length; i++) {
    if (atr[i] == null) continue;
    const hl = (h[i] + l[i]) / 2, bu = hl + m * atr[i], bd = hl - m * atr[i];
    fu = fu == null || bu < fu || c[i - 1] > fu ? bu : fu;
    fd = fd == null || bd > fd || c[i - 1] < fd ? bd : fd;
    if (dir === 1 && c[i] < fd) dir = -1; else if (dir === -1 && c[i] > fu) dir = 1;
    V[i] = dir === 1 ? fd : fu; (dir === 1 ? D : U)[i] = V[i];
  }
  // renk değişiminde çizgi kopmasın
  for (let i = 1; i < c.length; i++) { if (D[i] != null && D[i - 1] == null && U[i - 1] != null) D[i - 1] = U[i - 1]; if (U[i] != null && U[i - 1] == null && D[i - 1] != null) U[i - 1] = D[i - 1]; }
  return [D, U, V];
}
// ekrandaki noktalarla aynı periyotta (günlük / haftalık / aylık) tüm geçmişten hesaplanır
function bcInd(st, main, key, gs) {
  const on = (st.ind || []).filter(k => bcIndOf(k)); if (!on.length) return null;
  const A = [];
  for (let k = 0; k < main.t.length; k++) {
    const g = key(main.t[k]), L = A[A.length - 1], hi = main.o ? main.h[k] : main.c[k], lo = main.o ? main.l[k] : main.c[k];
    const vv = main.v ? (main.v[k] || 0) : 0, op = main.o ? main.o[k] : (k ? main.c[k - 1] : main.c[k]);
    if (L && L.g === g) { L.c = main.c[k]; if (hi > L.h) L.h = hi; if (lo < L.l) L.l = lo; L.v += vv; } else A.push({ g, c: main.c[k], h: hi, l: lo, o: op, v: vv });
  }
  const c = A.map(x => x.c), h = A.map(x => x.h), l = A.map(x => x.l), o = A.map(x => x.o), v = A.map(x => x.v), ix = new Map(A.map((x, i) => [x.g, i]));
  const pick = arr => gs.map(g => { const i = ix.get(g); return i == null ? null : arr[i]; });
  const r = { ov: [], fills: [], panes: [] };
  const ov = (k, name, col, v, o = {}) => r.ov.push(Object.assign({ k, name, col, v: pick(v), leg: 1 }, o));
  const band = (k, nm, col, U, M, D, fill) => { const u = pick(U), d = pick(D); if (fill) r.fills.push({ u, d, col: fill }); if (M) ov(k, nm + ' orta', col, M, { dash: 1 }); r.ov.push({ k, name: nm + ' üst', col, v: u }, { k, name: nm + ' alt', col, v: d }); };
  const pane = (k, lines, o = {}) => r.panes.push(Object.assign({ k, name: (() => { const n = bcIndOf(k)[1], pv = bcPar(k); return pv.length && (store.get('pvx.bcPar', {}) || {})[k] ? n.replace(/\s*\(.*\)\s*$/, '') + ' (' + pv.join(', ') + ')' : n; })(), lines: lines.map(([nm, v, col]) => ({ nm, v: pick(v), col })), hist: o.hist ? pick(o.hist) : null, lo: null, hi: null, guides: [], dig: 2 }, o, { hist: o.hist ? pick(o.hist) : null }));
  const bb = () => { const [n, q] = bcPar('boll'), m = smaA(c, n), sd = sdA(c, n, m); return [zip2(m, sd, (a, b) => a + q * b), m, zip2(m, sd, (a, b) => a - q * b)]; };
  for (const k of on) {
    const col = bcIndOf(k)[2], nm = bcIndOf(k)[1];
    let m;
    if ((m = k.match(/^(sma|ema|wma|hma)(\d+)$/))) { const n = bcPar(k)[0]; ov(k, m[1].toUpperCase() + ' ' + n, col, { sma: smaA, ema: emaA, wma: wmaA, hma: hmaA }[m[1]](c, n)); }
    else if (k === 'boll') { const [u, mm, d] = bb(); band(k, 'BB', col, u, mm, d, 'rgba(100,116,139,.09)'); }
    else if (k === 'kelt') { const [n, q] = bcPar(k), mm = emaA(c, n), at = rmaA(trA(h, l, c), 10); band(k, 'Keltner', col, zip2(mm, at, (a, b) => a + q * b), mm, zip2(mm, at, (a, b) => a - q * b), 'rgba(8,145,178,.07)'); }
    else if (k === 'donch') { const n = bcPar(k)[0], U = hhA(h, n), D = llA(l, n); band(k, 'Donchian', col, U, zip2(U, D, (a, b) => (a + b) / 2), D, 'rgba(37,99,235,.06)'); }
    else if (k === 'env') { const mm = smaA(c, 20); band(k, 'Zarf', col, mm.map(v => v == null ? null : v * 1.05), mm, mm.map(v => v == null ? null : v * 0.95), null); }
    else if (k === 'ichi') {
      const mid = n => zip2(hhA(h, n), llA(l, n), (a, b) => (a + b) / 2), cv = mid(9), bs = mid(26), sa = shift(zip2(cv, bs, (a, b) => (a + b) / 2), 26), sb = shift(mid(52), 26);
      r.fills.push({ u: pick(sa), d: pick(sb), col: 'rgba(22,163,74,.10)' });
      ov(k, 'Tenkan', '#2563eb', cv); ov(k, 'Kijun', '#dc2626', bs); ov(k, 'Span A', '#16a34a', sa, { leg: 0 }); ov(k, 'Span B', '#dc2626', sb, { leg: 0, op: 0.6 }); ov(k, 'Chikou', '#16a34a', shift(c, -26), { leg: 0, op: 0.7 });
    }
    else if (k === 'psar') ov(k, 'SAR', col, psarA(h, l), { dots: 1 });
    else if (k === 'st') { const [D, U, V] = superA(h, l, c); const v = pick(V); r.ov.push({ k, name: 'SuperTrend', col: 'var(--up)', v: pick(D), leg: 1, vv: v, w: 1.8 }, { k, name: 'SuperTrend', col: 'var(--down)', v: pick(U), w: 1.8 }); }
    else if (k === 'rsi') pane(k, [['RSI ' + bcPar(k)[0], rsiA(c, bcPar(k)[0]), col]], { lo: 0, hi: 100, guides: [30, 70], dig: 1, ob: [70, 30] });
    else if (k === 'stoch') { const [n, q] = bcPar(k), K = smaA(stochK(c, h, l, n), 1), D = smaA(K, q); pane(k, [['%K', K, col], ['%D', D, '#f59e0b']], { lo: 0, hi: 100, guides: [20, 80], dig: 1, ob: [80, 20] }); }
    else if (k === 'srsi') { const rs = rsiA(c), st0 = offs(rs, b => stochK(b, b, b, 14)), K = smaA(st0, 3), D = smaA(K, 3); pane(k, [['%K', K, col], ['%D', D, '#f59e0b']], { lo: 0, hi: 100, guides: [20, 80], dig: 1, ob: [80, 20] }); }
    else if (k === 'macd') { const [f0, s0, g0] = bcPar(k), e1 = emaA(c, f0), e2 = emaA(c, s0), mc = zip2(e1, e2, (a, b) => a - b), sg = emaA(mc, g0); pane(k, [['MACD', mc, '#2563eb'], ['Sinyal', sg, '#f59e0b']], { hist: zip2(mc, sg, (a, b) => a - b), guides: [0] }); }
    else if (k === 'cci') { const N = bcPar(k)[0], tp = c.map((v, i) => (v + h[i] + l[i]) / 3), sm = smaA(tp, N); pane(k, [['CCI', tp.map((v, i) => { if (sm[i] == null) return null; let d = 0; for (let j = i - N + 1; j <= i; j++) d += Math.abs(tp[j] - sm[i]); d /= N; return d ? (v - sm[i]) / (0.015 * d) : 0; }), col]], { guides: [-100, 100], dig: 1, ob: [100, -100] }); }
    else if (k === 'wr') { const H = hhA(h, bcPar(k)[0]), L = llA(l, bcPar(k)[0]); pane(k, [['%R', c.map((v, i) => H[i] == null ? null : H[i] === L[i] ? -50 : (H[i] - v) / (H[i] - L[i]) * -100), col]], { lo: -100, hi: 0, guides: [-80, -20], dig: 1, ob: [-20, -80] }); }
    else if (k === 'ao') { const hl = h.map((v, i) => (v + l[i]) / 2); pane(k, [], { hist: zip2(smaA(hl, 5), smaA(hl, 34), (a, b) => a - b), guides: [0], hcol: 'chg' }); }
    else if (k === 'uo') {
      const bp = c.map((v, i) => v - Math.min(l[i], i ? c[i - 1] : l[i])), tr = c.map((v, i) => Math.max(h[i], i ? c[i - 1] : h[i]) - Math.min(l[i], i ? c[i - 1] : l[i]));
      const av = n => c.map((_, i) => { if (i < n) return null; let a = 0, b = 0; for (let j = i - n + 1; j <= i; j++) { a += bp[j]; b += tr[j]; } return b ? a / b : 0; });
      const a7 = av(7), a14 = av(14), a28 = av(28);
      pane(k, [['UO', c.map((_, i) => a28[i] == null ? null : 100 * (4 * a7[i] + 2 * a14[i] + a28[i]) / 7), col]], { lo: 0, hi: 100, guides: [30, 70], dig: 1, ob: [70, 30] });
    }
    else if (k === 'cmo') pane(k, [['CMO', c.map((_, i) => { if (i < 9) return null; let u = 0, d = 0; for (let j = i - 8; j <= i; j++) { const x = c[j] - c[j - 1]; x > 0 ? u += x : d -= x; } return u + d ? 100 * (u - d) / (u + d) : 0; }), col]], { lo: -100, hi: 100, guides: [-50, 50], dig: 1, ob: [50, -50] });
    else if (k === 'mom') { const N = bcPar(k)[0]; pane(k, [['Momentum', c.map((v, i) => i < N ? null : v - c[i - N]), col]], { guides: [0] }); }
    else if (k === 'roc') { const N = bcPar(k)[0]; pane(k, [['ROC', c.map((v, i) => i < N ? null : (v / c[i - N] - 1) * 100), col]], { guides: [0] }); }
    else if (k === 'trix') { const t = emaA(emaA(emaA(c, 15), 15), 15); pane(k, [['TRIX', t.map((v, i) => v == null || t[i - 1] == null ? null : (v / t[i - 1] - 1) * 100), col]], { guides: [0], dig: 3 }); }
    else if (k === 'adx') {
      const pdm = h.map((v, i) => { if (!i) return 0; const u = v - h[i - 1], d = l[i - 1] - l[i]; return u > d && u > 0 ? u : 0; }), ndm = h.map((v, i) => { if (!i) return 0; const u = v - h[i - 1], d = l[i - 1] - l[i]; return d > u && d > 0 ? d : 0; });
      const at = rmaA(trA(h, l, c), 14), pd = zip2(rmaA(pdm, 14), at, (a, b) => b ? 100 * a / b : 0), nd = zip2(rmaA(ndm, 14), at, (a, b) => b ? 100 * a / b : 0);
      const adx = rmaA(zip2(pd, nd, (a, b) => a + b ? 100 * Math.abs(a - b) / (a + b) : 0), 14);
      pane(k, [['ADX', adx, '#ea580c'], ['+DI', pd, '#16a34a'], ['−DI', nd, '#dc2626']], { lo: 0, guides: [20], dig: 1 });
    }
    else if (k === 'aroon') { const n = 25, up = c.map((_, i) => { if (i < n) return null; let b = i - n; for (let j = i - n; j <= i; j++) if (h[j] >= h[b]) b = j; return 100 * (n - (i - b)) / n; }), dn = c.map((_, i) => { if (i < n) return null; let b = i - n; for (let j = i - n; j <= i; j++) if (l[j] <= l[b]) b = j; return 100 * (n - (i - b)) / n; }); pane(k, [['Yukarı', up, '#16a34a'], ['Aşağı', dn, '#dc2626']], { lo: 0, hi: 100, guides: [30, 70], dig: 0 }); }
    else if (k === 'dema20') { const e1 = emaA(c, 20), e2 = emaA(e1, 20); ov(k, 'DEMA 20', col, zip2(e1, e2, (a, b) => 2 * a - b)); }
    else if (k === 'tema20') { const e1 = emaA(c, 20), e2 = emaA(e1, 20), e3 = emaA(e2, 20); ov(k, 'TEMA 20', col, e1.map((x, i) => x == null || e2[i] == null || e3[i] == null ? null : 3 * x - 3 * e2[i] + e3[i])); }
    else if (k === 'vwma20') { ov(k, 'VWMA 20', col, c.map((_, i) => { if (i < 19) return null; let a = 0, b = 0; for (let j = i - 19; j <= i; j++) { a += c[j] * v[j]; b += v[j]; } return b ? a / b : null; })); }
    else if (k === 'vwap') { ov(k, 'VWAP 20', col, c.map((_, i) => { if (i < 19) return null; let a = 0, b = 0; for (let j = i - 19; j <= i; j++) { a += (h[j] + l[j] + c[j]) / 3 * v[j]; b += v[j]; } return b ? a / b : null; }), { w: 1 }); }
    else if (k === 'mfi') { const N = bcPar(k)[0], tp = c.map((x, i) => (x + h[i] + l[i]) / 3); pane(k, [['MFI', c.map((_, i) => { if (i < N) return null; let p = 0, q = 0; for (let j = i - N + 1; j <= i; j++) { const f = tp[j] * v[j]; if (tp[j] > tp[j - 1]) p += f; else if (tp[j] < tp[j - 1]) q += f; } return p + q ? 100 * p / (p + q) : 50; }), col]], { lo: 0, hi: 100, guides: [20, 80], dig: 1, ob: [80, 20] }); }
    else if (k === 'cmf' || k === 'ad' || k === 'cho') {
      const mfv = c.map((x, i) => h[i] === l[i] ? 0 : ((x - l[i]) - (h[i] - x)) / (h[i] - l[i]) * v[i]);
      if (k === 'cmf') pane(k, [['CMF', c.map((_, i) => { const N = bcPar(k)[0]; if (i < N - 1) return null; let a = 0, b = 0; for (let j = i - N + 1; j <= i; j++) { a += mfv[j]; b += v[j]; } return b ? a / b : 0; }), col]], { guides: [0], dig: 3 });
      else { let acc = 0; const ad = mfv.map(x => (acc += x)); if (k === 'ad') pane(k, [['A/D', ad, col]], { dig: 0 }); else pane(k, [['Chaikin', zip2(emaA(ad, 3), emaA(ad, 10), (a, b) => a - b), col]], { guides: [0], dig: 0 }); }
    }
    else if (k === 'obv') { let acc = 0; pane(k, [['OBV', c.map((x, i) => (acc += !i ? 0 : x > c[i - 1] ? v[i] : x < c[i - 1] ? -v[i] : 0)), col]], { dig: 0 }); }
    else if (k === 'pvt') { let acc = 0; pane(k, [['PVT', c.map((x, i) => (acc += !i || !c[i - 1] ? 0 : (x - c[i - 1]) / c[i - 1] * v[i])), col]], { dig: 0 }); }
    else if (k === 'efi') pane(k, [['EFI', emaA(c.map((x, i) => i ? (x - c[i - 1]) * v[i] : 0), 13), col]], { guides: [0], dig: 0 });
    else if (k === 'eom') pane(k, [['EOM', smaA(c.map((_, i) => { if (!i || !v[i] || h[i] === l[i]) return 0; const dm = (h[i] + l[i]) / 2 - (h[i - 1] + l[i - 1]) / 2; return dm / (v[i] / 1e6 / (h[i] - l[i])); }), 14), col]], { guides: [0] });
    else if (k === 'piv') {
      const N = 20, P = nulls(c.length), R1 = nulls(c.length), S1 = nulls(c.length), R2 = nulls(c.length), S2 = nulls(c.length);
      for (let s0 = N; s0 < c.length; s0 += N) { let H = -Infinity, L0 = Infinity; for (let j = s0 - N; j < s0; j++) { if (h[j] > H) H = h[j]; if (l[j] < L0) L0 = l[j]; } const C = c[s0 - 1], pp = (H + L0 + C) / 3; for (let j = s0; j < Math.min(c.length, s0 + N); j++) { P[j] = pp; R1[j] = 2 * pp - L0; S1[j] = 2 * pp - H; R2[j] = pp + (H - L0); S2[j] = pp - (H - L0); } }
      ov(k, 'Pivot', col, P, { dash: 1 }); ov(k, 'R1', '#dc2626', R1, { leg: 0 }); ov(k, 'R2', '#dc2626', R2, { leg: 0, op: 0.6 }); ov(k, 'S1', '#16a34a', S1, { leg: 0 }); ov(k, 'S2', '#16a34a', S2, { leg: 0, op: 0.6 });
    }
    else if (k === 'lreg') {
      const N = Math.min(100, c.length), s0 = c.length - N, M = nulls(c.length), U = nulls(c.length), D = nulls(c.length);
      if (N > 10) { let sx = 0, sy = 0, sxy = 0, sxx = 0; for (let j = 0; j < N; j++) { const y = c[s0 + j]; sx += j; sy += y; sxy += j * y; sxx += j * j; } const b = (N * sxy - sx * sy) / (N * sxx - sx * sx), a = (sy - b * sx) / N; let q = 0; for (let j = 0; j < N; j++) q += (c[s0 + j] - (a + b * j)) ** 2; const sd = Math.sqrt(q / N); for (let j = 0; j < N; j++) { M[s0 + j] = a + b * j; U[s0 + j] = M[s0 + j] + 2 * sd; D[s0 + j] = M[s0 + j] - 2 * sd; } }
      band(k, 'Regresyon', col, U, M, D, 'rgba(37,99,235,.06)');
    }
    else if (k === 'vstop') {
      const at = rmaA(trA(h, l, c), 20), out = nulls(c.length); let up = true, ext = c[0], stp = null;
      for (let i = 0; i < c.length; i++) { if (at[i] == null) { ext = up ? Math.max(ext, c[i]) : Math.min(ext, c[i]); continue; } if (up) { ext = Math.max(ext, c[i]); stp = Math.max(stp == null ? -Infinity : stp, ext - 2 * at[i]); if (c[i] < stp) { up = false; ext = c[i]; stp = ext + 2 * at[i]; } } else { ext = Math.min(ext, c[i]); stp = Math.min(stp == null ? Infinity : stp, ext + 2 * at[i]); if (c[i] > stp) { up = true; ext = c[i]; stp = ext - 2 * at[i]; } } out[i] = stp; }
      ov(k, 'VStop', col, out, { dots: 1 });
    }
    else if (k === 'allig') { const md = h.map((x, i) => (x + l[i]) / 2); ov(k, 'Çene', '#2563eb', shift(rmaA(md, 13), 8)); ov(k, 'Diş', '#dc2626', shift(rmaA(md, 8), 5)); ov(k, 'Dudak', '#16a34a', shift(rmaA(md, 5), 3)); }
    else if (k === 'zz') {
      const pv = [[0, c[0]]]; let dir = 0, ext = 0;
      for (let i = 1; i < c.length; i++) { if (dir >= 0 && h[i] >= h[ext]) { ext = i; } if (dir <= 0 && l[i] <= l[ext]) { ext = i; }
        const last = pv[pv.length - 1][1];
        if (dir >= 0 && h[i] >= last * 1.05 && dir !== 1) { dir = 1; ext = i; }
        else if (dir <= 0 && l[i] <= last * 0.95 && dir !== -1) { dir = -1; ext = i; }
        if (dir === 1 && l[i] <= h[ext] * 0.95) { pv.push([ext, h[ext]]); dir = -1; ext = i; }
        else if (dir === -1 && h[i] >= l[ext] * 1.05) { pv.push([ext, l[ext]]); dir = 1; ext = i; } }
      pv.push([c.length - 1, c[c.length - 1]]);
      const z = nulls(c.length); for (let j = 1; j < pv.length; j++) { const [a, ya] = pv[j - 1], [b, yb] = pv[j]; for (let i = a; i <= b; i++) z[i] = b === a ? yb : ya + (yb - ya) * (i - a) / (b - a); }
      ov(k, 'ZigZag', col, z, { w: 1 });
    }
    else if (k === 'kst') { const rc = n => c.map((x, i) => i < n ? null : (x / c[i - n] - 1) * 100); const K = c.map((_, i) => { const a = smaA(rc(10), 10)[i], b = smaA(rc(15), 10)[i], d = smaA(rc(20), 10)[i], e = smaA(rc(30), 15)[i]; return [a, b, d, e].some(x => x == null) ? null : a + 2 * b + 3 * d + 4 * e; }); pane(k, [['KST', K, col], ['Sinyal', smaA(K, 9), '#f59e0b']], { guides: [0] }); }
    else if (k === 'ppo') { const p0 = zip2(emaA(c, 12), emaA(c, 26), (a, b) => b ? (a - b) / b * 100 : 0), sg = emaA(p0, 9); pane(k, [['PPO', p0, '#2563eb'], ['Sinyal', sg, '#f59e0b']], { hist: zip2(p0, sg, (a, b) => a - b), guides: [0] }); }
    else if (k === 'dpo') { const sm = smaA(c, 20), b = 11; pane(k, [['DPO', c.map((x, i) => i < b || sm[i - b] == null ? null : x - sm[i - b]), col]], { guides: [0] }); }
    else if (k === 'crsi') {
      const r3 = rsiA(c, 3), st0 = []; let run = 0; for (let i = 0; i < c.length; i++) { run = !i ? 0 : c[i] > c[i - 1] ? (run > 0 ? run + 1 : 1) : c[i] < c[i - 1] ? (run < 0 ? run - 1 : -1) : 0; st0.push(run); }
      const rs = rsiA(st0, 2), r1 = c.map((x, i) => i ? (x / c[i - 1] - 1) : null), pr = r1.map((x, i) => { if (i < 101 || x == null) return null; let n = 0; for (let j = i - 100; j < i; j++) if (r1[j] < x) n++; return n; });
      pane(k, [['CRSI', c.map((_, i) => r3[i] == null || rs[i] == null || pr[i] == null ? null : (r3[i] + rs[i] + pr[i]) / 3), col]], { lo: 0, hi: 100, guides: [10, 90], dig: 1, ob: [90, 10] });
    }
    else if (k === 'smi') { const d = c.map((x, i) => i ? x - c[i - 1] : 0), ad = d.map(Math.abs), t = zip2(emaA(emaA(d, 20), 5), emaA(emaA(ad, 20), 5), (a, b) => b ? 100 * a / b : 0); pane(k, [['SMI', t, col], ['Sinyal', emaA(t, 5), '#f59e0b']], { guides: [0], dig: 1 }); }
    else if (k === 'chop') { const tr = trA(h, l, c), H = hhA(h, 14), L = llA(l, 14); pane(k, [['CHOP', c.map((_, i) => { if (H[i] == null || H[i] === L[i]) return null; let s1 = 0; for (let j = i - 13; j <= i; j++) s1 += tr[j]; return 100 * Math.log10(s1 / (H[i] - L[i])) / Math.log10(14); }), col]], { lo: 0, hi: 100, guides: [38.2, 61.8], dig: 1 }); }
    else if (k === 'hv') { const lr = c.map((x, i) => i && c[i - 1] ? Math.log(x / c[i - 1]) : null), ann = Math.sqrt(st.iv === 'H' ? 52 : st.iv === 'A' ? 12 : 252); pane(k, [['HV', lr.map((_, i) => { if (i < 20) return null; let m = 0; for (let j = i - 19; j <= i; j++) m += lr[j]; m /= 20; let q = 0; for (let j = i - 19; j <= i; j++) q += (lr[j] - m) ** 2; return Math.sqrt(q / 19) * ann * 100; }), col]], { lo: 0, dig: 1 }); }
    else if (k === 'rvi') { const sd = c.map((_, i) => { if (i < 9) return null; let m = 0; for (let j = i - 9; j <= i; j++) m += c[j]; m /= 10; let q = 0; for (let j = i - 9; j <= i; j++) q += (c[j] - m) ** 2; return Math.sqrt(q / 10); }); const u = c.map((x, i) => sd[i] == null ? null : i && x > c[i - 1] ? sd[i] : 0), dn = c.map((x, i) => sd[i] == null ? null : i && x < c[i - 1] ? sd[i] : 0), eu = emaA(u, 14), ed = emaA(dn, 14); pane(k, [['RVI', zip2(eu, ed, (a, b) => a + b ? 100 * a / (a + b) : 50), col]], { lo: 0, hi: 100, guides: [50], dig: 1 }); }
    else if (k === 'sr') {
      // dönüş noktalarını (tepe/dip) bulur, yakın olanları bölge olarak birleştirir; en çok test edilen 3 direnç ve 3 destek
      const N = c.length, s0 = Math.max(0, N - 400), w = N > 200 ? 4 : 3, at = smaA(trA(h, l, c), 14)[N - 1] || (c[N - 1] * 0.02), px = c[N - 1], pts = [];
      for (let i = s0 + w; i < N - 1; i++) { let hi = true, lo = true; for (let j = i - w; j <= Math.min(N - 1, i + w); j++) { if (j === i) continue; if (h[j] >= h[i]) hi = false; if (l[j] <= l[i]) lo = false; } if (hi) pts.push([h[i], i]); if (lo) pts.push([l[i], i]); }
      const tol = Math.max(at * 0.6, px * 0.004), G = []; pts.sort((a, b) => a[0] - b[0]);
      for (const p2 of pts) { const g = G[G.length - 1]; if (g && p2[0] - g.s / g.n <= tol) { g.s += p2[0]; g.n++; g.hiP = p2[0]; g.f = Math.min(g.f, p2[1]); g.r = Math.max(g.r, p2[1]); } else G.push({ s: p2[0], n: 1, hiP: p2[0], f: p2[1], r: p2[1] }); }
      G.forEach(g => { g.p = g.s / g.n; g.sc = g.n + 2 * (g.r - s0) / Math.max(1, N - s0); });
      const pickL = arr => arr.sort((a, b) => b.sc - a.sc).slice(0, 3);
      const res = pickL(G.filter(g => g.p > px * 1.002)), sup = pickL(G.filter(g => g.p < px * 0.998));
      [[res, 'Direnç', '#dc2626'], [sup, 'Destek', '#16a34a']].forEach(([L, t, cl]) => L.forEach((g, j) => { const from = Math.max(s0, g.f - 5); ov(k, `${t} ${j + 1}`, cl, c.map((_, i) => i >= from ? g.p : null), { leg: 0, ttl: t + (g.n > 1 ? ` ×${g.n}` : ''), dash: g.n < 3 ? 1 : 0, w: g.n >= 3 ? 1 : 0 }); }));
    }
    else if (k === 'afib') {
      // son 200 mumun en yüksek ve en düşük noktası arasında Fibonacci düzeltme seviyeleri
      const N = c.length, s0 = Math.max(0, N - 200); let ih = s0, il = s0;
      for (let i = s0; i < N; i++) { if (h[i] > h[ih]) ih = i; if (l[i] < l[il]) il = i; }
      const H = h[ih], L = l[il], up = il < ih, from = Math.min(ih, il), FC = { 0: '#787b86', 0.236: '#f23645', 0.382: '#ff9800', 0.5: '#4caf50', 0.618: '#089981', 0.786: '#00bcd4', 1: '#787b86' };
      if (H > L) [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach(f => { const pv = up ? H - (H - L) * f : L + (H - L) * f; ov(k, 'Fib ' + f, FC[f], c.map((_, i) => i >= from ? pv : null), { leg: 0, lbl: String(f).replace('.', ',') + ' (' + pv.toLocaleString('tr-TR', { maximumFractionDigits: pv < 10 ? 4 : 2 }) + ')', dash: f === 0 || f === 1 ? 0 : 1 }); });
    }
    else if (k === 'atl') {
      // yükselen trend: yükselen iki dibi birleştirir; düşen trend: alçalan iki tepeyi birleştirir; sonradan kapanışla kırılmamış en yeni çizgi
      const N = c.length, s0 = Math.max(0, N - 300), w = 5, H2 = [], L2 = [];
      for (let i = s0 + w; i < N - 2; i++) { let hi = true, lo = true; for (let j = i - w; j <= Math.min(N - 1, i + w); j++) { if (j === i) continue; if (h[j] >= h[i]) hi = false; if (l[j] <= l[i]) lo = false; } if (hi) H2.push(i); if (lo) L2.push(i); }
      const at = smaA(trA(h, l, c), 14)[N - 1] || c[N - 1] * 0.02;
      const find = (P, val, rising) => { let best = null;
        for (let b = P.length - 1; b > 0; b--) for (let a = b - 1; a >= 0; a--) { const i1 = P[a], i2 = P[b]; if (i2 - i1 < 10) continue; const y1 = val[i1], y2 = val[i2]; if (rising ? y2 <= y1 : y2 >= y1) continue; const m = (y2 - y1) / (i2 - i1);
          let ok = true, out = 0; for (let i = i1 + 1; i < N; i++) { const y = y1 + m * (i - i1), d = rising ? y - c[i] : c[i] - y; if (d > at * 1.2) { ok = false; break; } if (d > at * 0.25 && ++out > 2) { ok = false; break; } } if (!ok) continue;
          const touch = P.filter(j => j >= i1 && Math.abs(val[j] - (y1 + m * (j - i1))) < at * 0.5).length, sc = touch * 2 + (N - i1) / 40 + (i2 > N - 60 ? 1 : 0);
          if (!best || sc > best.sc) best = { i1, y1, m, sc }; }
        return best; };
      const R = find(L2, l, true), D = find(H2, h, false);
      if (R) ov(k, 'Yükselen trend', '#16a34a', c.map((_, i) => i >= R.i1 ? R.y1 + R.m * (i - R.i1) : null), { leg: 0, ttl: 'Yükselen trend', w: 1 });
      if (D) ov(k, 'Düşen trend', '#dc2626', c.map((_, i) => i >= D.i1 ? D.y1 + D.m * (i - D.i1) : null), { leg: 0, ttl: 'Düşen trend', w: 1 });
    }
    else if (k === 'aso') {
      // Ortalama duyarlılık: mum içi ve son N mumluk grubun alıcı/satıcı payı (%), N periyot ortalaması; alıcı çizgisi satıcıyı kesince AL/SAT
      const N = bcPar(k)[0], GH = hhA(h, N), GL = llA(l, N), bu = nulls(c.length), be = nulls(c.length);
      for (let i = N - 1; i < c.length; i++) { const r1 = h[i] - l[i] || 1, go = o[i - N + 1], r2 = GH[i] - GL[i] || 1;
        bu[i] = (((c[i] - l[i]) + (h[i] - o[i])) / 2 * 100 / r1 + ((c[i] - GL[i]) + (GH[i] - go)) / 2 * 100 / r2) / 2;
        be[i] = (((h[i] - c[i]) + (o[i] - l[i])) / 2 * 100 / r1 + ((GH[i] - c[i]) + (go - GL[i])) / 2 * 100 / r2) / 2; }
      const B = smaA(bu, N), S = smaA(be, N), sig = nulls(c.length);
      for (let i = 1; i < c.length; i++) if (B[i] != null && B[i - 1] != null && S[i - 1] != null) { if (B[i] > S[i] && B[i - 1] <= S[i - 1]) sig[i] = 1; else if (B[i] < S[i] && B[i - 1] >= S[i - 1]) sig[i] = -1; }
      pane(k, [['Alıcı', B, '#16a34a'], ['Satıcı', S, '#dc2626']], { lo: 0, hi: 100, guides: [50], dig: 1 });
      ov(k, 'ASO sinyal', col, nulls(c.length), { leg: 0, sig: pick(sig) });
    }
    else if (k === 'alpha') {
      // AlphaTrend: ATR tabanlı iz süren çizgi; para akışı (MFI, hacim yoksa RSI) 50 üstündeyken yalnızca yükselir, altındayken yalnızca düşer
      const [M, N] = bcPar(k), at = smaA(trA(h, l, c), N), hasV = v.some(x => x > 0), tp = c.map((x, i) => (x + h[i] + l[i]) / 3), rs = rsiA(c, N);
      const mom = c.map((_, i) => { if (!hasV) return rs[i] == null ? null : rs[i] >= 50; if (i < N) return null; let p = 0, q = 0; for (let j = i - N + 1; j <= i; j++) { const f = tp[j] * v[j]; if (tp[j] > tp[j - 1]) p += f; else if (tp[j] < tp[j - 1]) q += f; } return p + q ? p / (p + q) >= 0.5 : true; });
      const A = nulls(c.length);
      for (let i = 0; i < c.length; i++) { if (at[i] == null || mom[i] == null) continue; const up = l[i] - at[i] * M, dn = h[i] + at[i] * M, pv = A[i - 1];
        A[i] = mom[i] ? (pv != null && up < pv ? pv : up) : (pv != null && dn > pv ? pv : dn); }
      const A2 = A.map((x, i) => i < 2 ? null : A[i - 2]), sig = nulls(c.length); let last = 0;
      for (let i = 3; i < c.length; i++) { if (A[i] == null || A2[i] == null || A[i - 1] == null || A2[i - 1] == null) continue;
        if (A[i] > A2[i] && A[i - 1] <= A2[i - 1] && last !== 1) { sig[i] = 1; last = 1; } else if (A[i] < A2[i] && A[i - 1] >= A2[i - 1] && last !== -1) { sig[i] = -1; last = -1; } }
      ov(k, 'AlphaTrend', col, A, { w: 1, sig: pick(sig) }); ov(k, 'AlphaTrend (2 mum önce)', '#dc2626', A2, { leg: 0, dash: 1 });
    }
    else if (k === 't3') { const [N, b] = bcPar(k), e1 = emaA(c, N), e2 = emaA(e1, N), e3 = emaA(e2, N), e4 = emaA(e3, N), e5 = emaA(e4, N), e6 = emaA(e5, N), c1 = -b * b * b, c2 = 3 * b * b + 3 * b * b * b, c3 = -6 * b * b - 3 * b - 3 * b * b * b, c4 = 1 + 3 * b + b * b * b + 3 * b * b;
      ov(k, 'T3 ' + N, col, e6.map((x, i) => x == null || e5[i] == null || e4[i] == null || e3[i] == null ? null : c1 * x + c2 * e5[i] + c3 * e4[i] + c4 * e3[i]), { w: 1 }); }
    else if (k === 'atr') pane(k, [['ATR', rmaA(trA(h, l, c), bcPar(k)[0]), col]], { lo: 0 });
    else if (k === 'bbp') { const [u, , d] = bb(); pane(k, [['%B', c.map((v, i) => u[i] == null || u[i] === d[i] ? null : (v - d[i]) / (u[i] - d[i])), col]], { guides: [0, 1] }); }
    else if (k === 'bbw') { const [u, mm, d] = bb(); pane(k, [['Genişlik', u.map((v, i) => v == null || !mm[i] ? null : (v - d[i]) / mm[i] * 100), col]], { lo: 0, dig: 1 }); }
  }
  return r;
}
const lastOf = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };
const fmtD = (v, d) => v == null || !isFinite(v) ? '—' : (d === 0 ? F[0] : d === 1 ? F[1] : F[2]).format(d === 3 ? Math.round(v * 1000) / 1000 : v);
document.addEventListener('click', e => { if (e.target.matches && e.target.matches('body > input[type=color]')) return; $$('details.bc-indw[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); }); });
/* box içine grafik: ana sembol + isteğe bağlı karşılaştırma seçenekleri */
async function bcShow(id, sym, o = {}) {
  const box = document.getElementById(id); if (!box) return;
  tvPending.delete(id); if (tvObs) tvObs.unobserve(box); delete box.dataset.tvOn;
  const tk = box._bcTok = (box._bcTok || 0) + 1;
  if (!window.LightweightCharts) box.innerHTML = '<div class="lw"><div class="lw-plot"><p class="note lw-wait">Grafik yükleniyor…</p></div></div>';
  if (await loadLW()) { if (box._bcTok === tk) lwShow(box, sym, o); return; }
  if (box._bcTok !== tk) return;
  lwKill(box);
  const st = box._bc = { sym, cmp: new Set(o.cmp || []), list: o.list || [], rng: box._bc?.rng || '1Y', mode: box._bc?.mode || store.get('pvx.bcMode', 'mum'), ind: box._bc?.ind || store.get('pvx.bcInd', []) };
  box.innerHTML = '<div class="bc"><p class="note bc-wait">Grafik yükleniyor…</p></div>';
  if (!mkt.bist) await loadBist();
  const h = await loadBH(sym);
  if (box._bc !== st) return;
  if (!h) {
    box.innerHTML = `<div class="bc"><p class="note bc-wait">${esc(bcNameOf(sym))} için geçmiş fiyat verisi henüz yok. ${mkt.bist?.n?.[sym]?.[3] === 'E' ? 'Borsa yatırım fonlarının günlük kapanışları birikiyor; birkaç gün içinde grafik oluşacak.' : 'Veri her akşam BIST kapanışından sonra güncellenir.'}</p></div>`;
    return;
  }
  st.h = { [sym]: h };
  box.innerHTML = `<div class="bc"><div class="bc-top"><div class="bc-ttl"></div><div class="bc-tools"><label class="bc-type"><span class="sr-only">Grafik türü</span><select aria-label="Grafik türü">${BC_TYPES.filter(([k]) => h.o || !BC_OHLC.has(k)).map(([k, l]) => `<option value="${k}"${k === (h.o || !BC_OHLC.has(st.mode) ? st.mode : 'cizgi') ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${bcIndMenu(st, 1)}${bcIndMenu(st)}${bcSetMenu()}<div class="seg2 bc-rng" role="group" aria-label="Dönem">${BC_RNG.map(([k, l]) => `<button type="button" data-r="${k}" class="${k === st.rng ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="bc-leg"></div><div class="bc-plot"><svg aria-hidden="true"></svg><div class="bc-tip" hidden></div></div>
    ${st.list.length ? `<div class="bc-cmp"><span>Karşılaştır:</span><div class="chips sm">${st.list.filter(s => s !== sym).map(s => `<button type="button" data-c="${s}" class="${st.cmp.has(s) ? 'on' : ''}">+ ${esc(bcNameOf(s))}</button>`).join('')}</div></div>` : ''}
    <p class="bc-src"></p></div>`;
  $('.bc-type select', box).addEventListener('change', e => { st.mode = e.target.value; store.set('pvx.bcMode', st.mode); bcDraw(box); });
  bcSetApply(box); bcSetBind(box);
  $('.bc-indq input', box).addEventListener('input', e => { const q = e.target.value.toLocaleLowerCase('tr').trim(); $$('.bc-indm label', box).forEach(l => { l.hidden = !!q && !l.dataset.q.includes(q); }); $$('.bc-indg', box).forEach(g => { g.hidden = !$$('label', g).some(l => !l.hidden); }); }); bcIndUp(box);
  $('.bc-indc', box).addEventListener('click', () => { $$('.bc-indm:not(.bc-mam) input:checked', box).forEach(x => { x.checked = false; }); st.ind = $$('.bc-indm input:checked', box).map(x => x.value).filter(v => bcIndOf(v)); store.set('pvx.bcInd', st.ind); bcDraw(box); });
  $$('.bc-indm', box).forEach(m => m.addEventListener('change', e => { if (e.target.type !== 'checkbox') return; st.ind = $$('.bc-indm input:checked', box).map(x => x.value).filter(v => bcIndOf(v)); store.set('pvx.bcInd', st.ind); bcDraw(box); }));
  $('.bc-rng', box).addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; st.rng = b.dataset.r; $$('.bc-rng button', box).forEach(x => x.classList.toggle('on', x === b)); bcDraw(box); });
  const cm = $('.bc-cmp', box);
  if (cm) cm.addEventListener('click', async e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const s = b.dataset.c; st.cmp.has(s) ? st.cmp.delete(s) : st.cmp.add(s); b.classList.toggle('on', st.cmp.has(s));
    if (st.cmp.has(s) && !st.h[s]) st.h[s] = await loadBH(s);
    bcDraw(box);
  });
  await Promise.all([...st.cmp].map(async s => { st.h[s] = await loadBH(s); }));
  if (box._bc !== st) return;
  const plot = $('.bc-plot', box);
  plot.addEventListener('mousemove', e => bcHover(box, e.clientX));
  plot.addEventListener('touchmove', e => { if (e.touches[0]) bcHover(box, e.touches[0].clientX); }, { passive: true });
  plot.addEventListener('touchstart', e => { if (e.touches[0]) bcHover(box, e.touches[0].clientX); }, { passive: true });
  plot.addEventListener('mouseleave', () => bcHover(box, null));
  if (window.ResizeObserver && !box._ro) { box._ro = new ResizeObserver(() => box._bc?.geo && bcDraw(box)); box._ro.observe(box); }
  bcDraw(box);
}
/* grafik görünümü: mum renkleri, arka plan, ızgara (bu cihazda saklanır, tüm grafiklere uygulanır) */
var BC_SET_DEF = { up: '#089981', dn: '#f23645', bg: '', grid: true };
var BC_SET_PRE = [['Klasik', '#0f8a5f', '#c8243f'], ['Canlı', '#22ab94', '#f23645'], ['Mavi / turuncu', '#2962ff', '#ff9800'], ['Siyah / beyaz', '#1f2430', '#9aa3b2'], ['Mor / sarı', '#7e57c2', '#e3a008']];
var BC_BG_PRE = [['Tema', ''], ['Beyaz', '#ffffff'], ['Krem', '#fbf7ee'], ['Açık gri', '#f1f3f6'], ['Lacivert', '#131722'], ['Siyah', '#000000']];
function bcSet() { return Object.assign({}, BC_SET_DEF, store.get('pvx.bcSet', {}) || {}); }
function bcHex(v) { return /^#[0-9a-f]{6}$/i.test(v || '') ? v : ''; }
function bcSetMenu() {
  const s = bcSet();
  return `<details class="bc-setw"><summary aria-label="Grafik ayarları" title="Grafik ayarları"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg><span>Görünüm</span></summary>
    <div class="bc-setm"><b>Mum renkleri</b>
      <div class="bc-setr"><label><span>Yükselen</span><input type="color" data-bs="up" value="${s.up}"></label><label><span>Düşen</span><input type="color" data-bs="dn" value="${s.dn}"></label></div>
      <div class="bc-sets">${BC_SET_PRE.map(([l, u, d]) => `<button type="button" data-bsp="${u},${d}" title="${esc(l)}"><i style="background:${u}"></i><i style="background:${d}"></i><span>${esc(l)}</span></button>`).join('')}</div>
      <b>Arka plan</b>
      <div class="bc-setr"><label><span>Renk</span><input type="color" data-bs="bg" value="${bcHex(s.bg) || '#ffffff'}"></label><label class="bc-chk"><input type="checkbox" data-bs="grid"${s.grid ? ' checked' : ''}><span>Izgara çizgileri</span></label></div>
      <div class="bc-sets">${BC_BG_PRE.map(([l, c]) => `<button type="button" data-bsb="${c}" title="${esc(l)}"><i style="background:${c || 'var(--card)'};border:1px solid var(--line)"></i><span>${esc(l)}</span></button>`).join('')}</div>
      <button type="button" class="bc-setx" data-bsr="1">Varsayılana dön</button></div></details>`;
}
function bcSetApply(box) {
  const s = bcSet(), bc = $('.bc', box); if (!bc) return;
  const bg = bcHex(s.bg);
  bc.style.setProperty('--cu', bcHex(s.up) || BC_SET_DEF.up); bc.style.setProperty('--cd', bcHex(s.dn) || BC_SET_DEF.dn);
  const plot = $('.bc-plot', box);
  if (plot) {
    plot.style.setProperty('--up', bcHex(s.up) || BC_SET_DEF.up); plot.style.setProperty('--down', bcHex(s.dn) || BC_SET_DEF.dn);
    plot.style.background = bg || '';
    let dk = null;
    if (bg) { const n = parseInt(bg.slice(1), 16), L = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; dk = L < 0.5; }
    plot.classList.toggle('bc-dk', dk === true); plot.classList.toggle('bc-lt', dk === false);
  }
  bc.classList.toggle('nogrid', !s.grid);
}
function bcSetAll() { $$('.bc').forEach(bc => bcSetApply(bc.parentElement)); $$('.lw').forEach(w => { if (w.parentElement && w.parentElement._lw) lwDraw(w.parentElement); }); }
function bcSetSave(p) { const s = Object.assign(bcSet(), p); store.set('pvx.bcSet', s); bcSetAll(); }
function bcSetBind(box) {
  const m = $('.bc-setw', box); if (!m) return;
  m.addEventListener('input', e => { const k = e.target.dataset.bs; if (!k) return; bcSetSave({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); });
  m.addEventListener('click', e => {
    const p = e.target.closest('[data-bsp]'), b = e.target.closest('[data-bsb]'), r = e.target.closest('[data-bsr]');
    if (p) { const [u, d] = p.dataset.bsp.split(','); bcSetSave({ up: u, dn: d }); $('[data-bs="up"]', m).value = u; $('[data-bs="dn"]', m).value = d; }
    else if (b) { bcSetSave({ bg: b.dataset.bsb }); if (b.dataset.bsb) $('[data-bs="bg"]', m).value = b.dataset.bsb; }
    else if (r) { store.set('pvx.bcSet', {}); bcSetAll(); const s = bcSet(); $('[data-bs="up"]', m).value = s.up; $('[data-bs="dn"]', m).value = s.dn; $('[data-bs="grid"]', m).checked = true; }
  });
}
document.addEventListener('click', e => { $$('.bc-setw[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
function bcDraw(box) {
  const st = box._bc, svg = $('.bc-plot svg', box); if (!st || !svg) return;
  const main = st.h[st.sym], last = main.t[main.t.length - 1];
  const r = BC_RNG.find(x => x[0] === st.rng), y0 = Math.floor(Date.UTC(new Date(last * 864e5).getUTCFullYear(), 0, 1) / 864e5) - 1;
  const from = r[2] ? last - r[2] : y0;
  const ser = [st.sym, ...[...st.cmp].filter(s => s !== st.sym && st.h[s])].map((s, i) => {
    const h = st.h[s], a = []; for (let k = 0; k < h.t.length; k++) if (h.t[k] >= from) a.push([h.t[k], h.c[k]]);
    if (a.length && h.t.indexOf(a[0][0]) > 0) { const k = h.t.indexOf(a[0][0]) - 1; a.unshift([from, h.c[k]]); }
    return { s, col: BC_COL[i % BC_COL.length], a };
  }).filter(x => x.a.length > 1);
  if (!ser.length) return;
  const pct = ser.length > 1;
  ser.forEach(x => { const b = x.a[0][1]; x.v = x.a.map(([t, c]) => [t, pct ? (c / b - 1) * 100 : c]); x.ret = (x.a[x.a.length - 1][1] / b - 1) * 100; });
  // mum: tek seri, mum verisi varsa; çok mum olursa haftalık ya da aylık birleştirilir
  let cd = null, per = '';
  if (!pct && BC_OHLC.has(st.mode) && main.o) {
    const ix = []; for (let k = 0; k < main.t.length; k++) if (main.t[k] >= from) ix.push(k);
    const n = ix.length, key = n <= 150 ? (t => t) : n <= 850 ? (t => Math.floor((t + 3) / 7)) : (t => { const d = new Date(t * 864e5); return d.getUTCFullYear() * 12 + d.getUTCMonth(); });
    per = n <= 150 ? 'Günlük' : n <= 850 ? 'Haftalık' : 'Aylık'; st.aggKey = key;
    cd = [];
    for (const k of ix) {
      const g = key(main.t[k]), last = cd[cd.length - 1];
      if (last && last.g === g) { last.h = Math.max(last.h, main.h[k]); last.l = Math.min(last.l, main.l[k]); last.c = main.c[k]; last.t2 = main.t[k]; }
      else cd.push({ g, t: main.t[k], t2: main.t[k], o: main.o[k], h: main.h[k], l: main.l[k], c: main.c[k] });
    }
    if (cd.length < 2) cd = null;
    else {
      if (st.mode === 'ha') { // Heikin Ashi: ortalamalarla yumuşatılmış mumlar
        let po = null, pc = null;
        cd = cd.map(x => { const c = (x.o + x.h + x.l + x.c) / 4, o = po == null ? (x.o + x.c) / 2 : (po + pc) / 2; po = o; pc = c; return { ...x, o, c, h: Math.max(x.h, o, c), l: Math.min(x.l, o, c) }; });
      }
      ser[0].v = cd.map(x => [x.t, x.c]);
    }
  }
  const akey = cd ? st.aggKey : (t => t);
  const ind = pct ? null : bcInd(st, main, akey, cd ? cd.map(x => x.g) : ser[0].v.map(([t]) => akey(t)));
  const nP = ind ? ind.panes.length : 0;
  if (box._paneN !== nP) { box.style.height = ''; if (nP) box.style.height = (box.clientHeight + nP * BC_PH) + 'px'; box._paneN = nP; }
  { const I = st.ind || [], n = I.filter(k => !bcIsMA(k)).length, m = I.filter(bcIsMA).length, el = $('.bc-indn', box), em = $('.bc-man', box); if (el) el.textContent = n ? ` (${n})` : ''; if (em) em.textContent = m ? ` (${m})` : ''; }
  const W = Math.max(280, $('.bc-plot', box).clientWidth), Ht = Math.max(200 + nP * BC_PH, $('.bc-plot', box).clientHeight), H = Ht - nP * BC_PH, L = 8, R = 64, T = 10, B = 26;
  const t0 = ser[0].v[0][0], t1 = Math.max(...ser.map(x => x.v[x.v.length - 1][0]));
  let mn = Infinity, mx = -Infinity; ser.forEach(x => x.v.forEach(([, v]) => { if (v < mn) mn = v; if (v > mx) mx = v; }));
  if (cd) cd.forEach(x => { if (x.l < mn) mn = x.l; if (x.h > mx) mx = x.h; });
  if (ind) ind.ov.forEach(o => o.v.forEach(v => { if (v != null) { if (v < mn) mn = v; if (v > mx) mx = v; } }));
  const pad = (mx - mn) * 0.06 || Math.abs(mx) * 0.02 || 1; mn -= pad; mx += pad;
  const cw = cd ? (W - L - R) / cd.length : 0, pl = cd ? cw / 2 : 0;
  const X = t => L + pl + (t - t0) / ((t1 - t0) || 1) * (W - L - R - 2 * pl), Y = v => T + (mx - v) / (mx - mn) * (H - T - B);
  const fmtY = v => pct ? (v > 0 ? '+' : '') + F[0].format(v) + '%' : fmtPx(v);
  let g = niceTicks(mn, mx).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="bc-grid"/><text x="${W - R + 6}" y="${(Y(v) + 4).toFixed(1)}" class="bc-ax">${esc(fmtY(v))}</text>`).join('');
  const nX = Math.max(2, Math.min(6, Math.floor((W - L - R) / 110)));
  for (let i = 0; i <= nX; i++) { const t = t0 + (t1 - t0) * i / nX; g += `<text x="${X(t).toFixed(1)}" y="${H - 6}" class="bc-ax" text-anchor="${i === 0 ? 'start' : i === nX ? 'end' : 'middle'}">${esc(r[2] && r[2] <= 92 ? new Date(t * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : bcDate(t))}</text>`; }
  if (pct) g += `<line x1="${L}" x2="${W - R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="bc-zero"/>`;
  if (cd) {
    const bw = Math.max(1, Math.min(14, cw * 0.68)), hol = st.mode === 'bos', bar = st.mode === 'cubuk';
    if (st.mode === 'hlc') { // HLC alanı: kapanışın üstü yeşil, altı kırmızı dolgu
      const P = k => cd.map(x => `${X(x.t).toFixed(1)},${Y(x[k]).toFixed(1)}`), hp = P('h'), lp = P('l'), cp = P('c');
      g += `<polygon points="${hp.join(' ')} ${cp.slice().reverse().join(' ')}" class="bc-area up strong"/><polygon points="${cp.join(' ')} ${lp.slice().reverse().join(' ')}" class="bc-area down strong"/>
        <polyline points="${hp.join(' ')}" fill="none" stroke="var(--up)" stroke-width="1" opacity=".7"/><polyline points="${lp.join(' ')}" fill="none" stroke="var(--down)" stroke-width="1" opacity=".7"/><polyline points="${cp.join(' ')}" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/>`;
    } else cd.forEach(x => {
      const up = x.c >= x.o, xc = X(x.t), cx = xc.toFixed(1), y1 = Y(Math.max(x.o, x.c)), y2 = Y(Math.min(x.o, x.c));
      const wick = `<line x1="${cx}" x2="${cx}" y1="${Y(x.h).toFixed(1)}" y2="${Y(x.l).toFixed(1)}"/>`;
      if (st.mode === 'hl') g += `<g class="${up ? 'cu' : 'cdn'} chl"><line x1="${cx}" x2="${cx}" y1="${Y(x.h).toFixed(1)}" y2="${Y(x.l).toFixed(1)}" stroke-width="${Math.max(1.5, bw * 0.55).toFixed(1)}"/></g>`;
      else if (bar) g += `<g class="${up ? 'cu' : 'cdn'} cb">${wick}<line x1="${(xc - bw / 2).toFixed(1)}" x2="${cx}" y1="${Y(x.o).toFixed(1)}" y2="${Y(x.o).toFixed(1)}"/><line x1="${cx}" x2="${(xc + bw / 2).toFixed(1)}" y1="${Y(x.c).toFixed(1)}" y2="${Y(x.c).toFixed(1)}"/></g>`;
      else g += `<g class="${up ? 'cu' : 'cdn'}${hol && up ? ' hol' : ''}">${wick}<rect x="${(xc - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y2 - y1).toFixed(1)}"/></g>`;
    });
  } else ser.slice().reverse().forEach((x, i) => {
    const pts = x.v.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const xa = X(x.v[0][0]).toFixed(1), xb = X(x.v[x.v.length - 1][0]).toFixed(1), sw = x.s === st.sym ? 2.2 : 1.6;
    if (!pct && st.mode === 'base') { // baseline: dönem başı fiyatın üstü yeşil, altı kırmızı
      const yb = Y(x.v[0][1]).toFixed(1), id = 'bc' + (box.id || 'x') + i;
      g += `<defs><clipPath id="${id}u"><rect x="0" y="0" width="${W}" height="${yb}"/></clipPath><clipPath id="${id}d"><rect x="0" y="${yb}" width="${W}" height="${H}"/></clipPath></defs>
        <line x1="${L}" x2="${W - R}" y1="${yb}" y2="${yb}" class="bc-zero"/>
        <polygon points="${xa},${yb} ${pts} ${xb},${yb}" class="bc-area up strong" clip-path="url(#${id}u)"/><polygon points="${xa},${yb} ${pts} ${xb},${yb}" class="bc-area down strong" clip-path="url(#${id}d)"/>
        <polyline points="${pts}" fill="none" stroke="var(--up)" stroke-width="${sw}" stroke-linejoin="round" clip-path="url(#${id}u)"/><polyline points="${pts}" fill="none" stroke="var(--down)" stroke-width="${sw}" stroke-linejoin="round" clip-path="url(#${id}d)"/>`;
      return;
    }
    if (!pct && st.mode === 'sutun') { // sütunlar: bir önceki kapanışa göre yeşil / kırmızı
      const n = x.v.length, w = Math.max(1, (W - L - R) / n * 0.7);
      x.v.forEach(([t, v], k) => { const up = k === 0 || v >= x.v[k - 1][1], y = Y(v); g += `<rect x="${(X(t) - w / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0.5, H - B - y).toFixed(1)}" fill="${up ? 'var(--up)' : 'var(--down)'}" opacity=".75"/>`; });
      return;
    }
    if (!pct && st.mode === 'adim') { // adım çizgisi: kapanışlar arasında basamak
      const sp = x.v.map(([t, v], k) => k ? `${X(t).toFixed(1)},${Y(x.v[k - 1][1]).toFixed(1)} ${X(t).toFixed(1)},${Y(v).toFixed(1)}` : `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
      g += `<polyline points="${sp}" fill="none" stroke="${x.ret >= 0 ? 'var(--up)' : 'var(--down)'}" stroke-width="${sw}"/>`;
      return;
    }
    if (!pct && st.mode !== 'isaret') { const up = x.ret >= 0; g += `<polygon points="${xa},${H - B} ${pts} ${xb},${H - B}" class="bc-area ${up ? 'up' : 'down'}${st.mode === 'alan' ? ' strong' : ''}"/>`; }
    g += `<polyline points="${pts}" fill="none" stroke="${pct ? x.col : (x.ret >= 0 ? 'var(--up)' : 'var(--down)')}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    if (!pct && st.mode === 'isaret') { const n = x.v.length, every = Math.max(1, Math.ceil(n / 120)); x.v.forEach(([t, v], k) => { if (k % every === 0 || k === n - 1) g += `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.4" fill="var(--card)" stroke="${x.ret >= 0 ? 'var(--up)' : 'var(--down)'}" stroke-width="1.4"/>`; }); }
  });
  if (ind) { // göstergeler
    const xs = (cd ? cd.map(x => x.t) : ser[0].v.map(([t]) => t)).map(X);
    const path = (arr, Yf) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + xs[i].toFixed(1) + ',' + Yf(v).toFixed(1); pen = true; }); return d; };
    ind.fills.forEach(f => { const ii = f.u.map((v, i) => v != null && f.d[i] != null ? i : -1).filter(i => i >= 0); if (ii.length > 1) g += `<polygon points="${ii.map(i => xs[i].toFixed(1) + ',' + Y(f.u[i]).toFixed(1)).join(' ')} ${ii.slice().reverse().map(i => xs[i].toFixed(1) + ',' + Y(f.d[i]).toFixed(1)).join(' ')}" fill="${f.col}"/>`; });
    ind.ov.forEach(o => {
      if (o.dots) { const r0 = Math.max(1, Math.min(2.4, (W - L - R) / xs.length * 0.3)); o.v.forEach((v, i) => { if (v != null) g += `<circle cx="${xs[i].toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${r0.toFixed(1)}" fill="${o.col}"/>`; }); return; }
      g += `<path d="${path(o.v, Y)}" fill="none" stroke="${o.col}" stroke-width="${o.w || (o.leg ? 1.5 : 1)}"${o.dash ? ' stroke-dasharray="4 3"' : ''}${o.op ? ` opacity="${o.op}"` : ''}/>`;
    });
    let y0 = H;
    ind.panes.forEach(p => {
      const top = y0 + 20, bot = y0 + BC_PH - 6;
      const all = [...p.lines.flatMap(x => x.v), ...(p.hist || []), ...p.guides].filter(v => v != null && isFinite(v));
      let lo = p.lo != null ? p.lo : Math.min(...all), hi = p.hi != null ? p.hi : Math.max(...all);
      if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
      if (hi === lo) hi = lo + 1;
      const Yp = v => bot - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (bot - top);
      g += `<line x1="${L}" x2="${W - R}" y1="${y0 + 2}" y2="${y0 + 2}" class="bc-grid"/>`;
      p.guides.forEach(v => { if (v < lo || v > hi) return; g += `<line x1="${L}" x2="${W - R}" y1="${Yp(v).toFixed(1)}" y2="${Yp(v).toFixed(1)}" class="bc-zero"/><text x="${W - R + 6}" y="${(Yp(v) + 4).toFixed(1)}" class="bc-ax">${F[0].format(v)}</text>`; });
      if (p.hist) {
        const bw2 = Math.max(1, (W - L - R) / xs.length * 0.6), z = Yp(Math.max(lo, Math.min(hi, 0)));
        p.hist.forEach((v, i) => { if (v == null) return; const y = Yp(v), up = p.hcol === 'chg' ? (i === 0 || p.hist[i - 1] == null || v >= p.hist[i - 1]) : v >= 0; g += `<rect x="${(xs[i] - bw2 / 2).toFixed(1)}" y="${Math.min(y, z).toFixed(1)}" width="${bw2.toFixed(1)}" height="${Math.max(0.5, Math.abs(z - y)).toFixed(1)}" fill="${up ? 'var(--up)' : 'var(--down)'}" opacity=".5"/>`; });
      }
      p.lines.forEach(x => { g += `<path d="${path(x.v, Yp)}" fill="none" stroke="${x.col}" stroke-width="1.4"/>`; });
      const lv = p.lines.length ? lastOf(p.lines[0].v) : lastOf(p.hist || []);
      const cls = v => !p.ob || v == null ? '' : v >= p.ob[0] ? 'down-t' : v <= p.ob[1] ? 'up-t' : '';
      const vals = p.lines.length ? p.lines.map((x, j) => `<tspan fill="${x.col}"${j === 0 && p.ob ? ` class="${cls(lv)}"` : ''}>${fmtD(lastOf(x.v), p.dig)}</tspan>`).join(' ') : `<tspan class="${lv >= 0 ? 'up-t' : 'down-t'}">${fmtD(lv, p.dig)}</tspan>`;
      g += `<text x="${L + 2}" y="${y0 + 15}" class="bc-ax bc-pn">${esc(p.name)} ${vals}</text>`;
      y0 += BC_PH;
    });
  }
  g += '<g class="bc-hov"></g>';
  svg.setAttribute('viewBox', `0 0 ${W} ${Ht}`); svg.setAttribute('width', W); svg.setAttribute('height', Ht);
  svg.innerHTML = g;
  st.geo = { ser, X, Y, W, H, L, R, T, B, t0, t1, pct, fmtY, cd, ind };
  $('.bc-src', box).textContent = (cd ? `${per} ${(BC_TYPES.find(t => t[0] === st.mode) || [0, 'mum'])[1].toLocaleLowerCase('tr')}` : 'Günlük kapanış') + ' · Kaynak: İş Yatırım' + (main.o ? ', Yahoo Finance' : '') + ' ve TradingView (gecikmeli)';
  const m = ser[0], lv = m.a[m.a.length - 1][1];
  $('.bc-ttl', box).innerHTML = `<b>${esc(bcNameOf(st.sym))}</b><span class="bc-last">${fmtPx(lv)}${mkt.bist?.n?.[st.sym]?.[3] === 'X' ? '' : ' ₺'}</span><span class="chg ${m.ret >= 0 ? 'up' : 'down'}">${fmtPct(m.ret)}</span><small>${esc(r[1])}</small>`;
  $('.bc-leg', box).innerHTML = pct ? ser.map(x => `<span><i style="background:${x.col}"></i>${esc(bcNameOf(x.s))} <b class="${x.ret >= 0 ? 'up-t' : 'down-t'}">${fmtPct(x.ret)}</b></span>`).join('')
    : ind ? ind.ov.filter(o => o.leg).map(o => `<span><i style="background:${o.col}"></i>${esc(o.name)} <b>${fmtPx(lastOf(o.vv || o.v))}</b></span>`).join('') : '';
}
function bcHover(box, cx) {
  const st = box._bc, geo = st?.geo, tip = $('.bc-tip', box), hov = $('.bc-hov', box); if (!geo || !tip || !hov) return;
  if (cx == null) { tip.hidden = true; hov.innerHTML = ''; return; }
  const rc = $('.bc-plot svg', box).getBoundingClientRect(), x = (cx - rc.left) * geo.W / rc.width;
  const pl = geo.cd ? (geo.W - geo.L - geo.R) / geo.cd.length / 2 : 0;
  const t = geo.t0 + (x - geo.L - pl) / (geo.W - geo.L - geo.R - 2 * pl) * (geo.t1 - geo.t0) + (geo.cd ? 0.5 : 0);
  const pick = v => { let lo = 0, hi = v.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (v[mid][0] <= t) lo = mid; else hi = mid - 1; } return v[lo]; };
  const m = pick(geo.ser[0].v), px = geo.X(m[0]);
  hov.innerHTML = `<line x1="${px}" x2="${px}" y1="${geo.T}" y2="${geo.H - geo.B}" class="bc-cross"/>` + geo.ser.map(s => { const p = pick(s.v); return `<circle cx="${geo.X(p[0])}" cy="${geo.Y(p[1])}" r="3.5" fill="${geo.pct ? s.col : 'var(--bord)'}"/>`; }).join('');
  const c = geo.cd && geo.cd[geo.ser[0].v.indexOf(m)];
  if (c) {
    const ch = (c.c / c.o - 1) * 100;
    hov.innerHTML = `<line x1="${px}" x2="${px}" y1="${geo.T}" y2="${geo.H - geo.B}" class="bc-cross"/>`;
    tip.innerHTML = `<b>${esc(bcDate(c.t, true))}${c.t2 !== c.t ? ' – ' + esc(bcDate(c.t2, true)) : ''}</b>` +
      [['Açılış', c.o], ['En yüksek', c.h], ['En düşük', c.l], ['Kapanış', c.c]].map(([k, v]) => `<span>${k}: <b>${fmtPx(v)}</b></span>`).join('') +
      `<span>Değişim: <em class="${ch >= 0 ? 'up-t' : 'down-t'}">${fmtPct(ch)}</em></span>`;
  } else tip.innerHTML = `<b>${esc(bcDate(m[0], true))}</b>` + geo.ser.map(s => { const p = pick(s.v), raw = s.a[s.v.indexOf(p)][1]; return `<span>${geo.pct ? `<i style="background:${s.col}"></i>` : ''}${esc(bcNameOf(s.s))}: <b>${fmtPx(raw)}</b>${geo.pct ? ` <em class="${p[1] >= 0 ? 'up-t' : 'down-t'}">${fmtPct(p[1])}</em>` : ''}</span>`; }).join('');
  if (geo.ind) {
    const i = geo.ser[0].v.indexOf(m);
    if (i >= 0) tip.innerHTML += geo.ind.ov.filter(o => o.leg && (o.vv || o.v)[i] != null).map(o => `<span><i style="background:${o.col}"></i>${esc(o.name)}: <b>${fmtPx((o.vv || o.v)[i])}</b></span>`).join('') +
      geo.ind.panes.map(p => { const v = p.lines.length ? p.lines.map(x => x.v[i]) : [p.hist && p.hist[i]]; return v[0] == null ? '' : `<span>${esc(p.name.replace(/ \(.*\)/, ''))}: <b>${v.map(x => fmtD(x, p.dig)).join(' · ')}</b></span>`; }).join('');
  }
  tip.hidden = false;
  const w = tip.offsetWidth, left = px / geo.W * rc.width;
  tip.style.left = Math.max(4, Math.min(rc.width - w - 4, left + 12 > rc.width - w ? left - w - 12 : left + 12)) + 'px';
}

/* ======================= ETKİLEŞİMLİ GRAFİK (TradingView Lightweight Charts™, açık kaynak, Apache 2.0) =======================
   BIST hisse, endeks, borsa fonu, dolar, euro ve gram altın: kaydırma, yakınlaştırma, artı imleç, gün içi periyotlar.
   Gün içi mumlar: Yahoo Finance 15 dakikalık (gi dalı, seans içinde yarım saatte bir); günlük: İş Yatırım + Yahoo (live/bh). */
var lwP = null;
function loadLW() {
  if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
  return lwP || (lwP = new Promise(res => {
    const s = document.createElement('script');
    s.src = (location.protocol === 'file:' ? 'https://sinanlafinans.web.app/' : '') + 'js/lwc.min.js?v=5.3.0';
    s.onload = () => res(window.LightweightCharts || null);
    s.onerror = () => { lwP = null; res(null); };
    document.head.appendChild(s);
    setTimeout(() => res(window.LightweightCharts || null), 15000);
  }));
}
const GI_RAW = LIVE_RAW.replace(/live\/$/, 'gi/');
const giCache = {};
function loadGI(s) {
  if (s === 'TUFE' || s === 'XAUTRY' || /^[WC]:/.test(s)) return Promise.resolve(null);
  if (!giCache[s]) giCache[s] = fetchT(`${GI_RAW}${s}.json?v=${Math.floor(Date.now() / 9e5)}`, 20000).then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
    if (!j || !j.c || j.c.length < 2) { setTimeout(() => { delete giCache[s]; }, 6e5); return null; }
    let t = j.t0; const T = [t]; for (const d of j.dt) { t += d * 900; T.push(t); }
    return { T, o: j.o, h: j.h, l: j.l, c: j.c, v: j.v && j.v.length === j.c.length ? j.v : null };
  });
  return giCache[s];
}
// periyotlar (TradingView'deki gibi) ve alttaki dönem düğmeleri: dönem seçilince uygun periyot da seçilir
const LW_IV = [['15', '15 dk', 15], ['30', '30 dk', 30], ['60', '1 saat', 60], ['240', '4 saat', 240], ['G', '1 gün', 0], ['H', '1 hafta', 0], ['A', '1 ay', 0]];
const LW_IVS = { 15: '15d', 30: '30d', 60: '1s', 240: '4s', G: 'G', H: 'H', A: 'A' };
const LW_RNG = [['1G', '1G', 1, '15'], ['5G', '5G', 5, '30'], ['1A', '1A', 31, '60'], ['3A', '3A', 92, 'G'], ['6A', '6A', 183, 'G'], ['YB', 'Bu sene', 0, 'G'], ['1Y', '1Y', 366, 'G'], ['3Y', '3Y', 1096, 'G'], ['5Y', '5Y', 1830, 'H'], ['T', 'Tümü', -1, 'H']];
const LW_RNGT = { '1G': '1 gün', '5G': '5 gün', '1A': '1 ay', '3A': '3 ay', '6A': '6 ay', YB: 'Yılbaşından bu yana', '1Y': '1 yıl', '3Y': '3 yıl', '5Y': '5 yıl', T: 'Tüm geçmiş' };
const LW_TYPES = [['mum', 'Mumlar'], ['bos', 'İçi boş mumlar'], ['ha', 'Heikin Ashi'], ['cubuk', 'Çubuklar'], ['cizgi', 'Çizgi'], ['isaret', 'İşaretli çizgi'], ['adim', 'Adım çizgisi'], ['alan', 'Alan'], ['base', 'Temel çizgi (baseline)'], ['sutun', 'Sütunlar']];
const LW_OHLC = new Set(['mum', 'bos', 'ha', 'cubuk']);
const LW_PH = 118; // gösterge paneli yüksekliği
const lwIntra = iv => /^\d+$/.test(iv);
const lwMon = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
function lwTimeTxt(t, iv) {
  const d = new Date(t * 1000), day = `${d.getUTCDate()} ${lwMon[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
  if (lwIntra(iv)) return `${day} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  if (iv === 'A') return `${lwMon[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return (iv === 'H' ? 'Hafta: ' : '') + new Date(t * 1000).toLocaleDateString('tr-TR', { weekday: iv === 'H' ? undefined : 'short', day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
}
// mumlar: {time (TSİ saatiyle UTC saniye), open, high, low, close, vol}
/* tek tip grafik: ABD hisse/ETF, dünya endeksleri, döviz, emtia (Yahoo günlük geçmişi, wh dalı) ve kripto (Binance) da sitenin kendi grafiğinde */
var WH_RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/wh/';
var lwNm = {};
var whL = null;
function whList() {
  return whL || (whL = fetchT(WH_RAW + '_list.json?v=' + Math.floor(Date.now() / 36e5), 20000).then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
    if (!j || !j.m) { setTimeout(() => { whL = null; }, 3e5); return null; }
    j.us = new Set(j.u || []); return j;
  }));
}
function lwKeyOf(sym, wl) {
  const c = /^BINANCE:([A-Z0-9]+)USDT$/.exec(sym); if (c) return 'C:' + c[1];
  if (!wl) return null;
  if (wl.m[sym]) return 'W:' + wl.m[sym];
  const [ex, t] = sym.includes(':') ? sym.split(':') : ['', sym];
  if (/^(|NASDAQ|NYSE|AMEX|CBOE|BATS|ARCA|NYSEARCA)$/.test(ex) && wl.us.has(t)) return 'W:' + t;
  return null;
}
function lwTv(sym) { return /^FON:/.test(sym) ? sym : /^[WC]:/.test(sym) ? ((lwNm[sym] || {}).tv || sym) : 'BIST:' + sym; }
function lwReg(key, sym) {
  let n = ''; try { n = gwName(sym); } catch { n = ''; }
  const us = /^W:/.test(key) && !key.includes('_');
  lwNm[key] = { tv: sym, n: n || key.slice(2), us };
}
// TradingView sembolü için sitenin grafiği kullanılabiliyorsa anahtarı döner (veri yoksa null: TradingView grafiği açılır)
var LW_ALL = true; // true: ABD, döviz, emtia ve kripto da sitenin grafiğinde açılır
async function lwRoute(sym) {
  if (!LW_ALL) return null;
  const wl = /^BINANCE:/.test(sym) ? null : await whList();
  const key = lwKeyOf(sym, wl); if (!key) return null;
  if (/^C:/.test(key) && !(await bnBars(key.slice(2), 'G'))) return null;
  return key;
}
function lwCmpFor(key) {
  if (!/^W:/.test(key) || key.includes('_')) return [];
  const L = ['W:FOREXCOM_SPXUSD', 'W:FOREXCOM_NSXUSD'];
  lwNm['W:FOREXCOM_SPXUSD'] = lwNm['W:FOREXCOM_SPXUSD'] || { tv: 'FOREXCOM:SPXUSD', n: 'S&P 500' };
  lwNm['W:FOREXCOM_NSXUSD'] = lwNm['W:FOREXCOM_NSXUSD'] || { tv: 'FOREXCOM:NSXUSD', n: 'Nasdaq 100' };
  return whL ? L : [];
}
// bir kutuya grafik: önce sitenin grafiği, olmazsa TradingView
function chartInto(id, sym, tvCfg, isCur) {
  return lwRoute(sym).then(key => {
    if (isCur && !isCur()) return;
    if (key) { lwReg(key, sym); bcShow(id, key, { cmp: [], list: lwCmpFor(key) }); }
    else { const b = document.getElementById(id); if (b) { b._bcTok = (b._bcTok || 0) + 1; lwKill(b); if (b._bc) { b._bc = null; b.innerHTML = ''; } } tv(id, 'advanced-chart', tvCfg()); }
  });
}
var BN_IV = { 15: '15m', 30: '30m', 60: '1h', 240: '4h', G: '1d', H: '1w', A: '1M' };
var bnCache = {};
function bnBars(c, iv) {
  const k = c + ':' + iv, now = Date.now(), ce = bnCache[k];
  if (ce && now - ce.t < 20000) return ce.p;
  const p = (async () => {
    for (const host of ['https://api.binance.com', 'https://data-api.binance.vision']) {
      try {
        const u = `${host}/api/v3/klines?symbol=${c}USDT&interval=${BN_IV[iv] || '1d'}&limit=1000`;
        const r = await fetchT(u, 15000); if (!r.ok) continue;
        let j = await r.json(); if (!Array.isArray(j) || j.length < 2) return null;
        // günlükte tüm geçmiş: 1000'lik sayfalarla geriye doğru (Binance'te işlem başladığı güne kadar)
        for (let pg = 0; iv === 'G' && j.length >= 1000 * (pg + 1) && pg < 6; pg++) {
          try { const r2 = await fetchT(`${u}&endTime=${j[0][0] - 1}`, 15000); if (!r2.ok) break; const j2 = await r2.json(); if (!Array.isArray(j2) || !j2.length) break; j = j2.concat(j); } catch { break; }
        }
        const sh = lwIntra(iv) ? 10800 : 0;
        const out = j.map(x => ({ time: Math.floor(x[0] / 1000) + sh, open: +x[1], high: +x[2], low: +x[3], close: +x[4], vol: +x[5] }));
        out.ohlc = true; out.hasV = true; return out;
      } catch { /* sonraki adres */ }
    }
    return null;
  })();
  bnCache[k] = { t: now, p }; p.then(v => { if (!v) delete bnCache[k]; });
  return p;
}
// ABD hissesinde bugünün mumu: seans açıksa son fiyatla eklenir
function whLive(s, h) {
  const nm = lwNm[s]; if (!h || !nm || !nm.us) return h;
  let x = null; try { x = favInfo('u:' + s.slice(2)); } catch { x = null; }
  if (!x || x.p == null) return h;
  const P = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()), g = k => (P.find(z => z.type === k) || {}).value;
  if (/Sat|Sun/.test(g('weekday')) || +g('hour') * 60 + +g('minute') < 570) return h;
  const day = Math.floor(Date.UTC(+g('year'), +g('month') - 1, +g('day')) / 864e5), L = h.t.length - 1;
  if (day <= h.t[L]) return h;
  const pc = h.c[L], v = x.p; if (!(pc > 0) || Math.abs(v / pc - 1) > 0.5) return h;
  return h.o ? { t: h.t.concat(day), c: h.c.concat(v), o: h.o.concat(pc), h: h.h.concat(Math.max(pc, v)), l: h.l.concat(Math.min(pc, v)), v: h.v ? h.v.concat(0) : null } : { t: h.t.concat(day), c: h.c.concat(v) };
}
async function lwBars(sym, iv) {
  if (/^C:/.test(sym)) return bnBars(sym.slice(2), iv);
  if (/^FON:/.test(sym)) {
    const fp = await loadFP(sym.slice(4)).catch(() => null), M = fpRows(fp), out = [];
    M.forEach((x, i) => {
      const [y, m] = x[0].split('-').map(Number), prev = M[i - 1];
      const o = prev && ayAdd(prev[0], 1) === x[0] ? prev[3] : x[4] != null ? x[3] / (1 + x[4] / 100) : prev ? prev[3] : x[3];
      out.push({ time: Date.UTC(y, m - 1, 1) / 1000, open: o, high: Math.max(o, x[3]), low: Math.min(o, x[3]), close: x[3], vol: 0 });
    });
    out.ohlc = true; out.fund = true;
    return out.length ? out : null;
  }
  if (lwIntra(iv)) {
    const g = await loadGI(sym); if (!g) return null;
    const k = +iv * 60, out = [];
    for (let i = 0; i < g.c.length; i++) {
      const tl = g.T[i] + 10800, day = Math.floor(tl / 86400) * 86400, b = day + Math.floor((tl - day) / k) * k, L = out[out.length - 1];
      if (L && L.time === b) { L.high = Math.max(L.high, g.h[i]); L.low = Math.min(L.low, g.l[i]); L.close = g.c[i]; L.vol += g.v ? g.v[i] : 0; }
      else out.push({ time: b, open: g.o[i], high: g.h[i], low: g.l[i], close: g.c[i], vol: g.v ? g.v[i] : 0 });
    }
    // canlı fiyatla son mumu güncelle (gün içi veri yarım saatte bir gelir)
    const lv = bhLive(sym), L = out[out.length - 1];
    if (lv != null && L && bistT()) {
      const tl = Math.floor(bistT() / 1000) + 10800, day = Math.floor(tl / 86400) * 86400, b = day + Math.floor((tl - day) / k) * k, hm = (tl - day) / 3600, wd = new Date(day * 1000).getUTCDay();
      if (b === L.time) { L.close = lv; L.high = Math.max(L.high, lv); L.low = Math.min(L.low, lv); }
      else if (b > L.time && wd % 6 && hm >= 10 && hm < 18.2 && (sym.length > 6 || Math.abs(lv / L.close - 1) < 0.25)) out.push({ time: b, open: L.close, high: Math.max(L.close, lv), low: Math.min(L.close, lv), close: lv, vol: 0, live: 1 });
    }
    return out.length > 1 ? out : null;
  }
  const h = await loadBH(sym); if (!h) return null;
  const v = h.v || null, out = [];
  const key = iv === 'H' ? (d => Math.floor((d + 3) / 7)) : iv === 'A' ? (d => { const x = new Date(d * 864e5); return x.getUTCFullYear() * 12 + x.getUTCMonth(); }) : (d => d);
  let gk = null;
  for (let i = 0; i < h.t.length; i++) {
    const c = h.c[i], o = h.o ? h.o[i] : (i ? h.c[i - 1] : c), hi = h.h ? h.h[i] : Math.max(o, c), lo = h.l ? h.l[i] : Math.min(o, c), vol = v && v[i] || 0, g = key(h.t[i]), L = out[out.length - 1];
    if (L && g === gk) { L.high = Math.max(L.high, hi); L.low = Math.min(L.low, lo); L.close = c; L.vol += vol; }
    else {
      // haftalık mum pazartesiye, aylık mum ayın ilk gününe konur (fon ve enflasyonla aynı zaman ekseni)
      const d = h.t[i], x = new Date(d * 864e5), t = iv === 'A' ? Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) / 1000 : iv === 'H' ? (Math.floor((d + 3) / 7) * 7 - 3) * 86400 : d * 86400;
      out.push({ time: t, open: o, high: hi, low: lo, close: c, vol }); gk = g;
    }
  }
  // açılış verisi yoksa mum, önceki kapanıştan bu kapanışa çizilir (fitilsiz)
  out.ohlc = true; out.syn = !h.o; out.hasV = !!v;
  return out.length > 1 ? out : null;
}
function lwColors(box) {
  const s = bcSet(), cs = getComputedStyle(box), dkT = document.documentElement.dataset.theme === 'dark';
  const bg = bcHex(s.bg); let dk = dkT;
  if (bg) { const n = parseInt(bg.slice(1), 16); dk = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5; }
  const card = cs.getPropertyValue('--card').trim() || (dk ? '#14171d' : '#ffffff');
  return { up: bcHex(s.up) || BC_SET_DEF.up, dn: bcHex(s.dn) || BC_SET_DEF.dn, bg: bg || card, grid: s.grid, dk,
    text: dk ? '#b2b5be' : '#4a4f5c', line: dk ? 'rgba(255,255,255,.07)' : 'rgba(42,46,57,.07)', cross: dk ? '#9598a1' : '#787b86' };
}
const lwA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function lwKill(box) {
  if (!box) return;
  box.querySelectorAll && box.querySelectorAll('.fch-lw,.fp-lw').forEach(x => { if (x !== box) lwKill(x); });
  if (box._lw) { try { box._lw.chart && box._lw.chart.remove(); } catch { /* yok */ } box._lw = null; }
  box.style.height = ''; box._lwBase = 0;
}
// canlı fiyat: grafiği baştan kurmadan son mumu günceller (kullanıcının yakınlaştırması bozulmaz)
async function lwLive(box) {
  const st = box._bc, L = box._lw; if (!st || !st.lw || !L || !L.main || L.pct || L.mode === 'ha' || (st.ind || []).length || st.cur === 'USD') return;
  const b = await lwBars(st.sym, st.iv); if (!b || !L.bars || box._lw !== L) return;
  const x = b[b.length - 1], p = L.bars[L.bars.length - 1];
  if (x.time < p.time || b.length > L.bars.length + 1) return;
  const ohlc = ['mum', 'bos', 'cubuk'].includes(L.mode);
  try {
    L.main.update(ohlc ? { time: x.time, open: x.open, high: x.high, low: x.low, close: x.close } : L.mode === 'sutun' ? { time: x.time, value: x.close, color: x.close >= (b[b.length - 2] || x).close ? lwColors(box).up : lwColors(box).dn } : { time: x.time, value: x.close });
    if (L.vol) L.vol.update({ time: x.time, value: x.vol || 0, color: lwA(x.close >= x.open ? lwColors(box).up : lwColors(box).dn, 0.5) });
    if (x.time === p.time) L.bars[L.bars.length - 1] = x; else L.bars.push(x);
    L.disp = L.bars; lwLegend(box, null);
  } catch { /* yok */ }
}
async function lwShow(box, sym, o) {
  lwKill(box);
  const prev = box._lwSt || {}, sameSym = prev.sym === sym;
  const pr = typeof lwPre !== 'undefined' && lwPre[sym]; if (pr) delete lwPre[sym];
  const st = box._bc = box._lwSt = {
    sym, lw: 1, cmp: new Set(o.cmp || []), list: o.list || [], h: {},
    fund: !!o.fund, iv: o.fund ? 'A' : pr && pr.iv || sameSym && prev.iv || store.get('pvx.lwIv', 'G'), rng: pr && pr.rng || o.rng || (sameSym ? prev.rng : o.fund ? 'T' : store.get('pvx.lwRng', '6A')),
    mode: pr && pr.mode || store.get('pvx.bcMode', 'mum'), ind: pr && pr.ind || store.get('pvx.bcInd', []), cur: pr && pr.cur || store.get('pvx.lwCur', 'TL')
  };
  st.tl = lwIsTL(sym); if (!st.tl) st.cur = 'TL';
  if (st.mode === 'hlc' || st.mode === 'hl') st.mode = 'mum';
  box.innerHTML = `<div class="lw"><div class="lw-tvx">${bcIndMenu(st, 1)}${bcSetMenu()}</div><div class="lw-top">
      <button type="button" class="lw-symb" title="Sembol ara: tüm piyasalar" aria-label="Sembol ara"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><b>${esc(/^FON:/.test(sym) ? sym.slice(4) : /^[WC]:/.test(sym) ? bcNameOf(sym) : sym)}</b></button>
      <span class="lw-sep"></span>
      <button type="button" class="lw-ivb" aria-haspopup="true" aria-expanded="false" title="Periyot"><b></b><i aria-hidden="true">▾</i></button>
      <div class="lw-iv" role="group" aria-label="Periyot">${LW_IV.map(([k, l]) => `<button type="button" data-iv="${k}" title="${l}">${LW_IVS[k]}</button>`).join('')}</div>
      <label class="bc-type lw-type"><span class="sr-only">Grafik türü</span><select aria-label="Grafik türü">${LW_TYPES.map(([k, l]) => `<option value="${k}"${k === st.mode ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${st.tl ? `<div class="lw-cur" role="group" aria-label="Para birimi"><button type="button" data-cur="TL" title="Türk lirası">₺ TL</button><button type="button" data-cur="USD" title="Dolar: her mum o günün dolar kuruyla çevrilir">$ USD</button></div>` : ''}
      ${bcIndMenu(st)}<span class="lw-gap"></span>
      <button type="button" class="lw-btn lw-alm" data-chalm="${esc(chKey(lwTv(sym)) || '')}" title="Fiyat alarmı kur" aria-label="Fiyat alarmı kur"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg></button>
      <button type="button" class="lw-btn lw-shot" title="Grafiğin görüntüsünü indir" aria-label="Grafiğin görüntüsünü indir"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
      <button type="button" class="lw-btn lw-fs" title="Tam ekran" aria-label="Tam ekran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
    </div>
    <div class="lw-mid">${lwdBar()}<div class="lw-plot"><div class="lw-leg" aria-live="off"></div><p class="note lw-wait">Grafik yükleniyor…</p></div></div>
    <div class="lw-bot"><div class="lw-rng" role="group" aria-label="Dönem">${LW_RNG.map(([k, l]) => `<button type="button" data-r="${k}" title="${LW_RNGT[k]}">${l}</button>`).join('')}</div><span class="lw-src"></span><span class="lw-clk"></span></div>
    ${st.list.length ? `<div class="bc-cmp lw-cmp"><span>Karşılaştır:</span><div class="chips sm">${st.list.filter(s => s !== sym).map(s => `<button type="button" data-c="${s}" class="${st.cmp.has(s) ? 'on' : ''}">+ ${esc(bcNameOf(s))}</button>`).join('')}</div></div>` : ''}</div>`;
  const W = $('.lw', box);
  { const ck = $('.lw-clk', box), tick = () => { if (!ck.isConnected) { clearInterval(box._clk); return; } ck.textContent = new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' }) + ' UTC+3'; }; clearInterval(box._clk); tick(); box._clk = setInterval(tick, 1000); }
  lwdSetup(box, sym);
  const cu = $('.lw-cur', box);
  if (cu) cu.addEventListener('click', e => { const b = e.target.closest('[data-cur]'); if (!b || b.dataset.cur === st.cur) return; st.cur = b.dataset.cur; store.set('pvx.lwCur', st.cur); if (box._dw) { box._dw.list = store.get(box._dw.key(), []); box._dw.sel = -1; } lwDraw(box); });
  $('.lw-type select', box).addEventListener('change', e => { st.mode = e.target.value; store.set('pvx.bcMode', st.mode); lwDraw(box); });
  $('.lw-iv', box).addEventListener('click', e => { const b = e.target.closest('[data-iv]'); if (!b || b.disabled || st.fund) return; W.querySelector('.lw-top').classList.remove('iv-open'); st.iv = b.dataset.iv; st.rng = null; store.set('pvx.lwIv', st.iv); lwDraw(box); });
  $('.lw-ivb', box).addEventListener('click', e => { e.stopPropagation(); if (st.fund) return; const t = W.querySelector('.lw-top'); t.classList.toggle('iv-open'); e.currentTarget.setAttribute('aria-expanded', t.classList.contains('iv-open')); });
  document.addEventListener('click', e => { if (!e.target.closest('.lw-ivb,.lw-iv')) { const t = W.querySelector('.lw-top'); if (t) t.classList.remove('iv-open'); } });
  $('.lw-symb', box).addEventListener('click', () => { const g = document.getElementById('gw'); if (typeof gwOpen === 'function' && g) { if (g.hidden) gwOpen(lwTv(sym)); g.classList.add('side-on'); setTimeout(() => { const q = document.getElementById('gwQ'); if (q) q.focus(); }, 80); } });
  $('.lw-rng', box).addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b) return; const r = LW_RNG.find(x => x[0] === b.dataset.r);
    st.rng = r[0];
    if (st.fund) { lwDraw(box); return; }
    st.iv = st.noIntra && lwIntra(r[3]) ? 'G' : r[3]; store.set('pvx.lwRng', st.rng); store.set('pvx.lwIv', st.iv); lwDraw(box);
  });
  $('.lw-shot', box).addEventListener('click', () => {
    const L = box._lw; if (!L || !L.chart) return;
    try {
      const cv = L.chart.takeScreenshot(), D = box._dw;
      // çizimleri de resme ekle
      const done = () => { const a = document.createElement('a'); a.download = `${bcNameOf(st.sym).replace(/[^\wğüşöçıİĞÜŞÖÇ -]/g, '')}-grafik.png`; a.href = cv.toDataURL('image/png'); a.click(); };
      if (D && D.svg && D.svg.innerHTML && !D.hide) {
        const x = new XMLSerializer().serializeToString(D.svg), im = new Image();
        im.onload = () => { cv.getContext('2d').drawImage(im, 0, 0, D.svg.clientWidth * (cv.width / ($('.lw-plot', box).clientWidth || cv.width)), D.svg.clientHeight * (cv.width / ($('.lw-plot', box).clientWidth || cv.width))); done(); };
        im.onerror = done; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(x.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
      } else done();
    } catch { /* yok */ }
  });
  $('.lw-fs', box).addEventListener('click', () => {
    const fs = document.fullscreenElement;
    if (fs) document.exitFullscreen(); else if (W.requestFullscreen) W.requestFullscreen().catch(() => W.classList.toggle('lw-max'));
    else W.classList.toggle('lw-max');
  });
  bcSetBind(box);
  $('.bc-indq input', box).addEventListener('input', e => { const q = e.target.value.toLocaleLowerCase('tr').trim(); $$('.bc-indm label', box).forEach(l => { l.hidden = !!q && !l.dataset.q.includes(q); }); $$('.bc-indg', box).forEach(g => { g.hidden = !$$('label:not([hidden])', g).length; }); }); bcIndUp(box);
  $('.bc-indc', box).addEventListener('click', () => { $$('.bc-indm:not(.bc-mam) input:checked', box).forEach(x => { x.checked = false; }); st.ind = $$('.bc-indm input:checked', box).map(x => x.value).filter(v => bcIndOf(v)); store.set('pvx.bcInd', st.ind); lwDraw(box); });
  $$('.bc-indm', box).forEach(m => m.addEventListener('change', e => { if (e.target.type !== 'checkbox') return; st.ind = $$('.bc-indm input:checked', box).map(x => x.value).filter(v => bcIndOf(v)); store.set('pvx.bcInd', st.ind); lwDraw(box); }));
  const cm = $('.lw-cmp', box);
  if (cm) cm.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; const s = b.dataset.c; st.cmp.has(s) ? st.cmp.delete(s) : st.cmp.add(s); b.classList.toggle('on', st.cmp.has(s)); lwDraw(box); });
  if (!mkt.bist) await loadBist();
  if (box._bc !== st) return;
  if (st.fund) {
    st.noIntra = true;
    $$('.lw-iv [data-iv]', box).forEach(b => { b.hidden = b.dataset.iv !== 'A'; });
    $$('.lw-rng [data-r]', box).forEach(b => { b.hidden = ['1G', '5G', '1A'].includes(b.dataset.r); });
    if (o.noRng) $('.lw-rng', box).hidden = true;
    lwDraw(box); return;
  }
  // gün içi verisi olmayanlarda (gram altın, enflasyon) gün içi periyotlar kapalı
  const gi = /^C:/.test(sym) ? 1 : await loadGI(sym);
  if (/^C:/.test(sym)) { clearInterval(box._bnT); box._bnT = setInterval(() => { if (!box.isConnected || box._bc !== st) { clearInterval(box._bnT); return; } lwLive(box); }, 20000); }
  if (box._bc !== st) return;
  st.noIntra = !gi;
  $$('.lw-iv [data-iv]', box).forEach(b => { if (lwIntra(b.dataset.iv) && !gi) { b.disabled = true; b.title = 'Bu sembol için gün içi veri yok'; } });
  $$('.lw-rng [data-r]', box).forEach(b => { const r = LW_RNG.find(x => x[0] === b.dataset.r); if (!gi && lwIntra(r[3]) && r[2] <= 5) b.hidden = true; });
  lwDraw(box);
}
// TL fiyatlı semboller (hisse, endeks, fon) dolar olarak da gösterilebilir
function lwIsTL(sym) {
  if (/^[WC]:/.test(sym)) return false;
  if (/^FON:/.test(sym)) return true;
  if (/TRY|^TUFE$/.test(sym)) return false;
  return !!((mkt.brows || []).some(x => x.s === sym) || /^X[A-Z0-9]{2,5}$/.test(sym));
}
// her mum kapanışındaki dolar kuruyla çevrilir (açılış, mumun başındaki kurla)
async function lwUSD(bars, iv) {
  const [d, g] = await Promise.all([loadBH('USDTRY').catch(() => null), lwIntra(iv) ? loadGI('USDTRY').catch(() => null) : null]);
  if (!d && !g) return bars;
  const at = t => {
    const tu = t - 10800; // gün içi mum zamanı İstanbul saatiyle
    if (g && g.T) { let lo = 0, hi = g.T.length - 1; if (tu >= g.T[0]) { while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.T[m] <= tu) lo = m; else hi = m - 1; } return g.c[lo]; } }
    if (!d) return null;
    const day = Math.floor(t / 86400); let lo = 0, hi = d.t.length - 1;
    if (day < d.t[0]) return d.c[0];
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (d.t[m] <= day) lo = m; else hi = m - 1; }
    return d.c[lo];
  };
  const now = usdtry || (d ? d.c[d.c.length - 1] : null);
  const out = bars.map((b, i) => {
    const nx = bars[i + 1], rc = nx ? at(nx.time - 1) : (now || at(b.time)), ro = at(b.time - 1) || rc;
    if (!rc) return b;
    const o = b.open / ro, c = b.close / rc;
    return { ...b, open: o, close: c, high: Math.max(b.high / rc, o, c), low: Math.min(b.low / rc, o, c) };
  });
  out.ohlc = bars.ohlc; out.fund = bars.fund; out.hasV = bars.hasV; out.usd = true;
  return out;
}
async function lwDraw(box) {
  const st = box._bc; if (!st || !st.lw) return;
  const LWC = window.LightweightCharts; if (!LWC) return;
  const tok = st.tok = (st.tok || 0) + 1;
  if (st.fund) st.iv = 'A';
  else if (st.noIntra && lwIntra(st.iv)) st.iv = 'G';
  let bars = await lwBars(st.sym, st.iv);
  if (!bars && lwIntra(st.iv)) { st.iv = 'G'; bars = await lwBars(st.sym, 'G'); }
  if (bars && st.tl && st.cur === 'USD') bars = await lwUSD(bars, st.iv);
  const cmpS = [...st.cmp].filter(s => s !== st.sym);
  const cmpB = await Promise.all(cmpS.map(s => lwBars(s, s === 'TUFE' && lwIntra(st.iv) ? 'G' : st.iv)));
  if (st.tok !== tok || box._bc !== st) return;
  const plot = $('.lw-plot', box);
  if (!bars) { const w0 = $('.lw-wait', box); if (w0) w0.textContent = `${bcNameOf(st.sym)} için fiyat geçmişi henüz yok.`; return; }
  const wt = $('.lw-wait', box); if (wt) wt.remove();
  $$('.lw-iv [data-iv]', box).forEach(b => b.classList.toggle('on', b.dataset.iv === st.iv));
  { const ib = $('.lw-ivb b', box); if (ib) ib.textContent = LW_IVS[st.iv] || st.iv; const iw = $('.lw-ivb', box); if (iw) iw.title = 'Periyot: ' + ((LW_IV.find(x => x[0] === st.iv) || [0, ''])[1]); }
  $$('.lw-cur [data-cur]', box).forEach(b => b.classList.toggle('on', b.dataset.cur === st.cur));
  $$('.lw-rng [data-r]', box).forEach(b => b.classList.toggle('on', b.dataset.r === st.rng));
  { const I = st.ind || [], n = I.filter(k => !bcIsMA(k)).length, m = I.filter(bcIsMA).length, el = $('.bc-indn', box), em = $('.bc-man', box); if (el) el.textContent = n ? ` (${n})` : ''; if (em) em.textContent = m ? ` (${m})` : ''; }
  const cmp = cmpS.map((s, i) => ({ s, b: cmpB[i], col: BC_COL[(i + 1) % BC_COL.length] })).filter(x => x.b);
  const pct = cmp.length > 0, ohlc = bars.ohlc !== false, noOhlc = !ohlc || bars.syn && !bars.fund, mode = pct ? 'cizgi' : (noOhlc && LW_OHLC.has(st.mode) ? 'alan' : st.mode);
  const C = lwColors(box), intra = lwIntra(st.iv);
  // göstergeler (karşılaştırmada kapalı): mevcut hesaplayıcıyla, mum dizisi üzerinden
  const ind = pct ? null : bcInd(st, { t: bars.map((_, i) => i), c: bars.map(b => b.close), o: bars.map(b => b.open), h: bars.map(b => b.high), l: bars.map(b => b.low), v: bars.map(b => b.vol || 0) }, i => i, bars.map((_, i) => i));
  const nP = ind ? ind.panes.length : 0;
  const baseH = box._lwBase || (box._lwBase = box.clientHeight || 460);
  box.style.height = nP ? (baseH + nP * LW_PH) + 'px' : '';
  // grafik bir kez kurulur; periyot/tür değişince seriler yenilenir
  let L = box._lw;
  const vKey = [st.sym, st.iv, st.rng, st.cur, cmpS.join(','), bars.length].join('|'), keepR = L && L.vKey === vKey ? L.chart.timeScale().getVisibleLogicalRange() : null;
  const opts = {
    autoSize: true,
    layout: { background: { type: 'solid', color: C.bg }, textColor: C.text, fontSize: 12, fontFamily: '"Plus Jakarta Sans", Inter, system-ui, sans-serif', attributionLogo: true, panes: { separatorColor: C.line, separatorHoverColor: lwA(C.up, 0.15), enableResize: true } },
    grid: { vertLines: { color: C.line, visible: C.grid }, horzLines: { color: C.line, visible: C.grid } },
    crosshair: { mode: 0, vertLine: { color: C.cross, labelBackgroundColor: C.dk ? '#363a45' : '#131722' }, horzLine: { color: C.cross, labelBackgroundColor: C.dk ? '#363a45' : '#131722' } },
    rightPriceScale: { borderVisible: false, mode: pct ? 2 : 0, scaleMargins: { top: 0.1, bottom: 0.2 } },
    timeScale: { borderVisible: false, timeVisible: intra, secondsVisible: false, rightOffset: 4, minBarSpacing: 0.5,
      tickMarkFormatter: (t, k) => { const d = new Date(t * 1000); return k === 0 ? String(d.getUTCFullYear()) : k === 1 ? lwMon[d.getUTCMonth()] : k === 2 ? String(d.getUTCDate()) : `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; } },
    localization: { locale: 'tr-TR', timeFormatter: t => lwTimeTxt(t, st.iv) },
    handleScroll: { vertTouchDrag: false }
  };
  if (!L) {
    L = box._lw = { chart: LWC.createChart(plot, opts), ser: [], plot };
    L.chart.subscribeCrosshairMove(p => { lwLegend(box, p); lwdLater(box); });
    L.chart.timeScale().subscribeVisibleLogicalRangeChange(() => lwdLater(box));
  } else {
    L.chart.applyOptions(opts);
    L.ser.forEach(s => { try { L.chart.removeSeries(s); } catch { /* yok */ } }); L.ser = [];
    while (L.chart.panes().length > 1) L.chart.removePane(L.chart.panes().length - 1);
  }
  const ch = L.chart, add = (T, o, pane) => { const s = ch.addSeries(T, Object.assign({ priceLineVisible: false, lastValueVisible: false }, o), pane || 0); L.ser.push(s); return s; };
  // fiyat serisi
  let disp = bars;
  if (mode === 'ha') { let po = null, pc = null; disp = bars.map(x => { const c = (x.open + x.high + x.low + x.close) / 4, o2 = po == null ? (x.open + x.close) / 2 : (po + pc) / 2; po = o2; pc = c; return { time: x.time, open: o2, high: Math.max(x.high, o2, c), low: Math.min(x.low, o2, c), close: c }; }); }
  const pxF = { type: 'custom', formatter: v => fmtPx(v), minMove: Math.pow(10, -pxDigits(bars[bars.length - 1].close)) };
  const last = { priceLineVisible: true, lastValueVisible: true, priceLineStyle: 2, priceLineWidth: 1, priceFormat: pxF };
  let main;
  const ohlcD = disp.map(x => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close }));
  const lineD = bars.map(x => ({ time: x.time, value: x.close }));
  if (mode === 'mum' || mode === 'ha') main = add(LWC.CandlestickSeries, Object.assign({ upColor: C.up, downColor: C.dn, borderVisible: false, wickUpColor: C.up, wickDownColor: C.dn }, last));
  else if (mode === 'bos') main = add(LWC.CandlestickSeries, Object.assign({ upColor: 'rgba(0,0,0,0)', downColor: C.dn, borderVisible: true, borderUpColor: C.up, borderDownColor: C.dn, wickUpColor: C.up, wickDownColor: C.dn }, last));
  else if (mode === 'cubuk') main = add(LWC.BarSeries, Object.assign({ upColor: C.up, downColor: C.dn, thinBars: false }, last));
  if (main) main.setData(ohlcD);
  else {
    const col = pct ? BC_COL[0] : '#2962ff';
    if (mode === 'alan') main = add(LWC.AreaSeries, Object.assign({ lineColor: col, topColor: lwA(col, 0.28), bottomColor: lwA(col, 0.02), lineWidth: 2 }, last));
    else if (mode === 'base') main = add(LWC.BaselineSeries, Object.assign({ baseValue: { type: 'price', price: bars[0].close }, topLineColor: C.up, topFillColor1: lwA(C.up, 0.28), topFillColor2: lwA(C.up, 0.04), bottomLineColor: C.dn, bottomFillColor1: lwA(C.dn, 0.04), bottomFillColor2: lwA(C.dn, 0.28), lineWidth: 2 }, last));
    else if (mode === 'sutun') main = add(LWC.HistogramSeries, Object.assign({ color: col }, last));
    else main = add(LWC.LineSeries, Object.assign({ color: pct ? BC_COL[0] : col, lineWidth: 2, lineType: mode === 'adim' ? 1 : 0, pointMarkersVisible: mode === 'isaret', pointMarkersRadius: 2.5 }, last));
    main.setData(mode === 'sutun' ? bars.map((x, i) => ({ time: x.time, value: x.close, color: i && x.close < bars[i - 1].close ? C.dn : C.up })) : lineD);
  }
  // hacim (fiyat panelinin alt kısmında)
  const hasV = !pct && bars.some(x => x.vol > 0);
  let vol = null;
  if (hasV && store.get('pvx.lwVol', true) !== false) {
    vol = add(LWC.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' } });
    ch.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 }, visible: false });
    vol.setData(bars.map(x => ({ time: x.time, value: x.vol || 0, color: lwA(x.close >= x.open ? C.up : C.dn, 0.5) })));
  }
  // karşılaştırma: yüzde ölçeği (TradingView'deki gibi görünen ilk muma göre)
  const cser = cmp.map(x => {
    const s = add(LWC.LineSeries, { color: x.col, lineWidth: 2 });
    const tset = new Set(bars.map(b => b.time)), d = x.b.filter(b => x.s === 'TUFE' || tset.has(b.time) || !intra).map(b => ({ time: b.time, value: b.close }));
    s.setData(d); return { s, x };
  });
  // göstergeler
  const col = c => c === 'var(--up)' ? C.up : c === 'var(--down)' ? C.dn : c;
  const pts = v => bars.map((b, i) => v[i] == null || !isFinite(v[i]) ? { time: b.time } : { time: b.time, value: v[i] });
  const ovS = [], paneS = []; box._fib = []; box._st = null;
  if (ind) {
    for (const o2 of ind.ov) {
      const s = add(LWC.LineSeries, { priceFormat: pxF, color: col(o2.col), lineWidth: o2.w ? 2 : 1, lineStyle: o2.dash ? 2 : 0, lineVisible: !o2.dots && o2.k !== 'st', pointMarkersVisible: !!o2.dots, pointMarkersRadius: 1.6, crosshairMarkerVisible: false, lastValueVisible: (!!o2.leg || !!o2.ttl) && !o2.dots, title: o2.ttl || '', priceLineVisible: false, visible: !lwHid(o2.k) });
      s.setData(pts(o2.v)); if (o2.leg) ovS.push({ s, o: o2 });
      if (o2.k === 'st') { if (!box._st) box._st = { up: null, dn: null, bars, C }; box._st[o2.col === 'var(--up)' ? 'up' : 'dn'] = o2.v; }
      if (o2.lbl) { const i0 = o2.v.findIndex(x => x != null); if (i0 >= 0) box._fib.push({ s, t: bars[i0].time, p: o2.v[i0], txt: o2.lbl, col: col(o2.col), k: o2.k }); }
    }
    // Parabolic SAR ve SuperTrend dönüşlerinde mumun altına AL, üstüne SAT işareti
    try {
      const mk = [];
      for (const o2 of ind.ov) {
        const v = o2.v;
        if (o2.k === 'psar') for (let i = 1; i < bars.length; i++) {
          if (v[i] == null || v[i - 1] == null || bars[i].close == null || bars[i - 1].close == null) continue;
          const b0 = v[i - 1] < bars[i - 1].close, b1 = v[i] < bars[i].close;
          if (b1 && !b0) mk.push({ time: bars[i].time, position: 'belowBar', color: C.up, shape: 'arrowUp', text: 'AL' });
          else if (!b1 && b0) mk.push({ time: bars[i].time, position: 'aboveBar', color: C.dn, shape: 'arrowDown', text: 'SAT' });
        }
        if (o2.sig) for (let i = 1; i < bars.length && i < o2.sig.length; i++) { const g = o2.sig[i]; if (g && g !== o2.sig[i - 1]) mk.push(g > 0 ? { time: bars[i].time, position: 'belowBar', color: C.up, shape: 'arrowUp', text: 'AL' } : { time: bars[i].time, position: 'aboveBar', color: C.dn, shape: 'arrowDown', text: 'SAT' }); }
      }
      if (mk.length && LWC.createSeriesMarkers && main) { const seen = new Set(); LWC.createSeriesMarkers(main, mk.sort((a, b) => a.time - b.time).filter(m => { const k = m.time + m.text; if (seen.has(k)) return false; seen.add(k); return true; })); }
    } catch { /* işaret çizilemedi */ }
    ind.panes.forEach((p, j) => {
      const pi = j + 1, ss = [];
      if (p.hist) {
        const hs = add(LWC.HistogramSeries, { lastValueVisible: false, priceFormat: { type: 'custom', formatter: v => fmtD(v, p.dig), minMove: 0.01 } }, pi);
        hs.setData(bars.map((b, i) => { const v = p.hist[i]; if (v == null) return { time: b.time }; const upx = p.hcol === 'chg' ? (i === 0 || p.hist[i - 1] == null || v >= p.hist[i - 1]) : v >= 0; return { time: b.time, value: v, color: lwA(upx ? C.up : C.dn, 0.55) }; }));
        ss.push({ s: hs, nm: p.name, col: C.up, hist: 1 });
      }
      p.lines.forEach(x => {
        const lo = { color: x.col, lineWidth: 1, lastValueVisible: true, crosshairMarkerVisible: false, priceFormat: { type: 'custom', formatter: v => fmtD(v, p.dig), minMove: p.dig === 3 ? 0.001 : p.dig === 1 ? 0.1 : 0.01 } };
        if (p.lo != null && p.hi != null) lo.autoscaleInfoProvider = () => ({ priceRange: { minValue: p.lo, maxValue: p.hi } });
        const ls = add(LWC.LineSeries, lo, pi);
        ls.setData(pts(x.v)); ss.push({ s: ls, nm: x.nm, col: x.col });
      });
      const g0 = ss[ss.length - 1] && ss[ss.length - 1].s;
      if (g0) p.guides.forEach(v => g0.createPriceLine({ price: v, color: C.cross, lineWidth: 1, lineStyle: 2, axisLabelVisible: false }));
      paneS.push({ p, ss });
    });
    const panes = ch.panes(); panes.forEach((pn, j) => { if (pn.setStretchFactor) pn.setStretchFactor(j ? 1 : Math.max(2, 4 - nP)); else if (j) pn.setHeight(LW_PH); });
  }
  L.main = main; L.vol = vol; L.bars = bars; L.disp = disp; L.cser = cser; L.ovS = ovS; L.paneS = paneS; L.pct = pct; L.mode = mode;
  // görünen aralık
  const ts = ch.timeScale(), n = bars.length, r = st.rng && LW_RNG.find(x => x[0] === st.rng);
  L.vKey = vKey;
  if (keepR) ts.setVisibleLogicalRange(keepR);
  else if (r) {
    const lastT = bars[n - 1].time;
    let from;
    if (r[2] === -1) from = bars[0].time;
    else if (r[2] === 0) from = Date.UTC(new Date(lastT * 1000).getUTCFullYear(), 0, 1) / 1000;
    else if (r[2] === 1) { const d0 = Math.floor(lastT / 86400) * 86400; from = d0; }
    else if (r[2] === 5) { let k = n - 1, days = new Set(); while (k > 0 && (days.add(Math.floor(bars[k].time / 86400)), days.size <= 5)) k--; from = bars[k + 1].time; }
    else from = lastT - r[2] * 86400;
    let i0 = bars.findIndex(b => b.time >= from); if (i0 < 0) i0 = 0;
    // az mum varsa çok geniş görünmesin: en az 20 (fonda 24) mumluk alan
    ts.setVisibleLogicalRange({ from: Math.min(i0 - 0.5, n - (bars.fund ? 24 : 20)), to: n - 1 + 3 });
  } else ts.setVisibleLogicalRange({ from: Math.max(-1, n - (intra ? 140 : 160)), to: n - 1 + 4 });
  const src = bars.fund ? 'Aylık mumlar: gövde, önceki ay sonu ile ay sonu pay fiyatı arasıdır (KAP aylık portföy raporları). Ay içi en yüksek / en düşük fiyat yayımlanmadığı için fitil yoktur; günlük fiyat yalnızca TEFAS’ta.' : intra ? 'Gün içi 15 dakikalık veri: Yahoo Finance (yaklaşık 15 dk gecikmeli, yarım saatte bir güncellenir)' : `Günlük veri: İş Yatırım${bars.ohlc ? ', Yahoo Finance' : ''} · son fiyat TradingView (gecikmeli)`;
  $('.lw-src', box).textContent = src;
  lwLegend(box, null); lwdLater(box);
  if (nP) requestAnimationFrame(() => requestAnimationFrame(() => { if (box._lw === L) lwLegend(box, null); }));
  if (!L.ro && window.ResizeObserver) { L.ro = new ResizeObserver(() => { lwdLater(box); if (box._lw === L && L.paneS && L.paneS.length) requestAnimationFrame(() => lwLegend(box, null)); }); L.ro.observe(plot); }
}
/* ---- çizim araçları: grafiğin solundaki araç çubuğu ----
   çizimler sembol başına tarayıcıda saklanır; noktalar (zaman, fiyat) olarak tutulur, periyot değişince yerinde kalır */
const LWD = [
  ['cur', 'İmleç', '<path d="M12 2.5v7M12 14.5v7M2.5 12h7M14.5 12h7"/>'],
  0,
  ['tr', 'Trend çizgisi', '<path d="M7 17L17 7"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>'],
  ['ray', 'Işın', '<path d="M7 17L21.5 2.5"/><circle cx="5.5" cy="18.5" r="2"/>'],
  ['hl', 'Yatay çizgi', '<path d="M1.5 12h8.5M14 12h8.5"/><circle cx="12" cy="12" r="2"/>'],
  ['hr', 'Yatay ışın', '<path d="M8 12h14.5"/><circle cx="6" cy="12" r="2"/>'],
  ['vl', 'Dikey çizgi', '<path d="M12 1.5v8.5M12 14v8.5"/><circle cx="12" cy="12" r="2"/>'],
  ['xl', 'Uzatılmış çizgi (iki yöne)', '<path d="M2 20L22 4"/><circle cx="8" cy="15.2" r="2"/><circle cx="16" cy="8.8" r="2"/>'],
  ['ch', 'Paralel kanal', '<path d="M3 15L15 5M9 20L21 10"/><circle cx="3" cy="15" r="1.6"/><circle cx="15" cy="5" r="1.6"/>'],
  ['arr', 'Ok çizgisi', '<path d="M5 19L18 6M11 6h7v7"/>'],
  0,
  ['fib', 'Fibonacci düzeltmesi', '<path d="M3 4.5h18M3 9.5h18M3 14.5h18M3 19.5h18"/><circle cx="6" cy="19.5" r="1.6"/><circle cx="18" cy="4.5" r="1.6"/>'],
  ['rc', 'Dikdörtgen', '<rect x="4" y="6.5" width="16" height="11" rx="1"/><circle cx="4" cy="6.5" r="1.6"/><circle cx="20" cy="17.5" r="1.6"/>'],
  ['el', 'Elips', '<ellipse cx="12" cy="12" rx="9" ry="6"/>'],
  ['br', 'Fırça: serbest çizim', '<path d="M3 17c3-6 6 2 9-4s5-6 9-7"/>'],
  ['tx', 'Metin', '<path d="M5 5h14M12 5v15M9.5 20h5"/>'],
  ['au', 'Yukarı ok (al işareti)', '<path d="M12 4l6 8h-4v8h-4v-8H6z"/>'],
  ['ad', 'Aşağı ok (sat işareti)', '<path d="M12 20l6-8h-4V4h-4v8H6z"/>'],
  0,
  ['pat', 'XABCD formasyonu (5 nokta)', '<path d="M3 18L8 6l5 9 4-11 4 13"/><circle cx="3" cy="18" r="1.4"/><circle cx="8" cy="6" r="1.4"/><circle cx="13" cy="15" r="1.4"/><circle cx="17" cy="4" r="1.4"/><circle cx="21" cy="17" r="1.4"/>'],
  ['tri', 'Üçgen formasyonu (3 nokta)', '<path d="M3 18L12 5l9 13z"/>'],
  ['lp', 'Uzun pozisyon (hedef / stop)', '<path d="M4 4h16v8H4zM4 12h16v8H4z"/><path d="M7 8h6" /><path d="M7 16h3"/>'],
  ['sp', 'Kısa pozisyon (hedef / stop)', '<path d="M4 4h16v8H4zM4 12h16v8H4z"/><path d="M7 8h3"/><path d="M7 16h6"/>'],
  ['emo', 'Emoji', '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/>'],
  ['em1', 'Emoji 🚀', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">🚀</text>'],
  ['em2', 'Emoji 👍', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">👍</text>'],
  ['em3', 'Emoji 👎', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">👎</text>'],
  ['em4', 'Emoji ⚠️', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">⚠️</text>'],
  ['em5', 'Emoji 🔥', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">🔥</text>'],
  ['em6', 'Emoji 💰', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">💰</text>'],
  ['em7', 'Emoji ⭐', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">⭐</text>'],
  ['em8', 'Emoji ❓', '<text x="12" y="17.5" text-anchor="middle" font-size="15" stroke="none" fill="currentColor">❓</text>'],
  ['zm', 'Yakınlaştır (Shift ile uzaklaştır)', '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>'],
  ['ms', 'Ölçüm: fiyat ve tarih farkı', '<path d="M3.5 16.5L16.5 3.5l4 4L7.5 20.5z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'],
  0,
  ['mag', 'Mıknatıs: noktayı mumun açılış / yüksek / düşük / kapanışına yapıştırır', '<path d="M6 3.5v8.5a6 6 0 0 0 12 0V3.5h-3.5v8.5a2.5 2.5 0 0 1-5 0V3.5z"/><path d="M6 7.5h3.5M14.5 7.5H18"/>'],
  ['lock', 'Çizimleri kilitle', '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'],
  ['eye', 'Çizimleri gizle', '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  ['del', 'Seçili çizimi sil (seçili yoksa hepsini)', '<path d="M4 6.5h16M10 10.5v6.5M14 10.5v6.5M6 6.5l1 14h10l1-14M9 6.5V3.5h6v3"/>']
];
const LWD_EM = {em1: '🚀', em2: '👍', em3: '👎', em4: '⚠️', em5: '🔥', em6: '💰', em7: '⭐', em8: '❓'};
const LWD_ONE = new Set(['hl', 'hr', 'vl', 'tx', 'au', 'ad'].concat(Object.keys(LWD_EM)));
const LWD_NP = { pat: 5, tri: 3 };
const fmtN = (n, d) => n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const LWD_FIB = [[0, '#787b86'], [0.236, '#f23645'], [0.382, '#ff9800'], [0.5, '#4caf50'], [0.618, '#089981'], [0.786, '#00bcd4'], [1, '#787b86']];
const LWD_I = {}; LWD.forEach(x => { if (x) LWD_I[x[0]] = x; });
// gruplar: simgenin yanındaki oka basınca gruptaki diğer araçlar açılır; son seçilen araç simgede kalır
const LWD_G = [['cur', 'İmleç', ['cur']], 0, ['ln', 'Çizgiler', ['tr', 'ray', 'xl', 'hl', 'hr', 'vl', 'arr']], ['fb', 'Fibonacci ve kanal', ['fib', 'ch']], ['pt', 'Formasyonlar', ['pat', 'tri']],
  ['ps', 'Pozisyon ve tahmin', ['lp', 'sp']], ['sh', 'Fırça ve şekiller', ['br', 'rc', 'el']], ['tx', 'Metin', ['tx']], ['em', 'Emoji ve işaretler', ['emo'].concat(Object.keys(LWD_EM), ['au', 'ad'])], 0,
  ['ms', 'Ölçüm', ['ms']], ['zm', 'Yakınlaştır', ['zm']], 0, ['mag'], ['lock'], ['eye'], 0, ['del']];
const lwdIco = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${LWD_I[k][2]}</svg>`;
const lwdBar = () => {
  const sel = store.get('pvx.lwdG', {}) || {};
  return `<div class="lw-draw" role="toolbar" aria-label="Çizim araçları">${LWD_G.map(g => {
    if (!g) return '<i></i>';
    const [id, , L] = g;
    if (!L) { const x = LWD_I[id]; return `<span class="lwd-g"><button type="button" data-d="${id}" title="${x[1]}" aria-label="${x[1]}">${lwdIco(id)}</button></span>`; }
    const k = L.includes(sel[id]) ? sel[id] : L[0], x = LWD_I[k];
    return `<span class="lwd-g"><button type="button" data-d="${k}" data-g="${id}" title="${x[1]}" aria-label="${x[1]}">${lwdIco(k)}</button>${L.length > 1 ? `<button type="button" class="lwd-more" data-gm="${id}" title="${esc(g[1])}: diğer araçlar" aria-label="${esc(g[1])}: diğer araçlar" aria-haspopup="true"><svg viewBox="0 0 8 12" aria-hidden="true"><path d="M2 2l4 4-4 4"/></svg></button>` : ''}</span>`;
  }).join('')}</div>`;
};
function lwdFly(box, bar, id, btn) {
  const old = document.querySelector('.lwd-fly'); if (old) { const same = old.dataset.g === id; old.remove(); if (same) return; }
  const g = LWD_G.find(x => x && x[0] === id); if (!g) return;
  const D = box._dw, f = document.createElement('div'); f.className = 'lwd-fly'; f.dataset.g = id; f.setAttribute('role', 'menu');
  f.innerHTML = `<b>${esc(g[1])}</b>` + g[2].map(k => `<button type="button" role="menuitem" data-fk="${k}" class="${D && D.tool === k ? 'on' : ''}">${lwdIco(k)}<span>${esc(LWD_I[k][1])}</span></button>`).join('');
  document.body.appendChild(f);
  const r = btn.getBoundingClientRect(), fh = f.offsetHeight;
  f.style.left = Math.min(innerWidth - f.offsetWidth - 6, r.right + 6) + 'px'; f.style.top = Math.max(6, Math.min(innerHeight - fh - 6, r.top - 8)) + 'px';
  f.addEventListener('click', e => {
    const b = e.target.closest('[data-fk]'); if (!b) return; const k = b.dataset.fk;
    const sel = store.get('pvx.lwdG', {}) || {}; sel[id] = k; store.set('pvx.lwdG', sel);
    const mb = bar.querySelector(`[data-g="${id}"]`); if (mb) { mb.dataset.d = k; mb.title = LWD_I[k][1]; mb.setAttribute('aria-label', LWD_I[k][1]); mb.innerHTML = lwdIco(k); }
    f.remove(); if (D && D.tool !== k && mb) mb.click(); else if (D && mb) { D.setTool(k); }
  });
  setTimeout(() => document.addEventListener('pointerdown', function cl(e) { if (!f.contains(e.target) && !e.target.closest('[data-gm]')) { f.remove(); document.removeEventListener('pointerdown', cl); } }), 0);
}
function lwdStep(b) { const n = b.length; if (n < 2) return 86400; const d = []; for (let i = Math.max(1, n - 12); i < n; i++) d.push(b[i].time - b[i - 1].time); d.sort((x, y) => x - y); return d[d.length >> 1] || 86400; }
function lwdT2L(b, t) {
  const n = b.length; if (!n) return 0;
  if (t >= b[n - 1].time) return n - 1 + (t - b[n - 1].time) / lwdStep(b);
  if (t <= b[0].time) return n > 1 ? (t - b[0].time) / (b[1].time - b[0].time || 86400) : 0;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].time <= t) lo = m; else hi = m; }
  return lo + (t - b[lo].time) / ((b[hi].time - b[lo].time) || 1);
}
function lwdL2T(b, l) {
  const n = b.length;
  if (l >= n - 1) return b[n - 1].time + (l - (n - 1)) * lwdStep(b);
  if (l <= 0) return b[0].time + l * (n > 1 ? (b[1].time - b[0].time) : 86400);
  const i = Math.floor(l); return b[i].time + (l - i) * (b[i + 1].time - b[i].time);
}
function lwdSetup(box, sym) {
  const o = store.get('pvx.drwO', {});
  const key = () => 'pvx.drw.' + sym + (box._bc && box._bc.cur === 'USD' ? ':USD' : '');
  const D = box._dw = { sym, key, tool: 'cur', mag: !!o.mag, lock: !!o.lock, hide: !!o.hide, sel: -1, draft: null, list: store.get(key(), []) };
  const plot = $('.lw-plot', box);
  D.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); D.svg.setAttribute('class', 'lw-svg');
  D.cap = document.createElement('div'); D.cap.className = 'lw-cap';
  plot.append(D.svg, D.cap);
  // çizimin üstüne gelince / seçilince küçük araç çubuğu: kaydır, kopyala, sil
  D.tb = document.createElement('div'); D.tb.className = 'lw-tb'; D.tb.hidden = true;
  D.tb.innerHTML = '<button type="button" data-tb="l" title="Bir mum sola (Shift: 10 mum)">◀</button><button type="button" data-tb="r" title="Bir mum sağa (Shift: 10 mum)">▶</button><button type="button" data-tb="u" title="Yukarı">▲</button><button type="button" data-tb="d" title="Aşağı">▼</button><button type="button" data-tb="c" title="Kopyala">⧉</button><button type="button" data-tb="x" class="del" title="Sil">🗑</button>';
  plot.append(D.tb); D.hov = -1;
  D.svg.addEventListener('pointerover', e => { const g = e.target.closest('[data-i]'); if (g && !D.lock && D.hov !== +g.dataset.i) { D.hov = +g.dataset.i; clearTimeout(D.hovT); lwdTb(box); } });
  D.svg.addEventListener('pointerout', e => { if (!e.target.closest('[data-i]')) return; clearTimeout(D.hovT); D.hovT = setTimeout(() => { D.hov = -1; lwdTb(box); }, 900); });
  D.tb.addEventListener('pointerenter', () => clearTimeout(D.hovT));
  D.tb.addEventListener('pointerleave', () => { clearTimeout(D.hovT); D.hovT = setTimeout(() => { D.hov = -1; lwdTb(box); }, 600); });
  D.tb.addEventListener('pointerdown', e => e.stopPropagation());
  D.tb.addEventListener('click', e => {
    const b = e.target.closest('[data-tb]'); if (!b) return; e.stopPropagation();
    const i = D.tb._i, sh = D.list[i], L = box._lw; if (!sh || !L || !L.bars) return;
    const k = b.dataset.tb, n = e.shiftKey ? 10 : 1;
    if (k === 'x') { D.list.splice(i, 1); D.sel = -1; D.hov = -1; save(); lwdRender(box); return; }
    if (k === 'c') { const cp = JSON.parse(JSON.stringify(sh)); const dl = Math.max(3, Math.round((L.chart.timeScale().getVisibleLogicalRange() || { to: 30, from: 0 }).to - (L.chart.timeScale().getVisibleLogicalRange() || { from: 0 }).from) / 20);
      for (const z of ['a', 'b', 'c']) if (cp[z]) cp[z].t = lwdL2T(L.bars, lwdT2L(L.bars, cp[z].t) + dl);
      if (cp.pts) cp.pts.forEach(q => { q.t = lwdL2T(L.bars, lwdT2L(L.bars, q.t) + dl); });
      D.list.push(cp); D.sel = D.list.length - 1; save(); lwdRender(box); return; }
    const rg = L.main.coordinateToPrice(0), rg2 = L.main.coordinateToPrice(40), dp = (rg != null && rg2 != null ? Math.abs(rg - rg2) : 0) * n / 4;
    for (const q of ['a', 'b', 'c'].map(z => sh[z]).filter(Boolean).concat(sh.pts || [])) {
      if (k === 'l' || k === 'r') q.t = lwdL2T(L.bars, lwdT2L(L.bars, q.t) + (k === 'l' ? -n : n));
      else q.p += k === 'u' ? dp : -dp;
    }
    D.sel = i; save(); lwdRender(box);
  });
  const save = () => { store.set(key(), D.list.slice(-80)); };
  const opt = () => store.set('pvx.drwO', { mag: D.mag, lock: D.lock, hide: D.hide });
  const bar = $('.lw-draw', box);
  const paint = () => $$('[data-d]', bar).forEach(b => { const k = b.dataset.d; b.classList.toggle('on', k === D.tool || (k === 'mag' && D.mag) || (k === 'lock' && D.lock) || (k === 'eye' && D.hide)); });
  const setTool = k => { D.tool = k; D.draft = null; D.cap.classList.toggle('on', k !== 'cur'); paint(); lwdRender(box); };
  D.setTool = setTool; D.save = save;
  paint();
  bar.addEventListener('click', e => {
    const gm = e.target.closest('[data-gm]'); if (gm) { lwdFly(box, bar, gm.dataset.gm, gm); return; }
    const b = e.target.closest('[data-d]'); if (!b) return; const k = b.dataset.d;
    if (k === 'emo') { lwdFly(box, bar, 'em', b); return; }
    if (k === 'zm') { const L = box._lw; if (L && L.chart) { const ts = L.chart.timeScale(), r = ts.getVisibleLogicalRange(); if (r) { const w = r.to - r.from, nw = e.shiftKey ? w * 2 : Math.max(10, w / 2); ts.setVisibleLogicalRange({ from: r.to - nw, to: r.to }); } } return; }
    if (k === 'mag') { D.mag = !D.mag; opt(); paint(); return; }
    if (k === 'lock') { D.lock = !D.lock; D.sel = -1; opt(); paint(); lwdRender(box); return; }
    if (k === 'eye') { D.hide = !D.hide; opt(); paint(); lwdRender(box); return; }
    if (k === 'del') { if (D.sel >= 0) D.list.splice(D.sel, 1); else D.list = []; D.sel = -1; D.draft = null; save(); lwdRender(box); return; }
    if (D.hide && k !== 'cur') { D.hide = false; opt(); }
    setTool(D.tool === k ? 'cur' : k);
  });
  // ekrandaki noktayı (zaman, fiyat) çiftine çevir
  const at = (e, el) => {
    const L = box._lw; if (!L || !L.main || !L.bars) return null;
    const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let l = L.chart.timeScale().coordinateToLogical(x), p = L.main.coordinateToPrice(y);
    if (l == null || p == null) return null;
    if (D.mag) {
      const i = Math.max(0, Math.min(L.bars.length - 1, Math.round(l))), b = L.disp[i] || L.bars[i];
      const vs = [b.open, b.high, b.low, b.close].filter(v => v != null);
      p = vs.reduce((a, v) => Math.abs(v - p) < Math.abs(a - p) ? v : a, vs[0]); l = i;
    }
    return { t: lwdL2T(L.bars, l), p, x, y };
  };
  const done = sh => { delete sh.a.x; delete sh.a.y; if (sh.b) { delete sh.b.x; delete sh.b.y; } if (sh.pts) sh.pts = sh.pts.map(q => ({ t: q.t, p: q.p })); if ((sh.k === 'lp' || sh.k === 'sp') && !sh.c) sh.c = { t: sh.a.t, p: sh.a.p - (sh.b.p - sh.a.p) / 2 }; if (sh.k === 'ch' && !sh.c) { const d = Math.abs(sh.b.p - sh.a.p) * 0.35 || sh.a.p * 0.02; sh.c = { t: sh.a.t, p: sh.a.p - d }; } D.list.push(sh); D.sel = D.list.length - 1; save(); setTool('cur'); };
  let down = null;
  D.cap.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const P = at(e, D.cap); if (!P) return; const k = D.tool;
    if (LWD_ONE.has(k)) {
      let txt = '';
      if (k === 'tx') { txt = (prompt('Metin') || '').trim().slice(0, 80); if (!txt) return; }
      if (LWD_EM[k]) txt = LWD_EM[k];
      done({ k, a: P, txt }); return;
    }
    if (k === 'br') { D.draft = { k, a: P, pts: [P] }; down = P; lwdRender(box); return; }
    if (LWD_NP[k]) { if (!D.draft) D.draft = { k, a: P, pts: [P, { ...P }] }; else { D.draft.pts[D.draft.pts.length - 1] = P; if (D.draft.pts.length >= LWD_NP[k]) { done(D.draft); D.draft = null; } else D.draft.pts.push({ ...P }); } lwdRender(box); return; }
    if (!D.draft) { D.draft = { k, a: P, b: { ...P } }; down = P; } else { D.draft.b = P; done(D.draft); D.draft = null; down = null; }
    lwdRender(box);
  });
  D.cap.addEventListener('pointermove', e => { if (!D.draft) return; const P = at(e, D.cap); if (!P) return; if (LWD_NP[D.draft.k]) { D.draft.pts[D.draft.pts.length - 1] = P; lwdRender(box); return; } if (D.draft.k === 'br') { if (!down) return; const q = D.draft.pts[D.draft.pts.length - 1]; if (Math.hypot(P.x - q.x, P.y - q.y) > 3) D.draft.pts.push(P); } else D.draft.b = P; lwdRender(box); });
  // sürükleyerek de çizilebilsin
  D.cap.addEventListener('pointerup', e => {
    if (!D.draft || !down) return; const P = at(e, D.cap); if (!P) return;
    if (D.draft.k === 'br') { if (D.draft.pts.length > 1) done(D.draft); D.draft = null; down = null; lwdRender(box); return; }
    if (Math.hypot(P.x - down.x, P.y - down.y) > 10) { D.draft.b = P; done(D.draft); D.draft = null; lwdRender(box); }
    down = null;
  });
  // çizimi seç, taşı, ucundan uzat
  let drag = null;
  D.svg.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-i]'); if (!g || D.lock) return;
    e.preventDefault(); e.stopPropagation();
    const i = +g.dataset.i, L = box._lw; D.sel = i;
    const P = at(e, plot); if (!P || !L) { lwdRender(box); return; }
    drag = { i, h: e.target.dataset.h, P, l0: lwdT2L(L.bars, P.t), o: JSON.parse(JSON.stringify(D.list[i])) };
    try { D.svg.setPointerCapture(e.pointerId); } catch { /* yok */ }
    lwdRender(box);
  });
  D.svg.addEventListener('pointermove', e => {
    if (!drag) return; const L = box._lw, P = at(e, plot); if (!P || !L) return;
    const sh = D.list[drag.i]; if (!sh) return;
    if (drag.h) sh[drag.h] = { t: P.t, p: P.p };
    else {
      const dl = lwdT2L(L.bars, P.t) - drag.l0, dp = P.p - drag.P.p;
      for (const z of ['a', 'b', 'c']) if (drag.o[z]) sh[z] = { t: lwdL2T(L.bars, lwdT2L(L.bars, drag.o[z].t) + dl), p: drag.o[z].p + dp };
      if (drag.o.pts) sh.pts = drag.o.pts.map(q => ({ t: lwdL2T(L.bars, lwdT2L(L.bars, q.t) + dl), p: q.p + dp }));
    }
    lwdRender(box);
  });
  const end = () => { if (drag) { drag = null; save(); } };
  D.svg.addEventListener('pointerup', end); D.svg.addEventListener('pointercancel', end);
  plot.addEventListener('pointerdown', e => { if (D.sel >= 0 && !e.target.closest('.lw-svg [data-i]')) { D.sel = -1; lwdRender(box); } });
}
function lwFibLater(box) { if (!box || box._fibRaf) return; box._fibRaf = requestAnimationFrame(() => { box._fibRaf = 0; lwFibPos(box); }); }
function lwFibPos(box) {
  lwStCloud(box); try { lwPat(box); } catch (e) { /* formasyon çizilemedi */ }
  const L = box._lw; if (!L || !L.plot) return; let lay = L.plot.querySelector('.lw-flb');
  const F = (box._fib || []).filter(f => !lwHid(f.k));
  if (!F.length) { if (lay) lay.innerHTML = ''; return; }
  if (!lay) { lay = document.createElement('div'); lay.className = 'lw-flb'; if (getComputedStyle(L.plot).position === 'static') L.plot.style.position = 'relative'; L.plot.appendChild(lay); }
  const ts = L.chart.timeScale(); let x = ts.timeToCoordinate(F[0].t); if (x == null || x < 0) x = 0; x = Math.min(x, Math.max(0, L.plot.clientWidth - 160));
  lay.innerHTML = F.map(f => { const y = f.s.priceToCoordinate(f.p); return y == null ? '' : `<span style="left:${Math.round(x) + 4}px;top:${Math.round(y)}px;color:${f.col}">${f.txt}</span>`; }).join('');
}
/* ---- otomatik formasyon: mum formasyonları, ikili dip/tepe, OBO/TOBO ve giriş/stop/hedef seviyeleri ---- */
function patFind(B) {
  const n = B.length; if (n < 40) return null;
  const O = B.map(b => b.open), H = B.map(b => b.high), L = B.map(b => b.low), C = B.map(b => b.close);
  if (O.some(v => v == null) || H.some(v => v == null)) return null;
  const tr = C.map((_, i) => i ? Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1])) : H[i] - L[i]);
  const atr = tr.slice(-14).reduce((a, b) => a + b, 0) / 14;
  // mum formasyonları (son 60 mum)
  const cs = [];
  for (let i = Math.max(2, n - 60); i < n; i++) {
    const body = Math.abs(C[i] - O[i]), rng = H[i] - L[i] || 1e-12, up = H[i] - Math.max(O[i], C[i]), dn = Math.min(O[i], C[i]) - L[i];
    const pb = Math.abs(C[i - 1] - O[i - 1]), fall = C[i - 1] < C[Math.max(0, i - 5)], rise = C[i - 1] > C[Math.max(0, i - 5)];
    let t = null, d = 0;
    if (C[i] > O[i] && C[i - 1] < O[i - 1] && C[i] >= O[i - 1] && O[i] <= C[i - 1] && body > pb && fall) { t = 'Yutan boğa'; d = 1; }
    else if (C[i] < O[i] && C[i - 1] > O[i - 1] && C[i] <= O[i - 1] && O[i] >= C[i - 1] && body > pb && rise) { t = 'Yutan ayı'; d = -1; }
    else if (dn >= 2 * body && up <= body * 0.6 && body / rng > 0.08 && fall && rng > atr * 0.8) { t = 'Çekiç'; d = 1; }
    else if (up >= 2 * body && dn <= body * 0.6 && body / rng > 0.08 && rise && rng > atr * 0.8) { t = 'Kayan yıldız'; d = -1; }
    else if (body <= rng * 0.08 && rng > atr * 0.9) { t = 'Doji'; d = 0; }
    if (t) cs.push({ i, t, d });
  }
  const cdl = cs.filter(c => c.d !== 0).slice(-3).concat(cs.filter(c => c.d === 0).slice(-1)).sort((a, b) => a.i - b.i);
  // dönüş noktaları (5 mum sağ-sol)
  const w = 5, hi = [], lo = [];
  for (let i = Math.max(w, n - 220); i < n - 2; i++) {
    const r = Math.min(n - 1, i + w);
    let isH = true, isL = true;
    for (let j = i - w; j <= r; j++) { if (j === i) continue; if (H[j] > H[i]) isH = false; if (L[j] < L[i]) isL = false; }
    if (isH) hi.push(i); if (isL) lo.push(i);
  }
  const maxH = (a, b) => { let k = a; for (let j = a; j <= b; j++) if (H[j] > H[k]) k = j; return k; };
  const minL = (a, b) => { let k = a; for (let j = a; j <= b; j++) if (L[j] < L[k]) k = j; return k; };
  const tol = Math.max(atr * 1.2, C[n - 1] * 0.015);
  const cands = [];
  // ikili dip / ikili tepe
  for (let a = 0; a < lo.length; a++) for (let b = a + 1; b < lo.length; b++) {
    const i1 = lo[a], i2 = lo[b]; if (i2 - i1 < 8 || n - 1 - i2 > 60) continue;
    if (Math.abs(L[i1] - L[i2]) > tol) continue;
    const m = maxH(i1, i2); if (H[m] - Math.max(L[i1], L[i2]) < atr * 2.5) continue;
    if (L[minL(i1, i2)] < Math.min(L[i1], L[i2]) - tol * 0.5) continue;
    cands.push({ k: 'W', d: 1, pts: [i1, m, i2], neck: H[m], low: Math.min(L[i1], L[i2]), last: i2, nm: 'İkili dip (W)' });
  }
  for (let a = 0; a < hi.length; a++) for (let b = a + 1; b < hi.length; b++) {
    const i1 = hi[a], i2 = hi[b]; if (i2 - i1 < 8 || n - 1 - i2 > 60) continue;
    if (Math.abs(H[i1] - H[i2]) > tol) continue;
    const m = minL(i1, i2); if (Math.min(H[i1], H[i2]) - L[m] < atr * 2.5) continue;
    if (H[maxH(i1, i2)] > Math.max(H[i1], H[i2]) + tol * 0.5) continue;
    cands.push({ k: 'M', d: -1, pts: [i1, m, i2], neck: L[m], low: Math.max(H[i1], H[i2]), last: i2, nm: 'İkili tepe (M)' });
  }
  // TOBO / OBO
  for (let a = 0; a + 2 < lo.length; a++) {
    const s1 = lo[a], hd = lo[a + 1], s2 = lo[a + 2]; if (n - 1 - s2 > 60 || s2 - s1 < 10) continue;
    if (!(L[hd] < L[s1] - atr * 0.8 && L[hd] < L[s2] - atr * 0.8) || Math.abs(L[s1] - L[s2]) > tol * 1.5) continue;
    if (L[minL(s1, s2)] < L[hd] - atr * 0.2) continue;
    const m1 = maxH(s1, hd), m2 = maxH(hd, s2);
    cands.push({ k: 'TOBO', d: 1, pts: [s1, m1, hd, m2, s2], neckL: [m1, H[m1], m2, H[m2]], neck: Math.max(H[m1], H[m2]), low: L[hd], last: s2, nm: 'Ters OBO (TOBO)' });
  }
  for (let a = 0; a + 2 < hi.length; a++) {
    const s1 = hi[a], hd = hi[a + 1], s2 = hi[a + 2]; if (n - 1 - s2 > 60 || s2 - s1 < 10) continue;
    if (!(H[hd] > H[s1] + atr * 0.8 && H[hd] > H[s2] + atr * 0.8) || Math.abs(H[s1] - H[s2]) > tol * 1.5) continue;
    if (H[maxH(s1, s2)] > H[hd] + atr * 0.2) continue;
    const m1 = minL(s1, hd), m2 = minL(hd, s2);
    cands.push({ k: 'OBO', d: -1, pts: [s1, m1, hd, m2, s2], neckL: [m1, L[m1], m2, L[m2]], neck: Math.min(L[m1], L[m2]), low: H[hd], last: s2, nm: 'OBO' });
  }
  // en yeni ve geçerli olanı seç: boyun çizgisi kırıldıysa durum "kırdı", ters yönde bozulduysa ele
  let best = null;
  for (const c of cands) {
    let brk = null, bad = false;
    for (let j = c.last + 1; j < n; j++) {
      if (c.d > 0 ? C[j] < c.low - atr * 0.3 : C[j] > c.low + atr * 0.3) { bad = true; break; }
      if (brk == null && (c.d > 0 ? C[j] > c.neck : C[j] < c.neck)) brk = j;
    }
    if (bad || (brk != null && n - 1 - brk > 25)) continue;
    c.brk = brk; c.sc = c.last + (c.k.length > 1 && c.k !== 'W' ? 3 : 0);
    if (!best || c.sc > best.sc) best = c;
  }
  let set = null;
  if (best) {
    const e = C[n - 1], hgt = Math.abs(best.neck - best.low), d = best.d;
    const stop = d > 0 ? best.low - atr * 0.3 : best.low + atr * 0.3;
    const t1 = best.neck + d * hgt, t2 = best.neck + d * hgt * 1.618;
    if ((d > 0 && t1 > e && stop < e) || (d < 0 && t1 < e && stop > e)) set = { e, stop, t1, t2, d };
  }
  return { cdl, pat: best, set, atr };
}
function lwPat(box) {
  const L = box._lw; if (!L || !L.plot || !L.main) return;
  let cv = L.plot.querySelector('.lw-pat');
  const on = box._bc && (box._bc.ind || []).includes('pat') && !lwHid('pat') && !L.pct;
  if (!on) { if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); return; }
  const B = L.bars; if (!B || !B.length) return;
  const sig = B.length + ':' + B[B.length - 1].close;
  if (box._patK !== sig) { box._patK = sig; box._patR = patFind(B); }
  const R = box._patR;
  if (!cv) { cv = document.createElement('canvas'); cv.className = 'lw-pat'; if (getComputedStyle(L.plot).position === 'static') L.plot.style.position = 'relative'; L.plot.appendChild(cv); }
  const ts = L.chart.timeScale(), pn = L.chart.panes ? L.chart.panes()[0] : null;
  const W = ts.width(), Hh = pn && pn.getHeight ? pn.getHeight() : L.plot.clientHeight - ts.height(), dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); cv.style.width = W + 'px'; cv.style.height = Hh + 'px'; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
  if (!R) return;
  const X = i => ts.timeToCoordinate(B[i].time), Y = v => L.main.priceToCoordinate(v);
  const GR = '#16a34a', RD = '#e5484d', BL = '#2962ff';
  g.font = '600 11.5px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
  const used = [];
  const tag = (x, y, t, col, al) => { const w = g.measureText(t).width + 14, h = 20; let x0 = al === 'r' ? x - w : al === 'c' ? x - w / 2 : x; x0 = Math.max(2, Math.min(W - w - 2, x0)); let y0 = Math.max(2, Math.min(Hh - h - 2, y - h / 2));
    const hit = yy => used.some(r => x0 < r[0] + r[2] && x0 + w > r[0] && yy < r[1] + r[3] + 2 && yy + h + 2 > r[1]);
    if (hit(y0)) { for (let k = 1; k < 8; k++) { const a = y0 + k * (h + 3), b = y0 - k * (h + 3); if (b > 2 && !hit(b)) { y0 = b; break; } if (a < Hh - h - 2 && !hit(a)) { y0 = a; break; } } }
    used.push([x0, y0, w, h]); g.fillStyle = col; g.beginPath(); if (g.roundRect) g.roundRect(x0, y0, w, h, 5); else g.rect(x0, y0, w, h); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(t, x0 + 7, y0 + h / 2 + .5); };
  const pct = v => (v >= 0 ? '+%' : '-%') + F[1].format(Math.abs(v));
  const S = R.set;
  if (S) {
    const line = (v, col, t) => { const y = Y(v); if (y == null || isNaN(y) || y < 4 || y > Hh - 4) return; g.setLineDash([6, 5]); g.strokeStyle = col; g.lineWidth = 1.3; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]); tag(W - 8, y, t, col, 'r'); };
    line(S.t2, S.d > 0 ? GR : RD, `Hedef 2 ${fmtPx(S.t2)} (${pct((S.t2 / S.e - 1) * 100)})`);
    line(S.t1, S.d > 0 ? GR : RD, `Hedef 1 ${fmtPx(S.t1)} (${pct((S.t1 / S.e - 1) * 100)})`);
    line(S.e, BL, `Giriş (son fiyat) ${fmtPx(S.e)}`);
    line(S.stop, S.d > 0 ? RD : GR, `Stop ${fmtPx(S.stop)} (${pct((S.stop / S.e - 1) * 100)})`);
  }
  // mum formasyonları
  let lastX = -1e9;
  for (const c of R.cdl) {
    const x = X(c.i); if (x == null || x - lastX < 70) continue; const b = B[c.i]; lastX = x;
    const y = c.d < 0 ? Y(b.high) - 16 : Y(b.low) + 16; if (y == null || isNaN(y)) continue;
    tag(x, y, c.t, c.d > 0 ? GR : c.d < 0 ? RD : '#64748b', 'c');
  }
  const P = R.pat;
  if (P) {
    const col = P.d > 0 ? GR : RD, val = (i, k) => (k % 2 === 0) === (P.d > 0) ? B[i].low : B[i].high;
    g.lineWidth = 2.2; g.strokeStyle = col; g.lineJoin = 'round'; g.beginPath();
    let ok = true; P.pts.forEach((i, k) => { const x = X(i), y = Y(val(i, k)); if (x == null || y == null) { ok = false; return; } k ? g.lineTo(x, y) : g.moveTo(x, y); });
    const xe = X(B.length - 1), ye = Y(B[B.length - 1].close); if (ok && xe != null) g.lineTo(xe, ye);
    if (ok) g.stroke();
    // boyun çizgisi
    g.setLineDash([6, 4]); g.lineWidth = 1.5; g.beginPath();
    const x1 = X(P.pts[0]), x2 = X(B.length - 1);
    if (P.neckL) { const [a, va, b, vb] = P.neckL, xa = X(a), xb = X(b); if (xa != null && xb != null) { const sl = (Y(vb) - Y(va)) / ((xb - xa) || 1); g.moveTo(xa, Y(va)); g.lineTo(x2 + 30, Y(va) + sl * (x2 + 30 - xa)); } }
    else if (x1 != null) { g.moveTo(x1, Y(P.neck)); g.lineTo(x2 + 30, Y(P.neck)); }
    g.stroke(); g.setLineDash([]);
    const xm = X(P.pts[Math.floor(P.pts.length / 2)]), yb = Y(P.d > 0 ? P.low : P.low);
    if (xm != null && yb != null) tag(xm, yb + (P.d > 0 ? 28 : -28), P.nm + (P.brk != null ? (P.d > 0 ? ' · ▲ yukarı kırdı' : ' · ▼ aşağı kırdı') : ' · oluşuyor'), col, 'c');
    if (P.brk != null) { const xb = X(P.brk), b = B[P.brk]; if (xb != null) tag(xb + 8, Y(b.close) + (P.d > 0 ? 24 : -24), (P.d > 0 ? '⚡ AL @ ' : '⚡ SAT @ ') + fmtPx(b.close), col, 'l'); }
  }
}
// SuperTrend bulutu: çizgi ile fiyat arasını trend rengiyle boyar, dönüşlerde kutulu AL/SAT etiketi
function lwStCloud(box) {
  const L = box._lw; if (!L || !L.plot || !L.main) return;
  let cv = L.plot.querySelector('.lw-stc'); const S = box._st;
  if (!S || lwHid('st') || L.pct) { if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); return; }
  if (!cv) { cv = document.createElement('canvas'); cv.className = 'lw-stc'; if (getComputedStyle(L.plot).position === 'static') L.plot.style.position = 'relative'; L.plot.appendChild(cv); }
  const ts = L.chart.timeScale(), pn = L.chart.panes ? L.chart.panes()[0] : null;
  const W = ts.width(), H = pn && pn.getHeight ? pn.getHeight() : L.plot.clientHeight - ts.height(), dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const B = S.bars, C = S.C, n = B.length, vr = ts.getVisibleLogicalRange(); if (!vr) return;
  const i0 = Math.max(1, Math.floor(vr.from) - 1), i1 = Math.min(n - 1, Math.ceil(vr.to) + 1);
  const X = i => ts.timeToCoordinate(B[i].time), Y = v => L.main.priceToCoordinate(v);
  const side = i => S.up && S.up[i] != null ? 1 : S.dn && S.dn[i] != null ? -1 : 0, val = i => side(i) > 0 ? S.up[i] : side(i) < 0 ? S.dn[i] : null;
  const mid = i => { const b = B[i]; return b.open != null ? (b.open + b.close) / 2 : b.close != null ? b.close : b.value; };
  let i = i0;
  while (i <= i1) {
    const d = side(i); if (!d) { i++; continue; }
    const run = []; while (i <= i1 && side(i) === d) { const x = X(i), y = Y(val(i)), m = Y(mid(i)); if (x != null && y != null && m != null) run.push([x, y, m]); i++; }
    if (run.length < 1) continue;
    g.beginPath(); run.forEach((r, k) => k ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1])); for (let k = run.length - 1; k >= 0; k--) g.lineTo(run[k][0], run[k][2]); g.closePath();
    g.fillStyle = d > 0 ? 'rgba(22,163,74,.13)' : 'rgba(229,72,77,.13)'; g.fill();
    g.beginPath(); run.forEach((r, k) => k ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1])); g.strokeStyle = d > 0 ? C.up : C.dn; g.lineWidth = 1.8; g.lineJoin = 'round'; g.stroke();
  }
  g.font = '600 11px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = i0; k <= i1; k++) {
    const d = side(k); if (!d || side(k - 1) === d || !side(k - 1)) continue;
    const b = B[k], x = X(k); if (x == null) continue;
    const y0 = Y(d > 0 ? (b.low != null ? b.low : b.close != null ? b.close : b.value) : (b.high != null ? b.high : b.close != null ? b.close : b.value)); if (y0 == null) continue;
    const t = d > 0 ? 'AL' : 'SAT', w = g.measureText(t).width + 12, h = 18, y = d > 0 ? y0 + 16 : y0 - 16;
    const col = d > 0 ? C.up : C.dn;
    g.beginPath(); g.moveTo(x, d > 0 ? y0 + 4 : y0 - 4); g.lineTo(x - 5, d > 0 ? y - h / 2 : y + h / 2); g.lineTo(x + 5, d > 0 ? y - h / 2 : y + h / 2); g.closePath(); g.fillStyle = col; g.fill();
    g.beginPath(); if (g.roundRect) g.roundRect(x - w / 2, y - h / 2, w, h, 4); else g.rect(x - w / 2, y - h / 2, w, h); g.fill();
    g.fillStyle = '#fff'; g.fillText(t, x, y + .5);
  }
}
function lwdLater(box) { lwFibLater(box); const D = box && box._dw; if (!D || D.raf) return; D.raf = requestAnimationFrame(() => { D.raf = 0; lwdRender(box); }); }
function lwdRender(box) {
  const D = box._dw, L = box._lw; if (!D || !D.svg) return;
  if (!L || !L.main || !L.bars || !L.bars.length) { D.svg.innerHTML = ''; return; }
  const ch = L.chart, ts = ch.timeScale(), pn = ch.panes ? ch.panes()[0] : null;
  const W = ts.width(), H = pn && pn.getHeight ? pn.getHeight() : Math.max(0, $('.lw-plot', box).clientHeight - ts.height());
  for (const el of [D.svg, D.cap]) { el.style.width = W + 'px'; el.style.height = H + 'px'; }
  D.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (D.hide || L.pct) { D.svg.innerHTML = ''; return; }
  const C = lwColors(box), blue = '#2962ff', bars = L.bars;
  const X = t => ts.logicalToCoordinate(lwdT2L(bars, t)), Y = p => L.main.priceToCoordinate(p);
  const pt = q => { const x = X(q.t), y = Y(q.p); return x == null || y == null ? null : [x, y]; };
  const ln = (x1, y1, x2, y2, c, w, d) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w || 1.6}"${d ? ' stroke-dasharray="4 3"' : ''}/>`;
  const hit = (x1, y1, x2, y2) => `<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const lab = (x, y, t, c, anc) => `<text x="${x}" y="${y}" fill="${c}" text-anchor="${anc || 'start'}">${esc(t)}</text>`;
  const ext = (A, B) => { const dx = B[0] - A[0], dy = B[1] - A[1], k = 4 * (W + H) / (Math.hypot(dx, dy) || 1); return [A[0] + dx * k, A[1] + dy * k]; };
  const one = (sh, i, sel) => {
    const A = pt(sh.a), B = sh.b ? pt(sh.b) : null; if (!A || (sh.b && !B)) return '';
    let g = '';
    const hd = [];
    switch (sh.k) {
      case 'tr': g = ln(A[0], A[1], B[0], B[1], blue) + hit(A[0], A[1], B[0], B[1]); hd.push(['a', A], ['b', B]); break;
      case 'ray': { const E = ext(A, B); g = ln(A[0], A[1], E[0], E[1], blue) + hit(A[0], A[1], E[0], E[1]); hd.push(['a', A], ['b', B]); break; }
      case 'hl': g = ln(0, A[1], W, A[1], blue) + hit(0, A[1], W, A[1]) + `<rect class="tag" x="${W - 70}" y="${A[1] - 9}" width="68" height="18" rx="3" fill="${blue}"/>` + lab(W - 36, A[1] + 4, fmtPx(sh.a.p), '#fff', 'middle'); hd.push(['a', A]); break;
      case 'hr': g = ln(A[0], A[1], W, A[1], blue) + hit(A[0], A[1], W, A[1]) + lab(A[0] + 4, A[1] - 5, fmtPx(sh.a.p), blue); hd.push(['a', A]); break;
      case 'vl': g = ln(A[0], 0, A[0], H, blue) + hit(A[0], 0, A[0], H); hd.push(['a', A]); break;
      case 'em1': case 'em2': case 'em3': case 'em4': case 'em5': case 'em6': case 'em7': case 'em8': g = `<text x="${A[0]}" y="${A[1] + 9}" text-anchor="middle" font-size="26">${esc(sh.txt || '')}</text><rect class="hitr" x="${A[0] - 15}" y="${A[1] - 15}" width="30" height="30"/>`; hd.push(['a', A]); break;
      case 'tx': g = `<text class="tx" x="${A[0]}" y="${A[1]}" fill="${C.dk ? '#e6e8ee' : '#131722'}">${esc(sh.txt || '')}</text><rect class="hitr" x="${A[0] - 4}" y="${A[1] - 16}" width="${Math.max(30, (sh.txt || '').length * 7.6 + 8)}" height="22"/>`; hd.push(['a', A]); break;
      case 'rc': { const x = Math.min(A[0], B[0]), y = Math.min(A[1], B[1]), w = Math.abs(B[0] - A[0]), h = Math.abs(B[1] - A[1]); g = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${lwA(blue, 0.12)}" stroke="${blue}" stroke-width="1.4"/><rect class="hitr" x="${x}" y="${y}" width="${w}" height="${h}"/>`; hd.push(['a', A], ['b', B]); break; }
      case 'xl': { const E1 = ext(A, B), E2 = ext(B, A); g = ln(E2[0], E2[1], E1[0], E1[1], blue) + hit(E2[0], E2[1], E1[0], E1[1]); hd.push(['a', A], ['b', B]); break; }
      case 'arr': { const ang = Math.atan2(B[1] - A[1], B[0] - A[0]), q = 11, p1 = [B[0] - q * Math.cos(ang - 0.45), B[1] - q * Math.sin(ang - 0.45)], p2 = [B[0] - q * Math.cos(ang + 0.45), B[1] - q * Math.sin(ang + 0.45)];
        g = ln(A[0], A[1], B[0], B[1], blue, 2) + `<path d="M${p1[0]} ${p1[1]}L${B[0]} ${B[1]}L${p2[0]} ${p2[1]}" fill="none" stroke="${blue}" stroke-width="2"/>` + hit(A[0], A[1], B[0], B[1]); hd.push(['a', A], ['b', B]); break; }
      case 'ch': {
        const Cq = sh.c ? pt(sh.c) : null; g = ln(A[0], A[1], B[0], B[1], blue) + hit(A[0], A[1], B[0], B[1]);
        if (Cq) { const sl = (B[0] - A[0]) ? (B[1] - A[1]) / (B[0] - A[0]) : 0, off = Cq[1] - (A[1] + sl * (Cq[0] - A[0])), A2 = [A[0], A[1] + off], B2 = [B[0], B[1] + off];
          g = `<path d="M${A[0]} ${A[1]}L${B[0]} ${B[1]}L${B2[0]} ${B2[1]}L${A2[0]} ${A2[1]}Z" fill="${lwA(blue, 0.08)}" stroke="none"/>` + g + ln(A2[0], A2[1], B2[0], B2[1], blue) + ln((A[0] + A2[0]) / 2, (A[1] + A2[1]) / 2, (B[0] + B2[0]) / 2, (B[1] + B2[1]) / 2, blue, 1, 1) + hit(A2[0], A2[1], B2[0], B2[1]);
          hd.push(['c', [(A2[0] + B2[0]) / 2, (A2[1] + B2[1]) / 2]]); }
        hd.push(['a', A], ['b', B]); break;
      }
      case 'el': { const cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2, rx = Math.abs(B[0] - A[0]) / 2, ry = Math.abs(B[1] - A[1]) / 2; g = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${lwA(blue, 0.1)}" stroke="${blue}" stroke-width="1.6"/><ellipse class="hitr" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`; hd.push(['a', A], ['b', B]); break; }
      case 'br': { const P2 = (sh.pts || []).map(pt).filter(Boolean); if (P2.length < 2) return ''; const d = 'M' + P2.map(q => q[0] + ' ' + q[1]).join('L'); g = `<path d="${d}" fill="none" stroke="${blue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path class="hit" d="${d}" fill="none"/>`; break; }
      case 'au': case 'ad': { const up = sh.k === 'au', c0 = up ? C.up : C.dn, y0 = A[1], x0 = A[0], s0 = up ? 1 : -1; g = `<path d="M${x0} ${y0}l9 ${12 * s0}h-5v${10 * s0}h-8v${-10 * s0}h-5z" fill="${c0}" stroke="${C.dk ? '#111' : '#fff'}" stroke-width="1"/><rect class="hitr" x="${x0 - 10}" y="${Math.min(y0, y0 + 22 * s0)}" width="20" height="22"/>`; hd.push(['a', A]); break; }
      case 'pat': case 'tri': { const P2 = (sh.pts || []).map(pt).filter(Boolean); if (P2.length < 2) return ''; const d = 'M' + P2.map(q => q[0] + ' ' + q[1]).join('L');
        const L5 = sh.k === 'pat' ? ['X', 'A', 'B', 'C', 'D'] : ['', '', ''], tc = C.dk ? '#e6e8ee' : '#131722';
        let f = ''; if (sh.k === 'tri' && P2.length === 3) f = `<path d="${d}Z" fill="${lwA(blue, 0.1)}"/>`; else for (let j = 0; j + 2 < P2.length; j += 2) f += `<path d="M${P2[j][0]} ${P2[j][1]}L${P2[j + 1][0]} ${P2[j + 1][1]}L${P2[j + 2][0]} ${P2[j + 2][1]}Z" fill="${lwA(blue, 0.1)}"/>`;
        g = f + `<path d="${d}${sh.k === 'tri' && P2.length === 3 ? 'Z' : ''}" fill="none" stroke="${blue}" stroke-width="1.6"/><path class="hit" d="${d}" fill="none"/>` + P2.map((q, j) => `<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="${blue}"/>` + (L5[j] ? `<text x="${q[0]}" y="${q[1] + (j % 2 ? -8 : 16)}" text-anchor="middle" font-size="12" font-weight="600" fill="${tc}">${L5[j]}</text>` : '')).join(''); break; }
      case 'lp': case 'sp': { const cp = sh.c ? pt(sh.c) : null, yS = cp ? cp[1] : A[1] - (B[1] - A[1]) / 2, x0 = Math.min(A[0], B[0]), w = Math.max(8, Math.abs(B[0] - A[0])), pS = sh.c ? sh.c.p : sh.a.p - (sh.b.p - sh.a.p) / 2;
        const tg = (sh.b.p / sh.a.p - 1) * 100, sl = (pS / sh.a.p - 1) * 100, rr = Math.abs(sh.a.p - pS) ? Math.abs(sh.b.p - sh.a.p) / Math.abs(sh.a.p - pS) : 0, tc = C.dk ? '#e6e8ee' : '#131722';
        const box2 = (y1, y2, c0) => `<rect x="${x0}" y="${Math.min(y1, y2)}" width="${w}" height="${Math.abs(y2 - y1)}" fill="${lwA(c0, 0.18)}" stroke="${lwA(c0, 0.6)}" stroke-width="1"/>`;
        g = box2(A[1], B[1], '#089981') + box2(A[1], yS, '#f23645') + ln(x0, A[1], x0 + w, A[1], tc, 1)
          + `<text x="${x0 + 4}" y="${B[1] + (B[1] < A[1] ? 14 : -5)}" font-size="11.5" fill="${tc}">Hedef ${fmtN(sh.b.p, 2)} (${tg >= 0 ? '+' : ''}${fmtN(tg, 2)}%)</text><text x="${x0 + 4}" y="${yS + (yS > A[1] ? -5 : 14)}" font-size="11.5" fill="${tc}">Stop ${fmtN(pS, 2)} (${sl >= 0 ? '+' : ''}${fmtN(sl, 2)}%)</text><text x="${x0 + 4}" y="${A[1] - 4}" font-size="11.5" font-weight="600" fill="${tc}">Giriş ${fmtN(sh.a.p, 2)} · R/R ${fmtN(rr, 2)}</text>`
          + `<rect class="hitr" x="${x0}" y="${Math.min(A[1], B[1], yS)}" width="${w}" height="${Math.max(A[1], B[1], yS) - Math.min(A[1], B[1], yS)}"/>`;
        hd.push(['a', A], ['b', B]); if (cp) hd.push(['c', [x0 + w / 2, yS]]); break; }
      case 'fib': {
        const x1 = Math.min(A[0], B[0]), x2 = Math.max(Math.max(A[0], B[0]), x1 + 60);
        for (let j = 0; j < LWD_FIB.length; j++) {
          const [lv, c] = LWD_FIB[j], pr = sh.b.p + (sh.a.p - sh.b.p) * lv, y = Y(pr); if (y == null) continue;
          const nx = LWD_FIB[j + 1], y2 = nx ? Y(sh.b.p + (sh.a.p - sh.b.p) * nx[0]) : null;
          if (y2 != null) g += `<rect x="${x1}" y="${Math.min(y, y2)}" width="${x2 - x1}" height="${Math.abs(y2 - y)}" fill="${lwA(c, 0.08)}"/>`;
          g += ln(x1, y, x2, y, c, 1.2) + lab(x1 + 4, y - 3, `${String(lv).replace('.', ',')} (${fmtPx(pr)})`, c);
        }
        g += ln(A[0], A[1], B[0], B[1], C.cross, 1, 1) + `<rect class="hitr" x="${x1}" y="${Math.min(A[1], B[1])}" width="${x2 - x1}" height="${Math.abs(B[1] - A[1])}"/>`;
        hd.push(['a', A], ['b', B]); break;
      }
      case 'ms': {
        const up = sh.b.p >= sh.a.p, c = up ? C.up : C.dn, dp = sh.b.p - sh.a.p, pc = sh.a.p ? dp / sh.a.p * 100 : 0;
        const nb = Math.round(lwdT2L(bars, sh.b.t) - lwdT2L(bars, sh.a.t));
        const x = Math.min(A[0], B[0]), y = Math.min(A[1], B[1]), w = Math.abs(B[0] - A[0]), h = Math.abs(B[1] - A[1]);
        const txt = `${dp >= 0 ? '+' : '−'}${fmtPx(Math.abs(dp))} (${fmtPct(pc)}) · ${Math.abs(nb)} mum`;
        const tw = txt.length * 6.6 + 14, ty = up ? y - 26 : y + h + 4, tx = x + w / 2 - tw / 2;
        g = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${lwA(c, 0.16)}"/>` + ln(A[0], A[1], B[0], B[1], c, 1.4, 1) +
          `<rect x="${tx}" y="${ty}" width="${tw}" height="22" rx="4" fill="${c}"/>` + lab(x + w / 2, ty + 15, txt, '#fff', 'middle') + `<rect class="hitr" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
        hd.push(['a', A], ['b', B]); break;
      }
      default: return '';
    }
    const hs = sel ? hd.map(([h, P]) => `<circle class="hd" data-h="${h}" cx="${P[0]}" cy="${P[1]}" r="5"/>`).join('') : '';
    return `<g data-i="${i}" class="${sel ? 'sel' : ''}${D.lock ? ' lk' : ''}">${g}${hs}</g>`;
  };
  let h = `<defs><clipPath id="lwdc"><rect width="${W}" height="${H}"/></clipPath></defs><g clip-path="url(#lwdc)">`;
  D.list.forEach((sh, i) => { h += one(sh, i, i === D.sel && !D.lock); });
  if (D.draft) h += one(D.draft, -1, false);
  D.svg.innerHTML = h + '</g>';
  lwdTb(box);
}
function lwdTb(box) {
  const D = box._dw; if (!D || !D.tb) return;
  const i = D.sel >= 0 ? D.sel : D.hov;
  const g = i >= 0 && !D.lock && !D.hide && !D.draft && D.tool === 'cur' ? D.svg.querySelector(`g[data-i="${i}"]`) : null;
  if (!g) { D.tb.hidden = true; return; }
  let bb; try { bb = g.getBBox(); } catch { D.tb.hidden = true; return; }
  const W = D.svg.clientWidth || 600, H = D.svg.clientHeight || 300;
  D.tb._i = i; D.tb.hidden = false;
  const tw = D.tb.offsetWidth || 190, th = D.tb.offsetHeight || 32;
  let x = Math.max(4, Math.min(W - tw - 4, bb.x + bb.width / 2 - tw / 2)), y = bb.y - th - 8;
  if (y < 4) y = Math.min(H - th - 4, bb.y + bb.height + 8);
  D.tb.style.left = x + 'px'; D.tb.style.top = Math.max(4, y) + 'px';
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
  $$('.lw').forEach(w => { const box = w.parentElement, D = box && box._dw; if (D && D.sel >= 0) { D.list.splice(D.sel, 1); D.sel = -1; D.save(); lwdRender(box); e.preventDefault(); } });
});
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; $$('.lw').forEach(w => { const D = w.parentElement && w.parentElement._dw; if (D && (D.tool !== 'cur' || D.draft)) D.setTool('cur'); }); });
// sol üstteki bilgi satırı: imlecin üstündeki mumun açılış / yüksek / düşük / kapanış değeri
function lwLegend(box, p) {
  const st = box._bc, L = box._lw, leg = box && $('.lw-leg', box); if (!st || !L || !leg || !L.bars) return;
  const bars = L.bars, n = bars.length;
  let i = n - 1;
  if (p && p.time != null) { const t = p.time; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; } i = lo; }
  const b = bars[i], d = L.disp[i] || b, pv = i ? bars[i - 1].close : b.open, chg = b.close - pv, cp = pv ? chg / pv * 100 : 0;
  const ivT = (LW_IV.find(x => x[0] === st.iv) || [0, ''])[1], cls = chg >= 0 ? 'up-t' : 'down-t';
  let h = `<div class="lw-l1"><b class="lw-sym">${esc(bcNameOf(st.sym))}</b><span class="lw-iv-t">${esc(ivT)}${st.tl ? (st.cur === 'USD' ? ' · $' : ' · ₺') : ''}</span>${st.tl && !/^FON:/.test(st.sym) ? '<span class="dly" title="Borsa İstanbul fiyatları yaklaşık 15 dakika gecikmelidir">15 dk gecikmeli</span>' : ''}`;
  if (L.pct) {
    h += `<span><i style="background:${BC_COL[0]}"></i><b>${fmtPx(b.close)}</b> <b class="${cls}">${fmtPct(cp)}</b></span>`;
    for (const { x } of L.cser) {
      let lo = 0, hi = x.b.length - 1; const t = b.time;
      if (x.b[0].time > t) { h += `<span class="lw-cs"><i style="background:${x.col}"></i>${esc(bcNameOf(x.s))} —</span>`; continue; }
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (x.b[m].time <= t) lo = m; else hi = m - 1; }
      const a = x.b[lo], ap = lo ? x.b[lo - 1].close : a.open, ac = ap ? (a.close / ap - 1) * 100 : 0;
      h += `<span class="lw-cs"><i style="background:${x.col}"></i>${esc(bcNameOf(x.s))} <b>${fmtPx(a.close)}</b> <b class="${ac >= 0 ? 'up-t' : 'down-t'}">${fmtPct(ac)}</b></span>`;
    }
    h += '</div><div class="lw-l2">Eksen: görünen ilk güne göre yüzde değişim</div>';
  } else {
    if (bars.fund) h += `<span class="lw-ohlc">Önceki ay sonu <b class="${cls}">${fmtPx(d.open)}</b> Ay sonu <b class="${cls}">${fmtPx(d.close)}</b> <b class="${cls}">${fmtPct(d.open ? (d.close / d.open - 1) * 100 : 0)}</b></span></div>`;
    else h += `<span class="lw-ohlc">A<b class="${cls}">${fmtPx(d.open)}</b> Y<b class="${cls}">${fmtPx(d.high)}</b> D<b class="${cls}">${fmtPx(d.low)}</b> K<b class="${cls}">${fmtPx(d.close)}</b> <b class="${cls}">${chg >= 0 ? '+' : '−'}${F[pxDigits(b.close)].format(Math.abs(chg))} (${fmtPct(cp)})</b></span></div>`;
    if (L.vol) h += `<div class="lw-l2">Hacim <b class="${b.close >= b.open ? 'up-t' : 'down-t'}">${!b.vol ? '—' : fmtNum(b.vol)}</b></div>`;
    if (L.ovS.length) h += `<div class="lw-l2">${L.ovS.map(({ o }) => { const v = (o.vv || o.v)[i]; return `<span${lwHid(o.k) ? ' class="hid"' : ''}><i${bcIndOf(o.k) ? ` data-ck="${o.k}" title="Rengi değiştir"` : ''} style="background:${o.col.startsWith('var') ? (o.col.includes('up') ? 'var(--up)' : 'var(--down)') : o.col}"></i>${esc(o.name)} <b>${v == null ? '—' : fmtPx(v)}</b>${bcIndOf(o.k) ? `<span class="lw-acts"><button type="button" data-eye="${o.k}" title="${lwHid(o.k) ? 'Göster' : 'Gizle'}" aria-label="Gizle veya göster"><svg viewBox="0 0 24 24" aria-hidden="true">${lwHid(o.k) ? '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-2.6 3.1M6.3 7.6A15 15 0 0 0 3 12s4 6 9 6a9 9 0 0 0 4-.9"/>' : '<path d="M2.5 12S6.5 6 12 6s9.5 6 9.5 6-4 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>'}</svg></button><button type="button" data-ck="${o.k}" title="Renk ayarı" aria-label="Renk ayarı"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l7.9 4.6v9.2L12 21.2l-7.9-4.6V7.4z"/><circle cx="12" cy="12" r="3"/></svg></button><button type="button" data-rm="${o.k}" title="Kaldır" aria-label="Kaldır"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg></button></span>` : ''}</span>`; }).join('')}</div>`;
  }
  leg.innerHTML = h;
  // gösterge panellerinin başlıkları
  if (L.paneS.length) {
    const pr = $('.lw-plot', box).getBoundingClientRect(), pns = L.chart.panes();
    let top = pns[0].getHeight() + 1;
    let ph = $$('.lw-pl', box);
    if (ph.length !== L.paneS.length) { $$('.lw-pl', box).forEach(x => x.remove()); L.paneS.forEach(() => { const e = document.createElement('div'); e.className = 'lw-pl'; $('.lw-plot', box).appendChild(e); }); ph = $$('.lw-pl', box); }
    L.paneS.forEach(({ p, ss }, j) => {
      const el = ph[j], pe = pns[j + 1] && pns[j + 1].getHTMLElement && pns[j + 1].getHTMLElement();
      el.style.top = ((pe ? pe.getBoundingClientRect().top - pr.top : top) + 4) + 'px';
      const vals = ss.filter(x => !x.hist).map(x => `<b style="color:${x.col}">${fmtD(p.lines.find(l => l.nm === x.nm)?.v[i], p.dig)}</b>`).join(' ');
      const hv = p.hist ? p.hist[i] : null;
      el.innerHTML = `${esc(p.name)} ${vals}${p.hist && !p.lines.length ? ` <b class="${hv >= 0 ? 'up-t' : 'down-t'}">${fmtD(hv, p.dig)}</b>` : ''}`;
      top += L.chart.panes()[j + 1] ? L.chart.panes()[j + 1].getHeight() + 1 : LW_PH;
    });
  } else $$('.lw-pl', box).forEach(x => x.remove());
}
// canlı fiyat gelince açık grafiklerin son mumu güncellenir; tema / renk ayarı değişince yeniden çizilir
document.addEventListener('pvx:bist', () => { $$('.lw').forEach(w => { const box = w.parentElement; if (box && box._lw) lwLive(box); }); });
new MutationObserver(() => $$('.lw').forEach(w => { const box = w.parentElement; if (box && box._lw) lwDraw(box); })).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
document.addEventListener('fullscreenchange', () => $$('.lw').forEach(w => w.classList.toggle('lw-fsx', document.fullscreenElement === w)));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.lw.lw-max').forEach(w => w.classList.remove('lw-max')); });

/* kayan şeridin solunda BIST 100 ve BIST 30 (TradingView şeridi BIST göstermiyor) */
function renderTapeBist() {
  const box = $('#tapeBist'), bd = mkt.bist, q = bd?.q; if (!box || !q) return;
  const ar = document.body.dataset.area, full = ar === 'bist' || ar === 'fon';
  const it = ar === 'fon' ? [] : [['XU100', 'BIST 100'], ['XU030', 'BIST 30']].filter(([s]) => q[s]).map(([s, n]) => [s, n, q[s][0], q[s][1], 'i']);
  if (full) {
    for (const [s, n] of [['USDTRY', 'Dolar/TL'], ['EURTRY', 'Euro/TL'], ['XAUTRYG', 'Gram altın']]) { const v = bd.fx?.[s]; if (v) it.push([s, n, v[0], v[1], 'x']); }
    { const v = bd.wx?.TR02Y; if (v && v[0] != null) it.push(['TR02Y', 'Faiz (2 yıl)', v[0], v[1] ?? 0, 'r']); }
    { const v = bd.fx?.VIX; if (v && v[0] != null) it.push(['VIX', 'VIX (korku)', v[0], v[1] ?? 0, 'v']); }
    mkt.brows.filter(x => x.t === (ar === 'fon' ? 'E' : 'H') && x.tv && x.c != null).sort((a, b) => b.tv - a.tv).slice(0, 30).forEach(x => it.push([x.s, x.s, x.p, x.c, 'h']));
  }
  const key = ar + ':' + it.map(x => x[0]).join(',');
  if (box.dataset.key === key) {
    const m = new Map(it.map(x => [x[0], x]));
    $$('button[data-s]', box).forEach(b => { const v = m.get(b.dataset.s); if (!v) return; b.children[1].textContent = fmtPx(v[2]); b.children[2].textContent = fmtPct(v[3]); b.children[2].className = v[3] >= 0 ? 'up-t' : 'down-t'; });
    return;
  }
  box.dataset.key = key;
  const html = it.map(([s, n, p, c, k]) => `<button type="button" data-s="${esc(s)}" data-k="${k}"><b>${esc(n)}</b><span>${fmtPx(p)}</span><em class="${c >= 0 ? 'up-t' : 'down-t'}">${fmtPct(c)}</em></button>`).join('');
  box.innerHTML = full ? `<div class="tb-track">${html}<span class="tb-dup" aria-hidden="true">${html}</span></div>` : html;
}
$('#tapeBist').addEventListener('click', e => {
  const b = e.target.closest('[data-s]'); if (!b) return;
  const s = b.dataset.s, k = b.dataset.k;
  if (k === 'h') openBist(s); else if (k === 'r') openChart('TVC:' + s); else if (k === 'v') openChart('CAPITALCOM:VIX'); else openChart('BIST:' + (s === 'XAUTRYG' ? 'XAUTRY' : s));
});
document.addEventListener('pvx:bist', renderTapeBist);
setTimeout(() => { loadBist(); setInterval(() => { if (document.visibilityState === 'visible' && !bvStarted) loadBist(); }, 300000); }, 800);

/* ======================= KRİPTO GETİRİLERİ (Binance kapanışları) ======================= */
const CP = [['1H', 7], ['1A', 30], ['3A', 91], ['6A', 182], ['YB', 0], ['1Y', 365], ['3Y', 1095], ['5Y', 1826]];
const cpCache = {};
async function klines(sym, interval, limit) {
  const k = `${sym}|${interval}|${limit}`;
  if (!cpCache[k]) cpCache[k] = binance(`/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}`).catch(() => []);
  return cpCache[k];
}
/* t anındaki fiyat: t'yi içeren mumun açılışı (o tarihte işlem yoksa null) */
function priceAt(k, t) {
  if (!k?.length || k[0][0] > t) return null;
  let lo = 0, hi = k.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (k[m][0] <= t) lo = m; else hi = m - 1; }
  return +k[lo][1];
}
const ybStart = () => Date.UTC(new Date().getUTCFullYear(), 0, 1);
async function coinReturns(s) {
  const [d, w] = await Promise.all([klines(s + 'USDT', '1d', 400), klines(s + 'USDT', '1w', 270)]);
  const now = prices[s]?.p || (d.length ? +d[d.length - 1][4] : null);
  return CP.map(([k, days]) => {
    const t = k === 'YB' ? ybStart() : Date.now() - days * 864e5;
    const base = days <= 365 ? priceAt(d, t) : priceAt(w, t);
    return base && now ? (now / base - 1) * 100 : null;
  });
}
let cpStarted = false;
async function cpStart() {
  if (cpStarted) return; cpStarted = true;
  for (let i = 0; i < 60 && Object.keys(prices).length < 20; i++) await new Promise(r => setTimeout(r, 500));
  const coins = Object.keys(prices).filter(s => !STABLES.has(s)).sort((a, b) => rankOf(a) - rankOf(b)).slice(0, 30);
  const res = {};
  const paint = () => {
    $('#cpRows').innerHTML = coins.map((s, i) => `<tr data-s="${esc(s)}"><td class="hide-m mute">${i + 1}</td>
      <td><span class="asset">${logo(s, true, 'sm')}<span>${esc(coinName(s))}<small>${esc(s)}</small></span></span></td>
      <td class="num">${fmtPx(prices[s]?.p)}</td><td class="num">${pctSpan(prices[s]?.c)}</td>
      ${(res[s] || CP.map(() => undefined)).map(v => `<td class="num">${v === undefined ? '<span class="mute">…</span>' : pctSpan(v)}</td>`).join('')}</tr>`).join('');
  };
  paint();
  for (let i = 0; i < coins.length; i += 4) {
    await Promise.all(coins.slice(i, i + 4).map(async s => { res[s] = await coinReturns(s); }));
    paint();
  }
}
$('#cpRows').addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr) openChart(`BINANCE:${tr.dataset.s}USDT`); });
new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { cpStart(); o.disconnect(); } }, { rootMargin: '400px 0px' }).observe($('#cpBox'));

/* ======================= 1000 $ YATIRSAYDINIZ ======================= */
const YC_DAYS = { '1A': 30, '3A': 91, '5A': 152, '1Y': 365, '5Y': 1826 };
let ycPer = '3A', ycSyms = ['AAPL'], ycMsg = '', ycLoad = null;
const ycK = {};   // gelmiş mum verileri (gelmeyen: null, hiç gelmeyecek: [])
function ycKl(sym, iv, n) {
  const k = `${sym}|${iv}|${n}`;
  if (!(k in ycK)) { ycK[k] = null; klines(sym, iv, n).then(v => v, () => []).then(v => { ycK[k] = v || []; ycCalc(); }); }
  return ycK[k];
}
function cpiAt(cpi, ym) { let v = null; for (const [m, x] of cpi || []) { if (m <= ym) v = x; else break; } return v; }
function ycChips() {
  const ic = s => s.startsWith('B:') ? (ycBRow(s.slice(2)) ? rowLogo(ycBRow(s.slice(2))) : '') : s.startsWith('F:') ? '<span class="yc-ic fon">F</span>' : logo(s, false, 'sm');
  $('#ycSyms').innerHTML = ycSyms.map(s => `<button type="button" class="yc-chip" data-s="${esc(s)}" aria-label="${esc(s.replace(/^[BF]:/, ''))} listeden çıkar">${ic(s)}<b>${esc(s.replace(/^[BF]:/, ''))}</b><span aria-hidden="true">×</span></button>`).join('') +
    (ycMsg ? `<span class="yc-msg">${esc(ycMsg)}</span>` : ycSyms.length < 5 ? '<span class="yc-msg mute">Karşılaştırmak için başka hisse, ETF ya da fon ekleyin (en fazla 5).</span>' : '');
}
// eklenen kalemler: ABD 'AAPL', Borsa İstanbul 'B:THYAO', fon 'F:AAK'
let ycKind = 'u';
const ycBRow = s => (mkt.brows || []).find(x => x.s === s);
const ycFRow = c => tf && tf.by && tf.by.get(c);
function ycKindSet(k) {
  ycKind = k; $$('#ycKind button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  const i = $('#ycSym');
  i.setAttribute('list', k === 'u' ? 'symList' : k === 'b' ? 'ycBList' : 'ycFList');
  i.placeholder = k === 'u' ? 'AAPL, MSFT, SPY…' : k === 'b' ? 'THYAO, ASELS, BIMAS…' : 'Fon kodu ya da adı: AAK, TTE…';
  if (k === 'b') { const fill = () => { $('#ycBList').innerHTML = (mkt.brows || []).filter(x => x.t === 'H' || x.t === 'E').map(x => `<option value="${esc(x.s)}">${esc(x.n || '')}</option>`).join(''); }; if (mkt.bist) fill(); else loadBist().then(fill); }
  if (k === 'f') setTimeout(() => tfInit().then(() => { $('#ycFList').innerHTML = [...tf.by.values()].map(r => `<option value="${esc(r[0])}">${esc(r[1])}</option>`).join(''); }), 0);
}
async function ycAdd() {
  const raw = $('#ycSym').value.toUpperCase().split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  ycMsg = '';
  if (ycKind === 'b' && !mkt.bist) await loadBist();
  if (ycKind === 'f') await tfInit();
  for (const s0 of raw) {
    let s = ycKind === 'u' ? s0 : (ycKind === 'b' ? 'B:' : 'F:') + s0;
    // seçili türde yoksa diğerlerinde ara
    if (ycKind === 'u' && !us.bySym.get(s0)) { if (ycBRow(s0)) s = 'B:' + s0; else if (ycFRow(s0)) s = 'F:' + s0; }
    if (ycSyms.includes(s)) continue;
    if (ycSyms.length >= 5) { ycMsg = 'En fazla 5 kalem ekleyebilirsiniz.'; break; }
    const ok = s.startsWith('B:') ? ycBRow(s.slice(2)) : s.startsWith('F:') ? ycFRow(s.slice(2)) : us.bySym.get(s);
    if (!ok) { ycMsg = `${s0} bulunamadı.`; continue; }
    ycSyms.push(s);
  }
  $('#ycSym').value = ''; ycChips(); ycCalc();
}
const ycB = {}, ycF = {};
function ycBH(s) { if (!(s in ycB)) { ycB[s] = null; loadBH(s).then(h => { ycB[s] = h || false; ycCalc(); }, () => { ycB[s] = false; ycCalc(); }); } return ycB[s]; }
function ycFP(c) { if (!(c in ycF)) { ycF[c] = null; loadFP(c).then(j => { ycF[c] = j || false; ycCalc(); }, () => { ycF[c] = false; ycCalc(); }); } return ycF[c]; }
function ycCalc() {
  if (!$('#ycList')) return;
  if (!ycLoad) ycLoad = Promise.all([loadPf(), loadPerf(), mkt.live ? null : loadLive()]).then(() => ycCalc(), () => ycCalc());
  {
    const amt = Math.max(1, +$('#ycAmt').value || 1000);
    const days = YC_DAYS[ycPer], t0 = Date.now() - days * 864e5, long = days > 390;
    const iv = long ? '1w' : '1d', n = long ? 300 : 400;
    const paxg = ycKl('PAXGUSDT', iv, n), btc = ycKl('BTCUSDT', iv, n), tl = ycKl('USDTTRY', iv, n);
    const kNow = k => k?.length ? +k[k.length - 1][4] : null;
    const items = [];
    const wait = !mkt.pf && !mkt.perf;
    const fromRet = (name, s, sub, icon, pick) => { const r = perOf(s, ycPer); items.push({ name, sub: r == null ? sub + (wait ? ' · yükleniyor…' : ' · bu dönem için veri yok') : sub, icon, end: r == null ? null : amt * (1 + r / 100), pick }); };
    // Borsa İstanbul ve fonlar: TL fiyat değişimi, dolar o günkü kurla TL'ye çevrilip bugünkü kurla geri çevrilir
    // dolar/TL kuru: Binance USDT/TRY, yoksa sitenin kendi günlük USDTRY geçmişi
    const fh = ycBH('USDTRY');
    const fxBH = t => { if (!fh) return null; const d = Math.floor(t / 864e5); let v = null; for (let j = 0; j < fh.t.length; j++) { if (fh.t[j] <= d) v = fh.c[j]; else break; } return v; };
    const fxAt = t => priceAt(tl, t) || fxBH(t);
    const rNow = usdtry || kNow(tl) || (fh ? fh.c[fh.c.length - 1] : null), r0 = fxAt(t0);
    const tlItem = (name, sub, icon, h, pNow, pick) => {
      if (h === null || (!r0 && (tl === null || fh === null))) { items.push({ name, sub: sub + ' · yükleniyor…', icon, end: null, pick }); return; }
      const c = h && h.c, t0d = Math.floor(t0 / 864e5);
      let i = -1; if (c) for (let j = 0; j < h.t.length; j++) { if (h.t[j] <= t0d) i = j; else break; }
      const p0 = i >= 0 ? c[i] : null, p1 = pNow || (c ? c[c.length - 1] : null);
      items.push({ name, sub: p0 && p1 && r0 && rNow ? sub : sub + ' · bu dönem için veri yok', icon, end: p0 && p1 && r0 && rNow ? amt * (p1 / p0) * (r0 / rNow) : null, pick });
    };
    const ymEnd = ym => { const [y, m] = ym.split('-').map(Number); return Date.UTC(y, m, 0, 12); };
    let anyTR = false;
    for (const sym of ycSyms) {
      if (sym.startsWith('B:')) {
        anyTR = true; const s = sym.slice(2), x = ycBRow(s);
        tlItem(`${s} · ${x ? cleanCo(x.n || '') : ''}`, 'Borsa İstanbul', x ? rowLogo(x) : '', ycBH(s), x && x.p, true);
        continue;
      }
      if (sym.startsWith('F:')) {
        anyTR = true; const c = sym.slice(2), r = ycFRow(c), fp = ycFP(c), nm = `${c} · ${r ? r[1] : ''}`, icon = '<span class="yc-ic fon">F</span>';
        if (fp === null || (tl === null && fh === null)) { items.push({ name: nm, sub: 'Fon · yükleniyor…', icon, end: null, pick: true }); continue; }
        // fon fiyatı aylık (KAP raporları): yatırım ayından önceki ay sonu → son ay sonu
        const M = fpRows(fp), d0 = new Date(t0), ym0 = `${d0.getUTCFullYear()}-${String(d0.getUTCMonth() + 1).padStart(2, '0')}`;
        const b = [...M].reverse().find(x => x[0] < ym0), e = M[M.length - 1];
        const fr0 = b ? fxAt(ymEnd(b[0])) : null, fr1 = e ? (fxAt(ymEnd(e[0])) || rNow) : null;
        const ok = b && e && b !== e && fr0 && fr1;
        const ml = ym => { const [y, m] = ym.split('-'); return `${['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'][+m - 1]} ${y}`; };
        items.push({ name: nm, sub: ok ? `Fon · ${ml(b[0])} sonu → ${ml(e[0])} sonu (aylık rapor fiyatı)` : 'Fon · bu dönem için veri yok', icon, end: ok ? amt * (e[3] / b[3]) * (fr0 / fr1) : null, pick: true });
        continue;
      }
      const sr = us.bySym.get(sym);
      if (sr) fromRet(`${sym} · ${cleanCo(sr[1])}`, sym, sr[3] === 'E' ? 'ETF' : 'Hisse', logo(sym, false, 'sm'), true);
    }
    if (!ycSyms.includes('SPY')) fromRet('S&P 500', 'SPY', 'SPY fonu üzerinden', logo('SPY', false, 'sm'));
    if (!ycSyms.includes('QQQ')) fromRet('Nasdaq 100', 'QQQ', 'QQQ fonu üzerinden', logo('QQQ', false, 'sm'));
    if ((anyTR || area === 'bist' || area === 'fon') && !ycSyms.includes('B:XU100')) { const x = ycBRow('XU100'); if (!mkt.bist) loadBist().then(ycCalc); tlItem('BIST 100', 'Borsa İstanbul endeksi, dolar bazında', '<span class="yc-ic try">BIST</span>', ycBH('XU100'), x && x.p); }
    const g0 = priceAt(paxg, t0), g1 = prices.PAXG?.p || kNow(paxg);
    if (g0 && g1) items.push({ name: 'Altın', sub: 'ons fiyatı (PAXG)', icon: '<span class="yc-ic gold">Au</span>', end: amt * g1 / g0 });
    else if (paxg === null && perOf('GLD', ycPer) == null) items.push({ name: 'Altın', sub: 'yükleniyor…', icon: '<span class="yc-ic gold">Au</span>', end: null });
    else fromRet('Altın', 'GLD', 'GLD fonu üzerinden', '<span class="yc-ic gold">Au</span>');
    fromRet('Gümüş', 'SLV', 'SLV fonu üzerinden', '<span class="yc-ic silver">Ag</span>');
    const b0 = priceAt(btc, t0), b1 = prices.BTC?.p || kNow(btc);
    if (b0 && b1) items.push({ name: 'Bitcoin', sub: 'BTC', icon: logo('BTC', true, 'sm'), end: amt * b1 / b0 });
    items.push({ name: 'Dolar (nakit)', sub: 'kenarda tutsaydınız', icon: '<span class="yc-ic usd">$</span>', end: amt });
    const r1 = rNow;
    if (r0 && r1) items.push({ name: 'Türk lirası', sub: `${F[0].format(amt * r0)} ₺ olarak tutsaydınız`, icon: '<span class="yc-ic try">₺</span>', end: amt * r0 / r1 });
    const cpi = mkt.perf?.cpi || [];
    const d0 = new Date(t0), ym0 = `${d0.getUTCFullYear()}-${String(d0.getUTCMonth() + 1).padStart(2, '0')}`;
    const c0 = cpiAt(cpi, ym0), c1 = cpi.length ? cpi[cpi.length - 1][1] : null;
    if (c0 && c1 && cpi[0][0] <= ym0) items.push({ name: 'ABD enflasyonu', sub: 'aynı alım gücü için gereken tutar', icon: '<span class="yc-ic inf">%</span>', end: amt * c1 / c0, infl: true });
    const max = Math.max(...items.map(x => x.end || 0), amt);
    const sorted = items.filter(x => x.end != null).sort((a, b) => b.end - a.end).concat(items.filter(x => x.end == null));
    $('#ycList').innerHTML = sorted.map(x => {
      const ch = x.end == null ? null : (x.end / amt - 1) * 100;
      return `<li class="${x.infl ? 'infl' : ''}${x.pick ? ' pick' : ''}"><div class="yc-name">${x.icon}<span><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span></div>
        <div class="yc-bar"><i class="${ch == null ? '' : ch >= 0 ? 'up' : 'down'}" style="width:${x.end ? Math.max(2, x.end / max * 100).toFixed(1) : 0}%"></i></div>
        <div class="yc-val"><b>${x.end == null ? '—' : F[0].format(x.end) + ' $'}</b>${x.end != null && usdtry ? `<small>${F[0].format(x.end * usdtry)} ₺</small>` : ''}</div>
        <div class="yc-ch">${ch == null ? '' : pctSpan(ch)}</div></li>`;
    }).join('');
    const d = new Date(t0).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    const pf = mkt.pf || mkt.perf;
    $('#ycNote').textContent = `${F[0].format(amt)} $, ${d} tarihinde yatırılmış kabul edildi. Hisse ve fonlarda fiyat getirisi kullanılır (temettüler hariç). Türk lirası: dolar o günkü kurla TL’ye çevrilip bugünkü kurla geri çevrilir. Enflasyon: ABD tüketici fiyat endeksi (BLS, aylık; son açıklanan ay). ₺ karşılıkları bugünkü USDT/TL kuruyla.${pf ? '' : ' Hisse ve fon getirileri henüz yüklenemedi; veri hazır olunca kendiliğinden gelecek.'}`;
  }
}
$('#ycPer').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (!b) return; ycPer = b.dataset.p; $$('#ycPer button').forEach(x => x.classList.toggle('on', x === b)); ycCalc(); });
let ycT = 0;
$('#ycAmt').addEventListener('input', () => { clearTimeout(ycT); ycT = setTimeout(ycCalc, 400); });
$('#ycAddBtn').addEventListener('click', ycAdd);
$('#ycSym').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ycAdd(); } });
$('#ycSym').addEventListener('change', () => { const v = $('#ycSym').value.trim().toUpperCase(); if (ycKind === 'u' ? us.bySym.get(v) : ycKind === 'b' ? ycBRow(v) : ycFRow(v)) ycAdd(); });
$('#ycKind').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) ycKindSet(b.dataset.k); });
document.addEventListener('pvx:area', () => { const k = { bist: 'b', fon: 'f', us: 'u', etf: 'u' }[area]; if (k && k !== ycKind) ycKindSet(k); });
$('#ycSyms').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; ycSyms = ycSyms.filter(x => x !== b.dataset.s); ycMsg = ''; ycChips(); ycCalc(); });
ycChips();
new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { usReady.then(ycCalc); o.disconnect(); } }, { rootMargin: '400px 0px' }).observe($('#yatirsaydin'));

/* ======================= ETF sayfası: dönem getirileri ve grafikte karşılaştırma ======================= */
const E_CMP = [['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['OANDA:XAUUSD', 'Altın'], ['BINANCE:BTCUSDT', 'Bitcoin'], ['FX_IDC:USDTRY', 'USD/TRY'], ['BIST:XU100', 'BIST 100']];
let eCmpOn = new Set();
function etfChart(sym) {
  const r = us.bySym.get(sym) || [sym, '', '', 'E'];
  const mk = () => Object.assign({ autosize: true, symbol: tvSym(r), interval: 'D', range: '12M', timezone: 'Europe/Istanbul', theme: THM(), style: eCmpOn.size ? '2' : '1', allow_symbol_change: false, hide_side_toolbar: false, calendar: false, support_host: 'https://www.tradingview.com' },
    eCmpOn.size ? { compareSymbols: [...eCmpOn].map(s => ({ symbol: s, position: 'SameScale' })) } : {});
  if (!eCmpOn.size) { chartInto('eChart', tvSym(r), mk); return; }
  { const b = document.getElementById('eChart'); if (b && b._bc) { b._bcTok = (b._bcTok || 0) + 1; lwKill(b); b._bc = null; b.innerHTML = ''; delete b.dataset.tvOn; } }
  tv('eChart', 'advanced-chart', mk());
}
const E_BENCH = [['SPY', 'S&P 500'], ['QQQ', 'Nasdaq 100'], ['DIA', 'Dow Jones'], ['GLD', 'Altın'], ['SLV', 'Gümüş'], ['TLT', 'ABD uzun vadeli tahvil'], ['IBIT', 'Bitcoin']];
async function etfReturns(sym) {
  eCmpOn = new Set();
  $('#eCmpChips').innerHTML = E_CMP.map(([s, n]) => `<button type="button" data-s="${esc(s)}">+ ${esc(n)}</button>`).join('');
  $('#eRet').innerHTML = '<p class="note">Getiriler yükleniyor…</p>';
  await Promise.all([loadPf(), mkt.live ? null : loadLive()]);
  if (!mkt.pf) await loadPerf();
  if (eSym !== sym) return;
  const per = s => PER_CHIPS.map(k => perOf(s, k));
  const r = us.bySym.get(sym);
  const rows = [{ name: sym, sub: r ? cleanCo(r[1]) : '', icon: logo(sym, false, 'sm'), v: per(sym) }]
    .concat(E_BENCH.filter(([s]) => s !== sym).map(([s, n]) => ({ name: n, sub: s, icon: logo(s, false, 'sm'), v: per(s) })).filter(x => x.v.some(v => v != null)));
  if (!rows[0].v.some(v => v != null)) { $('#eRet').innerHTML = '<p class="note">Bu fonun getiri verisi henüz yok.</p>'; return; }
  $('#eRet').innerHTML = '<h4 class="rc-h">Getiri karşılaştırması</h4>' + retTable(rows);
}
/* ---- ETF künyesi: gider oranı, endeks, kuruluş, 52 hafta, temettü, para girişi, 10.000 $ ve rakip ETF'ler ---- */
const loadEtfx = () => memo('etfx', () => liveGet('etfx.json', 36e5).then(j => (mkt.etfx = j?.a || {})));
const FREQ_TR = { Monthly: 'Ayda bir', Quarterly: 'Üç ayda bir', 'Semi-Annually': 'Altı ayda bir', Annually: 'Yılda bir', Weekly: 'Haftada bir' };
const idxKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(index|the|tr|usd|net|total return|gross)\b/g, '').replace(/\s+/g, ' ').trim();
async function etfInfo(sym) {
  const box = $('#eInfoX'); box.innerHTML = '';
  await Promise.all([loadEtfx(), loadFund('us'), loadPf(), mkt.live ? null : loadLive()]);
  if (eSym !== sym) return;
  const x = mkt.rows.find(r => r.s === sym && r.t === 'E');
  const ex = mkt.etfx?.[sym] || [];
  const [ld, iss, brand, iprov, idx, hi, lo, dfreq] = ex;
  if (!x && !ex.length) return;
  const v = k => x ? bvVal(x, k) : null, money = (k, val) => x ? fmtMet(k, val, x) : '—';
  const d = x ? divOf(x) : { ex: null };
  const kv = [
    ['Fonu çıkaran', esc(brand && iss && !iss.startsWith(brand) ? `${brand} (${iss})` : brand || iss || '—')],
    ['Kuruluş tarihi', ld ? dvDay(ld) : '—'],
    ['Takip ettiği endeks', esc(idx ? idx + (iprov && !idx.toLowerCase().includes(iprov.toLowerCase()) ? ` · ${iprov}` : '') : '—')],
    ['Yıllık gider oranı', v('er') == null ? '—' : `%${F[2].format(v('er'))} <small class="mute">(10.000 $ için yılda ${F[0].format(v('er') * 100)} $)</small>`],
    ['Fon büyüklüğü', money('aum', v('aum'))],
    ['Temettü verimi', v('dy') ? `%${F[2].format(v('dy'))}` : 'Dağıtmıyor'],
  ];
  if (v('dy')) {
    kv.push(['Temettü sıklığı', esc(FREQ_TR[dfreq] || dfreq || '—')]);
    if (d.ex != null) kv.push([d.up ? 'Sıradaki temettü' : 'Son temettü', `${d.amt == null ? '' : `<b>${dvAmt(d.amt)} $</b> · `}${dvDay(d.ex)}`]);
  }
  // 52 hafta aralığı
  const p = x?.p;
  const r52 = hi && lo && p ? (() => {
    const pos = Math.max(0, Math.min(100, (p - lo) / ((hi - lo) || 1) * 100));
    return `<div class="e52"><div class="e52-bar"><i style="left:${pos.toFixed(1)}%"></i></div><div class="e52-l"><span>En düşük<b>${fmtPx(lo)} $</b></span><span class="c">Şimdi<b>${fmtPx(p)} $</b></span><span class="r">En yüksek<b>${fmtPx(hi)} $</b></span></div>
      <p class="note">Zirveden uzaklık: <b class="${p >= hi ? 'up-t' : 'down-t'}">${fmtPct((p / hi - 1) * 100)}</b> · Dipten: <b class="up-t">${fmtPct((p / lo - 1) * 100)}</b></p></div>`;
  })() : '<p class="note">Veri yok.</p>';
  // para girişi
  const flow = [['1 ay', 'f1m'], ['3 ay', 'f3m'], ['1 yıl', 'f1y']].map(([l, k]) => { const val = v(k); return `<div><small>${l}</small><b class="${val == null ? '' : val >= 0 ? 'up-t' : 'down-t'}">${val == null ? '—' : (val >= 0 ? '+' : '−') + fmtNum(Math.abs(val)) + ' $'}</b></div>`; }).join('');
  // 10.000 $
  const tk = [['1A', '1 ay önce', 30], ['6A', '6 ay önce', 182], ['1Y', '1 yıl önce', 365], ['5Y', '5 yıl önce', 1826]].map(([k, l, dd]) => { const r = perOf(sym, k); return r == null || (ld && ld > Date.now() / 864e5 - dd) ? '' : `<div><small>${l}</small><b>${F[0].format(10000 * (1 + r / 100))} $</b><em class="${r >= 0 ? 'up-t' : 'down-t'}">${fmtPct(r)}</em></div>`; }).join('');
  // rakip ETF'ler: aynı endeksi takip edenler
  let rivals = '';
  const ik = idxKey(idx);
  if (ik) {
    let same = Object.entries(mkt.etfx).filter(([s, a]) => idxKey(a[4]) === ik).map(([s]) => mkt.rows.find(r => r.s === s && r.t === 'E')).filter(Boolean);
    const LV = /ultra|\b[23]x\b|leverag|inverse|short|bear|daily/i, meLv = LV.test(x?.n || '');
    same = same.filter(r => r.s === sym || LV.test(r.n) === meLv);
    if (same.length > 1) {
      same.sort((a, b) => (bvVal(b, 'aum') || 0) - (bvVal(a, 'aum') || 0));
      const me = same.find(r => r.s === sym), L = [me, ...same.filter(r => r.s !== sym).slice(0, 7)].filter(Boolean);
      rivals = `<div class="panel e-riv"><h3>Aynı endeksi takip eden ETF’ler <small class="mute">${esc(idx)} · ${same.length} fon</small></h3>
        <div class="scroll"><table class="pf-table e-riv-t"><thead><tr><th>ETF</th><th class="r">Fon büyüklüğü</th><th class="r">Gider oranı</th><th class="r">1 yıl</th><th class="r e-h">Temettü verimi</th></tr></thead><tbody>${L.map(r => `<tr data-s="${esc(r.s)}" class="${r.s === sym ? 'me' : ''}" tabindex="0"><td><span class="asset">${rowLogo(r)}<span><b>${esc(r.s)}</b><small>${esc(cleanCo(r.n))}</small></span></span></td><td class="r">${fmtMet('aum', bvVal(r, 'aum'), r)}</td><td class="r">${bvVal(r, 'er') == null ? '—' : '%' + F[2].format(bvVal(r, 'er'))}</td><td class="r">${(mkt.etfx[r.s]?.[0] || 0) > Date.now() / 864e5 - 365 ? `<span class="mute">yeni fon · ${dvDay(mkt.etfx[r.s][0])}</span>` : pctSpan(rowPer(r, '1Y'))}</td><td class="r e-h">${bvVal(r, 'dy') ? '%' + F[2].format(bvVal(r, 'dy')) : '—'}</td></tr>`).join('')}</tbody></table></div>
        <p class="note">Aynı endeksi takip eden fonlar benzer getiri sağlar; aradaki fark çoğunlukla gider oranından ve işlem maliyetinden gelir. Satıra tıklayın, sayfası açılsın.</p></div>`;
    }
  }
  box.innerHTML = `<div class="e-info-g">
    <div class="panel"><h3>Fon künyesi</h3><dl class="e-kv">${kv.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl></div>
    <div class="panel"><h3>52 haftalık aralık</h3>${r52}
      <h3 class="e-sub">Para girişi <small class="mute">yatırımcıların fona net yatırdığı para</small></h3><div class="e-tiles">${flow}</div>
      ${tk ? `<h3 class="e-sub">10.000 $ yatırsaydınız <small class="mute">bugünkü değeri, fiyat getirisi</small></h3><div class="e-tiles">${tk}</div>` : ''}</div>
  </div>${rivals}<p class="note">Kaynak: TradingView (gecikmeli). Yatırım tavsiyesi değildir.</p>`;
}
$('#eInfoX').addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr && tr.dataset.s !== eSym) openEtf(tr.dataset.s); });
$('#eInfoX').addEventListener('keydown', e => { const tr = e.target.closest('tr[data-s]'); if (tr && e.key === 'Enter' && tr.dataset.s !== eSym) openEtf(tr.dataset.s); });
$('#eCmpChips').addEventListener('click', e => {
  const b = e.target.closest('button[data-s]'); if (!b) return;
  const s = b.dataset.s; eCmpOn.has(s) ? eCmpOn.delete(s) : eCmpOn.add(s);
  b.classList.toggle('on', eCmpOn.has(s));
  etfChart(eSym);
});

/* ======================= ANALİZLER: günlük özet, analist hedefleri, teknik görünüm (kendi verimizden) ======================= */
var an = null;
const AN_SEC = { XBANK: 'Bankacılık', XUSIN: 'Sanayi', XUMAL: 'Mali', XUTEK: 'Teknoloji', XUHIZ: 'Hizmetler', XHOLD: 'Holding ve yatırım', XELKT: 'Elektrik', XGIDA: 'Gıda ve içecek',
  XILTM: 'İletişim', XTRZM: 'Turizm', XSGRT: 'Sigorta', XGMYO: 'Gayrimenkul (GYO)', XULAS: 'Ulaştırma', XMANA: 'Metal ana', XKMYA: 'Kimya ve petrol', XTCRT: 'Ticaret', XTEKS: 'Tekstil',
  XINSA: 'İnşaat', XBLSM: 'Bilişim', XSPOR: 'Spor', XTAST: 'Taş ve toprak', XMADN: 'Madencilik', XKAGT: 'Orman ve kâğıt', XFINK: 'Finansal kiralama', XAKUR: 'Aracı kurumlar', XYORT: 'Yatırım ortaklıkları' };
const AN_HEDEF = [['pot', 'En yüksek potansiyel', 'Al ya da güçlü al önerili, hedefe en uzak'], ['guclu', 'Güçlü al', 'Analist ortalaması güçlü al'], ['asan', 'Hedefini aşanlar', 'Fiyatı ortalama hedefin üstünde'], ['tut', 'Tut ve sat önerili', 'Analist ortalaması tut ya da sat']];
const AN_TEK = [['trend', 'Yükselen trend', 'Fiyat 50 günlüğün, 50 günlük de 200 günlüğün üstünde'], ['dus', 'Düşen trend', 'Fiyat 50 günlüğün, 50 günlük de 200 günlüğün altında'],
  ['asat', 'Aşırı satım', 'RSI 30’un altında'], ['aalim', 'Aşırı alım', 'RSI 70’in üstünde'], ['zirve', '52 hafta zirvesinde', 'Yıllık zirveye %3’ten yakın'], ['dip', '52 hafta dibinde', 'Yıllık dibe %3’ten yakın'],
  ['gal', 'Teknik özet: güçlü al', 'Ortalamalar ve osilatörler birlikte güçlü al'], ['gsat', 'Teknik özet: güçlü sat', 'Ortalamalar ve osilatörler birlikte güçlü sat']];
const taTr = v => v == null ? '—' : v >= 0.5 ? 'Güçlü al' : v >= 0.1 ? 'Al' : v > -0.1 ? 'Nötr' : v > -0.5 ? 'Sat' : 'Güçlü sat';
const taCls = v => v == null ? '' : v >= 0.1 ? 'r1' : v > -0.1 ? 'r3' : 'r5';
function anTa(x, k) { const j = mkt.bta; if (!j || !j.ix || j.ix[k] == null) return null; const a = j.a[x.s]; return a ? a[j.ix[k]] : null; }
function anLoad() {
  return Promise.all([mkt.bist ? null : loadBist(), loadFund('bist'),
    memo('bta', () => liveGet('bist_ta.json', 36e5).then(j => { mkt.bta = j && j.a ? Object.assign(j, { ix: Object.fromEntries(j.cols.map((c, i) => [c, i])) }) : null; }))]);
}
function anStock() { return (mkt.brows || []).filter(x => x.t === 'H' && x.p); }
function anRowsTable(L, cols) {
  return `<div class="scroll"><table class="pf-table an-t"><thead><tr><th>Hisse</th>${cols.map(c => `<th class="r${c[2] ? ' an-h' : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${L.map(x => `<tr data-s="${esc(x.s)}" tabindex="0"><td><span class="asset">${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n))}</small></span></span></td>${cols.map(c => `<td class="r${c[2] ? ' an-h' : ''}">${c[1](x)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="note">Bu ölçüte uyan hisse yok.</td></tr>`}</tbody></table></div>`;
}
function anOzet() {
  const b = mkt.bist, R = mkt.brows || []; if (!b) return '<div class="panel"><p class="note">Borsa verisi alınamadı.</p></div>';
  const by = s => R.find(x => x.s === s), x100 = by('XU100'), x30 = by('XU030');
  const t = new Date(b.t), ist = new Date(t.getTime() + 3 * 36e5), hm = ist.getUTCHours() * 60 + ist.getUTCMinutes(), wd = ist.getUTCDay();
  const closed = wd === 0 || wd === 6 || hm >= 18 * 60 + 10 || hm < 10 * 60;
  const day = t.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'Europe/Istanbul' });
  const st = anStock(), up = st.filter(x => x.c > 0).length, dn = st.filter(x => x.c < 0).length, fl = st.length - up - dn;
  const liq = st.filter(x => (x.cap || 0) >= 5000 && (x.tv || 0) >= 1e7);
  const top = liq.slice().sort((a, c) => c.c - a.c), mostTv = st.slice().sort((a, c) => (c.tv || 0) - (a.tv || 0)).slice(0, 5);
  const secs = R.filter(x => AN_SEC[x.s] && x.c != null).sort((a, c) => c.c - a.c);
  const dir = v => v >= 0 ? 'yükselişle' : 'düşüşle', pc = v => `%${F[2].format(Math.abs(v))}`;
  const per = k => x100 ? rowPer(x100, k) : null;
  let txt = '';
  if (x100) txt += `BIST 100 endeksi ${closed ? 'günü' : 'şu an'} ${pc(x100.c)} ${dir(x100.c)} <b>${F[2].format(x100.p)}</b> puan${closed ? 'dan tamamladı' : 'da işlem görüyor'}. `;
  if (x30) txt += `BIST 30 ise ${pc(x30.c)} ${x30.c >= 0 ? 'yükseldi' : 'geriledi'}. `;
  if (st.length) txt += `İşlem gören ${F[0].format(st.length)} hisseden <b class="up-t">${F[0].format(up)}</b> tanesi yükseldi, <b class="down-t">${F[0].format(dn)}</b> tanesi düştü${fl ? `, ${F[0].format(fl)} tanesi yatay kaldı` : ''}. `;
  if (secs.length > 1) txt += `Sektörlerde en iyi gün ${esc(AN_SEC[secs[0].s])} (${fmtPct(secs[0].c)}), en zayıf gün ${esc(AN_SEC[secs[secs.length - 1].s])} (${fmtPct(secs[secs.length - 1].c)}) endeksinde yaşandı. `;
  const w = per('1H'), m = per('1A'), yb = per('YB');
  if (w != null && m != null) txt += `Endeks son bir haftada ${fmtPct(w)}, son bir ayda ${fmtPct(m)}${yb != null ? `, yılbaşından bu yana ${fmtPct(yb)}` : ''} değişti.`;
  const fx = b.fx || {}, fxs = [['USDTRY', 'Dolar/TL'], ['EURTRY', 'Euro/TL'], ['XAUTRYG', 'Gram altın'], ['UKOIL', 'Brent petrol ($)'], ['DXY', 'Dolar endeksi']].filter(([k]) => fx[k]);
  const li = (L, v) => L.map(x => `<li data-s="${esc(x.s)}" tabindex="0"><span class="asset">${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n))}</small></span></span>${v(x)}</li>`).join('');
  return `<div class="panel an-oz"><p class="an-day">${esc(day)} · ${closed ? 'kapanış' : 'gün içi'} · ${t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })}</p><p class="an-lead">${txt}</p>
    <div class="e-tiles an-k">${x100 ? `<div><small>BIST 100</small><b>${F[2].format(x100.p)}</b><em class="${x100.c >= 0 ? 'up-t' : 'down-t'}">${fmtPct(x100.c)}</em></div>` : ''}${fxs.map(([k, l]) => `<div><small>${l}</small><b>${fmtPx(fx[k][0])}</b><em class="${fx[k][1] >= 0 ? 'up-t' : 'down-t'}">${fmtPct(fx[k][1])}</em></div>`).join('')}
      <div><small>Yükselen / düşen</small><b><span class="up-t">${up}</span> / <span class="down-t">${dn}</span></b><em class="mute">${st.length ? '%' + F[0].format(up / st.length * 100) + ' yükseldi' : ''}</em></div></div></div>
    <div class="an-g3">
      <div class="panel"><h3>Günün yükselenleri <small class="mute">büyük ve likit hisseler</small></h3><ul class="an-l">${li(top.slice(0, 5), x => pctSpan(x.c))}</ul></div>
      <div class="panel"><h3>Günün düşenleri</h3><ul class="an-l">${li(top.slice(-5).reverse(), x => pctSpan(x.c))}</ul></div>
      <div class="panel"><h3>En çok işlem görenler</h3><ul class="an-l">${li(mostTv, x => `<span class="an-v">₺${fmtNum(x.tv)}<small>${fmtPct(x.c)}</small></span>`)}</ul></div>
    </div>
    ${secs.length ? `<div class="panel"><h3>Sektör endeksleri bugün</h3><div class="an-sec">${secs.map(x => `<div class="${x.c >= 0 ? 'u' : 'd'}" style="--a:${Math.min(1, Math.abs(x.c) / 4).toFixed(2)}"><b>${esc(AN_SEC[x.s])}</b><span>${fmtPct(x.c)}</span></div>`).join('')}</div></div>` : ''}
    <p class="note">Özet, piyasa verisinden kurallarla oluşturulur; yorum ya da tavsiye içermez. Kaynak: TradingView (gecikmeli).</p>`;
}
function anHedef() {
  const st = anStock().filter(x => (x.cap || 0) >= 1000), up = x => bvVal(x, 'up'), rec = x => fundOf(x, 'rec');
  const has = st.filter(x => rec(x) != null && fundOf(x, 'tgt') != null);
  const cnt = [[v => v <= 1.5, 'Güçlü al', 'r1'], [v => v > 1.5 && v <= 2.5, 'Al', 'r2'], [v => v > 2.5 && v <= 3.5, 'Tut', 'r3'], [v => v > 3.5, 'Sat', 'r5']].map(([f, l, c]) => [l, has.filter(x => f(rec(x))).length, c]);
  const k = an.h;
  let L = k === 'pot' ? has.filter(x => rec(x) <= 2.5 && up(x) > 0).sort((a, b) => up(b) - up(a))
    : k === 'guclu' ? has.filter(x => rec(x) <= 1.5).sort((a, b) => up(b) - up(a))
    : k === 'asan' ? has.filter(x => up(x) < 0).sort((a, b) => up(a) - up(b))
    : has.filter(x => rec(x) > 2.5).sort((a, b) => rec(b) - rec(a));
  const n = L.length; L = L.slice(0, an.n);
  const tot = has.length || 1;
  return `<div class="panel"><h3>Analistlerin genel görüşü <small class="mute">hedef fiyatı olan ${F[0].format(has.length)} hisse</small></h3>
    <div class="an-bar">${cnt.map(([l, c, cl]) => c ? `<i class="${cl}" style="flex:${c}" title="${l}: ${c}"></i>` : '').join('')}</div>
    <div class="an-leg">${cnt.map(([l, c, cl]) => `<span><i class="${cl}"></i>${l} <b>${c}</b> <small class="mute">%${F[0].format(c / tot * 100)}</small></span>`).join('')}</div></div>
    <div class="panel"><div class="chips sm an-chips" id="anHc">${AN_HEDEF.map(([kk, l, d]) => `<button type="button" data-k="${kk}" class="${kk === k ? 'on' : ''}" title="${esc(d)}">${l}</button>`).join('')}</div>
    <p class="note">${esc(AN_HEDEF.find(z => z[0] === k)[2])} · ${F[0].format(n)} hisse</p>
    ${anRowsTable(L, [['Fiyat', x => fmtPx(x.p) + ' ₺', 1], ['Ortalama hedef', x => fmtPx(fundOf(x, 'tgt')) + ' ₺'], ['Potansiyel', x => pctSpan(up(x))], ['Öneri', x => `<span class="rec r${Math.round(rec(x))}">${recTr(rec(x))}</span>`], ['Günlük', x => pctSpan(x.c), 1]])}
    ${n > an.n ? '<div class="nw-more"><button type="button" class="btn ghost-d small an-more">Daha fazla göster</button></div>' : ''}
    <p class="note">Ortalama hedef fiyat ve öneri, hisseyi izleyen aracı kurum analistlerinin ortalamasıdır (TradingView); hedefler genellikle 12 aylıktır ve sık güncellenmeyebilir. Hisseye tıklayın, sayfası açılsın.</p></div>`;
}
function anTeknik() {
  if (!mkt.bta) return '<div class="panel"><p class="note">Teknik görünüm verisi henüz hazır değil; bir sonraki piyasa verisi güncellemesiyle gelecek. Bu arada her hissenin sayfasında teknik sinyaller ve grafikte göstergeler var.</p></div>';
  const st = anStock().filter(x => liquid(x) && anTa(x, 's50') != null);
  const g = k => x => anTa(x, k);
  const a50 = st.filter(x => x.p > g('s50')(x)).length, a200 = st.filter(x => g('s200')(x) != null && x.p > g('s200')(x)).length, n200 = st.filter(x => g('s200')(x) != null).length;
  const rsiAvg = st.reduce((s, x) => s + (g('rsi')(x) || 0), 0) / (st.filter(x => g('rsi')(x) != null).length || 1);
  const k = an.t;
  const F_ = {
    trend: x => x.p > g('s50')(x) && g('s200')(x) != null && g('s50')(x) > g('s200')(x), dus: x => x.p < g('s50')(x) && g('s200')(x) != null && g('s50')(x) < g('s200')(x),
    asat: x => g('rsi')(x) != null && g('rsi')(x) < 30, aalim: x => g('rsi')(x) != null && g('rsi')(x) > 70,
    zirve: x => g('h52')(x) && x.p >= g('h52')(x) * 0.97, dip: x => g('l52')(x) && x.p <= g('l52')(x) * 1.03,
    gal: x => g('ta')(x) != null && g('ta')(x) >= 0.5, gsat: x => g('ta')(x) != null && g('ta')(x) <= -0.5,
  };
  const S_ = { asat: x => g('rsi')(x), aalim: x => -g('rsi')(x), zirve: x => -(x.p / g('h52')(x)), dip: x => x.p / g('l52')(x), gal: x => -g('ta')(x), gsat: x => g('ta')(x) };
  let L = st.filter(F_[k]); const s = S_[k] || (x => -(x.cap || 0)); L.sort((a, b) => s(a) - s(b));
  const n = L.length; L = L.slice(0, an.n);
  const dist = (x, kk) => { const v = g(kk)(x); return v ? pctSpan((x.p / v - 1) * 100) : '<span class="mute">—</span>'; };
  const bar = (v, tot, l) => `<div class="an-br"><span>${l}</span><div><i style="width:${(v / (tot || 1) * 100).toFixed(1)}%"></i></div><b>%${F[0].format(v / (tot || 1) * 100)}</b></div>`;
  return `<div class="panel"><h3>Piyasanın teknik nabzı <small class="mute">${F[0].format(st.length)} likit hisse</small></h3>
    ${bar(a50, st.length, '50 günlük ortalamanın üstünde')}${bar(a200, n200, '200 günlük ortalamanın üstünde')}
    <p class="note">Ortalama RSI: <b>${F[1].format(rsiAvg)}</b> ${rsiAvg < 40 ? '(hisselerin çoğu zayıf seyrediyor)' : rsiAvg > 60 ? '(hisselerin çoğu güçlü seyrediyor)' : '(nötr bölgede)'}. Ortalamanın üstündeki hisse oranı %50’nin üstündeyse piyasanın geneli yükseliş eğiliminde sayılır.</p></div>
    <div class="panel"><div class="chips sm an-chips" id="anTc">${AN_TEK.map(([kk, l, d]) => `<button type="button" data-k="${kk}" class="${kk === k ? 'on' : ''}" title="${esc(d)}">${l}</button>`).join('')}</div>
    <p class="note">${esc(AN_TEK.find(z => z[0] === k)[2])} · ${F[0].format(n)} hisse</p>
    ${anRowsTable(L, [['Fiyat', x => fmtPx(x.p) + ' ₺', 1], ['Günlük', x => pctSpan(x.c)], ['RSI (14)', x => g('rsi')(x) == null ? '—' : `<span class="${g('rsi')(x) < 30 ? 'up-t' : g('rsi')(x) > 70 ? 'down-t' : ''}">${F[1].format(g('rsi')(x))}</span>`], ['50 günlüğe uzaklık', x => dist(x, 's50'), 1], ['200 günlüğe uzaklık', x => dist(x, 's200'), 1], ['Teknik özet', x => `<span class="rec ${taCls(g('ta')(x))}">${taTr(g('ta')(x))}</span>`]])}
    ${n > an.n ? '<div class="nw-more"><button type="button" class="btn ghost-d small an-more">Daha fazla göster</button></div>' : ''}
    <p class="note">Teknik özet; hareketli ortalamaların ve osilatörlerin (RSI, Stokastik, CCI, MACD…) günlük sinyallerinin toplamıdır (TradingView). Aşırı satım her zaman alım fırsatı, aşırı alım her zaman satış sinyali değildir.</p></div>`;
}
function anRender() {
  if (!an) return;
  const body = $('#anBody');
  body.innerHTML = an.tab === 'hedef' ? anHedef() : an.tab === 'teknik' ? anTeknik() : anOzet();
}
function anStart() {
  if (!an) an = { tab: 'ozet', h: 'pot', t: 'trend', n: 15 };
  anLoad().then(anRender, () => { $('#anBody').innerHTML = '<div class="panel"><p class="note">Veriler şu an alınamadı.</p></div>'; });
}
{
  const sec = $('#analizler');
  if (sec) new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); anStart(); } }, { rootMargin: '300px' }).observe(sec);
  $('#anTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (!an) anStart(); an.tab = b.dataset.t; an.n = 15; $$('#anTabs button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); anRender(); });
  $('#anBody').addEventListener('click', e => {
    const c = e.target.closest('#anHc [data-k], #anTc [data-k]'); if (c) { if (c.closest('#anHc')) an.h = c.dataset.k; else an.t = c.dataset.k; an.n = 15; anRender(); return; }
    if (e.target.closest('.an-more')) { an.n += 30; anRender(); return; }
    const r = e.target.closest('[data-s]'); if (r) openBist(r.dataset.s);
  });
  $('#anBody').addEventListener('keydown', e => { const r = e.target.closest('[data-s]'); if (r && e.key === 'Enter') openBist(r.dataset.s); });
  document.addEventListener('pvx:bist', () => { if (an) anRender(); });
}
/* ======================= YENİ HALKA ARZLAR: BIST, ABD hisseleri, ETF'ler, fonlar ======================= */
var ipo = null;
function ipoLoad(t) {
  const y = memo('yeni', () => liveGet('yeni.json', 36e5).then(j => { mkt.yeni = j || { b: {}, u: {} }; }));
  if (t === 'b') return Promise.all([y, mkt.bist ? null : loadBist()]);
  if (t === 'u') return Promise.all([y, mkt.live ? null : loadLive(), loadPf()]);
  if (t === 'e') return Promise.all([thLoadEtfx(), mkt.live ? null : loadLive(), loadFund('us'), loadPf()]);
  if (t === 'c') return memo('newcoins', newCoins);
  return tfInit().then(() => new Promise(r => { const w = () => (tf.fd ? r() : setTimeout(w, 200)); w(); }));
}
// yeni listelenen coinler: OKX spot listeleme tarihi (listTime); alınamazsa Binance vadeli listeleme tarihi (onboardDate)
async function newCoins() {
  const day = ms => Math.floor(+ms / 864e5);
  try {
    const [a, b] = await Promise.all([fetchT('https://www.okx.com/api/v5/public/instruments?instType=SPOT', 15000).then(r => r.json()), fetchT('https://www.okx.com/api/v5/market/tickers?instType=SPOT', 15000).then(r => r.json())]);
    const T = new Map((b.data || []).map(x => [x.instId, x]));
    const L = (a.data || []).filter(x => x.quoteCcy === 'USDT' && x.state === 'live' && +x.listTime > 0).map(x => { const k = T.get(x.instId) || {}, p = +k.last, o = +k.sodUtc0 || +k.open24h; return { s: x.baseCcy, d: day(x.listTime), p, ch: p && o ? (p / o - 1) * 100 : null, vol: +k.volCcy24h || 0, src: 'OKX' }; });
    if (L.length) { mkt.newc = L; return; }
  } catch (e) { /* Binance'e geç */ }
  const [a, b] = await Promise.all([fetchT('https://fapi.binance.com/fapi/v1/exchangeInfo', 15000).then(r => r.json()), fetchT('https://fapi.binance.com/fapi/v1/ticker/24hr', 15000).then(r => r.json())]);
  const T = new Map((Array.isArray(b) ? b : []).map(x => [x.symbol, x]));
  mkt.newc = (a.symbols || []).filter(x => x.quoteAsset === 'USDT' && x.contractType === 'PERPETUAL' && x.status === 'TRADING' && x.onboardDate).map(x => { const k = T.get(x.symbol) || {}; return { s: x.baseAsset.replace(/^1000+/, ''), d: day(x.onboardDate), p: +k.lastPrice, ch: k.priceChangePercent == null ? null : +k.priceChangePercent, vol: +k.quoteVolume || 0, src: 'Binance vadeli' }; });
}
const dayTr = n => n == null ? '—' : new Date(n * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function ipoRender() {
  const box = $('#ipoBody'); if (!box || !ipo) return;
  const t = ipo.t, today = Math.floor(Date.now() / 864e5), since = today - ipo.d;
  let L = [], cols = [], empty = 'Bu dönemde yeni halka arz yok.', note = '';
  const asset = x => `<span class="asset">${x.coin ? logo(x.s, true, 'sm') : rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n))}</small></span></span>`;
  if (t === 'b') {
    const Y = (mkt.yeni && mkt.yeni.b) || {}, R = new Map((mkt.brows || []).map(x => [x.s, x]));
    L = Object.entries(Y).filter(([s, r]) => r[0] >= since && R.has(s) && R.get(s).t !== 'X').map(([s, r]) => ({ x: R.get(s), d: r[0], o: r[1], c0: r[2], ret: r[2] ? (R.get(s).p / r[2] - 1) * 100 : null }));
    cols = [['İlk işlem günü', z => dayTr(z.d)], ['İlk gün kapanışı', z => fmtPx(z.c0) + ' ₺', 1], ['Son fiyat', z => fmtPx(z.x.p) + ' ₺', 1], ['İlk kapanıştan bu yana', z => pctSpan(z.ret)], ['Bugün', z => pctSpan(z.x.c), 1]];
    note = 'İlk işlem günü, Borsa İstanbul fiyat geçmişindeki ilk gündür. Getiri, halka arz fiyatından değil ilk işlem gününün kapanışından hesaplanır.';
  } else if (t === 'u') {
    const Y = (mkt.yeni && mkt.yeni.u) || {}, R = new Map((mkt.rows || []).filter(x => x.t === 'H').map(x => [x.s, x]));
    L = Object.entries(Y).filter(([s, r]) => r[0] >= since && R.has(s)).map(([s, r]) => ({ x: R.get(s), d: r[0], ip: r[1], ret: r[1] ? (R.get(s).p / r[1] - 1) * 100 : rowPer(R.get(s), 'ALL') }));
    cols = [['Halka arz tarihi', z => dayTr(z.d)], ['Arz fiyatı', z => z.ip ? fmtPx(z.ip) + ' $' : '—', 1], ['Son fiyat', z => fmtPx(z.x.p) + ' $', 1], ['Arzdan bu yana', z => pctSpan(z.ret)], ['Piyasa değeri', z => fmtCapC(z.x.cap, '$'), 1]];
    if (!Object.keys(Y).length) empty = 'ABD halka arz tarihleri veri kaynağından henüz gelmedi. Veri güncellemesinde gelirse burada listelenecek.';
    note = 'Halka arz tarihi ve arz fiyatı TradingView verisidir; getiri arz fiyatından hesaplanır.';
  } else if (t === 'c') {
    L = (mkt.newc || []).filter(z => z.d >= since).map(z => ({ x: { s: z.s, n: (typeof NAMES !== 'undefined' && NAMES[z.s]) || z.s, coin: 1 }, d: z.d, ret: z.ch, z }));
    cols = [['Listelenme', z => dayTr(z.d)], ['Fiyat', z => z.z.p ? fmtPx(z.z.p) + ' $' : '—', 1], ['Bugün', z => pctSpan(z.ret)], ['24 saat hacim', z => z.z.vol ? '$' + fmtBig(z.z.vol) : '—', 1]];
    empty = mkt.newc ? 'Bu dönemde yeni listelenen coin yok.' : 'Yeni coin listesi şu an alınamadı.';
    note = `Listelenme, coinin ${(mkt.newc && mkt.newc[0] && mkt.newc[0].src) || 'OKX'} borsasında USDT ile işleme açıldığı gündür; "Bugün" günlük değişimdir. Yeni coinler çok oynaktır.`;
  } else if (t === 'e') {
    const X = mkt.etfx || {}, R = new Map((mkt.rows || []).filter(x => x.t === 'E').map(x => [x.s, x]));
    L = Object.entries(X).filter(([s, a]) => a[0] != null && a[0] >= since && R.has(s)).map(([s, a]) => { const x = R.get(s); return { x, d: a[0], iss: a[2] || a[1], ret: rowPer(x, 'ALL') }; });
    cols = [['Kuruluş', z => dayTr(z.d)], ['İhraççı', z => esc(z.iss || '—'), 1], ['Fon büyüklüğü', z => fmtMet('aum', bvVal(z.x, 'aum'), z.x)], ['Gider oranı', z => bvVal(z.x, 'er') == null ? '—' : '%' + F[2].format(bvVal(z.x, 'er')), 1], ['Kuruluştan bu yana', z => pctSpan(z.ret)]];
    note = 'Kuruluştan bu yana getiri, fonun ilk işlem gününden bugüne fiyat değişimidir (TradingView). Çok yeni fonlarda henüz hesaplanmamış olabilir.';
  } else {
    const S = tf.sum || {}, FD = tf.fd || {};
    L = (tf.j ? tf.j.f : []).filter(r => !r[5] && FD[r[0]] && FD[r[0]][4] != null && FD[r[0]][4] >= since).map(r => { const x = S[r[0]]; return { r, d: FD[r[0]][4], v: x ? x[1] : null, r1: x ? x[3] : null, ry: x ? x[4] : null, ret: x ? x[4] : null }; });
    cols = [['Halka arz tarihi', z => dayTr(z.d)], ['Kurucu', z => esc(kurShort(tfKur(z.r))), 1], ['Kategori', z => esc(z.r[4]), 1], ['Büyüklük', z => z.v == null ? '—' : '₺' + fmtBig(z.v)], ['1 ay', z => pctSpan(z.r1)], ['Yılbaşından', z => pctSpan(z.ry)]];
    if (!Object.values(FD).some(a => a.length > 4)) empty = 'Fonların halka arz tarihleri KAP’tan bir sonraki fon verisi güncellemesinde gelecek.';
    note = 'Halka arz tarihi fonun KAP sayfasından alınır (serbest fonlar hariç). Getiriler aylık fon raporlarından hesaplanır.';
  }
  const srt = ipo.s;
  L.sort((a, b) => srt === 'new' ? b.d - a.d : srt === 'up' ? (b.ret ?? -1e9) - (a.ret ?? -1e9) : (a.ret ?? 1e9) - (b.ret ?? 1e9));
  const n = L.length, show = L.slice(0, ipo.n);
  const avg = L.filter(z => z.ret != null), pos = avg.filter(z => z.ret > 0).length;
  const sum = avg.length && t !== 'f' ? `<div class="e-tiles ipo-k"><div><small>Yeni ${t === 'e' ? 'ETF' : t === 'c' ? 'coin' : 'halka arz'}</small><b>${F[0].format(n)}</b></div><div><small>Ortalama getiri</small><b class="${avg.reduce((s, z) => s + z.ret, 0) >= 0 ? 'up-t' : 'down-t'}">${fmtPct(avg.reduce((s, z) => s + z.ret, 0) / avg.length)}</b></div><div><small>Kazandıranlar</small><b>${pos} / ${avg.length}</b></div></div>` : '';
  const head = t === 'f' ? 'Fon' : t === 'e' ? 'ETF' : t === 'c' ? 'Coin' : 'Hisse';
  box.innerHTML = sum + `<div class="scroll"><table class="pf-table ipo-t"><thead><tr><th>${head}</th>${cols.map(c => `<th class="r${c[2] ? ' an-h' : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${show.map(z => `<tr data-k="${t}" data-s="${esc(z.x ? z.x.s : z.r[0])}" tabindex="0"><td>${z.x ? asset(z.x) : `<span class="asset"><span class="tf-code">${esc(z.r[0])}</span><span><b class="ipo-fn">${esc(z.r[1])}</b></span></span>`}</td>${cols.map(c => `<td class="r${c[2] ? ' an-h' : ''}">${c[1](z)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="note">${empty}</td></tr>`}</tbody></table></div>
    ${n > ipo.n ? '<div class="nw-more"><button type="button" class="btn ghost-d small ipo-more">Daha fazla göster</button></div>' : ''}<p class="note">${note} Satıra tıklayın, sayfası açılsın. Yatırım tavsiyesi değildir.</p>`;
}
function ipoGo() {
  const t = ipo.t; $('#ipoBody').innerHTML = '<p class="note">Yükleniyor…</p>';
  ipoLoad(t).then(() => { if (ipo.t === t) ipoRender(); }, () => { $('#ipoBody').innerHTML = '<p class="note">Veriler şu an alınamadı.</p>'; });
}
function ipoStart() {
  if (!ipo) ipo = { t: { us: 'u', etf: 'e', fon: 'f', kripto: 'c' }[document.body.dataset.area] || 'b', d: 366, s: 'new', n: 25 };
  $$('#ipoTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === ipo.t));
  ipoGo();
}
{
  const sec = $('#halka-arz');
  if (sec) new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); ipoStart(); } }, { rootMargin: '300px' }).observe(sec);
  $('#ipoTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (!ipo) ipoStart(); ipo.t = b.dataset.t; ipo.n = 25; $$('#ipoTabs button').forEach(x => x.classList.toggle('on', x === b)); ipoGo(); });
  $('#ipoPer').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b || !ipo) return; ipo.d = +b.dataset.d; ipo.n = 25; $$('#ipoPer button').forEach(x => x.classList.toggle('on', x === b)); ipoRender(); });
  $('#ipoSort').addEventListener('change', e => { if (!ipo) return; ipo.s = e.target.value; ipoRender(); });
  const go = r => { const k = r.dataset.k, s = r.dataset.s; if (k === 'b') openBist(s); else if (k === 'f') openFund(s); else if (k === 'e') openEtf(s); else if (k === 'c') openChart('BINANCE:' + s + 'USDT'); else openSym(s); };
  $('#ipoBody').addEventListener('click', e => { if (e.target.closest('.ipo-more')) { ipo.n += 50; ipoRender(); return; } const r = e.target.closest('tr[data-s]'); if (r) go(r); });
  $('#ipoBody').addEventListener('keydown', e => { const r = e.target.closest('tr[data-s]'); if (r && e.key === 'Enter') go(r); });
  document.addEventListener('pvx:area', () => { if (!ipo) return; const t = { us: 'u', etf: 'e', fon: 'f', bist: 'b', kripto: 'c' }[document.body.dataset.area]; if (t && t !== ipo.t) { ipo.t = t; ipo.n = 25; $$('#ipoTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ipoGo(); } });
}
/* ======================= EKONOMİK TAKVİM (TradingView takvim aracı) ======================= */
var ECO_C = { US: ['ABD', 'Fed'], TR: ['Türkiye', 'TCMB'], EU: ['Euro Bölgesi', 'Avrupa Merkez Bankası'], DE: ['Almanya', 'Almanya'], GB: ['İngiltere', 'İngiltere Merkez Bankası'], CN: ['Çin', 'Çin Merkez Bankası'], JP: ['Japonya', 'Japonya Merkez Bankası'] };
var ECO_TR = [
  [/^(Fed |ECB |BoE |BoJ |PBoC |TCMB |CBRT )?Interest Rate Decision$/i, c => `${(ECO_C[c] || [c, c])[1]} faiz kararı`],
  [/Deposit Facility Rate/i, 'Mevduat faizi oranı'], [/Marginal Lending Rate/i, 'Marjinal kredi faizi'], [/Loan Prime Rate (\d+)Y/i, (c, m) => `Kredi faiz oranı (${m[1]} yıl)`],
  [/FOMC (Meeting )?Minutes/i, 'Fed toplantı tutanakları'], [/FOMC Economic Projections/i, 'Fed ekonomik projeksiyonları'], [/Monetary Policy (Meeting )?(Minutes|Summary)/i, 'Para politikası toplantı özeti'],
  [/Monetary Policy Statement/i, 'Para politikası açıklaması'], [/Press Conference/i, 'Basın toplantısı'], [/Fed Chair (\w+) Speech/i, (c, m) => `Fed Başkanı ${m[1]} konuşması`],
  [/^(\w+) Speech$/i, (c, m) => `${m[1]} konuşması`], [/Inflation Report/i, 'Enflasyon raporu'],
  [/Non Farm Payrolls/i, 'Tarım dışı istihdam'], [/Unemployment Rate/i, 'İşsizlik oranı'], [/Initial Jobless Claims/i, 'Haftalık işsizlik başvuruları'], [/Continuing Jobless Claims/i, 'Devam eden işsizlik başvuruları'],
  [/ADP Employment Change/i, 'ADP özel sektör istihdamı'], [/JOLTs Job Openings/i, 'JOLTS açık iş sayısı'], [/Average Hourly Earnings/i, 'Ortalama saatlik kazanç'], [/Employment Change/i, 'İstihdam değişimi'],
  [/Core PCE Price Index/i, 'Çekirdek PCE fiyat endeksi'], [/PCE Price Index/i, 'PCE fiyat endeksi'], [/Core Inflation Rate/i, 'Çekirdek enflasyon'], [/Inflation Rate/i, 'Enflasyon'],
  [/Core CPI/i, 'Çekirdek TÜFE'], [/\bCPI\b/i, 'TÜFE'], [/Core PPI/i, 'Çekirdek ÜFE'], [/\bPPI\b/i, 'ÜFE'], [/Producer Price/i, 'Üretici fiyatları'],
  [/GDP Growth Rate/i, 'Büyüme (GSYH)'], [/\bGDP\b/i, 'GSYH'], [/Retail Sales/i, 'Perakende satışlar'], [/Industrial Production/i, 'Sanayi üretimi'], [/Capacity Utilization/i, 'Kapasite kullanım oranı'],
  [/ISM Manufacturing PMI/i, 'ISM imalat PMI'], [/ISM Services PMI/i, 'ISM hizmet PMI'], [/Manufacturing PMI/i, 'İmalat PMI'], [/Services PMI/i, 'Hizmet PMI'], [/Composite PMI/i, 'Bileşik PMI'],
  [/Balance of Trade/i, 'Dış ticaret dengesi'], [/Current Account/i, 'Cari işlemler dengesi'], [/Budget Balance/i, 'Bütçe dengesi'], [/Foreign Exchange Reserves/i, 'Döviz rezervleri'],
  [/Michigan Consumer Sentiment/i, 'Michigan tüketici güveni'], [/Consumer Confidence/i, 'Tüketici güveni'], [/Business Confidence/i, 'İş dünyası güveni'], [/ZEW Economic Sentiment/i, 'ZEW ekonomik güven'], [/Ifo Business Climate/i, 'Ifo iş ortamı'],
  [/Durable Goods Orders/i, 'Dayanıklı mal siparişleri'], [/Factory Orders/i, 'Fabrika siparişleri'], [/Building Permits/i, 'İnşaat izinleri'], [/Housing Starts/i, 'Konut başlangıçları'],
  [/Existing Home Sales/i, 'İkinci el konut satışları'], [/New Home Sales/i, 'Yeni konut satışları'], [/Pending Home Sales/i, 'Bekleyen konut satışları'], [/House Price Index/i, 'Konut fiyat endeksi'],
  [/Crude Oil Inventories/i, 'Ham petrol stokları'], [/Tourist Arrivals/i, 'Turist girişleri'], [/Car Production/i, 'Otomobil üretimi'], [/Exports/i, 'İhracat'], [/Imports/i, 'İthalat'],
];
function ecoTitle(e) {
  let t = e[2], suf = '';
  const m0 = t.match(/\s+(YoY|MoM|QoQ|Final|Prel|Flash|Adv)\b\.?\s*(YoY|MoM|QoQ)?$/i);
  const S = { yoy: 'yıllık', mom: 'aylık', qoq: 'çeyreklik', final: 'kesin', prel: 'öncü', flash: 'öncü', adv: 'öncü' };
  if (m0) { suf = [m0[1], m0[2]].filter(Boolean).map(x => S[x.toLowerCase()]).join(', '); t = t.slice(0, m0.index); }
  for (const [re, tr] of ECO_TR) { const m = t.match(re); if (m) { t = typeof tr === 'function' ? tr(e[1], m) : tr; break; } }
  return suf ? `${t} (${suf})` : t;
}
function ecoPer(p) {
  const M = { Jan: 'Oca', Feb: 'Şub', Mar: 'Mar', Apr: 'Nis', May: 'May', Jun: 'Haz', Jul: 'Tem', Aug: 'Ağu', Sep: 'Eyl', Oct: 'Eki', Nov: 'Kas', Dec: 'Ara' };
  return String(p).replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, m => M[m]).replace(/\bQ([1-4])\b/g, '$1. çeyrek').replace(/\bH([12])\b/g, '$1. yarıyıl');
}
function ecoVal(v, e) {
  if (v == null) return '—';
  const sc = { K: ' bin', M: ' mn', B: ' mr', T: ' tn' }[e[8]] || '', u = e[7];
  const n = F[Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2].format(Math.abs(v)), sg = v < 0 ? '−' : '';
  return u === '%' ? `${sg}%${n}` : `${sg}${n}${sc}${u && u !== '%' ? ' ' + u : ''}`;
}
var eco = { i: '0,1', c: 'us,tr,eu,de,gb,cn,jp', w: '0', j: null };
const ecoIsRate = e => /Interest Rate Decision|Deposit Facility Rate|Loan Prime Rate/i.test(e[2]);
function ecoRender() {
  const box = $('#ecoList'), j = eco.j;
  if (!j || !j.e) { box.innerHTML = '<p class="note">Gelecek haftanın takvimi hazırlanıyor. Biraz sonra yeniden deneyin.</p>'; return; }
  const w0 = j.w0 * 864e5, nowMon = (() => { const d = new Date(); const dd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); return dd - ((new Date(dd).getUTCDay() + 6) % 7) * 864e5; })();
  const from = nowMon + 7 * 864e5 * (+eco.w), to = from + 7 * 864e5;
  const cs = eco.c.toUpperCase().split(','), imp = eco.i.split(',').map(Number);
  const tz = { timeZone: 'Europe/Istanbul' };
  const L = j.e.filter(e => e[0] * 1e3 >= from - 3 * 36e5 && e[0] * 1e3 < to - 3 * 36e5 && cs.includes(e[1]) && (imp.includes(e[3]) || ecoIsRate(e)));
  const rates = L.filter(ecoIsRate);
  const dk = t => new Date(t * 1e3).toLocaleDateString('tr-TR', Object.assign({ weekday: 'long', day: 'numeric', month: 'long' }, tz));
  const hm = t => new Date(t * 1e3).toLocaleTimeString('tr-TR', Object.assign({ hour: '2-digit', minute: '2-digit' }, tz));
  const dot = i => `<span class="eco-imp i${i}" title="${['Düşük', 'Orta', 'Yüksek'][i + 1] || ''} önem"><i></i><i></i><i></i></span>`;
  let h = `<div class="eco-hl"><b>${rates.length ? 'Merkez bankası toplantıları' : 'Bu dönemde faiz kararı yok'}</b>${rates.map(e => `<span>${esc(ecoTitle(e))} <small>${esc(dk(e[0]))}, ${hm(e[0])}${e[5] != null ? ' · beklenti ' + ecoVal(e[5], e) : ''}</small></span>`).join('')}</div>`;
  if (!L.length) h += '<p class="note">Seçili filtrelerde olay yok.</p>';
  let day = '';
  const ga = L.some(e => e[4] != null), nc = ga ? 6 : 5;
  h += `<table class="eco-t"><thead><tr><th>Saat</th><th class="eco-ch">Ülke</th><th>Olay</th>${ga ? '<th class="num">Gerçekleşen</th>' : ''}<th class="num">Beklenti</th><th class="num eco-pv">Önceki</th></tr></thead><tbody>`;
  for (const e of L) {
    const d = dk(e[0]); if (d !== day) { day = d; h += `<tr class="eco-day"><td colspan="${nc}">${esc(d)}</td></tr>`; }
    h += `<tr class="${ecoIsRate(e) ? 'rate' : ''}"><td>${hm(e[0])}</td><td class="eco-ch"><span class="eco-c">${esc((ECO_C[e[1]] || [e[1]])[0])}</span></td><td><span class="eco-cm">${esc((ECO_C[e[1]] || [e[1]])[0])}</span>${dot(e[3])} <b>${esc(ecoTitle(e))}</b>${e[9] ? ` <small>${esc(ecoPer(e[9]))}</small>` : ''}</td>${ga ? `<td class="num">${e[4] == null ? '<span class="mute">—</span>' : '<b>' + ecoVal(e[4], e) + '</b>'}</td>` : ''}<td class="num">${ecoVal(e[5], e)}</td><td class="num mute eco-pv">${ecoVal(e[6], e)}</td></tr>`;
  }
  box.innerHTML = h + `</tbody></table><p class="note">Saatler Türkiye saatidir. Faiz kararları önem filtresinden bağımsız her zaman gösterilir. Güncelleme: ${esc(new Date(j.t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}. Kaynak: TradingView ekonomik takvimi.</p>`;
}
{
  const show = () => {
    const nx = eco.w !== '0';
    $('#tvEco').hidden = nx; $('#ecoList').hidden = !nx; $('#ecoNote').hidden = nx;
    if (!nx) tv('tvEco', 'events', { width: '100%', height: '100%', isTransparent: true, importanceFilter: eco.i, countryFilter: eco.c });
    else if (eco.j) ecoRender();
    else { $('#ecoList').innerHTML = '<p class="note">Yükleniyor…</p>'; liveGet('takvim.json', 18e5).then(j => { eco.j = j; ecoRender(); }); }
  };
  show();
  $('#ecoWk').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (!b || b.dataset.w === eco.w) return; eco.w = b.dataset.w; $$('#ecoWk button').forEach(x => x.classList.toggle('on', x === b)); show(); });
  $('#ecoImp').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b || b.dataset.i === eco.i) return; eco.i = b.dataset.i; $$('#ecoImp button').forEach(x => x.classList.toggle('on', x === b)); show(); });
  $('#ecoCty').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b || b.dataset.c === eco.c) return; eco.c = b.dataset.c; $$('#ecoCty button').forEach(x => x.classList.toggle('on', x === b)); show(); });
}
/* ======================= ÜST MENÜDE ARAMA: hisse, ETF, BIST, endeks, döviz, kripto ======================= */
const gsFold = s => String(s || '').toLocaleUpperCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[İIı]/g, 'I');
let gsIdx = null, gsKey = '', gsSel = -1, gsItems = [];
function gsBuild() {
  const key = `${us.data.length}|${mkt.brows.length}|${Object.keys(mkt.bist?.fx || {}).length}|${Object.keys(prices).length}`;
  if (gsIdx && key === gsKey) return gsIdx;
  const out = [];
  // Borsa İstanbul (hisse, endeks, fon) — en çok işlem görenler önce
  [...mkt.brows].sort((a, b) => (a.ord - b.ord) || ((b.tv || 0) - (a.tv || 0))).forEach((x, i) => out.push({
    k: favKey(x), s: x.s, n: cleanCo(x.n), tag: x.t === 'X' ? 'Endeks' : x.t === 'E' ? 'BIST fon' : 'BIST',
    icon: rowLogo(x), w: x.t === 'X' ? 0 : 1 + i / 1e4 }));
  for (const s of Object.keys(mkt.bist?.fx || {})) out.push({ k: 'x:' + s, s: FX_NAME[s] || s, n: s, alt: s, tag: /^(SPX|NDX|DJI|IXIC|RUT|VIX)$/.test(s) ? 'Endeks' : 'Döviz / emtia', icon: bLogo(s, ''), w: 0.5 });
  us.data.forEach((r, i) => out.push({ k: 'u:' + r[0], s: r[0], n: cleanCo(r[1]), tag: r[3] === 'E' ? 'ABD ETF' : 'ABD', icon: logo(r[0], false, 'sm'), w: 1 + i / 1e4 }));
  Object.keys(prices).filter(s => rankOf(s) <= 400).sort((a, b) => rankOf(a) - rankOf(b))
    .forEach(s => out.push({ k: 'c:' + s, s, n: coinName(s), tag: 'Kripto', icon: logo(s, true, 'sm'), w: (rankOf(s) <= 30 ? 0.6 : 1) + rankOf(s) / 1e4 }));
  out.forEach(o => { o.fs = gsFold(o.s); o.fa = gsFold(o.alt || ''); o.fn = gsFold(o.n); });
  gsKey = key; gsIdx = out;
  return out;
}
function gsFind(q) {
  const f = gsFold(q).trim(); if (!f) return [];
  const hits = [];
  for (const o of gsBuild()) {
    let sc = o.fs === f || o.fa === f ? 0 : o.fs.startsWith(f) || o.fa.startsWith(f) ? 1 : o.fn.startsWith(f) || o.fn.includes(' ' + f) ? 2
      : f.length >= 2 && o.fs.includes(f) ? 3 : f.length >= 3 && o.fn.includes(f) ? 4 : -1;
    if (sc >= 0) hits.push([sc + o.w, o]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  const seen = new Set();
  return hits.map(h => h[1]).filter(o => !seen.has(o.k) && seen.add(o.k)).slice(0, 12);
}
function gsRender() {
  const q = $('#gsIn').value, box = $('#gsRes');
  gsItems = gsFind(q); gsSel = gsItems.length ? 0 : -1;
  if (!q.trim()) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = gsItems.length ? gsItems.map((o, i) => `<li role="option" id="gs${i}" data-i="${i}" class="${i === gsSel ? 'on' : ''}" aria-selected="${i === gsSel}">
      ${o.icon}<span class="gs-n"><b>${esc(o.s)}</b><small>${esc(o.n && o.n !== o.s ? o.n : '')}</small></span><em>${esc(o.tag)}</em>${favStar(o.k)}</li>`).join('')
    : `<li class="gs-none">“${esc(q.trim())}” için sonuç yok. Sembol (THYAO, AAPL, BTC) ya da şirket adı yazın.</li>`;
  $('#gsIn').setAttribute('aria-activedescendant', gsSel >= 0 ? 'gs0' : '');
}
function gsMove(d) {
  if (!gsItems.length) return;
  gsSel = (gsSel + d + gsItems.length) % gsItems.length;
  $$('#gsRes li[data-i]').forEach(li => { const on = +li.dataset.i === gsSel; li.classList.toggle('on', on); li.setAttribute('aria-selected', on); if (on) li.scrollIntoView({ block: 'nearest' }); });
  $('#gsIn').setAttribute('aria-activedescendant', 'gs' + gsSel);
}
function gsOpenItem(o) {
  if (!o) return;
  const t = o.k[0], s = o.k.slice(2);
  if (t === 'b' || t === 'f') openBist(s);
  else if (t === 'u') openSym(s);
  else if (t === 'c') openChart(`BINANCE:${s}USDT`);
  else openChart(FX_TVS[s] || (FX_TV[s] || 'FX_IDC:') + s);
  gsClose();
}
function gsClose() {
  $('#gsIn').value = ''; $('#gsRes').hidden = true; $('#gsRes').innerHTML = '';
  $('#gs').classList.remove('open'); $('#gsBtn').setAttribute('aria-expanded', 'false'); $('#gsIn').blur();
}
$('#gsIn').addEventListener('focus', () => { bvStart(); });
$('#gsIn').addEventListener('input', gsRender);
$('#gsIn').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); gsMove(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); gsMove(-1); }
  else if (e.key === 'Enter') { e.preventDefault(); gsOpenItem(gsItems[gsSel]); }
  else if (e.key === 'Escape') gsClose();
});
$('#gsRes').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) gsOpenItem(gsItems[+li.dataset.i]); });
$('#gsRes').addEventListener('mousedown', e => e.preventDefault());   // tıklarken kutu kapanmasın
$('#gsBtn').addEventListener('click', () => {
  const on = !$('#gs').classList.contains('open');
  $('#gs').classList.toggle('open', on); $('#gsBtn').setAttribute('aria-expanded', on);
  if (on) $('#gsIn').focus(); else gsClose();
});
document.addEventListener('click', e => { if (!e.target.closest('#gs')) { $('#gsRes').hidden = true; $('#gs').classList.remove('open'); } });
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); $('#gs').classList.add('open'); $('#gsIn').focus();
  }
});
$('#gsIn').addEventListener('focus', () => { if ($('#gsIn').value.trim()) gsRender(); });

/* ======================= ANA SAYFA: her girişte değişen yatırım sözü ve canlı göstergeler ======================= */
const HQ = [
  ['Başkaları açgözlüyken korkak, başkaları korkarken açgözlü olun.', 'Warren Buffett', 'Berkshire Hathaway'],
  ['Borsa, sabırsızların parasını sabırlılara aktaran bir araçtır.', 'Warren Buffett', 'Berkshire Hathaway'],
  ['Fiyat ödediğiniz şeydir; değer ise aldığınız şey.', 'Warren Buffett', 'Berkshire Hathaway'],
  ['Bugün birileri gölgede oturuyorsa, bunun sebebi uzun zaman önce birinin ağaç dikmiş olmasıdır.', 'Warren Buffett', 'Berkshire Hathaway'],
  ['Risk, ne yaptığınızı bilmemekten gelir.', 'Warren Buffett', 'Berkshire Hathaway'],
  ['Kısa vadede piyasa bir oylama makinesidir; uzun vadede ise bir tartı.', 'Benjamin Graham', 'Akıllı Yatırımcı'],
  ['Yatırımcının en büyük sorunu, hatta en büyük düşmanı büyük ihtimalle kendisidir.', 'Benjamin Graham', 'Akıllı Yatırımcı'],
  ['Neye sahip olduğunuzu bilin ve neden sahip olduğunuzu bilin.', 'Peter Lynch', 'Fidelity Magellan'],
  ['Düzeltmeye hazırlanırken kaybedilen para, düzeltmelerin kendisinde kaybedilenden çok daha fazladır.', 'Peter Lynch', 'Fidelity Magellan'],
  ['Samanlıkta iğne aramayın; samanlığın kendisini satın alın.', 'John Bogle', 'Vanguard'],
  ['Büyük para alıp satmakta değil, beklemekte kazanılır.', 'Charlie Munger', 'Berkshire Hathaway'],
  ['Boğa piyasaları kötümserlikle doğar, şüpheyle büyür, iyimserlikle olgunlaşır ve coşkuyla ölür.', 'John Templeton', 'Templeton Fonları'],
  ['Yatırımda en tehlikeli dört kelime: “Bu sefer farklı olacak.”', 'John Templeton', 'Templeton Fonları'],
  ['Borsa, her şeyin fiyatını bilip hiçbir şeyin değerini bilmeyen insanlarla doludur.', 'Philip Fisher', 'Sıradan Hisseler, Sıradışı Kârlar']
];
let hqI = Math.floor(Math.random() * HQ.length), hqT = null;
function hqShow(i, anim) {
  hqI = (i + HQ.length) % HQ.length;
  const [t, a, r] = HQ[hqI], box = $('#hq'); if (!box) return;
  const put = () => {
    $('#hqText').textContent = t; $('#hqWho').textContent = a; $('#hqRole').textContent = r;
    $('#hqDots').innerHTML = HQ.map((_, j) => `<i class="${j === hqI ? 'on' : ''}"></i>`).join('');
    box.classList.remove('out');
  };
  if (anim && !matchMedia('(prefers-reduced-motion: reduce)').matches) { box.classList.add('out'); setTimeout(put, 260); } else put();
}
const hqAuto = () => { clearInterval(hqT); hqT = setInterval(() => { if (document.visibilityState === 'visible') hqShow(hqI + 1, true); }, 12000); };
if ($('#hq')) {
  hqShow(hqI, false); hqAuto();
  $('#hqPrev').addEventListener('click', () => { hqShow(hqI - 1, true); hqAuto(); });
  $('#hqNext').addEventListener('click', () => { hqShow(hqI + 1, true); hqAuto(); });
  $('#hq').addEventListener('mouseenter', () => clearInterval(hqT));
  $('#hq').addEventListener('mouseleave', hqAuto);
}

/* canlı göstergeler: seçili piyasa alanına göre */
const usQ = k => { const v = mkt.live?.q?.[k]; return v && [v[0], v[1]]; };
const bxQ = k => { const v = mkt.bist?.q?.[k]; return v && [v[0], v[1]]; };
const cQ = k => prices[k] && [prices[k].p, prices[k].c];
const HPA = {
  forex: [['EUR/USD', () => mkt.bist?.fx?.EURUSD, 'FX:EURUSD', ''], ['Dolar/TL', () => mkt.bist?.fx?.USDTRY, 'BIST:USDTRY', '₺'], ['Euro/TL', () => mkt.bist?.fx?.EURTRY, 'BIST:EURTRY', '₺'], ['Sterlin/TL', () => mkt.bist?.fx?.GBPTRY, 'FX_IDC:GBPTRY', '₺'], ['Dolar endeksi', () => mkt.bist?.fx?.DXY, 'CAPITALCOM:DXY', ''], ['Ons altın', () => mkt.bist?.fx?.GOLD, 'OANDA:XAUUSD', '$']],
  bist: [['BIST 100', () => bxQ('XU100'), 'BIST:XU100', ''], ['BIST 30', () => bxQ('XU030'), 'BIST:XU030', ''], ['Dolar/TL', () => mkt.bist?.fx?.USDTRY, 'BIST:USDTRY', '₺'], ['Euro/TL', () => mkt.bist?.fx?.EURTRY, 'BIST:EURTRY', '₺'],
    ['Gram altın', () => mkt.bist?.fx?.XAUTRYG, 'BIST:XAUTRY', '₺'], ['Gram gümüş', () => mkt.bist?.fx?.XAGTRYG, 'OANDA:XAGUSD', '₺'], ['Ons altın', () => mkt.bist?.fx?.GOLD, 'OANDA:XAUUSD', '$'], ['Bitcoin', () => cQ('BTC'), 'BINANCE:BTCUSDT', '$']],
  us: [['SPY · S&P 500', () => usQ('SPY'), 'FOREXCOM:SPXUSD', '$'], ['QQQ · Nasdaq', () => usQ('QQQ'), 'FOREXCOM:NSXUSD', '$'], ['DIA · Dow Jones', () => usQ('DIA'), 'FOREXCOM:DJI', '$'], ['IWM · Russell', () => usQ('IWM'), 'AMEX:IWM', '$']],
  etf: [['SPY · S&P 500', () => usQ('SPY'), 'AMEX:SPY', '$'], ['QQQ · Nasdaq 100', () => usQ('QQQ'), 'NASDAQ:QQQ', '$'], ['GLD · Altın', () => usQ('GLD'), 'AMEX:GLD', '$'], ['TLT · ABD tahvili', () => usQ('TLT'), 'NASDAQ:TLT', '$']],
  fon: [['GLDTR · Altın fonu', () => bxQ('GLDTR'), 'B:GLDTR', '₺'], ['GMSTR · Gümüş fonu', () => bxQ('GMSTR'), 'B:GMSTR', '₺'], ['USDTR · Dolar fonu', () => bxQ('USDTR'), 'B:USDTR', '₺'], ['Gram altın', () => mkt.bist?.fx?.XAUTRYG, 'BIST:XAUTRY', '₺']],
  kripto: [['Bitcoin', () => cQ('BTC'), 'BINANCE:BTCUSDT', '$'], ['Ethereum', () => cQ('ETH'), 'BINANCE:ETHUSDT', '$'], ['Solana', () => cQ('SOL'), 'BINANCE:SOLUSDT', '$'], ['XRP', () => cQ('XRP'), 'BINANCE:XRPUSDT', '$']]
};
function renderHeroPills() {
  const box = $('#heroPills'), ar = document.body.dataset.area; if (!box || !HPA[ar]) return;
  box.innerHTML = HPA[ar].map(([n, get, tv, cur]) => {
    const v = get(), p = v?.[0], c = v?.[1];
    return `<button type="button" class="hp${c == null ? '' : c >= 0 ? ' hp-up' : ' hp-dn'}" data-tv="${esc(tv)}" title="${esc(n)} grafiğini aç"><small>${esc(n)}</small>
      <b>${p == null ? '—' : (cur === '$' ? '$' : '') + fmtPx(p) + (cur === '₺' ? ' ₺' : '')}</b>
      <em class="${c == null ? '' : c >= 0 ? 'up' : 'down'}">${c == null ? '' : (c >= 0 ? '▲ ' : '▼ ') + fmtPct(c).replace(/^[+−-]/, '')}</em></button>`;
  }).join('');
}
$('#heroPills')?.addEventListener('click', e => {
  const b = e.target.closest('.hp'); if (!b) return; const t = b.dataset.tv;
  if (t.startsWith('B:')) return openBist(t.slice(2));
  if (areaForSym(t) === (document.body.dataset.area === 'fon' ? 'bist' : document.body.dataset.area === 'etf' ? 'us' : document.body.dataset.area)) return openChart(t);
  chart(t); $$('#chartTabs button').forEach(x => x.classList.toggle('on', x.dataset.s === t)); $('#piyasalar').scrollIntoView({ behavior: 'smooth' });
});
document.addEventListener('pvx:bist', renderHeroPills);
renderHeroPills();
setInterval(() => { if (document.visibilityState === 'visible' && scrollY < innerHeight) renderHeroPills(); }, 5000);

/* ======================= PİYASA ALANI: Borsa İstanbul / ABD borsası / Kripto — her alan kendi içeriğini gösterir ======================= */
const AREAS = ['bist', 'us', 'etf', 'fon', 'forex', 'kripto'];
var AREA_TABS = { bist: ['H', 'X', 'S'], fon: ['E', 'S'], us: ['H', 'S'], etf: ['E', 'S'], kripto: ['S'] };
const AREA_MKT = { bist: 'bist', fon: 'bist', us: 'us', etf: 'us', kripto: 'kripto' };
const AREA_TAPE = {
  bist: [['FX_IDC:USDTRY', 'Dolar/TL'], ['FX_IDC:EURTRY', 'Euro/TL'], ['FX_IDC:XAUTRYG', 'Gram altın'], ['FX_IDC:XAGTRYG', 'Gram gümüş'], ['OANDA:XAUUSD', 'Altın (ons)'], ['OANDA:BCOUSD', 'Brent petrol'], ['FX:EURUSD', 'Euro/Dolar']],
  us: [['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['FOREXCOM:DJI', 'Dow Jones'], ['CAPITALCOM:DXY', 'Dolar endeksi'], ['OANDA:USB10YUSD', 'ABD 10 yıllık tahvil (vadeli)'],
    ['NASDAQ:AAPL', 'Apple'], ['NASDAQ:NVDA', 'Nvidia'], ['NASDAQ:MSFT', 'Microsoft'], ['NASDAQ:AMZN', 'Amazon'], ['NASDAQ:GOOGL', 'Alphabet'], ['NASDAQ:META', 'Meta'], ['NASDAQ:TSLA', 'Tesla'], ['OANDA:XAUUSD', 'Altın (ons)'], ['OANDA:WTICOUSD', 'WTI petrol']],
  etf: [['AMEX:SPY', 'SPY · S&P 500'], ['NASDAQ:QQQ', 'QQQ · Nasdaq 100'], ['AMEX:VOO', 'VOO'], ['AMEX:IWM', 'IWM · Russell 2000'], ['AMEX:DIA', 'DIA · Dow Jones'], ['AMEX:GLD', 'GLD · Altın'], ['AMEX:SLV', 'SLV · Gümüş'], ['NASDAQ:TLT', 'TLT · ABD tahvili'],
    ['AMEX:XLK', 'XLK · Teknoloji'], ['AMEX:XLF', 'XLF · Finans'], ['AMEX:XLE', 'XLE · Enerji'], ['AMEX:SCHD', 'SCHD · Temettü'], ['NASDAQ:TQQQ', 'TQQQ'], ['AMEX:ARKK', 'ARKK']],
  forex: [['FX:EURUSD', 'EUR/USD'], ['FX:GBPUSD', 'GBP/USD'], ['FX:USDJPY', 'USD/JPY'], ['FX:USDCHF', 'USD/CHF'], ['FX:AUDUSD', 'AUD/USD'], ['FX:USDCAD', 'USD/CAD'], ['FX:NZDUSD', 'NZD/USD'], ['FX:EURGBP', 'EUR/GBP'], ['FX:EURJPY', 'EUR/JPY'], ['FX_IDC:USDTRY', 'USD/TRY'], ['FX_IDC:EURTRY', 'EUR/TRY'], ['OANDA:XAUUSD', 'Altın (ons)'], ['OANDA:XAGUSD', 'Gümüş (ons)'], ['CAPITALCOM:DXY', 'Dolar endeksi'], ['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['BINANCE:BTCUSDT', 'Bitcoin'], ['BINANCE:ETHUSDT', 'Ethereum']],
  kripto: [['BINANCE:BTCUSDT', 'Bitcoin'], ['BINANCE:ETHUSDT', 'Ethereum'], ['BINANCE:SOLUSDT', 'Solana'], ['BINANCE:XRPUSDT', 'XRP'], ['BINANCE:BNBUSDT', 'BNB'], ['BINANCE:DOGEUSDT', 'Dogecoin'], ['BINANCE:ADAUSDT', 'Cardano'], ['BINANCE:AVAXUSDT', 'Avalanche'], ['BINANCE:LINKUSDT', 'Chainlink'], ['CRYPTO:TONUSD', 'Toncoin']]
};
const AREA_LEAD = {
  bist: 'Borsa İstanbul hisseleri, endeksler, döviz ve altın tek ekranda: fiyatlar, getiriler, mum grafikler ve hisse tarayıcı.',
  us: 'ABD hisseleri ve endeksler: temel göstergeler, getiriler, kim aldı kim sattı ve haberler.',
  etf: 'ABD’de işlem gören ETF’ler: getiriler, fon büyüklüğü, gider oranı, içindeki şirketler, ısı haritası ve karşılaştırma.',
  fon: 'Borsa İstanbul’da işlem gören yatırım fonları (altın, gümüş, döviz, hisse fonları) ve TEFAS fonlarına hızlı erişim.',
  kripto: 'Kripto paralar saniyesi saniyesine: fiyatlar, grafikler ve her alım-satımın canlı akışı.',
  forex: 'Forex: EUR/USD, GBP/USD, USD/JPY, Dolar/TL ve diğer pariteler; çapraz kurlar, ısı haritası ve grafikler.'
};
let area = 'bist'; // site her açılışta ana sayfadan başlar; kayıtlı alan kullanılmaz
let tapeArea = '';
const areaOf = el => (el.closest('[data-area]')?.dataset.area || '').split(/\s+/).filter(Boolean);
const visibleIn = (el, a) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const d = n.dataset?.area; if (d && !d.split(/\s+/).includes(a)) return false; } return true; };
function setArea(a, opts = {}) {
  if (!AREAS.includes(a)) return;
  const changed = a !== area;
  area = a; document.body.dataset.area = a;
  { // Fonlar alanında fon listesi önde; grafik ve "en çok işlem gören" listenin altında
    const pz = $('#piyasalar'), tl = $('#tum-fonlar'), hm = $('#ana-sayfa');
    if (pz && tl && hm) { if (a === 'fon') { if (tl.nextElementSibling !== pz) tl.after(pz); } else if (hm.nextElementSibling !== pz) hm.after(pz); }
  }
  try { localStorage.setItem('pvx-area', a); } catch { /* yok */ }
  const hm = document.body.dataset.home === '1';
  $$('#areaSw button').forEach(b => { const on = !hm && b.dataset.a === a; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  if ($('#heroLead')) $('#heroLead').textContent = hm ? HOME_LEAD : AREA_LEAD[a];
  // tek paneli kalan iki sütunlu ızgaralar tam genişlik olsun
  $$('.mk-grid').forEach(g => g.classList.toggle('one', [...g.children].filter(c => visibleIn(c, a)).length === 1));
  if (tapeArea !== a && AREA_TAPE[a]) {
    tapeArea = a; const t = $('#tape'); delete t.dataset.tvOn;
    tv('tape', 'ticker-tape', { symbols: AREA_TAPE[a].map(([proName, title]) => ({ proName, title })), showSymbolLogo: true, isTransparent: true, displayMode: 'adaptive', colorTheme: THM(), locale: 'tr' });
  }
  if (!opts.keepChart) {
    const cur = $('#chartTabs button.on');
    if (!cur || !visibleIn(cur, a)) { const f = (a === 'forex' && $('#chartTabs [data-s="FX:EURUSD"]')) || $$('#chartTabs button').find(b => visibleIn(b, a)); if (f) { $$('#chartTabs button').forEach(x => x.classList.toggle('on', x === f)); chart(f.dataset.s); } }
  }
  const mm = AREA_MKT[a];
  if (mm) {
    if (bv.m !== mm) setMkt(mm);
    if (!AREA_TABS[a].includes(bv.tab)) bv.tab = AREA_TABS[a][0];
    bv.lim = 20; renderBV();
  }
  if (a !== 'kripto') bvStart();
  if (a === 'forex') fxWidgets();
  delete document.body.dataset.cmpx;
  renderHeroPills(); renderSideTop(); renderBistMovers(); areaExtra(a);
  document.dispatchEvent(new Event('pvx:area'));
}
$('#areaSw').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) { document.body.dataset.home = ''; setArea(b.dataset.a); setHome(false); } });
function nbLock() {
  if (document.body.dataset.home === '1') return;
  const m = /^(us|etf)$/.test(area) ? 'us' : 'bist';
  for (const id of ['nbM', 'nbBlM', 'nbIsM', 'ysM']) { const b = document.querySelector('#' + id + ' [data-m="' + m + '"]'); if (b && !b.classList.contains('on')) b.click(); }
}
function mvPos() {
  const m = document.getElementById('yukselen-dusen'); if (!m) return;
  const hm = document.body.dataset.home === '1', ref = hm ? document.getElementById('nabiz') : document.getElementById('haberler');
  if (!ref) return;
  if (hm) { if (ref.nextElementSibling !== m) ref.after(m); } else if (ref.previousElementSibling !== m) ref.before(m);
}
mvPos();
document.addEventListener('pvx:area', () => { mvPos(); setTimeout(nbLock, 0); try { hubRender(); } catch { /* yok */ } });
/* Ana sayfa: hiçbir piyasa seçili değil; yalnız genel bölümler görünür, gerisi kendi piyasasında */
const HOME_SEC = new Set(['ana-sayfa', 'piyasalar', 'nabiz', 'yesil', 'yukselen-dusen', 'gunun-grafikleri', 'araclar', 'haberler', 'iletisim']);
const HOME_LEAD = 'Borsa İstanbul, ABD borsaları, fonlar, döviz, altın ve kripto tek yerde. Yukarıdan bir piyasa seçin; o piyasaya ait her şey orada açılır.';
function setHome(on) {
  const was = document.body.dataset.home === '1';
  document.body.dataset.home = on ? '1' : '';
  $$('#areaSw button').forEach(b => { const x = !on && b.dataset.a === area; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); });
  if ($('#heroLead')) $('#heroLead').textContent = on ? HOME_LEAD : AREA_LEAD[area];
  if (was !== on) { try { hubRender(); } catch { /* yok */ } try { renderNews(); } catch { /* yok */ } document.dispatchEvent(new Event('pvx:area')); }
}
const homeHides = t => { if (document.body.dataset.home !== '1' || !t) return false; const sc = t.closest('section.band'); if (!sc || sc.classList.contains('cz')) return false; return !HOME_SEC.has(sc.id) || !!t.closest('#piyasalar .mk-grid, #piyasalar .sec-head, #nabiz .nb-blc'); };
document.addEventListener('click', e => {
  const l = e.target.closest('a[href="#ana-sayfa"]'); if (!l || l.dataset.go) return;
  if (area !== 'bist') setArea('bist'); setHome(true);
}, true);

/* ---------- Sıralamalar: zirveden uzaklık + Kim aldı + 1.000 $ (sekmeler) ---------- */
var rk = { t: null, n: 45, m: null };
{
  // eski bölümler sekmelerin içine taşınır (sayfa akışından kalkar)
  const ka = $('#kim-aldi'), yc = $('#yatirsaydin'), ipo = $('#halka-arz');
  if (ipo) { $('#rkIpo').appendChild(ipo); ipo.classList.add('rk-in'); }
  if (ka) { $('#rkKa').appendChild(ka); ka.classList.add('rk-in'); }
  if (yc) { $('#rkYc').appendChild(yc); yc.classList.add('rk-in'); }
}
const RK_T = {
  h52: ['52 haftalık zirveden uzaklık', 'Fiyatın son bir yılın en yüksek kapanışının ne kadar altında olduğu.'],
  ath: ['Tüm zamanların zirvesinden uzaklık', 'Fiyatın, hissenin bugüne kadarki en yüksek fiyatının ne kadar altında olduğu.'],
  l52: ['52 haftalık dipten yükseliş', 'Fiyatın son bir yılın en düşük fiyatından ne kadar yukarıda olduğu.']
};
const rkM = () => rk.m || (area === 'bist' || area === 'fon' ? 'bist' : 'us');
function rkX(m, k) {
  if (XF.d[m + '|' + k]) return true;
  memo('x|' + m + '|' + k, () => liveGet(`x/${m}/${k}.json`, 36e5).then(j => { XF.d[m + '|' + k] = j || {}; if (rk.t && RK_T[rk.t]) rkRender(); }));
  return false;
}
function rkVal(x, t) {
  if (t === 'h52') { const h = fundOf(x, 'h52') || xVal(x, 'x_price_52_week_high'); return h ? Math.min(0, (x.p / h - 1) * 100) : null; }
  if (t === 'l52') { const l = fundOf(x, 'l52') || xVal(x, 'x_price_52_week_low'); return l ? Math.max(0, (x.p / l - 1) * 100) : null; }
  const a = xVal(x, 'x_high_all'); return a ? Math.min(0, (x.p / a - 1) * 100) : null;
}
function rkRender() {
  const t = rk.t; if (!RK_T[t]) return;
  const m = rkM(), rows = m === 'bist' ? mkt.brows : mkt.rows;
  $('#rkTitle').textContent = (m === 'bist' ? 'Borsa İstanbul' : 'ABD') + ' · ' + RK_T[t][0];
  $('#rkSub').textContent = RK_T[t][1];
  $$('#rkMk button').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  if (m === 'bist') { if (!mkt.bist && !rk.bl) { rk.bl = 1; loadBist().then(() => rkRender()); } if (!mkt.bfund) loadFund('bist').then(() => rkRender()); } else { if (!mkt.fund) loadFund('us'); if (!mkt.live) loadLive(); }
  const need = t === 'ath' ? ['x_high_all'] : t === 'h52' ? ['x_price_52_week_high'] : ['x_price_52_week_low'];
  const ready = need.map(k => rkX(m, k)).every(Boolean);
  const pop = (rows || []).filter(x => x.t === 'H' && x.p && x.tv).sort((a, b) => b.tv - a.tv).slice(0, rk.n);
  const all = pop.map(x => ({ x, v: rkVal(x, t) })), wait = all.filter(o => o.v === undefined).length;
  const L = all.filter(o => o.v != null).sort((a, b) => b.v - a.v);
  if (!L.length) { $('#rkList').innerHTML = `<li class="note">${ready && rows && rows.length ? 'Bu sıralama için veri yok.' : 'Yükleniyor…'}</li>`; $('#rkNote').textContent = ''; return; }
  const mx = Math.max(...L.map(o => Math.abs(o.v)), 1);
  $('#rkList').innerHTML = L.map((o, i) => {
    const x = o.x, w = Math.max(2, Math.abs(o.v) / mx * 100), up = o.v >= 0 && t === 'l52';
    return `<li data-s="${esc(x.s)}" data-m="${x.m}" tabindex="0"><span class="rk-i">${i + 1}</span>${rowLogo(x)}<b class="rk-s">${esc(x.s)}</b>
      <span class="rk-bar"><i class="${up ? 'up' : 'down'}" style="width:${w.toFixed(1)}%"></i></span><span class="rk-v ${up ? 'up-t' : 'down-t'}">${fmtPct(o.v)}</span></li>`;
  }).join('');
  $('#rkNote').textContent = `${m === 'bist' ? 'Borsa İstanbul’da' : 'ABD’de'} işlem tutarı en yüksek ${rk.n} hisse; anlık fiyat ile ${t === 'l52' ? 'yıllık en düşük' : t === 'h52' ? 'yıllık en yüksek' : 'tüm zamanların en yüksek'} fiyat karşılaştırılır. ${wait ? ` ${wait} hisse kontrol ediliyor…` : ''} Satıra dokununca hisse sayfası açılır.`;
}
function rkTab(t) {
  const vis = $$('#rkTabs button').filter(b => visibleIn(b, area));
  if (!vis.some(b => b.dataset.t === t)) t = (vis.find(b => b.dataset.t === rk.t) || vis[0] || {}).dataset?.t;
  if (!t) return;
  rk.t = t;
  $$('#rkTabs button').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('#rkRank').hidden = !RK_T[t]; $('#rkKa').hidden = t !== 'ka'; $('#rkYc').hidden = t !== 'yc'; $('#rkIpo').hidden = t !== 'ipo';
  if (RK_T[t]) rkRender();
  else window.dispatchEvent(new Event('resize'));   // sekme açılınca içindeki grafikler boyutlansın
}
$('#rkTabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) rkTab(b.dataset.t); });
$('#rkMk').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (!b) return; rk.m = b.dataset.m; rkRender(); });
document.addEventListener('pvx:bist', () => { if (RK_T[rk.t] && rkM() === 'bist') rkRender(); });
$('#rkN').addEventListener('click', e => { const b = e.target.closest('button[data-n]'); if (!b) return; rk.n = +b.dataset.n; $$('#rkN button').forEach(x => x.classList.toggle('on', x === b)); rkRender(); });
$('#rkList').addEventListener('click', e => { const li = e.target.closest('li[data-s]'); if (li) dvOpen(li); });
$('#rkList').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = e.target.closest('li[data-s]'); if (li) dvOpen(li); } });
document.addEventListener('pvx:area', () => { rk.m = null; rkTab(rk.t); });
document.addEventListener('pvx:live', () => { if (RK_T[rk.t]) rkRender(); });
// eski bağlantılar (#kim-aldi, #yatirsaydin) ilgili sekmeyi açar
document.addEventListener('click', e => {
  const l = e.target.closest('a[href="#kim-aldi"],a[href="#yatirsaydin"],a[href="#siralamalar"],a[href="#halka-arz"]'); if (!l) return;
  e.preventDefault();
  const hr = l.getAttribute('href'), t = hr === '#kim-aldi' ? 'ka' : hr === '#yatirsaydin' ? 'yc' : hr === '#halka-arz' ? 'ipo' : RK_T[rk.t] ? rk.t : 'h52';
  if (!visibleIn($('#rkTabs [data-t="' + t + '"]'), area)) setArea('us');
  rkTab(t);
  // menü kapanıp alan değişince düzen oturur; sonra kaydır
  setTimeout(() => $('#siralamalar').scrollIntoView(), 120); setTimeout(() => $('#siralamalar').scrollIntoView(), 900);
});
{
  const h = location.hash;
  setTimeout(() => { rkTab(h === '#kim-aldi' ? 'ka' : h === '#yatirsaydin' ? 'yc' : h === '#halka-arz' ? 'ipo' : 'h52'); if (h === '#kim-aldi' || h === '#yatirsaydin' || h === '#halka-arz') $('#siralamalar').scrollIntoView(); }, 0);
}

// gizli bir bölüme giden bağlantı: o bölümün alanına geç
document.addEventListener('click', e => {
  const l = e.target.closest('a[href^="#"]'); if (!l) return;
  if (l.dataset.mkt) { setHome(false); setArea(l.dataset.mkt); return; }
  const t = document.getElementById(l.getAttribute('href').slice(1));
  if (t && homeHides(t)) setHome(false);
  if (t && !visibleIn(t, area)) { const d = areaOf(t); if (d.length) setArea(d[0]); }
}, true);
// sembole göre alan: grafik ya da hisse sayfası açılırken
function areaForSym(sym) { return /^BIST:|TRY/i.test(sym) ? 'bist' : /^(BINANCE|OKX|COINBASE|BYBIT|CRYPTO):/i.test(sym) ? 'kripto' : 'us'; }
function chartTabFor(sym) {
  let a = areaForSym(sym);
  if (a === 'bist' && area === 'fon') a = 'fon';
  if (a === 'us' && area === 'etf') a = 'etf';
  if (a !== area) setArea(a, { keepChart: true });
}

/* yan tablo: alanın en çok işlem görenleri (kriptoda canlı kripto tablosu) */
var side = { v: 'top', q: '' };
const SIDE_MAX = 300;
function renderSideTop() {
  const box = $('#sideTop'); if (!box || area === 'kripto' || area === 'forex') return;
  const bist = area === 'bist' || area === 'fon', ty = area === 'fon' || area === 'etf' ? 'E' : 'H';
  const tabs = [['top', 'En çok işlem'], ['all', { bist: 'Tüm hisseler', us: 'Tüm hisseler', fon: 'Borsa fonları', etf: 'Tüm ETF’ler' }[area]]].concat(bist ? [['fon', area === 'fon' ? 'Yatırım ve BES fonları' : 'Fonlar']] : []);
  if (!tabs.some(t => t[0] === side.v)) side.v = 'top';
  $('#sideTabs').innerHTML = tabs.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === side.v ? 'on' : ''}">${esc(l)}</button>`).join('');
  $('#sideQ').hidden = side.v === 'top';
  $('#sideTopH').innerHTML = { bist: 'Borsa İstanbul', fon: 'Fonlar', us: 'ABD hisseleri', etf: 'ETF’ler' }[area] + (area === 'bist' || area === 'us' ? ' <span class="dly" title="Fiyatlar yaklaşık 15 dakika gecikmelidir">15 dk gecikmeli</span>' : '') + ` <a href="${side.v === 'fon' ? '#tum-fonlar' : '#borsa'}">Tümünü gör</a>`;
  const q = side.q.trim().toLocaleUpperCase('tr');
  if (side.v === 'fon') {
    // KAP'taki yatırım ve emeklilik fonları; fiyat ve getiri son aylık rapordan
    $('#sideTopKind').textContent = 'Fon'; $('#sideTopCur').textContent = 'Pay fiyatı'; $('#sideTopChg').textContent = '1 ay';
    if (!tf || !tf.j) { tfInit().then(renderSideTop); box.innerHTML = '<tr><td colspan="3" class="note">Fon listesi yükleniyor…</td></tr>'; return; }
    const S = tf.sum || {}, L = tf.j.f.filter(r => !q || r[0].includes(q) || r[1].toLocaleUpperCase('tr').includes(q))
      .map(r => ({ r, s: S[r[0]] })).sort((a, b) => ((b.s && b.s[1]) || 0) - ((a.s && a.s[1]) || 0));
    box.innerHTML = L.slice(0, SIDE_MAX).map(({ r, s }) => `<tr data-f="${esc(r[0])}" tabindex="0"><td><span class="asset"><span class="tf-code">${esc(r[0])}</span><span><small>${esc((kurShort(tfKur(r)) ? kurShort(tfKur(r)).toLocaleLowerCase('tr').replace(/(^|\s)\S/g, c => c.toLocaleUpperCase('tr')) + ' · ' : '') + r[1].replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').replace(/\s+FONU?$/, ''))}</small><small class="side-k">${r[6] === 'E' ? 'Emeklilik (BES)' : r[5] ? 'Serbest fon' : 'Yatırım fonu'}</small></span></span></td><td class="r num">${s && s[2] ? fmtPx(s[2]) : '<span class="mute">—</span>'}</td><td class="r">${s && s[3] != null ? `<span class="chg ${s[3] >= 0 ? 'up' : 'down'}">${fmtPct(s[3])}</span>` : '<span class="mute">—</span>'}<button type="button" class="side-go" data-fgo="${esc(r[0])}" aria-label="${esc(r[0])} fon sayfası" title="Fon sayfası">↗</button></td></tr>`).join('') || '<tr><td colspan="3" class="note">Eşleşen fon yok.</td></tr>';
    $('#sideNote').textContent = `${L.length.toLocaleString('tr-TR')} fon${L.length > SIDE_MAX ? `, ilk ${SIDE_MAX} gösteriliyor (aramayla daraltın)` : ''}. Pay fiyatı ve 1 aylık getiri son aylık rapordan (KAP); emeklilik fonlarının getirisi yalnızca TEFAS’ta. Satıra tıklayın, grafiği solda açılsın.`;
    return;
  }
  $('#sideTopChg').textContent = 'Bugün';
  let rows = (bist ? mkt.brows : mkt.rows || []).filter(x => x.t === ty && x.p != null);
  if (q) rows = rows.filter(x => x.s.includes(q) || String(x.n).toLocaleUpperCase('tr').includes(q));
  rows = rows.sort((a, b) => (b.tv || 0) - (a.tv || 0));
  const nAll = rows.length; rows = rows.slice(0, side.v === 'top' ? 10 : SIDE_MAX);
  $('#sideNote').textContent = side.v === 'top' ? 'İşlem değerine göre ilk 10. Satıra tıklayın, grafiği solda açılsın; ↗ ile sayfası açılır. Veriler gecikmelidir.'
    : `${nAll.toLocaleString('tr-TR')} ${ty === 'E' ? 'fon' : 'hisse'}${nAll > SIDE_MAX ? `, işlem değerine göre ilk ${SIDE_MAX} (aramayla daraltın)` : ''}. Satıra tıklayın, grafiği solda açılsın; ↗ ile sayfası açılır.`;
  $('#sideTopKind').textContent = { fon: 'Fon', etf: 'ETF' }[area] || 'Hisse';
  $('#sideTopCur').textContent = bist ? 'Fiyat (₺)' : 'Fiyat ($)';
  { let h = $('#sideTopVol'); if (bist && !h) $('#sideTopCur').insertAdjacentHTML('afterend', '<th class="r" id="sideTopVol">Hacim / lot</th>'); else if (!bist && h) h.remove(); }
  box.innerHTML = rows.length ? rows.map(x => `<tr data-s="${esc(x.s)}" tabindex="0"><td><span class="asset">${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n)).slice(0, 26)}</small></span></span></td><td class="r num">${fmtPx(x.p)}${bist && x.c != null && x.p ? `<small class="sv-sub ${x.c >= 0 ? 'up-t' : 'down-t'}">${x.c >= 0 ? '+' : '−'}${Math.abs(x.p - x.p / (1 + x.c / 100)).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</small>` : ''}</td>${bist ? `<td class="r num sv-vol">${x.tv ? esc(fmtBig(x.tv)) + ' ₺' : '—'}<small class="sv-sub">${x.vol ? esc(fmtBig(x.vol)) + ' lot' : ''}</small></td>` : ''}<td class="r"><span class="chg ${x.c >= 0 ? 'up' : 'down'}">${x.c == null ? '—' : fmtPct(x.c)}</span><button type="button" class="side-go" data-sgo="${esc(x.s)}" aria-label="${esc(x.s)} sayfası" title="Sayfası">↗</button></td></tr>`).join('')
    : '<tr><td colspan="3" class="note">Veriler yükleniyor…</td></tr>';
}
$('#sideTop').addEventListener('click', e => {
  const go = e.target.closest('[data-sgo]'); if (go) { const s = go.dataset.sgo; area === 'bist' || area === 'fon' ? openBist(s) : openSym(s); return; }
  const fg = e.target.closest('[data-fgo]'); if (fg) { openFund(fg.dataset.fgo); return; }
  const f = e.target.closest('tr[data-f]'); if (f) { chGo('FON:' + f.dataset.f); return; }
  const tr = e.target.closest('tr[data-s]'); if (!tr) return; chGo(area === 'bist' || area === 'fon' ? 'BIST:' + tr.dataset.s : tr.dataset.s);
});
$('#sideTabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; side.v = b.dataset.v; side.q = ''; $('#sideQ').value = ''; if (side.v !== 'top') bvStart(); renderSideTop(); });
$('#sideQ').addEventListener('input', e => { side.q = e.target.value; renderSideTop(); });
$('#sideTop').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.closest('tr[data-s]')?.click(); });

/* ana sayfa kartı: BIST'te günün en çok yükselen ve düşenleri (işlem hacmi yüksek hisseler arasından) */
function renderBistMovers() {
  const box = $('#qBistBody'); if (!box || (area !== 'bist' && area !== 'fon')) return;
  const fon = area === 'fon', ty = fon ? 'E' : 'H';
  $('#qBistTtl').textContent = fon ? 'Borsa yatırım fonları' : 'Borsa İstanbul';
  $('#qBistSub').textContent = fon ? 'Günün en çok yükselen ve düşen fonları' : 'Günün en çok yükselen ve düşen hisseleri';
  const liq = mkt.brows.filter(x => x.t === ty && x.c != null && x.tv).sort((a, b) => b.tv - a.tv).slice(0, fon ? 60 : 150);
  if (!liq.length) { box.innerHTML = '<p class="note">Veriler yükleniyor…</p>'; return; }
  const up = liq.slice().sort((a, b) => b.c - a.c).slice(0, 5), dn = liq.slice().sort((a, b) => a.c - b.c).slice(0, 5);
  const li = x => `<li data-s="${esc(x.s)}">${rowLogo(x, 'xs')}<b>${esc(x.s)}</b><span class="num">${fmtPx(x.p)}</span><em class="chg ${x.c >= 0 ? 'up' : 'down'}">${fmtPct(x.c)}</em></li>`;
  box.innerHTML = `<div><h4>En çok yükselen</h4><ul>${up.map(li).join('')}</ul></div><div><h4>En çok düşen</h4><ul>${dn.map(li).join('')}</ul></div>`;
  const t = mkt.bist?.t; $('#qBistUpd').textContent = t ? 'Son güncelleme ' + new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) + (fon ? ' · işlem hacmi en yüksek 60 fon arasından' : ' · işlem hacmi en yüksek 150 hisse arasından') : '';
}
document.addEventListener('pvx:bist', () => { renderSideTop(); renderBistMovers(); });
document.addEventListener('pvx:live', () => { renderSideTop(); renderHeroPills(); });
for (const [id, sym] of [['#qSPX', 'FOREXCOM:SPXUSD'], ['#qETH', 'BINANCE:ETHUSDT']]) {
  $(id).addEventListener('click', () => openChart(sym));
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') openChart(sym); });
}
tv('tvSpx', 'single-quote', { symbol: 'FOREXCOM:SPXUSD', width: '100%', isTransparent: true });
tv('tvEth', 'single-quote', { symbol: 'BINANCE:ETHUSDT', width: '100%', isTransparent: true });
tv('tvEHeat', 'etf-heatmap', { dataSource: 'AllUSEtf', blockSize: 'aum', blockColor: 'change', grouping: 'asset_class', hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, width: '100%', height: '100%' });
tv('tvCHeat', 'crypto-coins-heatmap', { dataSource: 'Crypto', blockSize: 'market_cap_calc', blockColor: 'change', hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, width: '100%', height: '100%' });

setInterval(() => { if (document.visibilityState === 'visible') { renderSideTop(); renderBistMovers(); } }, 30000);

/* ======================= ALANLAR 2: haberler, metinler, BIST ısı haritası, BIST karşılaştırma ======================= */
const NEWS_CFG = {
  bist: ['Türkiye ve Borsa İstanbul gündemi', { feedMode: 'all_symbols' }],
  us: ['ABD borsası haberleri', { feedMode: 'market', market: 'stock' }],
  etf: ['ABD borsası ve ETF haberleri', { feedMode: 'market', market: 'stock' }],
  fon: ['Türkiye ve piyasa gündemi', { feedMode: 'all_symbols' }],
  kripto: ['Kripto ve Bitcoin haberleri', { feedMode: 'market', market: 'crypto' }],
  forex: ['Döviz ve forex haberleri', { feedMode: 'market', market: 'forex' }]
};
const AREA_TXT = {
  piy: {
    bist: 'Borsa İstanbul endeksleri, döviz ve altın mum grafikleriyle. Yanda en çok işlem gören hisseler, altta sektörlere göre ısı haritası.',
    us: 'ABD endeksleri TradingView verisiyle. Yanda en çok işlem gören ABD hisseleri, altta Nasdaq 100 ısı haritası.',
    kripto: 'Kripto fiyatları Binance’ten saniyelik gelir. Yanda piyasa değerine göre ilk 10 coin, altta kripto ısı haritası.',
    etf: 'ETF grafikleri TradingView verisiyle. Yanda en çok işlem gören ETF’ler, altta ETF ısı haritası.',
    fon: 'Fonların yönünü belirleyen dolar, euro ve gram altın mum grafikleri. Yanda en çok işlem gören borsa yatırım fonları.',
    forex: 'Başlıca döviz pariteleri, altın ve dolar endeksi TradingView grafiğiyle: çizim araçları, göstergeler ve karşılaştırma üst ve sol araç çubuklarında.'
  },
  bv: {
    bist: 'Borsa İstanbul hisseleri, endeksleri ve borsa yatırım fonları: fiyat, değişim, işlem hacmi, piyasa değeri, getiriler, F/K, PD/DD ve diğer temel göstergeler.',
    us: 'ABD hisseleri: fiyat, değişim, işlem hacmi, piyasa değeri, getiriler, F/K ve diğer temel göstergeler.',
    etf: 'ABD’de işlem gören ETF’ler: fiyat, değişim, işlem hacmi, fon büyüklüğü, gider oranı, para girişleri ve getiriler. Satıra tıklayın, ETF’in içindeki şirketler açılsın.',
    kripto: 'Kripto paralar: canlı fiyat, 24 saatlik değişim, işlem hacmi, piyasa değeri ve 7 gün, 30 gün, 1 yıllık getiriler. Satıra tıklayın, grafiği açılsın.',
    fon: 'Borsa İstanbul’da işlem gören borsa yatırım fonları (BYF): fiyat, değişim, işlem hacmi, fon büyüklüğü, gider oranı ve getiriler. Banka fonları (TEFAS) için tablodaki kutuyu kullanın.'
  }
};
let newsArea = '';
let fxOn = false;
function fxWidgets() {
  if (fxOn) return; fxOn = true;
  tv('tvFxCross', 'forex-cross-rates', { width: '100%', height: '100%', currencies: ['EUR', 'USD', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY', 'TRY', 'SEK', 'NOK', 'ZAR', 'MXN'], isTransparent: true, colorTheme: THM(), locale: 'tr' });
  tv('tvFxHeat', 'forex-heat-map', { width: '100%', height: '100%', currencies: ['EUR', 'USD', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY', 'TRY', 'SEK', 'NOK', 'ZAR', 'MXN', 'PLN', 'HUF', 'SGD', 'HKD', 'INR', 'KRW'], isTransparent: true, colorTheme: THM(), locale: 'tr' });
  tv('tvFxQuotes', 'market-quotes', { width: '100%', height: '100%', isTransparent: true, colorTheme: THM(), locale: 'tr', showSymbolLogo: true, symbolsGroups: [
    { name: "Başlıca pariteler", symbols: [["FX:EURUSD", "EUR/USD"], ["FX:GBPUSD", "GBP/USD"], ["FX:USDJPY", "USD/JPY"], ["FX:USDCHF", "USD/CHF"], ["FX:AUDUSD", "AUD/USD"], ["FX:USDCAD", "USD/CAD"], ["FX:NZDUSD", "NZD/USD"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Türk lirası", symbols: [["FX_IDC:USDTRY", "USD/TRY"], ["FX_IDC:EURTRY", "EUR/TRY"], ["FX_IDC:GBPTRY", "GBP/TRY"], ["FX_IDC:CHFTRY", "CHF/TRY"], ["FX_IDC:JPYTRY", "JPY/TRY"], ["FX_IDC:AUDTRY", "AUD/TRY"], ["FX_IDC:CADTRY", "CAD/TRY"], ["FX_IDC:CNYTRY", "CNY/TRY"], ["FX_IDC:AEDTRY", "AED/TRY"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Çapraz pariteler", symbols: [["FX:EURGBP", "EUR/GBP"], ["FX:EURJPY", "EUR/JPY"], ["FX:GBPJPY", "GBP/JPY"], ["FX:EURCHF", "EUR/CHF"], ["FX:AUDJPY", "AUD/JPY"], ["FX:EURAUD", "EUR/AUD"], ["FX:EURCAD", "EUR/CAD"], ["FX:GBPCHF", "GBP/CHF"], ["FX:CADJPY", "CAD/JPY"], ["FX:CHFJPY", "CHF/JPY"], ["FX:GBPAUD", "GBP/AUD"], ["FX:AUDNZD", "AUD/NZD"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Gelişen ülke kurları", symbols: [["FX:USDCNH", "USD/CNH"], ["FX:USDMXN", "USD/MXN"], ["FX:USDZAR", "USD/ZAR"], ["FX_IDC:USDINR", "USD/INR"], ["FX_IDC:USDBRL", "USD/BRL"], ["FX_IDC:USDRUB", "USD/RUB"], ["FX:USDPLN", "USD/PLN"], ["FX:USDHUF", "USD/HUF"], ["FX:USDSEK", "USD/SEK"], ["FX:USDNOK", "USD/NOK"], ["FX_IDC:USDSGD", "USD/SGD"], ["FX:USDHKD", "USD/HKD"], ["FX_IDC:USDKRW", "USD/KRW"], ["FX_IDC:USDSAR", "USD/SAR"], ["FX_IDC:USDAED", "USD/AED"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Emtia", symbols: [["FX_IDC:XAUTRYG", "Gram altın"], ["OANDA:XAUUSD", "XAU/USD"], ["OANDA:XAGUSD", "XAG/USD"], ["OANDA:XPTUSD", "XPT/USD"], ["OANDA:XPDUSD", "XPD/USD"], ["OANDA:XCUUSD", "Bakır"], ["OANDA:BCOUSD", "Brent"], ["OANDA:WTICOUSD", "WTI"], ["OANDA:NATGASUSD", "Doğalgaz"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Endeksler", symbols: [["CAPITALCOM:DXY", "DXY"], ["FOREXCOM:SPXUSD", "S&P 500"], ["FOREXCOM:NSXUSD", "Nasdaq 100"], ["OANDA:US30USD", "Dow Jones"], ["OANDA:DE30EUR", "DAX"], ["OANDA:UK100GBP", "FTSE 100"], ["OANDA:FR40EUR", "CAC 40"], ["OANDA:EU50EUR", "Euro Stoxx 50"], ["OANDA:JP225USD", "Nikkei 225"], ["OANDA:HK33HKD", "Hang Seng"], ["OANDA:CN50USD", "China A50"]].map(([name, displayName]) => ({ name, displayName })) },
    { name: "Kripto", symbols: [["BINANCE:BTCUSDT", "BTC"], ["BINANCE:ETHUSDT", "ETH"], ["BINANCE:SOLUSDT", "SOL"], ["BINANCE:XRPUSDT", "XRP"]].map(([name, displayName]) => ({ name, displayName })) }
  ] });
}
function areaExtra(a) {
  if (newsArea !== a) {
    newsArea = a;
    $('#newsTtl').textContent = NEWS_CFG[a][0]; if (nws) nws.n = 15; renderNews();
  }
  $('#piyLead').textContent = AREA_TXT.piy[a];
  if (AREA_TXT.bv[a]) $('#bvLead').textContent = AREA_TXT.bv[a];
  usReady.then(() => {
    const want = { kripto: 'C', us: 'H', etf: 'E' }[document.body.dataset.area];
    if (want && cmp.k !== want) cmpSetKind(want);
  });
  if (a !== 'kripto') document.title = 'Sinanla Finans — Borsa İstanbul, Fon, ETF, ABD Borsası ve Kripto';
  renderMovers(); renderTapeBist(); renderBistHeat(); bcmpRender();
}
// menüdeki "Emtia & döviz": alanı değiştirmeden ana grafikte açar
document.addEventListener('click', e => {
  const l = e.target.closest('a[data-chart]'); if (!l) return;
  e.preventDefault();
  chart(l.dataset.chart);
  $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.s === l.dataset.chart));
  setHome(false); const el = $('#piyasalar'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
// menüdeki "Piyasalar" listesi: alanı değiştirip başa döner
document.addEventListener('click', e => {
  const l = e.target.closest('a[data-go]'); if (!l) return;
  e.preventDefault(); document.body.dataset.home = ''; setArea(l.dataset.go); setHome(false); scrollTo({ top: 0, behavior: 'smooth' });
});

/* ---- BIST ısı haritası: sektörlere göre, kutu büyüklüğü piyasa değeri ya da işlem hacmi, renk günlük değişim ---- */
function squarify(items, x, y, w, h) {
  const out = [], total = items.reduce((s, i) => s + i.v, 0); if (!total || w <= 0 || h <= 0) return out;
  const sc = w * h / total; let rest = items.map(i => Object.assign({}, i, { a: i.v * sc }));
  while (rest.length) {
    const sh = Math.min(w, h);
    const worst = r => { const s = r.reduce((q, b) => q + b.a, 0); let mx = 0, mn = Infinity; for (const b of r) { if (b.a > mx) mx = b.a; if (b.a < mn) mn = b.a; } return Math.max(sh * sh * mx / (s * s), s * s / (sh * sh * mn)); };
    const row = [rest[0]]; let i = 1;
    while (i < rest.length && worst(row.concat(rest[i])) <= worst(row)) row.push(rest[i++]);
    const s = row.reduce((q, b) => q + b.a, 0), th = s / sh; let off = 0;
    for (const r of row) { const len = r.a / th; out.push(Object.assign(r, w >= h ? { x, y: y + off, w: th, h: len } : { x: x + off, y, w: len, h: th })); off += len; }
    if (w >= h) { x += th; w -= th; } else { y += th; h -= th; }
    rest = rest.slice(i);
  }
  return out;
}
const hmCol = c => {
  const k = Math.min(1, Math.abs(c) / 5) ** 0.8, n = [74, 80, 94], t = c >= 0 ? [15, 138, 95] : [200, 36, 63];
  return `rgb(${n.map((v, i) => Math.round(v + (t[i] - v) * k)).join(',')})`;
};
let hmBy = 'cap', hmW = 0;
function renderBistHeat() {
  const box = $('#bistHeat'); if (!box || document.body.dataset.area !== 'bist') return;
  const val = x => hmBy === 'cap' ? x.cap : x.tv;
  const st = mkt.brows.filter(x => x.t === 'H' && x.c != null && val(x) > 0).sort((a, b) => val(b) - val(a)).slice(0, 100);
  if (!st.length) { box.innerHTML = '<p class="note">Veriler yükleniyor…</p>'; return; }
  const W = box.clientWidth || 900, H = Math.round(Math.max(380, Math.min(640, W * (W < 600 ? 1.25 : 0.56))));
  hmW = W; box.style.height = H + 'px';
  const g = new Map(); for (const x of st) { const k = secTr(x) || 'Diğer'; if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  const secs = squarify([...g].map(([n, l]) => ({ n, l, v: l.reduce((s, x) => s + val(x), 0) })).sort((a, b) => b.v - a.v), 0, 0, W, H);
  const P = (v, t) => (v / t * 100).toFixed(3) + '%';
  let html = '';
  for (const s of secs) {
    const lab = s.w > 70 && s.h > 46, top = lab ? 17 : 0;
    html += `<div class="hm-sec" style="left:${P(s.x, W)};top:${P(s.y, H)};width:${P(s.w, W)};height:${P(s.h, H)}">${lab ? `<span class="hm-sl">${esc(s.n)}</span>` : ''}</div>`;
    for (const r of squarify(s.l.map(x => ({ x0: x, v: val(x) })), s.x + 1, s.y + top + 1, s.w - 2, s.h - top - 2)) {
      const x = r.x0, fs = Math.max(9, Math.min(22, Math.min(r.w / 4.2, r.h / 2.6)));
      const tip = `${x.s} · ${cleanCo(x.n)}\nGünlük değişim: ${fmtPct(x.c)}\n${hmBy === 'cap' ? 'Piyasa değeri' : 'İşlem değeri'}: ${fmtMet(hmBy, bvVal(x, hmBy), x).replace(/<[^>]+>/g, '')}`;
      html += `<button type="button" class="hm-t" data-s="${esc(x.s)}" title="${esc(tip)}" style="left:${P(r.x, W)};top:${P(r.y, H)};width:${P(r.w, W)};height:${P(r.h, H)};background:${hmCol(x.c)};font-size:${fs.toFixed(1)}px">${r.w > 30 && r.h > 18 ? `<b>${esc(x.s)}</b>${r.h > 34 && r.w > 40 ? `<small>${fmtPct(x.c)}</small>` : ''}` : ''}</button>`;
    }
  }
  box.innerHTML = html;
}
$('#bistHeat').addEventListener('click', e => { const b = e.target.closest('.hm-t'); if (b) openBist(b.dataset.s); });
$('#hmBy').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; hmBy = b.dataset.b; $$('#hmBy button').forEach(x => x.classList.toggle('on', x === b)); renderBistHeat(); });
if (window.ResizeObserver) { let t = 0; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (Math.abs(($('#bistHeat').clientWidth || 0) - hmW) > 20) renderBistHeat(); }, 200); }).observe($('#bistHeat')); }

/* ---- BIST karşılaştırma: 2-5 hisse, fon ya da endeks; getiri grafiği ve temel göstergeler yan yana ---- */
const bcmp = { sels: { bist: store.get('pvx.bcmp', ['THYAO', 'ASELS', 'GARAN']), fon: store.get('pvx.bcmpf', ['GLDTR', 'GMSTR', 'USDTR']) }, key: '', list: '', fund: false };
const bcmpA = () => document.body.dataset.area === 'fon' ? 'fon' : 'bist';
const bcmpSave = () => store.set(bcmpA() === 'fon' ? 'pvx.bcmpf' : 'pvx.bcmp', bcmp.sels[bcmpA()]);
function bcmpRender() {
  const ar = document.body.dataset.area; if ((ar !== 'bist' && ar !== 'fon') || !mkt.brows.length) return;
  const fon = ar === 'fon';
  if (!bcmp.fund) { bcmp.fund = true; loadFund('bist').then(bcmpRender); }
  if (bcmp.list !== ar) {
    bcmp.list = ar;
    $('#bcmpTtl').textContent = fon ? 'Fon Karşılaştır' : 'Hisse Karşılaştır';
    $('#bcmpLead').textContent = fon ? '2 ile 5 arasında borsa yatırım fonu seçin: getirileri, fon büyüklüğü ve gider oranları yan yana.' : '2 ile 5 arasında Borsa İstanbul hissesi ya da endeksi seçin: getirileri aynı grafikte, F/K, PD/DD ve diğer göstergeleri yan yana görün.';
    $('#bcmpIn').placeholder = fon ? 'Fon ekle: GLDTR, GMSTR, USDTR…' : 'Hisse ekle: THYAO, ASELS, XU100…';
    $('#bcmpList').innerHTML = mkt.brows.filter(x => fon ? x.t === 'E' : x.t !== 'E').sort((a, b) => (b.tv || 0) - (a.tv || 0)).slice(0, 700).map(x => `<option value="${esc(x.s)}">${esc(cleanCo(x.n))}</option>`).join('');
  }
  const rows = bcmp.sels[ar].map(s => mkt.brows.find(x => x.s === s)).filter(Boolean);
  $('#bcmpSel').innerHTML = rows.map(x => `<span class="chip-x">${esc(x.s)}<button type="button" data-x="${esc(x.s)}" aria-label="${esc(x.s)} çıkar">×</button></span>`).join('') +
    (rows.length < 2 ? '<span class="note">Karşılaştırmak için en az 2 sembol ekleyin.</span>' : '');
  const key = rows.map(x => x.s).join(',');
  if (key !== bcmp.key) { bcmp.key = key; if (rows.length) bcShow('bcmpChart', rows[0].s, { cmp: rows.slice(1).map(x => x.s), list: [] }); else { $('#bcmpChart')._bc = null; $('#bcmpChart').innerHTML = ''; } }
  const met = k => x => { const v = bvVal(x, k); return v == null ? '<span class="mute">—</span>' : fmtMet(k, v, x); };
  const M = [['Fiyat', x => fmtPx(x.p) + (x.sub === 'X' ? '' : ' ₺')], ['Günlük', x => pctSpan(x.c)],
    ['1 ay', x => pctSpan(rowPer(x, '1A'))], ['6 ay', x => pctSpan(rowPer(x, '6A'))], ['1 yıl', x => pctSpan(rowPer(x, '1Y'))], ['5 yıl', x => pctSpan(rowPer(x, '5Y'))],
    ...(fon ? [['Fon büyüklüğü', met('aum')], ['Gider oranı', met('er')], ['Para girişi (1 ay)', met('f1m')], ['Para girişi (1 yıl)', met('f1y')]]
      : [['Piyasa değeri', met('cap')], ['F/K', met('pe')], ['PD/DD', met('pb')], ['FD/FAVÖK', met('evebitda')], ['Özkaynak kârlılığı', met('roe')], ['Temettü verimi', met('dy')]]),
    ['İşlem değeri', met('tv')], ['Sektör', x => esc(x.sec ? secTr(x) : x.sub === 'X' ? 'Endeks' : x.t === 'E' ? 'Borsa yatırım fonu' : '—')]];
  $('#bcmpTable').innerHTML = rows.length ? `<thead><tr><th></th>${rows.map(x => `<th class="r"><span class="cmp-th">${rowLogo(x)}${esc(x.s)}</span></th>`).join('')}</tr></thead><tbody>${M.map(([k, f]) => `<tr><th scope="row">${esc(k)}</th>${rows.map(x => `<td class="num">${f(x)}</td>`).join('')}</tr>`).join('')}</tbody>` : '';
}
function cmpX(x, add) {
  if (x === 'bist') { document.body.dataset.cmpx = 'bist'; $('#bist-karsilastir').scrollIntoView({ block: 'start' }); return; }
  document.body.dataset.cmpx = 'us';
  usReady.then(() => { if (cmp.k !== x) cmpSetKind(x); if (add) cmpAdd(add); });
  $('#karsilastir').scrollIntoView({ block: 'start' });
}
$('#bcmpMk').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b && b.dataset.x !== 'bist') cmpX(b.dataset.x); });
$('#cmpMk').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) cmpX('bist'); });
$('#bcmpForm').addEventListener('submit', e => {
  e.preventDefault();
  const msg = $('#bcmpMsg'); msg.textContent = '';
  const sel = bcmp.sels[bcmpA()];
  for (const s of $('#bcmpIn').value.toUpperCase().split(/[\s,;]+/).filter(Boolean)) {
    if (!mkt.brows.some(x => x.s === s)) {
      // ABD hissesi ya da ETF'i: ABD karşılaştırmasına geçip ekle
      const u = us.bySym && us.bySym.get(s);
      if (u && (u[3] === 'H' || u[3] === 'E')) { $('#bcmpIn').value = ''; cmpX(u[3], s); return; }
      msg.textContent = `${s} Borsa İstanbul listesinde bulunamadı.`; continue;
    }
    if (sel.includes(s)) { msg.textContent = `${s} zaten listede.`; continue; }
    if (sel.length >= 5) { msg.textContent = 'En fazla 5 sembol karşılaştırılabilir. Önce birini çıkarın.'; break; }
    sel.push(s);
  }
  $('#bcmpIn').value = ''; bcmpSave(); bcmpRender();
});
$('#bcmpSel').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; const a = bcmpA(); bcmp.sels[a] = bcmp.sels[a].filter(s => s !== b.dataset.x); bcmpSave(); bcmpRender(); });
/* ---- sade ana sayfa: ikinci plandaki bölümler kapalı durur, "Araçlar" kartlarından ya da menüden açılır ---- */
// --- getiri yarışı: seçilen yatırımlar aynı tutarla başlasaydı; animasyonlu çizgi ve video indirme
const YR_COL = ['#76b900', '#ee4d2d', '#2962ff', '#f59e0b', '#9333ea', '#0d9488'];
const YR_CR = [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['BNB', 'BNB'], ['XRP', 'XRP'], ['DOGE', 'Dogecoin'], ['ADA', 'Cardano'], ['AVAX', 'Avalanche']];
// hızlı ekleme: [ad, anahtar, yedek anahtar (geçmiş verisi yoksa)]
const YR_Q = [
  ['Borsa İstanbul', [['BIST 100', 'XU100'], ['BIST 30', 'XU030'], ['BIST 50', 'XU050'], ['BIST Tüm', 'XUTUM'], ['BIST Banka', 'XBANK'], ['Katılım 100', 'XK100'], ['Sürdürülebilirlik', 'XUSRD']]],
  ['Dünya endeksleri', [['S&P 500', 'W:FOREXCOM_SPXUSD'], ['Nasdaq 100', 'W:FOREXCOM_NSXUSD'], ['Dow Jones', 'W:FOREXCOM_DJI'], ['Russell 2000', 'W:FOREXCOM_US2000'], ['DAX', 'W:XETR_DAX'], ['FTSE 100', 'W:OANDA_UK100GBP'], ['CAC 40', 'W:EURONEXT_PX1'], ['Euro Stoxx 50', 'W:OANDA_EU50EUR'], ['Nikkei 225', 'W:OANDA_JP225USD'], ['Hang Seng', 'W:OANDA_HK33HKD'], ['Şanghay', 'W:SSE_000001'], ['Sensex', 'W:BSE_SENSEX']]],
  ['Kripto', [['Bitcoin', 'W:BITSTAMP_BTCUSD', 'C:BTC'], ['Ethereum', 'W:BITSTAMP_ETHUSD', 'C:ETH'], ['Solana', 'C:SOL'], ['BNB', 'C:BNB'], ['XRP', 'C:XRP']]],
  ['ETF\'ler', [['SPY (S&P 500)', 'W:SPY'], ['QQQ (Nasdaq 100)', 'W:QQQ'], ['VOO', 'W:VOO'], ['VTI (tüm ABD)', 'W:VTI'], ['SCHD (temettü)', 'W:SCHD'], ['GLD (altın)', 'W:GLD'], ['TLT (tahvil)', 'W:TLT'], ['ARKK', 'W:ARKK'], ['SMH (yarı iletken)', 'W:SMH'], ['VEA (gelişmiş)', 'W:VEA']]],
  ['Bitcoin ETF\'leri', [['IBIT', 'W:IBIT'], ['FBTC', 'W:FBTC'], ['GBTC', 'W:GBTC'], ['ARKB', 'W:ARKB'], ['BITB', 'W:BITB'], ['HODL', 'W:HODL'], ['BRRR', 'W:BRRR'], ['BTCO', 'W:BTCO'], ['EZBC', 'W:EZBC'], ['BTCW', 'W:BTCW'], ['DEFI', 'W:DEFI']]],
  ['Emtia ve döviz', [['Altın (ons)', 'W:OANDA_XAUUSD'], ['Gümüş', 'W:OANDA_XAGUSD'], ['Brent petrol', 'W:OANDA_BCOUSD'], ['Dolar/TL', 'W:FX_USDTRY'], ['Euro/TL', 'W:FX_EURTRY']]]
];
const yr = { sel: store.get('pvx.yrSel', null) || ['XU100', 'W:AAPL'], nm: {}, map: null, raf: 0, rec: null };
async function yrOpts() {
  let nb = 0; try { nb = (mkt.brows || []).length; } catch (e) { nb = 0; }
  const nf = typeof tf !== 'undefined' && tf && tf.j ? tf.j.f.length : 0;
  if (yr.map && yr.mapN === nb && yr.mapW && yr.mapF === nf) return yr.map;
  const M = {}, add = (code, key, name) => { if (!code || M[code.toLocaleUpperCase('tr')]) return; M[code.toLocaleUpperCase('tr')] = key; if (!yr.nm[key]) yr.nm[key] = name || code; };
  add('XU100', 'XU100', 'BIST 100'); add('XU030', 'XU030', 'BIST 30');
  try { (mkt.brows || []).filter(x => x.t === 'H').forEach(x => add(x.s, x.s, x.s)); } catch (e) { /* liste yoksa geç */ }
  // borsa yatırım fonları (BYF) ve TEFAS fonları
  try { (mkt.brows || []).filter(x => x.t === 'E').forEach(x => add(x.s, x.s, x.s + ' (BYF)')); } catch (e) { /* liste yoksa geç */ }
  if (nf) tf.j.f.forEach(r => add(r[0], 'FON:' + r[0], r[0] + ' · ' + String(r[1]).replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, '').slice(0, 40)));
  YR_CR.forEach(([c, n]) => add(c, 'C:' + c, n));
  const wl = await whList();
  YR_Q.forEach(g => g[1].forEach(([n, k, alt]) => { const kk = alt && !(wl && Object.values(wl.m).includes(k.slice(2))) ? alt : k; yr.nm[kk] = n; add(n, kk, n); if (alt && kk === k) { M[alt.slice(2)] = k; M[alt.slice(2) + 'USD'] = k; M[alt.slice(2) + 'USDT'] = k; } }));
  yr.sel = [...new Set(yr.sel.map(k => { const c = /^C:(BTC|ETH)$/.exec(k); return c && M[c[1]] ? M[c[1]] : k; }))];
  if (wl) {
    Object.keys(wl.m).forEach(tv => { const k = 'W:' + wl.m[tv], n = gwName(tv); add(n, k, n); });
    (wl.u || []).forEach(t => add(t, 'W:' + t, t));
  }
  yr.map = M; yr.mapN = nb; yr.mapW = !!wl; yr.mapF = nf;
  $('#yrL').innerHTML = Object.keys(M).slice(0, 4000).map(c => `<option value="${esc(c)}">${esc(yr.nm[M[c]] !== c ? yr.nm[M[c]] : '')}</option>`).join('');
  return M;
}
const yrName = k => yr.nm[k] || k.replace(/^[WC]:/, '').replace(/^FX_/, '');
function yrQOn() { $$('#yrQk [data-yq]').forEach(b => b.classList.toggle('on', yr.sel.includes(b.dataset.yq) || yr.sel.includes(b.dataset.ya))); }
function yrQRender() {
  const el = $('#yrQk'); if (!el) return;
  // fonlar: borsa fonları ve büyüklüğe göre en büyük TEFAS fonları (liste yüklendiyse)
  const fg = [];
  try { ['GLDTR', 'USDTR', 'ZGOLD', 'GMSTR'].forEach(c => { if ((mkt.brows || []).some(x => x.s === c)) { fg.push([c + ' (BYF)', c]); yr.nm[c] = c + ' (BYF)'; } }); } catch (e) { /* yok */ }
  if (typeof tf !== 'undefined' && tf && tf.j) { const S = tf.sum || {}; tf.j.f.filter(r => r[6] !== 'E' && !r[5] && S[r[0]]).sort((a, b) => (S[b[0]][1] || 0) - (S[a[0]][1] || 0)).slice(0, 8).forEach(r => { fg.push([r[0], 'FON:' + r[0]]); yr.nm['FON:' + r[0]] = r[0]; }); }
  const Q = fg.length ? YR_Q.concat([['Fonlar', fg]]) : YR_Q;
  el.innerHTML = Q.map(g => `<div><b>${g[0]}</b>${g[1].map(([n, k, alt]) => `<button type="button" data-yq="${k}" data-ya="${alt || ''}">${esc(n)}</button>`).join('')}</div>`).join('');
}
function yrSelRender() {
  store.set('pvx.yrSel', yr.sel); clearTimeout(yr.selT); if (yr.ready) yr.selT = setTimeout(() => { if (!yr.rec) yrPlay(false); }, 400);
  setTimeout(yrQOn, 0);
  $('#yrSel').innerHTML = yr.sel.map((k, i) => `<span style="--c:${YR_COL[i % YR_COL.length]}"><i></i>${esc(yrName(k))}<button type="button" data-yx="${i}" aria-label="${esc(yrName(k))} kaldır">×</button></span>`).join('');
}
async function yrSeries() {
  const per = +$('#yrPer').value, now = Date.now() / 1000, from = per ? now - per * 365.25 * 86400 : 0;
  const S = [];
  for (const k of yr.sel) {
    let b = null; try { b = await lwBars(k, 'G'); } catch (e) { b = null; }
    if (!b || !b.length) { S.push({ k, err: 1 }); continue; }
    S.push({ k, t: b.map(x => x.time), c: b.map(x => x.close) });
  }
  const cur = $('#yrCur').value, isTL = k => !/^[WC]:/.test(k) || k === 'W:FX_USDTRY';
  if (cur !== 'own' && S.some(x => !x.err && (cur === 'usd' ? isTL(x.k) : !isTL(x.k)))) {
    let fx = null; try { fx = await lwBars('W:FX_USDTRY', 'G'); } catch (e) { fx = null; }
    if (fx && fx.length) { const ft = fx.map(x => x.time), fc = fx.map(x => x.close);
      S.forEach(x => { if (x.err || (cur === 'usd' ? !isTL(x.k) : isTL(x.k))) return; let j = 0; const t2 = [], c2 = [];
        x.t.forEach((t, i) => { while (j + 1 < ft.length && ft[j + 1] <= t + 43200) j++; if (ft[j] > t + 43200) return; t2.push(t); c2.push(cur === 'usd' ? x.c[i] / fc[j] : x.c[i] * fc[j]); }); x.t = t2; x.c = c2; }); }
  }
  const ok = S.filter(x => !x.err && x.t.length); if (!ok.length) return { S, T: [] };
  const t0 = Math.max(from, ...ok.map(x => x.t[0])), set = new Set();
  ok.forEach(x => x.t.forEach(t => { if (t >= t0) set.add(Math.floor(t / 86400)); }));
  const T = [...set].sort((a, b) => a - b).map(d => d * 86400);
  ok.forEach(x => { let j = 0, base = null; x.v = T.map(t => { while (j + 1 < x.t.length && x.t[j + 1] <= t + 43200) j++; const c = x.t[j] <= t + 43200 ? x.c[j] : null; if (c != null && base == null) base = c; return c == null || !base ? null : c / base; }); });
  return { S, T };
}
function yrDraw(cv, D, p, amt) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, dk = THM() === 'dark', ink = dk ? '#e6e8ee' : '#131722', mute = dk ? '#8b93a7' : '#6b7280';
  g.fillStyle = dk ? '#0f1115' : '#ffffff'; g.fillRect(0, 0, W, H);
  const ok = D.S.filter(x => !x.err && x.v), N = D.T.length; if (!N) return; const cs = D.cur === 'usd' ? '$' : D.cur === 'try' ? '₺' : '';
  const idx = Math.max(1, Math.min(N - 1, Math.floor(p * (N - 1))));
  // başlık
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '800 64px Inter, system-ui, sans-serif';
  const parts = []; ok.forEach((x, i) => { if (i) parts.push(['vs', mute, '600 44px Inter, system-ui, sans-serif']); parts.push([yrName(x.k), YR_COL[D.S.indexOf(x) % YR_COL.length], '800 64px Inter, system-ui, sans-serif']); });
  let tw = 0; parts.forEach(q => { g.font = q[2]; q.w = g.measureText(q[0]).width + 24; tw += q.w; });
  let sc = Math.min(1, (W - 80) / tw), x0 = (W - tw * sc) / 2;
  parts.forEach(q => { g.font = q[2].replace(/(\d+)px/, (m, n) => Math.round(n * sc) + 'px'); g.fillStyle = q[1]; g.textAlign = 'left'; g.fillText(q[0], x0 + 12 * sc, 120); x0 += q.w * sc; });
  g.textAlign = 'center'; g.fillStyle = mute; g.font = '500 34px Inter, system-ui, sans-serif';
  g.fillText(`${cs}${fmtN(amt, 0)} ile başlasaydınız · fiyat getirisi${D.cur === 'usd' ? ' · dolar bazında' : D.cur === 'try' ? ' · TL bazında' : ''}`, W / 2, 178);
  // alan
  const L = 150, R = W - 250, Tp = 260, B = H - 150;
  let mx = 0; ok.forEach(x => { for (let i = 0; i <= idx; i++) if (x.v[i] != null && x.v[i] > mx) mx = x.v[i]; });
  mx = Math.max(1.2, mx * 1.12) * amt;
  const X = i => L + (R - L) * i / Math.max(1, idx), Y = v => B - (B - Tp) * v / mx;
  const step = (() => { const r = mx / 4, e = Math.pow(10, Math.floor(Math.log10(r))), f = r / e; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e; })();
  g.strokeStyle = dk ? '#2a2f3a' : '#eef0f3'; g.lineWidth = 2; g.fillStyle = mute; g.font = '600 28px Inter, system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let v = 0; v <= mx; v += step) { const y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke(); g.fillText(cs + (v >= 1e6 ? fmtNum(v) : fmtN(v, 0)), L - 14, y); }
  g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(L, Tp - 20); g.lineTo(L, B); g.lineTo(R + 10, B); g.stroke();
  // yıllar
  g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = ink; g.font = '600 30px Inter, system-ui, sans-serif';
  const shortP = (D.T[N - 1] - D.T[0]) < 2.2 * 365 * 86400, MO = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  let ly = null, lx = -1e9; for (let i = 0; i <= idx; i++) { const dd = new Date(D.T[i] * 1000), y = shortP ? dd.getUTCFullYear() * 12 + dd.getUTCMonth() : dd.getUTCFullYear(); if (ly !== null && y !== ly && X(i) - lx > 120 && (!shortP || dd.getUTCMonth() % 3 === 0)) { g.fillText(shortP ? MO[dd.getUTCMonth()] + ' ' + String(dd.getUTCFullYear()).slice(2) : String(y), X(i), B + 16); g.fillRect(X(i) - 2, B, 4, 12); lx = X(i); } ly = y; }
  // çizgiler
  const ends = [];
  ok.forEach(x => { const col = YR_COL[D.S.indexOf(x) % YR_COL.length]; g.strokeStyle = col; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); let st = false, last = null;
    for (let i = 0; i <= idx; i++) { const v = x.v[i]; if (v == null) continue; const px = X(i), py = Y(v * amt); if (!st) { g.moveTo(px, py); st = true; } else g.lineTo(px, py); last = [px, py, v]; }
    g.stroke(); if (last) ends.push({ col, x: last[0], y: last[1], v: last[2], n: yrName(x.k) }); });
  // uç etiketleri (çakışmayı önle)
  ends.sort((a, b) => a.y - b.y); if (ends[0]) ends[0].ly = ends[0].y; for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].ly < 118) ends[i].ly = ends[i - 1].ly + 118; else ends[i].ly = ends[i].y; if (ends[0]) ends[0].ly = ends[0].ly == null ? ends[0].y : ends[0].ly;
  if (ends.length) { const over = ends[ends.length - 1].ly - (H - 200); if (over > 0) ends.forEach(e => { e.ly -= over; }); if (ends[0].ly < Tp + 30) { const d = Tp + 30 - ends[0].ly; ends.forEach(e => { e.ly += d; }); } }
  ends.forEach(e => { if (e.ly == null) e.ly = e.y; g.fillStyle = e.col; g.beginPath(); g.arc(e.x, e.y, 11, 0, 7); g.fill();
    const tx = R + 26, pc = (e.v - 1) * 100; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = '800 30px Inter, system-ui, sans-serif'; g.fillText(e.n.slice(0, 12), tx, e.ly - 30);
    g.font = '800 40px Inter, system-ui, sans-serif'; g.fillText(cs + fmtN(e.v * amt, 0), tx, e.ly + 10);
    g.font = '700 28px Inter, system-ui, sans-serif'; g.fillStyle = pc >= 0 ? '#089981' : '#f23645'; g.fillText((pc >= 0 ? '+' : '') + fmtN(pc, 1) + '%', tx, e.ly + 44); });
  // tarih ve imza
  g.fillStyle = mute; g.font = '600 30px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const d = new Date(D.T[idx] * 1000); g.fillText(d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), L, H - 50);
  g.textAlign = 'right'; g.fillText('sinanlafinans.web.app', W - 40, H - 50);
}

// ---- Risk ve getiri paneli (getiri yarışındaki seçimle aynı veriler) ----
function yrkCv(id, w, h) { const cv = $(id); if (!cv) return null; const r = Math.min(2, window.devicePixelRatio || 1); cv.width = w * r; cv.height = h * r; const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); const dk = THM() === 'dark'; g.fillStyle = dk ? '#0f1115' : '#fff'; g.fillRect(0, 0, w, h); g.font = '12px Inter, system-ui, sans-serif'; return { g, w, h, ink: dk ? '#e6e8ee' : '#131722', mute: dk ? '#8b93a7' : '#6b7280', line: dk ? '#262a33' : '#eceef2' }; }
function yrkPct(x, d = 1) { return (x >= 0 ? '+' : '') + (x * 100).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%'; }
function yrkStats(x, T0, T1) {
  const t = [], c = []; x.t.forEach((tt, i) => { if (tt >= T0 - 43200 && tt <= T1 + 43200) { t.push(tt); c.push(x.c[i]); } });
  const r = []; for (let i = 1; i < c.length; i++) if (c[i - 1] > 0) r.push(c[i] / c[i - 1] - 1);
  if (r.length < 5) return null;
  const yrs = Math.max(1 / 365, (t[t.length - 1] - t[0]) / (365.25 * 86400)), ppy = r.length / yrs, m = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) * (b - m), 0) / (r.length - 1));
  let pk = c[0], mdd = 0, ddAt = t[0]; c.forEach((v, i) => { if (v > pk) pk = v; const d = v / pk - 1; if (d < mdd) { mdd = d; ddAt = t[i]; } });
  const tot = c[c.length - 1] / c[0] - 1, cagr = Math.pow(1 + tot, 1 / yrs) - 1, vol = sd * Math.sqrt(ppy);
  return { r, tot, cagr, vol, mdd, ddAt, best: Math.max(...r), worst: Math.min(...r), up: r.filter(v => v > 0).length / r.length, ratio: vol ? cagr / vol : 0, ppy };
}
function yrkRender(D) {
  const box = $('#yrRk'); if (!box) return;
  const ok = D.S.filter(x => !x.err && x.v); if (!ok.length || D.T.length < 5) { box.hidden = true; return; }
  box.hidden = false; const T0 = D.T[0], T1 = D.T[D.T.length - 1], col = x => YR_COL[D.S.indexOf(x) % YR_COL.length];
  ok.forEach(x => { x.st = yrkStats(x, T0, T1); });
  const okS = ok.filter(x => x.st);
  const dt = t => new Date(t * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
  const cls = v => v >= 0 ? 'up' : 'dn';
  $('#yrkTbl').innerHTML = `<thead><tr><th>Yatırım</th><th>Toplam getiri</th><th>Yıllık getiri</th><th>Yıllık oynaklık</th><th>En büyük düşüş</th><th>En iyi gün</th><th>En kötü gün</th><th>Yükselen gün</th><th>Getiri / risk</th></tr></thead><tbody>` +
    okS.map(x => { const s2 = x.st; return `<tr><td><i style="background:${col(x)}"></i>${esc(yrName(x.k))}</td><td class="${cls(s2.tot)}">${yrkPct(s2.tot)}</td><td class="${cls(s2.cagr)}">${yrkPct(s2.cagr)}</td><td>${yrkPct(s2.vol).replace('+', '')}</td><td class="dn" title="${dt(s2.ddAt)}">${yrkPct(s2.mdd)}</td><td class="up">${yrkPct(s2.best)}</td><td class="dn">${yrkPct(s2.worst)}</td><td>%${Math.round(s2.up * 100)}</td><td>${s2.ratio.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}</td></tr>`; }).join('') + '</tbody>';
  // düşüş (zirveden uzaklık)
  const W = Math.min(760, ($('#yrRk').clientWidth || 760) - 2);
  let c = yrkCv('#yrkDD', W, 230); if (c) { const { g, w, h } = c, L = 46, R = 10, Tp = 10, B = h - 24, N = D.T.length;
    const dd = ok.map(x => { let pk = 0; return x.v.map(v => { if (v == null) return null; if (v > pk) pk = v; return v / pk - 1; }); });
    const lo = Math.min(-0.05, ...dd.flat().filter(v => v != null)), X = i => L + (w - L - R) * i / (N - 1), Y = v => Tp + (B - Tp) * (v / lo);
    g.fillStyle = c.mute; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) { const v = lo * k / 4; g.strokeStyle = c.line; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(Math.round(v * 100) + '%', L - 6, Y(v)); }
    g.textAlign = 'center'; [0, Math.floor(N / 2), N - 1].forEach(i => g.fillText(dt(D.T[i]), Math.min(w - 50, Math.max(L + 40, X(i))), h - 10));
    dd.forEach((a, si) => { g.strokeStyle = col(ok[si]); g.lineWidth = 1.6; g.beginPath(); let st = 0; a.forEach((v, i) => { if (v == null) return; st++ ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); }); g.stroke(); }); }
  // seçili yatırım: dağılım ve Monte Carlo
  const sel = $('#yrkSym'), prev = sel.value; sel.innerHTML = okS.map(x => `<option value="${x.k}">${esc(yrName(x.k))}</option>`).join(''); if (okS.some(x => x.k === prev)) sel.value = prev;
  const one = okS.find(x => x.k === sel.value) || okS[0]; if (!one) return; const st1 = one.st, amt = Math.max(1, +$('#yrAmt').value || 1000), cs = D.cur === 'usd' ? '$' : D.cur === 'try' ? '₺' : '';
  c = yrkCv('#yrkHist', W, 210); if (c) { const { g, w, h } = c, L = 10, R = 10, B = h - 24, lim = Math.max(0.02, Math.min(0.15, Math.ceil(Math.max(...st1.r.map(Math.abs)) * 50) / 50)), nb = 40, bw = 2 * lim / nb, cnt = new Array(nb).fill(0);
    st1.r.forEach(v => { cnt[Math.max(0, Math.min(nb - 1, Math.floor((v + lim) / bw)))]++; }); const mx = Math.max(...cnt), X = v => L + (w - L - R) * (v + lim) / (2 * lim);
    cnt.forEach((n, i) => { const v0 = -lim + i * bw, x0 = X(v0) + 1, x1 = X(v0 + bw) - 1, y = B - (B - 14) * n / mx; g.fillStyle = v0 + bw / 2 >= 0 ? '#16a34a' : '#dc2626'; g.fillRect(x0, y, Math.max(1, x1 - x0), B - y); });
    g.fillStyle = c.mute; g.textAlign = 'center'; [-lim, -lim / 2, 0, lim / 2, lim].forEach(v => g.fillText(Math.round(v * 1000) / 10 + '%', Math.min(w - 20, Math.max(20, X(v))), h - 10));
    g.strokeStyle = c.ink; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(0), 8); g.lineTo(X(0), B); g.stroke(); g.setLineDash([]); }
  $('#yrkHistN').textContent = `${st1.r.length.toLocaleString('tr-TR')} işlem günü · günlerin %${Math.round(st1.up * 100)}'i artıda · en iyi ${yrkPct(st1.best)}, en kötü ${yrkPct(st1.worst)}`;
  c = yrkCv('#yrkMC', W, 240); if (c) { const { g, w, h } = c, L = 62, R = 64, Tp = 12, B = h - 24, n = Math.round(st1.ppy), P = 400, r = st1.r, paths = [];
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let p2 = 0; p2 < P; p2++) { const a = new Float64Array(n + 1); a[0] = amt; for (let i = 1; i <= n; i++) a[i] = a[i - 1] * (1 + r[Math.floor(rnd() * r.length)]); paths.push(a); }
    const q = [0.05, 0.25, 0.5, 0.75, 0.95].map(f => { const o2 = new Float64Array(n + 1); for (let i = 0; i <= n; i++) { const col2 = paths.map(a => a[i]).sort((a, b) => a - b); o2[i] = col2[Math.floor(f * (P - 1))]; } return o2; });
    const hi = Math.max(...q[4]) * 1.05, lo2 = Math.min(amt * 0.95, ...q[0]) * 0.95, X = i => L + (w - L - R) * i / n, Y = v => B - (B - Tp) * (v - lo2) / (hi - lo2);
    g.fillStyle = c.mute; g.textAlign = 'right'; g.textBaseline = 'middle'; for (let k = 0; k <= 4; k++) { const v = lo2 + (hi - lo2) * k / 4; g.strokeStyle = c.line; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(cs + Math.round(v).toLocaleString('tr-TR'), L - 6, Y(v)); }
    const band = (a, b2, f) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(X(i), Y(a[i])); for (let i = n; i >= 0; i--) g.lineTo(X(i), Y(b2[i])); g.closePath(); g.fill(); };
    band(q[0], q[4], 'rgba(41,98,255,.12)'); band(q[1], q[3], 'rgba(41,98,255,.25)');
    for (let p2 = 0; p2 < 12; p2++) { g.strokeStyle = 'rgba(120,130,150,.35)'; g.lineWidth = 1; g.beginPath(); paths[p2].forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke(); }
    g.strokeStyle = '#2962ff'; g.lineWidth = 2.2; g.beginPath(); q[2].forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke();
    g.textAlign = 'left'; g.font = '600 12px Inter, system-ui, sans-serif'; [[4, 'iyi'], [2, 'orta'], [0, 'kötü']].forEach(([j, t]) => { g.fillStyle = j === 2 ? '#2962ff' : c.mute; g.fillText(cs + Math.round(q[j][n]).toLocaleString('tr-TR'), w - R + 4, Y(q[j][n])); });
    g.fillStyle = c.mute; g.textAlign = 'center'; g.font = '12px Inter, system-ui, sans-serif'; g.fillText('bugün', X(0) + 18, h - 10); g.fillText('6 ay', X(n / 2), h - 10); g.fillText('1 yıl sonra', X(n) - 30, h - 10);
    const loss = paths.filter(a => a[n] < amt).length / P;
    $('#yrkMCN').textContent = `${yrName(one.k)} geçmişteki günlük hareketlerini rastgele sırayla tekrar etseydi, ${cs}${amt.toLocaleString('tr-TR')} bir yıl sonra denemelerin yarısında ${cs}${Math.round(q[1][n]).toLocaleString('tr-TR')} ile ${cs}${Math.round(q[3][n]).toLocaleString('tr-TR')} arasında olurdu (orta: ${cs}${Math.round(q[2][n]).toLocaleString('tr-TR')}). Denemelerin %${Math.round(loss * 100)}'inde para azaldı. 400 deneme; gelecek tahmini değildir.`; }
  // korelasyon (haftalık getiriler)
  const wk = ok.map(x => { const o2 = new Map(); x.v.forEach((v, i) => { if (v != null) o2.set(Math.floor((D.T[i] - 345600) / 604800), v); }); return o2; });
  const keys = [...new Set(wk.flatMap(m => [...m.keys()]))].sort((a, b) => a - b);
  const ret = wk.map(m => keys.map((k2, i) => i && m.has(k2) && m.has(keys[i - 1]) ? m.get(k2) / m.get(keys[i - 1]) - 1 : null));
  const cor = (a, b2) => { const p2 = []; a.forEach((v, i) => { if (v != null && b2[i] != null) p2.push([v, b2[i]]); }); if (p2.length < 8) return null; const ma = p2.reduce((s2, x) => s2 + x[0], 0) / p2.length, mb = p2.reduce((s2, x) => s2 + x[1], 0) / p2.length; let sab = 0, sa = 0, sb = 0; p2.forEach(([x, y]) => { sab += (x - ma) * (y - mb); sa += (x - ma) ** 2; sb += (y - mb) ** 2; }); return sa && sb ? sab / Math.sqrt(sa * sb) : null; };
  const cc = v => v == null ? '' : v >= 0 ? `rgba(22,163,74,${0.12 + 0.6 * v})` : `rgba(220,38,38,${0.12 + 0.6 * -v})`;
  $('#yrkCor').innerHTML = ok.length < 2 ? '<caption>Korelasyon için en az iki yatırım seçin.</caption>' : `<thead><tr><th></th>${ok.map(x => `<th>${esc(yrName(x.k))}</th>`).join('')}</tr></thead><tbody>` + ok.map((x, i) => `<tr><th>${esc(yrName(x.k))}</th>${ok.map((y, j) => { const v = i === j ? 1 : cor(ret[i], ret[j]); return `<td style="background:${cc(v)}">${v == null ? '–' : v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>`; }).join('')}</tr>`).join('') + '</tbody>';
}
async function yrPlay(record) {
  cancelAnimationFrame(yr.raf); const cv = $('#yrC'), note = $('#yrN');
  if (yr.sel.length < 2) { note.textContent = 'Karşılaştırmak için en az iki sembol ekleyin.'; return; }
  note.textContent = 'Veriler yükleniyor…';
  const D = await yrSeries(); D.cur = $('#yrCur').value; const bad = D.S.filter(x => x.err).map(x => yrName(x.k));
  if (D.T.length < 5) { note.textContent = 'Bu semboller için yeterli ortak geçmiş veri bulunamadı.'; return; }
  yr.D = D; try { yrkRender(D); } catch (e) { console.error(e); }
  const amt = Math.max(1, +$('#yrAmt').value || 1000), dur = (+$('#yrDur').value || 15) * 1000;
  note.textContent = (bad.length ? `Verisi bulunamayan: ${bad.join(', ')}. ` : '') + 'Getiriler fiyat değişimidir, temettüler dahil değildir. ' + (D.cur === 'own' ? 'Her yatırım kendi para birimindedir (Borsa İstanbul ₺, diğerleri çoğunlukla $).' : D.cur === 'usd' ? 'Borsa İstanbul fiyatları günlük dolar kuruyla $’a çevrildi.' : 'Dolar bazlı fiyatlar günlük kurla ₺’ye çevrildi.');
  let mr = null, chunks = [];
  if (record) {
    if (!cv.captureStream || typeof MediaRecorder === 'undefined') { note.textContent = 'Bu tarayıcı video kaydını desteklemiyor.'; return; }
    const ty = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    mr = new MediaRecorder(cv.captureStream(30), ty ? { mimeType: ty, videoBitsPerSecond: 6e6 } : undefined);
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => { const b = new Blob(chunks, { type: mr.mimeType || 'video/webm' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'getiri-yarisi-' + yr.sel.map(yrName).join('-vs-').replace(/[^\w-]+/g, '') + (/mp4/.test(b.type) ? '.mp4' : '.webm'); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); $('#yrRec').disabled = false; $('#yrRec').textContent = 'Video indir'; yr.rec = null; };
    mr.start(); yr.rec = mr; $('#yrRec').disabled = true; $('#yrRec').textContent = 'Kaydediliyor…';
  }
  const t0 = performance.now();
  const fr = () => { const p = Math.min(1, (performance.now() - t0) / dur), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; yrDraw(cv, D, e, amt);
    if (p < 1) yr.raf = requestAnimationFrame(fr); else if (mr) setTimeout(() => mr.stop(), 1800); };
  fr();
}
function yrInit() {
  if (!$('#yaris')) return;
  yrQRender(); yrSelRender(); yrOpts().then(() => { yrSelRender(); yr.ready = true; });
  // bölüm görününce fon listesini yükle: TEFAS fonları ve borsa fonları da seçilebilsin
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (!es.some(x => x.isIntersecting)) return; io.disconnect(); tfInit().catch(() => null).then(() => { yrQRender(); yrQOn(); yrOpts(); }); }, { rootMargin: '400px' }); io.observe($('#yaris')); }
  $('#yrkSym').addEventListener('change', () => { if (yr.D) try { yrkRender(yr.D); } catch (e) { console.error(e); } });
  $('#yrQk').addEventListener('click', async e => { const b = e.target.closest('[data-yq]'); if (!b) return; const wl = await whList(); let k = b.dataset.yq; if (b.dataset.ya && (!wl || !Object.values(wl.m).includes(k.slice(2)))) k = b.dataset.ya; yr.nm[k] = b.textContent; const i = yr.sel.indexOf(k); if (i >= 0) yr.sel.splice(i, 1); else if (yr.sel.length < 6) yr.sel.push(k); else { $('#yrN').textContent = 'En fazla 6 yatırım karşılaştırılabilir.'; return; } yrSelRender(); });
  const addQ = async () => { const q = $('#yrQ'), v = q.value.trim().toLocaleUpperCase('tr'); if (!v) return; const M = await yrOpts(); const k = M[v] || M[v.split(' ')[0]]; if (!k) { $('#yrN').textContent = `“${q.value}” bulunamadı. Listeden seçin (ör. THYAO, AAPL, BTC, Altın).`; return; } if (!yr.sel.includes(k) && yr.sel.length < 6) yr.sel.push(k); q.value = ''; yrSelRender(); };
  $('#yrAdd').addEventListener('click', addQ);
  $('#yrQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addQ(); } });
  $('#yrQ').addEventListener('focus', () => yrOpts(), { once: true });
  $('#yrSel').addEventListener('click', e => { const b = e.target.closest('[data-yx]'); if (!b) return; yr.sel.splice(+b.dataset.yx, 1); yrSelRender(); });
  $('#yrCur').value = store.get('pvx.yrCur', 'usd'); $('#yrCur').addEventListener('change', e => store.set('pvx.yrCur', e.target.value));
  $('#yrPlay').addEventListener('click', () => yrPlay(false));
  $('#yrRec').addEventListener('click', () => yrPlay(true));
  // bölüm görünür olunca bir kez kendiliğinden oynat (risk paneli de böylece dolar)
  const auto = () => { if (yr.auto) return; const r = $('#yaris').getBoundingClientRect(); if (r.height && r.top < innerHeight + 200 && r.bottom > -200) { yr.auto = 1; io.disconnect(); removeEventListener('scroll', auto); setTimeout(() => yrPlay(false), 300); } };
  const io = new IntersectionObserver(auto, { rootMargin: '200px' }); io.observe($('#yaris')); addEventListener('scroll', auto, { passive: true }); setTimeout(auto, 1500);
}
setTimeout(() => { try { yrInit(); } catch (e) { console.error(e); } }, 0);
document.addEventListener('pointerdown', e => { $$('.lw-srw[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-srk]'); if (!b) return;
  const k = b.dataset.srk, box = b.closest('.lw'), i = box && box.querySelector(`.bc-indm:not(.bc-mam) input[value="${k}"]`); if (!i) return;
  i.checked = !i.checked; b.classList.toggle('on', i.checked); i.dispatchEvent(new Event('change', { bubbles: true }));
  $$(`.lw [data-srk="${k}"]`).forEach(nb => nb.classList.toggle('on', i.checked)); const d = b.isConnected && b.closest('details'); if (d) d.open = true;
});
// Tarayıcılar kartları: site bölümünü (BIST/ABD/ETF/Kripto) seçip ilgili tarayıcıyı ya da yeni listelenenler sekmesini açar
document.addEventListener('click', e => {
  const c = e.target.closest('[data-scan]'); if (!c) return;
  const k = c.dataset.scan, el2 = e.target.closest('[data-scan2]'), v2 = el2 ? el2.dataset.scan2 : '';
  const a = k === 'coin' ? 'kripto' : k === 'etf' ? 'etf' : v2 === 'us' ? 'us' : 'bist';
  setHome(false); setArea(a);
  if (v2 === 'newc' || v2 === 'newe') {
    setTimeout(() => { const sec = $('#halka-arz'); if (!sec) return; if (!ipo) ipoStart(); const t = v2 === 'newc' ? 'c' : 'e'; if (ipo.t !== t) { ipo.t = t; ipo.n = 25; $$('#ipoTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ipoGo(); } sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
    return;
  }
  const want = k === 'etf' ? 'E' : 'S'; let tries = 0;
  const pick = () => { const b = $(`#bvTabs [data-t="${want}"]`); if (b && !b.classList.contains('on')) b.click(); else if (!b && ++tries < 30) { setTimeout(pick, 150); return; } const sec = $('#borsa'); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  setTimeout(pick, 80);
});
const HUB = [
  ['strateji', '🧪', 'Strateji testi', 'Golden cross, RSI, MACD… kuralını yılların verisiyle dene'],
  ['taramalar', '🔎', 'Hazır taramalar', 'Momentum, altın kesişim, 52 hafta kırılımı… tek tıkla'],
  ['yaris', '🏁', 'Getiri yarışı', 'İki yatırımı aynı tutarla yarıştırın, videosunu indirin'],
  ['acilis', '🔔', 'Açılış eşleşmesi', 'Borsa İstanbul hangi hisse tavandan, hangisi tabandan açtı'],
  ['kap', '📢', 'KAP ve SPK', 'Şirket bildirimleri, SPK onayları, sermaye artırımı, birleşme'],
  ['siralamalar', '🏆', 'Sıralamalar', 'Zirveden uzaklık, kim aldı, 1.000 $ yatırsaydınız, yeni halka arzlar'],
  ['bist-karsilastir', '⚖️', 'Hisse karşılaştır', 'Borsa İstanbul hisse, endeks ve fonlarını yan yana'],
  ['karsilastir', '⚖️', 'Karşılaştır', 'ABD hisse, ETF ve kripto yan yana'],
  ['temettu', '💰', 'Temettü ve sermaye artırımı', 'Temettü takvimi, bedelli / bedelsiz, geri alımlar'],
  ['analizler', '📊', 'Analizler', 'Günlük piyasa özeti, hedef fiyatlar, teknik görünüm'],
  ['fon-hisse', '🧺', 'Fonların hisse tercihleri', 'Fonların en çok tuttuğu, aldığı ve sattığı hisseler'],
  ['ekonomik-takvim', '📅', 'Ekonomik takvim', 'Faiz kararları, enflasyon ve önemli veriler'],
  ['portfoy', '💼', 'Portföyüm', 'Kendi portföyünüzü kurun, kâr / zararı izleyin'],
  ['sektorler', '🧭', 'Sektörler ve rotasyon', 'Hangi sektör lider, hangisi toparlanıyor: ABD ve Borsa İstanbul'],
  ['buyuk-yatirimcilar', '🐋', 'Büyük yatırımcılar', 'Buffett, Burry, Ackman, Dalio… ne aldılar, ne sattılar (13F)'],
  ['ogren', '🎓', 'Finansal okuryazarlık', 'Sıfırdan: faiz, borsa, fon, kripto, fintech, bankalar, ekonomi'],
  ['yesil', '🟢', 'Yeşil ışık algoritması', '8 teknik koşulun hepsi yeşil olan hisseler'],
  ['detay', '🔬', 'Detaylı hisse analizi', 'Kod yazın: destek bölgesi, her gelişte ne oldu, RSI ve MACD'],
  ['formasyonlar', '🕯️', 'Mum ve formasyon rehberi', 'Doji, çekiç, yutan, ikili tepe/dip: anlamı ve BIST’te sonra ne olmuş'],
  ['izleme', '👁️', 'İzleme listelerim', 'Fon, ETF, ABD, BIST, kripto: ayrı listeler, performans ve temettü'],
  ['notlar', '📝', 'Notlarım', 'Her sembole not: o günün fiyatı ve bu yana değişim'],
  ['radar', '📡', 'Radar', 'Sıkışan, direnci kıran, dipte dönen, hacmi patlayan: 15 dk – günlük'],
  ['uzmanlar', '🎙️', 'Ünlülerin analizleri', 'Türk analistler ve dünyaca ünlü yatırımcıların son videoları'],
  ['kredi', '🏦', 'Kredi hesaplama', 'Aylık taksit, toplam geri ödeme, KKDF ve BSMV dahil ödeme planı'],
  ['emeklilik', '🌅', 'Emeklilik hesaplama', 'BES ve birikim: emeklilikte ne kadar paranız olur'],
  ['videolar', '▶️', 'Videolar', 'YouTube kanalındaki son videolar']
];
function hubRender() {
  const g = $('#hubGrid'); if (!g) return;
  const hmH = document.body.dataset.home === '1';
  g.innerHTML = HUB.filter(([id]) => { const el = document.getElementById(id); return el && visibleIn(el, area) && (hmH || !!el.closest('[data-area]')) && (id !== 'yesil' || document.documentElement.classList.contains('own')); })
    .map(([id, ic, t, d]) => { const on = document.getElementById(id).classList.contains('open'); return `<button type="button" class="hub-c${on ? ' on' : ''}" data-cz="${id}" aria-expanded="${on}"><span class="hub-i" aria-hidden="true">${ic}</span><span class="hub-t"><b>${esc(t)}</b><small>${esc(d)}</small></span><span class="hub-a" aria-hidden="true">${on ? '−' : '+'}</span></button>`; }).join('');
}
function czOpen(id, quiet) {
  const el = document.getElementById(id); if (!el || !el.classList.contains('cz')) return;
  if (!el.classList.contains('open')) {
    el.classList.add('open');
    // açılan bölüm Araçlar'ın hemen altına gelir
    const hub = $('#araclar'); if (hub && !quiet) { let after = hub; while (after.nextElementSibling && after.nextElementSibling.classList.contains('cz') && after.nextElementSibling.classList.contains('open')) after = after.nextElementSibling; if (after !== el) after.after(el); }
  }
  hubRender();
}
function czClose(id) { const el = document.getElementById(id); if (el) el.classList.remove('open'); hubRender(); }
$('#hubGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-cz]'); if (!b) return; const id = b.dataset.cz, el = document.getElementById(id);
  if (el.classList.contains('open')) { czClose(id); return; }
  czOpen(id); requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
});
// menüden, bağlantıdan ya da koddan kapalı bir bölüme gidilirse önce açılır
{
  const siv = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...a) { const s = this.closest && this.closest('section.cz:not(.open)'); if (s) czOpen(s.id, true); return siv.apply(this, a); };
  const fromHash = h => { const id = (h || '').replace(/^#/, ''); if (!id) return; let el = null; try { el = document.getElementById(decodeURIComponent(id)); } catch { el = null; } const s = el && el.closest('section.cz:not(.open)'); if (s) { czOpen(s.id, true); requestAnimationFrame(() => el.scrollIntoView({ block: 'start' })); } };
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a) fromHash(a.getAttribute('href')); }, true);
  addEventListener('hashchange', () => fromHash(location.hash));
  if (location.hash) setTimeout(() => fromHash(location.hash), 300);
}
document.addEventListener('pvx:area', hubRender);
/* ziyaret sayacı (Abacus, abacus.jasoncameron.dev): her açılışta görüntülenme +1, tarayıcı ilk kez geliyorsa ziyaretçi +1.
   Ziyaretçiye ait hiçbir bilgi gönderilmez. Sayı yalnızca site sahibinin tarayıcısında görünür: siteyi bir kez sonuna #sayac ekleyerek açın. */
{
  const CA = 'https://abacus.jasoncameron.dev';
  if (location.hash === '#sayac') { store.set('pvx.owner', 1); history.replaceState(null, '', location.pathname + location.search); }
  const owner = !!store.get('pvx.owner', 0), fresh = !store.get('pvx.seen', 0);
  const get = (k, up) => fetch(`${CA}/${up ? 'hit' : 'get'}/sinanlafinans-pvx/${k}`).then(r => r.status === 404 ? { value: 0 } : r.ok ? r.json() : null).then(d => d && typeof d.value === 'number' ? d.value : null).catch(() => null);
  const show = (v, u) => {
    const el = $('#footStat'); if (!el || v == null) return;
    el.innerHTML = `👁 Sitemiz <b>${v.toLocaleString('tr-TR')}</b> kez görüntülendi${u != null ? ` · <b>${u.toLocaleString('tr-TR')}</b> farklı ziyaretçi` : ''}<span id="footUsr"></span> <small>(yalnızca sizin tarayıcınızda görünür)</small>`; el.hidden = false;
    fetch('https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/st/users.json?v=' + Math.floor(Date.now() / 36e5)).then(r => r.ok ? r.json() : null).then(j => { const e = $('#footUsr'); if (e && j && typeof j.n === 'number') e.innerHTML = ` · <b>${j.n.toLocaleString('tr-TR')}</b> kayıtlı üye`; }).catch(() => {});
  };
  const live = location.protocol === 'https:' && !/localhost|127\.0\.0\.1/.test(location.hostname);
  const counted = sessionStorage.getItem('pvx.cnt');
  if (live && !counted) sessionStorage.setItem('pvx.cnt', '1');
  const doV = live && !counted, doU = doV && fresh;
  if (doV || owner) setTimeout(() => Promise.all([get('views', doV), get('visitors', doU)]).then(([v, u]) => { if (doU && u != null) store.set('pvx.seen', 1); if (owner) show(v, u); }), 2500);
}
{ const h = decodeURIComponent((location.hash || '').slice(1)); let t = null; try { t = h ? document.getElementById(h) : null; } catch { t = null; }
  document.body.dataset.home = '1'; if (t && homeHides(t)) document.body.dataset.home = ''; }
hubRender();
document.addEventListener('pvx:bist', () => { renderBistHeat(); bcmpRender(); });
setArea(area);

/* portföy: Borsa İstanbul ve ABD fiyatları geldikçe yenilensin; alan değişince form o alanın türüyle açılsın */
document.addEventListener('pvx:live', schedulePortfolio);
document.addEventListener('pvx:bist', () => { if (usdtry == null && mkt.bist?.fx?.USDTRY) usdtry = mkt.bist.fx.USDTRY[0]; schedulePortfolio(); syncKind(); });
document.addEventListener('pvx:area', () => {
  if (editId) return;
  const k = { bist: 'bist', fon: 'fon', us: 'stock', etf: 'etf', kripto: 'crypto' }[document.body.dataset.area];
  const r = k && form.querySelector(`input[value=${k}]`); if (r && !r.checked) { r.checked = true; syncKind(); }
});
$('#bPf').addEventListener('click', () => {
  const x = mkt.brows.find(r => r.s === bSym); if (!x) return;
  closeBist();
  form.querySelector(`input[value=${x.t === 'E' ? 'fon' : 'bist'}]`).checked = true; syncKind();
  $('#fSym').value = x.s; $('#fQty').value = ''; $('#fCost').value = x.p ?? ''; $('#fPx').value = '';
  $('#fMsg').textContent = `${x.s} için adet ve alış fiyatını (₺) girin.`;
  $('#portfoy').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#fQty').focus({ preventScroll: true }), 500);
});
setTimeout(refreshPrices, 0);

/* ---- üst menü sığdırma: taşma varsa adım adım sıkıştır ---- */
/* geniş ekranda menü solda dikey kenar çubuğu: simgeli, açılır gruplu */
const SIDE_MQ = matchMedia('(min-width:1200px)');
const SIDE_IC = {
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M7.5 12l2-2.5 2 1.5 2.5-3"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  candle: '<path d="M7 3v4M7 15v6M17 3v8M17 17v4"/><rect x="4.5" y="7" width="5" height="8" rx="1"/><rect x="14.5" y="11" width="5" height="6" rx="1"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 13h2M3 10h18M7 6V4h10v2"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  bars: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 14l3-3 3 3 5-6"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>'
};
const sideIc = k => `<svg class="side-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIDE_IC[k] || SIDE_IC.list}</svg>`;
function sideIcFor(t) {
  t = t.toLocaleLowerCase('tr');
  return /ana sayfa/.test(t) ? 'home' : /izleme|favori/.test(t) ? 'star' : /piyasa/.test(t) ? 'bars' : /emtia|döviz/.test(t) ? 'coin' : /hisse/.test(t) ? 'list' : /analiz/.test(t) ? 'trend'
    : /grafik/.test(t) ? 'chart' : /fon|etf/.test(t) ? 'bank' : /temettü/.test(t) ? 'cash' : /haber/.test(t) ? 'news' : /araç|hesap/.test(t) ? 'tool' : 'list';
}
function sideNav() {
  const nv = $('#nav'); if (!nv) return;
  if (!nv.dataset.sideInit) {
    nv.dataset.sideInit = '1';
    nv.insertAdjacentHTML('afterbegin', '<a href="#ana-sayfa" class="side-only" data-side="home">Ana Sayfa</a><a href="#yesil" class="side-only side-ys" data-side="chart">🟢 Yeşil ışık</a><a href="#ogren" class="side-only" data-side="chart">🎓 Finansal okuryazarlık</a>');
    nv.insertAdjacentHTML('beforeend', '<a href="#araclar" class="side-only side-sep" data-side="tool">Araçlar</a><a href="#portfoy" class="side-only" data-side="wallet">Portföyüm</a><a href="#izleme" class="side-only" data-side="star">İzleme listelerim</a><a href="#detay" class="side-only" data-side="zoom">Detaylı hisse</a><a href="#formasyonlar" class="side-only" data-side="candle">Mum rehberi</a><a href="#destek" class="side-only side-don" data-side="cash" data-don>Siteyi destekle</a>');
    $$('#nav > a, #nav > .nav-dd > .nav-dd-btn').forEach(el => { if (!el.querySelector('.side-ic')) el.insertAdjacentHTML('afterbegin', sideIc(el.dataset.side || sideIcFor(el.textContent))); });
  }
  const on = SIDE_MQ.matches;
  // başlıktaki bulanık arka plan (backdrop-filter) sabit konumlu menüyü içine hapsediyor: kenar çubuğunda menü gövdeye taşınır
  if (!sideNav.ph) { sideNav.ph = document.createComment('nav'); nv.parentNode.insertBefore(sideNav.ph, nv); }
  if (on && nv.parentNode !== document.body) document.body.appendChild(nv);
  if (!on && nv.parentNode === document.body) sideNav.ph.parentNode.insertBefore(nv, sideNav.ph.nextSibling);
  document.body.classList.toggle('side-on', on);
  if (on) { const h = $('.top').offsetHeight; document.documentElement.style.setProperty('--hdr-h', h + 'px'); }
}
sideNav();
SIDE_MQ.addEventListener ? SIDE_MQ.addEventListener('change', () => { sideNav(); fitHdr(); }) : SIDE_MQ.addListener(() => { sideNav(); fitHdr(); });
addEventListener('resize', () => { if (SIDE_MQ.matches) document.documentElement.style.setProperty('--hdr-h', $('.top').offsetHeight + 'px'); });
// kenar çubuğunda açılır gruplar üzerine gelince değil, basınca açılır (bir seferde bir grup)
document.addEventListener('click', e => {
  if (!document.body.classList.contains('side-on')) return;
  const b = e.target.closest('#nav .nav-dd-btn'); if (!b) return;
  e.stopImmediatePropagation(); const d = b.parentNode, o = !d.classList.contains('open');
  $$('#nav .nav-dd.open').forEach(x => { if (x !== d) x.classList.remove('open'); });
  d.classList.toggle('open', o); b.setAttribute('aria-expanded', o);
}, true);
function fitHdr() {
  const top = $('.top'), ti = $('.top-in'), nv = $('#nav');
  if (document.body.classList.contains('side-on')) { top.classList.remove('f1', 'f2', 'f3', 'f4', 'f5', 'f6'); return; }
  const F = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
  top.classList.remove(...F);
  if (innerWidth <= 900) return;
  const over = () => ti.scrollWidth > ti.clientWidth + 1 || nv.scrollWidth > nv.clientWidth + 1;
  for (const f of F) { if (!over()) break; top.classList.add(f); }
}
{ let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fitHdr, 120); }); }
document.addEventListener('pvx:area', fitHdr);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitHdr);
fitHdr();

/* ======================= Haberler: Türk haber sitelerinin RSS akışlarından (live/news.json) ======================= */
// areaExtra bu bloktan önce çalışabilir: var + fonksiyon bildirimi kullanılıyor
var nws = null;
const NEWS_PICK = {
  bist: x => x.a.includes('g') && (x.a.includes('bist') || !(x.a.includes('us') || x.a.includes('kripto'))),
  fon: x => x.a.includes('g') && (x.a.includes('fon') || x.a.includes('bist')),
  us: x => x.a.includes('g') && x.a.includes('us'),
  etf: x => x.a.includes('g') && x.a.includes('us'),
  kripto: x => x.a.includes('kripto')
};
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : (/^http:\/\//i.test(u || '') ? u : '');
function agoTr(d) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - d) / 60));
  if (m < 1) return 'şimdi';
  if (m < 60) return m + ' dk önce';
  const h = Math.floor(m / 60); if (h < 24) return h + ' sa önce';
  const g = Math.floor(h / 24); return g === 1 ? 'dün' : g + ' gün önce';
}
// hızlı konular: başlıkta geçen anahtar kelimelere göre
const NEWS_TP = [['Dünya basını', x => x.a.includes('w')], ['İngilizce kaynaklar', x => x.a.includes('e')], ['ABD', /\bABD\b|Amerika|Wall Street|Nasdaq|S&P|Dow Jones|Beyaz Saray|Washington|\bFed\b/i], ['Trump', /trump/i], ['Avrupa', /Avrupa|\bAB\b|Almanya|Fransa|İngiltere|\bECB\b/i], ['Çin', /Çin\b|Pekin|Şi Cinping/i], ['Rusya ve Ukrayna', /Rusya|Putin|Ukrayna|Kremlin|Zelenski/i], ['Orta Doğu', /İsrail|İran|Gazze|Suriye|Orta Doğu|Körfez/i], ['Fonlar', /\bfon(lar|u|ları|larında|unda)?\b|portföy|BES\b|emeklilik fon/i], ['SPK', /\bSPK\b|sermaye piyasası kurulu/i], ['Faiz', /faiz/i], ['Merkez Bankası', /merkez bankası|TCMB|\bFed\b|ECB|politika faizi/i],
  ['Enflasyon', /enflasyon|TÜFE|ÜFE\b/i], ['Dolar', /dolar|kur\b|döviz/i], ['Altın', /altın|gümüş/i], ['Petrol', /petrol|brent|akaryakıt|benzin|motorin|doğalgaz|doğal gaz/i],
  ['Borsa', /borsa|BIST|hisse/i], ['Halka arz', /halka arz/i], ['Temettü', /temettü|kâr payı|kar payı/i], ['Kripto', /kripto|bitcoin|BTC\b|ethereum/i],
  ['Konut', /konut|kira\b|gayrimenkul|emlak/i], ['Otomotiv', /otomobil|otomotiv|araç satış/i], ['Çip', /çip|yarı iletken|nvidia/i], ['Beyaz eşya', /beyaz eşya/i], ['Asgari ücret', /asgari ücret/i], ['Emekli', /emekli/i]];
function renderNews() {
  if (!nws) return;
  const box = $('#newsGrid'); if (!box) return;
  const j = nws.j;
  if (!j) { box.innerHTML = `<p class="note">${nws.err ? 'Haberler şu an alınamadı. Biraz sonra tekrar deneyin.' : 'Haberler yükleniyor…'}</p>`; $('#newsMore').hidden = true; return; }
  const a = document.body.dataset.area || 'bist', hm = document.body.dataset.home === '1';
  let L = hm ? j.items.filter(x => !x.a.includes('e')) : j.items.filter(NEWS_PICK[a] || NEWS_PICK.bist);
  if (L.length < 8) { const have = new Set(L.map(x => x.u)); L = L.concat(j.items.filter(x => x.a.includes('g') && !have.has(x.u))); }
  const tps = NEWS_TP.map(([n, re]) => [n, j.items.filter(x => typeof re === 'function' ? re(x) : !x.a.includes('e') && re.test(x.h))]).filter(([, v]) => v.length >= 2);
  if (nws.tp && !tps.some(([n]) => n === nws.tp)) nws.tp = '';
  $('#newsTp').innerHTML = tps.length ? `<span class="nw-tpl">Hızlı konular</span>` + [['', null]].concat(tps).map(([n, v]) => `<button type="button" data-ntp="${esc(n)}" class="${n === (nws.tp || '') ? 'on' : ''}">${n ? esc(n) + ` <small>${v.length}</small>` : 'Tümü'}</button>`).join('') : '';
  const T = $('#newsTtl'); if (!nws.tp && !nws.tt) T.textContent = hm ? 'Piyasa gündemi' : NEWS_CFG[a][0]; if (nws.tp) { if (!nws.tt) nws.tt = T.textContent; L = tps.find(([n]) => n === nws.tp)[1]; T.textContent = nws.tp + ' haberleri'; } else if (nws.tt) { T.textContent = nws.tt; nws.tt = ''; }
  const fi = L.findIndex(x => x.i); const feat = fi >= 0 ? L[fi] : L[0];
  const rest = L.filter(x => x !== feat);
  const side = rest.slice(0, 4), list = rest.slice(4, 4 + nws.n);
  const A = (x, cls, inner) => `<a class="${cls}" href="${esc(safeUrl(x.u))}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
  const meta = x => `<span class="nw-meta"><b>${esc(x.s)}</b>· ${esc(agoTr(x.d))}</span>`;
  const img = x => x.i ? `<img src="${esc(x.i)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="nw-ph">${esc((x.s || 'H')[0])}</span>`;
  box.innerHTML = !feat ? '<p class="note">Bu alanda henüz haber yok.</p>' :
    A(feat, 'nw-feat', `<div class="nw-img">${img(feat)}</div><div class="nw-tx">${meta(feat)}<h4>${esc(feat.h)}</h4></div>`) +
    `<div class="nw-side">${side.map(x => A(x, 'nw-it', `<div class="nw-img">${img(x)}</div><div>${meta(x)}<h4>${esc(x.h)}</h4></div>`)).join('')}</div>` +
    (list.length ? `<ul class="nw-list">${list.map(x => `<li>${A(x, 'nw-row', `${meta(x)}<h4>${esc(x.h)}</h4>`)}</li>`).join('')}</ul>` : '');
  $('#newsMore').hidden = rest.length <= 4 + nws.n;
  const srcs = [...new Set(L.map(x => x.s))];
  $('#newsUpd').textContent = srcs.slice(0, 5).join(', ') + (srcs.length > 5 ? ' ve diğerleri' : '');
}
document.addEventListener('error', e => {
  const t = e.target; if (t && t.tagName === 'IMG' && t.closest && t.closest('.nw-img')) { const p = t.parentNode; t.remove(); p.innerHTML = '<span class="nw-ph">•</span>'; }
}, true);
$('#newsMore').addEventListener('click', () => { nws.n += 15; renderNews(); });
$('#newsTp').addEventListener('click', e => { const b = e.target.closest('[data-ntp]'); if (!b) return; nws.tp = b.dataset.ntp; nws.n = 15; renderNews(); });
nws = { j: null, n: 15, err: false };
function loadNews() {
  liveGet('news.json', 3e5).then(j => {
    if (j && Array.isArray(j.items) && j.items.length) { nws.j = j; nws.err = false; } else if (!nws.j) nws.err = true;
    renderNews();
  });
}
loadNews(); setInterval(loadNews, 5 * 60e3);

/* ======================= YouTube: Sinanla Finans kanalının son videoları (live/yt.json) ======================= */
const YT_CH = 'UCodVSw4_jStoPQj2ehvB5YQ';
const ytEmbed = (src, title) => `<iframe src="${src}" title="${esc(title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
const ytDate = d => d ? new Date(d * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const yt = { v: [], cur: 0 };
function ytMain(i, play) {
  const v = yt.v[i]; if (!v) return; yt.cur = i;
  $('#ytMain').innerHTML = play
    ? ytEmbed(`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&hl=tr`, v.h)
    : `<button type="button" class="yt-play" data-i="${i}" aria-label="${esc(v.h)} videosunu oynat"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" loading="lazy"><i></i><span>${esc(v.h)}</span></button>`;
  $$('#ytBox .yt-it').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
}
function ytRender(j) {
  const box = $('#ytBox');
  yt.v = j && Array.isArray(j.items) ? j.items.filter(v => /^[\w-]{11}$/.test(v.id)) : [];
  if (!yt.v.length) {
    // veri yoksa kanalın yükleme listesini doğrudan göm
    box.innerHTML = `<div class="yt-main" id="ytMain">${ytEmbed(`https://www.youtube-nocookie.com/embed/videoseries?list=UU${YT_CH.slice(2)}&hl=tr`, 'Sinanla Finans YouTube videoları')}</div>`;
    return;
  }
  box.innerHTML = `<div class="yt-main" id="ytMain"></div><div class="yt-list">${yt.v.slice(0, 8).map((v, i) =>
    `<button type="button" class="yt-it" data-i="${i}"><img src="https://i.ytimg.com/vi/${v.id}/mqdefault.jpg" alt="" loading="lazy"><span><b>${esc(v.h)}</b><small>${esc(ytDate(v.d))}</small></span></button>`).join('')}
    <a class="yt-all" href="https://www.youtube.com/@Sinanlafinans/videos" target="_blank" rel="noopener">Tüm videolar YouTube’da →</a></div>`;
  ytMain(0, false);
}
$('#ytBox').addEventListener('click', e => {
  const p = e.target.closest('.yt-play'); if (p) { ytMain(+p.dataset.i, true); return; }
  const b = e.target.closest('.yt-it'); if (b) ytMain(+b.dataset.i, true);
});
{
  const go = () => liveGet('yt.json', 36e5).then(ytRender);
  const el = $('#videolar');
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '600px' }); io.observe(el); } else go();
}

/* ======================= Fon ve ETF getiri tablosu ======================= */
// TEFAS fonları: KAP aylık portföy raporlarındaki ay sonu birim pay fiyatları (fp/_sum.json). BYF ve ABD ETF'leri: günlük kapanışlar.
// Dolar bazında getiri: her iki tarihteki USDTRY kuruyla dolara çevrilmiş fiyatların oranı.
const FGT_P = [['1 Ay', 1], ['3 Ay', 3], ['6 Ay', 6], ['Yılbaşı', 'y'], ['1 Yıl', 12], ['3 Yıl', 36], ['5 Yıl', 60], ['10 Yıl', 120]];
const fgt = { m: 'tefas', k: 'tl4', dir: -1, n: 50, v: 'r', rows: {}, busy: {} };
// SPK risk değeri: yıllık oynaklığa göre 1-7 (ETF ve BYF için tahmini)
const fgtRisk = v => v == null ? null : v < .005 ? 1 : v < .02 ? 2 : v < .05 ? 3 : v < .1 ? 4 : v < .15 ? 5 : v < .2 ? 6 : 7;
const mEnd = mk => { const [y, m] = mk.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const mBack = (mk, n) => { const [y, m] = mk.split('-').map(Number), t = y * 12 + m - 1 - n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
async function fgtTefas() {
  await tfInit().catch(() => null);
  for (let i = 0; i < 40 && (!tf.j || !tf.sum || !tf.fd); i++) await new Promise(r => setTimeout(r, 250));
  if (!tf.j || !tf.sum) return [];
  const S = tf.sum, kMax = Object.values(S).reduce((a, x) => x && x[0] > a ? x[0] : a, ''), kMin = kMax ? mBack(kMax, 2) : '';
  // son 3 ayda rapor vermeyen (kapanmış ya da vadesi dolmuş) fonlar sıralamaya girmez
  const L = tf.j.f.filter(r => S[r[0]] && S[r[0]][2] && S[r[0]][0] >= kMin);
  const months = new Set(); L.forEach(r => { const k = S[r[0]][0]; months.add(k); FGT_P.forEach(([, n], i) => { if ((S[r[0]][6] || [])[i] || (!Array.isArray(S[r[0]][6]) && (i === 0 || i === 3 || i === 4))) months.add(n === 'y' ? `${+k.slice(0, 4) - 1}-12` : mBack(k, n)); }); });
  const FX = {}; await Promise.all([...months].map(async mk => { FX[mk] = await fxAt(mEnd(mk)).catch(() => null); }));
  return L.map(r => {
    const x = S[r[0]], k = x[0], p = x[2], tl = [], us = [];
    // eski özet (geçmiş fiyatlar henüz yoksa): yalnızca 1 ay, yılbaşı ve 1 yıl TL getirisi
    if (!Array.isArray(x[6])) { FGT_P.forEach(([, n], i) => { const r0 = i === 0 ? x[3] : i === 3 ? x[4] : i === 4 ? x[5] : null, hk = n === 'y' ? `${+k.slice(0, 4) - 1}-12` : mBack(k, n);
      tl.push(r0); us.push(r0 != null && FX[k] && FX[hk] ? ((1 + r0 / 100) * FX[hk] / FX[k] - 1) * 100 : null); }); }
    else FGT_P.forEach(([, n], i) => { const h = x[6][i], hk = n === 'y' ? `${+k.slice(0, 4) - 1}-12` : mBack(k, n);
      tl.push(h ? (p / h - 1) * 100 : null); us.push(h && FX[k] && FX[hk] ? ((p / FX[k]) / (h / FX[hk]) - 1) * 100 : null); });
    const fd = tf.fd && tf.fd[r[0]], rk = fd && fd[3] != null && fd[3] !== '' && +fd[3] >= 1 && +fd[3] <= 7 ? +fd[3] : null;
    return { c: r[0], n: String(r[1]).replace(/^.*?\b(PORTFÖY|EMEKLİLİK|HAYAT)( YÖNETİMİ)?( A\.?Ş\.?)?\s+/, ''), g: r[3] || '', rk, tx: fonTax(r)[0], tl, us, k, open: 'FON:' + r[0] };
  });
}
async function fgtDaily(list, isTL) {
  const out = [], tday = Math.floor(Date.now() / 864e5);
  let i = 0;
  const work = async () => { while (i < list.length) { const [sym, nm, key, tx, chart] = list[i++]; let b = null; try { b = await loadBH(key); } catch { b = null; }
    if (!b || !b.t || b.t.length < 30) continue;
    const t = b.t, c = b.c, last = t.length - 1, at = d => { let lo = 0, hi = last; if (t[0] > d) return null; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t[m] <= d) lo = m; else hi = m - 1; } return lo; };
    const y0 = new Date(t[last] * 864e5).getUTCFullYear(), D = [30, 91, 182, Math.floor(Date.UTC(y0 - 1, 11, 31) / 864e5), 365, 1096, 1827, 3653];
    const idx = D.map((d, j) => { const tgt = j === 3 ? d : t[last] - d; const k = at(tgt); return k == null || (j !== 3 && tgt - t[k] > 10) ? null : k; });
    const ds = k => new Date(t[k] * 864e5).toISOString().slice(0, 10), fl = await fxAt(t[last] >= tday - 1 ? todayIso() : ds(last)).catch(() => null);
    const tl = [], us = [];
    for (const k of idx) { if (k == null) { tl.push(null); us.push(null); continue; } const fh = await fxAt(ds(k)).catch(() => null), r0 = c[last] / c[k];
      const rTL = isTL ? r0 : fh && fl ? r0 * fl / fh : null, rUS = isTL ? (fh && fl ? r0 * fh / fl : null) : r0;
      tl.push(rTL == null ? null : (rTL - 1) * 100); us.push(rUS == null ? null : (rUS - 1) * 100); }
    const rr = []; for (let j = Math.max(1, last - 252); j <= last; j++) if (c[j - 1]) rr.push(Math.log(c[j] / c[j - 1]));
    const mu = rr.reduce((a, b) => a + b, 0) / (rr.length || 1), vol = rr.length > 50 ? Math.sqrt(rr.reduce((a, b) => a + (b - mu) * (b - mu), 0) / rr.length * 252) : null;
    out.push({ c: sym, n: nm, g: '', rk: fgtRisk(vol), rkE: 1, tx, tl, us, open: chart, bk: key, isTL }); } };
  await Promise.all([work(), work(), work(), work(), work(), work()]);
  return out;
}
async function fgtLoad(m) {
  if (fgt.rows[m] || fgt.busy[m]) return fgt.rows[m];
  fgt.busy[m] = 1;
  try {
    if (m === 'tefas') fgt.rows[m] = await fgtTefas();
    else if (m === 'byf') { const L = (mkt.brows || []).filter(x => x.t === 'E').map(x => [x.s, (mkt.bist && mkt.bist.n && mkt.bist.n[x.s] && mkt.bist.n[x.s][0]) || x.n || x.s, x.s, /GOLD|ALTIN|SILVER|GUMUS|GÜMÜŞ|DOLLAR|DOLAR|USD|EURO/i.test(((mkt.bist && mkt.bist.n && mkt.bist.n[x.s] && mkt.bist.n[x.s][0]) || x.n || '')) ? '%17,5' : '%0', x.s]); fgt.rows[m] = await fgtDaily(L, true); }
    else { await usReady.catch(() => null); const L = (us.data || []).filter(r => r[3] === 'E').slice(0, 80).map(r => [r[0], cleanCo(r[1]), 'W:' + r[0], 'Beyan', r[0]]); fgt.rows[m] = await fgtDaily(L, false); }
  } finally { fgt.busy[m] = 0; }
  return fgt.rows[m];
}
function fgtRender() {
  const T = $('#fgtT'); if (!T) return;
  const per = +fgt.k.slice(2), cur = fgt.k.slice(0, 2);
  $('#fgtP').innerHTML = FGT_P.map(([t], i) => `<button type="button" data-fp="${i}" class="${fgt.k !== 'rk' && per === i ? 'on' : ''}">${t}</button>`).join('');
  $$('#fgtC button').forEach(b => b.classList.toggle('on', b.dataset.c === cur)); $$('#fgtV button').forEach(b => b.classList.toggle('on', b.dataset.v === fgt.v));
  $('#fgtD').textContent = fgt.dir < 0 ? '▼ En çok kazandıran' : '▲ En az kazandıran';
  $('#fgtR').hidden = fgt.v !== 'r'; $('#fgtW').hidden = fgt.v !== 't';
  const all = fgt.rows[fgt.m]; if (!all) { $('#fgtR').innerHTML = '<div class="fgt-sk">' + '<i></i>'.repeat(6) + '</div><p class="note">Getiriler hesaplanıyor…</p>'; T.innerHTML = ''; return; }
  const sel = $('#fgtS'), gs = [...new Set(all.map(r => r.g).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  sel.hidden = !gs.length; const sv = sel.value; sel.innerHTML = '<option value="">Tüm türler</option>' + gs.map(g => `<option${g === sv ? ' selected' : ''}>${esc(g)}</option>`).join('');
  const q = ($('#fgtQ').value || '').trim().toLocaleUpperCase('tr');
  const val = r => { const [a, i] = [fgt.k.slice(0, 2), +fgt.k.slice(2)]; return fgt.k === 'rk' ? r.rk : (a === 'tl' ? r.tl : r.us)[i]; };
  const L = all.filter(r => (!sel.value || r.g === sel.value) && (!q || r.c.includes(q) || r.n.toLocaleUpperCase('tr').includes(q)))
    .sort((a, b) => { const x = val(a), y = val(b); if (x == null && y == null) return a.c.localeCompare(b.c); if (x == null) return 1; if (y == null) return -1; return fgt.dir * (x - y) || a.c.localeCompare(b.c); });
  const th = (k, t) => `<th data-fk="${k}" class="${fgt.k === k ? 'on' : ''}">${t}${fgt.k === k ? (fgt.dir < 0 ? ' ▼' : ' ▲') : ''}</th>`;
  const cell = v => v == null ? '<td class="mut">—</td>' : `<td class="${v >= 0 ? 'up' : 'down'}">${fmtPct(v)}</td>`;
  const rkCell = r => r.rk == null ? '<td class="mut">—</td>' : `<td><span class="fgt-rk r${r.rk}" title="${r.rkE ? 'Tahmini (son 1 yıl oynaklığı)' : 'KAP risk değeri'}">${r.rk}/7${r.rkE ? '*' : ''}</span></td>`;
  T.innerHTML = `<thead><tr class="fgt-g"><th colspan="4"></th><th colspan="7">TL getiri</th><th colspan="7" class="fgt-us">Dolar ($) getiri</th></tr><tr><th class="fgt-c">Kod</th><th>Ad</th>${th('rk', 'Risk')}<th>Stopaj</th>${FGT_P.map(([t], i) => th('tl' + i, t)).join('')}${FGT_P.map(([t], i) => th('us' + i, t)).join('')}</tr></thead><tbody>`
    + (L.slice(0, fgt.n).map(r => `<tr data-fo="${esc(r.open)}"><td class="fgt-c"><b>${esc(r.c)}</b></td><td class="fgt-n" title="${esc(r.n)}">${esc(r.n)}</td>${rkCell(r)}<td>${esc(r.tx)}</td>${r.tl.map(cell).join('')}${r.us.map(cell).join('').replace(/<td class="/g, '<td class="fgt-u ')}</tr>`).join('') || '<tr><td colspan="18" class="note">Sonuç yok.</td></tr>') + '</tbody>';
  // sıralama görünümü: sıra no, kod, risk göstergesi, seçili dönemin TL ve $ getirisi çubukla, altında tüm dönemler
  if (fgt.v === 'r') {
    const pi = fgt.k === 'rk' ? 4 : per, mx = Math.max(1, ...L.slice(0, fgt.n).map(r => Math.max(Math.abs(r.tl[pi] || 0), Math.abs(r.us[pi] || 0))));
    const bar = (v, c) => v == null ? '<span class="fgt-v mut">—</span>' : `<span class="fgt-v ${v >= 0 ? 'up' : 'down'}"><b><small>${c === 'us' ? '$' : '₺'}</small> ${fmtPct(v)}</b><em class="${c}"><i style="width:${Math.min(100, Math.abs(v) / mx * 100).toFixed(1)}%"></i></em></span>`;
    const meter = r => r.rk == null ? '<span class="fgt-m mut">Risk —</span>' : `<span class="fgt-m r${r.rk}" title="${r.rkE ? 'Tahmini risk (son 1 yıl oynaklığı)' : 'KAP risk değeri'}">${[1, 2, 3, 4, 5, 6, 7].map(k => `<i class="${k <= r.rk ? 'on' : ''}"></i>`).join('')}<b>${r.rk}/7${r.rkE ? '*' : ''}</b></span>`;
    const mini = r => FGT_P.map(([t], i) => { const v = r.tl[i], u = r.us[i]; return `<span class="${i === pi ? 'on' : ''}"><small>${t}</small>${v == null ? '—' : `<b class="${v >= 0 ? 'up' : 'down'}">${fmtPct(v)}</b>`}${u == null ? '' : `<em class="${u >= 0 ? 'up' : 'down'}">$ ${fmtPct(u)}</em>`}</span>`; }).join('');
    $('#fgtR').innerHTML = L.length ? L.slice(0, fgt.n).map((r, i) => `<div class="fgt-row" data-fo="${esc(r.open)}" tabindex="0" role="button"><span class="fgt-no">${i + 1}</span><span class="fgt-cd">${esc(r.c)}</span><span class="fgt-nm"><b>${esc(r.n)}</b><small>${esc(r.g || '')}${r.g ? ' · ' : ''}Stopaj ${esc(r.tx)}</small>${meter(r)}</span><span class="fgt-rt">${bar(r.tl[pi], 'tl')}${bar(r.us[pi], 'us')}</span><div class="fgt-mini">${mini(r)}</div></div>`).join('') : '<p class="note">Sonuç yok.</p>';
  }
  $('#fgtMore').hidden = L.length <= fgt.n;
  const k0 = fgt.m === 'tefas' && all[0] ? all.reduce((a, r) => r.k > a ? r.k : a, '') : '';
  $('#fgtN').textContent = (fgt.m === 'tefas' ? `${all.length} fon. Getiriler KAP aylık raporlarındaki ay sonu fiyatlarından hesaplanır (son rapor ayı: ${k0}). Emeklilik (BEFAS) fonları KAP’ta portföy raporu yayınlamadığı için listede yok. ` : fgt.m === 'byf' ? `${all.length} borsa fonu, günlük kapanışlarla. Stopaj fon adına göre tahminidir. ` : `${all.length} ETF, günlük kapanışlarla. Yurt dışı kazancı beyanname ile vergilendirilir. `) + 'Risk sütunundaki * işaretli değerler son 1 yıl oynaklığından tahmin edilmiştir. Geçmiş getiri gelecekteki getirinin göstergesi değildir; yatırım tavsiyesi değildir.';
}
async function fgtShow() { fgtRender(); const m = fgt.m; await fgtLoad(m).catch(e => console.error(e)); if (m === fgt.m) fgtRender(); }
document.addEventListener('click', e => {
  const m = e.target.closest('#fgtM [data-m]'); if (m) { fgt.m = m.dataset.m; fgt.n = 50; $('#fgtS').value = ''; $$('#fgtM button').forEach(b => b.classList.toggle('on', b === m)); fgtShow(); return; }
  const fp = e.target.closest('#fgtP [data-fp]'); if (fp) { fgt.k = (fgt.k === 'rk' ? 'tl' : fgt.k.slice(0, 2)) + fp.dataset.fp; fgt.n = 50; fgtRender(); return; }
  const fc = e.target.closest('#fgtC [data-c]'); if (fc) { fgt.k = fc.dataset.c + (fgt.k === 'rk' ? 4 : fgt.k.slice(2)); fgtRender(); return; }
  if (e.target.closest('#fgtD')) { fgt.dir = -fgt.dir; fgtRender(); return; }
  const fv = e.target.closest('#fgtV [data-v]'); if (fv) { fgt.v = fv.dataset.v; fgtRender(); return; }
  const fr = e.target.closest('#fgtR [data-fo]'); if (fr) { openChart(fr.dataset.fo); return; }
  const h = e.target.closest('#fgtT [data-fk]'); if (h) { const k = h.dataset.fk; fgt.dir = fgt.k === k ? -fgt.dir : -1; fgt.k = k; fgtRender(); return; }
  if (e.target.closest('#fgtMore')) { fgt.n += 100; fgtRender(); return; }
  const r = e.target.closest('#fgtT [data-fo]'); if (r) openChart(r.dataset.fo);
});
{
  const el = $('#fon-getiri');
  if (el) {
    $('#fgtQ').addEventListener('input', () => { fgt.n = 50; fgtRender(); }); $('#fgtS').addEventListener('change', () => { fgt.n = 50; fgtRender(); });
    if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); fgtShow(); } }, { rootMargin: '300px' }); io.observe(el); }
  }
}
/* ======================= Sektörler, endüstriler, rotasyon ======================= */
const SEK_P = [['G', 'Günlük'], ['1H', '1 hafta'], ['1A', '1 ay'], ['3A', '3 ay'], ['6A', '6 ay'], ['YB', 'Yılbaşı'], ['1Y', '1 yıl']];
const sek = { m: 'us', v: 's', p: '1A', open: '' };
const sekRows = () => ((sek.m === 'bist' ? mkt.brows : mkt.rows) || []).filter(x => x.t === 'H' && x.cap > 0);
const sekCap = v => sek.m === 'bist' ? (v >= 1e6 ? F[2].format(v / 1e6) + ' tn ₺' : F[1].format(v / 1e3) + ' mr ₺') : fmtCap(v);
function sekGroups(key, p) {
  const G = {};
  sekRows().forEach(x => { const g = key(x); if (!g) return; const r = rowPer(x, p); const o = G[g] || (G[g] = { g, n: 0, cap: 0, w: 0, ws: 0, up: 0, k: 0, L: [] }); o.n++; o.cap += x.cap; o.L.push(x); if (r != null && isFinite(r)) { o.w += x.cap; o.ws += x.cap * r; o.k++; if (r > 0) o.up++; } });
  return Object.values(G).map(o => ({ ...o, r: o.w ? o.ws / o.w : null, br: o.k ? o.up / o.k * 100 : null }));
}
let sekInd = {};
function sekRender() {
  const box = $('#sekL'); if (!box) return;
  $('#sekP').hidden = sek.v === 'r';
  $('#sekP').innerHTML = SEK_P.map(([k, t]) => `<button type="button" data-sp="${k}" class="${sek.p === k ? 'on' : ''}">${t}</button>`).join('');
  if (!sekRows().length) { box.innerHTML = '<p class="note">Piyasa verisi yükleniyor…</p>'; return; }
  if (sek.v === 'r') return sekRot(box);
  const key = sek.v === 's' ? (x => secTr(x)) : (x => (sekInd[sek.m] || {})[x.s]);
  if (sek.v === 'i' && !sekInd[sek.m]) { box.innerHTML = '<p class="note">Endüstri listesi yükleniyor…</p>'; liveGet(`x/${sek.m}/x_industry.json`, 36e5).then(j => { sekInd[sek.m] = j || {}; sekRender(); }).catch(() => { sekInd[sek.m] = {}; sekRender(); }); return; }
  const L = sekGroups(key, sek.p).filter(o => o.n >= (sek.v === 'i' ? 2 : 1)).sort((a, b) => (b.r ?? -1e9) - (a.r ?? -1e9)), mx = Math.max(1, ...L.map(o => Math.abs(o.r || 0)));
  box.innerHTML = L.length ? `<div class="sek-l">${L.map((o, i) => { const top = o.L.slice().sort((a, b) => b.cap - a.cap).slice(0, 6); const op = sek.open === o.g;
    return `<div class="sek-r${op ? ' op' : ''}"><button type="button" class="sek-h" data-sg="${esc(o.g)}"><span class="sek-no">${i + 1}</span><span class="sek-n"><b>${esc(o.g)}</b><small>${o.n} şirket · ${sekCap(o.cap)}</small></span><span class="sek-b"><em><i class="${(o.r || 0) >= 0 ? 'up' : 'down'}" style="width:${(Math.abs(o.r || 0) / mx * 50).toFixed(1)}%;${(o.r || 0) >= 0 ? 'left:50%' : 'right:50%'}"></i></em></span><span class="sek-v ${(o.r || 0) >= 0 ? 'up' : 'down'}">${o.r == null ? '—' : fmtPct(o.r)}</span><span class="sek-br" title="Bu dönemde yükselen hisse oranı">${o.br == null ? '' : `<i style="width:${o.br.toFixed(0)}%"></i><small>%${F[0].format(o.br)} yükselen</small>`}</span></button>${op ? `<div class="sek-top5">${top.map(x => { const r = rowPer(x, sek.p); return `<button type="button" data-sch="${esc(sek.m === 'bist' ? 'BIST:' + x.s : x.s)}"><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n || ''))}</small><span class="${(r || 0) >= 0 ? 'up' : 'down'}">${r == null ? '—' : fmtPct(r)}</span></button>`; }).join('')}</div>` : ''}</div>`; }).join('')}</div>` : '<p class="note">Bu piyasada sektör bilgisi yok.</p>';
}
function sekRot(box) {
  const a = sekGroups(x => secTr(x), '3A'), b = sekGroups(x => secTr(x), '1A'), mk = arr => { let w = 0, s2 = 0; arr.forEach(o => { if (o.r != null) { w += o.w; s2 += o.ws; } }); return w ? s2 / w : 0; };
  const m3 = mk(a), m1 = mk(b), P = a.filter(o => o.r != null && o.n >= 3).map(o => { const y = b.find(z => z.g === o.g); return { g: o.g, x: o.r - m3, y: y && y.r != null ? y.r - m1 : 0, cap: o.cap }; });
  if (!P.length) { box.innerHTML = '<p class="note">Rotasyon için 1 ve 3 aylık getiri verisi henüz yok.</p>'; return; }
  const W = 640, H = 440, pad = 40, mx = Math.max(2, ...P.map(p => Math.abs(p.x))) * 1.15, my = Math.max(2, ...P.map(p => Math.abs(p.y))) * 1.15, cmax = Math.max(...P.map(p => p.cap));
  const X = v => W / 2 + v / mx * (W / 2 - pad), Y = v => H / 2 - v / my * (H / 2 - pad);
  const Q = [['Lider', W - pad - 6, pad + 14, 'end', '#16a34a'], ['Zayıflayan', W - pad - 6, H - pad - 6, 'end', '#d97706'], ['Geride', pad + 6, H - pad - 6, 'start', '#e5484d'], ['Toparlanan', pad + 6, pad + 14, 'start', '#2962ff']];
  const col = p => p.x >= 0 ? (p.y >= 0 ? '#16a34a' : '#d97706') : (p.y >= 0 ? '#2962ff' : '#e5484d');
  box.innerHTML = `<div class="sek-rot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sektör rotasyon haritası"><rect x="${W / 2}" y="${pad}" width="${W / 2 - pad}" height="${H / 2 - pad}" fill="rgba(22,163,74,.06)"/><rect x="${W / 2}" y="${H / 2}" width="${W / 2 - pad}" height="${H / 2 - pad}" fill="rgba(217,119,6,.06)"/><rect x="${pad}" y="${H / 2}" width="${W / 2 - pad}" height="${H / 2 - pad}" fill="rgba(229,72,77,.06)"/><rect x="${pad}" y="${pad}" width="${W / 2 - pad}" height="${H / 2 - pad}" fill="rgba(41,98,255,.06)"/>
    <line x1="${pad}" x2="${W - pad}" y1="${H / 2}" y2="${H / 2}" stroke="currentColor" opacity=".25"/><line y1="${pad}" y2="${H - pad}" x1="${W / 2}" x2="${W / 2}" stroke="currentColor" opacity=".25"/>
    ${Q.map(q => `<text x="${q[1]}" y="${q[2]}" text-anchor="${q[3]}" fill="${q[4]}" font-size="13" font-weight="800">${q[0]}</text>`).join('')}
    <text x="${W - pad}" y="${H / 2 - 6}" text-anchor="end" font-size="10" opacity=".55">3 ay: ortalamadan güçlü →</text><text x="${W / 2 + 6}" y="${pad - 8}" font-size="10" opacity=".55">↑ 1 ay: ivme</text>
    ${P.map(p => { const r = 5 + 13 * Math.sqrt(p.cap / cmax); return `<g><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${r.toFixed(1)}" fill="${col(p)}" fill-opacity=".75" stroke="#fff" stroke-width="1.5"><title>${esc(p.g)}: 3 ay ${fmtPct(p.x)} · 1 ay ${fmtPct(p.y)} (piyasaya göre)</title></circle><text x="${X(p.x).toFixed(1)}" y="${(Y(p.y) - r - 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600">${esc(p.g.length > 18 ? p.g.slice(0, 17) + '…' : p.g)}</text></g>`; }).join('')}</svg>
    <div class="sek-q">${Q.map(q => `<div><b style="color:${q[4]}">${q[0]}</b><span>${P.filter(p => col(p) === q[4]).map(p => esc(p.g)).join(', ') || '—'}</span></div>`).join('')}</div></div>`;
}
document.addEventListener('click', e => {
  const m = e.target.closest('#sekM [data-m]'); if (m) { sek.m = m.dataset.m; sek.open = ''; $$('#sekM button').forEach(b => b.classList.toggle('on', b === m)); sekRender(); return; }
  const v = e.target.closest('#sekV [data-v]'); if (v) { sek.v = v.dataset.v; sek.open = ''; $$('#sekV button').forEach(b => b.classList.toggle('on', b === v)); sekRender(); return; }
  const p = e.target.closest('#sekP [data-sp]'); if (p) { sek.p = p.dataset.sp; sekRender(); return; }
  const g = e.target.closest('#sekL [data-sg]'); if (g) { sek.open = sek.open === g.dataset.sg ? '' : g.dataset.sg; sekRender(); return; }
  const c = e.target.closest('#sekL [data-sch]'); if (c) openChart(c.dataset.sch);
});
{
  const el = $('#sektorler');
  if (el && window.IntersectionObserver) { let tm = null; const io = new IntersectionObserver(es => { if (!es.some(x => x.isIntersecting)) return; try { bvStart(); } catch (er) { /* yok */ } sekRender(); if (!tm) tm = setInterval(() => { if (!sekRows().length || el.classList.contains('open')) sekRender(); }, 3000); }, { rootMargin: '300px' }); io.observe(el); }
}
/* ======================= Büyük yatırımcıların portföyleri (SEC 13F; data/f13) ======================= */
const f13 = { j: null, d: {}, open: '', f: '' };
const f13Money = v => v >= 1e12 ? F[2].format(v / 1e12) + ' tn $' : v >= 1e9 ? F[1].format(v / 1e9) + ' mr $' : v >= 1e6 ? F[0].format(v / 1e6) + ' mn $' : F[0].format(v) + ' $';
const f13Date = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const F13_ST = { y: ['Yeni aldı', 'p'], a: ['Artırdı', 'p'], c: ['Azalttı', 'd'], s: ['', ''] };
const f13Nm = (n, t) => `${t ? `<b class="f13-t" data-f13ch="${esc(t)}">${esc(t)}</b>` : ''}<span>${esc(cleanCo(n).replace(/\b(INC|CORP|CO|LTD|PLC|COM|CL [A-C]|NEW|DEL)\b\.?/g, '').trim())}</span>`;
async function f13Load() {
  if (!f13.j) f13.j = await repoGet('data/f13/_list.json').catch(() => null) || { m: [] };
  f13Render();
}
function f13Render() {
  const j = f13.j, G = $('#f13G'); if (!G || !j) return;
  if (!j.m || !j.m.length) { G.innerHTML = '<p class="note">Portföy verisi SEC’ten ilk çekimde gelecek (SEC veri işi her iş günü çalışır).</p>'; $('#f13Cons').innerHTML = ''; return; }
  const nm = id => (j.m.find(m => m.id === id) || {}).n || id, who = L => L.map(id => nm(id).replace(/^.*\((.*)\)$/, '$1')).join(', ');
  const cons = (t, L, c) => L && L.length ? `<div class="f13-c"><h4>${t}</h4>${L.slice(0, 8).map(r => `<div class="f13-cr">${f13Nm(r[0], r[1])}<em class="${c}">${r[2].length} yatırımcı</em><small>${esc(who(r[2]))}</small></div>`).join('')}</div>` : '';
  $('#f13Cons').innerHTML = (j.buy && j.buy.length) || (j.sell && j.sell.length) ? `<div class="f13-cons">${cons('🟢 Birden çok büyük yatırımcının aldığı', j.buy, 'p')}${cons('🔴 Birden çok büyük yatırımcının sattığı', j.sell, 'd')}</div>` : '';
  G.innerHTML = j.m.map(m => `<button type="button" class="f13-card${f13.open === m.id ? ' on' : ''}" data-f13="${m.id}"><span class="f13-h"><b>${esc(m.n)}</b><small>${esc(m.d)}</small></span><span class="f13-s"><span><em>Portföy</em><b>${f13Money(m.tot)}</b></span><span><em>Hisse</em><b>${m.cnt}</b></span><span><em>Yeni</em><b class="up">${m.nb || 0}</b></span><span><em>Tamamen sattı</em><b class="down">${m.ns || 0}</b></span></span><span class="f13-top">${m.top.map(t => `<i><span>${esc(t[1] || cleanCo(t[0]).split(' ')[0])}</span><em style="width:${Math.min(100, t[2]).toFixed(1)}%"></em><b>%${F[1].format(t[2])}</b></i>`).join('')}</span><small class="f13-dt">${f13Date(m.date)} tarihli rapor</small></button>`).join('');
}
async function f13Open(id) {
  const D = $('#f13D'); f13.open = id; f13.f = ''; f13Render();
  D.hidden = false; D.innerHTML = '<p class="note">Portföy yükleniyor…</p>'; D.scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (!f13.d[id]) f13.d[id] = await repoGet(`data/f13/${id}.json`).catch(() => null);
  f13Detail();
}
function f13Detail() {
  const x = f13.d[f13.open], D = $('#f13D'); if (!x) { D.innerHTML = '<p class="note">Portföy alınamadı.</p>'; return; }
  const H = x.h.filter(r => !f13.f || (f13.f === 'p' ? r[6] === 'y' || r[6] === 'a' : r[6] === f13.f));
  const cnt = k => x.h.filter(r => k === 'p' ? r[6] === 'y' || r[6] === 'a' : r[6] === k).length;
  D.innerHTML = `<div class="f13-dh"><div><h3>${esc(x.n)}</h3><p class="mute">${f13Date(x.date)} raporu${x.prev ? ` · önceki: ${f13Date(x.prev)}` : ''} · toplam ${f13Money(x.tot)} · ${x.h.length} hisse</p></div><button type="button" class="btn ghost-d small" data-f13x="1">Kapat ✕</button></div>
  <div class="chips sm f13-f">${[['', 'Tümü', x.h.length], ['p', 'Aldıkları (yeni + artırdı)', cnt('p')], ['y', 'Yeni aldı', cnt('y')], ['c', 'Azalttı', cnt('c')], ['sold', 'Tamamen sattı', x.sold.length]].map(([k, t, n]) => `<button type="button" data-f13f="${k}" class="${f13.f === k ? 'on' : ''}">${t} <b>${n}</b></button>`).join('')}</div>
  <div class="scroll"><table class="pf-table f13-tbl"><thead><tr><th>#</th><th>Şirket</th><th class="num">Portföy payı</th><th class="num">Değer</th><th class="num">Adet</th><th class="num">Adet değişimi</th><th>Hareket</th></tr></thead><tbody>${f13.f === 'sold'
    ? x.sold.map((r, i) => `<tr><td>${i + 1}</td><td class="f13-n">${f13Nm(r[0], r[1])}</td><td class="num mute">—</td><td class="num">${f13Money(r[2])}</td><td class="num">${F[0].format(r[3])}</td><td class="num down">−%100</td><td><span class="f13-st d">Tamamen sattı</span></td></tr>`).join('')
    : H.map((r, i) => `<tr><td>${i + 1}</td><td class="f13-n">${f13Nm(r[0], r[1])}</td><td class="num"><span class="f13-pct"><em style="width:${Math.min(100, r[4] * 2).toFixed(1)}%"></em>%${F[2].format(r[4])}</span></td><td class="num">${f13Money(r[2])}</td><td class="num">${F[0].format(r[3])}</td><td class="num ${r[5] == null ? '' : r[5] >= 0 ? 'up' : 'down'}">${r[5] == null ? (r[6] === 'y' ? 'yeni' : '—') : fmtPct(r[5])}</td><td>${F13_ST[r[6]][0] ? `<span class="f13-st ${F13_ST[r[6]][1]}">${F13_ST[r[6]][0]}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-f13ch]'); if (t && t.closest('#buyuk-yatirimcilar')) { e.stopPropagation(); openChart(t.dataset.f13ch); return; }
  const c = e.target.closest('#f13G [data-f13]'); if (c) { f13Open(c.dataset.f13); return; }
  const f = e.target.closest('#f13D [data-f13f]'); if (f) { f13.f = f.dataset.f13f; f13Detail(); return; }
  if (e.target.closest('#f13D [data-f13x]')) { f13.open = ''; $('#f13D').hidden = true; f13Render(); }
});
{ const el = $('#buyuk-yatirimcilar'); if (el && window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); f13Load(); } }, { rootMargin: '300px' }); io.observe(el); } }
/* ======================= Mum ve formasyon rehberi =======================
   Şemalar sitenin kendi çizimidir. Mum: [açılış, kapanış, en yüksek, en düşük] (0-100); hl = vurgulanan son mum sayısı;
   af = formasyondan sonraki tipik yön (kesik çizgi). Grafik formasyonları: nokta dizisi + boyun çizgisi. */
const PT = [
  { n: 'Doji', g: 't', d: 0, c: [[82, 74, 84, 72], [74, 66, 76, 64], [66, 58, 68, 56], [57, 57, 65, 49]], hl: 1, af: 0,
    m: 'Açılış ve kapanış neredeyse aynı fiyatta. Gün içinde alıcılar da satıcılar da fiyatı bir yöne taşıyamadı: piyasa kararsız.',
    a: 'Tek başına al ya da sat sinyali değildir. Uzun bir yükseliş ya da düşüşün sonunda çıkarsa trendin yorulduğuna dair uyarıdır. Ertesi gün dojinin en yükseğinin üstünde kapanış yükselişe, en düşüğünün altında kapanış düşüşe doğru onay sayılır.' },
  { n: 'Çekiç', g: 't', d: 1, c: [[80, 72, 82, 70], [72, 63, 74, 61], [63, 55, 65, 53], [50, 54, 55, 30]], hl: 1, af: 1,
    m: 'Düşüşten sonra çıkan, küçük gövdeli ve alt fitili gövdesinin en az iki katı olan mum. Satıcılar fiyatı aşağı bastırdı ama alıcılar günü yukarıda kapattı.',
    a: 'Onay için ertesi günün çekicin kapanışının üstünde kapanmasını bekleyin. Zarar kesme (stop) genelde çekicin en düşük fiyatının biraz altına konur.' },
  { n: 'Ters çekiç', g: 't', d: 1, c: [[80, 72, 82, 70], [72, 63, 74, 61], [63, 55, 65, 53], [49, 52, 72, 48]], hl: 1, af: 1,
    m: 'Düşüşten sonra çıkan, uzun üst fitilli küçük gövdeli mum. Alıcılar ilk kez fiyatı yukarı itmeyi denedi; gün sonunda tutunamasalar da satış baskısı zayıflıyor olabilir.',
    a: 'Çekiçten daha zayıf bir işarettir; mutlaka ertesi gün güçlü bir yükselişle onay beklenir. Stop: ters çekicin en düşüğünün altı.' },
  { n: 'Asılı adam', g: 't', d: -1, c: [[30, 38, 40, 28], [38, 46, 48, 36], [46, 54, 56, 44], [62, 64, 65, 44]], hl: 1, af: -1,
    m: 'Çekiçle aynı şekil ama yükselişten sonra çıkar. Gün içinde sert satış geldi; alıcılar toparladı ama satıcıların ortaya çıktığını gösterir.',
    a: 'Uyarıdır, satış sinyali için ertesi günün asılı adamın gövdesinin altında kapanması beklenir. Elinde hisse olan stopunu yaklaştırabilir.' },
  { n: 'Kayan yıldız', g: 't', d: -1, c: [[30, 38, 40, 28], [38, 46, 48, 36], [46, 54, 56, 44], [60, 57, 80, 56]], hl: 1, af: -1,
    m: 'Yükselişten sonra çıkan, uzun üst fitilli ve gövdesi altta kalan mum. Fiyat yukarı gitti ama satıcılar günün sonunda geri bastırdı.',
    a: 'Ertesi gün düşüşle onaylanırsa kâr satışı ya da stop yükseltmek için işarettir. Açığa satış yapanlar stopu mumun en yükseğinin üstüne koyar.' },
  { n: 'Yutan boğa', g: 'c', d: 1, c: [[78, 70, 80, 68], [70, 62, 72, 60], [62, 55, 63, 53], [53, 66, 67, 52]], hl: 2, af: 1,
    m: 'Düşüşte kırmızı bir mumun ardından, onun gövdesini tamamen saran büyük yeşil mum. Alıcılar kontrolü bir günde geri aldı.',
    a: 'Güçlü dönüş mumlarındandır; yine de ertesi günün yükselişini görmek daha güvenlidir. Stop: iki mumun en düşük fiyatının altı. Hacimle gelirse daha anlamlıdır.' },
  { n: 'Yutan ayı', g: 'c', d: -1, c: [[30, 38, 40, 28], [38, 45, 47, 37], [45, 51, 53, 44], [53, 41, 54, 40]], hl: 2, af: -1,
    m: 'Yükselişte yeşil bir mumun ardından, onun gövdesini tamamen saran büyük kırmızı mum. Satıcılar alıcıları bir günde geri püskürttü.',
    a: 'Kâr realizasyonu ya da stop yükseltme işaretidir. Açığa satış yapan stopu iki mumun en yükseğinin üstüne koyar.' },
  { n: 'Boğa harami', g: 'c', d: 1, c: [[80, 72, 82, 70], [72, 64, 74, 62], [64, 44, 65, 43], [49, 54, 56, 48]], hl: 2, af: 1,
    m: '“Harami” Japoncada hamile demek: büyük kırmızı mumun gövdesinin içinde küçük bir mum. Düşüşün hızı kesiliyor.',
    a: 'Zayıf bir dönüş işaretidir; ancak ertesi gün büyük mumun gövdesinin üstüne çıkılırsa dikkate alınır. Stop: büyük mumun en düşüğünün altı.' },
  { n: 'Ayı harami', g: 'c', d: -1, c: [[30, 38, 40, 28], [38, 46, 48, 36], [46, 66, 67, 45], [61, 56, 62, 54]], hl: 2, af: -1,
    m: 'Büyük yeşil mumun gövdesinin içinde küçük bir mum. Yükselişin ivmesi kayboluyor.',
    a: 'Yükselişte temkinli olma işaretidir; büyük mumun gövdesinin altına inilirse satış baskısı artar.' },
  { n: 'Sabah yıldızı', g: 'c', d: 1, c: [[82, 74, 84, 72], [74, 54, 75, 53], [50, 48, 52, 45], [50, 66, 67, 49]], hl: 3, af: 1,
    m: 'Üç mumluk dip formasyonu: büyük kırmızı mum, küçük gövdeli kararsız mum (“yıldız”), sonra ilk mumun yarısından yukarıda kapanan yeşil mum.',
    a: 'Mum formasyonları içinde en güvenilir sayılanlardandır. Stop: yıldızın en düşüğünün altı.' },
  { n: 'Akşam yıldızı', g: 'c', d: -1, c: [[30, 38, 40, 28], [38, 58, 59, 37], [62, 64, 67, 60], [60, 44, 61, 43]], hl: 3, af: -1,
    m: 'Üç mumluk tepe formasyonu: büyük yeşil mum, küçük gövdeli yıldız, sonra ilk mumun yarısının altında kapanan kırmızı mum.',
    a: 'Yükselişin bittiğine dair güçlü uyarıdır. Stop: yıldızın en yükseğinin üstü.' },
  { n: 'Üç beyaz asker', g: 'c', d: 1, c: [[60, 52, 62, 50], [52, 44, 54, 42], [42, 51, 52, 41], [49, 59, 60, 48], [57, 68, 69, 56]], hl: 3, af: 1,
    m: 'Art arda, her biri bir öncekinin gövdesi içinde açılıp daha yukarıda kapanan üç güçlü yeşil mum. Alıcılar istikrarlı biçimde kontrolde.',
    a: 'Trend dönüşü ya da güçlenmesi işaretidir; ama fiyat kısa sürede çok yükseldiği için geri çekilme beklemek mantıklı olabilir.' },
  { n: 'Üç kara karga', g: 'c', d: -1, c: [[40, 48, 50, 38], [48, 56, 58, 46], [58, 49, 59, 48], [51, 41, 52, 40], [43, 32, 44, 31]], hl: 3, af: -1,
    m: 'Art arda, her biri bir öncekinin gövdesi içinde açılıp daha aşağıda kapanan üç güçlü kırmızı mum. Satıcılar ağır basıyor.',
    a: 'Elde hisse varsa riski azaltma işaretidir. Çok satılmış bölgede çıkarsa tepki yükselişleri de görülebilir.' },
  { n: 'İkili dip (W)', g: 'f', d: 1, f: [[0, 82], [18, 42], [34, 64], [50, 42], [66, 64]], nk: 64, af: 1,
    m: 'Fiyat aynı seviyeye iki kez iner ve iki kez tepki alır; “W” harfine benzer. Aradaki tepe boyun çizgisidir.',
    a: 'Formasyon, fiyat boyun çizgisinin üstünde kapanınca tamamlanır. Klasik hedef: boyun + (boyun − dip) kadar yukarısı. Stop: ikinci dibin altı.' },
  { n: 'İkili tepe (M)', g: 'f', d: -1, f: [[0, 30], [18, 70], [34, 48], [50, 70], [66, 48]], nk: 48, af: -1,
    m: 'Fiyat aynı seviyeyi iki kez dener ve geçemez; “M” harfine benzer. Aradaki dip boyun çizgisidir.',
    a: 'Boyun çizgisinin altında kapanış formasyonu tamamlar. Klasik hedef: boyun − (tepe − boyun). Elde hisse varsa stop boyunun altına çekilir.' },
  { n: 'TOBO', g: 'f', d: 1, f: [[0, 86], [12, 54], [24, 66], [38, 30], [52, 66], [64, 54], [76, 66]], nk: 66, af: 1, ns: 1,
    m: 'Ters omuz-baş-omuz: üç dip, ortadaki (baş) en derin. Uzun düşüşlerin sonunda görülen dönüş formasyonu.',
    a: 'Boyun çizgisinin yukarı kırılması beklenir. Hedef: baş ile boyun arasındaki mesafe kadar boyunun üstü. Stop: sağ omzun altı.' },
  { n: 'OBO', g: 'f', d: -1, f: [[0, 26], [12, 58], [24, 46], [38, 82], [52, 46], [64, 58], [76, 46]], nk: 46, af: -1, ns: 1,
    m: 'Omuz-baş-omuz: üç tepe, ortadaki (baş) en yüksek. Yükselişin bittiğine işaret eden klasik tepe formasyonu.',
    a: 'Boyun çizgisinin aşağı kırılması formasyonu tamamlar. Hedef: baş ile boyun arasındaki mesafe kadar boyunun altı. Stop: sağ omzun üstü.' },
];
const PT_ST = { G: '' };
function ptSvg(x) {
  const W = 240, Hh = 120, y = v => (110 - v).toFixed(1), up = 'var(--up,#16a34a)', dn = 'var(--down,#dc2626)', mu = 'var(--mute,#9ca3af)';
  let h = '', lx = 0, ly = 0;
  if (x.c) {
    const n = x.c.length, step = 28, x0 = 22;
    x.c.forEach(([o, c, hi, lo], i) => {
      const cx = x0 + i * step, on = i >= n - x.hl, col = c > o ? up : c < o ? dn : 'var(--ink,#111)';
      const top = Math.max(o, c), bot = Math.min(o, c);
      h += `<g opacity="${on ? 1 : 0.6}"><line x1="${cx}" x2="${cx}" y1="${y(hi)}" y2="${y(lo)}" stroke="${col}" stroke-width="1.6"/><rect x="${cx - 7}" y="${y(top)}" width="14" height="${Math.max(1.6, top - bot).toFixed(1)}" rx="1.5" fill="${col}"/></g>`;
      lx = cx; ly = c;
    });
    if (x.hl) { const a = x0 + (n - x.hl) * step - 12, b = lx + 12; h += `<rect x="${a}" y="6" width="${b - a}" height="108" rx="8" fill="none" stroke="var(--accent,#2962ff)" stroke-dasharray="3 3" opacity=".55"/>`; }
  } else {
    const pts = x.f.map(([px, v]) => [14 + px * 1.9, v]);
    h += `<line x1="8" x2="${14 + 76 * 1.9 + 10}" y1="${y(x.nk)}" y2="${y(x.nk)}" stroke="${mu}" stroke-dasharray="4 3"/><text x="${14 + 76 * 1.9 + 12}" y="${(+y(x.nk) + 3).toFixed(1)}" font-size="9" fill="${mu}">boyun</text>`;
    h += `<polyline points="${pts.map(([a, v]) => a + ',' + y(v)).join(' ')}" fill="none" stroke="var(--ink,#111)" stroke-width="2.2" stroke-linejoin="round"/>`;
    [lx, ly] = pts[pts.length - 1];
  }
  // formasyondan sonra tipik yön
  if (x.af) {
    const tx = Math.min(W - 10, lx + 70), tv = Math.max(8, Math.min(104, ly + x.af * 34)), col = x.af > 0 ? up : dn;
    h += `<path d="M${lx},${y(ly)} L${tx},${y(tv)}" stroke="${col}" stroke-width="2.2" stroke-dasharray="5 4" fill="none"/><path d="M${tx},${y(tv)} l${-9},${x.af > 0 ? 2 : -2} l${4},${x.af > 0 ? 7 : -7}z" fill="${col}"/>`;
  } else {
    h += `<path d="M${lx + 6},${y(ly)} l50,-26" stroke="${mu}" stroke-width="1.8" stroke-dasharray="4 4"/><path d="M${lx + 6},${y(ly)} l50,26" stroke="${mu}" stroke-width="1.8" stroke-dasharray="4 4"/><text x="${lx + 60}" y="${y(ly)}" font-size="16" font-weight="700" fill="${mu}" dominant-baseline="middle">?</text>`;
  }
  return `<svg class="pt-svg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(x.n)} şeması">${h}</svg>`;
}
const ptPct = v => v == null ? '—' : (v > 0 ? '+' : '') + v.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + '%';
function ptStats(x, S) {
  const p = S && S.p && S.p[x.n];
  if (!p) return x.ns ? '<div class="pt-st"><b>BIST’te sonra ne olmuş?</b><p class="mute">Bu formasyon için otomatik istatistik tutulmuyor (çizimi yoruma açık).</p></div>' : '<div class="pt-st"><p class="mute">İstatistikler hazırlanıyor…</p></div>';
  const B = S.base || {}, rows = ['5', '10', '20'].map(h => {
    const a = p.s[h], b = B[h]; if (!a) return '';
    const good = x.d > 0 ? a.up : x.d < 0 ? 100 - a.up : a.up;
    const bg = b ? (x.d < 0 ? 100 - b.up : b.up) : null;
    return `<tr><td>${h} gün</td><td class="num"><span class="${a.m >= 0 ? 'up-t' : 'down-t'}">${ptPct(a.m)}</span></td><td class="num">%${good.toLocaleString('tr-TR', { maximumFractionDigits: 0 })}</td><td class="num mute">${b ? ptPct(b.m) + ' · %' + bg.toFixed(0) : '—'}</td></tr>`;
  }).join('');
  const a10 = p.s['10'], b10 = B['10'];
  let v = '';
  if (a10 && b10) {
    const df = a10.m - b10.m, sg = x.d >= 0 ? df : -df;
    v = x.d === 0 ? 'Doji sonrası getiri normal günlerden pek farklı değil: yön vermez, ertesi mumun onayını bekleyin.'
      : sg >= 0.4 ? `Normal günlere göre ${x.d > 0 ? 'daha iyi' : 'daha zayıf'} gitmiş (10 günde ${ptPct(df)} fark): beklenen yönde bir eğilim var, ama tek başına yeterli değil.`
      : sg <= -0.4 ? 'Beklenenin tersine, normal günlerden farkı ters yönde: BIST’te bu mum tek başına güvenilir olmamış.'
      : 'Normal günlerden farkı küçük: tek başına işlem sebebi değil, onay ve destek/direnç ile birlikte değerlendirin.';
  }
  const lab = x.d > 0 ? 'Yükselen' : x.d < 0 ? 'Düşen' : 'Yükselen';
  return `<div class="pt-st"><b>Borsa İstanbul’da sonra ne olmuş?</b><small>${S.years} yıl · ${S.stocks} hisse · ${p.n.toLocaleString('tr-TR')} örnek</small>
    <table><thead><tr><th></th><th class="num">Ort. getiri</th><th class="num">${lab}</th><th class="num">Normal gün</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="pt-v">${v}</p>${p.ex && p.ex.length ? `<button type="button" class="btn ghost-d small" data-ptex="${esc(x.n)}">Gerçek örnekleri göster</button><div class="pt-ex" data-ptexb="${esc(x.n)}"></div>` : ''}</div>`;
}
async function ptExamples(name, box) {
  const S = await ptLoad(), p = S && S.p && S.p[name]; if (!p) return;
  box.innerHTML = '<p class="mute">Yükleniyor…</p>';
  const out = await Promise.all(p.ex.map(async ([sym, day, r10]) => {
    const h = await loadBH(sym).catch(() => null); if (!h || !h.o) return '';
    const i = h.t.indexOf(day); if (i < 0) return '';
    const a = Math.max(0, i - 25), b = Math.min(h.c.length - 1, i + 12), ix = []; for (let k = a; k <= b; k++) ix.push(k);
    const hi = Math.max(...ix.map(k => h.h[k])), lo = Math.min(...ix.map(k => h.l[k])), W = 240, Hh = 110, sx = (W - 16) / ix.length, y = v => (8 + (hi - v) / (hi - lo || 1) * (Hh - 16)).toFixed(1);
    let g = '';
    ix.forEach((k, j) => { const cx = 8 + j * sx + sx / 2, o = h.o[k], c = h.c[k], col = c >= o ? 'var(--up,#16a34a)' : 'var(--down,#dc2626)', on = k === i;
      g += `<g opacity="${k > i ? 0.95 : on ? 1 : 0.55}"><line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(h.h[k])}" y2="${y(h.l[k])}" stroke="${col}"/><rect x="${(cx - sx * 0.32).toFixed(1)}" y="${y(Math.max(o, c))}" width="${(sx * 0.64).toFixed(1)}" height="${Math.max(1, Math.abs(+y(o) - +y(c))).toFixed(1)}" fill="${col}"/></g>`;
      if (on) g += `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="2" y2="${Hh - 2}" stroke="var(--accent,#2962ff)" stroke-dasharray="3 3"/>`; });
    const dt = new Date(day * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
    return `<button type="button" class="pt-exc" data-ptsym="${esc(sym)}" title="${esc(sym)} grafiğini aç"><span><b>${esc(sym)}</b><small>${dt}</small><em class="${r10 >= 0 ? 'up-t' : 'down-t'}">10 gün sonra ${ptPct(r10)}</em></span><svg viewBox="0 0 ${W} ${Hh}" aria-hidden="true">${g}</svg></button>`;
  }));
  box.innerHTML = out.join('') || '<p class="mute">Örnek grafikleri şu an yüklenemedi.</p>';
}
const ptLoad = () => memo('ptst', () => liveGet('pattern_stats.json', 36e5).catch(() => null));
async function ptRender() {
  const g = $('#ptGrid'); if (!g) return;
  const S = await ptLoad();
  $$('#ptG button').forEach(b => b.classList.toggle('on', b.dataset.g === PT_ST.G));
  g.innerHTML = PT.filter(x => !PT_ST.G || x.g === PT_ST.G).map(x => `<article class="pt-card" id="pt-${esc(x.n.replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ]/g, ''))}">
    <header><h3>${esc(x.n)}</h3><span class="pt-tag ${x.d > 0 ? 'up' : x.d < 0 ? 'dn' : ''}">${x.d > 0 ? 'Yükseliş işareti' : x.d < 0 ? 'Düşüş işareti' : 'Kararsızlık'}</span></header>
    ${ptSvg(x)}
    <p><b>Ne anlama gelir?</b> ${esc(x.m)}</p>
    <p><b>Nasıl hareket edilir?</b> ${esc(x.a)}</p>
    ${ptStats(x, S)}</article>`).join('');
}
$('#ptG').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; PT_ST.G = b.dataset.g; ptRender(); });
$('#ptGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-ptex]'); if (b) { const box = $(`[data-ptexb="${CSS.escape(b.dataset.ptex)}"]`); b.remove(); ptExamples(b.dataset.ptex, box); return; }
  const c = e.target.closest('[data-ptsym]'); if (c) openChart('BIST:' + c.dataset.ptsym);
});
{ const el = $('#formasyonlar'); if (el && window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); ptRender(); } }, { rootMargin: '300px' }); io.observe(el); } else ptRender(); }
/* ======================= İzleme listeleri (birden çok liste; "Favoriler" ana listesi favori panelidir) ======================= */
const WL_KEY = 'pvx.wl';
const WL_DEF = [
  ['bist', 'Borsa İstanbul', ['b:THYAO', 'b:ASELS', 'b:GARAN', 'b:BIMAS', 'b:KCHOL', 'b:TUPRS', 'f:XU100']],
  ['abd', 'ABD hisseleri', ['u:AAPL', 'u:NVDA', 'u:MSFT', 'u:AMZN', 'u:GOOGL', 'u:META', 'u:TSLA']],
  ['etf', 'ETF’ler', ['u:SPY', 'u:QQQ', 'u:VOO', 'u:SCHD', 'u:GLD', 'u:IBIT', 'u:SMH']],
  ['fon', 'Fonlar', ['t:AFT', 't:TTE', 't:MAC', 't:IPB', 't:YAY', 'b:GLDTR']],
  ['kripto', 'Kripto', ['c:BTC', 'c:ETH', 'c:SOL', 'c:XRP', 'c:BNB']],
];
const wl = (() => { let o = null; try { o = JSON.parse(localStorage.getItem(WL_KEY)); } catch { /* yok */ }
  if (!o || !Array.isArray(o.l)) o = { cur: 'fav', l: WL_DEF.map(([id, n, k]) => ({ id, n, k: k.slice() })) };
  return Object.assign(o, { v: o.v || 'gen', ed: false }); })();
const wlSave = () => { try { localStorage.setItem(WL_KEY, JSON.stringify({ cur: wl.cur, l: wl.l, v: wl.v })); } catch { /* özel mod */ } };
const wlList = () => wl.cur === 'fav' ? { id: 'fav', n: '★ Favoriler', k: favs } : (wl.l.find(x => x.id === wl.cur) || wl.l[0]);
const WL_V = [
  ['gen', 'Genel', [['p', 'Fiyat'], ['c', 'Değişim'], ['cap', 'Piyasa değeri'], ['pe', 'F/K'], ['tv', 'İşlem değeri'], ['sec', 'Sektör']]],
  ['per', 'Performans', [['p', 'Fiyat'], ['c', 'Bugün'], ['1H', '1 hafta'], ['1A', '1 ay'], ['YB', 'Yılbaşı'], ['1Y', '1 yıl'], ['3Y', '3 yıl'], ['5Y', '5 yıl']]],
  ['tem', 'Temettü', [['p', 'Fiyat'], ['dy', 'Temettü verimi'], ['dps', 'Hisse başı temettü'], ['payout', 'Dağıtım oranı']]],
  ['tml', 'Temeller', [['p', 'Fiyat'], ['pe', 'F/K'], ['pb', 'PD/DD'], ['roe', 'Özkaynak kârlılığı'], ['nm', 'Net marj'], ['revg', 'Satış büyümesi'], ['rec', 'Analist']]],
];
function wlRow(k) {
  const t = k[0], s = k.slice(2);
  if (t === 'b' || t === 'f') return (mkt.brows || []).find(r => r.s === s) || null;
  if (t === 'u') return (mkt.rows || []).find(r => r.s === s) || null;
  if (t === 'c') return cRows().find(r => r.s === s) || null;
  return null;
}
function wlVal(k, c) {
  const t = k[0], s = k.slice(2), x = wlRow(k), info = favInfo(k);
  if (c === 'p') return info.p == null ? null : [info.p, info.cur];
  if (c === 'c') return t === 't' ? null : info.c;
  if (['1H', '1A', 'YB', '1Y', '3Y', '5Y'].includes(c)) {
    if (t === 'x') { const v = mkt.bist && mkt.bist.fx && mkt.bist.fx[s], P = mkt.bist && mkt.bist.periods || [], i = P.indexOf(c); return v && i >= 0 ? v[2 + i] ?? null : null; }
    if (t === 't') { const f = fgtMap()[s]; const i = { '1A': 0, YB: 3, '1Y': 4, '3Y': 5, '5Y': 6 }[c]; return f && i != null ? f.tl[i] : null; }
    if (!x) return null;
    if (c === '3Y' || t === 'c' && (c === 'YB' || c === '5Y')) return null;
    return rowPer(x, c);
  }
  if (c === 'sec') return x && x.sec ? secTr(x) : null;
  if (!x) return null;
  try { return bvVal(x, c); } catch { return null; }
}
function wlCell(k, c) {
  const v = wlVal(k, c), x = wlRow(k);
  if (v == null || v === '') return '<td class="num"><span class="mute">—</span></td>';
  if (c === 'p') return `<td class="num"><b>${v[1] === '$' ? '$' : ''}${fmtPx(v[0])}${v[1] === '₺' ? ' ₺' : ''}</b></td>`;
  if (c === 'sec') return `<td>${esc(v)}</td>`;
  if (['c', '1H', '1A', 'YB', '1Y', '3Y', '5Y'].includes(c)) return `<td class="num"><span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span></td>`;
  return `<td class="num">${x && MET[c] ? fmtMet(c, v, x) : esc(String(v))}</td>`;
}
function wlRender() {
  const sel = $('#wlSel'); if (!sel) return;
  const L = wlList();
  sel.innerHTML = `<option value="fav"${wl.cur === 'fav' ? ' selected' : ''}>★ Favoriler (${favs.length})</option>` + wl.l.map(x => `<option value="${esc(x.id)}"${x.id === wl.cur ? ' selected' : ''}>${esc(x.n)} (${x.k.length})</option>`).join('');
  $('#wlV').innerHTML = WL_V.map(v => `<button type="button" data-wv="${v[0]}" class="${v[0] === wl.v ? 'on' : ''}">${v[1]}</button>`).join('');
  $('#wlEd').classList.toggle('on', wl.ed); $('#wlEd').textContent = wl.ed ? '✓ Bitti' : '✎ Düzenle';
  const V0 = WL_V.find(v => v[0] === wl.v) || WL_V[0];
  const need = [];
  if (L.k.some(k => k[0] === 'u') && !mkt.fund) need.push(loadFund('us'));
  if (L.k.some(k => k[0] === 'b' || k[0] === 'f') && !mkt.bfund) need.push(loadFund('bist'));
  if (need.length && !wlRender.wait) { wlRender.wait = 1; Promise.all(need).catch(() => null).then(() => { wlRender.wait = 0; wlRender(); }); }
  // listedeki hiçbir sembolde verisi olmayan sütun gösterilmez (ör. kriptoda F/K)
  const cols = V0[2].filter(([c]) => c === 'p' || !L.k.length || L.k.some(k => { const v = wlVal(k, c); return v != null && v !== ''; }));
  const V = [V0[0], V0[1], cols], hid = V0[2].length - cols.length;
  $('#wlH').innerHTML = `<tr><th class="wl-s">Sembol</th>${V[2].map(([, l]) => `<th class="num">${l}</th>`).join('')}${wl.ed ? '<th></th>' : ''}</tr>`;
  $('#wlB').innerHTML = L.k.length ? L.k.map((k, i) => { const f = favInfo(k);
    return `<tr data-wk="${esc(k)}" tabindex="0"><td class="wl-s"><span class="wl-sy">${f.icon || ''}<span><b>${esc(f.s)}</b><small>${esc(f.n || f.g || '')}</small></span></span></td>${V[2].map(([c]) => wlCell(k, c)).join('')}${wl.ed ? `<td class="wl-act"><button type="button" data-wup="${i}" aria-label="Yukarı">↑</button><button type="button" data-wdel="${esc(k)}" aria-label="Çıkar">✕</button></td>` : ''}</tr>`; }).join('')
    : `<tr><td colspan="${V[2].length + 2}" class="note">Bu liste boş. Yukarıdaki kutuya sembol yazıp ekleyin.</td></tr>`;
  if (hid && L.k.length && !need.length) $('#wlB').insertAdjacentHTML('beforeend', `<tr><td colspan="${V[2].length + 2}" class="note">Bu listedeki semboller için verisi olmayan ${hid} sütun gizlendi${L.k.every(k => k[0] === 'c' || k[0] === 't') ? ' (kripto paralarda ve fonlarda temettü, F/K gibi şirket verileri olmaz)' : ''}.</td></tr>`);
  if (wl.ed && wl.cur !== 'fav') $('#wlB').insertAdjacentHTML('beforeend', `<tr><td colspan="${V[2].length + 2}"><button type="button" class="btn ghost-d small" data-wren="1">Listenin adını değiştir</button> <button type="button" class="btn ghost-d small" data-wdl="1">Listeyi sil</button></td></tr>`);
  if (L.k.some(k => k[0] === 't') && !fgt.rows.tefas && !fgt.busy.tefas) fgtLoad('tefas').then(() => { fgt.map = null; wlRender(); }).catch(() => null);
}
const wlSetKeys = a => { const L = wlList(); if (L.id === 'fav') { favs = a; favSave(); renderFav(); } else { L.k = a; wlSave(); } };
$('#wlSel').addEventListener('change', e => { wl.cur = e.target.value; wlSave(); wlRender(); });
$('#wlV').addEventListener('click', e => { const b = e.target.closest('[data-wv]'); if (b) { wl.v = b.dataset.wv; wlSave(); if (wl.v !== 'gen') bvStart(); wlRender(); } });
$('#wlEd').addEventListener('click', () => { wl.ed = !wl.ed; wlRender(); });
$('#wlNew').addEventListener('click', () => { const n = (prompt('Yeni listenin adı:', 'Yeni liste') || '').trim(); if (!n) return; const id = 'l' + Date.now().toString(36); wl.l.push({ id, n: n.slice(0, 40), k: [] }); wl.cur = id; wlSave(); wlRender(); $('#wlQ').focus(); });
$('#wlQ').addEventListener('input', e => { const L = wlList(); $('#wlRes').innerHTML = favCands(e.target.value, 1).filter(c => !L.k.includes(c[0])).map(([k, sy, n]) => `<li><button type="button" data-wadd="${esc(k)}"><b>${esc(sy)}</b><small>${esc(n)}</small></button></li>`).join(''); });
document.addEventListener('click', e => {
  const W = e.target.closest('#izleme'); if (!W) return;
  const a = e.target.closest('[data-wadd]'); if (a) { const L = wlList(); if (!L.k.includes(a.dataset.wadd)) wlSetKeys(L.k.concat([a.dataset.wadd])); $('#wlQ').value = ''; $('#wlRes').innerHTML = ''; wlRender(); return; }
  const d = e.target.closest('[data-wdel]'); if (d) { wlSetKeys(wlList().k.filter(k => k !== d.dataset.wdel)); wlRender(); return; }
  const u = e.target.closest('[data-wup]'); if (u) { const i = +u.dataset.wup, a2 = wlList().k.slice(); if (i > 0) { [a2[i - 1], a2[i]] = [a2[i], a2[i - 1]]; wlSetKeys(a2); wlRender(); } return; }
  if (e.target.closest('[data-wren]')) { const L = wlList(), n = (prompt('Listenin yeni adı:', L.n) || '').trim(); if (n) { L.n = n.slice(0, 40); wlSave(); wlRender(); } return; }
  if (e.target.closest('[data-wdl]')) { const L = wlList(); if (confirm(`“${L.n}” listesi silinsin mi?`)) { wl.l = wl.l.filter(x => x !== L); wl.cur = 'fav'; wlSave(); wlRender(); } return; }
  const r = e.target.closest('#wlB tr[data-wk]'); if (r && !wl.ed && !e.target.closest('button')) {
    const k = r.dataset.wk, t = k[0], sy = k.slice(2);
    if (t === 't') openFund(sy); else if (t === 'b' || t === 'f') openBist(sy); else if (t === 'u') openSym(sy); else if (t === 'c') openChart(`BINANCE:${sy}USDT`); else if (WX_IDX[sy]) openChart(WX_IDX[sy][1]); else openChart(FX_TVS[sy] || (FX_TV[sy] || 'FX_IDC:') + sy);
  }
});
{ const el = $('#izleme'); if (el && window.IntersectionObserver) { let tm = null; const io = new IntersectionObserver(es => { const on = es.some(x => x.isIntersecting); clearInterval(tm); if (on) { bvStart(); wlRender(); tm = setInterval(() => { if (document.visibilityState === 'visible') wlRender(); }, 10000); } }, { rootMargin: '200px' }); io.observe(el); } }
/* ======================= Notlarım (yalnızca bu cihazda) ======================= */
const notGet = () => store.get('pvx.notes', []) || [];
function notPx(sym) {
  const s = sym.replace(/^(BIST:|BINANCE:)/, '').replace(/USDT$/, '');
  const b = mkt.bist && mkt.bist.q && mkt.bist.q[s]; if (b) return [b[0], '₺', 'BIST:' + s];
  const u = (mkt.rows || []).find(x => x.s === s); if (u) return [u.p, '$', s];
  if (prices[s] && prices[s].p) return [prices[s].p, '$', 'BINANCE:' + s + 'USDT'];
  return [null, '', s];
}
function notRender() {
  const box = $('#notL'); if (!box) return;
  const q = ($('#notQ').value || '').toLocaleUpperCase('tr'), L = notGet().filter(n => !q || n.s.includes(q) || n.t.toLocaleUpperCase('tr').includes(q));
  box.innerHTML = L.length ? L.map(n => { const [p, c, ch] = notPx(n.s), d = p && n.p ? (p / n.p - 1) * 100 : null;
    return `<div class="not-r"><div class="not-h"><button type="button" class="not-s" data-nch="${esc(ch)}">${esc(n.s)}</button><small>${new Date(n.d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}${n.p ? ` · o gün ${fmtPx(n.p)} ${n.c || ''}` : ''}</small>${d == null ? '' : `<span class="chg ${d >= 0 ? 'up' : 'down'}">${fmtPct(d)} o günden bu yana</span>`}<button type="button" class="not-x" data-nx="${n.id}" aria-label="Notu sil">✕</button></div><p>${esc(n.t).replace(/\n/g, '<br>')}</p></div>`; }).join('') : `<p class="note">${notGet().length ? 'Aramaya uyan not yok.' : 'Henüz not yok. İlk notunuzu yukarıdan ekleyin.'}</p>`;
}
{
  const f = $('#notF');
  if (f) {
    f.addEventListener('submit', e => { e.preventDefault(); const s = $('#notS').value.trim().toLocaleUpperCase('tr').replace(/\s+/g, ''), t = $('#notT').value.trim(); if (!s || !t) return; const [p, c] = notPx(s);
      const L = notGet(); L.unshift({ id: Date.now().toString(36), s, t, d: Date.now(), p, c }); store.set('pvx.notes', L.slice(0, 500)); $('#notT').value = ''; notRender(); });
    $('#notQ').addEventListener('input', notRender);
    $('#notL').addEventListener('click', e => { const x = e.target.closest('[data-nx]'); if (x) { if (confirm('Bu not silinsin mi?')) { store.set('pvx.notes', notGet().filter(n => n.id !== x.dataset.nx)); notRender(); } return; } const c = e.target.closest('[data-nch]'); if (c) openChart(c.dataset.nch); });
    $('#notS').addEventListener('focus', () => { const L = [...(mkt.brows || []).filter(x => x.t === 'H').map(x => x.s), ...(mkt.rows || []).slice(0, 800).map(x => x.s), ...Object.keys(prices).slice(0, 300)]; $('#symList2').innerHTML = [...new Set(L)].map(x => `<option value="${esc(x)}">`).join(''); }, { once: true });
    if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) notRender(); }); io.observe($('#notlar')); }
  }
}
/* ======================= Radar: mum taraması ======================= */
const RDR_S = { sq: ['Sıkışma', 'n'], br: ['Direnç kırdı', 'p'], bd: ['Destek kırdı', 'd'], tr: ['Dipte tuzak · dönüş', 'p'], vu: ['Hacim patlaması ▲', 'p'], vd: ['Hacim patlaması ▼', 'd'] };
const rdr = { m: 'kr', t: '240', f: '', kr: {}, j: null, busy: false };
// sinyaller (scripts/radar.py ile aynı kurallar): son 20 mumun tepesi/dibi, Bollinger genişliği, hacim katı
function rdrSig(o, h, l, c, v) {
  const n = c.length; if (n < 30) return null;
  const i = n - 1, L = 20, hh = Math.max(...h.slice(i - L, i)), ll = Math.min(...l.slice(i - L, i)), sig = [];
  const bw = [];
  for (let k = Math.max(L, n - 120); k < n; k++) { const w = c.slice(k - L + 1, k + 1), m = w.reduce((a, b) => a + b, 0) / L, sd = Math.sqrt(w.reduce((a, b) => a + (b - m) * (b - m), 0) / L); bw.push(m ? 4 * sd / m : 0); }
  if (bw.length >= 40 && bw[bw.length - 1] <= bw.slice().sort((a, b) => a - b)[Math.max(0, Math.floor(bw.length / 10) - 1)]) sig.push('sq');
  if (c[i] > hh && c[i] > o[i]) sig.push('br'); else if (c[i] < ll && c[i] < o[i]) sig.push('bd'); else if (l[i] < ll && c[i] > ll && c[i] > o[i]) sig.push('tr');
  const vv = v.slice(i - L, i).filter(x => x); let vx = null;
  if (v[i] && vv.length >= 10) { const av = vv.reduce((a, b) => a + b, 0) / vv.length; vx = av ? v[i] / av : null; if (vx >= 3) sig.push(c[i] >= o[i] ? 'vu' : 'vd'); }
  if (!sig.length) return null;
  return [c[i], (c[i] / (c[i - 1] || c[i]) - 1) * 100, sig, vx];
}
const RDR_BN = { 15: '15m', 60: '1h', 240: '4h', D: '1d' }, RDR_OK = { 15: '15m', 60: '1H', 240: '4H', D: '1Dutc' };
async function rdrKline(s, t) {
  try { const a = await binance(`/api/v3/klines?symbol=${s}USDT&interval=${RDR_BN[t]}&limit=150`); if (Array.isArray(a) && a.length > 30) return a.map(r => [+r[1], +r[2], +r[3], +r[4], +r[7]]); } catch { /* Binance yok */ }
  try { const r = await fetchT(`https://www.okx.com/api/v5/market/candles?instId=${s}-USDT&bar=${RDR_OK[t]}&limit=150`, 8000); const j = await r.json(); if (j && Array.isArray(j.data) && j.data.length > 30) return j.data.slice().reverse().map(x => [+x[1], +x[2], +x[3], +x[4], +x[7]]); } catch { /* OKX yok */ }
  return null;
}
async function rdrCrypto(t, force) {
  const c0 = rdr.kr[t]; if (!force && c0 && Date.now() - c0.at < 12e4) return c0.rows;
  const STB = /^(USDT|USDC|FDUSD|TUSD|DAI|USDP|BUSD|USDE|EUR|TRY|USD1|PYUSD|XUSD|BFUSD)$/;
  const L = Object.keys(prices).filter(x => !STB.test(x) && prices[x].q).sort((a, b) => (prices[b].q || 0) - (prices[a].q || 0)).slice(0, 80);
  const rows = []; let k = 0, ok = 0;
  const work = async () => { while (k < L.length) { const s = L[k++]; const b = await rdrKline(s, t); if (!b) continue; ok++; const r = rdrSig(b.map(x => x[0]), b.map(x => x[1]), b.map(x => x[2]), b.map(x => x[3]), b.map(x => x[4])); if (r) rows.push([s, 'BINANCE:' + s + 'USDT', coinName(s), ...r]); } };
  await Promise.all([work(), work(), work(), work(), work(), work()]);
  rdr.kr[t] = { at: Date.now(), rows, n: L.length, ok };
  return rows;
}
async function rdrLoad(force) {
  const box = $('#rdrL'); if (!box || rdr.busy) return;
  rdr.busy = true; const m = rdr.m, t = rdr.t;
  if (!(m === 'kr' && rdr.kr[t] && !force)) box.innerHTML = '<p class="note">Piyasa mumları taranıyor…</p>';
  try {
    let rows = [], meta = '';
    if (m === 'kr') { rows = await rdrCrypto(t, force); const c = rdr.kr[t]; meta = `${c.ok}/${c.n} coin tarandı · canlı`; if (!c.ok) meta = 'Kripto mum verisine ulaşılamadı (Binance ve OKX).'; }
    else {
      if (!rdr.j || force || Date.now() - rdr.j.at > 3e5) { const j = await liveGet('radar.json', 3e5); rdr.j = { at: Date.now(), d: j }; }
      const d = rdr.j.d; rows = d && d.m && d.m[m] ? d.m[m][t] || [] : [];
      meta = d && d.t ? `Son tarama: ${agoTr(Date.parse(d.t) / 1000)}${m === 'bist' ? ' · ≥15 dk gecikmeli' : ''}` : 'Tarama verisi henüz yok; veri işi yarım saatte bir günceller.';
    }
    if (m !== rdr.m || t !== rdr.t) return;
    rdr.rows = rows; rdr.meta = meta; rdrRender();
  } finally { rdr.busy = false; if (m !== rdr.m || t !== rdr.t) rdrLoad(); }
}
function rdrRender() {
  const rows = rdr.rows || [], cnt = {}; rows.forEach(r => r[5].forEach(g => { const k = g === 'vd' ? 'vu' : g; cnt[k] = (cnt[k] || 0) + 1; }));
  const F0 = [['', 'Tümü', rows.length], ['br', 'Direnç kırdı'], ['tr', 'Dipte tuzak'], ['sq', 'Sıkışma'], ['vu', 'Hacim patlaması'], ['bd', 'Destek kırdı']];
  $('#rdrF').innerHTML = F0.map(([k, n, c]) => `<button type="button" class="${rdr.f === k ? 'on' : ''}" data-rf="${k}">${n} <b>${c ?? cnt[k] ?? 0}</b></button>`).join('');
  const L = rows.filter(r => !rdr.f || r[5].includes(rdr.f) || (rdr.f === 'vu' && r[5].includes('vd')))
    .sort((a, b) => b[5].length - a[5].length || Math.abs(b[4]) - Math.abs(a[4])).slice(0, 80);
  const lg = r => rdr.m === 'kr' ? logo(r[0], true, 'sm') : rdr.m === 'bist' ? bLogo(r[0], mkt.bist && mkt.bist.n && mkt.bist.n[r[0]] && mkt.bist.n[r[0]][2], 'sm') : rdr.m === 'us' ? logo(r[0], false, 'sm') : `<span class="gw-ic">${esc(r[0].slice(0, 3))}</span>`;
  $('#rdrL').innerHTML = (L.length ? `<div class="rdr-l">${L.map(r => `<button type="button" class="rdr-r" data-rch="${esc(r[1])}">${lg(r)}<span class="rdr-n"><b>${esc(r[0])}</b><small>${r[2] && r[2] !== r[0] ? esc(cleanCo(r[2])) : ''}</small></span><span class="rdr-g">${r[5].map(g => `<i class="${RDR_S[g][1]}">${RDR_S[g][0]}</i>`).join('')}${r[6] >= 1.5 ? `<em>Hacim ${F[1].format(r[6])}x</em>` : ''}</span><span class="rdr-p">${fmtPx(r[3])}<span class="chg ${r[4] >= 0 ? 'up' : 'down'}">${fmtPct(r[4])}</span></span></button>`).join('')}</div>`
    : `<p class="note">${rows.length ? 'Bu filtrede sinyal yok.' : 'Bu periyotta şu an sinyal veren varlık yok.'}</p>`) + `<p class="rdr-meta">${esc(rdr.meta || '')}</p>`;
}
document.addEventListener('click', e => {
  const m = e.target.closest('#rdrM [data-m]'); if (m) { rdr.m = m.dataset.m; rdr.f = ''; $$('#rdrM button').forEach(b => b.classList.toggle('on', b === m)); rdrLoad(); return; }
  const t = e.target.closest('#rdrT [data-t]'); if (t) { rdr.t = t.dataset.t; $$('#rdrT button').forEach(b => b.classList.toggle('on', b === t)); rdrLoad(); return; }
  const f = e.target.closest('#rdrF [data-rf]'); if (f) { rdr.f = f.dataset.rf; rdrRender(); return; }
  if (e.target.closest('#rdrR')) { rdrLoad(true); return; }
  const r = e.target.closest('[data-rch]'); if (r) openChart(r.dataset.rch);
});
{
  const el = $('#radar');
  if (el && window.IntersectionObserver) { let tm = null; const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { rdrLoad(); if (!tm) tm = setInterval(() => { if (el.classList.contains('open')) rdrLoad(); }, 6e4); } }, { rootMargin: '300px' }); io.observe(el); }
}
/* ======================= Ünlülerin analizleri (live/uz.json) ======================= */
const uz = { j: null, g: '', p: '' };
function uzRender() {
  const j = uz.j, grid = $('#uzGrid'); if (!grid) return;
  const all = j && Array.isArray(j.items) ? j.items.filter(x => x && x.h && (/^[\w-]{11}$/.test(x.id || '') || /^https:\/\//.test(x.u || ''))) : [];
  const L0 = all.filter(x => !uz.g || x.g === uz.g), ppl = [...new Set(L0.map(x => x.p))];
  if (uz.p && !ppl.includes(uz.p)) uz.p = '';
  $('#uzPpl').innerHTML = ppl.length > 1 ? `<button type="button" class="${uz.p ? '' : 'on'}" data-up="">Herkes</button>` + ppl.map(n => `<button type="button" class="${uz.p === n ? 'on' : ''}" data-up="${esc(n)}">${esc(n)}</button>`).join('') : '';
  const L = L0.filter(x => !uz.p || x.p === uz.p).slice(0, uz.p ? 12 : 24);
  grid.innerHTML = L.length ? L.map((x, i) => x.id
    ? `<article class="uz-c"><button type="button" class="uz-v" data-uv="${x.id}" aria-label="${esc(x.h)} videosunu oynat"><img src="https://i.ytimg.com/vi/${x.id}/mqdefault.jpg" alt="" loading="lazy"><i></i></button><div class="uz-m"><b>${esc(x.p)}</b><a href="https://www.youtube.com/watch?v=${x.id}" target="_blank" rel="noopener">${esc(x.h)}</a><small>${x.d ? agoTr(x.d) : ''} · Video</small></div></article>`
    : `<article class="uz-c uz-t"><div class="uz-m"><b>${esc(x.p)}</b><a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.h)}</a><small>${x.d ? agoTr(x.d) : ''} · Yazı</small></div></article>`).join('')
    : `<p class="note">${j ? 'Son videolar ve yazılar ilk güncellemeyle burada görünecek (saatte bir). Şimdilik aşağıdaki kaynaklara göz atabilirsiniz.' : 'İçerikler yükleniyor…'}</p>`;
  const UZ_FIX0 = [{ p: 'Warren Buffett', h: 'Berkshire Hathaway hissedar mektupları (1977’den bugüne)', u: 'https://www.berkshirehathaway.com/letters/letters.html' }, { p: 'Warren Buffett', h: 'Berkshire genel kurul videoları arşivi', u: 'https://buffett.cnbc.com/' }, { p: 'Howard Marks', h: 'Oaktree memoları: piyasa ve risk üzerine notlar', u: 'https://www.oaktreecapital.com/insights/memos' }, { p: 'Ray Dalio', h: 'Principles: makaleler ve analizler', u: 'https://www.principles.com/' }, { p: 'Cathie Wood', h: 'ARK Invest araştırma ve analizleri', u: 'https://www.ark-invest.com/research' }, { p: 'Mahfi Eğilmez', h: 'Kendime Yazılar: ekonomi blogu', u: 'https://www.mahfiegilmez.com/' }];
  const fx = (j && Array.isArray(j.fix) && j.fix.length ? j.fix : UZ_FIX0).filter(x => /^https:\/\//.test(x.u || '') && (uz.g !== 'tr' || x.p === 'Mahfi Eğilmez'));
  $('#uzFix').innerHTML = fx.length ? `<h3>Kalıcı kaynaklar</h3><div class="uz-fl">${fx.map(x => `<a href="${esc(x.u)}" target="_blank" rel="noopener"><b>${esc(x.p)}</b><span>${esc(x.h)}</span></a>`).join('')}</div>` : '';
}
document.addEventListener('click', e => {
  const v = e.target.closest('[data-uv]'); if (v) { v.outerHTML = `<div class="uz-v uz-on">${ytEmbed(`https://www.youtube-nocookie.com/embed/${v.dataset.uv}?autoplay=1&rel=0&hl=tr`, 'Video')}</div>`; return; }
  const t = e.target.closest('#uzTabs [data-g]'); if (t) { uz.g = t.dataset.g; uz.p = ''; $$('#uzTabs button').forEach(b => b.classList.toggle('on', b === t)); uzRender(); return; }
  const pp = e.target.closest('#uzPpl [data-up]'); if (pp) { uz.p = pp.dataset.up; uzRender(); }
});
{
  const el = $('#uzmanlar'), go = () => liveGet('uz.json', 36e5).then(j => { uz.j = j || { items: [] }; uzRender(); }, () => { uz.j = { items: [] }; uzRender(); });
  if (el && window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '600px' }); io.observe(el); } else if (el) go();
}
/* ======================= Kredi ve emeklilik hesaplama ======================= */
const cNum = v => { const t = String(v || '').trim().replace(/\s/g, ''); const n = parseFloat(/,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : (/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t)); return isFinite(n) ? n : NaN; };
const cTL = v => isFinite(v) ? new Intl.NumberFormat('tr-TR', { maximumFractionDigits: v >= 1000 ? 0 : 2, minimumFractionDigits: v >= 1000 ? 0 : 2 }).format(v) + ' ₺' : '—';
const KR_TAX = { ihtiyac: [15, 15], tasit: [15, 15], konut: [0, 0], ticari: [0, 5] };
var krAll = false;
function krCalc() {
  const P = cNum($('#krP').value), n = Math.round(cNum($('#krN').value)), f = cNum($('#krR').value) / 100, k = cNum($('#krK').value) / 100, b = cNum($('#krB').value) / 100;
  const o = $('#krO'), tb = $('#krTbl');
  if (!(P > 0) || !(n >= 1 && n <= 480) || !(f >= 0) || !(k >= 0) || !(b >= 0)) { o.innerHTML = '<p class="note">Tutar, vade (1–480 ay) ve faiz oranını girin.</p>'; tb.innerHTML = ''; return; }
  const r = f * (1 + k + b), A = r > 0 ? P * r / (1 - Math.pow(1 + r, -n)) : P / n;
  let bal = P, tf = 0, tk = 0, tbs = 0; const rows = [];
  for (let i = 1; i <= n; i++) { const fi = bal * f, ki = fi * k, bi = fi * b, ap = A - fi - ki - bi; bal = Math.max(0, bal - ap); tf += fi; tk += ki; tbs += bi; rows.push([i, A, ap, fi, ki, bi, bal]); }
  const tot = A * n, yr = (Math.pow(1 + r, 12) - 1) * 100;
  o.innerHTML = `<div class="calc-big"><small>Aylık taksit</small><b>${cTL(A)}</b></div>
    <dl><div><dt>Toplam geri ödeme</dt><dd>${cTL(tot)}</dd></div><div><dt>Toplam faiz</dt><dd>${cTL(tf)}</dd></div><div><dt>KKDF</dt><dd>${cTL(tk)}</dd></div><div><dt>BSMV</dt><dd>${cTL(tbs)}</dd></div>
    <div><dt>Kredinin maliyeti (faiz + vergi)</dt><dd>${cTL(tot - P)} <small>(%${F[1].format((tot / P - 1) * 100)})</small></dd></div><div><dt>Yıllık bileşik maliyet</dt><dd>%${F[1].format(yr)}</dd></div></dl>`;
  const sh = krAll ? rows : rows.slice(0, 12);
  tb.innerHTML = `<h3>Ödeme planı</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ay</th><th>Taksit</th><th>Anapara</th><th>Faiz</th><th>KKDF</th><th>BSMV</th><th>Kalan borç</th></tr></thead><tbody>${sh.map(x => `<tr><td>${x[0]}</td>${x.slice(1).map(v => `<td>${cTL(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${n > 12 ? `<button type="button" class="bsk-more" id="krMore">${krAll ? 'Daha az göster' : `Tüm ödeme planını göster (${n} ay)`}</button>` : ''}`;
}
function emCalc() {
  const a = cNum($('#emA').value), z = cNum($('#emZ').value), m0 = cNum($('#emM').value), inc = cNum($('#emI').value) / 100, R = cNum($('#emR').value) / 100, E = cNum($('#emE').value) / 100, D = cNum($('#emD').value) / 100, Y = cNum($('#emY').value);
  const o = $('#emO');
  if (!(a >= 15 && z > a && z <= 90) || !(m0 > 0) || !(R > -1) || !(E > -1) || !(D >= 0) || !(Y >= 1)) { o.innerHTML = '<p class="note">Yaş, emeklilik yaşı ve aylık katkıyı girin.</p>'; $('#emCh').innerHTML = ''; return; }
  const yrs = Math.round(z - a), rm = Math.pow(1 + R, 1 / 12) - 1;
  let bal = 0, st = 0, paid = 0, gov = 0, m = m0; const pts = [[0, 0, 0]];
  for (let y = 1; y <= yrs; y++) {
    for (let i = 0; i < 12; i++) { bal = bal * (1 + rm) + m; st = st * (1 + rm) + m * D; paid += m; gov += m * D; }
    pts.push([y, bal, st]); m *= 1 + inc;
  }
  const tot = bal + st, real = tot / Math.pow(1 + E, yrs), mr = Math.pow(1 + R, 1 / 12) - 1, nm = Y * 12;
  const pay = mr > 0 ? tot * mr / (1 - Math.pow(1 + mr, -nm)) : tot / nm, payReal = pay / Math.pow(1 + E, yrs);
  o.innerHTML = `<div class="calc-big"><small>${z} yaşında birikiminiz (bugünün parasıyla)</small><b>${cTL(real)}</b><em>O günün parasıyla ${cTL(tot)}: enflasyon yüzünden rakam büyük görünür</em></div>
    <dl><div><dt>Sizin ödediğiniz</dt><dd>${cTL(paid)}</dd></div><div><dt>Devlet katkısı (ana para)</dt><dd>${cTL(gov)}</dd></div><div><dt>Getiriden gelen</dt><dd>${cTL(tot - paid - gov)}</dd></div>
    <div><dt>${Y} yıl boyunca aylık çekebileceğiniz (bugünün parasıyla)</dt><dd>${cTL(payReal)} <small>(o günün parasıyla ${cTL(pay)})</small></dd></div><div><dt>Son yıldaki aylık katkınız</dt><dd>${cTL(m / (1 + inc))}</dd></div></dl>`;
  const W = 640, H = 200, mx = pts[pts.length - 1][1] + pts[pts.length - 1][2] || 1, X = y => 36 + y / yrs * (W - 46), Yc = v => H - 22 - v / mx * (H - 36);
  const own = pts.map(p => `${X(p[0]).toFixed(1)},${Yc(p[1]).toFixed(1)}`).join(' '), all = pts.map(p => `${X(p[0]).toFixed(1)},${Yc(p[1] + p[2]).toFixed(1)}`).join(' ');
  const tk = [0, .5, 1].map(f => `<text x="4" y="${(Yc(mx * f) + 4).toFixed(1)}">${f ? new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 }).format(mx * f) : '0'}</text>`).join('');
  $('#emCh').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Birikimin yıllara göre büyümesi"><polygon class="em-a2" points="${X(0)},${Yc(0)} ${all} ${X(yrs)},${Yc(0)}"/><polygon class="em-a1" points="${X(0)},${Yc(0)} ${own} ${X(yrs)},${Yc(0)}"/>${tk}<text x="${X(0)}" y="${H - 4}">${a} yaş</text><text x="${X(yrs) - 40}" y="${H - 4}">${z} yaş</text></svg><div class="em-lg"><span><i class="em-a1"></i>Kendi birikiminiz</span><span><i class="em-a2"></i>Devlet katkısı</span></div>`;
}
if ($('#krF')) {
  $('#krT').addEventListener('change', () => { const t = KR_TAX[$('#krT').value] || [0, 0]; $('#krK').value = t[0]; $('#krB').value = t[1]; if ($('#krT').value === 'konut' && cNum($('#krN').value) < 60) $('#krN').value = 120; krCalc(); });
  $('#krF').addEventListener('input', krCalc); $('#krF').addEventListener('submit', e => e.preventDefault());
  document.addEventListener('click', e => { if (e.target.closest('#krMore')) { krAll = !krAll; krCalc(); } });
  krCalc();
}
if ($('#emF')) { $('#emF').addEventListener('input', emCalc); $('#emF').addEventListener('submit', e => e.preventDefault()); emCalc(); }

/* ---- ısı haritası düğmesi ---- */
function hmOpen(on, scroll) {
  const sec = $('#piyasalar'); sec.classList.toggle('hm-on', on); $('#hmTg').setAttribute('aria-expanded', on);
  $('#hmTg span').textContent = on ? 'Isı haritasını kapat' : 'Isı haritası';
  if (on) { renderBistHeat(); if (scroll) { const t = $$('#piyasalar .hm-wrap').find(e => e.offsetParent); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
}
$('#hmTg').addEventListener('click', () => hmOpen(!$('#piyasalar').classList.contains('hm-on'), true));
document.addEventListener('click', e => { const l = e.target.closest('a[href="#bist-harita"],a[href="#etf-harita"]'); if (l) hmOpen(true, false); }, true);

/* ======================= Tüm fonlar (KAP listesi: fon/funds.json) ve fon sayfası (fon/fd/KOD.json, fon/fp/KOD.json) ======================= */
const FON_RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/fon/';
async function fonGet(f, bucketMs) {
  try { const r = await fetchT(`${FON_RAW}${f}?v=${Math.floor(Date.now() / bucketMs)}`, 20000); if (r.ok) return await r.json(); } catch { /* yok */ }
  return f.startsWith('fp/') ? null : liveGet(f, bucketMs);
}
var tf = null;
const TF_PAGE = 60;
function tfInit() {
  if (tf && tf.p) return tf.p;
  if (!tf) tf = { j: null, by: new Map(), g: 'Y', ki: '', th: '', q: '', kur: '', sem: '', kat: '', serb: false, sort: 'c', dir: 1, n: TF_PAGE, p: null, err: false };
  tf.err = false;
  if (!tf.sum) fonGet('fp/_sum.json', 36e5).then(j => { tf.sum = (j && j.f) || {}; tfRender(); });
  if (!tf.bes) { tf.bes = {}; fonGet('fp/bes.json', 36e5).then(j => { tf.bes = j || {}; try { renderMovers(); } catch { /* yok */ } }); }
  if (!tf.fd) fonGet('fd/_sum.json', 36e5).then(j => { tf.fd = (j && j.f) || {}; tfRender(); if (typeof dv !== 'undefined' && dv && dv.started) dvRender(); });
  tf.p = fonGet('funds.json', 36e5).then(j => {
    if (j && Array.isArray(j.f)) { tf.j = j; for (const r of j.f) tf.by.set(r[0], r); } else { tf.err = true; tf.p = null; }
    tfOpts(); tfRender(); return j;
  });
  return tf.p;
}
const tfKur = r => (tf.j && tf.j.k[r[2]]) || '';
// katılım fonu: faizsiz (İslami finans ilkelerine uygun) fonlar
const isKat = r => /KATILIM/.test(r[1]) || r[3] === 'Katılım' || r[4] === 'Katılım';
// stopaj (gelir vergisi kesintisi), bireysel yatırımcı ve 2026 itibarıyla yeni alımlar: hisse senedi yoğun fonlar %0, diğerleri %17,5.
// Emeklilik (BES) fonlarında fon kazancından stopaj kesilmez; vergi BES’ten ayrılırken BES kurallarına göre hesaplanır.
const fonTax = r => r[6] === 'E' ? ['BES', 'BES kurallarına göre (fonda stopaj yok)'] : (/HİSSE SENEDİ YOĞUN/.test(r[1]) && !r[5]) ? ['%0', 'Hisse senedi yoğun fon: stopaj %0'] : ['%17,5', 'Stopaj %17,5'];
const fonFee = c => { const x = tf && tf.fd && tf.fd[c]; return x && x[0] != null ? x[0] : null; };
const isDiv = r => r[4] === 'Temettü' || /TEMETTÜ|KA?R PAYI ÖDEYEN|KÂR PAYI ÖDEYEN/.test(r[1]);
const kurShort = s => s.replace(/\s+(PORTFÖY|EMEKLİLİK|HAYAT).*$/i, m => ' ' + m.trim().split(/\s+/)[0]).replace(/\s+A\.?\s?Ş\.?$/i, '');
function tfOpts() {
  if (!tf.j) return;
  const rows = tf.j.f.filter(r => r[6] === tf.g);
  const opt = (sel, vals, lbl) => { const cur = $(sel).value; $(sel).innerHTML = `<option value="">${lbl}: Tümü</option>` + vals.map(v => `<option value="${esc(v[0])}">${esc(v[1])}</option>`).join(''); if (vals.some(v => String(v[0]) === cur)) $(sel).value = cur; };
  const kurs = [...new Set(rows.map(r => r[2]))].map(i => [i, tf.j.k[i]]).sort((a, b) => a[1].localeCompare(b[1], 'tr'));
  const uniq = i => [...new Set(rows.map(r => r[i]))].sort((a, b) => a.localeCompare(b, 'tr')).map(v => [v, v]);
  opt('#tfKur', kurs, 'Kurucu'); opt('#tfSem', uniq(3), tf.g === 'E' ? 'Tür' : 'Şemsiye'); opt('#tfKat', uniq(4), 'Kategori');
  $('#tfSerbL').hidden = tf.g !== 'Y';
  const cY = tf.j.f.filter(r => r[6] === 'Y' && !r[5]).length, cS = tf.j.f.filter(r => r[6] === 'Y' && r[5]).length, cE = tf.j.f.filter(r => r[6] === 'E').length;
  $$('#tfTabs [data-g]').forEach(b => { b.classList.toggle('on', b.dataset.g === tf.g); const c = b.querySelector('i'); if (c) c.textContent = b.dataset.g === 'Y' ? cY + (tf.serb ? cS : 0) : b.dataset.g === 'E' ? cE : (fgt.rows[b.dataset.g === 'B' ? 'byf' : 'etf'] || []).length || ''; });
}
function tfRows() {
  const q = tf.q.toLocaleUpperCase('tr').trim();
  let L = tf.j.f.filter(r => r[6] === tf.g && (tf.g !== 'Y' || tf.serb || !r[5]) && (!tf.ki || (tf.ki === 'k') === isKat(r)) &&
    (tf.kur === '' || String(r[2]) === tf.kur) && (!tf.sem || r[3] === tf.sem) && (!tf.kat || r[4] === tf.kat) && (!tf.th || FTH.find(t => t[0] === tf.th)[2](r)) &&
    (!q || r[0].includes(q) || r[1].toLocaleUpperCase('tr').includes(q) || tfKur(r).toLocaleUpperCase('tr').includes(q)));
  if (tf.sort === 'fee') return L.sort((a, b) => { const x = fonFee(a[0]), y = fonFee(b[0]); return x == null ? (y == null ? a[0].localeCompare(b[0]) : 1) : y == null ? -1 : (x - y) * tf.dir; });
  if (tf.sort === 'tax') { const t = r => ({ '%0': 0, '%17,5': 17.5 })[fonTax(r)[0]] ?? 99; return L.sort((a, b) => (t(a) - t(b)) * tf.dir || a[0].localeCompare(b[0])); }
  if (/^(tl|us)\d$|^rk$|^kt$/.test(tf.sort)) return fgtSortT(L, r => fgtVal(fgtMap()[r[0]], r));
  const NK = { v: 1, r1: 3, ry: 4, r12: 5 }[tf.sort];
  if (NK) { const S = tf.sum || {}, v = r => (S[r[0]] ? S[r[0]][NK] : null); return L.sort((a, b) => { const x = v(a), y = v(b); return x == null ? (y == null ? a[0].localeCompare(b[0]) : 1) : y == null ? -1 : (x - y) * tf.dir; }); }
  const key = { c: r => r[0], n: r => r[1], s: r => r[3], k: r => r[4], u: r => tfKur(r) }[tf.sort] || (r => r[0]);
  return L.sort((a, b) => key(a).localeCompare(key(b), 'tr') * tf.dir);
}
function tfFeeTax(r) {
  const f = fonFee(r[0]), t = fonTax(r);
  return `<td class="num">${f == null ? '<span class="mute">—</span>' : '%' + F[2].format(f)}</td><td class="num"><span class="tf-tax ${t[0] === '%0' ? 'z' : t[0] === 'BES' ? 'b' : ''}" title="${esc(t[1])}">${t[0]}</span></td>`;
}
function tfNums(r) {
  const x = tf.sum && tf.sum[r[0]];
  if (!x) return '<td class="num tf-v"><span class="mute">—</span></td><td class="num"><span class="mute">—</span></td><td class="num"><span class="mute">—</span></td><td class="num"><span class="mute">—</span></td>';
  const p = v => v == null ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span>`;
  return `<td class="num tf-v">${x[1] == null ? '—' : '₺' + fmtBig(x[1])}</td><td class="num">${p(x[3])}</td><td class="num">${p(x[4])}</td><td class="num">${p(x[5])}</td>`;
}
// birleşik liste: getiri değerleri ve sıralama
const fgtMap = () => { const m = fgt.map || (fgt.rows.tefas ? (fgt.map = Object.fromEntries(fgt.rows.tefas.map(x => [x.c, x]))) : {}); return m; };
const fgtKat = (x, r) => r ? isKat(r) : /KATILIM|PARTICIPATION|KA KATILIM/i.test(x.n || '');
function fgtVal(x, r) {
  const k = tf.sort; if (k === 'kt') return fgtKat(x || {}, r) ? 1 : 0;
  if (k === 'rk') { if (x && x.rk != null) return x.rk; const fd = r && tf.fd && tf.fd[r[0]]; return fd && +fd[3] >= 1 && +fd[3] <= 7 ? +fd[3] : null; }
  const ix = +k.slice(2); if (ix === 8) { const v = fgt.cv[(x && x.c) || (r && r[0])]; return v ? v[k.slice(0, 2) === 'tl' ? 0 : 1] : null; }
  if (!x) return null; return (k.slice(0, 2) === 'tl' ? x.tl : x.us)[ix];
}
const fgtSortT = (L, v) => L.sort((a, b) => { const x = v(a), y = v(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x - y) * tf.dir; });
/* Seçili dönem getirisi: TEFAS/KAP fonlarında ay sonu rapor fiyatları (fp/_px.json), borsa fonu ve ETF'lerde günlük kapanış */
fgt.cr = null; fgt.cv = {};
const tfuP = () => fgt.cr ? FGT_P.concat([[`${fgt.cr.lab}`, 'c']]) : FGT_P;
const tfuArr = (x, k, code) => { const a = x ? x[k].slice(0, FGT_P.length) : FGT_P.map(() => null); while (a.length < FGT_P.length) a.push(null); if (fgt.cr) { const v = fgt.cv[(x && x.c) || code]; a.push(v ? v[k === 'tl' ? 0 : 1] : null); } return a; };
const crMon = d => d.slice(0, 7), crPrev = mk => mBack(mk, 1);
async function tfuCalc() {
  const cr = fgt.cr; if (!cr || fgt.crBusy) return;
  fgt.crBusy = 1; fgt.crFor = tf.g; fgt.cv = {}; const busy = $('#tfCrS'); if (busy) busy.textContent = 'Hesaplanıyor…';
  if (tf.g === 'B' || tf.g === 'U') {
    const rows = fgt.rows[tf.g === 'B' ? 'byf' : 'etf'] || [];
    const d0 = Math.floor(Date.parse(cr.a + 'T00:00:00Z') / 864e5), d1 = Math.floor(Date.parse(cr.b + 'T00:00:00Z') / 864e5);
    for (const x of rows) {
      let b = null; try { b = await loadBH(x.bk); } catch { b = null; }
      if (!b || !b.t || !b.t.length) continue;
      const t = b.t, c = b.c; let i0 = -1, i1 = -1;
      for (let i = 0; i < t.length; i++) { if (t[i] < d0) i0 = i; if (t[i] <= d1) i1 = i; }
      if (i0 < 0) { if (t[0] - d0 <= 7) i0 = 0; else continue; }
      if (i1 <= i0) continue;
      const ds = i => new Date(t[i] * 864e5).toISOString().slice(0, 10);
      const f0 = await fxAt(ds(i0)).catch(() => null), f1 = await fxAt(ds(i1)).catch(() => null), r0 = c[i1] / c[i0];
      const rTL = x.isTL ? r0 : f0 && f1 ? r0 * f1 / f0 : null, rUS = x.isTL ? (f0 && f1 ? r0 * f0 / f1 : null) : r0;
      fgt.cv[x.c] = [rTL == null ? null : (rTL - 1) * 100, rUS == null ? null : (rUS - 1) * 100];
    }
  } else {
    if (!fgt.px) fgt.px = await fonGet('fp/_px.json', 36e5).catch(() => null);
    const P = (fgt.px && fgt.px.f) || {}, m0 = crPrev(crMon(cr.a)), m1 = crMon(cr.b);
    const at = (a, mk) => { if (!a) return null; const k = (+mk.slice(0, 4) * 12 + +mk.slice(5, 7)) - (+a[0].slice(0, 4) * 12 + +a[0].slice(5, 7)); return k >= 0 && k + 1 < a.length ? a[k + 1] : null; };
    const fx0 = await fxAt(mEnd(m0)).catch(() => null), fx1 = await fxAt(mEnd(m1)).catch(() => null);
    for (const c in P) { const p0 = at(P[c], m0), p1 = at(P[c], m1); if (!p0 || !p1) continue; const r0 = p1 / p0; fgt.cv[c] = [(r0 - 1) * 100, fx0 && fx1 ? (r0 * fx0 / fx1 - 1) * 100 : null]; }
  }
  if (busy) busy.textContent = `${Object.keys(fgt.cv).length.toLocaleString('tr-TR')} kalem hesaplandı`;
  fgt.crBusy = 0;
  if (fgt.cr === cr) { tf.sort = 'tl8'; tf.dir = -1; tfRender(); }
}
document.addEventListener('click', e => {
  if (e.target.closest('#tfCrGo')) {
    const a = $('#tfCrA').value, b = $('#tfCrB').value; if (!a || !b || a >= b) { $('#tfCrS').textContent = 'Başlangıç, bitişten önce olmalı.'; return; }
    const f = d => new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
    fgt.cr = { a, b, lab: `${f(a)} – ${f(b)}` }; tfuCalc(); return;
  }
  if (e.target.closest('#tfCrX')) { fgt.cr = null; fgt.cv = {}; $('#tfCrS').textContent = ''; if (/8$/.test(tf.sort)) tf.sort = 'tl4'; tfRender(); }
});
function tfHeadU() {
  const th = (k, t, c) => `<th data-s="${k}" class="${c || ''}">${t}</th>`;
  $('#tfHead').innerHTML = `<tr class="tfu-g"><th colspan="${tf.g === 'B' || tf.g === 'U' ? 5 : 7}"></th><th colspan="${tfuP().length}">TL getiri</th><th colspan="${tfuP().length}" class="tfu-us">Dolar ($) getiri</th></tr><tr>${th('c', 'Kod', 'tfu-c')}${th('n', 'Ad')}${th('rk', 'Risk', 'num')}${th('kt', 'Katılım')}${th('tax', 'Stopaj', 'num')}${tf.g === 'B' || tf.g === 'U' ? '' : th('v', 'Büyüklük', 'num') + th('fee', 'Yön. ücreti', 'num')}${tfuP().map(([t], i) => th('tl' + i, t, 'num' + (i === 8 ? ' tfu-cr' : ''))).join('')}${tfuP().map(([t], i) => th('us' + i, t, 'num tfu-us')).join('')}</tr>`;
}
const tfuRisk = v => v == null ? '<span class="mute">—</span>' : `<span class="tfu-rk r${v}"><b>${v}</b><small>/7</small><i><i style="width:${(v / 7 * 100).toFixed(0)}%"></i></i></span>`;
const tfuPct = (v, us) => `<td class="num${us ? ' tfu-us' : ''}">${v == null ? '<span class="mute">—</span>' : `<span class="tfu-p ${v >= 0 ? 'up' : 'down'}"><i>${v >= 0 ? '▲' : '▼'}</i>${fmtPct(v)}</span>`}</td>`;
const tfuKat = k => k ? '<span class="tfu-kt">Uygun</span>' : '<span class="mute">—</span>';
function tfRenderU() {
  const ext = tf.g === 'B' || tf.g === 'U', body = $('#tfBody');
  ['#tfKur', '#tfSem', '#tfKat', '#tfSerbL', '#tfTh', '.th-h'].forEach(q => { const el = $(q); if (el) el.hidden = ext; });
  tfHeadU();
  const need = ext ? (tf.g === 'B' ? 'byf' : 'etf') : 'tefas';
  if (!fgt.rows[need]) { if (!fgt.busy[need]) fgtLoad(need).then(() => { fgt.map = null; tfRender(); }).catch(e => console.error(e)); }
  if (ext) {
    const all = fgt.rows[need];
    if (!all) { body.innerHTML = `<tr><td colspan="19" class="note">${tf.g === 'B' ? 'Borsa fonlarının' : 'ETF’lerin'} getirileri hesaplanıyor…</td></tr>`; $('#tfCnt').textContent = ''; $('#tfMore').hidden = true; return true; }
    const q = tf.q.toLocaleUpperCase('tr').trim();
    let L = all.filter(x => (!q || x.c.includes(q) || x.n.toLocaleUpperCase('tr').includes(q)) && (!tf.ki || (tf.ki === 'k') === fgtKat(x)));
    if (/^(tl|us)\d$|^rk$|^kt$/.test(tf.sort)) fgtSortT(L, x => fgtVal(x)); else if (tf.sort === 'tax') L.sort((a, b) => a.tx.localeCompare(b.tx) * tf.dir); else L.sort((a, b) => (tf.sort === 'n' ? a.n.localeCompare(b.n, 'tr') : a.c.localeCompare(b.c)) * tf.dir);
    $('#tfCnt').textContent = `${L.length} ${tf.g === 'B' ? 'borsa yatırım fonu' : 'ETF'} · günlük kapanışlarla · risk değeri son 1 yılın oynaklığından tahmini (*)` + (tf.g === 'U' ? ' · yurt dışı kazancı beyanname ile vergilendirilir' : ' · stopaj fon türüne göre tahmini');
    body.innerHTML = L.slice(0, tf.n).map(x => `<tr data-fo="${esc(x.open)}" tabindex="0"><td class="tfu-c"><span class="tf-cw">${favStar((tf.g === 'U' ? 'u:' : 'b:') + x.c)}<span class="tf-code">${esc(x.c)}</span></span></td><td class="tf-n">${esc(x.n)}</td><td class="num">${tfuRisk(x.rk)}${x.rk != null ? '<sup>*</sup>' : ''}</td><td>${tfuKat(fgtKat(x))}</td><td class="num"><span class="tf-tax ${x.tx === '%0' ? 'z' : ''}">${esc(x.tx)}</span></td>${tfuArr(x, 'tl').map(v => tfuPct(v)).join('')}${tfuArr(x, 'us').map(v => tfuPct(v, 1)).join('')}</tr>`).join('') || '<tr><td colspan="19" class="note">Sonuç yok.</td></tr>';
    $('#tfMore').hidden = L.length <= tf.n;
    $$('#tfHead th[data-s]').forEach(th => { th.classList.toggle('on', th.dataset.s === tf.sort); th.dataset.dir = th.dataset.s === tf.sort ? (tf.dir > 0 ? '▲' : '▼') : ''; });
    return true;
  }
  return false;
}
const TFU_AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const tfuMon = k => TFU_AY[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
function tfRowU(r) {
  const x = fgtMap()[r[0]], S = tf.sum && tf.sum[r[0]], fd = tf.fd && tf.fd[r[0]], rk = x && x.rk != null ? x.rk : fd && +fd[3] >= 1 && +fd[3] <= 7 ? +fd[3] : null, t = fonTax(r), f = fonFee(r[0]);
  const tl = tfuArr(x, 'tl', r[0]), us = tfuArr(x, 'us', r[0]);
  return `<tr data-f="${esc(r[0])}" tabindex="0"><td class="tfu-c"><span class="tf-cw">${favStar('t:' + r[0])}<span class="tf-code">${esc(r[0])}</span></span>${S && S[0] ? `<small class="tfu-m" title="Getiriler bu ayın sonundaki rapor fiyatına göre">${tfuMon(S[0])} raporu</small>` : ''}</td><td class="tf-n" title="${esc(r[1])}">${esc(r[1])}${r[5] ? ' <em class="tf-sb" title="Yalnızca nitelikli yatırımcılara satılır">Serbest</em>' : ''}</td><td class="num">${tfuRisk(rk)}</td><td>${tfuKat(isKat(r))}</td><td class="num"><span class="tf-tax ${t[0] === '%0' ? 'z' : t[0] === 'BES' ? 'b' : ''}" title="${esc(t[1])}">${t[0]}</span></td><td class="num tf-v">${S && S[1] != null ? '₺' + fmtBig(S[1]) : '<span class="mute">—</span>'}</td><td class="num">${f == null ? '<span class="mute">—</span>' : '%' + F[2].format(f)}</td>${tl.map(v => tfuPct(v)).join('')}${us.map(v => tfuPct(v, 1)).join('')}</tr>`;
}
function tfRender() {
  if (!tf) return;
  if (fgt.cr && !fgt.crBusy && fgt.crFor !== tf.g && (tf.g === 'Y' || tf.g === 'E' || fgt.rows[tf.g === 'B' ? 'byf' : 'etf'])) setTimeout(tfuCalc, 0);
  if (tf.j && tfRenderU()) return;
  const body = $('#tfBody'); if (!body) return;
  if (!tf.j) { body.innerHTML = `<tr><td colspan="21" class="note">${tf.err ? 'Fon listesi şu an alınamadı. Sayfayı biraz sonra yenileyin.' : 'Fon listesi yükleniyor…'}</td></tr>`; return; }
  tfThRender(); tfHeadU();
  const L = tfRows(), show = L.slice(0, tf.n);
  $('#tfCnt').textContent = `${L.length.toLocaleString('tr-TR')} ${tf.ki === 'k' ? 'katılım fonu' : tf.ki === 'n' ? 'katılım dışı fon' : 'fon'}` + (tf.g === 'Y' && !tf.serb ? ' · serbest fonlar gizli' : '') + (tf.g === 'Y' ? ' · getiriler her fonun KAP’a verdiği son aylık rapordaki ay sonu fiyatına göre (TEFAS’ın günlük fiyatı değil)' : '');
  // emeklilik fonlarının getirisi KAP raporlarında yok: TEFAS'ın BES getiri sayfasına yönlendir
  if (tf.g === 'E' && !tf.th) { const S = tf.sum || {}, n = tf.j.f.filter(r => r[6] === 'E' && S[r[0]]).length; if (!n) $('#tfCnt').innerHTML = esc($('#tfCnt').textContent) + ` · <span class="tf-bes">Emeklilik fonlarının getirileri yalnızca TEFAS’ta yayımlanıyor: <a href="${TEFAS_EMK}" target="_blank" rel="noopener">TEFAS’ta BES fon getirileri ↗</a> · fona tıklayınca bilgileri, satırdaki TEFAS bağlantısıyla günlük fiyatı açılır.</span>`; }
  if (tf.th) $('#tfCnt').innerHTML = esc($('#tfCnt').textContent) + ` · Tema: <b>${esc(FTH.find(t => t[0] === tf.th)[1])}</b> <button type="button" class="th-clr" data-th="${tf.th}">Temayı kaldır ✕</button>`;
  body.innerHTML = show.map(tfRowU).join('') ||
    '<tr><td colspan="21" class="note">Bu süzgeçlere uyan fon yok.</td></tr>';
  $('#tfMore').hidden = L.length <= tf.n;
  $$('#tfHead th[data-s]').forEach(th => { th.classList.toggle('on', th.dataset.s === tf.sort); th.dataset.dir = th.dataset.s === tf.sort ? (tf.dir > 0 ? '▲' : '▼') : ''; });
}
$('#tfTabs').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; tf.g = b.dataset.g; tf.kur = tf.sem = tf.kat = ''; tf.n = TF_PAGE; tfOpts(); $('#tfKur').value = $('#tfSem').value = $('#tfKat').value = ''; tfRender(); });
$('#tfQ').addEventListener('input', e => { tf.q = e.target.value; tf.n = TF_PAGE; tfRender(); });
const tfThClick = e => { const b = e.target.closest('[data-th]'); if (!b) return; tf.th = tf.th === b.dataset.th ? '' : b.dataset.th; tf.n = TF_PAGE; tfRender(); if (tf.th && e.currentTarget.id === 'tfTh') $('#tfCnt').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
$('#tfTh').addEventListener('click', tfThClick); $('#tfCnt').addEventListener('click', tfThClick);
$('#tfKur').addEventListener('change', e => { tf.kur = e.target.value; tf.n = TF_PAGE; tfRender(); });
$('#tfSem').addEventListener('change', e => { tf.sem = e.target.value; tf.n = TF_PAGE; tfRender(); });
$('#tfKat').addEventListener('change', e => { tf.kat = e.target.value; tf.n = TF_PAGE; tfRender(); });
$('#tfKi').addEventListener('click', e => { const b = e.target.closest('[data-ki]'); if (!b) return; tf.ki = b.dataset.ki; tf.n = TF_PAGE; $$('#tfKi [data-ki]').forEach(x => x.classList.toggle('on', x === b)); tfRender(); });
$('#tfSerb').addEventListener('change', e => { tf.serb = e.target.checked; tf.n = TF_PAGE; tfOpts(); tfRender(); });
$('#tfMore').addEventListener('click', () => { tf.n += TF_PAGE * 2; tfRender(); });
$('#tfHead').addEventListener('click', e => { const th = e.target.closest('th[data-s]'); if (!th) return; if (tf.sort === th.dataset.s) tf.dir = -tf.dir; else { tf.sort = th.dataset.s; tf.dir = /^(v|r1|ry|r12|tl\d|us\d|kt)$/.test(tf.sort) ? -1 : 1; } tfRender(); });

$('#tfBody').addEventListener('click', e => { if (e.target.closest('.fav-star, [data-fav]')) return; const tr = e.target.closest('tr[data-f]'); if (tr) { openFund(tr.dataset.f); return; } const t2 = e.target.closest('tr[data-fo]'); if (t2) openChart(t2.dataset.fo); });
$('#tfBody').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-f]'); if (tr) openFund(tr.dataset.f); } });
// menüdeki "Yatırım fonları" / "Emeklilik fonları" bağlantıları sekmeyi seçer
document.addEventListener('click', e => {
  const l = e.target.closest('a[data-ft]'); if (!l) return;
  tfInit().then(() => { tf.g = l.dataset.ft; tf.kur = tf.sem = tf.kat = ''; tf.n = TF_PAGE; tfOpts(); tfRender(); });
}, true);
{ const el = $('#tum-fonlar'); if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); tfInit(); } }, { rootMargin: '800px' }); io.observe(el); } else tfInit(); }

/* ---- fon sayfası ---- */
const fSheet = $('#fundSheet');
let fCode = '';
const kapUrl = r => `https://www.kap.org.tr/tr/fon-bilgileri/genel/${r[7] || r[0].toLowerCase()}`;
var TEFAS_EMK = 'https://www.tefas.gov.tr/tr/fon-getirileri?fundType=EMK';
const tefasUrl = c => 'https://www.tefas.gov.tr/FonAnaliz.aspx?FonKod=' + encodeURIComponent(c);
const humanKey = k => k.replace(/([a-zı])([A-ZİÇĞÖŞÜ])/g, '$1 $2').replace(/^./, c => c.toLocaleUpperCase('tr')).replace(/ Yuzde$/, ' (%)').replace(/ Orani/g, ' oranı');
function riskBar(v) {
  const n = +v; if (!(n >= 1 && n <= 7)) return esc(v || '—');
  return `<span class="fs-risk">${[1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i === n ? 'on' : ''}">${i}</i>`).join('')}</span>`;
}
const closeFund = () => { fSheet.hidden = true; if (bSheet.hidden) document.body.classList.remove('noscroll'); };
$('#fClose').addEventListener('click', closeFund);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !fSheet.hidden) closeFund(); });
$('#fBody').addEventListener('click', e => { const c = e.target.closest('.fs-chip'); if (c) openFund(c.dataset.f); });
/* ---- fon sayfası: KAP aylık portföy raporlarından (fon/fp/KOD.json) fiyat, getiri, büyüklük ve pozisyonlar ---- */
const fpCache = {};
const loadFP = c => fpCache[c] || (fpCache[c] = fonGet(`fp/${c}.json`, 36e5));
const AY_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const ayAd = (k, short) => { const [y, m] = k.split('-').map(Number); return short ? AY_TR[m - 1].slice(0, 3) + ' ' + String(y).slice(2) : AY_TR[m - 1] + ' ' + y; };
const ayEnd = k => { const [y, m] = k.split('-').map(Number); return Math.floor(Date.UTC(y, m, 0) / 864e5); };
const ayAdd = (k, d) => { const [y, m] = k.split('-').map(Number); const t = y * 12 + m - 1 + d; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
const FP_RNG = [['1A', '1 Ay', 1], ['3A', '3 Ay', 3], ['6A', '6 Ay', 6], ['YB', 'Yılbaşı', 0], ['1Y', '1 Yıl', 12], ['3Y', '3 Yıl', 36], ['5Y', '5 Yıl', 60]];
const FP_CMP = [['TUFE', 'Enflasyon'], ['XU100', 'BIST 100'], ['USDTRY', 'Dolar'], ['EURTRY', 'Euro'], ['XAUTRY', 'Gram altın']];
let tufeP = null;
const loadTufe = () => tufeP || (tufeP = fonGet('tufe.json', 6 * 36e5).then(j => j && j.m && j.m.length ? { src: j.src, last: j.m[j.m.length - 1][0], by: new Map(j.m) } : null));
const FP_COL = { get F() { return THM() === 'dark' ? '#e2557c' : '#2962ff'; }, TUFE: '#e0662b', XU100: '#1d6fd6', USDTRY: '#0f8a5f', EURTRY: '#d99a00', XAUTRY: '#7a4bd1' };
const DAG_COL = ['#2962ff', '#1d6fd6', '#0f8a5f', '#d99a00', '#7a4bd1', '#e0662b', '#0a8fa3', '#b8577a', '#6b7a8f', '#9c8a2e'];
const tl = v => v == null ? '—' : '₺' + fmtBig(v);
const pctS = v => v == null ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span>`;
let fst = null;

function fpRows(fp) { return (fp && fp.m || []).filter(x => x[3] != null); }
function fpBase(fp, rng) {
  const M = fpRows(fp); if (!M.length) return null;
  const last = M[M.length - 1][0], r = FP_RNG.find(x => x[0] === rng);
  return r[2] ? ayAdd(last, -r[2]) : `${+last.slice(0, 4) - 1}-12`;
}
// fonun seçili dönemdeki getirisi: önce raporun kendi verdiği oranlar, yoksa ay sonu fiyatlarından
function fpRet(fp, rng) {
  const M = fpRows(fp); if (!M.length) return null;
  const L = M[M.length - 1];
  if (rng === '1A' && L[4] != null) return L[4];
  if (rng === 'YB' && L[5] != null) return L[5];
  if (rng === '1Y' && L[6] != null) return L[6];
  const b = M.find(x => x[0] === fpBase(fp, rng));
  return b && b[3] ? (L[3] / b[3] - 1) * 100 : null;
}
function bhAt(h, t) {
  if (!h || !h.t.length || h.t[0] > t) return null;
  let lo = 0, hi = h.t.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (h.t[mid] <= t) lo = mid; else hi = mid - 1; }
  return h.c[lo];
}
// enflasyon: aynı aylar arasında TÜFE değişimi; son ayın TÜFE’si henüz açıklanmadıysa aynı uzunlukta ve en son açıklanan aya kadar
function tufeSpan(fp, rng) {
  const T = fst && fst.tufe, M = fpRows(fp); if (!T || !M.length) return null;
  let e = M[M.length - 1][0], b = fpBase(fp, rng);
  if (!T.by.has(e) && T.last < e) { if (ayAdd(T.last, 2) < e) return null; const d = (+e.slice(0, 4) * 12 + +e.slice(5)) - (+b.slice(0, 4) * 12 + +b.slice(5)); e = T.last; b = ayAdd(e, -d); }
  return T.by.has(e) && T.by.has(b) ? { b, e, v: (T.by.get(e) / T.by.get(b) - 1) * 100 } : null;
}
function cmpRet(s, fp, rng) {
  if (s === 'TUFE') { const x = tufeSpan(fp, rng); return x ? x.v : null; }
  const h = fst && fst.bh[s], M = fpRows(fp); if (!h || !M.length) return null;
  const a = bhAt(h, ayEnd(fpBase(fp, rng))), b = bhAt(h, ayEnd(M[M.length - 1][0]));
  return a && b && h.t[0] <= ayEnd(fpBase(fp, rng)) ? (b / a - 1) * 100 : null;
}

function fpChart() {
  const box = $('#fpChart'); if (!box || !fst || !fst.fp) return;
  const fp = fst.fp, M = fpRows(fp);
  const base = fpBase(fp, fst.rng), last = M.length ? M[M.length - 1][0] : null;
  const pts = M.filter(x => x[0] >= base).map(x => [ayEnd(x[0]), x[3]]);
  if (pts.length < 2) {
    box.innerHTML = `<p class="note fp-wait">${M.length < 2 ? 'Grafik için en az iki aylık rapor gerekiyor. Fonun geçmiş aylardaki raporları KAP’tan sırayla aktarılıyor; birkaç gün içinde grafik dolacak.' : 'Bu dönem için yeterli aylık rapor yok. Daha kısa bir dönem seçin.'}</p>`;
    return;
  }
  if (!window.LightweightCharts && !fst.lwTry) { fst.lwTry = 1; const st0 = fst; loadLW().then(L => { if (L && fst === st0) fpChart(); }); }
  if (window.LightweightCharts) {
    const key = fst.code + '|' + fst.rng + '|' + [...fst.cmp].sort().join(',');
    box.classList.add('fp-lw'); $('#fpLeg').innerHTML = '';
    if (box._fpKey !== key || !box._lw) { box._fpKey = key; lwShow(box, 'FON:' + fst.code, { fund: 1, cmp: [...fst.cmp], list: [], rng: fst.rng, noRng: 1 }); }
    return;
  }
  const cmp = [...fst.cmp].filter(s => s === 'TUFE' ? fst.tufe : fst.bh[s]);
  const pct = cmp.length > 0;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const ser = [{ s: 'F', col: FP_COL.F, v: pts.map(([t, p]) => [t, pct ? (p / pts[0][1] - 1) * 100 : p]), dots: true }];
  for (const s of cmp) {
    if (s === 'TUFE') { const T = fst.tufe, k0 = M.find(x => ayEnd(x[0]) === t0)[0], b = T.by.get(k0); if (!b) continue; const v = M.filter(x => x[0] >= k0 && x[0] <= last && T.by.has(x[0])).map(x => [ayEnd(x[0]), (T.by.get(x[0]) / b - 1) * 100]); if (v.length > 1) ser.push({ s, col: FP_COL.TUFE, v, dash: 1 }); continue; }
    const h = fst.bh[s], b = bhAt(h, t0); if (!b) continue;
    const v = [[t0, 0]]; for (let k = 0; k < h.t.length; k++) if (h.t[k] > t0 && h.t[k] <= t1) v.push([h.t[k], (h.c[k] / b - 1) * 100]);
    if (v.length > 1) ser.push({ s, col: FP_COL[s], v });
  }
  const W = Math.max(280, box.clientWidth || 600), H = 280, L = 8, R = 70, T = 12, B = 26;
  let mn = Infinity, mx = -Infinity; ser.forEach(x => x.v.forEach(([, v]) => { if (v < mn) mn = v; if (v > mx) mx = v; }));
  const pad = (mx - mn) * 0.08 || Math.abs(mx) * 0.03 || 1; mn -= pad; mx += pad;
  const X = t => L + (t - t0) / ((t1 - t0) || 1) * (W - L - R), Y = v => T + (mx - v) / (mx - mn) * (H - T - B);
  const fmtY = v => pct ? (v > 0 ? '+' : '') + F[0].format(v) + '%' : fmtPx(v);
  let g = niceTicks(mn, mx).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="bc-grid"/><text x="${W - R + 6}" y="${(Y(v) + 4).toFixed(1)}" class="bc-ax">${esc(fmtY(v))}</text>`).join('');
  const step = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor((W - L - R) / 70))));
  pts.forEach(([t], i) => { if ((i % step === 0 && pts.length - 1 - i >= step * 0.6) || i === pts.length - 1) { const k = M.find(x => ayEnd(x[0]) === t)[0]; g += `<text x="${X(t).toFixed(1)}" y="${H - 6}" class="bc-ax" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(ayAd(k, true))}</text>`; } });
  if (pct) g += `<line x1="${L}" x2="${W - R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="bc-zero"/>`;
  else { const up = pts[pts.length - 1][1] >= pts[0][1]; g += `<polygon points="${X(t0).toFixed(1)},${H - B} ${ser[0].v.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} ${X(t1).toFixed(1)},${H - B}" class="bc-area ${up ? 'up' : 'down'}"/>`; }
  ser.slice().reverse().forEach(x => {
    g += `<polyline points="${x.v.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${x.col}" stroke-width="${x.s === 'F' ? 2.4 : 1.8}"${x.dash ? ' stroke-dasharray="6 4"' : ''} stroke-linejoin="round"/>`;
    if (x.dots) g += x.v.map(([t, v]) => `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.2" fill="#fff" stroke="${x.col}" stroke-width="2"/>`).join('');
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(fst.code)} ay sonu pay fiyatı">${g}</svg>`;
  $('#fpLeg').innerHTML = pct ? ser.map(x => { const r = (x.v[x.v.length - 1][1]); return `<span><i style="background:${x.col}"></i>${esc(x.s === 'F' ? fst.code : FP_CMP.find(c => c[0] === x.s)[1])} <b class="${r >= 0 ? 'up-t' : 'down-t'}">${fmtPct(r)}</b></span>`; }).join('') : '';
}

const FP_MINI = [['v', 'Fon toplam değeri'], ['n', 'Tedavüldeki pay'], ['f', 'Nakit giriş-çıkışı']];
function fpSeries(k) {
  const M = (fst.fp.m || []).slice(-13);
  let D;
  if (k === 'f') { D = []; for (let i = 1; i < M.length; i++) { const a = M[i - 1], b = M[i]; if (a[2] != null && b[2] != null && a[3] && b[3]) D.push([b[0], (b[2] - a[2]) * (a[3] + b[3]) / 2]); } }
  else D = M.filter(x => x[k === 'n' ? 2 : 1] != null).map(x => [x[0], x[k === 'n' ? 2 : 1]]);
  return D.slice(-12);
}
function fpMini(k) {
  const box = $('#fpB' + k), hd = $('#fpH' + k); if (!box || !fst || !fst.fp) return;
  const fmt = v => k === 'n' ? fmtBig(v) : (v < 0 ? '−' : '') + tl(Math.abs(v));
  const W = Math.max(180, box.clientWidth || 260), H = 132, T = 8, B = 20, L = 2, R = 2;
  const A = fpSeries(k), D = A.slice(-Math.max(4, Math.min(12, Math.floor(W / 34))));
  if (hd) { const last = A[A.length - 1]; hd.innerHTML = last ? `<b class="${k === 'f' ? (last[1] >= 0 ? 'up-t' : 'down-t') : ''}">${esc(fmt(last[1]))}</b><small>${esc(ayAd(last[0], true))}</small>` : '<b class="mute">—</b>'; }
  if (!D.length) { box.innerHTML = '<p class="note fp-wait">İki aylık rapor gelince görünür.</p>'; return; }
  const mx = Math.max(0, ...D.map(d => d[1])), mn = Math.min(0, ...D.map(d => d[1])), span = (mx - mn) || 1;
  const bw = (W - L - R) / D.length, Y = v => T + (mx - v) / span * (H - T - B);
  let g = `<line x1="${L}" x2="${W - R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="bc-grid"/>`;
  D.forEach(([m, v], i) => {
    const x = L + i * bw + bw * 0.14, w = bw * 0.72, y = Math.min(Y(v), Y(0)), h = Math.max(1.5, Math.abs(Y(v) - Y(0)));
    const cls = k === 'f' ? (v >= 0 ? 'up' : 'down') : (i === D.length - 1 ? 'last' : '');
    g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="fp-mb ${cls}"><title>${esc(ayAd(m))}: ${esc(fmt(v))}</title></rect>`;
    g += `<line x1="${x.toFixed(1)}" x2="${(x + w).toFixed(1)}" y1="${(v >= 0 ? y : y + h).toFixed(1)}" y2="${(v >= 0 ? y : y + h).toFixed(1)}" class="fp-mcap ${cls}"/>`;
    if (D.length <= 6 || (D.length - 1 - i) % 2 === 0) g += `<text x="${(x + w / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="bc-ax">${esc(AY_TR[+m.slice(5) - 1].slice(0, 3))}</text>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(FP_MINI.find(x => x[0] === k)[1])}">${g}</svg>`;
}
function fpBars() { FP_MINI.forEach(([k]) => fpMini(k)); }

/* fon sayfası: aylık getiri ısı haritası (ay sonu pay fiyatlarından) */
function fpHeat(M) {
  const ret = {};
  for (let i = 1; i < M.length; i++) {
    const [k, , , p] = M[i], pk = ayAdd(k, -1), prev = M[i - 1];
    ret[k] = prev[0] === pk && prev[3] ? (p / prev[3] - 1) * 100 : (M[i][4] != null ? M[i][4] : null);
  }
  if (M.length && M[0][4] != null && ret[M[0][0]] == null) ret[M[0][0]] = M[0][4];
  const ks = Object.keys(ret).filter(k => ret[k] != null);
  if (ks.length < 3) return '';
  const ys = [...new Set(ks.map(k => k.slice(0, 4)))].sort().reverse();
  const mx = Math.max(5, ...ks.map(k => Math.abs(ret[k])).sort((a, b) => a - b).slice(0, Math.ceil(ks.length * 0.9)));
  const bg = v => { const a = Math.min(1, Math.abs(v) / mx) * 0.85 + 0.08; return v >= 0 ? `rgba(22,163,74,${a.toFixed(2)})` : `rgba(220,38,38,${a.toFixed(2)})`; };
  const cell = v => v == null ? '<td class="hm-e"></td>' : `<td style="background:${bg(v)}" class="${Math.abs(v) / mx > 0.55 ? 'hm-w' : ''}">${F[1].format(v)}</td>`;
  const rows = ys.map(y => {
    let yr = 1, n = 0;
    const cs = Array.from({ length: 12 }, (_, m) => { const v = ret[`${y}-${String(m + 1).padStart(2, '0')}`]; if (v != null) { yr *= 1 + v / 100; n++; } return cell(v ?? null); }).join('');
    const yv = n ? (yr - 1) * 100 : null;
    return `<tr><th>${y}</th>${cs}<td class="hm-y ${yv == null ? '' : yv >= 0 ? 'up' : 'down'}">${yv == null ? '' : F[1].format(yv)}</td></tr>`;
  }).join('');
  const yy = ys.slice(0, 6), yv = {};
  for (const y of yy) { let v = 1, n = 0; for (let m = 1; m <= 12; m++) { const r = ret[`${y}-${String(m).padStart(2, '0')}`]; if (r != null) { v *= 1 + r / 100; n++; } } yv[y] = n ? (v - 1) * 100 : null; }
  const mob = `<table class="fp-heat fp-heat-m"><thead><tr><th></th>${yy.map(y => `<th>${y}</th>`).join('')}</tr></thead><tbody>${AY_TR.map((a, m) => `<tr><th>${esc(a.slice(0, 3))}</th>${yy.map(y => cell(ret[`${y}-${String(m + 1).padStart(2, '0')}`] ?? null)).join('')}</tr>`).join('')}
    <tr><th>Yıl</th>${yy.map(y => `<td class="hm-y ${yv[y] == null ? '' : yv[y] >= 0 ? 'up' : 'down'}">${yv[y] == null ? '' : F[1].format(yv[y])}</td>`).join('')}</tr></tbody></table>`;
  return `<section class="panel fs-card"><div class="fp-ch"><h3>Aylık getiri ısı haritası</h3><small class="mute">% · ay sonu pay fiyatlarından</small></div>
    <div class="fp-heat-w"><table class="fp-heat"><thead><tr><th></th>${AY_TR.map(a => `<th>${esc(a.slice(0, 3))}</th>`).join('')}<th>Yıl</th></tr></thead><tbody>${rows}</tbody></table>${mob}</div>
    <p class="note">Her kutu o ayın getirisidir; “Yıl” sütunu o yılın raporu olan aylarının bileşik getirisidir.</p></section>`;
}
function fpRetCmp() {
  const box = $('#fpRc'); if (!box || !fst || !fst.fp) return;
  const rng = fst.rc || fst.rng;
  const L = [[fst.code, fpRet(fst.fp, rng), FP_COL.F, 1], ...FP_CMP.map(([s, n]) => [n, cmpRet(s, fst.fp, rng), FP_COL[s], 0])].filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
  if (!L.length) { box.innerHTML = '<p class="note">Bu dönem için veri yok. Daha kısa bir dönem seçin.</p>'; return; }
  const W = Math.max(280, box.clientWidth || 600), H = 250, T = 24, B = 30, X0 = 46, R = 6;
  let mx = Math.max(0, ...L.map(x => x[1])), mn = Math.min(0, ...L.map(x => x[1]));
  const pad = (mx - mn) * 0.12 || 1; if (mx > 0) mx += pad; if (mn < 0) mn -= pad * 1.4; if (mx === 0 && mn === 0) mx = 1;
  const Y = v => T + (mx - v) / (mx - mn) * (H - T - B);
  let g = niceTicks(mn, mx).map(v => `<line x1="${X0}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${v === 0 ? 'bc-zero' : 'bc-grid'}"/><text x="${X0 - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="bc-ax">%${esc(F[0].format(v))}</text>`).join('');
  const bw = Math.min((W - X0 - R) / L.length, 120), x0 = X0 + ((W - X0 - R) - bw * L.length) / 2;
  L.forEach(([n, v, c, me], i) => {
    const x = x0 + i * bw + bw * 0.16, w = bw * 0.68, y = Math.min(Y(v), Y(0)), h = Math.max(1.5, Math.abs(Y(v) - Y(0)));
    g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${c}" class="fp-rcb${me ? ' me' : ''}"><title>${esc(n)}: ${esc(fmtPct(v))}</title></rect>`;
    g += `<text x="${(x + w / 2).toFixed(1)}" y="${(v >= 0 ? y - 7 : y + h + 15).toFixed(1)}" text-anchor="middle" class="fp-rcv ${v >= 0 ? 'up' : 'down'}">${esc(fmtPct(v))}</text>`;
    g += `<text x="${(x + w / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="bc-ax fp-rcn${me ? ' me' : ''}">${esc(bw < 76 ? ({ 'BIST 100': 'BIST', 'Gram altın': 'Altın' }[n] || n) : n)}</text>`;
  });
  const ts = tufeSpan(fst.fp, rng), M2 = fpRows(fst.fp);
  const tn = ts ? `<p class="note">Enflasyon: TÜİK TÜFE, ${esc(ayAd(ts.b))} – ${esc(ayAd(ts.e))}${M2.length && ts.e !== M2[M2.length - 1][0] ? ` (${esc(ayAd(M2[M2.length - 1][0]))} enflasyonu henüz veri servisine düşmedi; aynı uzunlukta son açıklanan döneme göre)` : ''}.</p>` : '';
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Getiri karşılaştırma">${g}</svg>${tn}`;
}
const fpRcSel = () => `<select id="fpRcR" class="fp-sel" aria-label="Dönem">${FP_RNG.map(r => `<option value="${r[0]}"${(fst.rc || fst.rng) === r[0] ? ' selected' : ''}>${esc(r[0] === 'YB' ? 'Yılbaşından beri' : r[1])}</option>`).join('')}</select>`;

const fpLbl = r => r[0] === 'YB' ? (fst && fpRows(fst.fp).length ? fpRows(fst.fp).slice(-1)[0][0].slice(0, 4) + ' yılbaşından beri' : 'Yılbaşından beri') : r[1];

function fpRngHtml() {
  return FP_RNG.map(r => { const v = fst.fp ? fpRet(fst.fp, r[0]) : null; const yb = r[0] === 'YB' && fpRows(fst.fp).length ? fpRows(fst.fp).slice(-1)[0][0].slice(0, 4) : r[1];
    return `<button type="button" data-r="${r[0]}" class="${fst.rng === r[0] ? 'on' : ''}"><small>${esc(yb)}</small>${pctS(v)}</button>`; }).join('');
}

function fpPosRows(L, kind) {
  if (!L.length) return `<tr><td colspan="3" class="note">${kind === 'top' ? 'Pozisyon yok.' : 'Değişiklik yok.'}</td></tr>`;
  return L.map(x => `<tr${x.f ? ` data-f="${esc(x.s)}" class="fp-go" tabindex="0"` : ''}><td><span class="fp-sym">${x.logo || ''}<b>${esc(x.lbl)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></td><td class="num">%${F[2].format(x.w)}</td><td class="num">${x.ch}</td></tr>`).join('');
}
// Hisse portföyü: bütün hisseler, bu ay ve önceki ay ağırlığı yan yana çubuk, değişim ve önceki sıra
function fpEq(son, once) {
  const eq = h => h[1] === 'Hisse senedi' && h[0] !== h[1];
  const cur = (son.h || []).filter(eq).sort((a, b) => b[2] - a[2]);
  if (cur.length < 2) return '';
  const prev = once ? (once.h || []).filter(eq).sort((a, b) => b[2] - a[2]) : [];
  const pr = new Map(prev.map((h, i) => [h[0], [i + 1, h[2]]]));
  const mx = Math.max(...cur.map(h => h[2]), ...prev.map(h => h[2]), 0.01);
  const row = (h, i) => {
    const p = pr.get(h[0]), b = mkt.bist?.n?.[h[0]], d = p ? h[2] - p[1] : null;
    const rk = !once ? '' : !p ? '<span class="fq-new">Yeni</span>' : `#${p[0]}${p[0] > i + 1 ? '<i class="up-t">▲</i>' : p[0] < i + 1 ? '<i class="down-t">▼</i>' : '<i class="mute">–</i>'}`;
    return `<li data-s="${esc(h[0])}" tabindex="0"><span class="fq-n">${i + 1}.</span><span class="fq-s">${b ? bLogo(h[0], b[2], 'sm') : ''}<b>${esc(h[0])}</b></span>
      <span class="fq-b"><i style="width:${(h[2] / mx * 100).toFixed(1)}%"></i>${p ? `<em style="width:${(p[1] / mx * 100).toFixed(1)}%"></em>` : ''}</span>
      <span class="fq-w">%${F[2].format(h[2])}${d != null ? ` <small class="${d > 0.005 ? 'up-t' : d < -0.005 ? 'down-t' : 'mute'}">${d > 0 ? '+' : ''}${F[2].format(d)}</small>` : ''}</span><span class="fq-r">${rk}</span></li>`;
  };
  const half = Math.ceil(cur.length / 2), L = cur.map(row);
  const sum = cur.reduce((a, h) => a + h[2], 0);
  return `<section class="panel fq"><div class="fq-h"><h3>Hisse portföyü <small>(${cur.length} hisse · fonun %${F[1].format(sum)}’i)</small></h3>
    ${once ? `<span class="fq-lg"><i></i>${esc(ayAd(son.ay))}<em></em>${esc(ayAd(once.ay))}</span>` : ''}</div>
    <div class="fq-cols"><ol class="fq-l">${L.slice(0, half).join('')}</ol><ol class="fq-l">${L.slice(half).join('')}</ol></div>
    ${once ? `<p class="note">Ağırlık fon toplam değerine göredir. Yeşil/kırmızı sayı ${esc(ayAd(once.ay))} ayına göre yüzde puan değişimi; “#” önceki aydaki sırası.</p>` : ''}</section>`;
}
document.addEventListener('click', e => { const li = e.target.closest('.fq-l li[data-s]'); if (li && typeof openBist === 'function') openBist(li.dataset.s); });
function fpPos(son, once) {
  const nm = s => { const n = mkt.bist?.n?.[s]; return n ? n[0].replace(/\s+(A\.?\s?[SŞ]\.?|T\.?A\.?[SŞ]\.?|Class [A-Z]|AS|AO)\b.*$/i, '') : ''; };
  const desc = (h) => {
    const [s, c, w, , n] = h, f = c.includes('fonu') && tf.by.get(s);
    const o = { s, c, w, f: !!f, lbl: s, sub: '' };
    if (c === 'Hisse senedi') { o.sub = nm(s); const b = mkt.bist?.n?.[s]; if (b) o.logo = bLogo(s, b[2], 'sm'); }
    else if (f) o.sub = f[1].length > 42 ? f[1].slice(0, 40) + '…' : f[1];
    else if (s !== c) { const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s); if (isin && n) { o.lbl = n.length > 26 ? n.slice(0, 25) + '…' : n; o.sub = s; } else o.sub = c + (n ? ' · ' + n : ''); }
    return o;
  };
  const real = h => h[0] !== h[1];
  const cur = (son.h || []).filter(real);
  const top = cur.slice(0, 10).map(h => { const o = desc(h); const p = once && (once.h || []).find(x => x[0] === h[0] && x[1] === h[1]); o.ch = !once ? '' : p ? pctS(h[2] - p[2]).replace('%', ' puan') : '<span class="fp-new">Yeni</span>'; return o; });
  let inc = [], dec = [];
  if (once) {
    const prev = new Map((once.h || []).filter(real).map(h => [h[1] + '|' + h[0], h]));
    const seen = new Set();
    for (const h of cur) {
      const k = h[1] + '|' + h[0]; seen.add(k); const p = prev.get(k), o = desc(h);
      if (!p) { o.ch = '<span class="fp-new">Yeni</span>'; o.k = h[2] + 100; inc.push(o); continue; }
      const dn = h[3] != null && p[3] ? h[3] / p[3] - 1 : null, dw = h[2] - p[2];
      if (dn != null ? dn > 0.005 : dw > 0.1) { o.ch = dn != null ? `<span class="up-t">Adet ${fmtPct(dn * 100)}</span>` : pctS(dw).replace('%', ' puan'); o.k = dn != null ? h[2] * dn : dw; inc.push(o); }
      else if (dn != null ? dn < -0.005 : dw < -0.1) { o.ch = dn != null ? `<span class="down-t">Adet ${fmtPct(dn * 100)}</span>` : pctS(dw).replace('%', ' puan'); o.k = dn != null ? p[2] * dn : dw; dec.push(o); }
    }
    for (const [k, p] of prev) if (!seen.has(k)) { const o = desc(p); o.w = 0; o.ch = '<span class="fp-out">Çıkarıldı</span>'; o.k = -p[2] - 100; dec.push(o); }
    inc = inc.sort((a, b) => b.k - a.k).slice(0, 10); dec = dec.sort((a, b) => a.k - b.k).slice(0, 10);
  }
  const tbl = (t, L, kind, ch) => `<section class="panel fp-pos"><h3>${t}</h3><table class="pf-table fp-t"><thead><tr><th>Varlık</th><th class="num">Ağırlık</th><th class="num">${ch}</th></tr></thead><tbody>${fpPosRows(L, kind)}</tbody></table></section>`;
  const ay = son.ay ? ayAd(son.ay) : '', pay = once && once.ay ? ayAd(once.ay) : '';
  let html = `<div class="fp-pos3">${tbl('En büyük pozisyonlar', top, 'top', pay ? 'Değişim' : '')}`;
  html += once ? tbl('Artırılan pozisyonlar', inc, 'inc', 'Değişim') + tbl('Azaltılan pozisyonlar', dec, 'dec', 'Değişim') :
    `<section class="panel fp-pos fp-span2"><h3>Artırılan ve azaltılan pozisyonlar</h3><p class="note">Bir önceki ayın raporu aktarıldığında ${esc(ay)} ile karşılaştırma burada görünecek.</p></section>`;
  html += '</div>';
  if (cur.length > 10) html += `<details class="panel fp-all"><summary>Bütün pozisyonlar (${cur.length})</summary><div class="scroll"><table class="pf-table fp-t"><thead><tr><th>Varlık</th><th>Tür</th><th class="num">Ağırlık</th></tr></thead><tbody>${cur.map(h => { const o = desc(h); return `<tr${o.f ? ` data-f="${esc(o.s)}" class="fp-go" tabindex="0"` : ''}><td><span class="fp-sym">${o.logo || ''}<b>${esc(o.lbl)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></td><td class="tf-k">${esc(h[1])}</td><td class="num">%${F[2].format(h[2])}</td></tr>`; }).join('')}</tbody></table></div></details>`;
  if (pay) html += `<p class="note">Değişim: ${esc(pay)} raporuna göre. “Adet” pozisyondaki pay/nominal miktarın değişimidir; “puan” fon içindeki ağırlığın yüzde puan olarak değişimidir.</p>`;
  return html;
}

function fpDag(son) {
  const D = Object.entries(son.dag || {}).filter(([, v]) => v > 0.004);
  if (!D.length) return '';
  return `<ul class="fp-dag2">${D.map(([k, v], i) => `<li><div><span>${esc(k)}</span><b>%${F[2].format(v)}</b></div><i><b style="width:${Math.min(100, Math.max(0.6, v)).toFixed(2)}%;background:${DAG_COL[i % DAG_COL.length]}"></b></i></li>`).join('')}</ul>`;
}

function fundHtml(r, d, fp) {
  const kur = tfKur(r);
  const M = fpRows(fp), L = M.length ? M[M.length - 1] : null, son = fp && fp.son;
  const facts = [['Kurucu', esc(kur)], [r[6] === 'E' ? 'Fon türü' : 'Şemsiye', esc(r[3])], ['Kategori', esc(r[4])]];
  if (L && L[1] != null) facts.push(['Fon büyüklüğü', tl(L[1]) + ` <small class="mute">(${esc(ayAd(L[0], true))})</small>`]);
  if (L && L[2] != null) facts.push(['Tedavüldeki pay', fmtBig(L[2])]);
  if (d) {
    const pn = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? '%' + x.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '%' + esc(v); };
    if (d.ucret) facts.push([d.ucretT === 'isletim' ? 'Yıllık fon işletim gideri' : 'Yıllık yönetim ücreti', pn(d.ucret)]);
    if (d.tgk) facts.push(['Fon toplam gider kesintisi', pn(d.tgk)]);
    if (son && son.gider != null) facts.push(['Aylık toplam gider oranı', '%' + F[2].format(son.gider)]);
    if (d.risk) facts.push(['Risk değeri (1–7)', riskBar(d.risk)]);
    if (d.perf) facts.push(['Performans ücreti', '%' + esc(d.perf)]);
    if (d.isin) facts.push(['ISIN', esc(d.isin)]);
    if (d.arz) facts.push(['Halka arz tarihi', esc(d.arz)]);
    if (d.denetim) facts.push(['Bağımsız denetim', esc(d.denetim)]);
  }
  facts.push(['Yatırımcı', r[5] ? 'Yalnızca nitelikli yatırımcı (serbest fon)' : 'Herkese açık']);
  const same = tf.j.f.filter(x => x[2] === r[2] && x[0] !== r[0] && x[6] === r[6] && (r[5] || !x[5]) && x[4] === r[4]).slice(0, 12);
  const kat = tf.j.f.filter(x => x[4] === r[4] && x[2] !== r[2] && x[6] === r[6] && !x[5]).slice(0, 12);
  const chips = L2 => L2.map(x => `<button type="button" class="fs-chip" data-f="${esc(x[0])}" title="${esc(x[1])}"><b>${esc(x[0])}</b>${esc(kurShort(tfKur(x)))}</button>`).join('');
  const card = (t, inner, cls = '') => `<section class="panel fs-card ${cls}"><h3>${t}</h3>${inner}</section>`;
  let main = '';
  // fiyat ve getiri
  if (fp === undefined) main += card('Fiyat ve getiri', '<p class="note fp-wait">Aylık rapor verisi yükleniyor…</p>');
  else if (!M.length) main += card('Fiyat ve getiri', `<p class="fs-txt">Bu fonun aylık portföy raporu henüz sitemize aktarılmadı. Raporlar KAP’tan her saat sırayla aktarılıyor; birkaç saat içinde fiyat, getiri, pozisyonlar ve varlık dağılımı burada görünecek.</p><a class="btn ghost-d small" href="${esc(kapUrl(r))}" target="_blank" rel="noopener">KAP’ta fon bildirimleri ↗</a>`);
  else {
    main += `<section class="panel fs-card fp-px"><div class="fp-rng" id="fpRng">${fpRngHtml()}</div>
      <div id="fpChart" class="fp-chart"></div><div class="bc-leg" id="fpLeg"></div>
      <div class="fp-cmp" id="fpCmp">${FP_CMP.map(([s, n]) => `<button type="button" data-c="${s}" class="${fst.cmp.has(s) ? 'on' : ''}" style="--c:${FP_COL[s]}"><i>${fst.cmp.has(s) ? '✓' : '+'}</i>${esc(n)}</button>`).join('')}</div>
      <p class="note">Ay sonu pay fiyatları (KAP aylık raporları). Günlük fiyat yalnızca TEFAS’ta yayımlanır: <a href="${esc(tefasUrl(r[0]))}" target="_blank" rel="noopener">TEFAS’ta ${esc(r[0])} ↗</a></p></section>`;
    main += `<div class="fp-mini3">${FP_MINI.map(([k, t]) => `<section class="panel fp-mini"><h4>${t}</h4><div class="fp-mh" id="fpH${k}"></div><div class="fp-bars" id="fpB${k}"></div></section>`).join('')}</div>
      <p class="note fp-mnote">Nakit giriş-çıkışı, tedavüldeki pay sayısının aylık değişiminden hesaplanan tahmindir. Fonun yatırımcı sayısı yalnızca TEFAS’ta yayımlanır: <a href="${esc(tefasUrl(r[0]))}" target="_blank" rel="noopener">${esc(r[0])} yatırımcı sayısı TEFAS’ta ↗</a></p>`;
    main += `<section class="panel fs-card"><div class="fp-ch"><h3>Getiri karşılaştırma</h3>${fpRcSel()}</div><div id="fpRc" class="fp-bars"></div></section>`;
    main += fpHeat(M);
  }
  let pos = '', more = '';
  if (son && son.h) {
    pos += `<p class="fp-src">Bu sayfadaki portföy verileri ${esc(r[0])} fonunun KAP’ta ${esc(son.tarih || '')} tarihinde yayımlanan <b>${esc(ayAd(son.ay))}</b> portföy dağılım raporuna dayanır. <a href="${esc(kapUrl(r))}" target="_blank" rel="noopener">KAP ↗</a></p>`;
    pos += fpEq(son, fp.once && fp.once.h ? fp.once : null);
    pos += fpPos(son, fp.once && fp.once.h ? fp.once : null);
  }
  // KAP'tan çözülmeden gelen "$3f" gibi iç kayıt numaraları gösterilmez
  const ok = v => typeof v === 'string' && v.trim() && !/^\$[0-9a-f]{1,6}$/.test(v.trim());
  const tcase = v => v.toLocaleLowerCase('tr').replace(/(^|[\s.'-])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr'));
  const olc = d && d.olcut && d.olcut.filter(x => ok(x[0]));
  if ((d && ok(d.strateji)) || (olc && olc.length)) {
    let h = '';
    if (d && ok(d.strateji)) { const t = d.strateji.trim(); h += t.length > 420 ? `<p class="fs-txt fp-clamp">${esc(t)}</p><button type="button" class="fp-more-btn">Devamını oku</button>` : `<p class="fs-txt">${esc(t)}</p>`; }
    if (olc && olc.length) {
      h += `${d && ok(d.strateji) ? '<h4 class="fp-sub">Karşılaştırma ölçütü</h4>' : ''}<ul class="fp-olc">${olc.map(([n, o]) => { const w = parseFloat(String(o).replace(',', '.')); return `<li><div><span>${esc(n)}</span><b>${o ? '%' + esc(o) : ''}</b></div>${w > 0 ? `<i><b style="width:${Math.min(100, w)}%"></b></i>` : ''}</li>`; }).join('')}</ul>`;
    }
    more += card(d && ok(d.strateji) ? 'Yatırım stratejisi' : 'Karşılaştırma ölçütü', h);
  }
  if (d && d.alim) {
    const a = d.alim, rows = [];
    const saat = ok(a.alimSatimSaatleri) ? a.alimSatimSaatleri.trim() : '';
    if (saat && saat.length <= 60) rows.push(['İşlem saati', esc(saat)]);
    if (ok(a.alinabilecekAsgariPayAdedi)) rows.push(['En az alım', esc(a.alinabilecekAsgariPayAdedi) + ' pay']);
    if (d.giris) rows.push(['Giriş komisyonu', esc(d.giris)]);
    if (d.cikis) rows.push(['Çıkış komisyonu', esc(d.cikis)]);
    let h = rows.length ? `<dl class="fs-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
    if (saat.length > 60) h += `<h4 class="fp-sub">İşlem saati ve valör</h4>${saat.length > 300 ? `<p class="fs-txt fp-small fp-clamp">${esc(saat)}</p><button type="button" class="fp-more-btn">Devamını oku</button>` : `<p class="fs-txt fp-small">${esc(saat)}</p>`}`;
    if (ok(a.alimSatimYerleri)) h += `<h4 class="fp-sub">Nereden alınır</h4><p class="fs-txt fp-small">${esc(a.alimSatimYerleri.trim().replace(/\s*,\s*$/, '').replace(/\s+,/g, ','))}</p>`;
    if (ok(a.digerOnemliBilgiler)) h += `<details class="fs-more"><summary>Diğer önemli bilgiler</summary><p class="fs-txt fp-small">${esc(a.digerOnemliBilgiler)}</p></details>`;
    if (h) more += card('Alım-satım', h);
  }
  if (d && d.bant && d.bant.length) {
    const keys = [...new Set(d.bant.flatMap(x => Object.keys(x)))].slice(0, 6);
    more += card('İçtüzüğe göre varlık sınırları', `<div class="scroll"><table class="pf-table"><thead><tr>${keys.map(k => `<th>${esc(humanKey(k))}</th>`).join('')}</tr></thead><tbody>${d.bant.map(x => `<tr>${keys.map(k => `<td>${esc(x[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  }
  const ppl = [...(d && d.mudur || []).map(n => [n, 'Fon müdürü']), ...(d && d.yonetici || []).filter(n => !(d.mudur || []).includes(n)).map(n => [n, 'Portföy yöneticisi'])].filter(x => ok(x[0]));
  if (ppl.length) more += card('Fonu yönetenler', `<ul class="fp-ppl">${ppl.map(([n, g]) => { const t = tcase(n.trim()); const ini = t.split(/\s+/).filter(Boolean); return `<li><i>${esc((ini[0] || '')[0] || '')}${esc((ini[ini.length - 1] || '')[0] || '')}</i><span>${esc(t)}</span><small class="${g === 'Fon müdürü' ? 'on' : ''}">${g}</small></li>`; }).join('')}</ul>`);
  let sim = '';
  if (same.length) sim += `<h4 class="fp-sub">${esc(kurShort(kur))} ${esc(r[4].toLocaleLowerCase('tr'))} fonları</h4><div class="fs-chips">${chips(same)}</div>`;
  if (kat.length) sim += `<h4 class="fp-sub">Diğer kurucuların ${esc(r[4].toLocaleLowerCase('tr'))} fonları</h4><div class="fs-chips">${chips(kat)}</div>`;

  let side = card('Fon bilgileri', `<dl class="fs-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>${d ? `<p class="note">Kaynak: KAP, ${esc(d.t || '')}</p>` : '<p class="note">Ayrıntılar yükleniyor ya da henüz alınmadı.</p>'}`);
  if (son && son.dag) side += card(`Varlık dağılımı <small>${esc(ayAd(son.ay))} sonu</small>`, fpDag(son));
  const links = `<div class="fs-links">
      <a class="btn" href="${esc(tefasUrl(r[0]))}" target="_blank" rel="noopener">TEFAS ↗</a>
      <a class="btn ghost-d" href="${esc(kapUrl(r))}" target="_blank" rel="noopener">KAP fon sayfası ↗</a>
      ${d && d.web && /^https?:\/\//.test(d.web) ? `<a class="btn ghost-d" href="${esc(d.web)}" target="_blank" rel="noopener">Kurucunun sayfası ↗</a>` : ''}
    </div>`;
  const px = L ? `<div class="fp-hpx"><span>${esc(ayAd(L[0]))} sonu pay fiyatı</span><b>₺${fmtPx(L[3])}</b>${L[4] != null ? `<em class="chg ${L[4] >= 0 ? 'up' : 'down'}">${fmtPct(L[4])}</em>` : ''}</div>` : '';
  return `<header class="fs-head"><div class="fp-hl"><p class="fs-kind">${r[6] === 'E' ? 'Emeklilik fonu' : 'Yatırım fonu'} · ${esc(r[3])} · ${esc(r[4])}${r[5] ? ' · Serbest' : ''}</p><h2 id="fTitle">${esc(r[0])} ${favStar('t:' + r[0])}${almBtn('t:' + r[0])}</h2><p class="fs-name">${esc(r[1])}</p><p class="fs-kur">${esc(kur)}</p></div>${px}</header>${links}
    <div class="fs-grid"><div class="fs-main">${main}</div><aside class="fs-side">${side}</aside></div>
    ${pos ? `<div class="fp-posw">${pos}</div>` : ''}${more ? `<div class="fp-more">${more}</div>` : ''}${sim ? `<section class="panel fs-card fp-sim"><h3>Benzer fonlar</h3>${sim}</section>` : ''}`;
}
function fpDraw() { fpChart(); fpBars(); fpRetCmp(); }
function fpRender() {
  if (!fst || fCode !== fst.code || fSheet.hidden) return;
  $('#fBody').innerHTML = fundHtml(fst.r, fst.d, fst.fp);
  fpDraw();
}
async function openFund(code) {
  await tfInit();
  const r = tf.by.get(code); if (!r) { open(tefasUrl(code), '_blank', 'noopener'); return; }
  fCode = code;
  fst = { code, r, d: null, fp: undefined, rng: '1Y', cmp: new Set(fst ? fst.cmp : []), bh: fst ? fst.bh : {}, rc: '', tufe: null };
  if (document.body.dataset.area !== 'fon') setArea('fon', { keepChart: true });
  $('#fBody').innerHTML = fundHtml(r, null, undefined);
  fSheet.hidden = false; fSheet.style.zIndex = String(++sheetZ); document.body.classList.add('noscroll'); fSheet.querySelector('.sheet-in').scrollTop = 0; $('#fClose').focus();
  if (!mkt.bist) loadBist();
  const st = fst;
  const [d, fp] = await Promise.all([fonGet(`fd/${code}.json`, 864e5), loadFP(code)]);
  if (fst !== st) return;
  st.d = d; st.fp = fp || null;
  if (fp && !fpRows(fp).find(x => x[0] === fpBase(fp, st.rng))) {
    // 1 yıllık veri yoksa elde olan en uzun dönemi seç
    const ok = FP_RNG.filter(x => fpRows(fp).find(m => m[0] === fpBase(fp, x[0])));
    if (ok.length) st.rng = ok[ok.length - 1][0]; else if (fpRet(fp, '1Y') != null) st.rng = '1Y';
  }
  fpRender();
  // karşılaştırma için endeks ve kur geçmişi (getiri karşılaştırma kartı da kullanır)
  loadTufe().then(t => { if (fst === st && t) { st.tufe = t; fpChart(); fpRetCmp(); } });
  Promise.all(FP_CMP.filter(([s]) => s !== 'TUFE').map(([s]) => st.bh[s] ? null : loadBH(s).then(h => { if (h) st.bh[s] = h; }))).then(() => { if (fst === st) { fpChart(); fpRetCmp(); } });
}
$('#fBody').addEventListener('click', e => {
  if (!fst) return;
  const rb = e.target.closest('#fpRng [data-r]'); if (rb) { fst.rng = rb.dataset.r; $('#fpRng').innerHTML = fpRngHtml(); if (!fst.rc && $('#fpRcR')) $('#fpRcR').value = fst.rng; fpChart(); fpRetCmp(); return; }
  const cb = e.target.closest('#fpCmp [data-c]'); if (cb) { const s = cb.dataset.c; if (fst.cmp.has(s)) fst.cmp.delete(s); else fst.cmp.add(s); cb.classList.toggle('on', fst.cmp.has(s)); cb.querySelector('i').textContent = fst.cmp.has(s) ? '✓' : '+'; fpChart(); return; }
  const mb = e.target.closest('.fp-more-btn'); if (mb) { const p = mb.previousElementSibling; const o = p.classList.toggle('fp-clamp'); mb.textContent = o ? 'Devamını oku' : 'Daha az göster'; return; }
  const go = e.target.closest('tr.fp-go[data-f]'); if (go) openFund(go.dataset.f);
});
document.addEventListener('pvx:theme', () => { if (fst && !fSheet.hidden) fpRender(); });
$('#fBody').addEventListener('change', e => { if (fst && e.target.id === 'fpRcR') { fst.rc = e.target.value; fpRetCmp(); } });
$('#fBody').addEventListener('keydown', e => { if (e.key === 'Enter') { const go = e.target.closest('tr.fp-go[data-f]'); if (go) openFund(go.dataset.f); } });
{ let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (fst && !fSheet.hidden) fpDraw(); }, 150); }); }
$('#fPf').addEventListener('click', () => {
  const r = tf && tf.by.get(fCode); if (!r) return;
  closeFund();
  form.querySelector('input[value=fon]').checked = true; syncKind();
  $('#fSym').value = r[0]; $('#fQty').value = ''; $('#fCost').value = ''; $('#fPx').value = '';
  $('#fMsg').textContent = `${r[0]}: adet, alış fiyatı ve TEFAS’taki güncel fiyatı (₺) girin.`;
  $('#portfoy').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#fQty').focus({ preventScroll: true }), 500);
});

/* alan değiştiren bağlantılar (ör. her alandan "Fonlar" menüsü): önce alanı aç, sonra bölüme git */
document.addEventListener('click', e => {
  const l = e.target.closest('a[data-to]'); if (!l) return;
  setHome(false); if (document.body.dataset.area !== l.dataset.to) setArea(l.dataset.to);
  const t = document.querySelector(l.getAttribute('href'));
  if (t) {
    e.preventDefault(); setTimeout(() => t.scrollIntoView({ block: 'start' }), 60);
    // sonradan yüklenen bölümler sayfayı kaydırırsa hedefe yeniden hizala
    let y0 = null;
    for (const ms of [900, 1700, 2600]) setTimeout(() => { const y = t.getBoundingClientRect().top; if (y0 === null) y0 = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0; if (Math.abs(y - y0) > 40) t.scrollIntoView({ block: 'start', behavior: 'instant' }); }, ms);
  }
}, true);

/* ======================= TEMETTÜ: BIST ve ABD hisseleri, ETF'ler, temettü fonları tek bölümde ======================= */
var dv = null;
// gün sayısı (1970'ten beri) → "15 Ara 2026"
function dvDay(n, short) { return n == null ? '—' : new Date(n * 864e5).toLocaleDateString('tr-TR', short ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
// temettü tutarı: 1'in üstünde iki hane (4,65), küçük tutarlarda daha fazla (0,0498)
const DV_F = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dvAmt = v => v == null ? '—' : v >= 1 ? F[2].format(v) : DV_F.format(v);
// sıradaki (varsa) ya da son temettü: { ex, pay, amt, up }
function divOf(x) {
  const g = k => fundOf(x, k), today = Math.floor(Date.now() / 864e5);
  const xu = g('dxu'), xr = g('dxr');
  if (xu != null && xu >= today - 1) return { ex: xu, pay: g('dpu'), amt: g('dau'), up: true, dps: g('dps') };
  if (xr != null) return { ex: xr, pay: g('dpr'), amt: g('dar'), up: xr >= today, dps: g('dps') };
  return { ex: null, pay: null, amt: null, up: false, dps: g('dps') };
}
const DV_PAGE = 50;
function dvRows() {
  const t = dv.t, q = dv.q.toLocaleUpperCase('tr').trim(), upOnly = dv.min === 'up', min = upOnly ? 0 : +dv.min || 0;
  const dy = x => fundOf(x, 'dy');
  let L = [];
  if (t === 'b') L = (mkt.brows || []).filter(x => x.t === 'H');
  else if (t === 'u') L = (mkt.rows || []).filter(x => x.t === 'H');
  else if (t === 'e') L = [...(mkt.rows || []).filter(x => x.t === 'E'), ...(mkt.brows || []).filter(x => x.t === 'E')];
  if (t !== 'f') {
    L = L.filter(x => { if (upOnly && !divOf(x).up) return false; const v = dy(x); return (upOnly ? v == null || v >= 0 : v != null && v > 0 && v >= min) && (x.t === 'E' ? v <= 25 && !/\b(short|ultra|ultrashort|ultrapro|bear|inverse|[23]x|-[123]x)\b/i.test(x.n) && (x.aum || 0) >= (x.m === 'bist' ? 1e7 : 1e8) && x.aum < 1e13 : v <= 40 && (x.cap || 0) >= (x.m === 'bist' ? 1000 : 2000)); });
    if (q) L = L.filter(x => x.s.includes(q) || String(x.n).toLocaleUpperCase('tr').includes(q));
    return L.map(x => { const d = divOf(x); return { x, s: x.s, n: cleanCo(x.n), dy: dy(x), p: x.p, r1y: rowPer(x, '1Y'), cap: x.t === 'H' ? x.cap : x.aum, sec: x.t === 'H' ? secTr(x) : (x.m === 'bist' ? 'Borsa İstanbul' : 'ABD'), ex: d.ex, pay: d.pay, amt: d.amt, up: d.up, dps: d.dps }; });
  }
  if (!tf || !tf.j) return [];
  const S = tf.sum || {};
  return tf.j.f.filter(r => r[6] === 'Y' && !r[5] && isDiv(r) && (!q || r[0].includes(q) || r[1].toLocaleUpperCase('tr').includes(q) || tfKur(r).toLocaleUpperCase('tr').includes(q)))
    .map(r => { const s = S[r[0]] || []; return { r, s: r[0], n: r[1], kur: kurShort(tfKur(r)), v: s[1] ?? null, r1: s[3] ?? null, ry: s[4] ?? null, r12: s[5] ?? null, fee: fonFee(r[0]), tax: fonTax(r)[0], kat: isKat(r), serb: !!r[5] }; });
}
const DV_COLS = {
  stock: [['s', 'Hisse'], ['p', 'Fiyat', 1, 1], ['dy', 'Verim', 1], ['amt', '<span class="dv-dl">Hisse başı</span><span class="dv-ds">Tutar</span>', 1], ['ex', '<span class="dv-dl">Hak kullanım</span><span class="dv-ds">Tarih</span>', 1], ['pay', 'Ödeme', 1, 1], ['dps', 'Yıllık hisse başı', 1, 1], ['r1y', '1 yıl getiri', 1, 1]],
  etf: [['s', 'ETF / BYF'], ['sec', 'Piyasa', 0, 1], ['p', 'Fiyat', 1, 1], ['dy', 'Verim', 1], ['amt', '<span class="dv-dl">Pay başı</span><span class="dv-ds">Tutar</span>', 1], ['ex', '<span class="dv-dl">Hak kullanım</span><span class="dv-ds">Tarih</span>', 1], ['pay', 'Ödeme', 1, 1], ['r1y', '1 yıl getiri', 1, 1]],
  fon: [['s', 'Kod'], ['n', 'Fon adı'], ['kur', 'Kurucu', 0, 1], ['v', 'Büyüklük', 1, 1], ['r1', '1 ay', 1, 1], ['ry', 'Yılbaşı', 1, 1], ['r12', '1 yıl', 1], ['fee', 'Yönetim ücreti', 1, 1], ['tax', 'Stopaj', 1]],
};
// temettü takvimi: hak kullanım (temettüsüz işlem) gününe göre, geçen 2 hafta ve önümüzdeki 3 ay
function dvCalRender() {
  const m = dv.km || 'b', rows = (m === 'b' ? mkt.brows : mkt.rows) || [], ok = m === 'b' ? !!(mkt.bfund && rows.length) : !!(mkt.fund && rows.length);
  $('#dvHead').innerHTML = '<tr><th>Hisse</th><th class="num">Hisse başı</th><th class="num">Verim</th><th class="num dv-h">Ödeme günü</th><th class="num">Durum</th></tr>';
  if (!ok) { $('#dvBody').innerHTML = '<tr><td colspan="5" class="note">Veriler yükleniyor…</td></tr>'; $('#dvCnt').textContent = ''; $('#dvMore').hidden = true; return; }
  const today = Math.floor(Date.now() / 864e5), q = dv.q.toLocaleUpperCase('tr').trim(), E = [];
  for (const x of rows) {
    if (x.t !== 'H') continue;
    if (q && !x.s.includes(q) && !String(x.n).toLocaleUpperCase('tr').includes(q)) continue;
    const g = k => fundOf(x, k), seen = new Set();
    for (const [ex, pay, amt] of [[g('dxu'), g('dpu'), g('dau')], [g('dxr'), g('dpr'), g('dar')]]) {
      if (ex == null || seen.has(ex) || ex < today - 14 || ex > today + 92) continue;
      seen.add(ex); E.push({ x, ex, pay, amt, dy: x.p && amt ? amt / x.p * 100 : null });
    }
  }
  E.sort((a, b) => a.ex - b.ex || (b.x.cap || 0) - (a.x.cap || 0));
  // önce bugün ve sonrası, geçmiş en sonda
  const up = E.filter(e => e.ex >= today), past = E.filter(e => e.ex < today).reverse(), L = [...up, ...past];
  const show = L.slice(0, dv.n), wd = n => new Date(n * 864e5).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  let last = null, h = '';
  for (const e of show) {
    if (e.ex !== last) {
      const d = e.ex - today, tag = d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : d > 0 ? `${d} gün sonra` : `${-d} gün önce`;
      if (last !== null && last >= today && e.ex < today) h += '<tr class="dv-gh dv-ghp"><td colspan="5">Geçen iki hafta</td></tr>';
      h += `<tr class="dv-gh${d < 0 ? ' past' : ''}"><td colspan="5"><b>${esc(wd(e.ex))}</b> <small>${tag}</small></td></tr>`;
      last = e.ex;
    }
    const x = e.x, d = e.ex - today;
    h += `<tr data-s="${esc(x.s)}" data-m="${x.m}" tabindex="0"><td><span class="asset">${rowLogo(x)}<span><b>${esc(x.s)}</b><small>${esc(cleanCo(x.n))}</small></span></span></td>
      <td class="num"><b>${e.amt == null ? '—' : dvAmt(e.amt) + ' ' + curOf(x)}</b></td><td class="num">${e.dy ? `<b class="dv-y">%${F[2].format(e.dy)}</b>` : '<span class="mute">—</span>'}</td>
      <td class="num dv-h">${e.pay == null ? '<span class="mute">—</span>' : dvDay(e.pay)}</td><td class="num">${d < 0 ? '<span class="mute">Hak kullanıldı</span>' : d === 0 ? '<b class="dv-nx">Bugün</b>' : `<span class="dv-nx">${d} gün</span>`}</td></tr>`;
  }
  $('#dvBody').innerHTML = h || '<tr><td colspan="5" class="note">Bu aralıkta açıklanmış temettü yok.</td></tr>';
  $('#dvMore').hidden = L.length <= dv.n;
  $('#dvCnt').textContent = `${up.length.toLocaleString('tr-TR')} yaklaşan temettü (3 ay içinde) · ${past.length.toLocaleString('tr-TR')} son iki haftada hak kullanılan`;
  $('#dvNote').textContent = 'Hak kullanım günü: bu gün ve sonrasında alınan hisse o temettüyü almaz; temettü için hisseyi bir önceki işlem gününün kapanışına kadar almış olmak gerekir. Tutar stopaj öncesi hisse başına brüt tutardır; verim tek seferlik temettünün güncel fiyata oranıdır. Yalnızca şirketin açıkladığı ve veri kaynağına (TradingView) işlenmiş temettüler görünür; tarih ve tutarı KAP’taki bildirimden teyit edin.';
}
// KAP şirket bildirimleri: sermaye artırımı / azaltımı ve pay geri alımları (fon dalı ca.json, yarım saatte bir)
var caJ = null, caP = null;
/* ---------- Korku ve açgözlülük endeksi ---------- */
const FG_Z = [[0, 25, '#dc2626', 'Aşırı korku'], [25, 45, '#f97316', 'Korku'], [45, 55, '#eab308', 'Nötr'], [55, 75, '#84cc16', 'Açgözlülük'], [75, 100.01, '#16a34a', 'Aşırı açgözlülük']];
const fgZ = v => FG_Z.find(z => v >= z[0] && v < z[1]) || FG_Z[4];
function fgGauge(v) {
  const P = (x, r) => { const a = Math.PI * (1 - x / 100); return [(100 + r * Math.cos(a)).toFixed(2), (100 - r * Math.sin(a)).toFixed(2)]; };
  const arc = (a, b, c) => { const [x1, y1] = P(a + 0.6, 80), [x2, y2] = P(b - 0.6, 80); return `<path d="M${x1} ${y1} A80 80 0 0 1 ${x2} ${y2}" stroke="${c}" stroke-width="16" fill="none" stroke-linecap="butt" opacity=".9"/>`; };
  const [nx, ny] = P(v, 66);
  const ticks = [0, 25, 50, 75, 100].map(t => { const [x, y] = P(t, 100); return `<text x="${x}" y="${(+y + 4).toFixed(1)}" text-anchor="middle" class="fg-tk">${t}</text>`; }).join('');
  return `<svg viewBox="-16 -8 232 116" class="fg-g" role="img" aria-label="Korku ve açgözlülük: ${Math.round(v)}">${FG_Z.map(z => arc(z[0], Math.min(100, z[1]), z[2])).join('')}${ticks}
    <line x1="100" y1="100" x2="${nx}" y2="${ny}" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round"/><circle cx="100" cy="100" r="7" fill="var(--ink)"/></svg>`;
}
function fgHist(h) {
  if (!h || h.length < 3) return '';
  const W = 300, H = 70, n = h.length, x = i => (i / (n - 1) * W).toFixed(1), y = v => (H - v / 100 * H).toFixed(1);
  const bands = FG_Z.map(z => `<rect x="0" width="${W}" y="${y(Math.min(100, z[1]))}" height="${(Math.min(100, z[1]) - z[0]) / 100 * H}" fill="${z[2]}" opacity=".08"/>`).join('');
  const d = h.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[1])}`).join('');
  const f = s => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(2, 4)}`;
  return `<div class="fg-h"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bands}<path d="${d}" fill="none" stroke="var(--bord)" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg><div class="fg-hx"><span>${f(h[0][0])}</span><span>${f(h[n - 1][0])}</span></div></div>`;
}
function fgCard(t, x) {
  if (!x) return `<section class="panel fg-c"><h3>${t}</h3><p class="note">Bu piyasa için veri henüz hesaplanmadı.</p></section>`;
  const v = x.v, z = fgZ(v), h = x.h || [];
  const ago = (days, lbl) => { if (h.length < 2) return ''; const lim = new Date(Date.parse(x.d) - days * 864e5).toISOString().slice(0, 10); const p = [...h].reverse().find(q => q[0] <= lim); if (!p || p === h[h.length - 1]) return ''; const zz = fgZ(p[1]); return `<li><span>${lbl}</span><b style="--c:${zz[2]}">${Math.round(p[1])}</b><small>${zz[3]}</small></li>`; };
  const prev = h.length >= 2 ? (() => { const p = h[h.length - 2], zz = fgZ(p[1]); return `<li><span>Önceki gün</span><b style="--c:${zz[2]}">${Math.round(p[1])}</b><small>${zz[3]}</small></li>`; })() : '';
  const hist = [prev, ago(7, '1 hafta önce'), ago(30, '1 ay önce'), ago(365, '1 yıl önce')].join('');
  const comp = (x.c || []).map(([, n, s, d]) => { const zz = fgZ(s); return `<li><div><b>${esc(n)}</b><span style="color:${zz[2]}">${zz[3]}</span></div><i><em style="width:${Math.max(2, s).toFixed(0)}%;background:${zz[2]}"></em></i><small>${esc(d)}</small></li>`; }).join('');
  return `<section class="panel fg-c"><h3>${t}</h3>
    <div class="fg-top"><div class="fg-gw">${fgGauge(v)}<div class="fg-v"><b style="color:${z[2]}">${Math.round(v)}</b><span style="color:${z[2]}">${z[3]}</span></div></div>
    ${hist ? `<ul class="fg-ago">${hist}</ul>` : '<p class="note fg-new">Geçmiş değerler her gün birikecek.</p>'}</div>
    ${fgHist(h)}
    <ul class="fg-cp">${comp}</ul>
    <p class="note">${esc(trDate(x.d))} verisi${t.includes('ABD') ? ' (günlük kapanışlar)' : ' (gün içinde güncellenir)'}.</p></section>`;
}
{
  const sec = $('#korku');
  if (sec) new IntersectionObserver((es, o) => {
    if (!es.some(e => e.isIntersecting)) return; o.disconnect();
    liveGet('fg.json', 6e5).then(j => {
      if (!j) throw new Error('fg');
      const us1 = /^(us|etf)$/.test(document.body.dataset.area);
      const A = [['Borsa İstanbul', j.bist], ['ABD borsaları', j.us]]; if (us1) A.reverse();
      $('#fgBox').innerHTML = A.map(([t, x]) => fgCard(t, x)).join('');
    }).catch(() => { $('#fgBox').innerHTML = '<div class="panel"><p class="note">Gösterge şu an alınamadı; birkaç dakika içinde hesaplanacak.</p></div>'; });
  }, { rootMargin: '300px' }).observe(sec);
}
/* ---------- Ana sayfa: korku-açgözlülük halkası ve günlük dağılım ---------- */
const nb = { m: '', fg: null };
function nbRing(v) {
  const z = fgZ(v), R0 = 80, C = 2 * Math.PI * R0, arcL = C * 0.75, fill = arcL * Math.max(0.02, v / 100);
  return `<svg viewBox="0 0 200 200" class="nb-svg" role="img" aria-label="Endeks ${Math.round(v)}: ${z[3]}">
    <circle cx="100" cy="100" r="${R0}" fill="none" stroke="var(--soft2,#eee)" stroke-width="14" stroke-dasharray="${arcL.toFixed(1)} ${C.toFixed(1)}" stroke-linecap="round" transform="rotate(135 100 100)"/>
    <circle cx="100" cy="100" r="${R0}" fill="none" stroke="${z[2]}" stroke-width="14" stroke-dasharray="${fill.toFixed(1)} ${C.toFixed(1)}" stroke-linecap="round" transform="rotate(135 100 100)"/>
    <circle cx="100" cy="100" r="64" fill="none" stroke="var(--line)" stroke-width="1.2" stroke-dasharray="4 6" opacity=".9"/>
    </svg><div class="nb-v"><b>${Math.round(v)}</b><span style="color:${z[2]}">${z[3]}</span></div>`;
}
const NB_B = [[10, 1e9, '≥%10'], [7.5, 10, '%7,5–10'], [5, 7.5, '%5–7,5'], [2.5, 5, '%2,5–5'], [0.0001, 2.5, '%0–2,5'], [null, null, '%0'], [-2.5, -0.0001, '%0–2,5'], [-5, -2.5, '%2,5–5'], [-7.5, -5, '%5–7,5'], [-10, -7.5, '%7,5–10'], [-1e9, -10, '≥%10']];
function nbRender() {
  const m = nb.m || 'bist';
  $$('#nbM button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  const x = nb.fg && nb.fg[m];
  $('#nbRing').innerHTML = x ? nbRing(x.v) : `<p class="note">${nb.fg === null ? 'Yükleniyor…' : 'Endeks birkaç dakika içinde hesaplanacak.'}</p>`;
  let q = null, uni = null;
  if (m === 'bist') { q = mkt.bist && mkt.bist.q; if (q) uni = Object.keys(q).filter(s => mkt.bist.n?.[s] && !/^X[A-Z0-9]{3,}$/.test(s)); }
  else { q = mkt.live && mkt.live.q; if (q) uni = Object.keys(q).filter(s => { const r = us.bySym && us.bySym.get(s); return r && r[3] === 'H'; }); }
  if (!q || !uni) { $('#nbDist').innerHTML = '<p class="note">Yükleniyor…</p>'; return; }
  const cnt = NB_B.map(() => 0); let up = 0, dn = 0, fl = 0;
  for (const s of uni) {
    const c = q[s] && q[s][1]; if (c == null || !isFinite(c)) continue;
    if (Math.abs(c) < 0.005) { cnt[5]++; fl++; continue; }
    c > 0 ? up++ : dn++;
    const i = NB_B.findIndex(b => b[0] != null && c >= b[0] && c < b[1] + (b[1] === 2.5 || b[1] === -0.0001 ? 1e-9 : 0)); if (i >= 0) cnt[i]++;
  }
  const mx = Math.max(1, ...cnt), tot = up + dn + fl || 1;
  $('#nbSub').textContent = `${F[0].format(up + dn + fl)} hisse · ${m === 'bist' ? '15 dk gecikmeli' : 'son işlem günü'}`;
  $('#nbDist').innerHTML = `<div class="nb-bars">${NB_B.map((b, i) => { const cls = i < 5 ? 'up' : i > 5 ? 'dn' : 'fl'; const h = cnt[i] ? Math.max(4, cnt[i] / mx * 100) : 3;
      return `<div class="nb-b ${cls}"><em>${cnt[i]}</em><i style="height:${h.toFixed(1)}%"></i><small>${b[2]}</small></div>`; }).join('')}</div>
    <div class="nb-sum"><i class="up" style="flex:${up}"></i><i class="fl" style="flex:${fl}"></i><i class="dn" style="flex:${dn}"></i></div>
    <div class="nb-lg"><b class="up-t">Yükselen ${F[0].format(up)}</b><span class="mute">Değişmeyen ${F[0].format(fl)}</span><b class="down-t">Düşen ${F[0].format(dn)}</b></div>`;
}
{
  const sec = $('#nabiz');
  if (sec) {
    nb.m = /^(us|etf)$/.test(document.body.dataset.area) ? 'us' : 'bist';
    liveGet('fg.json', 6e5).then(j => { nb.fg = j || false; nbRender(); }).catch(() => { nb.fg = false; nbRender(); });
    document.addEventListener('pvx:bist', () => { if (nb.m === 'bist') nbRender(); });
    document.addEventListener('pvx:live', () => { if (nb.m === 'us') nbRender(); });
    usReady.then(() => { if (nb.m === 'us') nbRender(); }).catch(() => {});
    if (!mkt.bist) loadBist();
    $('#nbM').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; nb.m = b.dataset.m; if (nb.m === 'us' && !mkt.live && typeof loadLive === 'function') loadLive(); nbRender(); });
    nbRender();
  }
}
/* ---------- Sinanla asistan: sitedeki verilerden yanıt veren sohbet kutusu ---------- */
{
  const fab = $('#asFab'), box = $('#asBox'), log = $('#asLog'), inp = $('#asQ');
  const SUG = ['Bitcoin grafiği EMA 20 50 100', 'Korku endeksi', 'Dolar kaç?', 'Gram altın', 'Bugün en çok yükselenler', 'ABD’de düşenler', 'Yaklaşan bilançolar', 'THYAO', 'Bitcoin'];
  const FXK = [[/gram\s*alt|^alt[ıi]n|alt[ıi]n\s*(kaç|ne)/, 'XAUTRYG'], [/ons/, 'GOLD'], [/gram\s*gümüş|gümüş/, 'XAGTRYG'], [/dolar\s*endeks|dxy/, 'DXY'], [/dolar|usd/, 'USDTRY'], [/euro\/dolar|eurusd|parite/, 'EURUSD'], [/euro|avro|eur/, 'EURTRY'], [/sterlin|pound|gbp/, 'GBPTRY'], [/brent|petrol/, 'UKOIL'], [/wti/, 'USOIL'], [/vix/, 'VIX'], [/s&p|sp\s*500|spx/, 'SPX'], [/nasdaq/, 'NDX'], [/dow/, 'DJI'], [/faiz|tahvil/, 'US10Y']];
  const CRY = [[/bitcoin|btc/, 'BTC'], [/ethereum|eth\b|ether/, 'ETH'], [/solana|\bsol\b/, 'SOL'], [/ripple|xrp/, 'XRP'], [/doge/, 'DOGE'], [/\bbnb|binance coin/, 'BNB'], [/cardano|\bada\b/, 'ADA'], [/avax|avalanche/, 'AVAX'], [/tron|\btrx/, 'TRX'], [/chainlink|\blink\b/, 'LINK']];
  const cryOf = t => { const l = t.toLowerCase(); const m = CRY.find(([re]) => re.test(l)); return m ? m[1] : ''; };
  const bestSym = (q0, stop) => {
    const toks = q0.split(/[\s,.;:!?'’]+/).filter(t => t && !stop.test(t.toLocaleLowerCase('tr')) && !stop.test(t.toLowerCase()));
    const term = toks.join(' ');
    const C = (term ? [term, ...toks] : []).map(t => chSugFind(t, 5)).filter(x => x.length).sort((a, b) => b[0][0] - a[0][0]);
    return { term, C: C[0] || [] };
  };
  const NAV = [[/temettü|temettu|kâr pay/, 'temettu', 'Temettü takvimi ve temettü veren hisseler'], [/halka\s*arz/, 'halka-arz', 'Yeni halka arzlar'], [/geri\s*al[ıi]m/, 'temettu', 'Pay geri alımları (Temettü bölümünde)'], [/haber/, 'haberler', 'Son haberler'], [/takvim|enflasyon|faiz karar|veri/, 'ekonomik-takvim', 'Ekonomik takvim'], [/fon/, 'tum-fonlar', 'Bütün yatırım ve emeklilik fonları'], [/tarama|tarayıcı|filtre/, 'borsa', 'Hisse tarayıcı'], [/karşılaştır/, 'bist-karsilastir', 'Hisse karşılaştırma'], [/portföy/, 'portfoy', 'Portföyüm'], [/yatırsaydı/, 'yatirsaydin', '“Yatırsaydınız ne olurdu?” hesaplayıcı'], [/kripto/, 'kripto', 'Kripto paralar'], [/hedef fiyat|analist/, 'analizler', 'Analist hedef fiyatları']];
  const say = (h, who) => { const d = document.createElement('div'); d.className = 'as-m ' + (who || 'bot'); d.innerHTML = h; log.appendChild(d); log.scrollTop = log.scrollHeight; };
  const chg = c => c == null || !isFinite(c) ? '' : ` <span class="${c >= 0 ? 'up-t' : 'down-t'}">${c >= 0 ? '▲' : '▼'} %${F[2].format(Math.abs(c))}</span>`;
  const btn = (l, a) => `<button type="button" class="as-a" ${a}>${l}</button>`;
  const wait = async () => { if (!mkt.bist) await loadBist().catch(() => {}); if (!mkt.live && typeof loadLive === 'function') await loadLive().catch(() => {}); await usReady.catch(() => {}); await Promise.resolve(tfInit()).catch(() => {}); if (!mkt.brows && typeof mkBRows === 'function') mkBRows(); if (!mkt.rows && typeof mkRows === 'function') mkRows(); };
  const fxName = k => FX_NAME[k] || k;
  function top(m, up) {
    const L = (m === 'us' ? (mkt.rows || []).filter(x => x.t === 'H' && (x.cap || 0) >= 2e3) : (mkt.brows || []).filter(x => x.t === 'H')).filter(x => isFinite(x.c));
    L.sort((a, b) => up ? b.c - a.c : a.c - b.c);
    return L.slice(0, 6).map(x => `<li>${btn(`<b>${esc(x.s)}</b>`, `data-ag="${m === 'us' ? 'u' : 'b'}:${esc(x.s)}"`)}<span>${esc(cleanCo(x.n)).slice(0, 26)}</span>${chg(x.c)}</li>`).join('');
  }
  /* Gerçek yapay zekâ: soru + o anki site verileri sunucudaki asistan ucuna gider (anahtar sunucuda durur). */
  const AI_URL = '';
  const hist = [];
  const r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
  const PERK = ['1H', '1A', '3A', '6A', '1Y', '5Y'];
  const perOfRow = x => { const o = {}; for (const k of PERK) { const v = r2(rowPer(x, k)); if (v != null) o[k] = v; } return o; };
  function symData(c) {
    const sym = c[1], s = c[2], o = { sembol: sym, ad: c[3] || s, tur: c[4] || '' };
    if (sym.startsWith('BIST:')) {
      const x = (mkt.brows || []).find(r => r.s === s);
      if (x) Object.assign(o, { fiyat_tl: x.p, gunluk_degisim_yuzde: r2(x.c), sektor: x.sec || undefined, piyasa_degeri_mn_tl: x.cap ? Math.round(x.cap) : undefined, getiri_yuzde: perOfRow(x) });
      const j = mkt.bta, a = j && j.a && j.a[s];
      if (a) { const g = k => a[j.ix[k]]; o.teknik = { rsi14: r2(g('rsi')), sma20: r2(g('s20')), sma50: r2(g('s50')), sma200: r2(g('s200')), zirve_52h: r2(g('h52')), dip_52h: r2(g('l52')), adx: r2(g('adx')) }; }
    } else if (sym.startsWith('BINANCE:')) {
      const p = prices[s]; if (p) Object.assign(o, { fiyat_usd: p.p, gunluk_degisim_yuzde: r2(p.c), gun_ici_yuksek: p.h, gun_ici_dusuk: p.l });
    } else if (sym.startsWith('FON:')) {
      o.not = 'Fon ayrıntıları fon sayfasında';
    } else {
      const x = (mkt.rows || []).find(r => r.s === s);
      if (x) Object.assign(o, { fiyat_usd: x.p, gunluk_degisim_yuzde: r2(x.c), piyasa_degeri_mn_usd: x.cap ? Math.round(x.cap) : undefined, getiri_yuzde: perOfRow(x) });
    }
    return o;
  }
  async function ctxOf(q0) {
    if (!mkt.bta) await memo('bta', () => liveGet('bist_ta.json', 36e5).then(j => { mkt.bta = j && j.a ? Object.assign(j, { ix: Object.fromEntries(j.cols.map((c, i) => [c, i])) }) : null; })).catch(() => {});
    const o = { zaman: new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) + ' (TSİ)' };
    const fx = mkt.bist?.fx || {};
    o.doviz_emtia = {}; for (const k of Object.keys(fx).slice(0, 60)) { const v = fx[k]; if (v && isFinite(v[0])) o.doviz_emtia[fxName(k) + ' (' + k + ')'] = [v[0], r2(v[1])]; }
    o.doviz_emtia_aciklama = '[fiyat, günlük değişim %]';
    const ix = (mkt.brows || []).filter(x => /^X[A-Z0-9]{3,5}$/.test(x.s) && x.t !== 'H').slice(0, 12);
    if (ix.length) o.bist_endeksler = Object.fromEntries(ix.map(x => [x.s, [x.p, r2(x.c)]]));
    o.kripto_usd = Object.fromEntries(['BTC', 'ETH', 'SOL', 'XRP', 'BNB'].filter(c => prices[c]).map(c => [c, [prices[c].p, r2(prices[c].c)]]));
    const fg = await liveGet('fg.json', 6e5).catch(() => null);
    if (fg) o.korku_acgozluluk = { aciklama: '0 aşırı korku, 100 aşırı açgözlülük', bist: fg.bist && r2(fg.bist.v), abd: fg.us && r2(fg.us.v) };
    const mv = (m, up) => { const L = (m === 'us' ? (mkt.rows || []).filter(x => x.t === 'H' && (x.cap || 0) >= 2e3) : (mkt.brows || []).filter(x => x.t === 'H')).filter(x => isFinite(x.c)); L.sort((a, b) => up ? b.c - a.c : a.c - b.c); return L.slice(0, 5).map(x => [x.s, r2(x.c)]); };
    o.gunun_hareketlileri = { bist_yukselen: mv('bist', 1), bist_dusen: mv('bist', 0), abd_yukselen: mv('us', 1), abd_dusen: mv('us', 0) };
    const STOP = /^(fiyat|kaç|ne|kadar|hisse|hissesi|nedir|oldu|bugün|grafi|şu|an|anda|son|durum|nasıl|var|mı|mi|mu|mü|bana|göster|bilgi|ver|söyle|neden|niye|peki|ya|ile|ve|veya|için|bu|da|de|yorum|analiz|düşün|sence|almalı|satmalı|alınır|satılır|mıyım|miyim|yükseldi|düştü|olur|olacak|hakkında|ne|nedir|the|is)$/i;
    const seen = new Set(), syms = [];
    const texts = [q0, ...hist.filter(h => h.r === 'u').slice(-2).map(h => h.t)];
    for (const t of texts) {
      const cr = cryOf(t); if (cr && !seen.has('BINANCE:' + cr + 'USDT')) { seen.add('BINANCE:' + cr + 'USDT'); syms.push([0, 'BINANCE:' + cr + 'USDT', cr, coinName(cr), 'Kripto']); }
      const toks = t.split(/[\s,.;:!?'’()]+/).filter(w => w.length >= 2 && !STOP.test(w.toLocaleLowerCase('tr')) && !STOP.test(w.toLowerCase()));
      for (const w of toks) { const c = chSugFind(w, 1)[0]; if (c && c[0] >= 2 && !seen.has(c[1])) { seen.add(c[1]); syms.push(c); } if (syms.length >= 5) break; }
      if (syms.length >= 5) break;
    }
    if (syms.length) o.sorulan_varliklar = syms.slice(0, 5).map(symData);
    let j = JSON.stringify(o); if (j.length > 11500) { delete o.doviz_emtia; j = JSON.stringify(o); }
    return j;
  }
  const md = t => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').split(/\n{2,}/).map(par => {
    const ls = par.split('\n');
    if (ls.every(l => /^\s*[-•]\s+/.test(l))) return '<ul class="as-l as-ai">' + ls.map(l => '<li>' + l.replace(/^\s*[-•]\s+/, '') + '</li>').join('') + '</ul>';
    return '<p>' + ls.join('<br>') + '</p>';
  }).join('');
  const BTN_RE = /\[\[(grafik|bist|abd|bolum):([^|\]\n]{1,40})\|([^\]\n]{1,40})\]\]/g;
  function aiBtns(t) {
    const out = []; let m; BTN_RE.lastIndex = 0;
    while ((m = BTN_RE.exec(t)) && out.length < 3) {
      const [, k, v, l] = m, val = v.trim();
      if (k === 'grafik' && /^[A-Z_]+:[A-Z0-9.!_]+$/.test(val)) out.push(btn(esc(l) + ' ›', `data-ach="${esc(val)}"`));
      else if (k === 'bist' && /^[A-Z0-9]{2,8}$/.test(val)) out.push(btn(esc(l) + ' ›', `data-ag="b:${esc(val)}"`));
      else if (k === 'abd' && /^[A-Z0-9.\-]{1,8}$/.test(val)) out.push(btn(esc(l) + ' ›', `data-ag="u:${esc(val)}"`));
      else if (k === 'bolum' && /^[a-z\-]{3,20}$/.test(val) && document.getElementById(val)) out.push(btn(esc(l) + ' ›', `data-anav="${esc(val)}"`));
    }
    return out.length ? `<div class="as-acts">${out.join('')}</div>` : '';
  }
  async function ai(q0) {
    const d = document.createElement('div'); d.className = 'as-m bot as-aim'; d.innerHTML = '<span class="as-dots"><i></i><i></i><i></i></span>'; log.appendChild(d); log.scrollTop = log.scrollHeight;
    let full = '';
    try {
      const ctx = await ctxOf(q0);
      const r = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: q0, ctx, hist: hist.slice(-8) }) });
      if (!r.ok || !r.body) { d.innerHTML = md(r.status === 429 ? 'Çok sık soru gönderildi. Lütfen bir dakika sonra tekrar deneyin.' : 'Yapay zekâya şu an ulaşılamıyor. Biraz sonra tekrar deneyin.'); return false; }
      const rd = r.body.getReader(), dec = new TextDecoder(); let tick = 0;
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        full += dec.decode(value, { stream: true });
        const now = Date.now(); if (now - tick > 80) { tick = now; d.innerHTML = md(full.replace(BTN_RE, '').replace(/\[\[[^\]]*$/, '')); log.scrollTop = log.scrollHeight; }
      }
      full += dec.decode();
      d.innerHTML = md(full.replace(BTN_RE, '').trim()) + aiBtns(full) + '<p class="mute as-sm as-ai-n">Yapay zekâ yanıtı · hata içerebilir</p>';
      log.scrollTop = log.scrollHeight;
      hist.push({ r: 'u', t: q0 }, { r: 'a', t: full.replace(BTN_RE, '').trim() }); if (hist.length > 16) hist.splice(0, hist.length - 16);
      return true;
    } catch { d.innerHTML = md(full ? full.replace(BTN_RE, '') + '\n\nBağlantı kesildi.' : 'Yapay zekâya şu an ulaşılamıyor. Biraz sonra tekrar deneyin.'); return false; }
  }
  const OPENQ = /\?|neden|niye|nasıl|ne olur|olursa|olsa|ne işe|ne anlama|ne demek|nedir|sence|yorum|analiz|karşılaştır|kıyasla|fark|öner|tavsiye|açıkla|anlat|nedir|ne demek|mantıklı|riskli|beklenti|olur mu|almalı|satmalı|düşer mi|yükselir mi|ne zaman|hangisi/;
  /* Kavram sözlüğü: yapay zekâ kapalıyken de "VIX yükselirse ne olur", "RSI nedir" gibi sorulara kısa yanıt. */
  const GL = [
    [/vix|oynakl[ıi]k\s*endeks/, 'VIX', 'VIX, S&P 500 opsiyon fiyatlarından hesaplanan ve önümüzdeki 30 gün için beklenen oynaklığı gösteren endekstir; bu yüzden “korku endeksi” denir.<ul class="as-l as-ai"><li><b>VIX yükselirse:</b> yatırımcılar sert dalgalanma bekliyor, korunma (sigorta) alıyor demektir. Genelde hisseler düşerken yükselir; 30’un üstü yüksek korku sayılır.</li><li><b>VIX düşerse:</b> piyasa sakin, yatırımcılar rahat. Genelde hisseler yükselirken düşer; 15’in altı çok sakin dönem sayılır. Aşırı düşük VIX bazen fazla rahatlık işareti olarak da yorumlanır.</li></ul>VIX ile S&P 500 çoğu zaman ters yönde hareket eder.', 'VIX'],
    [/rs[ıi]\b|göreceli güç|göreli güç/, 'RSI', 'RSI (Göreceli Güç Endeksi), son 14 gündeki yükseliş ve düşüşlerin gücünü 0–100 arasında ölçer.<ul class="as-l as-ai"><li><b>70 üstü:</b> aşırı alım; fiyat kısa sürede çok yükselmiş, düzeltme gelebilir.</li><li><b>30 altı:</b> aşırı satım; fiyat çok düşmüş, tepki yükselişi gelebilir.</li></ul>Güçlü trendlerde RSI uzun süre bu bölgelerde kalabilir; tek başına al-sat sinyali sayılmaz.'],
    [/macd/, 'MACD', 'MACD, 12 ve 26 günlük üssel ortalamalar arasındaki farktır; bunun 9 günlük ortalamasına “sinyal çizgisi” denir.<ul class="as-l as-ai"><li>MACD sinyal çizgisini <b>yukarı keserse</b> yükseliş ivmesi güçleniyor sayılır.</li><li><b>Aşağı keserse</b> ivme zayıflıyor sayılır.</li><li>Sıfırın üstü yükseliş, altı düşüş eğilimine işaret eder.</li></ul>'],
    [/\bema\b|\bsma\b|hareketli ortalama|üssel ortalama/, 'Hareketli ortalama', 'Hareketli ortalama, son N günün ortalama fiyatıdır. SMA tüm günlere eşit ağırlık verir; EMA son günlere daha çok ağırlık verdiği için daha hızlı tepki verir.<ul class="as-l as-ai"><li>Fiyat ortalamanın <b>üstündeyse</b> o vadede eğilim yukarı sayılır.</li><li>50 günlük ortalamanın 200 günlüğü yukarı kesmesine “altın kesişim”, aşağı kesmesine “ölüm kesişimi” denir.</li></ul>Asistana “THYAO grafiği EMA 20 50” yazarak grafiği bu ortalamalarla açabilirsiniz.'],
    [/bollinger/, 'Bollinger bantları', 'Bollinger bantları, 20 günlük ortalamanın 2 standart sapma üstü ve altıdır. Bantlar daralınca sert bir hareket yaklaşıyor olabilir; fiyat üst banda değince pahalılaşmış, alt banda değince ucuzlamış sayılır.'],
    [/f\/k|fiyat\s*\/?\s*kazanç|\bpe\s*ratio/, 'F/K oranı', 'F/K (fiyat/kazanç), hisse fiyatının hisse başı yıllık kâra bölünmesidir. Kabaca “şirketin bugünkü kârıyla kendini kaç yılda geri öder” sorusunun yanıtıdır. Düşük F/K ucuzluğa, yüksek F/K büyüme beklentisine işaret edebilir; aynı sektördeki şirketlerle karşılaştırmak gerekir.'],
    [/pd\/dd|piyasa değeri\s*\/\s*defter/, 'PD/DD oranı', 'PD/DD, şirketin piyasa değerinin özkaynaklarına (defter değerine) oranıdır. 1’in altı, şirketin borsada özkaynağından ucuza işlem gördüğünü gösterir; özellikle bankalarda sık kullanılır.'],
    [/temettü|temettu|kâr pay/, 'Temettü', 'Temettü, şirketin dağıttığı kâr payıdır. Hak kullanım günü hisse fiyatı temettü tutarı kadar düşük açılır. Türkiye’de bireysel yatırımcıdan genelde %15 stopaj kesilir (şirket kesip öder).', '', 'temettu'],
    [/halka\s*arz/, 'Halka arz', 'Halka arz, şirketin paylarını ilk kez borsada yatırımcılara satmasıdır. Talep toplama sonrası paylar dağıtılır ve hisse borsada işlem görmeye başlar. İlk günlerde fiyat çok oynak olabilir.', '', 'halka-arz'],
    [/bedelsiz|bedelli|sermaye art/, 'Sermaye artırımı', '<b>Bedelsiz</b> sermaye artırımında şirket iç kaynaklarını sermayeye ekler, yatırımcıya para ödemeden yeni pay verir; hisse fiyatı oranında düşer, toplam değer değişmez. <b>Bedelli</b> artırımda ise şirket yeni pay satarak para toplar; mevcut ortaklar rüçhan hakkıyla öncelikli alabilir.'],
    [/enflasyon/, 'Enflasyon', 'Enflasyon, fiyatlar genel düzeyinin artmasıdır. Yüksek enflasyon paranın alım gücünü düşürür; bu yüzden yatırımcılar genelde hisse, altın, döviz gibi varlıklara yönelir. Enflasyon beklentinin üstünde gelirse merkez bankalarının faizi yüksek tutma ihtimali artar.', '', 'ekonomik-takvim'],
    [/faiz/, 'Faiz', 'Faiz yükselince mevduat ve tahvil cazipleşir, şirketlerin borçlanma maliyeti artar; bu genelde hisse senetleri ve altın için olumsuz, ilgili para birimi için olumlu karşılanır. Faiz düşünce tersi geçerlidir. Faiz kararlarını ekonomik takvimden izleyebilirsiniz.', '', 'ekonomik-takvim'],
    [/dolar endeks|dxy/, 'Dolar endeksi', 'Dolar endeksi (DXY), ABD dolarının euro, yen, sterlin gibi 6 büyük para birimine karşı değerini ölçer. DXY yükselirse dolar güçleniyor demektir; bu çoğu zaman altın ve gelişmekte olan ülke piyasaları için baskı yaratır.', 'DXY'],
    [/\betf\b/, 'ETF', 'ETF, borsada hisse gibi alınıp satılan fondur; genelde bir endeksi (ör. SPY → S&P 500) takip eder. Tek işlemle çok sayıda şirkete yatırım yapılmasını sağlar ve yönetim ücretleri düşüktür.'],
    [/açığa satış|short/, 'Açığa satış', 'Açığa satış, elde olmayan bir hisseyi ödünç alıp satmak, sonra daha ucuza geri alarak farktan kazanmaktır. Fiyat düşerse kâr, yükselirse zarar edilir; zarar teorik olarak sınırsızdır.'],
    [/kaldıraç|marjin|kredili/, 'Kaldıraç', 'Kaldıraç, kendi paranızdan daha büyük pozisyon açmaktır (ör. 10 kat kaldıraçta %1’lik hareket %10 kâr ya da zarar yaratır). Kazancı da zararı da büyütür; teminat yetmezse pozisyon kapatılabilir.']
  ];
  function gloss(q) {
    const t = q.replace(/ı/g, 'i').replace(/İ/g, 'i');
    const g = GL.find(([re]) => re.test(q) || re.test(t)); if (!g) return false;
    const [, title, html, fxk, nav] = g;
    let live = '';
    if (fxk) { const v = mkt.bist?.fx?.[fxk]; if (v) live = `<p class="as-px">${esc(fxName(fxk))}: ${F[2].format(v[0])}${chg(v[1])}</p>`; }
    const acts = [fxk ? btn('Grafiği aç ›', `data-ach="${esc(FX_TVS[fxk] || 'FX_IDC:' + fxk)}"`) : '', nav ? btn('Bölüme git ›', `data-anav="${nav}"`) : ''].join('');
    say(`<p><b>${esc(title)}</b></p>${live}<p>${html}</p>${acts ? `<div class="as-acts">${acts}</div>` : ''}<p class="mute as-sm">Genel bilgidir, yatırım tavsiyesi değildir.</p>`);
    return true;
  }
  async function answer(q0) {
    const q = q0.toLocaleLowerCase('tr').trim(); if (!q) return;
    await wait();
    // grafik komutu: "bitcoin grafiği 20, 50 ve 100 günlük EMA ile", "THYAO RSI ve MACD"
    const IW = [[/rsi/, 'rsi'], [/macd/, 'macd'], [/bollinger/, 'boll'], [/stokastik|stochastic/, 'stoch'], [/adx|dmi/, 'adx'], [/atr\b/, 'atr'], [/ichimoku/, 'ichi'], [/supertrend|süper\s*trend/, 'st'], [/parabolic|psar/, 'psar'], [/cci\b/, 'cci'], [/williams/, 'wr'], [/keltner/, 'kelt'], [/donchian/, 'donch'], [/vwap/, 'vwap']];
    const qa = q + ' ' + q0.toLowerCase();
    const maQ = q0.toLowerCase().replace(/b[iı]st\s*(100|30|50)|xu\s*(100|030|050)|nasdaq\s*100|s&p\s*500|sp\s*500|russell\s*2000|\b(19|20)\d\d\b/g, ' ');
    const hasMa = /(^|\s)(ema|sma|üssel|üstel|basit|hareketli|ortalama)/.test(qa);
    const nums = hasMa ? [...new Set((maQ.match(/\b\d{1,3}\b/g) || []).map(Number).filter(n => n >= 2 && n <= 400))] : [];
    const oth = IW.filter(([re]) => re.test(qa)).map(x => x[1]).filter(k => BC_INDF.some(b => b[0] === k));
    if ((nums.length || oth.length) && (/grafi|chart|aç|göster|çıkar|getir|hazırla|çiz/.test(q) || !OPENQ.test(q))) {
      const pre = /sma|basit/.test(qa) && !/ema|üssel|üstel/.test(qa) ? 'sma' : 'ema';
      const ma = nums.map(n => pre + n);
      const STOP = /^(ema|sma|üssel|üstel|basit|hareketli|ortalama|günlük|gün|grafi|çıkar|göster|aç|hazırla|getir|çiz|ekle|olan|ile|bana|bir|ve|veya|lütfen|için|rsi|rsı|macd|bollinger|bant|stokastik|adx|atr|ichimoku|supertrend|parabolic|cci|williams|keltner|donchian|vwap|de|da|mi|ki|bu|şu|chart|\d+)/i;
      let sym = '', name = '';
      const bm = q0.toLowerCase().match(/b[iı]st\s*(100|30|50)/); if (bm) { sym = 'BIST:XU' + bm[1].padStart(3, '0'); name = 'BIST ' + bm[1]; }
      const toks = q0.split(/[\s,.;:!?'’]+/).filter(t => t && !STOP.test(t.toLocaleLowerCase('tr')) && !STOP.test(t.toLowerCase()));
      const term = toks.join(' ');
      if (!sym) for (const [re, k] of FXK) if (re.test(term.toLocaleLowerCase('tr'))) { sym = FX_TVS[k] || (FX_TV[k] || 'FX_IDC:') + k; name = fxName(k); break; }
      if (!sym && cryOf(term)) { const c = cryOf(term); sym = `BINANCE:${c}USDT`; name = coinName(c) || c; }
      if (!sym && term) {
        const C = [term, ...toks].map(t => chSugFind(t, 1)[0]).filter(Boolean).sort((a, b) => b[0] - a[0]);
        if (C[0]) { sym = C[0][1]; name = C[0][2] + (C[0][3] ? ' (' + C[0][3] + ')' : ''); }
      }
      if (!sym) sym = chSym || 'BIST:XU100', name = name || sym.replace(/^[A-Z_]+:/, '');
      const next = [...new Set([...ma, ...oth])];
      store.set('pvx.bcInd', next);
      const hid = store.get('pvx.indHide', []) || []; store.set('pvx.indHide', hid.filter(k => !next.includes(k)));
      const tc = document.getElementById('tvChart'); if (tc) { tc._bc = null; tc._lwSt = null; }
      if (innerWidth <= 640) toggle(false);
      openChart(sym);
      const lbl = [...ma.map(k => k.toUpperCase().replace(/(\D+)(\d+)/, '$1 $2')), ...oth.map(k => (BC_INDF.find(b => b[0] === k) || [0, k])[1])];
      return say(`<p>Hazır: <b>${esc(name)}</b> grafiği ${lbl.length ? esc(lbl.join(', ')) + ' ile ' : ''}açıldı (günlük mumlar).</p><p class="mute as-sm">Göstergeleri grafiğin üstündeki “Ortalamalar” menüsünden değiştirebilirsiniz.</p>`);
    }
    if (AI_URL && (OPENQ.test(q) || q.split(/\s+/).length > 4)) return ai(q0);
    if (!AI_URL && (OPENQ.test(q) || q.split(/\s+/).length > 3) && gloss(q)) return;
    // korku ve açgözlülük
    if (/korku|açgöz|acgoz|duygu|nabız/.test(q)) {
      const j = await liveGet('fg.json', 6e5).catch(() => null);
      if (!j) return say('Korku ve açgözlülük endeksi birkaç dakika içinde hesaplanacak.');
      const row = (t, x) => { if (!x) return ''; const z = fgZ(x.v); return `<li><span>${t}</span><b style="color:${z[2]}">${Math.round(x.v)} · ${z[3]}</b></li>`; };
      return say(`<p>Şu anki korku ve açgözlülük endeksi (0 aşırı korku, 100 aşırı açgözlülük):</p><ul class="as-l">${row('Borsa İstanbul', j.bist)}${row('ABD', j.us)}</ul>${btn('Ayrıntıları göster ›', 'data-anav="korku"')}`);
    }
    // en çok yükselen / düşen
    if (/yüksel|artan|kazandır|düş|kaybet|geril/.test(q) && !/bilanço/.test(q)) {
      const us1 = /abd|amerika|nasdaq|us\b/.test(q), up = /yüksel|artan|kazandır/.test(q);
      const L = top(us1 ? 'us' : 'bist', up);
      return say(L ? `<p>${us1 ? 'ABD’de (piyasa değeri 2 mr $ üstü)' : 'Borsa İstanbul’da'} bugün en çok ${up ? 'yükselen' : 'düşen'} hisseler:</p><ul class="as-l">${L}</ul>` : 'Veriler yükleniyor, birazdan tekrar sorun.');
    }
    // bilanço
    if (/bilanço|bilanco|kazanç|earnings/.test(q)) {
      const m = /abd|amerika/.test(q) ? 'us' : 'bist';
      const D = await blGet(m, 'x_earnings_release_next_date').catch(() => ({})), now = Date.now() / 1000;
      const ok = s => m === 'us' ? (us.bySym.get(s) || [])[5] >= 1e4 : !!mkt.bist?.n?.[s];
      const L = Object.keys(D || {}).filter(s => D[s] > now && ok(s)).sort((a, b) => D[a] - D[b]).slice(0, 6);
      return say(`<p>${m === 'us' ? 'ABD’de (10 mr $ üstü)' : 'Borsa İstanbul’da'} yaklaşan bilançolar:</p><ul class="as-l">${L.map(s => `<li>${btn(`<b>${esc(s)}</b>`, `data-ag="${m === 'us' ? 'u' : 'b'}:${esc(s)}"`)}<span>${esc(new Date(D[s] * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }))}</span></li>`).join('') || '<li>Tarihi bilinen bilanço yok.</li>'}</ul>${btn('Bilanço takvimini aç ›', 'data-anav="bilanco"')}`);
    }
    // döviz, altın, endeks
    const qi = q.replace(/ı/g, 'i');
    for (const [re, k] of FXK) if (re.test(q) || re.test(qi)) {
      const v = mkt.bist?.fx?.[k];
      if (v) return say(`<p><b>${esc(fxName(k))}</b>: ${F[k === 'USDTRY' || k === 'EURTRY' || k === 'GBPTRY' || k === 'EURUSD' ? 4 : 2].format(v[0])}${/TRY/.test(k) ? ' ₺' : ''}${chg(v[1])}</p>${btn('Grafiği aç ›', `data-ach="${esc(FX_TVS[k] || (FX_TV[k] || 'FX_IDC:') + k)}"`)}<small class="mute">Veriler gecikmeli olabilir.</small>`);
    }
    // bölüm yönlendirme
    for (const [re, id, t] of NAV) if (re.test(q) && q.split(/\s+/).length <= 4) return say(`<p>${esc(t)}:</p>${btn('Git ›', `data-anav="${id}"`)}`);
    // sembol / şirket / fon / kripto
    const cr = cryOf(q0);
    if (cr) { const p = prices[cr]; return say(`<p><b>${esc(coinName(cr) || cr)}</b> (${cr}/USDT)</p>${p ? `<p class="as-px">${F[p.p < 1 ? 4 : 2].format(p.p)} $${chg(p.c)}</p>` : ''}<div class="as-acts">${btn('Grafiği aç ›', `data-ach="BINANCE:${cr}USDT"`)}</div>`); }
    const C = bestSym(q0, /^(fiyat|kaç|ne|kadar|hisse|nedir|oldu|bugün|grafi|şu|an|anda|son|durum|nasıl|ne|var|mı|mi|bana|göster|bilgi|ver|söyle)/i).C;
    const loose = OPENQ.test(q) || q.split(/\s+/).length > 3;
    if (C.length && loose && C[0][0] < 10 && gloss(q)) return;
    if (C.length && (!loose || C[0][0] >= 10)) {
      const c = C[0], sym = c[1], s = c[2];
      let line = '', act = '';
      if (sym.startsWith('BIST:')) { const x = (mkt.brows || []).find(r => r.s === s); line = x ? `${F[2].format(x.p)} ₺${chg(x.c)}` : ''; act = btn('Hisse sayfası ›', `data-ag="b:${esc(s)}"`) + btn('Grafik', `data-ach="${esc(sym)}"`); }
      else if (sym.startsWith('BINANCE:')) { const p = prices[s]; line = p ? `${F[p.p < 1 ? 4 : 2].format(p.p)} $${chg(p.c)}` : ''; act = btn('Grafiği aç ›', `data-ach="${esc(sym)}"`); }
      else if (sym.startsWith('FON:')) { act = btn('Fon sayfası ›', `data-af="${esc(s)}"`); }
      else { const x = (mkt.rows || []).find(r => r.s === s); line = x ? `${F[2].format(x.p)} $${chg(x.c)}` : ''; act = btn(x && x.t === 'E' ? 'ETF sayfası ›' : 'Hisse sayfası ›', `data-ag="u:${esc(s)}"`) + btn('Grafik', `data-ach="${esc(sym)}"`); }
      const more = C.slice(1).map(c2 => btn(esc(c2[2]), `data-aq="${esc(c2[2])}"`)).join('');
      return say(`<p><b>${esc(s)}</b> <span class="mute">${esc(c[3] || '')} · ${esc(c[4] || '')}</span></p>${line ? `<p class="as-px">${line}</p>` : ''}<div class="as-acts">${act}</div>${more ? `<p class="mute as-sm">Bunu mu demek istediniz: ${more}</p>` : ''}`);
    }
    if (AI_URL) return ai(q0);
    if (gloss(q)) return;
    say('Bunu anlayamadım. Bir hisse kodu (THYAO, AAPL), döviz (dolar, euro, gram altın), fon kodu ya da “korku endeksi”, “en çok yükselenler”, “yaklaşan bilançolar” gibi yazabilirsiniz.');
  }
  function go(id) { const el = document.getElementById(id); if (!el) return; if (innerWidth <= 640) toggle(false); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function toggle(on) {
    box.hidden = !on; fab.setAttribute('aria-expanded', String(on)); fab.classList.toggle('on', on); $('#asTip').hidden = true; store.set('pvx.asSeen', 1);
    if (on) { if (!log.children.length) say(AI_URL ? 'Merhaba! Ben Sinanla asistan. Piyasalarla ilgili her şeyi sorabilirsiniz: “ASELS neden düştü?”, “dolar ve altın bugün nasıl?”, “RSI nedir?” gibi. Sitedeki güncel verilerle yanıtlarım.' : 'Merhaba! Ben Sinanla asistan. Hisse, döviz, altın, fon ya da kripto sorun; sitedeki güncel verilerden yanıtlayayım.'); setTimeout(() => inp.focus(), 50); }
  }
  $('#asSug').innerHTML = SUG.map(s => `<button type="button" data-aq="${esc(s)}">${esc(s)}</button>`).join('');
  fab.addEventListener('click', () => toggle(box.hidden));
  $('#asX').addEventListener('click', () => toggle(false));
  $('#asF').addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; say(esc(v), 'me'); inp.value = ''; answer(v); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.aq) { say(esc(b.dataset.aq), 'me'); answer(b.dataset.aq); return; }
    if (b.dataset.anav) { go(b.dataset.anav); return; }
    if (b.dataset.ag) { const [m, s] = b.dataset.ag.split(':'); if (innerWidth <= 640) toggle(false); if (m === 'b') openBist(s); else openSym(s); return; }
    if (b.dataset.af) { if (innerWidth <= 640) toggle(false); openFund(b.dataset.af); return; }
    if (b.dataset.ach) { if (innerWidth <= 640) toggle(false); openChart(b.dataset.ach); }
  });
  $('#asTip button').addEventListener('click', () => { $('#asTip').hidden = true; store.set('pvx.asSeen', 1); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) toggle(false); });
}
/* ---------- Bilançolar: yaklaşan ve yeni açıklanan ---------- */
const bl = { t: 'up', m: '', cap: 10000, q: '', n: 60, x: {}, started: false };
const BL_F = {
  us: { up: ['x_earnings_release_next_date', 'x_earnings_per_share_forecast_next_fq', 'x_revenue_forecast_next_fq'],
        new: ['x_earnings_release_date', 'x_earnings_per_share_fq', 'x_earnings_per_share_forecast_fq', 'x_total_revenue_fq', 'x_total_revenue_yoy_growth_fq'] },
  bist: { up: ['x_earnings_release_next_date', 'x_total_revenue_fq', 'x_net_income_fq'],
          new: ['x_total_revenue_fq', 'x_total_revenue_yoy_growth_fq', 'x_net_income_fq'] }
};
function blGet(m, k) { const key = m + '|' + k; return bl.x[key] !== undefined ? Promise.resolve(bl.x[key]) : liveGet(`x/${m}/${k}.json`, 36e5).then(j => (bl.x[key] = j || {})); }
const blMoney = (v, cur) => v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + (Math.abs(v) >= 1e12 ? F[2].format(Math.abs(v) / 1e12) + ' tn' : Math.abs(v) >= 1e9 ? F[2].format(Math.abs(v) / 1e9) + ' mr' : Math.abs(v) >= 1e6 ? F[1].format(Math.abs(v) / 1e6) + ' mn' : F[0].format(Math.abs(v))) + ' ' + cur;
const blDay = t => new Date(t * 1000).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const blPct = v => v == null || !isFinite(v) ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${v >= 0 ? '+' : '−'}%${F[1].format(Math.abs(v))}</span>`;
function blCo(m, s) {
  if (m === 'us') { const r = us.bySym && us.bySym.get(s); return `<span class="asset">${logo(s, false, 'sm')}<span><b>${esc(s)}</b><small>${esc(r ? r[1] : '')}</small></span></span>`; }
  const n = mkt.bist?.n?.[s];
  return `<span class="asset">${n ? bLogo(s, n[2], 'sm') : ''}<span><b>${esc(s)}</b><small>${esc(n ? n[0].replace(/\s+(A\.?\s?[SŞ]\.?|T\.?A\.?[SŞ]\.?).*$/i, '') : '')}</small></span></span>`;
}
async function blRender() {
  const m = bl.m, t = bl.t, body = $('#blBody');
  $$('#blTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $$('#blM button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#blCap').hidden = m !== 'us';
  const need = [m === 'us' ? usReady : (mkt.bist ? null : loadBist()), ...BL_F[m][t].map(k => blGet(m, k))];
  if (m === 'bist' && t === 'new') need.push(caLoad());
  let X;
  try { X = await Promise.all(need); } catch { body.innerHTML = '<div class="panel"><p class="note">Bilanço verileri şu an alınamadı.</p></div>'; return; }
  if (bl.m !== m || bl.t !== t) return;
  const F2 = BL_F[m][t].reduce((o, k, i) => (o[k] = X[i + 1] || {}, o), {});
  const now = Date.now() / 1000, q = bl.q.trim().toLocaleUpperCase('tr');
  const cur = m === 'us' ? '$' : '₺';
  let rows = [], head = '', note = '';
  const capOk = s => { if (m !== 'us') return !!(mkt.bist?.n?.[s]); const r = us.bySym && us.bySym.get(s); return r && r[3] === 'H' && (r[5] || 0) >= bl.cap; };
  if (t === 'up') {
    const D = F2.x_earnings_release_next_date;
    rows = Object.keys(D).filter(s => D[s] > now - 43200 && D[s] < now + 45 * 864e2 && capOk(s)).map(s => ({ s, d: D[s] }));
    rows.sort((a, b) => a.d - b.d || (m === 'us' ? ((us.bySym.get(b.s) || [])[5] || 0) - ((us.bySym.get(a.s) || [])[5] || 0) : a.s.localeCompare(b.s)));
    if (m === 'us') {
      head = '<th>Şirket</th><th class="num">Piyasa değeri</th><th class="num">Beklenen HBK</th><th class="num">Beklenen satış</th>';
      rows.forEach(r => { r.c = [fmtCap((us.bySym.get(r.s) || [])[5]), F2.x_earnings_per_share_forecast_next_fq[r.s] != null ? F[2].format(F2.x_earnings_per_share_forecast_next_fq[r.s]) + ' $' : '—', blMoney(F2.x_revenue_forecast_next_fq[r.s], '$')]; });
      note = 'Tarihler ve beklentiler (analistlerin ortalama tahmini) piyasa veri sağlayıcısından alınır; şirket tarihi değiştirebilir. HBK: hisse başına kâr.';
    } else {
      head = '<th>Şirket</th><th class="num">Son çeyrek satış</th><th class="num">Son çeyrek net kâr</th>';
      rows.forEach(r => { r.c = [blMoney(F2.x_total_revenue_fq[r.s], '₺'), blMoney(F2.x_net_income_fq[r.s], '₺')]; });
      note = 'Borsa İstanbul şirketleri açıklama gününü çoğunlukla önceden duyurmaz; buradaki tarihler tahminidir. Yasal son gün: yıllık bilançolar için konsolide olmayanlarda 1 Mart, konsolide olanlarda 11 Mart; 3 ve 9 aylık raporlar dönem sonundan 30/40 gün, 6 aylık raporlar 60/70 gün sonra.';
    }
  } else if (m === 'us') {
    const D = F2.x_earnings_release_date;
    rows = Object.keys(D).filter(s => D[s] <= now + 3600 && D[s] > now - 21 * 864e2 && capOk(s)).map(s => ({ s, d: D[s] }));
    rows.sort((a, b) => b.d - a.d || ((us.bySym.get(b.s) || [])[5] || 0) - ((us.bySym.get(a.s) || [])[5] || 0));
    head = '<th>Şirket</th><th class="num">HBK</th><th class="num">Beklenti</th><th class="num">Satış (çeyrek)</th><th class="num">Satış yıllık</th>';
    rows.forEach(r => { const e = F2.x_earnings_per_share_fq[r.s], f = F2.x_earnings_per_share_forecast_fq[r.s];
      const tag = e != null && f != null ? (e > f * 1.0001 + 1e-9 ? ' <span class="bl-b up">Aştı</span>' : e < f - 1e-9 ? ' <span class="bl-b dn">Altında</span>' : ' <span class="bl-b">Beklendiği gibi</span>') : '';
      r.c = [e != null ? F[2].format(e) + ' $' + tag : '—', f != null ? F[2].format(f) + ' $' : '—', blMoney(F2.x_total_revenue_fq[r.s], '$'), blPct(F2.x_total_revenue_yoy_growth_fq[r.s])]; });
    note = 'Son 21 günde bilanço açıklayan şirketler. “Aştı / Altında”: açıklanan hisse başına kârın analistlerin ortalama beklentisine göre durumu.';
  } else {
    const seen = new Set(), lim = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 16);
    for (const r of (caJ && caJ.e) || []) {
      if (r[3] !== 'fr' || r[1] < lim || seen.has(r[2]) || !mkt.bist?.n?.[r[2]]) continue;
      seen.add(r[2]); rows.push({ s: r[2], d: Date.parse(r[1] + ':00+03:00') / 1000, per: r[5], idx: r[0] });
    }
    head = '<th>Şirket</th><th>Dönem</th><th class="num">Satış (çeyrek)</th><th class="num">Satış yıllık</th><th class="num">Net kâr (çeyrek)</th><th class="num">KAP</th>';
    rows.forEach(r => { r.c = [esc(r.per || ''), blMoney(F2.x_total_revenue_fq[r.s], '₺'), blPct(F2.x_total_revenue_yoy_growth_fq[r.s]), blMoney(F2.x_net_income_fq[r.s], '₺'), `<a href="https://www.kap.org.tr/tr/Bildirim/${encodeURIComponent(r.idx)}" target="_blank" rel="noopener" class="bl-kap">Rapor ↗</a>`]; r.cls = ['', 'num', 'num', 'num', 'num']; });
    note = caJ && !caJ.e.some(r => r[3] === 'fr') ? 'KAP’taki finansal rapor bildirimleri aktarılıyor; liste birkaç saat içinde dolacak.' : 'Son 60 günde KAP’ta finansal rapor yayımlayan şirketler (en yenisi üstte). Satış ve net kâr son açıklanan çeyreğe aittir; yeni raporun rakamlara yansıması bir-iki gün sürebilir.';
  }
  if (q) rows = rows.filter(r => r.s.includes(q) || (m === 'us' ? ((us.bySym.get(r.s) || [])[1] || '') : (mkt.bist?.n?.[r.s]?.[0] || '')).toLocaleUpperCase('tr').includes(q));
  const tot = rows.length; rows = rows.slice(0, bl.n);
  const ncol = (head.match(/<th/g) || []).length;
  let html = '', last = '';
  for (const r of rows) {
    const dy = blDay(r.d);
    if (dy !== last) { html += `<tr class="bl-day"><td colspan="${ncol}">${esc(dy)}</td></tr>`; last = dy; }
    html += `<tr data-s="${esc(r.s)}" tabindex="0"><td>${blCo(m, r.s)}</td>${r.c.map((c, i) => `<td class="${r.cls ? r.cls[i] : 'num'}">${c}</td>`).join('')}</tr>`;
  }
  body.innerHTML = `<div class="scroll"><table class="pf-table bl-t"><thead><tr>${head}</tr></thead><tbody>${html || `<tr><td colspan="${ncol}" class="note">${t === 'up' ? 'Önümüzdeki 45 günde tarihi bilinen bilanço yok.' : 'Bu aralıkta açıklanan bilanço yok.'}</td></tr>`}</tbody></table></div>
    ${tot > rows.length ? `<div class="nw-more"><button class="btn ghost-d small" id="blMore" type="button">Daha fazla göster (${tot - rows.length})</button></div>` : ''}`;
  $('#blNote').textContent = note;
}
{
  const sec = $('#bilanco');
  const start = () => { if (bl.started) return; bl.started = true; if (!bl.m) bl.m = /^(us|etf)$/.test(document.body.dataset.area) ? 'us' : 'bist'; blRender(); };
  if (sec) new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); start(); } }, { rootMargin: '300px' }).observe(sec);
  $('#blTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; bl.t = b.dataset.t; bl.n = 60; start(); blRender(); });
  $('#blM').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; bl.m = b.dataset.m; bl.n = 60; bl.started = true; blRender(); });
  $('#blCap').addEventListener('change', e => { bl.cap = +e.target.value; bl.n = 60; blRender(); });
  let qt; $('#blQ').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { bl.q = e.target.value; bl.n = 60; blRender(); }, 200); });
  const go = tr => { const s = tr.dataset.s; if (bl.m === 'us') openSym(s); else openBist(s); };
  $('#blBody').addEventListener('click', e => {
    if (e.target.closest('#blMore')) { bl.n += 100; blRender(); return; }
    if (e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-s]'); if (tr) go(tr);
  });
  $('#blBody').addEventListener('keydown', e => { const tr = e.target.closest('tr[data-s]'); if (tr && e.key === 'Enter') go(tr); });
}
/* Ana sayfa: yaklaşan bilançolar kartı (bilanço takvimine kısa yol) */
{
  const el = $('#nbBl');
  if (el) {
    let m = /^(us|etf)$/.test(document.body.dataset.area) ? 'us' : 'bist', started = false;
    const render = async () => {
      $$('#nbBlM button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
      if (m === 'bist' && !mkt.bist) await loadBist().catch(() => {});
      if (m === 'us') await usReady.catch(() => {});
      const D = await blGet(m, 'x_earnings_release_next_date').catch(() => ({})), now = Date.now() / 1000 - 86400;
      const ok = s => m === 'us' ? ((us.bySym && us.bySym.get(s)) || [])[5] >= 1e4 : !!mkt.bist?.n?.[s];
      const L = Object.keys(D || {}).filter(s => D[s] > now && ok(s)).sort((a, b) => D[a] - D[b] || a.localeCompare(b)).slice(0, 8);
      if (!L.length) { el.innerHTML = '<p class="note">Yakın tarihli bilanço bulunamadı.</p>'; return; }
      el.innerHTML = `<div class="nb-bll">${L.map(s => `<button type="button" class="nb-bli" data-bm="${m}" data-bs="${esc(s)}"><span class="nb-bld">${esc(new Date(D[s] * 1000).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short' }))}</span>${blCo(m, s)}</button>`).join('')}</div>`;
    };
    $('#nbBlM').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.m === m) return; m = b.dataset.m; el.innerHTML = '<p class="note">Yükleniyor…</p>'; render(); });
    el.addEventListener('click', e => { const b = e.target.closest('[data-bs]'); if (!b) return; if (b.dataset.bm === 'us') openSym(b.dataset.bs); else openBist(b.dataset.bs); });
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !started) { started = true; io.disconnect(); render(); } }, { rootMargin: '300px' });
    io.observe(el);
  }
}
/* Piyasa tablosu: sekmeli, tüm varlıklar tek tabloda (kendi verimiz; satıra tıklayınca grafik) */
{
  const B = $('#mtB');
  if (B) {
    // [anahtar, Türkçe ad, ülke, grafik sembolü]
    const W = {
      SPX: ['S&P 500', 'US', 'FOREXCOM:SPXUSD'], NDX: ['Nasdaq 100', 'US', 'FOREXCOM:NSXUSD'], DJI: ['Dow Jones', 'US', 'FOREXCOM:DJI'], IXIC: ['Nasdaq Bileşik', 'US', 'NASDAQ:IXIC'],
      RUT: ['Russell 2000', 'US', 'FOREXCOM:US2000'], VIX: ['S&P 500 VIX (korku endeksi)', 'US', 'CAPITALCOM:VIX'], DXY: ['Dolar endeksi', 'US', 'CAPITALCOM:DXY'],
      DAX: ['DAX (Almanya)', 'DE', 'XETR:DAX'], UKX: ['FTSE 100 (İngiltere)', 'GB', 'OANDA:UK100GBP'], PX1: ['CAC 40 (Fransa)', 'FR', 'EURONEXT:PX1'], SX5E: ['Euro Stoxx 50', 'EU', 'OANDA:EU50EUR'],
      IBC: ['IBEX 35 (İspanya)', 'ES', 'BME:IBC'], SMI: ['SMI (İsviçre)', 'CH', 'SIX:SMI'],
      NI225: ['Nikkei 225 (Japonya)', 'JP', 'OANDA:JP225USD'], HSI: ['Hang Seng (Hong Kong)', 'HK', 'OANDA:HK33HKD'], '000001': ['Şanghay Bileşik (Çin)', 'CN', 'SSE:000001'], KOSPI: ['KOSPI (G. Kore)', 'KR', 'KRX:KOSPI'],
      SENSEX: ['Sensex (Hindistan)', 'IN', 'BSE:SENSEX'], XJO: ['ASX 200 (Avustralya)', 'AU', 'OANDA:AU200AUD'], TAIEX: ['TAIEX (Tayvan)', 'TW', 'TWSE:TAIEX'],
      TASI: ['Tadawul (S. Arabistan)', 'SA', 'TADAWUL:TASI'], DFMGI: ['Dubai Genel', 'AE', 'DFM:DFMGI'], FADGI: ['Abu Dabi Genel', 'AE', 'ADX:FADGI'], TA35: ['TA-35 (İsrail)', 'IL', 'TASE:TA35'],
      GNRI: ['QE Genel (Katar)', 'QA', 'QSE:GNRI'], EGX30: ['EGX 30 (Mısır)', 'EG', 'EGX:EGX30'], J203: ['JSE Tüm Hisseler (G. Afrika)', 'ZA', 'JSE:J203'],
      GOLD: ['Altın (ons, $)', '', 'OANDA:XAUUSD'], SILVER: ['Gümüş (ons, $)', '', 'OANDA:XAGUSD'], XAUTRYG: ['Gram altın (₺)', 'TR', 'FX_IDC:XAUTRYG'], XAGTRYG: ['Gram gümüş (₺)', 'TR', 'FX_IDC:XAGTRYG'],
      PLATINUM: ['Platin (ons, $)', '', 'TVC:PLATINUM'], PALLADIUM: ['Paladyum (ons, $)', '', 'TVC:PALLADIUM'], UKOIL: ['Brent petrol ($)', '', 'OANDA:BCOUSD'], USOIL: ['WTI petrol ($)', '', 'OANDA:WTICOUSD'],
      'NG1!': ['Doğal gaz (vadeli)', '', 'OANDA:NATGASUSD'], 'HG1!': ['Bakır (vadeli)', '', 'OANDA:XCUUSD'], 'ZW1!': ['Buğday (vadeli)', '', 'OANDA:WHEATUSD'], 'KC1!': ['Kahve (vadeli)', '', 'PEPPERSTONE:COFFEE'], 'CT1!': ['Pamuk (vadeli)', '', 'ICEUS:CT1!'], 'CC1!': ['Kakao (vadeli)', '', 'ICEUS:CC1!'], 'SB1!': ['Şeker (vadeli)', '', 'ICEUS:SB1!'], 'ZC1!': ['Mısır (vadeli)', '', 'CBOT:ZC1!'], 'ZS1!': ['Soya fasulyesi (vadeli)', '', 'CBOT:ZS1!'],
      USDTRY: ['Dolar/TL', 'US', 'FX_IDC:USDTRY'], EURTRY: ['Euro/TL', 'EU', 'FX_IDC:EURTRY'], GBPTRY: ['Sterlin/TL', 'GB', 'FX_IDC:GBPTRY'], CHFTRY: ['İsviçre frangı/TL', 'CH', 'FX_IDC:CHFTRY'],
      JPYTRY: ['Japon yeni/TL', 'JP', 'FX_IDC:JPYTRY'], SARTRY: ['Suudi riyali/TL', 'SA', 'FX_IDC:SARTRY'], AEDTRY: ['BAE dirhemi/TL', 'AE', 'FX_IDC:AEDTRY'], CNYTRY: ['Çin yuanı/TL', 'CN', 'FX_IDC:CNYTRY'],
      RUBTRY: ['Rus rublesi/TL', 'RU', 'FX_IDC:RUBTRY'], EURUSD: ['Euro/Dolar', 'EU', 'FX:EURUSD'], GBPUSD: ['Sterlin/Dolar', 'GB', 'FX:GBPUSD'], USDJPY: ['Dolar/Japon yeni', 'JP', 'FX:USDJPY'],
      USDCHF: ['Dolar/İsviçre frangı', 'CH', 'FX:USDCHF'], AUDUSD: ['Avustralya doları/Dolar', 'AU', 'FX:AUDUSD'], USDCAD: ['Dolar/Kanada doları', 'CA', 'FX:USDCAD'], USDMXN: ['Dolar/Meksika pesosu', 'MX', 'FX_IDC:USDMXN'], USDCZK: ['Dolar/Çek korunası', 'CZ', 'FX_IDC:USDCZK'], USDPLN: ['Dolar/Polonya zlotisi', 'PL', 'FX_IDC:USDPLN'], USDHUF: ['Dolar/Macar forinti', 'HU', 'FX_IDC:USDHUF'], USDRUB: ['Dolar/Rus rublesi', 'RU', 'FX_IDC:USDRUB'], USDZAR: ['Dolar/G. Afrika randı', 'ZA', 'FX_IDC:USDZAR'], USDBRL: ['Dolar/Brezilya reali', 'BR', 'FX_IDC:USDBRL'], USDINR: ['Dolar/Hindistan rupisi', 'IN', 'FX_IDC:USDINR'], USDCNH: ['Dolar/Çin yuanı', 'CN', 'FX_IDC:USDCNH'],
      US03M: ['ABD 3 aylık faiz %', 'US', 'TVC:US03M'], TR01Y: ['Türkiye 1 yıllık faiz %', 'TR', 'TVC:TR01Y'], TR05Y: ['Türkiye 5 yıllık faiz %', 'TR', 'TVC:TR05Y'], TR30Y: ['Türkiye 30 yıllık faiz %', 'TR', 'TVC:TR30Y'], US01Y: ['ABD 1 yıllık faiz %', 'US', 'TVC:US01Y'], US05Y: ['ABD 5 yıllık faiz %', 'US', 'TVC:US05Y'], TR02Y: ['Türkiye 2 yıllık faiz %', 'TR', 'TVC:TR02Y'], TR10Y: ['Türkiye 10 yıllık faiz %', 'TR', 'TVC:TR10Y'], US02Y: ['ABD 2 yıllık faiz %', 'US', 'TVC:US02Y'], US10Y: ['ABD 10 yıllık faiz %', 'US', 'TVC:US10Y'],
      US30Y: ['ABD 30 yıllık faiz %', 'US', 'TVC:US30Y'], DE10Y: ['Almanya 10 yıllık faiz %', 'DE', 'TVC:DE10Y'], GB10Y: ['İngiltere 10 yıllık faiz %', 'GB', 'TVC:GB10Y'], JP10Y: ['Japonya 10 yıllık faiz %', 'JP', 'TVC:JP10Y']
    };
    const TABS = [
      ['idx', 'Endeksler', [['one', 'Öne çıkanlar'], ['tr', 'Türkiye'], ['us', 'Amerika'], ['eu', 'Avrupa'], ['as', 'Asya/Pasifik'], ['me', 'Orta Doğu ve Afrika']]],
      ['stk', 'Hisseler', [['lead', 'Öncü hisseler'], ['act', 'En aktif'], ['up', 'En çok yükselenler'], ['dn', 'En çok düşenler'], ['hi', '52 hafta zirvesi'], ['lo', '52 hafta dibi']]],
      ['usa', 'ABD hisseleri', [['lead', 'Öncü hisseler'], ['act', 'En aktif'], ['up', 'En çok yükselenler'], ['dn', 'En çok düşenler'], ['hi', '52 hafta zirvesi'], ['lo', '52 hafta dibi']]],
      ['cmd', 'Emtia', [['all', 'Tüm emtialar'], ['gold', 'Altın çeşitleri']]], ['fx', 'Dövizler', [['try', 'TL karşısında'], ['maj', 'Dünya pariteleri'], ['em', 'Gelişen piyasa kurları']]], ['etf', 'ETF’ler', null],
      ['bond', 'Tahviller', [['tr', 'Yerli tahvil (Türkiye)'], ['for', 'Yabancı tahvil (ABD)']]], ['fund', 'Fonlar', null], ['cry', 'Kripto paralar', null]
    ];
    const LIST = {
      'idx.one': ['b:XU100', 'b:XU030', 'b:XU050', 'DJI', 'SPX', 'IXIC', 'NDX', 'RUT', 'VIX', 'DAX', 'UKX', 'NI225'],
      'idx.us': ['SPX', 'NDX', 'DJI', 'IXIC', 'RUT', 'VIX', 'DXY'], 'idx.eu': ['DAX', 'UKX', 'PX1', 'SX5E', 'IBC', 'SMI'],
      'idx.as': ['NI225', 'HSI', '000001', 'KOSPI', 'SENSEX', 'XJO', 'TAIEX'], 'idx.me': ['TASI', 'DFMGI', 'FADGI', 'TA35', 'GNRI', 'EGX30', 'J203'],
      'cmd.all': ['GOLD', 'SILVER', 'XAUTRYG', 'XAGTRYG', 'PLATINUM', 'PALLADIUM', 'UKOIL', 'USOIL', 'NG1!', 'HG1!', 'ZW1!', 'ZC1!', 'ZS1!', 'KC1!', 'CC1!', 'SB1!', 'CT1!'],
      'fx.try': ['USDTRY', 'EURTRY', 'GBPTRY', 'CHFTRY', 'JPYTRY', 'SARTRY', 'AEDTRY', 'CNYTRY', 'RUBTRY'],
      'fx.maj': ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'DXY'],
      'fx.em': ['USDMXN', 'USDBRL', 'USDZAR', 'USDPLN', 'USDHUF', 'USDCZK', 'USDRUB', 'USDINR', 'USDCNH'],
      'bond.tr': ['TR02Y', 'TR05Y', 'TR10Y'], 'bond.for': ['US03M', 'US05Y', 'US10Y', 'US30Y']
    };
    const st = { t: '', c: {} };
    st.t = ({ forex: 'fx', kripto: 'cry', etf: 'etf', fon: 'fund', us: 'usa' })[document.body.dataset.area] || 'idx';
    const pr = v => v == null || !isFinite(v) ? '—' : F[Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 1 ? 2 : 4].format(v);
    const pc = (v, plus) => v == null || !isFinite(v) ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${v > 0 ? '+' : ''}${F[2].format(v)}${plus === false ? '' : '%'}</span>`;
    // ülke kodu yerine bayrak (bölgesel gösterge harfleri; EU = Avrupa Birliği bayrağı)
    const flag = c => FLAG_IMG.has(c) ? `<span class="mt-fl mt-img" title="${esc(c)}"><img src="/img/flags/${c.toLowerCase()}.svg" alt="${esc(c)}" width="24" height="18" loading="lazy"></span>` : /^[A-Z]{2}$/.test(c || '') ? `<span class="mt-fl mt-emo" title="${esc(c)}">${String.fromCodePoint(...[...c].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65))}</span>` : c ? `<span class="mt-fl">${esc(c)}</span>` : '<span class="mt-fl mt-fl0"></span>';
    // ortak satır: {k, ad, alt, ulke, p, c, ca, h, l, m1, yb, ch(grafik), go}
    function wRow(k) {
      const w = (mkt.bist && mkt.bist.wx || {})[k], f = (mkt.bist && mkt.bist.fx || {})[k], meta = W[k] || [k, '', ''];
      if (!w && !f) return null;
      const ix = mkt.bist.periods || [], fp = key => f ? f[2 + ix.indexOf(key)] ?? null : null;
      const p = w ? w[0] : f[0], c = w ? w[1] : f[1];
      return { ad: meta[0], ulke: meta[1], p, c, ca: w && w[2] != null ? w[2] : (p != null && c != null ? p - p / (1 + c / 100) : null), h: w ? w[3] : null, l: w ? w[4] : null,
        m1: w && w[6] != null ? w[6] : fp('1A'), yb: w && w[7] != null ? w[7] : fp('YB'), ch: meta[2] };
    }
    function bRow(x, ulke) {
      const P = k => rowPer(x, k);
      const hl = x.m === 'bist' && mkt.bist && mkt.bist.hl ? mkt.bist.hl[x.s] : null;
      return { ad: x.s, alt: cleanCo(x.n || ''), ulke, p: x.p, c: x.c, ca: x.p != null && x.c != null ? x.p - x.p / (1 + x.c / 100) : null, h: hl ? hl[0] : null, l: hl ? hl[1] : null, m1: P('1A'), yb: x.m === 'bist' ? P('YB') : P('1Y') == null ? null : null, v: x.tv || null, ch: x.m === 'bist' ? 'BIST:' + x.s : null, go: x.m === 'bist' ? 'b:' + x.s : 'u:' + x.s };
    }
    function rows() {
      const t = st.t, c = st.c[t] || ((TABS.find(x => x[0] === t)[2] || [])[0] || [])[0], key = c ? t + '.' + c : t;
      const br = mkt.brows || [], ur = mkt.rows || [];
      if (key === 'idx.tr') return BIST_IDX_ORD.concat(br.filter(x => /^X/.test(x.s) && x.t !== 'H' && !BIST_IDX_ORD.includes(x.s)).map(x => x.s)).map(s => br.find(x => x.s === s && x.t !== 'H')).filter(Boolean).map(x => Object.assign(bRow(x, 'TR'), { alt: cleanCo(x.n || ''), go: null, v: null }));
      if (t === 'stk' || t === 'usa') {
        const us1 = t === 'usa', U = (us1 ? ur.filter(x => x.t === 'H' && (x.cap || 0) >= 2e3) : br.filter(x => x.t === 'H')).filter(x => x.p && isFinite(x.c));
        const d52 = (x, k) => { const v = typeof fundOf === 'function' ? fundOf(x, k) : null; return v ? (x.p / v - 1) * 100 : null; };
        let L;
        if (c === 'lead') L = U.filter(x => x.cap).sort((a, b) => b.cap - a.cap);
        else if (c === 'act') L = U.filter(x => x.tv).sort((a, b) => b.tv - a.tv);
        else if (c === 'up') L = U.slice().sort((a, b) => b.c - a.c);
        else if (c === 'dn') L = U.slice().sort((a, b) => a.c - b.c);
        else if (c === 'hi') L = U.map(x => [x, d52(x, 'h52')]).filter(a => a[1] != null && a[1] >= -2).sort((a, b) => b[1] - a[1] || (b[0].tv || 0) - (a[0].tv || 0)).map(a => a[0]);
        else L = U.map(x => [x, d52(x, 'l52')]).filter(a => a[1] != null && a[1] <= 2).sort((a, b) => a[1] - b[1] || (b[0].tv || 0) - (a[0].tv || 0)).map(a => a[0]);
        return L.slice(0, 25).map(x => bRow(x, us1 ? 'US' : 'TR'));
      }
      if (key === 'cmd.gold') {
        const f = (mkt.bist && mkt.bist.fx || {}).XAUTRYG; if (!f) return [];
        const ix = mkt.bist.periods || [], m1 = f[2 + ix.indexOf('1A')] ?? null, ALT = 'Hesaplanan, işçilik hariç';
        // has altın gram karşılığı: ağırlık (g) × ayar
        return GOLD_T.map(([ad, k, alt = ALT]) => { const p = f[0] * k; return { ad, alt, ulke: 'TR', p, c: f[1], ca: p - p / (1 + f[1] / 100), h: null, l: null, m1, yb: null, ch: 'FX_IDC:XAUTRYG' }; });
      }
      if (key === 'etf') return ur.filter(x => x.t === 'E' && (x.aum || x.cap)).sort((a, b) => (b.aum || b.cap || 0) - (a.aum || a.cap || 0)).slice(0, 25).map(x => bRow(x, 'US'));
      if (key === 'fund') return br.filter(x => x.t === 'E' && x.tv).sort((a, b) => b.tv - a.tv).slice(0, 25).map(x => bRow(x, 'TR'));
      if (key === 'cry') return Object.keys(prices).filter(s => rankOf(s) < 1e6 && !/^(USDC|FDUSD|USDT|DAI|TUSD)$/.test(s)).sort((a, b) => rankOf(a) - rankOf(b)).slice(0, 25).map(s => { const v = prices[s];
        return { ad: coinName(s), alt: s, ulke: '', p: v.p, c: v.c, ca: v.p - v.p / (1 + v.c / 100), h: v.h, l: v.l, m1: v.p30 ?? null, yb: null, v: v.q || null, ch: `BINANCE:${s}USDT` }; });
      return (LIST[key] || []).map(k => {
        if (k.startsWith('b:')) { const x = br.find(r => r.s === k.slice(2)); return x ? Object.assign(bRow(x, 'TR'), { ad: 'BIST ' + x.s.replace(/^XU0?/, ''), alt: '', go: null, v: null }) : null; }
        return wRow(k);
      }).filter(Boolean);
    }
    function render() {
      $('#mtTabs').innerHTML = TABS.map(([k, l]) => `<button type="button" role="tab" data-t="${k}" class="${k === st.t ? 'on' : ''}" aria-selected="${k === st.t}">${l}</button>`).join('');
      const tab = TABS.find(x => x[0] === st.t), chips = tab[2];
      const cur = st.c[st.t] || (chips ? chips[0][0] : '');
      $('#mtChips').innerHTML = chips ? chips.map(([k, l]) => `<button type="button" data-c="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('') : '';
      $('#mtChips').hidden = !chips;
      const L = rows();
      const bt = mkt.bist && mkt.bist.t;
      $('#mtT').textContent = st.t === 'cry' ? 'Anlık' : bt ? 'Güncelleme: ' + new Date(bt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      B.innerHTML = L.length ? L.map(r => `<tr tabindex="0"${r.ch ? ` data-ch="${esc(r.ch)}"` : ''}${r.go ? ` data-go="${esc(r.go)}"` : ''}>
        <td><span class="mt-nm">${flag(r.ulke)}<span><b>${esc(r.ad)}</b>${r.alt ? `<small>${esc(r.alt.slice(0, 34))}</small>` : ''}</span></span></td>
        <td class="num"><b>${pr(r.p)}</b></td><td class="num hide-s">${pr(r.h)}</td><td class="num hide-s">${pr(r.l)}</td>
        <td class="num hide-s">${pc(r.ca == null ? null : +r.ca.toPrecision(5), false)}</td><td class="num">${pc(r.c)}</td><td class="num hide-m">${r.v ? esc(fmtBig(r.v)) : '<span class="mute">—</span>'}</td><td class="num hide-m">${pc(r.m1)}</td></tr>`).join('')
        : `<tr><td colspan="8" class="note">${mkt.bist ? 'Bu liste bir sonraki veri güncellemesinde dolacak.' : 'Yükleniyor…'}</td></tr>`;
    }
    $('#mtTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; st.t = b.dataset.t; ensure().then(render); render(); });
    $('#mtChips').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; st.c[st.t] = b.dataset.c; render(); });
    B.addEventListener('click', e => {
      const tr = e.target.closest('tr'); if (!tr) return;
      if (tr.dataset.go) { const [m, s] = tr.dataset.go.split(':'); if (m === 'b') openBist(s); else openSym(s); return; }
      if (tr.dataset.ch) gwOpen(tr.dataset.ch);
    });
    B.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.closest('tr')?.click(); });
    const ensure = async () => {
      if (!mkt.bist) await loadBist().catch(() => {});
      if (/^(stk|usa|etf)$/.test(st.t)) { if (st.t !== 'etf') await loadFund(st.t === 'usa' ? 'us' : 'bist').catch(() => {}); if (!mkt.live && typeof loadLive === 'function') await loadLive().catch(() => {}); await usReady.catch(() => {}); if (typeof mkRows === 'function') mkRows(); }
      if (!mkt.brows && typeof mkBRows === 'function') mkBRows();
    };
    let seen = false;
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !seen) { seen = true; io.disconnect(); ensure().then(render); } }, { rootMargin: '300px' });
    io.observe(B);
    document.addEventListener('pvx:bist', () => { if (seen) { if (typeof mkBRows === 'function') mkBRows(); render(); } });
    document.addEventListener('pvx:live', () => { if (seen && /^(usa|etf)$/.test(st.t)) render(); });
    setInterval(() => { if (seen && st.t === 'cry' && !document.hidden) render(); }, 5000);
  }
}
/* Grafik şablonları: hazır kurulumla grafiği açar (gösterge, zaman aralığı, karşılaştırma) */
{
  const G = $('#tpG');
  if (G) {
    // [başlık, alt satır, sembol, bizim göstergeler (BIST grafiği ve ortalamalar), TradingView ek göstergeleri, aralık, karşılaştırma, çizim türü]
    const T = [
      ['Gün içi: VWAP ile S&P 500', 'S&P 500 · 5 dakika · Mum', 'FOREXCOM:SPXUSD', [], ['VWAP@tv-basicstudies'], '5', null, 'vwap'],
      ['Swing: EMA 20 ve 50 ile EUR/USD', 'EUR/USD · 4 saat · Mum', 'FX:EURUSD', ['ema20', 'ema50'], null, '240', null, 'ma'],
      ['Uzun vade: 50 ve 200 haftalık ortalamayla Apple', 'Apple · Haftalık · Mum', 'NASDAQ:AAPL', ['sma50', 'sma200'], null, 'W', null, 'ma2'],
      ['Bitcoin, altın ve Nasdaq 100 karşılaştırması', 'Bitcoin · Günlük · Çizgi', 'BINANCE:BTCUSDT', [], null, 'D', ['OANDA:XAUUSD', 'FOREXCOM:NSXUSD'], 'cmp'],
      ['RSI ile THYAO', 'THYAO · Günlük · Mum', 'BIST:THYAO', ['rsi'], null, 'D', null, 'rsi'],
      ['MACD ile Nvidia', 'Nvidia · Günlük · Mum', 'NASDAQ:NVDA', [], ['MACD@tv-basicstudies'], 'D', null, 'macd'],
      ['Bollinger bantları ile Brent petrol', 'Brent · Günlük · Mum', 'OANDA:BCOUSD', [], ['BB@tv-basicstudies'], 'D', null, 'bb'],
      ['Ichimoku bulutu ile BIST 100', 'BIST 100 · Günlük · Mum', 'BIST:XU100', ['ichi'], null, 'D', null, 'ichi'],
      ['SuperTrend ile Aselsan', 'ASELS · Günlük · Mum', 'BIST:ASELS', ['st'], null, 'D', null, 'st'],
      ['EMA 5, 8 ve 13 ile gram altın', 'Gram altın · Günlük · Mum', 'BIST:XAUTRY', ['ema5', 'ema8', 'ema13'], null, 'D', null, 'ma3'],
      ['Stokastik ile Bitcoin', 'Bitcoin · Günlük · Mum', 'BINANCE:BTCUSDT', [], ['Stochastic@tv-basicstudies'], 'D', null, 'osc'],
      ['SMA 50 ve 200 ile Dolar/TL', 'Dolar/TL · Günlük · Mum', 'FX_IDC:USDTRY', ['sma50', 'sma200'], null, 'D', null, 'ma2']
    ];
    // küçük örnek çizim (gerçek veri değil, şablonun görünümünü anlatır)
    const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function art(kind, i) {
      const r = rnd(i * 97 + 13), n = 46, W = 220, H = kind === 'rsi' || kind === 'macd' || kind === 'osc' ? 62 : 86;
      const trend = kind === 'ma2' ? (k => k < 18 ? -0.6 : 1.1) : kind === 'cmp' ? (() => 0.5) : (() => 0.45);
      const P = []; let v = 50; for (let k = 0; k < n; k++) { v += (r() - 0.5) * 4 + trend(k) * 0.9; P.push(v); }
      const mn = Math.min(...P) - 3, mx = Math.max(...P) + 3, X = k => 6 + k * (W - 12) / (n - 1), Y = y => 6 + (H - 12) * (1 - (y - mn) / (mx - mn));
      const line = (A, c, w, d) => `<polyline fill="none" stroke="${c}" stroke-width="${w || 1.6}"${d ? ' stroke-dasharray="3 3"' : ''} points="${A.map((y, k) => X(k).toFixed(1) + ',' + Y(y).toFixed(1)).join(' ')}"/>`;
      const ma = p => P.map((_, k) => { const a = P.slice(Math.max(0, k - p + 1), k + 1); return a.reduce((x, y) => x + y, 0) / a.length; });
      let g = '';
      if (kind === 'cmp') {
        const B = P.map((y, k) => 50 + (y - 50) * 1.6 + k * 0.4), A = P.map((y, k) => 50 + (y - 50) * 0.5 + k * 0.15), N = P.map((y, k) => 50 + (y - 50) * 0.9 + k * 0.28);
        const all = [...B, ...A, ...N], m1 = Math.min(...all) - 2, m2 = Math.max(...all) + 2, Y2 = y => 6 + (H - 12) * (1 - (y - m1) / (m2 - m1));
        const l2 = (S, c) => `<polyline fill="none" stroke="${c}" stroke-width="1.7" points="${S.map((y, k) => X(k).toFixed(1) + ',' + Y2(y).toFixed(1)).join(' ')}"/>`;
        g = l2(A, '#c9a227') + l2(N, '#2563eb') + l2(B, 'var(--ink,#111)');
      } else {
        const bw = (W - 12) / n * 0.55;
        P.forEach((y, k) => { if (!k) return; const o = P[k - 1], up = y >= o, hi = Math.max(o, y) + r() * 1.5, lo = Math.min(o, y) - r() * 1.5, c = up ? '#16a34a' : '#dc2626';
          g += `<line x1="${X(k).toFixed(1)}" x2="${X(k).toFixed(1)}" y1="${Y(hi).toFixed(1)}" y2="${Y(lo).toFixed(1)}" stroke="${c}" stroke-width=".8"/><rect x="${(X(k) - bw / 2).toFixed(1)}" y="${Y(Math.max(o, y)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, Math.abs(Y(o) - Y(y))).toFixed(1)}" fill="${c}"/>`; });
        if (kind === 'vwap') g += line(ma(14), '#7c3aed');
        if (kind === 'ma') g += line(ma(6), '#0891b2') + line(ma(14), '#db2777');
        if (kind === 'ma2') g += line(ma(8), '#2563eb') + line(ma(20), '#f59e0b');
        if (kind === 'ma3') g += line(ma(3), '#ef4444') + line(ma(5), '#fb923c') + line(ma(8), '#eab308');
        if (kind === 'bb') { const m = ma(10); g += line(m.map(x => x + 5), '#64748b', 1.2) + line(m, '#64748b', 1, true) + line(m.map(x => x - 5), '#64748b', 1.2); }
        if (kind === 'ichi') { const a = ma(9).map(x => x - 2), b = ma(20).map(x => x - 4); g = `<polygon fill="rgba(22,163,74,.14)" points="${a.map((y, k) => X(k).toFixed(1) + ',' + Y(y).toFixed(1)).join(' ')} ${b.map((y, k) => X(k).toFixed(1) + ',' + Y(y).toFixed(1)).reverse().join(' ')}"/>` + g; }
        if (kind === 'st') { const m = ma(8); g += line(m.map((x, k) => P[k] > x ? x - 3 : x + 3), '#16a34a', 1.8); }
      }
      let low = '';
      if (kind === 'rsi' || kind === 'osc' || kind === 'macd') {
        const h = 34, r2 = rnd(i * 31 + 7); let o = 50; const O = P.map(() => (o = Math.min(92, Math.max(8, o + (r2() - 0.5) * 16))));
        const Yl = y => 4 + (h - 8) * (1 - y / 100);
        if (kind === 'macd') { low = O.map((y, k) => { const v = (y - 50) / 50 * (h / 2 - 3); return `<rect x="${(X(k) - 1.5).toFixed(1)}" y="${(h / 2 - Math.max(0, v)).toFixed(1)}" width="3" height="${Math.abs(v).toFixed(1)}" fill="${v >= 0 ? '#16a34a' : '#dc2626'}" opacity=".6"/>`; }).join(''); }
        else low = `<rect x="6" y="${Yl(70)}" width="${W - 12}" height="${Yl(30) - Yl(70)}" fill="rgba(124,58,237,.08)"/><polyline fill="none" stroke="#7c3aed" stroke-width="1.5" points="${O.map((y, k) => X(k).toFixed(1) + ',' + Yl(y).toFixed(1)).join(' ')}"/>`;
        low = `<svg viewBox="0 0 ${W} ${h}" class="tp-lo" aria-hidden="true">${low}</svg>`;
      }
      return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${g}</svg>${low}`;
    }
    G.innerHTML = T.map((t, i) => `<button type="button" class="tp-c" data-i="${i}"><span class="tp-a">${art(t[7], i + 1)}<em>Grafiği aç</em></span><b>${esc(t[0])}</b><small>${esc(t[1])}</small></button>`).join('');
    G.addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const [, , sym, ind, st, iv, cmp] = T[+b.dataset.i];
      store.set('pvx.bcInd', ind.slice());
      const hid = store.get('pvx.indHide', []) || []; store.set('pvx.indHide', hid.filter(k => !ind.includes(k)));
      const tc = document.getElementById('tvChart'); if (tc) { tc._bc = null; tc._lwSt = null; delete tc.dataset.tvOn; }
      window.__chTpl = /^BIST:/.test(sym) ? null : { sym, iv, st, cmp };
      if (!/^BIST:/.test(sym)) { store.set('pvx.tvIv', iv || 'D'); store.set('pvx.tvSty', cmp ? '2' : '1'); store.set('pvx.tvSt', []); }
      openChart(sym);
    });
  }
}
/* Ana sayfa: en iskontolu hisseler (fiyat / analist ortalama hedef fiyatı; kendi hesabımız) */
{
  const el = $('#nbIs');
  if (el) {
    let m = /^(us|etf)$/.test(document.body.dataset.area) ? 'us' : 'bist', k = 'az', started = false;
    const render = async () => {
      $$('#nbIsM button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
      $$('#nbIsT button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
      if (m === 'bist' && !mkt.bist) await loadBist().catch(() => {});
      if (m === 'us') { if (!mkt.live) await loadLive().catch(() => {}); await usReady.catch(() => {}); }
      await loadFund(m).catch(() => {});
      const src = m === 'bist' ? (mkt.brows || []).filter(x => x.t === 'H' && x.p && (x.cap || 0) >= 1000)
        : (mkt.rows || []).filter(x => x.t === 'H' && x.p && (x.cap || 0) >= 2e3);
      const R = src.map(x => { const t = fundOf(x, 'tgt'); return t > 0 ? { x, t, d: (t / x.p - 1) * 100 } : null; })
        .filter(r => r && r.d > -80 && r.d < 300);
      const L = (k === 'az' ? R.filter(r => r.d > 0).sort((a, b) => b.d - a.d) : R.filter(r => r.d < 0).sort((a, b) => a.d - b.d)).slice(0, 6);
      if (!L.length) { el.innerHTML = `<p class="note">${R.length ? (k === 'az' ? 'Şu an hedefinin altında işlem gören hisse yok.' : 'Şu an hedef fiyatının üstünde işlem gören hisse yok.') : 'Hedef fiyat verisi şu an alınamadı.'}</p>`; return; }
      const px = v => (m === 'us' ? '$' : '₺') + F[2].format(v);
      el.innerHTML = `<div class="scroll"><table class="mt-tb nb-ist"><thead><tr><th>İsim</th><th class="r">Son fiyat</th><th class="r">Fark</th><th class="r">Ort. hedef</th></tr></thead><tbody>${L.map(r =>
        `<tr data-s="${esc(r.x.s)}" tabindex="0"><td><b>${esc(r.x.s)}</b><small>${esc(cleanCo(r.x.n || ''))}</small></td><td class="r">${px(r.x.p)}</td><td class="r ${r.d >= 0 ? 'up-t' : 'down-t'}">${r.d >= 0 ? '+' : ''}${F[2].format(r.d)}%</td><td class="r">${px(r.t)}</td></tr>`).join('')}</tbody></table></div>`;
    };
    const re = () => { el.innerHTML = '<p class="note">Yükleniyor…</p>'; render(); };
    $('#nbIsM').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.m === m) return; m = b.dataset.m; re(); });
    $('#nbIsT').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.k === k) return; k = b.dataset.k; re(); });
    const go = tr => { if (m === 'us') openSym(tr.dataset.s); else openBist(tr.dataset.s); };
    el.addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr) go(tr); });
    el.addEventListener('keydown', e => { const tr = e.target.closest('tr[data-s]'); if (tr && e.key === 'Enter') go(tr); });
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !started) { started = true; io.disconnect(); render(); } }, { rootMargin: '300px' });
    io.observe(el);
  }
}
/* ======================= STRATEJİ TESTİ: kod yazmadan geriye dönük test (tarayıcıda) ======================= */
{
  const root = $('#strateji');
  if (root) {
    const BT_STR = {
      ma: { ad: 'Ortalama kesişimi (golden cross)', d: 'Hızlı ortalama yavaşın üstüne çıkınca al, altına inince sat.', tip: 1,
        p: [['f', 'Hızlı ortalama', 20, 50, 10], ['s', 'Yavaş ortalama', 150, 200, 25]] },
      px: { ad: 'Fiyat ortalamanın üstünde', d: 'Kapanış ortalamanın üstündeyken elde tut, altına inince sat.', tip: 1,
        p: [['n', 'Ortalama', 20, 200, 30]] },
      rsi: { ad: 'RSI dönüşü', d: 'RSI alım seviyesinin altına inince al, satış seviyesinin üstüne çıkınca sat.',
        p: [['n', 'RSI periyodu', 14, 14, 1], ['lo', 'Alım seviyesi', 25, 35, 5], ['hi', 'Satış seviyesi', 65, 75, 5]] },
      macd: { ad: 'MACD kesişimi', d: 'MACD sinyal çizgisinin üstüne çıkınca al, altına inince sat.',
        p: [['f', 'Hızlı', 12, 12, 1], ['s', 'Yavaş', 26, 26, 1], ['g', 'Sinyal', 9, 9, 1]] },
      bb: { ad: 'Bollinger dönüşü', d: 'Kapanış alt bandın altına inince al, üst bandın üstüne çıkınca sat.',
        p: [['n', 'Periyot', 20, 20, 1], ['k', 'Standart sapma', 2, 2, 0.5]] }
    };
    const PER = [['15m', '15 dk'], ['1h', '1 saat'], ['4h', '4 saat'], ['1d', '1 gün']];
    const QUICK = [['Borsa İstanbul', ['XU100', 'THYAO', 'ASELS', 'GARAN', 'TUPRS']], ['ABD', ['SPY', 'QQQ', 'AAPL', 'NVDA', 'TSLA', 'MSFT']], ['Kripto', ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE']]];
    const US_BT = new Set(["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AVGO", "BRK-B", "JPM", "LLY", "V", "UNH", "XOM", "MA", "COST", "HD", "PG", "JNJ", "WMT", "NFLX", "ABBV", "BAC", "CRM", "ORCL", "KO", "CVX", "MRK", "AMD", "PEP", "ADBE", "TMO", "LIN", "ACN", "MCD", "CSCO", "ABT", "WFC", "DIS", "INTU", "QCOM", "IBM", "GE", "CAT", "TXN", "AMGN", "VZ", "PFE", "NOW", "ISRG", "UBER", "PM", "GS", "MS", "SPGI", "HON", "UNP", "RTX", "LOW", "BKNG", "AMAT", "NKE", "T", "BA", "ELV", "DE", "LMT", "SBUX", "MU", "INTC", "PANW", "PLTR", "SNOW", "SHOP", "PYPL", "COIN", "MSTR", "ARM", "SMCI", "ANET", "CRWD", "ABNB", "MRNA", "RIVN", "LCID", "SOFI", "HOOD", "NIO", "BABA", "TSM", "ASML", "PDD", "JD", "SPY", "QQQ", "DIA", "IWM", "VTI", "VOO", "GLD", "SLV", "TLT", "XLK", "XLF", "XLE", "SMH", "SOXX", "ARKK", "TQQQ", "SQQQ", "IBIT"]);
    const st = { str: 'ma', syms: ['XU100', 'AAPL', 'BTC'], per: new Set(['1d']), from: 2019, com: 0.1, tip: 'sma', par: {} };
    for (const k in BT_STR) st.par[k] = BT_STR[k].p.map(x => [x[2], x[3], x[4]]);
    const yNow = new Date().getUTCFullYear();
    $('#btFrom').innerHTML = Array.from({ length: yNow - 2009 }, (_, i) => yNow - i).map(y => `<option value="${y}"${y === st.from ? ' selected' : ''}>${y}</option>`).join('');
    const range = (a, b, c) => { const o = []; if (!(c > 0)) c = 1; for (let v = a; v <= b + 1e-9 && o.length < 200; v += c) o.push(Math.round(v * 100) / 100); return o.length ? o : [a]; };
    const combos = () => {
      const S = BT_STR[st.str], R = st.par[st.str].map(r => range(+r[0], +r[1], +r[2]));
      let L = [[]]; for (const r of R) L = L.flatMap(c => r.map(v => c.concat(v)));
      if (st.str === 'ma' || st.str === 'macd') L = L.filter(c => c[0] < c[1]);
      if (st.str === 'rsi') L = L.filter(c => c[1] < c[2]);
      return L.map(c => Object.fromEntries(S.p.map((x, i) => [x[0], c[i]])));
    };
    const isBist = c => !!(mkt.brows || []).find(x => x.s === c) || /^XU|^X[A-Z]{3,4}$/.test(c);
    const kind = c => /USDT$/.test(c) ? 'k' : isBist(c) ? 'b' : US_BT.has(c) ? 'u' : 'k';
    const KL = { b: 'BIST', u: 'ABD', k: 'kripto' };
    const pairs = () => { const o = []; for (const s0 of st.syms) for (const [pv] of PER) if (st.per.has(pv) && (kind(s0) !== 'b' || pv === '1d')) o.push([s0, pv]); return o; };
    function draw() {
      $('#btStr').innerHTML = Object.entries(BT_STR).map(([k, v]) => `<button type="button" class="bt-chip${k === st.str ? ' on' : ''}" data-str="${k}">${v.ad}</button>`).join('');
      const S = BT_STR[st.str];
      $('#btDesc').textContent = S.d;
      $('#btSyms').innerHTML = st.syms.map(c => `<span class="bt-chip on">${esc(c)}<small>${KL[kind(c)]}</small><button type="button" data-rm="${esc(c)}" aria-label="${esc(c)} kaldır">×</button></span>`).join('');
      $('#btQuick').innerHTML = QUICK.map(([g, L]) => { const r = L.filter(c => !st.syms.includes(c)); return r.length ? `<span class="bt-qg"><small class="mute">${g}</small>${r.map(c => `<button type="button" class="bt-chip sm" data-add="${c}">+ ${c}</button>`).join('')}</span>` : ''; }).join('');
      $('#btPer').innerHTML = PER.map(([k, l]) => `<button type="button" class="bt-chip${st.per.has(k) ? ' on' : ''}" data-per="${k}">${l}</button>`).join('') + '<small class="mute bt-pn">Borsa İstanbul günlük test edilir. ABD: günlük 10 yıl, 1 ve 4 saat son 2 yıl, 15 dk son 60 gün. Kripto: Binance (gün içinde son ~1.000 mumun üç katı).</small>';
      $('#btPar').innerHTML = (S.tip ? `<div class="bt-p"><span>Ortalama türü</span><select id="btTip"><option value="sma"${st.tip === 'sma' ? ' selected' : ''}>Basit (SMA)</option><option value="ema"${st.tip === 'ema' ? ' selected' : ''}>Üstel (EMA)</option></select></div>` : '')
        + S.p.map((x, i) => { const r = st.par[st.str][i]; return `<div class="bt-p"><span>${x[1]}</span><label>en az <input type="number" data-pi="${i}" data-pj="0" value="${r[0]}" step="any"></label><label>en çok <input type="number" data-pi="${i}" data-pj="1" value="${r[1]}" step="any"></label><label>adım <input type="number" data-pi="${i}" data-pj="2" value="${r[2]}" step="any" min="0"></label></div>`; }).join('');
      count();
    }
    function count() {
      const C = combos().length, P = pairs(), np = new Set(P.map(x => x[0])).size, nper = new Set(P.map(x => x[1])).size;
      $('#btCnt').textContent = P.length ? `${np} sembol × ${nper} periyot × ${C} parametre = ${F[0].format(P.length * C)} test` : 'Sembol ve periyot seçin';
      $('#btRun').disabled = !P.length || !C || P.length * C > 20000;
      $('#btMsg').textContent = P.length * C > 20000 ? 'En fazla 20.000 test: aralığı daraltın ya da adımı büyütün.' : '';
    }
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.str) { st.str = b.dataset.str; draw(); }
      else if (b.dataset.rm) { st.syms = st.syms.filter(x => x !== b.dataset.rm); draw(); }
      else if (b.dataset.add) { addSym(b.dataset.add); }
      else if (b.dataset.per) { const k = b.dataset.per; st.per.has(k) ? st.per.delete(k) : st.per.add(k); draw(); }
    });
    root.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.pi != null) { st.par[st.str][+t.dataset.pi][+t.dataset.pj] = t.value === '' ? 0 : +t.value; count(); }
      if (t.id === 'btTip') st.tip = t.value;
      if (t.id === 'btFrom') st.from = +t.value;
      if (t.id === 'btCom') st.com = Math.max(0, +t.value || 0);
    });
    root.addEventListener('change', e => { if (e.target.id === 'btTip') st.tip = e.target.value; });
    function addSym(v) {
      const L = String(v).toLocaleUpperCase('tr').replace(/İ/g, 'I').split(/[\s,;]+/).map(x => x.replace(/^(BIST|BINANCE|NASDAQ|NYSE|AMEX):/, '').replace(/\./g, '-').replace(/[^A-Z0-9-]/g, '')).filter(Boolean);
      for (const c of L) if (!st.syms.includes(c) && st.syms.length < 12) st.syms.push(c);
      draw();
    }
    $('#btSymQ').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSym(e.target.value); e.target.value = ''; } });
    $('#btSymQ').addEventListener('blur', e => { if (e.target.value.trim()) { addSym(e.target.value); e.target.value = ''; } });

    /* veri: Borsa İstanbul günlük (kendi arşivimiz), kripto Binance mumları */
    const btCache = {};
    async function bars(c, pv) {
      const key = c + '|' + pv + '|' + st.from;
      if (btCache[key]) return btCache[key];
      return (btCache[key] = (async () => {
        if (kind(c) === 'b') {
          const h = await loadBH(c); if (!h || h.c.length < 30) return null;
          return { t: h.t.map(d => d * 864e5), o: h.o || h.c, c: h.c };
        }
        if (kind(c) === 'u') {
          const j = await liveGet('uh/' + c + '.json', 36e5).catch(() => null);
          const un = (x, ms) => { if (!x || !x.c || x.c.length < 30) return null; let v = x.t0; const t = [v * ms]; for (const d of x.dt) { v += d; t.push(v * ms); } return { t, c: x.c, o: x.o || x.c.map((q, i) => i ? x.c[i - 1] : q) }; };
          if (!j) return null;
          if (pv === '1d') return un(j.d, 864e5);
          if (pv === '15m') return un(j.q, 6e4);
          const H = un(j.h, 6e4); if (!H || pv === '1h') return H;
          // 4 saat: her işlem gününün saatlik mumları dörderli gruplanır
          const t = [], o = [], cc = []; let day = null, k = 0;
          for (let i = 0; i < H.t.length; i++) { const d = Math.floor(H.t[i] / 864e5); if (d !== day) { day = d; k = 0; } if (k % 4 === 0) { t.push(H.t[i]); o.push(H.o[i]); cc.push(H.c[i]); } else cc[cc.length - 1] = H.c[i]; k++; }
          return t.length >= 30 ? { t, o, c: cc } : null;
        }
        const sym = /USDT$/.test(c) ? c : c + 'USDT', out = [];
        if (pv === '1d') {
          let start = Date.UTC(st.from - 1, 6, 1);
          for (let k = 0; k < 6; k++) { const a = await binance(`/api/v3/klines?symbol=${sym}&interval=1d&limit=1000&startTime=${start}`).catch(() => []); if (!a.length) break; out.push(...a); start = a[a.length - 1][0] + 1; if (a.length < 1000) break; }
        } else {
          let end = Date.now();
          for (let k = 0; k < 3; k++) { const a = await binance(`/api/v3/klines?symbol=${sym}&interval=${pv}&limit=1000&endTime=${end}`).catch(() => []); if (!a.length) break; out.unshift(...a); end = a[0][0] - 1; if (a.length < 1000) break; }
        }
        const seen = new Set(), A = out.filter(x => !seen.has(x[0]) && seen.add(x[0])).sort((a, b) => a[0] - b[0]);
        if (A.length < 30) return null;
        return { t: A.map(x => x[0]), o: A.map(x => +x[1]), c: A.map(x => +x[4]) };
      })());
    }
    /* göstergeler (seri başına önbellekli) */
    function ind(B) {
      const M = new Map(), c = B.c, n = c.length;
      const memo = (k, f) => M.has(k) ? M.get(k) : (M.set(k, f()), M.get(k));
      const sma = p => memo('s' + p, () => { const o = new Array(n).fill(null); let s0 = 0; for (let i = 0; i < n; i++) { s0 += c[i]; if (i >= p) s0 -= c[i - p]; if (i >= p - 1) o[i] = s0 / p; } return o; });
      const emaOf = (a, p, k0) => memo(k0, () => { const o = new Array(n).fill(null), al = 2 / (p + 1); let e = null, cnt = 0, s0 = 0; for (let i = 0; i < n; i++) { const v = a[i]; if (v == null) continue; if (e == null) { s0 += v; cnt++; if (cnt === p) { e = s0 / p; o[i] = e; } } else { e = v * al + e * (1 - al); o[i] = e; } } return o; });
      const ema = p => emaOf(c, p, 'e' + p);
      const ma = (t, p) => t === 'ema' ? ema(p) : sma(p);
      const rsi = p => memo('r' + p, () => { const o = new Array(n).fill(null); let g = 0, l = 0; for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up; l += dn; if (i === p) { g /= p; l /= p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } return o; });
      const macd = (f, s1, g) => memo(`m${f}_${s1}_${g}`, () => { const a = ema(f), b = ema(s1), m = a.map((v, i) => v != null && b[i] != null ? v - b[i] : null); const sg = emaOf(m, g, `ms${f}_${s1}_${g}`); return [m, sg]; });
      const sd = p => memo('d' + p, () => { const o = new Array(n).fill(null), m = sma(p); for (let i = p - 1; i < n; i++) { let q = 0; for (let j = i - p + 1; j <= i; j++) q += (c[j] - m[i]) ** 2; o[i] = Math.sqrt(q / p); } return o; });
      return { ma, rsi, macd, sma, sd };
    }
    // hedef pozisyon: 1 al / 0 sat / null değiştirme
    function sig(str, P, I, B, tip) {
      const c = B.c;
      if (str === 'ma') { const f = I.ma(tip, P.f), s1 = I.ma(tip, P.s); return i => f[i] == null || s1[i] == null ? null : f[i] > s1[i] ? 1 : 0; }
      if (str === 'px') { const m = I.ma(tip, P.n); return i => m[i] == null ? null : c[i] > m[i] ? 1 : 0; }
      if (str === 'rsi') { const r = I.rsi(P.n); return i => r[i] == null ? null : r[i] < P.lo ? 1 : r[i] > P.hi ? 0 : null; }
      if (str === 'macd') { const [m, g] = I.macd(P.f, P.s, P.g); return i => m[i] == null || g[i] == null ? null : m[i] > g[i] ? 1 : 0; }
      if (str === 'bb') { const m = I.sma(P.n), d = I.sd(P.n); return i => m[i] == null ? null : c[i] < m[i] - P.k * d[i] ? 1 : c[i] > m[i] + P.k * d[i] ? 0 : null; }
      return () => null;
    }
    function run1(B, i0, f, com, keep) {
      const { o, c, t } = B, n = c.length; let cash = 1, sh = 0, pos = 0, entry = 0, wins = 0, tr = 0, peak = 1, mdd = 0, inBars = 0;
      const eq = keep ? [] : null, trades = keep ? [] : null;
      for (let i = i0; i < n; i++) {
        const px = i > i0 ? (o[i] || c[i - 1]) : c[i];
        if (i > i0) {
          const want = f(i - 1);
          if (want === 1 && !pos) { sh = cash * (1 - com) / px; entry = px; cash = 0; pos = 1; if (keep) trades.push([t[i], 'al', px]); }
          else if (want === 0 && pos) { cash = sh * px * (1 - com); tr++; if (px > entry) wins++; sh = 0; pos = 0; if (keep) trades.push([t[i], 'sat', px, px / entry - 1]); }
        }
        if (pos) inBars++;
        const v = pos ? sh * c[i] : cash; if (v > peak) peak = v; const dd = 1 - v / peak; if (dd > mdd) mdd = dd;
        if (keep) eq.push(v);
      }
      const last = pos ? sh * c[n - 1] * (1 - com) : cash; if (pos) { tr++; if (c[n - 1] > entry) wins++; }
      return { r: last - 1, mdd, tr, win: tr ? wins / tr : null, exp: inBars / Math.max(1, n - i0), eq, trades };
    }
    let lastRes = null;
    $('#btRun').addEventListener('click', async () => {
      const btn = $('#btRun'), bar = $('#btBar'), msg = $('#btMsg'), out = $('#btOut');
      btn.disabled = true; bar.hidden = false; bar.firstElementChild.style.width = '0%'; msg.textContent = 'Veriler yükleniyor…'; out.innerHTML = '';
      if (!mkt.bist) await loadBist().catch(() => {});
      const P = pairs(), C = combos(), com = st.com / 100, str = st.str, tip = st.tip, t0 = Date.UTC(st.from, 0, 1);
      const R = [], miss = [], series = {};
      await Promise.all(P.map(async ([s0, pv]) => { const B = await bars(s0, pv).catch(() => null); if (B) series[s0 + '|' + pv] = B; else miss.push(s0 + (pv === '1d' ? '' : ' ' + pv)); }));
      const total = P.length * C.length; let done = 0;
      msg.textContent = 'Testler çalışıyor…';
      for (const [s0, pv] of P) {
        const B = series[s0 + '|' + pv]; if (!B) { done += C.length; continue; }
        let i0 = B.t.findIndex(x => x >= t0); if (i0 < 0) { done += C.length; continue; } i0 = Math.max(i0, 1);
        const I = ind(B), bh = B.c[B.c.length - 1] / B.c[i0] - 1;
        let bpk = 0, bmdd = 0; for (let i = i0; i < B.c.length; i++) { if (B.c[i] > bpk) bpk = B.c[i]; bmdd = Math.max(bmdd, 1 - B.c[i] / bpk); }
        for (let k = 0; k < C.length; k++) {
          const r = run1(B, i0, sig(str, C[k], I, B, tip), com, false);
          R.push({ s: s0, pv, P: C[k], bh, bmdd, from: B.t[i0], to: B.t[B.t.length - 1], ...r });
          if (++done % 400 === 0) { bar.firstElementChild.style.width = (done / total * 100).toFixed(1) + '%'; await new Promise(z => setTimeout(z, 0)); }
        }
      }
      bar.firstElementChild.style.width = '100%';
      setTimeout(() => { bar.hidden = true; }, 600);
      btn.disabled = false;
      msg.textContent = (R.length ? `${F[0].format(R.length)} test tamamlandı.` : 'Test yapılamadı.') + (miss.length ? ` Veri bulunamayan: ${miss.join(', ')}.` : '');
      lastRes = { R, str, tip, com, series };
      renderRes();
    });
    const pLbl = (str, P, tip) => BT_STR[str].p.map(x => `${x[1].replace(' ortalama', '')} ${String(P[x[0]]).replace('.', ',')}`).join(' · ') + (BT_STR[str].tip ? ` (${tip.toUpperCase()})` : '');
    const pc = v => v == null ? '—' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${v >= 0 ? '+' : ''}${F[1].format(v * 100)}%</span>`;
    const perL = k => (PER.find(x => x[0] === k) || [0, k])[1];
    let sortK = 'r', showN = 30;
    function renderRes() {
      const out = $('#btOut'); if (!lastRes || !lastRes.R.length) { out.innerHTML = ''; return; }
      const { R, str, tip } = lastRes;
      const L = R.slice().sort((a, b) => sortK === 'mdd' ? a.mdd - b.mdd : sortK === 'win' ? (b.win ?? -1) - (a.win ?? -1) : sortK === 'ex' ? (b.r - b.bh) - (a.r - a.bh) : b.r - a.r);
      const best = {}; for (const x of L) if (!best[x.s + x.pv]) best[x.s + x.pv] = x;
      const beat = R.filter(x => x.r > x.bh).length;
      out.innerHTML = `<div class="bt-sum"><div><small>En iyi sonuç</small><b>${pc(L[0].r)}</b><em>${esc(L[0].s)} · ${perL(L[0].pv)} · ${esc(pLbl(str, L[0].P, tip))}</em></div>
        <div><small>Al ve tutu geçen testler</small><b>${F[0].format(beat)} / ${F[0].format(R.length)}</b><em>%${F[0].format(beat / R.length * 100)}</em></div>
        <div><small>Ortalama getiri</small><b>${pc(R.reduce((a, x) => a + x.r, 0) / R.length)}</b><em>tüm testlerin ortalaması</em></div></div>
        <h3 class="bt-h">Sembol başına en iyi ayar</h3>
        <div class="scroll"><table class="mt-tb bt-t"><thead><tr><th>Sembol</th><th>Periyot</th><th>Parametreler</th><th class="r">Getiri</th><th class="r">Al ve tut</th><th class="r">En büyük düşüş</th><th class="r">İşlem</th><th class="r">Kazanma</th></tr></thead><tbody>${Object.values(best).map(row).join('')}</tbody></table></div>
        <h3 class="bt-h">Tüm testler <span class="bt-sort">Sırala: ${[['r', 'Getiri'], ['ex', 'Al-tut farkı'], ['mdd', 'Düşük düşüş'], ['win', 'Kazanma oranı']].map(([k, l]) => `<button type="button" data-sort="${k}" class="${sortK === k ? 'on' : ''}">${l}</button>`).join('')}</span></h3>
        <div class="scroll"><table class="mt-tb bt-t"><thead><tr><th>Sembol</th><th>Periyot</th><th>Parametreler</th><th class="r">Getiri</th><th class="r">Al ve tut</th><th class="r">En büyük düşüş</th><th class="r">İşlem</th><th class="r">Kazanma</th></tr></thead><tbody>${L.slice(0, showN).map(row).join('')}</tbody></table></div>
        ${L.length > showN ? `<button type="button" class="btn ghost-d small" id="btMore">Daha fazla göster (${F[0].format(L.length - showN)})</button>` : ''}
        <div id="btDet"></div>`;
      function row(x) { return `<tr tabindex="0" data-ix="${R.indexOf(x)}"><td><b>${esc(x.s)}</b></td><td>${perL(x.pv)}</td><td class="bt-pl">${esc(pLbl(str, x.P, tip))}</td><td class="r">${pc(x.r)}</td><td class="r">${pc(x.bh)}</td><td class="r down-t">-${F[1].format(x.mdd * 100)}%</td><td class="r">${x.tr}</td><td class="r">${x.win == null ? '—' : '%' + F[0].format(x.win * 100)}</td></tr>`; }
    }
    $('#btOut').addEventListener('click', e => {
      const sb = e.target.closest('[data-sort]'); if (sb) { sortK = sb.dataset.sort; renderRes(); return; }
      if (e.target.closest('#btMore')) { showN += 50; renderRes(); return; }
      const tr = e.target.closest('tr[data-ix]'); if (tr) detail(lastRes.R[+tr.dataset.ix]);
    });
    $('#btOut').addEventListener('keydown', e => { const tr = e.target.closest('tr[data-ix]'); if (tr && e.key === 'Enter') detail(lastRes.R[+tr.dataset.ix]); });
    function detail(x) {
      const { str, tip, com, series } = lastRes, B = series[x.s + '|' + x.pv]; if (!B) return;
      const i0 = Math.max(1, B.t.findIndex(v => v >= x.from)), r = run1(B, i0, sig(str, x.P, ind(B), B, tip), com, true);
      const bh = B.c.slice(i0).map(v => v / B.c[i0]), eq = r.eq, n = eq.length, W = 760, H = 260;
      const all = eq.concat(bh), mn = Math.min(...all), mx = Math.max(...all), lg = mx / mn > 8;
      const Y = v => { const a = lg ? Math.log(v) : v, lo = lg ? Math.log(mn) : mn, hi = lg ? Math.log(mx) : mx; return 10 + (H - 30) * (1 - (a - lo) / ((hi - lo) || 1)); };
      const X = i => 44 + i * (W - 54) / Math.max(1, n - 1);
      const path = A => A.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
      const fd = ms => new Date(ms).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric' }) + (x.pv === '1d' ? '' : ' ' + new Date(ms).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }));
      const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = lg ? mn * (mx / mn) ** f : mn + (mx - mn) * f; return `<text x="40" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${F[2].format(v)}</text><line x1="44" x2="${W - 10}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`; }).join('');
      const marks = r.trades.map(tq => { const i = B.t.indexOf(tq[0]) - i0; if (i < 0) return ''; return `<circle cx="${X(i).toFixed(1)}" cy="${Y(eq[i]).toFixed(1)}" r="3.2" class="${tq[1] === 'al' ? 'bt-buy' : 'bt-sell'}"/>`; }).join('');
      $('#btDet').innerHTML = `<div class="bt-det"><div class="bt-dh"><h3>${esc(x.s)} · ${perL(x.pv)} · ${esc(pLbl(str, x.P, tip))}</h3><button type="button" class="btn ghost-d small" id="btChart">Grafikte aç</button></div>
        <p class="mute">${fd(B.t[i0])} – ${fd(B.t[B.t.length - 1])} · Strateji ${pc(r.r)} · Al ve tut ${pc(x.bh)} · En büyük düşüş -%${F[1].format(r.mdd * 100)} (al ve tut -%${F[1].format(x.bmdd * 100)}) · Piyasada kalma %${F[0].format(r.exp * 100)}</p>
        <svg viewBox="0 0 ${W} ${H}" class="bt-svg" role="img" aria-label="Sermaye eğrisi">${ticks}<path d="${path(bh)}" class="bt-bh"/><path d="${path(eq)}" class="bt-eq"/>${marks}</svg>
        <p class="bt-leg"><span class="bt-k eq"></span>Strateji (1 ile başlayan sermaye) <span class="bt-k bh"></span>Al ve tut${lg ? ' · logaritmik ölçek' : ''} <span class="bt-k buy"></span>Alım <span class="bt-k sell"></span>Satış</p>
        <div class="scroll"><table class="mt-tb bt-t"><thead><tr><th>Tarih</th><th>İşlem</th><th class="r">Fiyat</th><th class="r">Sonuç</th></tr></thead><tbody>${r.trades.slice(-30).reverse().map(tq => `<tr><td>${fd(tq[0])}</td><td>${tq[1] === 'al' ? '<span class="up-t">Al</span>' : '<span class="down-t">Sat</span>'}</td><td class="r">${F[2].format(tq[2])}</td><td class="r">${tq[3] == null ? '' : pc(tq[3])}</td></tr>`).join('') || '<tr><td colspan="4" class="mute">Bu dönemde işlem oluşmadı.</td></tr>'}</tbody></table></div>
        ${r.trades.length > 30 ? `<p class="note">Son 30 işlem gösteriliyor (toplam ${r.trades.length}).</p>` : ''}</div>`;
      $('#btChart').addEventListener('click', () => {
        const ids = str === 'ma' ? [tip + x.P.f, tip + x.P.s] : str === 'px' ? [tip + x.P.n] : str === 'rsi' ? ['rsi'] : str === 'macd' ? ['macd'] : ['boll'];
        store.set('pvx.bcInd', ids.filter(k => bcIndOf(k) || k === 'rsi' || k === 'macd' || k === 'boll'));
        if (kind(x.s) === 'b') openChart('BIST:' + x.s); else if (kind(x.s) === 'u') openChart(x.s.replace('-', '.')); else openChart('BINANCE:' + (/USDT$/.test(x.s) ? x.s : x.s + 'USDT'));
      });
      $('#btDet').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    draw();
  }
}
/* ---- KAP bildirimleri (fon dalı kap/, yarım saatte bir) ve ABD'de SEC bildirimleri ---- */
const KAP_URL = i => `https://www.kap.org.tr/tr/Bildirim/${i}`;
const kapDay = t => { const d = t.slice(0, 10), now = new Date(), td = now.toISOString().slice(0, 10); const y = new Date(now - 864e5).toISOString().slice(0, 10); return (d === td ? 'Bugün' : d === y ? 'Dün' : trDate(d)) + ' ' + t.slice(11, 16); };
const KAP_CAT = [
  ['sa', 'Sermaye artırımı / azaltımı', /sermaye art[ıi]r|sermaye azalt|bedelli|bedelsiz|tahsisli/i],
  ['bo', 'Borçlanma aracı ihracı', /borçlanma|ihraç tavan|ihraç belgesi|tahvil|bono|kira sertifika/i],
  ['bi', 'Birleşme / bölünme', /birleşme|bölünme/i],
  ['ha', 'Halka arz / izahname', /halka arz|izahname/i],
  ['ya', 'İşlem yasağı / ceza', /işlem yasağı|idari para|ceza|tedbir/i]
];
const kapCat = r => { const t = r[3] + ' ' + r[4]; const c = KAP_CAT.find(k => k[2].test(t)); return c ? c[0] : 'di'; };
const kp = { t: 'son', cat: '', q: '', lim: 40, d: {} };
function kapRow(r, codes) {
  const cs = (codes || []).slice(0, 3);
  return `<li><a href="${KAP_URL(r[0])}" target="_blank" rel="noopener"><time>${esc(kapDay(r[1]))}</time>${cs.length ? `<span class="kp-cs">${cs.map(c => `<b data-kpc="${esc(c)}">${esc(c)}</b>`).join('')}</span>` : r[6] ? `<span class="kp-cs"><i>${esc(cleanCo(r[6]).slice(0, 28))}</i></span>` : ''}<span class="kp-tx"><b>${esc(r[3])}</b>${r[4] && r[4] !== r[3] ? `<small>${esc(r[4])}</small>` : ''}</span></a></li>`;
}
async function kapRender() {
  const box = $('#kpList'), f = kp.t === 'son' ? 'kap/son.json' : 'kap/spk.json';
  if (!kp.d[kp.t]) { box.innerHTML = '<p class="note">Yükleniyor…</p>'; const j = await fonGet(f, 6e5).catch(() => null); if (j && j.e && j.e.length) kp.d[kp.t] = j; }
  const E = (kp.d[kp.t] || {}).e || [];
  if (!E.length) { box.innerHTML = '<p class="note">Bildirimler hazırlanıyor. Kısa süre içinde burada görünecek.</p>'; $('#kpCat').hidden = true; return; }
  const q = kp.q.trim().toLocaleUpperCase('tr-TR');
  let L = E.filter(r => !q || r[2].some(c => c === q) || (r[3] + ' ' + r[4] + ' ' + (r[6] || '')).toLocaleUpperCase('tr-TR').includes(q));
  const cb = $('#kpCat');
  if (kp.t === 'spk') {
    const cnt = {}; L.forEach(r => { const k = kapCat(r); cnt[k] = (cnt[k] || 0) + 1; });
    cb.hidden = false;
    cb.innerHTML = `<button data-c="" class="${kp.cat ? '' : 'on'}">Tümü <small>${L.length}</small></button>` + [...KAP_CAT.map(k => [k[0], k[1]]), ['di', 'Diğer']].filter(k => cnt[k[0]]).map(k => `<button data-c="${k[0]}" class="${kp.cat === k[0] ? 'on' : ''}">${esc(k[1])} <small>${cnt[k[0]]}</small></button>`).join('');
    if (kp.cat) L = L.filter(r => kapCat(r) === kp.cat);
  } else cb.hidden = true;
  box.innerHTML = L.length ? `<ul class="kp-ul">${L.slice(0, kp.lim).map(r => kapRow(r, r[2])).join('')}</ul>${L.length > kp.lim ? `<button class="btn ghost-d small kp-more" type="button">Daha fazla göster (${L.length - kp.lim})</button>` : ''}` : '<p class="note">Bu aramayla eşleşen bildirim yok.</p>';
}
$('#kpTab').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; kp.t = b.dataset.t; kp.cat = ''; kp.lim = 40; $$('#kpTab button').forEach(x => x.classList.toggle('on', x === b)); kapRender(); });
$('#kpCat').addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (!b) return; kp.cat = b.dataset.c; kp.lim = 40; kapRender(); });
{ let t = null; $('#kpQ').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { kp.q = e.target.value; kp.lim = 40; kapRender(); }, 200); }); }
$('#kpList').addEventListener('click', e => {
  if (e.target.closest('.kp-more')) { kp.lim += 60; kapRender(); return; }
  const c = e.target.closest('[data-kpc]'); if (c && mkt.brows && mkt.brows.find(r => r.s === c.dataset.kpc)) { e.preventDefault(); openBist(c.dataset.kpc); }
});
{ const iv = setInterval(() => { const k = $('#kap'); if (k && k.offsetHeight > 0) { const r = k.getBoundingClientRect(); if (r.top < innerHeight + 400 && r.bottom > -400) { clearInterval(iv); kapRender(); } } }, 700); }
var kapSeq = 0;
async function kapStock(x) {
  const box = $('#bKap'), seq = ++kapSeq; box.hidden = true; box.innerHTML = '';
  if (x.t === 'X') return;
  const j = await fonGet(`kap/s/${x.s}.json`, 6e5).catch(() => null);
  if (seq !== kapSeq) return;
  const E = j && j.e || [];
  box.hidden = false;
  box.innerHTML = `<h3>KAP bildirimleri</h3>` + (E.length
    ? `<ul class="kp-ul">${E.slice(0, 12).map(r => kapRow(r, [])).join('')}</ul>${E.length > 12 ? `<ul class="kp-ul" hidden>${E.slice(12).map(r => kapRow(r, [])).join('')}</ul><button class="btn ghost-d small kp-smore" type="button">Tümünü göster (${E.length})</button>` : ''}`
    : '<p class="note">Son 120 günde bu koda ait bildirim bulunamadı.</p>') +
    `<p class="note">Kaynak: KAP. <a href="https://www.kap.org.tr/tr/arama?q=${encodeURIComponent(x.s)}" target="_blank" rel="noopener">KAP'ta ${esc(x.s)} için tüm bildirimler</a></p>`;
}
$('#bKap').addEventListener('click', e => { const b = e.target.closest('.kp-smore'); if (b) { $('#bKap ul[hidden]').hidden = false; b.remove(); } });
const SEC_FORM = { '8-K': 'Önemli gelişme bildirimi', '8-K/A': 'Önemli gelişme (düzeltme)', '10-Q': 'Çeyrek dönem raporu', '10-K': 'Yıllık rapor', '10-K/A': 'Yıllık rapor (düzeltme)', '4': 'Yönetici / ortak pay işlemi', '3': 'İlk pay sahipliği bildirimi', '144': 'Pay satış niyeti bildirimi', 'DEF 14A': 'Genel kurul daveti', 'DEFA14A': 'Genel kurul ek bilgileri', '6-K': 'Yabancı şirket ara bildirimi', '20-F': 'Yabancı şirket yıllık raporu', 'SC 13G': '%5 üzeri pay bildirimi', 'SC 13G/A': '%5 üzeri pay bildirimi (güncelleme)', 'SC 13D': '%5 üzeri pay bildirimi (aktif)', 'SC 13D/A': '%5 üzeri pay (aktif, güncelleme)', 'S-8': 'Çalışan pay planı kaydı', 'S-1': 'Halka arz kayıt belgesi', 'S-3': 'Pay / tahvil ihracı kaydı', '424B2': 'İhraç izahname eki', '424B5': 'İhraç izahname eki', '11-K': 'Çalışan planı yıllık raporu', 'SD': 'Çatışma minerali raporu', 'ARS': 'Ortaklara yıllık rapor', 'FWP': 'İhraç tanıtım metni', 'CORRESP': 'SEC yazışması', 'UPLOAD': 'SEC yazışması' };
var secSeq = 0;
async function secFilings(r) {
  const box = $('#dSec'), seq = ++secSeq; box.hidden = true; box.innerHTML = '';
  if (!r || r[3] === 'E') return;
  let cik = null; try { cik = (await cikMap())[ckey(r[0])]; } catch { /* yok */ }
  if (!cik || seq !== secSeq) return;
  let j = null; try { const res = await fetch(`https://data.sec.gov/submissions/CIK${pad10(cik)}.json`); if (res.ok) j = await res.json(); } catch { /* ağ */ }
  if (seq !== secSeq) return;
  const f = j && j.filings && j.filings.recent;
  const L = [];
  if (f) for (let i = 0; i < f.form.length && L.length < 40; i++) L.push([f.form[i], f.filingDate[i], f.accessionNumber[i], f.primaryDocument[i], f.items ? f.items[i] : '']);
  box.hidden = false;
  const row = x => `<li><a href="https://www.sec.gov/Archives/edgar/data/${cik}/${x[2].replace(/-/g, '')}/${encodeURIComponent(x[3] || '')}" target="_blank" rel="noopener"><time>${esc(trDate(x[1]))}</time><span class="kp-cs"><b>${esc(x[0])}</b></span><span class="kp-tx"><b>${esc(SEC_FORM[x[0]] || 'SEC bildirimi')}</b>${x[0].startsWith('8-K') && x[4] ? `<small>Madde ${esc(x[4])}</small>` : ''}</span></a></li>`;
  box.innerHTML = `<h4>SEC bildirimleri</h4>` + (L.length
    ? `<ul class="kp-ul">${L.slice(0, 10).map(row).join('')}</ul>${L.length > 10 ? `<ul class="kp-ul" hidden>${L.slice(10).map(row).join('')}</ul><button class="btn ghost-d small kp-smore" type="button">Daha fazla göster</button>` : ''}`
    : '<p class="note">SEC bildirim listesine şu an ulaşılamadı.</p>') +
    `<p class="note">Kaynak: ABD Sermaye Piyasası Kurulu (SEC). <a href="https://www.sec.gov/edgar/browse/?CIK=${cik}" target="_blank" rel="noopener">Tüm bildirimler</a></p>`;
}
$('#dSec').addEventListener('click', e => { const b = e.target.closest('.kp-smore'); if (b) { $('#dSec ul[hidden]').hidden = false; b.remove(); } });
/* açılış eşleşmesi: Borsa İstanbul açılış seansında oluşan fiyatın bir önceki kapanışa göre farkı (15 dk gecikmeli veri) */
var ao = { sig: true, n: 10 };
function aoRows() {
  const b = mkt.bist, op = b && b.op; if (!op) return null;
  const R = [];
  for (const x of mkt.brows || []) {
    if (x.t !== 'H' || x.p == null || x.c == null || !op[x.s]) continue;
    const prev = x.p / (1 + x.c / 100); if (!(prev > 0)) continue;
    const g = (op[x.s] / prev - 1) * 100;
    R.push({ s: x.s, n: x.n, prev, o: op[x.s], g, p: x.p, c: x.c, fo: (x.p / op[x.s] - 1) * 100, tv: x.tv || 0 });
  }
  return R;
}
function aoRender() {
  const el = $('#aoBox'); if (!el) return;
  const all = aoRows();
  if (!all) { el.innerHTML = `<p class="note">${(mkt.brows || []).length ? 'Açılış verisi bir sonraki veri güncellemesiyle gelecek (Borsa İstanbul açıkken 10 dakikada bir).' : 'Yükleniyor…'}</p>`; return; }
  const R = ao.sig ? all.filter(r => r.tv >= 5e6) : all;
  const up = R.filter(r => r.g > 0.05).length, dn = R.filter(r => r.g < -0.05).length, eq = R.length - up - dn;
  const tav = R.filter(r => r.g >= 9.5), tab = R.filter(r => r.g <= -9.5);
  const avg = R.length ? R.reduce((a, r) => a + r.g, 0) / R.length : 0;
  const xi = (mkt.brows || []).find(x => x.s === 'XU100'), xo = mkt.bist.op && mkt.bist.op.XU100;
  const xg = xi && xo && xi.c != null ? (xo / (xi.p / (1 + xi.c / 100)) - 1) * 100 : null;
  const pc = v => `<span class="chg ${v >= 0 ? 'up' : 'down'}">${fmtPct(v)}</span>`;
  const t = mkt.bist.t ? new Date(mkt.bist.t) : null;
  const day = t ? t.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'long' }) : '';
  const tile = (l, v, sub, cls) => `<div class="ao-t${cls ? ' ' + cls : ''}"><small>${l}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const tbl = (L, h) => `<div class="ao-l"><h3>${h}</h3><table class="ao-tb"><thead><tr><th>Hisse</th><th>Önceki kapanış</th><th>Açılış</th><th>Açılış farkı</th><th>Şu an</th></tr></thead><tbody>${L.map(r => `<tr data-bs="${esc(r.s)}"><td><span class="ao-s">${bLogo(r.s)}<span><b>${esc(r.s)}</b><small>${esc(cleanCo(r.n))}</small></span></span></td><td>${fmtPx(r.prev)}</td><td>${fmtPx(r.o)}</td><td>${pc(r.g)}${r.g >= 9.5 ? ' <em class="ao-tag up">tavan</em>' : r.g <= -9.5 ? ' <em class="ao-tag down">taban</em>' : ''}</td><td>${fmtPx(r.p)} ${pc(r.c)}</td></tr>`).join('') || '<tr><td colspan="5" class="mute">Yok</td></tr>'}</tbody></table></div>`;
  const S = R.slice().sort((a, b) => b.g - a.g);
  el.innerHTML = `<p class="ao-d">${day ? `<b>${esc(day)}</b> açılış seansı · ` : ''}${R.length} hisse${ao.sig ? ' (işlem hacmi 5 mn ₺ üstü)' : ''}</p>
    <div class="ao-ts">${tile('BIST 100 açılışı', xg == null ? '—' : pc(xg), xo ? fmtPx(xo) : '')}${tile('Yükselişle açılan', up, `${R.length ? Math.round(up / R.length * 100) : 0}%`, 'up')}${tile('Düşüşle açılan', dn, `${R.length ? Math.round(dn / R.length * 100) : 0}%`, 'down')}${tile('Değişmeden açılan', eq)}${tile('Tavandan açılan', tav.length, tav.slice(0, 4).map(r => r.s).join(', '), 'up')}${tile('Tabandan açılan', tab.length, tab.slice(0, 4).map(r => r.s).join(', '), 'down')}${tile('Ortalama açılış farkı', pc(avg))}</div>
    <div class="ao-g">${tbl(S.slice(0, ao.n), 'En yüksek açılanlar')}${tbl(S.slice(-ao.n).reverse(), 'En düşük açılanlar')}</div>
    ${R.length > ao.n * 2 ? `<p class="ao-more"><button type="button" class="btn ghost-d small" data-aomore>${ao.n > 10 ? 'Daha az göster' : 'İlk 30’u göster'}</button></p>` : ''}`;
}
(function () {
  const sec = $('#acilis'); if (!sec) return;
  sec.addEventListener('click', e => {
    if (e.target.closest('[data-aomore]')) { ao.n = ao.n > 10 ? 10 : 30; aoRender(); return; }
    const tr = e.target.closest('tr[data-bs]'); if (tr) openBist(tr.dataset.bs);
  });
  $('#aoSig').addEventListener('change', e => { ao.sig = e.target.checked; aoRender(); });
  document.addEventListener('pvx:live', () => { if (sec.offsetHeight) aoRender(); });
  const iv = setInterval(() => { if (sec.offsetHeight > 0) { clearInterval(iv); try { bvStart(); } catch { /* yok */ } aoRender(); let c = 0; const t = setInterval(() => { aoRender(); if (++c > 12 || (mkt.bist && mkt.bist.op)) clearInterval(t); }, 2500); setInterval(() => { if (sec.offsetHeight) aoRender(); }, 60000); } }, 800);
})();
function caLoad() { return caP || (caP = fonGet('ca.json', 9e5).then(j => { caJ = j && Array.isArray(j.e) ? j : false; return caJ; })); }
const caTags = s => { const m = (s || '').toLocaleLowerCase('tr'), t = []; if (m.includes('bedelsiz')) t.push(['Bedelsiz', 'up']); if (m.includes('bedelli')) t.push(['Bedelli', '']); if (m.includes('tahsisli')) t.push(['Tahsisli', '']); if (m.includes('azaltım')) t.push(['Azaltım', 'down']); if (m.includes('halka arz')) t.push(['Halka arz', '']); return t; };
function caRender() {
  const ga = dv.t === 'ga';
  gaBarsRender();
  $('#dvHead').innerHTML = `<tr><th>Tarih</th><th>Hisse</th><th>${ga ? 'Bildirim' : 'Bildirim ve tür'}</th><th class="num">Fiyat</th><th class="num">KAP</th></tr>`;
  if (caJ === null) { $('#dvBody').innerHTML = '<tr><td colspan="5" class="note">Bildirimler yükleniyor…</td></tr>'; caLoad().then(() => { if (dv.t === 'sa' || dv.t === 'ga') dvRender(); }); $('#dvMore').hidden = true; $('#dvCnt').textContent = ''; return; }
  if (!caJ) { $('#dvBody').innerHTML = '<tr><td colspan="5" class="note">Bildirim listesi henüz hazır değil; KAP’tan yarım saatte bir alınıyor.</td></tr>'; $('#dvMore').hidden = true; $('#dvCnt').textContent = ''; return; }
  const q = dv.q.toLocaleUpperCase('tr').trim();
  const L = caJ.e.filter(r => r[3] === dv.t && (!q || r[2].includes(q) || String(r[6]).toLocaleUpperCase('tr').includes(q) || String(r[5]).toLocaleUpperCase('tr').includes(q)));
  const day = s => new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  $('#dvBody').innerHTML = L.slice(0, dv.n).map(r => {
    const x = mkt.brows && mkt.brows.find(b => b.s === r[2]), tg = ga ? (/elden çıkar|satış/i.test(r[4] + ' ' + r[5]) ? [['Satış', 'down']] : [['Alım', 'up']]) : caTags(r[5] || r[4]);
    return `<tr data-s="${esc(r[2])}" data-m="bist" tabindex="0"><td class="ca-d">${esc(day(r[1]))}<small>${esc(r[1].slice(11))}</small></td>
      <td><span class="asset">${x ? rowLogo(x) : ''}<span><b>${esc(r[2])}</b><small>${esc(cleanCo(r[6]))}</small></span></span></td>
      <td class="ca-s">${tg.map(([t, c]) => `<span class="ca-tag ${c}">${t}</span>`).join('')}<span>${esc(r[5] || r[4])}</span>${r[5] && r[4] && !ga ? `<small>${esc(r[4])}</small>` : ''}</td>
      <td class="num">${x && x.p != null ? `${fmtPx(x.p)}<br><span class="chg ${x.c >= 0 ? 'up' : 'down'}">${fmtPct(x.c)}</span>` : '<span class="mute">—</span>'}</td>
      <td class="num"><a href="https://www.kap.org.tr/tr/Bildirim/${encodeURIComponent(r[0])}" target="_blank" rel="noopener" class="ca-k">Bildirim ↗</a></td></tr>`;
  }).join('') || `<tr><td colspan="5" class="note">${q ? 'Eşleşen bildirim yok.' : 'Son bir yılda bildirim yok.'}</td></tr>`;
  $('#dvMore').hidden = L.length <= dv.n;
  const n30 = L.filter(r => r[1] >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).length;
  $('#dvCnt').textContent = `${L.length.toLocaleString('tr-TR')} bildirim (son bir yıl) · son 30 günde ${n30}`;
  $('#dvNote').textContent = ga ? 'Şirketlerin kendi paylarını borsadan geri alımı (Alım) ve daha önce geri aldığı payları satması (Satış) hakkındaki KAP bildirimleri. Lot ve fiyat bildirim metnindedir; satıra tıklayınca hisse sayfası, “Bildirim” bağlantısıyla KAP’taki asıl metin açılır.'
    : 'Bedelsiz (iç kaynaklardan), bedelli (yeni pay satışı), tahsisli artırımlar ve sermaye azaltımlarına ilişkin KAP bildirimleri: yönetim kurulu kararı, SPK başvurusu, onay ve hak kullanım duyuruları ayrı bildirimler olarak listelenir. Oran ve tarihler bildirim metnindedir; KAP’taki asıl metinden teyit edin.';
}
function dvRender() {
  if (!dv) return;
  $('#dvCalM').hidden = dv.t !== 'k'; if (dv.t !== 'ga') { const gb = $('#gaBars'); if (gb) gb.hidden = true; }
  if (dv.t === 'sa' || dv.t === 'ga') {
    $('#dvMin').hidden = true; $('.dv-table').classList.add('dv-stk'); $('.dv-table').classList.remove('dv-cal');
    $$('#dvTabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === dv.t));
    caRender(); return;
  }
  if (dv.t === 'k') {
    $('#dvMin').hidden = true; $('.dv-table').classList.add('dv-stk', 'dv-cal');
    $$('#dvTabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === 'k'));
    $$('#dvCalM button').forEach(b => b.classList.toggle('on', b.dataset.m === (dv.km || 'b')));
    dvCalRender(); return;
  }
  $('.dv-table').classList.remove('dv-cal');
  const kind = dv.t === 'f' ? 'fon' : dv.t === 'e' ? 'etf' : 'stock', cols = DV_COLS[kind];
  if (!cols.some(c => c[0] === dv.sort)) { dv.sort = kind === 'fon' ? 'v' : dv.min === 'up' ? 'ex' : 'dy'; dv.dir = dv.min === 'up' && kind !== 'fon' ? 1 : -1; }
  $('#dvHead').innerHTML = `<tr>${cols.map(([k, l, n, h]) => `<th data-s="${k}" class="${n ? 'num ' : ''}${h ? 'dv-h ' : ''}${dv.sort === k ? 'on' : ''}" data-dir="${dv.sort === k ? (dv.dir > 0 ? '▲' : '▼') : ''}">${l}</th>`).join('')}</tr>`;
  $('#dvMin').hidden = kind === 'fon';
  $('.dv-table').classList.toggle('dv-stk', kind !== 'fon');
  const usOk = !!(mkt.fund && mkt.rows.length), bOk = !!(mkt.bfund && mkt.brows.length);
  const ready = kind === 'fon' ? !!(tf && tf.j) : dv.t === 'b' ? bOk : dv.t === 'u' ? usOk : usOk || bOk;
  let L = dvRows();
  const k = dv.sort, d = dv.dir;
  L.sort((a, b) => { const x = a[k], y = b[k]; if (x == null || x === '') return y == null || y === '' ? 0 : 1; if (y == null || y === '') return -1; return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'tr')) * d; });
  $('#dvCnt').textContent = ready ? `${L.length.toLocaleString('tr-TR')} ${kind === 'fon' ? 'temettü fonu' : dv.min === 'up' ? (kind === 'etf' ? 'fon' : 'hisse') + ', temettüsü yaklaşan' : kind === 'etf' ? 'temettü dağıtan fon' : 'temettü veren hisse'}` : '';
  const show = L.slice(0, dv.n);
  const pc = v => v == null ? '<span class="mute">—</span>' : `<span class="${v >= 0 ? 'up-t' : 'down-t'}">${fmtPct(v)}</span>`;
  $('#dvBody').innerHTML = !ready ? `<tr><td colspan="${cols.length}" class="note">Veriler yükleniyor…</td></tr>` : show.map(o => {
    if (kind === 'fon') return `<tr data-f="${esc(o.s)}" tabindex="0"><td><span class="tf-cw">${favStar('t:' + o.s)}<span class="tf-code">${esc(o.s)}</span></span></td><td class="tf-n">${esc(o.n)}${o.serb ? ' <em class="tf-sb">Serbest</em>' : ''}${o.kat ? ' <em class="tf-kt">Katılım</em>' : ''}</td><td class="tf-k dv-h">${esc(o.kur)}</td><td class="num tf-v dv-h">${o.v == null ? '<span class="mute">—</span>' : '₺' + fmtBig(o.v)}</td><td class="num dv-h">${pc(o.r1)}</td><td class="num dv-h">${pc(o.ry)}</td><td class="num">${pc(o.r12)}</td><td class="num dv-h">${o.fee == null ? '<span class="mute">—</span>' : '%' + F[2].format(o.fee)}</td><td class="num"><span class="tf-tax ${o.tax === '%0' ? 'z' : ''}">${o.tax}</span></td></tr>`;
    const x = o.x;
    const name = `<td><span class="asset">${rowLogo(x)}<span><b>${esc(o.s)}</b><small>${esc(o.n)}</small></span></span></td>`;
    const dyc = `<td class="num">${!o.dy ? '<span class="mute">—</span>' : `<b class="dv-y">%${F[2].format(o.dy)}</b>`}</td>`;
    const money = v => v == null ? '<span class="mute">—</span>' : `${dvAmt(v)} ${curOf(x)}`;
    const exc = `<td class="num dv-d">${o.ex == null ? '<span class="mute">—</span>' : `<span class="dv-dl">${dvDay(o.ex)}</span><span class="dv-ds">${dvDay(o.ex, 1)}</span><small class="${o.up ? 'dv-nx' : 'dv-ls'}">${o.up ? 'sıradaki' : 'son temettü'}</small>`}</td>`;
    return `<tr data-s="${esc(o.s)}" data-m="${x.m}" tabindex="0">${name}${kind === 'etf' ? `<td class="tf-k dv-h">${esc(o.sec)}</td>` : ''}<td class="num dv-h">${fmtPx(o.p)} ${curOf(x)}</td>${dyc}<td class="num"><b>${money(o.amt)}</b></td>${exc}<td class="num dv-h">${o.pay == null ? '<span class="mute">—</span>' : dvDay(o.pay)}</td>${kind === 'stock' ? `<td class="num dv-h">${money(o.dps)}</td>` : ''}<td class="num dv-h">${pc(o.r1y)}</td></tr>`;
  }).join('') || `<tr><td colspan="${cols.length}" class="note">Bu süzgeçlere uyan kayıt yok.</td></tr>`;
  $('#dvMore').hidden = !ready || L.length <= dv.n;
  $('#dvNote').textContent = kind === 'fon'
    ? 'Temettü fonları: KAP’ta “temettü” kategorisindeki ya da adında “temettü” veya “kâr payı ödeyen” geçen herkese açık yatırım fonları. Büyüklük ve getiriler son aylık rapora (ay sonu) göredir. Stopaj bireysel yatırımcı içindir: hisse senedi yoğun fonlarda %0, diğerlerinde %17,5.'
    : 'Verim: son 12 ayda dağıtılan temettünün güncel fiyata oranı. Hisse başı: sıradaki temettü açıklandıysa onun, açıklanmadıysa son ödenen temettünün hisse başına tutarı (stopaj öncesi). Hak kullanım: bu tarihten önce hisseyi alan temettüyü alır. Yıllık hisse başı: son mali yılda dağıtılan toplam. Kaynak: TradingView (gecikmeli); kesin tutar ve tarih için şirketin KAP açıklamasına bakın. Geçmiş temettü gelecekte de ödeneceği anlamına gelmez; yatırım tavsiyesi değildir.';
  $$('#dvTabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === dv.t));
}
function dvInit() {
  if (dv && dv.started) return;
  if (!dv) dv = { t: 'b', q: '', min: '0', sort: 'dy', dir: -1, n: DV_PAGE };
  dv.started = true;
  const a = document.body.dataset.area; dv.t = a === 'us' ? 'u' : a === 'etf' ? 'e' : 'b'; dv.km = a === 'us' ? 'u' : 'b';
  bvStart();
  usReady.then(() => { loadLive().then(dvRender); loadFund('us').then(dvRender); });
  loadBist().then(dvRender); loadFund('bist').then(dvRender);
  tfInit().then(dvRender);
  dvRender();
}
$('#dvTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (!dv || !dv.started) dvInit(); dv.t = b.dataset.t; dv.n = DV_PAGE; dv.sort = ''; if (dv.t === 'f') tfInit().then(dvRender); dvRender(); });
$('#dvQ').addEventListener('input', e => { dv.q = e.target.value; dv.n = DV_PAGE; dvRender(); });
$('#dvMin').addEventListener('change', e => { const w = (dv.min === 'up') !== (e.target.value === 'up'); dv.min = e.target.value; dv.n = DV_PAGE; if (w) dv.sort = ''; dvRender(); });
$('#dvMore').addEventListener('click', () => { dv.n += DV_PAGE * 2; dvRender(); });
$('#dvCalM').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; dv.km = b.dataset.m; dv.n = DV_PAGE; dvRender(); });
$('#dvHead').addEventListener('click', e => { const th = e.target.closest('th[data-s]'); if (!th || dv.t === 'k' || dv.t === 'sa' || dv.t === 'ga') return; if (dv.sort === th.dataset.s) dv.dir = -dv.dir; else { dv.sort = th.dataset.s; dv.dir = th.classList.contains('num') ? -1 : 1; } dvRender(); });
function dvOpen(tr) {
  if (tr.dataset.f) return openFund(tr.dataset.f);
  if (tr.dataset.m === 'bist') openBist(tr.dataset.s); else openSym(tr.dataset.s);
}
$('#dvBody').addEventListener('click', e => { if (e.target.closest('a')) return; const tr = e.target.closest('tr[data-s],tr[data-f]'); if (tr) dvOpen(tr); });
$('#dvBody').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-s],tr[data-f]'); if (tr) dvOpen(tr); } });
document.addEventListener('pvx:live', () => { if (dv && dv.started && dv.t !== 'b') dvRender(); });
document.addEventListener('pvx:bist', () => { if (dv && dv.started && (dv.t === 'b' || dv.t === 'e')) dvRender(); });
{ const el = $('#temettu'); if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); dvInit(); } }, { rootMargin: '600px' }); io.observe(el); } else dvInit(); }
// menüdeki "Temettü": kripto alanındaysa Borsa İstanbul'a geçer, sekmeyi alana göre seçer, bölüme gider
document.addEventListener('click', e => {
  const l = e.target.closest('a[href="#temettu"]'); if (!l) return;
  e.preventDefault();
  if (document.body.dataset.area === 'kripto') setArea('bist');
  const t = $('#temettu');
  dvInit(); if (l.dataset.dt) { dv.t = l.dataset.dt; dv.sort = ''; dv.n = DV_PAGE; dvRender(); }
  setTimeout(() => t.scrollIntoView({ block: 'start' }), 60);
  let y0 = null;
  for (const ms of [900, 1700, 2600]) setTimeout(() => { const y = t.getBoundingClientRect().top; if (y0 === null) y0 = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0; if (Math.abs(y - y0) > 40) t.scrollIntoView({ block: 'start', behavior: 'instant' }); }, ms);
}, true);

/* ======================= hafif 3D eğilme ve tık sesi ======================= */
{
  const TILT = '.quote,.ct-card,.mv-card,.fp-mini,.fs-chip,.dash-card';
  const fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (fine) {
    let cur = null, raf = 0, ev = null;
    const reset = el => { el.classList.remove('tilting'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); };
    document.addEventListener('pointermove', e => {
      const el = e.target.closest && e.target.closest(TILT);
      if (cur && cur !== el) { reset(cur); cur = null; }
      if (!el) return;
      if (!el.classList.contains('tilt')) el.classList.add('tilt');
      cur = el; ev = e;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0; if (!cur || !ev) return;
        const b = cur.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width - 0.5, y = (ev.clientY - b.top) / b.height - 0.5;
        const k = Math.max(1.5, Math.min(5, 900 / Math.max(b.width, 160)));
        cur.style.setProperty('--rx', (-y * k).toFixed(2) + 'deg'); cur.style.setProperty('--ry', (x * k).toFixed(2) + 'deg');
        cur.classList.add('tilting');
      });
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (cur) { reset(cur); cur = null; } });
    window.addEventListener('blur', () => { if (cur) { reset(cur); cur = null; } });
  }
}
/* ======================= gece / gündüz modu ======================= */
{
  const row = $('.tape-row');
  const setTheme = t => {
    const h = document.documentElement;
    h.classList.add('thm-anim'); h.dataset.theme = t; setTimeout(() => h.classList.remove('thm-anim'), 400);
    try { localStorage.setItem('pvx-theme', t); } catch (_) {}
    const m = $('#thmColor'); if (m) m.content = t === 'dark' ? '#0a1120' : '#ffffff';
    // TradingView pencereleri temayı yalnızca kurulurken alır: varsa sayfa kendini yeniler
    if (document.querySelector('iframe[src*="tradingview"], .tradingview-widget-container iframe')) setTimeout(() => location.reload(), 350);
    document.dispatchEvent(new CustomEvent('pvx:theme'));
  };
  if (row) {
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'thmBtn'; b.className = 'thm-btn';
    const lbl = () => { const d = THM() === 'dark'; b.title = d ? 'Gündüz moduna geç' : 'Gece moduna geç'; b.setAttribute('aria-label', b.title); };
    b.innerHTML = '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg><svg class="moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1z"/></svg>';
    lbl();
    b.addEventListener('click', () => { setTheme(THM() === 'dark' ? 'light' : 'dark'); lbl(); });
    const snd = $('#sndBtn'); if (snd) row.insertBefore(b, snd); else row.appendChild(b);
  }
}

/* ======================= FONLARIN HİSSE TERCİHLERİ (KAP aylık portföy raporları; fp/hs/_top.json) ======================= */
var fh = { j: null, t: 'n', q: '', lim: 25, started: false };
const FH_SORT = { n: r => r[1] * 1e13 + r[2] / 1e3, b: r => r[9] || 0, s: r => -(r[9] || 0), y: r => r[6] * 1e13 + r[2] / 1e3, v: r => r[2] };
function fhRender() {
  const body = $('#fhBody'); if (!body) return;
  if (!fh.j) { body.innerHTML = `<tr><td colspan="7" class="note">${fh.j === false ? 'Fon portföy özeti henüz hazır değil; fon verisi yarım saatte bir güncellenir.' : 'Veriler yükleniyor…'}</td></tr>`; return; }
  const q = fh.q.trim().toLocaleUpperCase('tr'), nm = s => { const b = mkt.bist && mkt.bist.n && mkt.bist.n[s]; return b ? cleanCo(b[0]) : ''; };
  let L = fh.j.h.filter(r => r[1] > 0 || fh.t === 's');
  if (fh.t === 'b') L = L.filter(r => (r[9] || 0) > 0);
  if (fh.t === 's') L = L.filter(r => (r[9] || 0) < 0);
  if (fh.t === 'y') L = L.filter(r => r[6] > 0);
  if (q) L = L.filter(r => r[0].includes(q) || nm(r[0]).toLocaleUpperCase('tr').includes(q));
  const f = FH_SORT[fh.t]; L = L.slice().sort((a, b) => f(b) - f(a));
  const net = r => r[9] == null ? '<span class="mute">—</span>' : `<span class="chg ${r[9] > 0 ? 'up' : r[9] < 0 ? 'down' : ''}">${r[9] > 0 ? '▲ ' : r[9] < 0 ? '▼ ' : ''}${tl(Math.abs(r[9]))}</span>`;
  body.innerHTML = L.slice(0, fh.lim).map((r, i) => {
    const x = mkt.brows && mkt.brows.find(b => b.s === r[0]);
    return `<tr data-s="${esc(r[0])}" tabindex="0"><td class="num hide-m mute">${i + 1}</td><td><span class="fh-s">${x ? rowLogo(x) : ''}<span><b>${esc(r[0])}</b><small>${esc(nm(r[0]))}</small></span></span></td>
      <td class="num"><b class="fh-n">${r[1]}</b> <small class="mute">fon</small></td><td class="num">${tl(r[2])}</td>
      <td class="num"><span class="up-t">${r[4]}</span> / <span class="down-t">${r[5]}</span></td><td class="num">${r[6] ? `<span class="fpos-new">${r[6]} yeni</span>` : '0'} / ${r[7] ? `<span class="down-t">${r[7]} çıktı</span>` : '0'}</td><td class="num">${net(r)}</td></tr>`;
  }).join('') || '<tr><td colspan="7" class="note">Eşleşen hisse yok.</td></tr>';
  $('#fhMore').hidden = L.length <= fh.lim;
  const a1 = fh.j.ay ? ayAd(fh.j.ay) : '', a0 = fh.j.ay0 ? ayAd(fh.j.ay0) : '';
  $('#fhCnt').textContent = `${fmtNum(L.length)} hisse · ${fmtNum(fh.j.nf)} fonun ${a0 ? a0 + ' ve ' : ''}${a1} sonu raporu`;
  $('#fhNote').textContent = 'Fonların ay sonu pozisyonlarıdır; her fonun en son raporu (son iki ay) kullanılır. Artıran/azaltan ve net alım-satım bir önceki aya göre lot değişiminden hesaplanır; TL karşılığı fonların bildirdiği ay sonu değer üzerinden tahminidir. Yalnızca raporları okunabilen yatırım fonları sayılır; emeklilik fonları dahil değildir.';
}
function fhStart() {
  if (fh.started) return; fh.started = true;
  fonGet('fp/hs/_top.json', 36e5).then(j => { fh.j = j && Array.isArray(j.h) ? j : false; fhRender(); });
  if (!mkt.bist) loadBist().then(fhRender);
}
$('#fhTabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; fh.t = b.dataset.t; fh.lim = 25; $$('#fhTabs button').forEach(x => x.classList.toggle('on', x === b)); fhRender(); });
$('#fhQ').addEventListener('input', e => { fh.q = e.target.value; fh.lim = 25; fhRender(); });
$('#fhMore').addEventListener('click', () => { fh.lim += 50; fhRender(); });
{
  const go = tr => { const s = tr.dataset.s; if (mkt.brows && mkt.brows.find(r => r.s === s)) openBist(s); else loadBist().then(() => openBist(s)); };
  $('#fhBody').addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr) go(tr); });
  $('#fhBody').addEventListener('keydown', e => { const tr = e.target.closest('tr[data-s]'); if (tr && e.key === 'Enter') go(tr); });
  new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); fhStart(); } }, { rootMargin: '600px 0px' }).observe($('#fon-hisse'));
}
}



/* bağış penceresi */
document.addEventListener('click', e => {
  const M = document.getElementById('donM'); if (!M) return;
  if (e.target.closest('[data-don]')) { e.preventDefault(); M.hidden = false; return; }
  if (e.target.closest('[data-donx]') || e.target === M) { M.hidden = true; return; }
  const c = e.target.closest('[data-cp]');
  if (c && M.contains(c)) { const t = c.dataset.cp, done = () => { const o = c.textContent; c.textContent = 'Kopyalandı ✓'; setTimeout(() => { c.textContent = o; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done).catch(() => {}); else { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); try { document.execCommand('copy'); done(); } catch (_) {} x.remove(); } }
});
document.addEventListener('keydown', e => { const M = document.getElementById('donM'); if (e.key === 'Escape' && M && !M.hidden) M.hidden = true; });
if (location.hash === '#destek') setTimeout(() => { const M = document.getElementById('donM'); if (M) M.hidden = false; }, 800);

/* grafik büyütme: telefonda (ve masaüstünde) grafiği tam ekran aç */
(() => {
  const IDS = ['tvChart', 'tvDet', 'eChart', 'bChart', 'bcmpChart', 'cmpChart'];
  const ICO_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICO_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  let cur = null;
  const off = () => {
    if (!cur) return; const w = cur; cur = null;
    w.classList.remove('fs-on'); document.documentElement.classList.remove('fs-lock');
    const b = w.querySelector('.fs-btn'); b.innerHTML = ICO_ON; b.setAttribute('aria-label', 'Grafiği büyüt');
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* yok */ }
    try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch { /* yok */ }
    setTimeout(() => dispatchEvent(new Event('resize')), 60);
  };
  const on = w => {
    if (cur) off(); cur = w;
    w.classList.add('fs-on'); document.documentElement.classList.add('fs-lock');
    const b = w.querySelector('.fs-btn'); b.innerHTML = ICO_OFF; b.setAttribute('aria-label', 'Büyütmeyi kapat');
    const rq = w.requestFullscreen || w.webkitRequestFullscreen;
    if (rq) { try { Promise.resolve(rq.call(w)).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch { /* yok */ } }).catch(() => {}); } catch { /* yok */ } }
    setTimeout(() => dispatchEvent(new Event('resize')), 60);
  };
  for (const id of IDS) {
    const el = document.getElementById(id); if (!el || el.parentElement.classList.contains('fs-wrap')) continue;
    const w = document.createElement('div'); w.className = 'fs-wrap';
    el.parentElement.insertBefore(w, el); w.appendChild(el);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fs-btn'; b.innerHTML = ICO_ON; b.setAttribute('aria-label', 'Grafiği büyüt'); b.title = 'Büyüt';
    b.addEventListener('click', e => { e.stopPropagation(); cur === w ? off() : on(w); });
    w.appendChild(b);
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) off(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && cur && cur.classList.contains('fs-on')) { /* tarayıcıdan çıkıldı */ off(); } });
})();
