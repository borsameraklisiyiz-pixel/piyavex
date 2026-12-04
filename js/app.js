/* PIYAVEX Global Markets — canlı veri uygulaması
   Kaynaklar: Binance (kripto, WebSocket, anahtarsız) · TradingView (widget) · Finnhub (isteğe bağlı, Nasdaq) */
{
'use strict';

/* ---------- yardımcılar ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (d) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const F = { 0: nf(0), 2: nf(2), 4: nf(4), 6: nf(6) };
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
async function binance(path) {
  for (const h of REST) {
    try { const r = await fetch(h + path); if (r.ok) return await r.json(); } catch { /* sonraki sunucu */ }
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
nav.addEventListener('click', e => { if (e.target.closest('a')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); } });
const navObs = new IntersectionObserver(es => {
  es.forEach(en => {
    if (en.isIntersecting) $$('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id));
  });
}, { rootMargin: '-45% 0px -50% 0px' });
$$('main > section').forEach(s => navObs.observe(s));

/* ---------- TradingView widget ---------- */
function tv(id, file, cfg) {
  const box = document.getElementById(id);
  if (!box) return;
  box.innerHTML = '';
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
  s.textContent = JSON.stringify(Object.assign({ locale: 'tr', colorTheme: 'light' }, cfg));
  c.appendChild(s);
  box.appendChild(c);
}
const TAPE = [
  ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['BINANCE:BTCUSDT', 'Bitcoin'], ['NASDAQ:NVDA', 'NVIDIA'], ['NASDAQ:AAPL', 'Apple'],
  ['NASDAQ:MSFT', 'Microsoft'], ['NASDAQ:TSLA', 'Tesla'], ['BINANCE:ETHUSDT', 'Ethereum'], ['FOREXCOM:SPXUSD', 'S&P 500'],
  ['FX_IDC:USDTRY', 'USD/TRY'], ['TVC:GOLD', 'Altın'], ['BIST:XU100', 'BIST 100']
];
tv('tvTape', 'ticker-tape', { symbols: TAPE.map(([proName, title]) => ({ proName, title })), showSymbolLogo: true, isTransparent: true, displayMode: 'adaptive' });
tv('tvNdx', 'single-quote', { symbol: 'FOREXCOM:NSXUSD', width: '100%', isTransparent: true });
const chart = sym => tv('tvChart', 'advanced-chart', {
  autosize: true, symbol: sym, interval: '60', timezone: 'Europe/Istanbul', theme: 'light', style: '1',
  allow_symbol_change: true, calendar: false, hide_volume: false, support_host: 'https://www.tradingview.com'
});
chart('BINANCE:BTCUSDT');
$('#chartTabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#chartTabs button').forEach(x => x.classList.toggle('on', x === b));
  chart(b.dataset.s);
});
tv('tvHeat', 'stock-heatmap', { dataSource: 'NASDAQ100', blockSize: 'market_cap_basic', blockColor: 'change', grouping: 'sector', hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, width: '100%', height: '100%' });
tv('tvHot', 'hotlists', { exchange: 'US', showChart: true, width: '100%', height: '100%', isTransparent: false, plotLineColorGrowing: '#0f8a5f', plotLineColorFalling: '#c8243f', gridLineColor: 'rgba(110,13,37,0.06)', scaleFontColor: '#6f5960', belowLineFillColorGrowing: 'rgba(15,138,95,0.12)', belowLineFillColorFalling: 'rgba(200,36,63,0.12)', symbolActiveColor: 'rgba(110,13,37,0.08)' });
tv('tvNewsCrypto', 'timeline', { feedMode: 'market', market: 'crypto', isTransparent: true, displayMode: 'regular', width: '100%', height: '100%' });
tv('tvNewsStock', 'timeline', { feedMode: 'market', market: 'stock', isTransparent: true, displayMode: 'regular', width: '100%', height: '100%' });

