"""Telegram botu: sahibinin yazdığı sembolün grafiğini çizip gönderir (GitHub Actions ile 5 dakikada bir).
Yalnız TELEGRAM_CHAT sohbetine cevap verir. Örnek: THYAO, AAPL, altın, gram altın, dolar, EURUSD, BTC."""
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/'
LIVE, WH = RAW + 'live/', RAW + 'wh/'
BN = 'https://data-api.binance.vision/api/v3/'
SITE = 'https://sinanlafinans.web.app/'
TOK = (os.environ.get('TELEGRAM_TOKEN') or '').strip()
CHAT = (os.environ.get('TELEGRAM_CHAT') or '').strip()
_cache = {}


def get(u, raw=False):
    if u in _cache and time.time() - _cache[u][0] < 120:  # uzun çalışmada veri 2 dakikada bir tazelenir
        return _cache[u][1]
    if 'raw.githubusercontent' in u:
        u2 = u + ('&' if '?' in u else '?') + 'v=' + str(int(time.time()))
    else:
        u2 = u
    with urllib.request.urlopen(urllib.request.Request(u2, headers={'User-Agent': 'pvx-bot'}), timeout=30) as r:
        b = r.read()
    v = b if raw else json.loads(b)
    _cache[u] = (time.time(), v)
    return v


def tg(method, data=None, files=None):
    url = f'https://api.telegram.org/bot{TOK}/{method}'
    if files:
        bd = '----pvx' + str(int(time.time() * 1000))
        parts = [f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in data.items()]
        for k, (fn, b) in files.items():
            parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: image/png\r\n\r\n'.encode() + b + b'\r\n')
        parts.append(f'--{bd}--\r\n'.encode())
        req = urllib.request.Request(url, data=b''.join(parts), headers={'Content-Type': 'multipart/form-data; boundary=' + bd})
    else:
        req = urllib.request.Request(url, data=urllib.parse.urlencode(data or {}).encode())
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read())


def fmt(v, d=2):
    return f"{v:,.{d}f}".replace(',', 'X').replace('.', ',').replace('X', '.')


def px(v, cur=''):
    d = 2 if abs(v) >= 10 else 4 if abs(v) >= 0.1 else 6
    t = fmt(v, d)
    return ('$' + t) if cur == '$' else (t + ' ₺') if cur == '₺' else t


def tr_low(s):
    return s.replace('I', 'ı').replace('İ', 'i').lower()


# takma adlar: (kaynak, dosya, canlı anahtar, ad, birim)
ALIAS = {
    'altın': ('w', 'OANDA_XAUUSD', 'fx:GOLD', 'Altın (ons)', '$'), 'altin': None, 'ons': None, 'xau': None, 'xauusd': None, 'gold': None,
    'gram altın': ('g', 'bh/XAUTRY', 'fx:XAUTRYG', 'Gram altın', '₺'), 'gram altin': None, 'gram': None, 'gramaltın': None,
    'gümüş': ('w', 'OANDA_XAGUSD', 'fx:SILVER', 'Gümüş (ons)', '$'), 'gumus': None, 'silver': None, 'xag': None, 'xagusd': None,
    'brent': ('w', 'OANDA_BCOUSD', 'wx:UKOIL', 'Brent petrol', '$'), 'petrol': None,
    'wti': ('w', 'OANDA_WTICOUSD', 'wx:USOIL', 'WTI petrol', '$'),
    'platin': ('w', 'OANDA_XPTUSD', 'wx:PLATINUM', 'Platin', '$'), 'bakır': ('w', 'OANDA_XCUUSD', 'wx:HG1!', 'Bakır', '$'),
    'doğalgaz': ('w', 'OANDA_NATGASUSD', 'wx:NG1!', 'Doğal gaz', '$'),
    'dolar': ('l', 'bh/USDTRY', 'fx:USDTRY', 'Dolar/TL', '₺'), 'usd': None, 'usdtry': None,
    'euro': ('l', 'bh/EURTRY', 'fx:EURTRY', 'Euro/TL', '₺'), 'eur': None, 'eurtry': None, 'avro': None,
    'bist': ('l', 'bh/XU100', 'q:XU100', 'BIST 100', ''), 'bist100': None, 'bist 100': None, 'xu100': None,
    'bist30': ('l', 'bh/XU030', 'q:XU030', 'BIST 30', ''), 'bist 30': None, 'xu030': None,
    'nasdaq': ('w', 'FOREXCOM_NSXUSD', 'wx:NDX', 'Nasdaq 100', ''), 'ndx': None, 'nasdaq100': None,
    's&p': ('w', 'FOREXCOM_SPXUSD', 'wx:SPX', 'S&P 500', ''), 'sp500': None, 's&p500': None, 'spx': None, 's&p 500': None,
    'dow': ('w', 'FOREXCOM_DJI', 'wx:DJI', 'Dow Jones', ''), 'dow jones': None, 'dji': None,
    'dxy': ('w', 'CAPITALCOM_DXY', 'wx:DXY', 'Dolar endeksi', ''), 'dolar endeksi': None,
    'vix': ('w', 'CAPITALCOM_VIX', 'wx:VIX', 'VIX (korku endeksi)', ''),
    'bitcoin': ('c', 'BTCUSDT', '', 'Bitcoin', '$'), 'ethereum': ('c', 'ETHUSDT', '', 'Ethereum', '$'), 'solana': ('c', 'SOLUSDT', '', 'Solana', '$'),
}
_last = None
for k in list(ALIAS):
    if ALIAS[k] is None:
        ALIAS[k] = _last
    else:
        _last = ALIAS[k]


