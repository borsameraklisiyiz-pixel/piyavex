"""Güçlü görünenler: her piyasada açık kurallarla 0-100 puan (4 bileşen × 25).
Puanlar piyasanın kendi içinde sıralamaya (yüzdelik dilim) göredir. live/guclu.json yazar.
Kullanım: python3 -I scripts/strong.py --out live"""
import datetime as dt
import json
import pathlib
import sys
import urllib.request

TVS = 'https://scanner.tradingview.com/'
RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/'
UA = 'Mozilla/5.0 (compatible; pvx-strong)'
STABLE = {'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'USDE', 'USDS', 'PYUSD', 'USD1', 'BUSD', 'USDD', 'RLUSD', 'USDG', 'USD0', 'GUSD', 'EURC', 'XAUT', 'PAXG',
          'BSC-USD', 'USDF', 'USDTB', 'SUSDE', 'BFUSD', 'USDX', 'OUSD', 'USDQ', 'AUSD', 'USDO', 'FRAX', 'LUSD', 'CRVUSD', 'GHO', 'WBTC', 'WETH', 'STETH', 'WSTETH', 'WEETH', 'CBBTC'}
N_OUT = 15


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=40) as r:
        return json.loads(r.read())


def scan(market, payload):
    req = urllib.request.Request(TVS + market + '/scan', data=json.dumps(payload).encode(), headers={
        'User-Agent': UA, 'Content-Type': 'application/json', 'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'})
    with urllib.request.urlopen(req, timeout=90) as r:
        cols = payload['columns']
        return [dict(zip(cols, x['d'])) for x in json.loads(r.read()).get('data') or []]


def ok(v):
    return isinstance(v, (int, float)) and v == v


def rank(rows, key, low=False, valid=ok):
    """her satıra key için 0..1 yüzdelik sıra (low=True: küçük olan iyi). Geçersiz değer 0."""
    vals = sorted(r[key] for r in rows if valid(r.get(key)))
    n = len(vals)
    out = {}
    for i, r in enumerate(rows):
        v = r.get(key)
        if not valid(v) or n < 2:
            out[i] = 0.0
            continue
        lo = sum(1 for x in vals if x < v)
        p = lo / (n - 1)
        out[i] = 1 - p if low else p
    return out


def r1(v):
    return (round(float(v), 4) if abs(v) < 1 else round(float(v), 1)) if ok(v) else None


def trend(r):
    c, s50, s200 = r.get('close'), r.get('SMA50'), r.get('SMA200')
    a = 1.0 if ok(c) and ok(s200) and c > s200 else 0.0
    b = 1.0 if ok(s50) and ok(s200) and s50 > s200 else 0.0
    return a, b


def finish(rows, parts, name, sub, cur, vals):
    """parts: 4 liste (0..1); puan = 25 × her biri"""
    L = []
    for i, r in enumerate(rows):
        p = [round(25 * parts[k][i], 1) for k in range(4)]
        L.append([r['_s'], (r.get('_n') or '')[:40], round(sum(p)), p, {k: r1(r.get(f)) for k, f in vals}])
    L.sort(key=lambda x: -x[2])
    return {'n': name, 'sub': sub, 'N': len(rows), 'cur': cur, 'L': L[:N_OUT]}


def stocks(rows):
    """hisse: değerleme, kârlılık, büyüme, trend"""
    rows = [r for r in rows if ok(r.get('price_earnings_ttm')) and r['price_earnings_ttm'] > 0]  # yalnız kâr eden şirketler
    pos = lambda v: ok(v) and v > 0
    pe, pb = rank(rows, 'price_earnings_ttm', True, pos), rank(rows, 'price_book_fq', True, pos)
    roe, nm = rank(rows, 'return_on_equity'), rank(rows, 'net_margin')
    rg, eg = rank(rows, 'total_revenue_yoy_growth_ttm'), rank(rows, 'earnings_per_share_diluted_yoy_growth_ttm')
    p6 = rank(rows, 'Perf.6M')
    val = [(pe[i] + pb[i]) / 2 for i in range(len(rows))]
    prof = [(roe[i] + nm[i]) / 2 for i in range(len(rows))]
    gro = [(rg[i] + eg[i]) / 2 for i in range(len(rows))]
    tr = [(lambda a, b: 0.4 * a + 0.3 * b + 0.3 * p6[i])(*trend(r)) for i, r in enumerate(rows)]
    return rows, [val, prof, gro, tr]