/* ---------- canlı kripto fiyatları ---------- */
const COINS = [
  ['BTC', 'Bitcoin', '#f2931a'], ['ETH', 'Ethereum', '#5b6dd8'], ['SOL', 'Solana', '#14a37f'], ['BNB', 'BNB', '#d9a400'],
  ['XRP', 'XRP', '#23292f'], ['DOGE', 'Dogecoin', '#b89a35'], ['ADA', 'Cardano', '#0033ad'], ['AVAX', 'Avalanche', '#e84142'],
  ['LINK', 'Chainlink', '#2a5ada'], ['LTC', 'Litecoin', '#345d9d']
];
const prices = {};      // 'BTC' -> {p, c, h, l, q}
let usdtry = null;
const status = $('#status');
const setStatus = s => {
  status.className = 'status ' + (s === 'live' ? 'live' : s === 'err' ? 'err' : '');
  $('span', status).textContent = s === 'live' ? 'Canlı' : s === 'err' ? 'Yeniden bağlanıyor' : 'Bağlanıyor';
};

$('#cryptoRows').innerHTML = COINS.map(([s, n, col]) => `
  <tr data-s="${s}" tabindex="0">
    <td><span class="asset"><i style="background:${col}">${s.slice(0, 3)}</i><span>${n}<small>${s}</small></span></span></td>
    <td class="num" data-f="p">—</td><td class="num" data-f="c">—</td><td class="num hide-s" data-f="q">—</td>
  </tr>`).join('');
const pickRow = tr => {
  if (!tr) return;
  const v = tr.dataset.s.toLowerCase() + 'usdt';
  const sel = $('#flowSym');
  if ([...sel.options].some(o => o.value === v)) { sel.value = v; sel.dispatchEvent(new Event('change')); }
  location.hash = 'alim-satim';
};
$('#cryptoRows').addEventListener('click', e => pickRow(e.target.closest('tr')));
$('#cryptoRows').addEventListener('keydown', e => { if (e.key === 'Enter') pickRow(e.target.closest('tr')); });

