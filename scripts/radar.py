"""Radar: mum taraması. Sıkışan, direnci kıran, desteği kıran, dipte tuzak kurup dönen ve hacmi patlayan varlıklar.

Borsa İstanbul: gi/ klasöründeki 15 dakikalık mumlar (15 dk, 1 saat, 4 saat) ve bh/ günlük geçmişi (günlük).
ABD hisseleri, emtia ve endeksler: Yahoo grafikleri (15 dk, 1 saat, 4 saat, günlük).
Çıktı: radar.json {t, tf: [...], m: {bist|us|em: {tf: [[sembol, grafik sembolü, ad, fiyat, değişim %, [sinyaller], hacim katı]]}}}
Sinyaller: sq sıkışma, br direnç kırdı, bd destek kırdı, tr dipte tuzak (dönüş), vu hacim patlaması (yükselişte), vd hacim patlaması (düşüşte)
"""
import argparse
import concurrent.futures as cf
import json
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

YH = 'https://query1.finance.yahoo.com/v8/finance/chart/'
EM = [('GC=F', 'OANDA:XAUUSD', 'Altın'), ('SI=F', 'OANDA:XAGUSD', 'Gümüş'), ('CL=F', 'OANDA:WTICOUSD', 'WTI petrol'), ('BZ=F', 'OANDA:BCOUSD', 'Brent petrol'),
      ('HG=F', 'OANDA:XCUUSD', 'Bakır'), ('NG=F', 'OANDA:NATGASUSD', 'Doğalgaz'), ('PL=F', 'OANDA:XPTUSD', 'Platin'), ('^GSPC', 'FOREXCOM:SPXUSD', 'S&P 500'),
      ('^NDX', 'FOREXCOM:NSXUSD', 'Nasdaq 100'), ('^DJI', 'FOREXCOM:DJI', 'Dow Jones'), ('^GDAXI', 'OANDA:DE30EUR', 'DAX'), ('^FTSE', 'OANDA:UK100GBP', 'FTSE 100'),
      ('^N225', 'OANDA:JP225USD', 'Nikkei 225'), ('DX-Y.NYB', 'CAPITALCOM:DXY', 'Dolar endeksi'), ('EURUSD=X', 'FX:EURUSD', 'EUR/USD'), ('USDTRY=X', 'FX_IDC:USDTRY', 'USD/TRY')]
TFS = ['15', '60', '240', 'D']