# bilinen kripto kodları: ABD'de aynı kodlu fon/hisse olsa da önce kripto (ABD için başına "abd" yazılır)
CRYPTO = set('BTC ETH SOL XRP BNB DOGE ADA AVAX LINK TON TRX DOT LTC BCH SHIB SUI XLM HBAR NEAR APT ARB OP POL MATIC UNI AAVE ATOM ETC FIL ICP INJ RENDER TIA SEI PEPE WIF BONK FET TAO ONDO ENA JUP PYTH STX IMX SAND MANA AXS GALA ALGO VET XMR ZEC KAS RUNE CRV LDO MKR TRUMP WLD'.split())


def live_val(key):
    """canlı fiyat ve günlük değişim (%)"""
    try:
        if not key:
            return None
        src, s = key.split(':', 1)
        b = get(LIVE + 'bist.json')
        v = (b.get(src) or {}).get(s) if src in ('fx', 'wx', 'q') else None
        if src == 'wx' and not v:
            v = (b.get('fx') or {}).get(s)
        if src == 'u':
            v = get(LIVE + 'live.json')['q'].get(s)
        return (float(v[0]), float(v[1] or 0)) if v and v[0] is not None else None
    except Exception:  # noqa: BLE001
        return None


def hist(path):
    j = get(path)
    c = [float(x) for x in j['c']]
    n = len(c)
    ok = lambda a: [float(x) if x is not None else None for x in a] if a and len(a) == n else None
    o, h, l = ok(j.get('o')), ok(j.get('h')), ok(j.get('l'))
    last_day = j['d0'] + sum(j['dd'])
    return {'c': c, 'o': o, 'h': h, 'l': l, 'last': last_day}