function onTicker(d) {
  if (d.s === 'USDTTRY') { usdtry = +d.c; renderHeroCard(); renderPortfolio(); return; }
  const s = d.s.replace(/USDT$/, '');
  const prev = prices[s] && prices[s].p;
  prices[s] = { p: +d.c, c: +d.P, h: +d.h, l: +d.l, q: +d.q };
  const tr = $(`#cryptoRows tr[data-s="${s}"]`);
  if (tr) {
    const pc = $('[data-f=p]', tr);
    pc.textContent = fmtPx(+d.c);
    if (prev && prev !== +d.c) { pc.classList.remove('flash-up', 'flash-down'); void pc.offsetWidth; pc.classList.add(+d.c > prev ? 'flash-up' : 'flash-down'); }
    const cc = $('[data-f=c]', tr);
    cc.textContent = fmtPct(+d.P);
    cc.className = 'num ' + (+d.P >= 0 ? 'up-t' : 'down-t');
    $('[data-f=q]', tr).textContent = fmtBig(+d.q);
  }
  if (s === 'BTC') { renderHeroCard(prev); hero.live(+d.c); }
  schedulePortfolio();
}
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
  document.title = `$${fmtPx(b.p)} BTC · PIYAVEX`;
}
setTimeout(() => { if (!prices.BTC) { $('#blocked').hidden = false; setStatus('err'); $('span', status).textContent = 'Veri yok'; } }, 9000);
liveSocket([...COINS.map(c => c[0].toLowerCase() + 'usdt@ticker'), 'usdttry@ticker'], m => m.data && onTicker(m.data), setStatus);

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
            if (rnd() < L.win) out += `<rect x="${wx}" y="${wy}" width="5" height="6" fill="${rnd() < 0.5 ? '#f4b9c6' : '#ffe9b0'}" opacity="${0.35 + rnd() * 0.5}"/>`;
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
      out += `<text x="${lx + 12}" y="${ly - 12}" fill="#fff" font-size="15" font-weight="700" font-family="Inter,sans-serif" style="paint-order:stroke;stroke:#4a0717;stroke-width:4px">$${esc(fmtPx(pts[pts.length - 1][1]))}</text>`;
      out += `<text x="${x0}" y="${top - 14}" fill="#f4b9c6" font-size="13" font-family="Inter,sans-serif">Bitcoin · son 12 saat, canlı</text>`;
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
  .catch(() => {});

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
  flow.sock = liveSocket([flow.sym + '@aggTrade', flow.sym + '@depth20@100ms'], m => {
    if (!m.data) return;
    if (m.stream.endsWith('aggTrade')) onTrade(m.data); else onDepth(m.data);
  });
}
function onTrade(d) {
  const t = { t: d.T, p: +d.p, q: +d.q, buy: !d.m };
  t.usd = t.p * t.q;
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
const us = { rows: [], last: null, buy: 0, sell: 0 };
function renderUSFlow() {
  const box = $('#usFlow');
  if (!fhKey) {
    box.innerHTML = `<div class="us-cta"><svg viewBox="0 0 110 80" aria-hidden="true"><rect x="4" y="10" width="102" height="62" rx="10" fill="#fbe7ec"/><g fill="#6e0d25">${[12, 26, 40, 54, 68, 82].map((x, i) => `<rect x="${x + 4}" y="${50 - [8, 18, 12, 28, 22, 36][i]}" width="9" height="${[8, 18, 12, 28, 22, 36][i] + 10}" rx="2" opacity="${0.45 + i * 0.1}"/>`).join('')}</g></svg>
      <div><p>Hisselerde her işlemi saniyesinde görmek için ücretsiz bir Finnhub anahtarı ekleyin. ABD borsaları alıcı/satıcı kimliği paylaşmaz; yönü fiyat hareketinden (tik kuralı) tahmin ederiz.</p><button class="btn small" id="openKey">Anahtar ekle</button></div></div>`;
    $('#openKey').onclick = () => { const s = $('#settings'); s.open = true; s.scrollIntoView({ behavior: 'smooth' }); $('#fhKey').focus(); };
    return;
  }
  const tot = us.buy + us.sell, bp = tot ? us.buy / tot * 100 : 50;
  box.innerHTML = `<div class="pr-meter"><i style="width:${bp}%;background:var(--up)"></i><i style="width:${100 - bp}%;background:var(--down)"></i></div>
    <p class="note">Tahmini alım $${esc(fmtBig(us.buy))} · tahmini satım $${esc(fmtBig(us.sell))} (oturum açıldığından beri)</p>
    <div class="scroll"><table class="tr-table"><thead><tr><th>Saat</th><th>Yön</th><th class="r">Fiyat</th><th class="r">Adet</th><th class="r">Tutar ($)</th></tr></thead><tbody>
    ${us.rows.length ? us.rows.map(t => `<tr><td>${esc(hhmmss(t.t))}</td><td><span class="side ${t.buy ? 'b' : 's'}">${t.buy ? 'Alış' : 'Satış'}</span></td><td class="num">${esc(fmtPx(t.p))}</td><td class="num">${esc(fmtQty(t.v))}</td><td class="num">${esc(fmtBig(t.p * t.v))}</td></tr>`).join('') : '<tr><td colspan="5" class="note">İşlem bekleniyor. ABD seansı dışında akış durgun olabilir.</td></tr>'}
    </tbody></table></div>`;
}
function startUS() {
  if (usSock) { try { usSock.close(); } catch {} usSock = null; }
  Object.assign(us, { rows: [], last: null, buy: 0, sell: 0 });
  renderUSFlow();
  if (!fhKey) return;
  const sym = $('#usSym').value;
  usSock = new WebSocket('wss://ws.finnhub.io?token=' + encodeURIComponent(fhKey));
  usSock.onopen = () => usSock.send(JSON.stringify({ type: 'subscribe', symbol: sym }));
  usSock.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type !== 'trade' || !m.data) return;
    for (const t of m.data) {
      const buy = us.last == null ? true : t.p >= us.last;
      us.last = t.p;
      const r = { t: t.t, p: t.p, v: t.v, buy };
      buy ? us.buy += t.p * t.v : us.sell += t.p * t.v;
      us.rows.unshift(r);
      stockPx[t.s] = t.p;
    }
    us.rows = us.rows.slice(0, 15);
  };
}
setInterval(() => { if (fhKey) renderUSFlow(); }, 700);
$('#usSym').addEventListener('change', startUS);
$('#fhKey').value = fhKey ? '••••••••' : '';
$('#keyForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#fhKey').value.trim();
  if (!v || v.startsWith('•')) return;
  fhKey = v; store.set('pvx.fh', v);
  $('#fhKey').value = '••••••••';
  $('#keyMsg').textContent = 'Anahtar kaydedildi. Hisse fiyatları ve işlem bandı canlı.';
  startUS(); pollStocks(); loadNews();
});
$('#fhClear').addEventListener('click', () => {
  fhKey = ''; store.set('pvx.fh', ''); $('#fhKey').value = '';
  $('#keyMsg').textContent = 'Anahtar silindi.'; startUS();
});
startUS();