def signals(o, h, l, c, v):
    """Son muma göre sinyaller. Listeler eskiden yeniye."""
    n = len(c)
    if n < 30:
        return None
    i, L = n - 1, 20
    hh, ll = max(h[i - L:i]), min(l[i - L:i])
    sig = []
    # sıkışma: Bollinger bant genişliği son 120 mumun en dar %10'unda
    bw = []
    for k in range(max(L, n - 120), n):
        w = c[k - L + 1:k + 1]
        m = sum(w) / L
        sd = statistics.pstdev(w)
        bw.append(4 * sd / m if m else 0)
    if len(bw) >= 40 and bw[-1] <= sorted(bw)[max(0, len(bw) // 10 - 1)]:
        sig.append('sq')
    if c[i] > hh and c[i] > o[i]:
        sig.append('br')
    elif c[i] < ll and c[i] < o[i]:
        sig.append('bd')
    elif l[i] < ll and c[i] > ll and c[i] > o[i]:
        sig.append('tr')
    vx = None
    vv = [x for x in v[i - L:i] if x]
    if v[i] and len(vv) >= 10:
        avg = sum(vv) / len(vv)
        vx = v[i] / avg if avg else None
        if vx and vx >= 3:
            sig.append('vu' if c[i] >= o[i] else 'vd')
    if not sig:
        return None
    prev = c[i - 1] or c[i]
    return [round(c[i], 6), round((c[i] / prev - 1) * 100, 2), sig, round(vx, 1) if vx else None]


def agg(bars, k):
    """Mumları k'şar birleştir (günün ilk mumundan başlayarak)."""
    out, cur, day, cnt = [], None, None, 0
    for t, o, h, l, c, v in bars:
        d = (t + 3 * 3600) // 86400
        if cur is None or d != day or cnt >= k:
            if cur:
                out.append(cur)
            cur, day, cnt = [t, o, h, l, c, v], d, 0
        else:
            cur[2] = max(cur[2], h)
            cur[3] = min(cur[3], l)
            cur[4] = c
            cur[5] += v
        cnt += 1
    if cur:
        out.append(cur)
    return out


def cols(bars):
    return [b[1] for b in bars], [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars], [b[5] for b in bars]


def gi_bars(f):
    j = json.loads(f.read_text())
    t = j['t0']
    ts = [t]
    for d in j['dt']:
        t += d * 900
        ts.append(t)
    return list(zip(ts, j['o'], j['h'], j['l'], j['c'], j['v']))


def bh_bars(f, n=260):
    j = json.loads(f.read_text())
    if not all(k in j and len(j[k]) == len(j['c']) for k in ('o', 'h', 'l')):
        return None
    v = j.get('v') if j.get('v') and len(j['v']) == len(j['c']) else [0] * len(j['c'])
    return list(zip([0] * len(j['c']), j['o'], j['h'], j['l'], j['c'], v))[-n:]


def yahoo(ys, rng, itv):
    url = f'{YH}{urllib.parse.quote(ys)}?range={rng}&interval={itv}&includePrePost=false'
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=25) as r:
                j = json.loads(r.read())
            res = (j.get('chart') or {}).get('result') or []
            if not res:
                return None
            ts = res[0].get('timestamp') or []
            q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
            out = []
            for x, t in enumerate(ts):
                try:
                    o, h, l, c = (q[f][x] for f in ('open', 'high', 'low', 'close'))
                except (IndexError, KeyError, TypeError):
                    continue
                if None in (o, h, l, c) or c <= 0:
                    continue
                vol = (q.get('volume') or [0] * len(ts))[x] or 0
                out.append((int(t), o, max(h, o, c), min(l, o, c), c, int(vol)))
            return out
        except Exception:  # noqa: BLE001
            time.sleep(2 * (k + 1))
    return None


def scan_yahoo(items):
    """items: [(sembol, yahoo sembolü, grafik sembolü, ad)]"""
    res = {tf: [] for tf in TFS}

    def one(it):
        s, ys, ch, nm = it
        got = {}
        m15 = yahoo(ys, '5d', '15m')
        if m15:
            got['15'] = m15
        h1 = yahoo(ys, '1mo', '60m')
        if h1:
            got['60'] = h1
            got['240'] = agg(h1, 4)
        d1 = yahoo(ys, '1y', '1d')
        if d1:
            got['D'] = d1
        rows = {}
        for tf, b in got.items():
            r = signals(*cols(b))
            if r:
                rows[tf] = [s, ch, nm] + r
        return rows

    with cf.ThreadPoolExecutor(6) as ex:
        for rows in ex.map(one, items):
            for tf, r in rows.items():
                res[tf].append(r)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--gi', default='gi')
    ap.add_argument('--live', default='live')
    ap.add_argument('--us-list', default='data/us.json')
    ap.add_argument('--out', default='gi')
    ap.add_argument('--us-n', type=int, default=120)
    ap.add_argument('--max-age', type=float, default=0, help='radar.json bundan yeniyse (dakika) atla')
    a = ap.parse_args()
    if a.max_age:
        try:
            t = datetime.strptime(json.loads((Path(a.out) / 'radar.json').read_text())['t'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
            if (datetime.now(timezone.utc) - t).total_seconds() < a.max_age * 60:
                print('radar yeni, atlandı', file=sys.stderr)
                return
        except Exception:  # noqa: BLE001
            pass
    gi, live = Path(a.gi), Path(a.live)
    names = {}
    try:
        names = {s: n[0] for s, n in json.loads((live / 'bist.json').read_text())['n'].items()}
    except Exception:  # noqa: BLE001
        pass
    m = {'bist': {tf: [] for tf in TFS}}
    nb = 0
    for f in sorted(gi.glob('*.json')):
        s = f.stem
        if s.startswith('_') or s == 'radar' or not s.isalnum():
            continue
        try:
            b15 = gi_bars(f)
        except Exception:  # noqa: BLE001
            continue
        nb += 1
        for tf, b in (('15', b15), ('60', agg(b15, 4)), ('240', agg(b15, 16))):
            r = signals(*cols(b))
            if r:
                m['bist'][tf].append([s, 'BIST:' + s, names.get(s, '')] + r)
        bf = live / 'bh' / f'{s}.json'
        if bf.exists():
            try:
                bd = bh_bars(bf)
                r = signals(*cols(bd)) if bd else None
                if r:
                    m['bist']['D'].append([s, 'BIST:' + s, names.get(s, '')] + r)
            except Exception:  # noqa: BLE001
                pass
    us = []
    try:
        us = [r for r in json.loads(Path(a.us_list).read_text()) if r[3] == 'H'][:a.us_n]
    except Exception as e:  # noqa: BLE001
        print('ABD listesi yok:', e, file=sys.stderr)
    m['us'] = scan_yahoo([(r[0], r[0].replace('.', '-'), r[0], r[1]) for r in us])
    m['em'] = scan_yahoo([(nm, ys, ch, nm) for ys, ch, nm in EM])
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'radar.json').write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'tf': TFS, 'nb': nb, 'nu': len(us), 'm': m},
                                               ensure_ascii=False, separators=(',', ':')))
    print('radar:', {k: {tf: len(v) for tf, v in d.items()} for k, d in m.items()}, file=sys.stderr)


if __name__ == '__main__':
    main()