def yahoo_hist(sym):
    u = 'https://query1.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(sym.replace('.', '-')) + '?range=2y&interval=1d'
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20) as r:
        j = json.loads(r.read())
    res = (j.get('chart') or {}).get('result') or []
    if not res:
        return None
    q = res[0]['indicators']['quote'][0]; ts = res[0].get('timestamp') or []
    rows = [(t, q['open'][i], q['high'][i], q['low'][i], q['close'][i]) for i, t in enumerate(ts) if q['close'][i] is not None]
    if len(rows) < 20:
        return None
    return {'c': [float(x[4]) for x in rows], 'o': [float(x[1] or x[4]) for x in rows], 'h': [float(x[2] or x[4]) for x in rows],
            'l': [float(x[3] or x[4]) for x in rows], 'last': int(rows[-1][0] // 86400)}


def resolve(q):
    """kullanıcının yazdığını bir sembole çevir: (ad, birim, veri, sitedeki bağlantı)"""
    t = tr_low(q.strip())
    force_us = force_c = False
    if t.startswith('abd ') or t.endswith(' abd'):
        force_us = True
        t = t.replace('abd', '').strip(); q = t
    if t.startswith('kripto ') or t.endswith(' kripto'):
        force_c = True
        t = t.replace('kripto', '').strip(); q = t
    a = ALIAS.get(t)
    if a:
        kind, f, lk, name, cur = a
        if kind == 'c':
            return crypto(f[:-4], name)
        d = hist((LIVE if kind in ('l', 'g') else WH) + f + '.json')
        if kind == 'g':
            for k in ('c', 'o', 'h', 'l'):
                if d[k]:
                    d[k] = [x / 31.1035 if x is not None else None for x in d[k]]
        tvs = ('BIST:' + f[3:]) if f.startswith('bh/') else f.replace('_', ':', 1)
        return finish(name, cur, d, live_val(lk), SITE + '?g=' + tvs)
    S = re.sub(r'[^A-Z0-9.]', '', q.strip().upper().replace('İ', 'I'))
    if not S:
        return None
    b = get(LIVE + 'bist.json')
    if not force_us and S in b['q'] and b['q'][S] and b['q'][S][0] is not None:
        d = hist(LIVE + 'bh/' + S + '.json')
        v = b['q'][S]
        nm = (b.get('n', {}).get(S) or [S])[0]
        return finish(f"{S} · {nm}", '₺', d, (float(v[0]), float(v[1] or 0)), SITE + '?h=' + S)
    if not force_us and (S in CRYPTO or force_c):
        r = crypto(re.sub(r'USDT$', '', S), S)
        if r:
            return r
    if re.fullmatch(r'[A-Z]{6}', S):
        try:
            d = hist(WH + 'FX_' + S + '.json')
            return finish(S[:3] + '/' + S[3:], '', d, live_val('wx:' + S), SITE + '?g=FX:' + S)
        except Exception:  # noqa: BLE001
            pass
    try:
        d = hist(WH + S + '.json')
        return finish(f"{S} (ABD)", '$', d, live_val('u:' + S), SITE + '?u=' + S)
    except Exception:  # noqa: BLE001
        pass
    try:  # sitede günlük geçmişi tutulmayan ABD hissesi/ETF: geçmiş Yahoo'dan
        d = yahoo_hist(S)
        if d:
            return finish(f"{S} (ABD)", '$', d, live_val('u:' + S), SITE + '?u=' + S)
    except Exception:  # noqa: BLE001
        pass
    return None if force_us else crypto(re.sub(r'USDT$', '', S), S)


def crypto(sym, name):
    try:
        k = get(BN + 'klines?symbol=' + sym + 'USDT&interval=1d&limit=400')
    except Exception:  # noqa: BLE001
        return None
    if not k:
        return None
    d = {'o': [float(x[1]) for x in k], 'h': [float(x[2]) for x in k], 'l': [float(x[3]) for x in k], 'c': [float(x[4]) for x in k], 'last': None}
    p = d['c'][-1]; ch = (p / d['c'][-2] - 1) * 100 if len(d['c']) > 1 else 0
    return finish(f"{name} ({sym})" if name != sym else sym, '$', d, (p, ch), SITE + '?g=BINANCE:' + sym + 'USDT', live_today=True)


def finish(name, cur, d, lv, link, live_today=False):
    c = d['c']
    if lv and not live_today:
        today = int(time.time() // 86400)
        p0 = lv[0]
        if d['last'] is not None and d['last'] < today and 0.5 < p0 / c[-1] < 2:
            for k in ('o', 'h', 'l'):
                if d[k]:
                    d[k].append(c[-1] if k == 'o' else p0)
            c.append(p0)
        elif 0.5 < p0 / c[-1] < 2:
            c[-1] = p0
    return {'name': name, 'cur': cur, 'd': d, 'ch': lv[1] if lv else ((c[-1] / c[-2] - 1) * 100 if len(c) > 1 else 0), 'link': link}


def sma(c, n):
    return sum(c[-n:]) / n if len(c) >= n else None


def rsi14(c):
    if len(c) < 16:
        return None
    g = l = 0.0
    for i in range(1, 15):
        x = c[i] - c[i - 1]
        g += max(x, 0); l += max(-x, 0)
    g /= 14; l /= 14
    for i in range(15, len(c)):
        x = c[i] - c[i - 1]
        g = (g * 13 + max(x, 0)) / 14; l = (l * 13 + max(-x, 0)) / 14
    return 100 if l == 0 else 100 - 100 / (1 + g / l)


def chart(r):
    try:
        import matplotlib
    except ImportError:  # piyasa verisi işinde kurulu değil: gerektiğinde kur
        import subprocess
        subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'matplotlib'], check=True)
        import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    d, cur = r['d'], r['cur']
    c = d['c']; n = len(c); N = min(130, n); s0 = n - N
    O = d['o'] or [c[i - 1] if i else c[i] for i in range(n)]
    H = d['h'] or [max(c[i], O[i]) for i in range(n)]
    L = d['l'] or [min(c[i], O[i]) for i in range(n)]
    bg, grid, up, dn = '#0b1220', '#1e293b', '#22c55e', '#ef4444'
    fig, ax = plt.subplots(figsize=(8.4, 5.2), dpi=130)
    fig.patch.set_facecolor(bg); ax.set_facecolor(bg)
    lo_all, hi_all = [], []
    for i in range(s0, n):
        o, h, l, cc = O[i] if O[i] is not None else c[i], H[i] if H[i] is not None else c[i], L[i] if L[i] is not None else c[i], c[i]
        h, l = max(h, o, cc), min(l, o, cc)
        x = i - s0; col = up if cc >= o else dn
        ax.plot([x, x], [l, h], color=col, lw=0.8, zorder=2)
        ax.add_patch(Rectangle((x - 0.33, min(o, cc)), 0.66, max(abs(cc - o), (h - l) * 0.02 or 1e-9), color=col, zorder=3))
        lo_all.append(l); hi_all.append(h)
    for per, col, lab in ((20, '#facc15', '20 günlük ortalama'), (50, '#3b82f6', '50 günlük ortalama'), (200, '#ef4444', '200 günlük ortalama')):
        if n >= per:
            ma = [sum(c[i - per + 1:i + 1]) / per for i in range(max(per - 1, s0), n)]
            ax.plot(range(max(per - 1, s0) - s0, N), ma, color=col, lw=1.3, alpha=.9, zorder=1, label=lab)
    w = min(60, N)
    res, sup = max(hi_all[-w:]), min(lo_all[-min(20, N):])  # direnç: son 60 günün tepesi, destek: son 20 günün dibi
    p = c[-1]
    gap = (max(hi_all) - min(lo_all)) * 0.065  # fiyat etiketiyle çakışmasın: yakınsa yukarı/aşağı kaydır
    for y, lab, col, sg in ((res, 'Direnç', dn, 1), (sup, 'Destek', up, -1)):
        ax.axhline(y, color=col, lw=1.2, ls='--', alpha=.8, zorder=1)
        yl = p + sg * gap if abs(y - p) < gap else y
        ax.annotate(f" {lab} {px(y, cur)} ", (N + 1, y), xytext=(N + 1, yl), va='center', ha='left', fontsize=9, fontweight='bold', color='white',
                    bbox=dict(boxstyle='round,pad=0.25', fc=col, ec='none'), zorder=6, annotation_clip=False)
    ax.annotate(f" {px(p, cur)} ", (N + 1, p), va='center', ha='left', fontsize=10, fontweight='bold', color='#0b1220',
                bbox=dict(boxstyle='round,pad=0.3', fc='#e2e8f0', ec='none'), zorder=7, annotation_clip=False)
    ax.set_xlim(-1, N + 1)
    pad = (max(hi_all) - min(lo_all)) * 0.05
    ax.set_ylim(min(lo_all) - pad, max(hi_all) + pad)
    ax.grid(color=grid, lw=0.6); ax.tick_params(colors='#94a3b8', labelsize=8); ax.set_xticks([])
    for sp in ax.spines.values():
        sp.set_color(grid)
    ax.yaxis.tick_right()
    from matplotlib.lines import Line2D
    hs = [Line2D([], [], ls='none', marker='o', ms=7, color=l.get_color(), label=l.get_label()) for l in ax.get_lines() if not l.get_label().startswith('_')]
    leg = ax.legend(handles=hs, loc='upper left', fontsize=8.5, facecolor=bg, edgecolor=grid, handletextpad=0.3)
    for t in leg.get_texts():
        t.set_color('#cbd5e1')
    chs = f"{'+' if r['ch'] >= 0 else ''}{fmt(r['ch'])}%"
    ax.set_title(f"{r['name']}  ·  {px(p, cur)}  ({chs})", color='white', fontsize=13, fontweight='bold', loc='left', pad=10)
    ax.text(0.01, 0.02, 'Sinanla Finans · son ~6 ay günlük · yatırım tavsiyesi değildir', transform=ax.transAxes, color='#64748b', fontsize=7.5)
    buf = io.BytesIO(); fig.savefig(buf, format='png', facecolor=bg, bbox_inches='tight'); plt.close(fig)
    return buf.getvalue(), sup, res


def plan(d):
    """Sitedeki İşlem planı ile aynı kural: giriş bölgesi (20G ort.), zarar kes (10 gün dibi ve 1,2 ATR), hedefler (eski zirve ya da riskin 2-3 katı)"""
    c = d['c']; n = len(c)
    if n < 60:
        return None
    h = [x if x is not None else c[i] for i, x in enumerate(d.get('h') or c)][-n:]
    lo_ = [x if x is not None else c[i] for i, x in enumerate(d.get('l') or c)][-n:]
    if len(h) != n or len(lo_) != n:
        h, lo_ = c, c
    e20 = c[0]
    for x in c[1:]:
        e20 = x * 2 / 21 + e20 * 19 / 21
    atr = sum(max(h[i] - lo_[i], abs(h[i] - c[i - 1]), abs(lo_[i] - c[i - 1])) for i in range(n - 14, n)) / 14
    p, s50, s50p = c[-1], sum(c[-50:]) / 50, sum(c[-55:-5]) / 50
    if not (p > s50 and e20 > s50 and s50 >= s50p):
        return {'ok': False, 'brk': max(h[-20:])}
    if p - e20 <= 1.5 * atr:
        lo, hi = max(e20, p - 0.6 * atr), p
    else:
        lo, hi = e20 - 0.2 * atr, e20 + 0.4 * atr
    stop = min(min(lo_[-10:]) - 0.2 * atr, lo - 1.2 * atr)
    if (lo - stop) / lo > 0.15:
        stop = lo * 0.85
    mid = (lo + hi) / 2; R = mid - stop
    res = sorted(x for x in h[-120:] if x > hi + R)
    t1 = max(res[0], mid + 1.5 * R) if res else mid + 2 * R
    return {'ok': True, 'lo': lo, 'hi': hi, 'stop': stop, 't1': t1, 't2': max(t1 + R, mid + 3 * R), 'rr': (t1 - mid) / R}


def caption(r, sup, res):
    c, cur = r['d']['c'], r['cur']; p = c[-1]
    ret = lambda k: f"%{fmt((p / c[-k - 1] - 1) * 100)}" if len(c) > k else '—'
    s50, s200, rs = sma(c, 50), sma(c, 200), rsi14(c)
    tr = 'yukarı' if s50 and s200 and p > s50 > s200 else 'aşağı' if s50 and s200 and p < s50 < s200 else 'kararsız'
    hi10 = max(c[-10:])
    L = [f"📈 <b>{r['name']}</b> · {px(p, cur)} ({'+' if r['ch'] >= 0 else ''}{fmt(r['ch'])}% bugün)", '',
         f"1 ay {ret(21)} · 3 ay {ret(63)} · 1 yıl {ret(252)}",
         f"Trend: <b>{tr}</b> · 50G ort. {'üstünde ✅' if s50 and p > s50 else 'altında ❌'} · 200G ort. {'üstünde ✅' if s200 and p > s200 else 'altında ❌' if s200 else '—'}",
         f"RSI {fmt(rs, 0) if rs is not None else '—'}" + (' (aşırı alım)' if rs and rs > 70 else ' (aşırı satım)' if rs and rs < 30 else ''),
         f"🟥 Direnç {px(res, cur)} (%{fmt((res / p - 1) * 100)}) · 🟩 Destek {px(sup, cur)} (%{fmt((sup / p - 1) * 100)})",
         '10 günün zirvesinde' if p >= hi10 else f"10 günlük zirveye %{fmt((hi10 / p - 1) * 100)} uzak", '']
    P = plan(r['d'])
    if P and P['ok']:
        L += ['📋 <b>İşlem planı</b>', f"✅ Giriş: {px(P['lo'], cur)} – {px(P['hi'], cur)}",
              f"🛑 Zarar kes: {px(P['stop'], cur)} altı (%{fmt((P['stop'] / p - 1) * 100)})",
              f"🎯 Hedef 1: {px(P['t1'], cur)} (%{fmt((P['t1'] / p - 1) * 100)}) · Hedef 2: {px(P['t2'], cur)}",
              f"Risk/ödül 1:{fmt(P['rr'], 1)}", '']
    elif P:
        L += [f"📋 İşlem planı: şimdilik yok (trend zayıf). İzlenecek seviye {px(P['brk'], cur)} üstü kapanış", '']
    L += [f"{r['link']}", '<i>Yatırım tavsiyesi değildir.</i>']
    return '\n'.join(L)


HELP = ('Bir sembol yazın, grafiğini göndereyim. Örnekler:\n'
        '• Borsa İstanbul: THYAO, ASELS, BIST100\n• ABD: AAPL, NVDA, SPY (aynı kod BIST’te de varsa başına “abd” yazın: abd FLY)\n'
        '• Kripto önce gelir (ABD’deki aynı kodlu fon için: abd BTC)\n• Emtia ve döviz: altın, gram altın, gümüş, brent, dolar, euro, EURUSD\n• Endeks: nasdaq, sp500, dow, dxy, vix\n• Kripto: BTC, ETH, SOL\n'
        'Birden fazla için virgülle ayırın (en fazla 5).\n\n'
        '🔔 Fiyat alarmı: alarm THYAO 350 · alarm altın 4000 · alarm BTC 100000\n'
        'Fiyat o seviyeye gelince grafikle haber veririm. Liste: alarmlar · Silmek: alarm sil 1')


# ---- fiyat alarmları: liste, sohbetteki sabitlenmiş mesajda durur (repo herkese açık; listeyi oraya yazmayız) ----
AL_HEAD = '🔔 Alarm listem (bot bu mesajı günceller, silmeyin)'
AL_RE = re.compile(r'^• (.+?) (↑|↓) ([0-9]+(?:[.,][0-9]+)?)', re.M)
_al = {'id': None, 'list': None, 'chk': 0}


def num(t):
    t = t.strip()
    if ',' in t and '.' in t:
        t = t.replace('.', '').replace(',', '.')
    elif '.' in t and re.fullmatch(r'[0-9]{1,3}(\.[0-9]{3})+', t):  # 1.000 / 100.000 = binlik ayıracı
        t = t.replace('.', '')
    else:
        t = t.replace(',', '.')
    return float(t)


def al_load():
    if _al['list'] is not None:
        return _al['list']
    _al['list'] = []
    try:
        pm = (tg('getChat', {'chat_id': CHAT}).get('result') or {}).get('pinned_message') or {}
        if (pm.get('text') or '').startswith(AL_HEAD):
            _al['id'] = pm['message_id']
            _al['list'] = [[q, d, num(v)] for q, d, v in AL_RE.findall(pm['text'])]
    except Exception as e:  # noqa: BLE001
        print('alarm listesi okunamadı:', type(e).__name__)
    return _al['list']


def al_text():
    L = _al['list']
    return AL_HEAD + '\n\n' + ('\n'.join(f'• {q} {d} {("%.8f" % v).rstrip("0").rstrip(".")}' for q, d, v in L) if L else '(alarm yok)')


def al_save():
    t = al_text()
    if _al['id']:
        try:
            tg('editMessageText', {'chat_id': CHAT, 'message_id': _al['id'], 'text': t}); return
        except Exception as e:  # noqa: BLE001
            if 'not modified' in str(getattr(e, 'read', lambda: b'')()):
                return
    r = tg('sendMessage', {'chat_id': CHAT, 'text': t, 'disable_notification': 'true'})
    _al['id'] = r['result']['message_id']
    try:
        tg('pinChatMessage', {'chat_id': CHAT, 'message_id': _al['id'], 'disable_notification': 'true'})
    except Exception as e:  # noqa: BLE001
        print('sabitlenemedi:', type(e).__name__)


def price_of(q):
    r = resolve(q)
    return (r['d']['c'][-1], r) if r else (None, None)


def al_cmd(txt):
    """alarm THYAO 350 · alarmlar · alarm sil THYAO / alarm sil 2"""
    t = tr_low(txt).strip()
    L = al_load()
    if t in ('alarmlar', 'alarm', 'alarmlarım', 'alarm listesi'):
        if not L:
            return 'Kurulu alarm yok. Kurmak için örnek: alarm THYAO 350'
        out = []
        for i, (q, d, v) in enumerate(L, 1):
            p, r = price_of(q)
            cur = r['cur'] if r else ''
            out.append(f'{i}. {q} {"yukarı" if d == "↑" else "aşağı"} {px(v, cur)}' + (f' · şimdi {px(p, cur)} (%{fmt((v / p - 1) * 100)} uzak)' if p else ''))
        return '🔔 Alarmlarınız:\n' + '\n'.join(out) + '\n\nSilmek için: alarm sil 1'
    m = re.match(r'^alarm (?:sil|kaldır|iptal) (.+)$', t)
    if m:
        k = m.group(1).strip()
        if k in ('hepsi', 'tümü', 'hepsini'):
            n = len(L); L.clear(); al_save(); return f'{n} alarm silindi.'
        idx = int(k) - 1 if k.isdigit() else next((i for i, a in enumerate(L) if tr_low(a[0]) == k), -1)
        if not 0 <= idx < len(L):
            return 'Bu alarm bulunamadı. Liste için: alarmlar'
        a = L.pop(idx); al_save(); return f'Silindi: {a[0]} {a[1]} {fmt(a[2])}'
    m = re.match(r'^alarm (.+?) ([0-9]+(?:[.,][0-9]+)*)$', t)
    if not m:
        return None
    q, v = m.group(1).strip().upper(), num(m.group(2))
    p, r = price_of(q)
    if not p:
        return f'“{q}” bulunamadı. Örnek: alarm THYAO 350 · alarm altın 4000 · alarm BTC 100000'
    if len(L) >= 30:
        return 'En fazla 30 alarm kurulabilir. Önce birini silin: alarmlar'
    d = '↑' if v > p else '↓'
    L.append([q, d, v]); al_save()
    return (f'✅ Alarm kuruldu: {r["name"]} {px(v, r["cur"])} {"üstüne çıkınca" if d == "↑" else "altına inince"} haber vereceğim.\n'
            f'Şimdi {px(p, r["cur"])} (%{fmt((v / p - 1) * 100)} uzak). Liste: alarmlar')


def al_check():
    if time.time() - _al['chk'] < 60:
        return
    _al['chk'] = time.time()
    L = al_load()
    hit = []
    for a in list(L):
        try:
            p, r = price_of(a[0])
        except Exception:  # noqa: BLE001
            continue
        if p and ((a[1] == '↑' and p >= a[2]) or (a[1] == '↓' and p <= a[2])):
            hit.append((a, p, r)); L.remove(a)
    if not hit:
        return
    al_save()
    for a, p, r in hit:
        head = f'🔔 <b>ALARM</b>: {r["name"]} {px(a[2], r["cur"])} {"üstüne çıktı" if a[1] == "↑" else "altına indi"}. Şimdi {px(p, r["cur"])}.\n\n'
        try:
            png, sup, res_ = chart(r)
            tg('sendPhoto', {'chat_id': CHAT, 'caption': (head + caption(r, sup, res_))[:1020], 'parse_mode': 'HTML'}, {'photo': ('grafik.png', png)})
        except Exception:  # noqa: BLE001
            tg('sendMessage', {'chat_id': CHAT, 'text': head, 'parse_mode': 'HTML'})


def answer(m):
    txt = m['text'].strip()
    if tr_low(txt).startswith('alarm'):
        a = al_cmd(txt)
        if a:
            tg('sendMessage', {'chat_id': CHAT, 'text': a}); return
    if txt.startswith('/') or tr_low(txt) in ('yardım', 'help', 'merhaba', 'selam'):
        tg('sendMessage', {'chat_id': CHAT, 'text': HELP}); return
    for q in [x for x in re.split(r'[,;\n]+', txt) if x.strip()][:5]:
        try:
            r = resolve(q)
        except Exception as e:  # noqa: BLE001
            print('çözülemedi:', type(e).__name__); r = None
        if not r or len(r['d']['c']) < 30:
            tg('sendMessage', {'chat_id': CHAT, 'text': f'“{q.strip()[:30]}” bulunamadı.\n\n' + HELP}); continue
        try:
            png, sup, res_ = chart(r)
            tg('sendPhoto', {'chat_id': CHAT, 'caption': caption(r, sup, res_)[:1020], 'parse_mode': 'HTML'}, {'photo': ('grafik.png', png)})
        except Exception as e:  # noqa: BLE001
            print('grafik hatası:', type(e).__name__, e)
            tg('sendMessage', {'chat_id': CHAT, 'text': f'“{q.strip()[:30]}” grafiği çizilemedi, biraz sonra tekrar deneyin.'})


def main(run_for=0):
    """run_for > 0: o kadar saniye açık kalır ve Telegram'ı uzun beklemeyle dinler (mesaj birkaç saniyede cevaplanır)."""
    if not TOK or not CHAT:
        print('token yok'); return
    end, off, n = time.time() + run_for, None, 0
    chk = time.time()
    while True:
        wait = int(max(0, min(50, end - time.time()))) if run_for else 0
        try:
            d = {'timeout': wait, 'allowed_updates': '["message","my_chat_member"]'}
            if off:
                d['offset'] = off
            res = tg('getUpdates', d).get('result') or []
        except Exception as e:  # noqa: BLE001
            print('getUpdates hatası:', type(e).__name__); res = []
            if run_for:
                time.sleep(5)
        if res:
            off = max(u['update_id'] for u in res) + 1
            for u in res:  # sahip botu bir kanala yönetici yaptıysa: haber kanalı olarak bildir
                m = u.get('my_chat_member') or {}
                ch = m.get('chat') or {}
                if ch.get('type') == 'channel' and str((m.get('from') or {}).get('id')) == CHAT and (m.get('new_chat_member') or {}).get('status') == 'administrator':
                    print('HABER_KANALI', ch.get('id'))
                    try:  # kanal kimliğini tgcfg dalına yaz; haber bildirimi oradan okur
                        import base64
                        api = f"https://api.github.com/repos/{os.environ['GH_REPO']}/contents/news_chat.txt"
                        hd = {'Authorization': 'Bearer ' + os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json'}
                        sha = None
                        try:
                            sha = json.loads(urllib.request.urlopen(urllib.request.Request(api + '?ref=tgcfg', headers=hd), timeout=20).read())['sha']
                        except Exception:  # noqa: BLE001
                            pass
                        body = {'message': 'haber kanalı', 'branch': 'tgcfg', 'content': base64.b64encode(str(ch.get('id')).encode()).decode()}
                        if sha:
                            body['sha'] = sha
                        urllib.request.urlopen(urllib.request.Request(api, data=json.dumps(body).encode(), headers=hd, method='PUT'), timeout=20).read()
                    except Exception as e:  # noqa: BLE001
                        print('kanal kaydedilemedi:', type(e).__name__)
                    try:
                        tg('sendMessage', {'chat_id': CHAT, 'text': f"✅ Bot “{ch.get('title', 'kanal')}” kanalına eklendi. Önemli haberler kısa süre içinde oraya gönderilmeye başlayacak."})
                    except Exception:  # noqa: BLE001
                        pass
            msgs = [u['message'] for u in res if u.get('message') and str(u['message'].get('chat', {}).get('id')) == CHAT and u['message'].get('text')]
            tg('getUpdates', {'offset': off, 'timeout': 0})  # okundu say
            n += len(msgs)
            print('mesaj:', len(msgs), 'toplam güncelleme:', len(res), flush=True)
            for m in msgs[-5:]:
                try:
                    answer(m)
                except Exception as e:  # noqa: BLE001
                    print('cevap hatası:', type(e).__name__)
        try:
            al_check()
        except Exception as e:  # noqa: BLE001
            print('alarm kontrol hatası:', type(e).__name__)
        if not run_for or time.time() >= end - 2:
            break
        if run_for and time.time() - chk > 600:  # kod güncellendiyse kapan: sıradaki oturum yeni kodla açılır
            chk = time.time()
            try:
                if get(RAW + 'main/scripts/tg_bot.py', raw=True) != open(__file__, 'rb').read():
                    print('kod güncellendi, yeniden başlatılıyor'); break
            except Exception:  # noqa: BLE001
                pass
    print('bitti, cevaplanan mesaj:', n)

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--test':  # yerel deneme: grafik dosyaya yazılır, Telegram'a gitmez
        for q in sys.argv[2:]:
            r = resolve(q)
            if not r:
                print(q, 'bulunamadı'); continue
            png, sup, res_ = chart(r)
            open(f'bot_{re.sub(r"[^a-z0-9]", "_", tr_low(q))}.png', 'wb').write(png)
            print(caption(r, sup, res_)); print('---')
    elif len(sys.argv) > 2 and sys.argv[1] == '--loop':
        main(int(sys.argv[2]))
    else:
        main()