/* ---------- son dakika haberleri ---------- */
const newsArt = () => {
  const s = $('#newsArt');
  const bars = [60, 90, 70, 120, 100, 150, 130, 175];
  s.innerHTML = `<defs><linearGradient id="nb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8f1733"/><stop offset="1" stop-color="#3f0614"/></linearGradient>
    <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f6e9ec"/></linearGradient></defs>
    <rect width="600" height="340" fill="url(#nb)"/>
    <g opacity=".12" fill="#fff">${Array.from({ length: 14 }, (_, i) => `<rect x="${i * 44}" y="${250 - (i * 37 % 90)}" width="30" height="${90 + (i * 37 % 90)}"/>`).join('')}</g>
    <g transform="translate(118 46) rotate(-6)">
      <rect x="10" y="14" width="300" height="250" rx="6" fill="#2a030d" opacity=".45"/>
      <rect width="300" height="250" rx="6" fill="url(#pg)"/>
      <rect x="0" y="210" width="300" height="40" fill="#f1dde2"/>
      <text x="20" y="40" font-family="Archivo,sans-serif" font-weight="800" font-size="28" fill="#6e0d25">PIYAVEX</text>
      <text x="22" y="58" font-family="Inter,sans-serif" font-size="11" fill="#6f5960">Global Markets · Son dakika</text>
      <rect x="20" y="70" width="260" height="2" fill="#6e0d25"/>
      ${bars.map((h, i) => `<line x1="${36 + i * 16}" y1="${190 - h * 0.62 - 8}" x2="${36 + i * 16}" y2="${190 - h * 0.35 + 6}" stroke="#6f5960"/><rect x="${31 + i * 16}" y="${190 - h * 0.62}" width="10" height="${h * 0.27}" fill="${i % 3 === 2 ? '#c8243f' : '#0f8a5f'}"/>`).join('')}
      ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="168" y="${86 + i * 18}" width="${[112, 96, 104, 80, 108, 70][i]}" height="7" rx="3" fill="#d9c4ca"/>`).join('')}
      <rect x="20" y="222" width="150" height="8" rx="4" fill="#6e0d25" opacity=".5"/>
    </g>
    <g transform="translate(450 214)"><circle r="52" fill="#e2761b"/><path d="M-52 0a52 52 0 0 1 104 0z" fill="#f7a531"/><circle r="42" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/><text y="18" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="800" font-size="52" fill="#fff">₿</text></g>
    <g transform="translate(90 250)"><rect x="-38" y="-38" width="76" height="76" rx="18" fill="#fff"/><text y="16" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="800" font-size="44" fill="#6e0d25">N</text></g>`;
};
newsArt();
const ago = t => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'şimdi';
  if (m < 60) return m + ' dk';
  if (m < 1440) return Math.floor(m / 60) + ' sa';
  return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
};
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '#';
async function loadNews() {
  let items = [];
  if (fhKey) {
    for (const cat of ['general', 'crypto']) {
      try {
        const r = await fetch(`https://finnhub.io/api/v1/news?category=${cat}&token=${encodeURIComponent(fhKey)}`);
        if (r.ok) items.push(...(await r.json()).map(n => ({ t: n.datetime * 1000, h: n.headline, s: n.source, u: n.url })));
      } catch { /* atla */ }
    }
  }
  try {
    const r = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN');
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.Data)) items.push(...j.Data.map(n => ({ t: n.published_on * 1000, h: n.title, s: n.source_info?.name || n.source, u: n.url })));
    }
  } catch { /* atla */ }
  const ul = $('#newsLive');
  if (!items.length) {
    if (!ul.querySelector('a')) ul.innerHTML = '<li class="empty">Son dakika akışı şu an alınamadı. Aşağıdaki haber panelleri canlı yayında.</li>';
    return;
  }
  const seen = new Set();
  items = items.filter(n => n.h && !seen.has(n.h) && seen.add(n.h)).sort((a, b) => b.t - a.t).slice(0, 25);
  ul.innerHTML = items.map(n => `<li><a href="${esc(safeUrl(n.u))}" target="_blank" rel="noopener"><time>${esc(ago(n.t))}</time><b>${esc(n.h)}</b><small>${esc(n.s)}</small></a></li>`).join('');
}
loadNews();
setInterval(loadNews, 60000);