STK_V = [('pe', 'price_earnings_ttm'), ('pb', 'price_book_fq'), ('roe', 'return_on_equity'), ('nm', 'net_margin'), ('rg', 'total_revenue_yoy_growth_ttm'),
         ('eg', 'earnings_per_share_diluted_yoy_growth_ttm'), ('p6', 'Perf.6M'), ('py', 'Perf.Y')]
STK_C = ['name', 'description', 'close', 'SMA50', 'SMA200', 'Perf.6M', 'Perf.Y', 'price_earnings_ttm', 'price_book_fq', 'return_on_equity', 'net_margin',
         'total_revenue_yoy_growth_ttm', 'earnings_per_share_diluted_yoy_growth_ttm']


def main(out):
    res = {}
    # ---- Borsa İstanbul: BIST 100
    try:
        b = json.loads((out / 'bist.json').read_text())
        mem = list(((b.get('ix') or {}).get('XU100') or {}).keys())
        nmap = b.get('n') or {}
        rows = scan('turkey', {'columns': STK_C, 'symbols': {'tickers': ['BIST:' + s for s in mem]}})
        for r in rows:
            r['_s'], r['_n'] = r['name'], (nmap.get(r['name']) or [r.get('description') or ''])[0]
        rows, parts = stocks(rows)
        res['bist'] = finish(rows, parts, 'Borsa İstanbul', 'BIST 100 içinde kâr eden şirketler', '₺', STK_V)
    except Exception as e:  # noqa: BLE001
        print('bist:', type(e).__name__, e, file=sys.stderr)
    # ---- ABD: S&P 500
    try:
        rows = scan('america', {'columns': STK_C + ['indexes'], 'filter': [{'left': 'type', 'operation': 'equal', 'right': 'stock'}],
                                'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'}, 'range': [0, 1500]})
        seen, R = set(), []
        for r in rows:
            if r['name'] not in seen and any(isinstance(e, dict) and e.get('proname') == 'SP:SPX' for e in (r.get('indexes') or [])):
                seen.add(r['name']); r['_s'], r['_n'] = r['name'], r.get('description'); R.append(r)
        R, parts = stocks(R)
        res['us'] = finish(R, parts, 'ABD hisseleri', 'S&P 500 içinde kâr eden şirketler', '$', STK_V)
    except Exception as e:  # noqa: BLE001
        print('abd:', type(e).__name__, e, file=sys.stderr)
    # ---- ETF: en büyük 500 (kaldıraçlı/ters ETF'ler hariç)
    try:
        rows = scan('america', {'columns': ['name', 'description', 'close', 'SMA50', 'SMA200', 'Perf.6M', 'Perf.Y', 'expense_ratio', 'aum'],
                                'filter': [{'left': 'typespecs', 'operation': 'has', 'right': ['etf']}], 'sort': {'sortBy': 'aum', 'sortOrder': 'desc'}, 'range': [0, 500]})
        bad = ('2X', '3X', ' ULTRA', 'INVERSE', 'SHORT', ' BEAR', ' BULL', 'LEVERAGED', '-1X', '-2X', 'DAILY')
        R = [r for r in rows if not any(k in (r.get('description') or '').upper() for k in bad)]
        for r in R:
            r['_s'], r['_n'] = r['name'], r.get('description')
        p6, py, er, au = rank(R, 'Perf.6M'), rank(R, 'Perf.Y'), rank(R, 'expense_ratio', True), rank(R, 'aum')
        tr = [(lambda a, b: 0.5 * a + 0.2 * b + 0.3 * p6[i])(*trend(r)) for i, r in enumerate(R)]
        res['etf'] = finish(R, [tr, [py[i] for i in range(len(R))], [er[i] for i in range(len(R))], [au[i] for i in range(len(R))]],
                            'ETF’ler', 'En büyük 500 ABD ETF’i (kaldıraçlı ve ters ETF’ler hariç)', '$',
                            [('p6', 'Perf.6M'), ('py', 'Perf.Y'), ('er', 'expense_ratio'), ('aum', 'aum')])
    except Exception as e:  # noqa: BLE001
        print('etf:', type(e).__name__, e, file=sys.stderr)
    # ---- Kripto: piyasa değerine göre ilk 100
    try:
        rows = scan('coin', {'columns': ['base_currency', 'base_currency_desc', 'close', 'SMA50', 'SMA200', 'Perf.6M', 'Perf.Y', 'market_cap_calc', '24h_vol_cmc'],
                             'sort': {'sortBy': 'market_cap_calc', 'sortOrder': 'desc'}, 'range': [0, 140]})
        R = [r for r in rows if r.get('base_currency') and r['base_currency'].upper() not in STABLE][:100]
        R = [r for r in R if ok(r.get('Perf.Y')) and abs(r['Perf.Y']) < 1000 and ok(r.get('SMA200'))]  # en az bir yıllık geçmişi olanlar
        for r in R:
            r['_s'], r['_n'] = r['base_currency'], r.get('base_currency_desc')
            r['liq'] = r['24h_vol_cmc'] / r['market_cap_calc'] if ok(r.get('24h_vol_cmc')) and ok(r.get('market_cap_calc')) and r['market_cap_calc'] > 0 else None
        p6, py, lq = rank(R, 'Perf.6M'), rank(R, 'Perf.Y'), rank(R, 'liq')
        tr = [(lambda a, b: 0.6 * a + 0.4 * b)(*trend(r)) for r in R]
        res['kripto'] = finish(R, [tr, [p6[i] for i in range(len(R))], [py[i] for i in range(len(R))], [lq[i] for i in range(len(R))]],
                               'Kripto', 'Piyasa değerine göre ilk 100 coin (sabit coinler ve 1 yıldan yeni coinler hariç)', '$', [('p6', 'Perf.6M'), ('py', 'Perf.Y'), ('liq', 'liq')])
    except Exception as e:  # noqa: BLE001
        print('kripto:', type(e).__name__, e, file=sys.stderr)
    # ---- Fonlar ve BES
    try:
        fj = get(RAW + 'fon/funds.json')
        nm = {r[0]: r[1] for r in fj['f']}
        typ = {r[0]: r[6] for r in fj['f']}
        sm = get(RAW + 'fon/fp/_sum.json').get('f') or {}
        fd = get(RAW + 'fon/fd/_sum.json').get('f') or {}
        def num(v):
            try:
                return float(v)
            except (TypeError, ValueError):
                return None
        last = max((str(v[0]) for v in sm.values() if v), default='')
        R = []
        for c, v in sm.items():
            if typ.get(c) == 'E' or c not in nm or not v or str(v[0]) != last or not (v[1] or 0) >= 100e6 or v[5] is None:
                continue
            f = fd.get(c) or []
            R.append({'_s': c, '_n': nm[c], 'y1': v[5], 'm1': v[3], 'fee': num(f[0]) if f else None, 'aum': v[1], 'rk': num(f[3]) if len(f) > 3 else None})
        if R:
            y1, m1, fe, au = rank(R, 'y1'), rank(R, 'm1'), rank(R, 'fee', True), rank(R, 'aum')
            res['fon'] = finish(R, [[y1[i] for i in range(len(R))], [m1[i] for i in range(len(R))], [fe[i] for i in range(len(R))], [au[i] for i in range(len(R))]],
                                'Fonlar (TEFAS)', f'100 milyon ₺ üstü yatırım fonları · {last} sonu KAP raporu', '₺',
                                [('y1', 'y1'), ('m1', 'm1'), ('fee', 'fee'), ('aum', 'aum'), ('rk', 'rk')])
        bd = get(RAW + 'fon/bes_d.json')
        R = []
        for c, y in (bd.get('y') or {}).items():
            if y is None or c not in nm or any(k in nm[c] for k in ('OKS', 'KATKI', 'BAŞLANGIÇ')):
                continue
            f = fd.get(c) or []
            R.append({'_s': c, '_n': nm[c], 'ytd': y, 'd1': (bd.get('c') or {}).get(c), 'fee': num(f[0]) if f else None, 'rk': num(f[3]) if len(f) > 3 else None})
        if R:
            yt, d1, fe = rank(R, 'ytd'), rank(R, 'd1'), rank(R, 'fee', True)
            rk = rank(R, 'rk', True)
            res['bes'] = finish(R, [[yt[i] for i in range(len(R))], [fe[i] for i in range(len(R))], [rk[i] for i in range(len(R))], [d1[i] for i in range(len(R))]],
                                'BES fonları', f'Gönüllü BES fonları (OKS, katkı ve başlangıç fonları hariç) · EGM {bd.get("d", "")}', '₺',
                                [('ytd', 'ytd'), ('fee', 'fee'), ('rk', 'rk'), ('d1', 'd1')])
    except Exception as e:  # noqa: BLE001
        print('fon/bes:', type(e).__name__, e, file=sys.stderr)
    if not res:
        print('güçlü görünenler: veri yok'); return
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    (out / 'guclu.json').write_text(json.dumps({'t': now.strftime('%Y-%m-%dT%H:%M'), 'm': res}, ensure_ascii=False, separators=(',', ':')))
    print('güçlü görünenler yazıldı:', ', '.join(f'{k} {v["N"]}' for k, v in res.items()))


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live'))