/* ---------- portföy ---------- */
const SAMPLE = [
  { id: 1, kind: 'crypto', sym: 'BTC', qty: 0.25, cost: 62000, sample: true },
  { id: 2, kind: 'crypto', sym: 'ETH', qty: 2, cost: 2900, sample: true },
  { id: 3, kind: 'stock', sym: 'NVDA', qty: 15, cost: 118, px: null, sample: true },
  { id: 4, kind: 'stock', sym: 'AAPL', qty: 10, cost: 195, px: null, sample: true }
];
let pf = store.get('pvx.pf', null) || SAMPLE;
let cur = store.get('pvx.cur', 'USD');
let editId = null, lastDeleted = null;
const stockPx = {}, extraPx = {};
const PAL = ['#6e0d25', '#c8243f', '#f2931a', '#0f8a5f', '#5b6dd8', '#b5577a', '#2a5ada', '#8a6d3b', '#14a37f', '#3f0614'];
const save = () => store.set('pvx.pf', pf);
const priceOf = h => h.kind === 'crypto' ? (prices[h.sym]?.p ?? extraPx[h.sym] ?? null) : (stockPx[h.sym] ?? h.px ?? null);
const money = v => {
  if (v == null || isNaN(v)) return '—';
  if (cur === 'TRY') return usdtry ? '₺' + F[2].format(v * usdtry) : '₺ —';
  return '$' + F[2].format(v);
};
let pfTimer = null;
const schedulePortfolio = () => { if (!pfTimer) pfTimer = setTimeout(() => { pfTimer = null; renderPortfolio(); }, 1000); };
const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const ICON_DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
function renderPortfolio() {
  let tv = 0, tc = 0;
  const rows = pf.map(h => {
    const p = priceOf(h), val = p != null ? p * h.qty : null, cost = h.cost * h.qty;
    if (val != null) { tv += val; tc += cost; }
    return { h, p, val, cost, pl: val != null ? val - cost : null };
  });
  $('#pfRows').innerHTML = rows.length ? rows.map(({ h, p, val, pl, cost }) => `<tr>
    <td data-l="Varlık"><span class="asset"><i style="background:${h.kind === 'crypto' ? '#f2931a' : '#6e0d25'}">${esc(h.sym.slice(0, 3))}</i><span>${esc(h.sym)}<small>${h.kind === 'crypto' ? 'Kripto' : 'Nasdaq'}${h.sample ? ' · örnek' : ''}</small></span></span></td>
    <td class="num" data-l="Adet">${esc(fmtQty(h.qty))}</td>
    <td class="num" data-l="Alış">${esc(money(h.cost))}</td>
    <td class="num" data-l="Güncel">${p != null ? esc(money(p)) : '<span class="tag">' + (h.kind === 'stock' ? 'anahtar veya elle fiyat' : 'fiyat yok') + '</span>'}</td>
    <td class="num" data-l="Değer"><b>${esc(money(val))}</b></td>
    <td class="num ${pl == null ? '' : pl >= 0 ? 'up-t' : 'down-t'}" data-l="K/Z">${pl == null ? '—' : `<span>${esc((pl >= 0 ? '+' : '') + money(pl))}<br><small>${esc(fmtPct(pl / cost * 100))}</small></span>`}</td>
    <td class="acts"><button class="icon-btn" data-edit="${h.id}" aria-label="${esc(h.sym)} düzenle">${ICON_EDIT}</button> <button class="icon-btn" data-del="${h.id}" aria-label="${esc(h.sym)} sil">${ICON_DEL}</button></td>
  </tr>`).join('') : '<tr><td colspan="7" class="note">Portföyünüz boş. Yukarıdaki formdan ilk varlığınızı ekleyin.</td></tr>';
  $('#pfTotal').textContent = money(tv);
  $('#pfCost').textContent = money(tc);
  const pl = tv - tc, plEl = $('#pfPL');
  plEl.textContent = tc ? `${pl >= 0 ? '+' : ''}${money(pl)} (${fmtPct(pl / tc * 100)})` : '—';
  plEl.className = pl >= 0 ? 'up' : 'down';
  const parts = rows.filter(r => r.val > 0).sort((a, b) => b.val - a.val);
  $('#pfAlloc').innerHTML = parts.map((r, i) => `<i style="width:${(r.val / tv * 100).toFixed(2)}%;background:${PAL[i % PAL.length] === '#6e0d25' ? '#f4b9c6' : PAL[i % PAL.length]}" title="${esc(r.h.sym)}"></i>`).join('');
  $('#pfLegend').innerHTML = parts.map((r, i) => `<li><i style="background:${PAL[i % PAL.length] === '#6e0d25' ? '#f4b9c6' : PAL[i % PAL.length]}"></i>${esc(r.h.sym)} %${esc(F[0].format(r.val / tv * 100))}</li>`).join('');
  $$('.pf-cur button').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
}
const form = $('#pfForm');
const kind = () => form.querySelector('input[name=kind]:checked').value;
const syncKind = () => form.classList.toggle('stock', kind() === 'stock');
form.addEventListener('change', e => { if (e.target.name === 'kind') syncKind(); });
function resetForm() {
  editId = null; form.reset(); syncKind();
  $('#pfFormTitle').textContent = 'Varlık ekle'; $('#fSubmit').textContent = 'Portföye ekle'; $('#fCancel').hidden = true;
}
form.addEventListener('submit', e => {
  e.preventDefault();
  const sym = $('#fSym').value.trim().toUpperCase().replace(/USDT$/, '').replace(/[^A-Z0-9.]/g, '');
  const qty = parseFloat($('#fQty').value), cost = parseFloat($('#fCost').value), pxIn = parseFloat($('#fPx').value);
  if (!sym || !(qty > 0) || !(cost >= 0)) { $('#fMsg').textContent = 'Sembol, adet ve alış fiyatını kontrol edin.'; return; }
  const h = { id: editId || Date.now(), kind: kind(), sym, qty, cost, px: kind() === 'stock' && pxIn > 0 ? pxIn : null };
  if (editId) pf = pf.map(x => x.id === editId ? h : x); else pf.push(h);
  $('#fMsg').textContent = editId ? `${sym} güncellendi.` : `${sym} portföye eklendi.`;
  save(); resetForm(); refreshPrices(); renderPortfolio();
});
$('#fCancel').addEventListener('click', () => { resetForm(); $('#fMsg').textContent = ''; });
$('#pfRows').addEventListener('click', e => {
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) {
    const h = pf.find(x => x.id === +ed.dataset.edit); if (!h) return;
    editId = h.id;
    form.querySelector(`input[value=${h.kind}]`).checked = true; syncKind();
    $('#fSym').value = h.sym; $('#fQty').value = h.qty; $('#fCost').value = h.cost; $('#fPx').value = h.px ?? '';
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
}
