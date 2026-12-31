"""Değerinin altında işlem görenler: üç açık yöntemle "adil değer" tahmini ve iskonto.
1) Graham sayısı      √(22,5 × hisse başı kâr × hisse başı özsermaye)
2) Sektör çarpanları  fiyat × ½ (sektör medyan F/K ÷ F/K + sektör medyan PD/DD ÷ PD/DD)
3) Analist hedefi     analistlerin ortalama hedef fiyatı (en az 3 analist varsa)
Adil değer = mevcut yöntemlerin medyanı (analist hedefi varsa en fazla onun %25 üstü). Yalnız kâr eden (F/K ≥ 3: tek seferlik kârla aşırı düşük F/K elenir), özsermayesi artı ve özsermaye kârlılığı ≥ %5 olan şirketler.
live/ucuz.json yazar. Kullanım: python3 -I scripts/value.py --out live"""
import datetime as dt
import json
import math
import pathlib
import statistics
import sys
import urllib.request

TVS = 'https://scanner.tradingview.com/'
UA = 'Mozilla/5.0 (compatible; pvx-value)'
COLS = ['name', 'description', 'close', 'earnings_per_share_basic_ttm', 'book_value_per_share_fq', 'price_earnings_ttm', 'price_book_fq',
        'return_on_equity', 'price_target_average', 'recommendation_total', 'sector', 'market_cap_basic', 'dividends_yield_current', 'debt_to_equity_fq', 'average_volume_10d_calc']
N_OUT = 40


def scan(market, payload):
    req = urllib.request.Request(TVS + market + '/scan', data=json.dumps(payload).encode(), headers={
        'User-Agent': UA, 'Content-Type': 'application/json', 'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'})
    with urllib.request.urlopen(req, timeout=90) as r:
        cols = payload['columns']
        return [dict(zip(cols, x['d'])) for x in json.loads(r.read()).get('data') or []]


def ok(v):
    return isinstance(v, (int, float)) and v == v and math.isfinite(v)


def r2(v, d=2):
    return round(v, d) if ok(v) else None


def value(rows, min_cap, nmap=None):
    R = [r for r in rows if ok(r.get('close')) and r['close'] > 0 and ok(r.get('price_earnings_ttm')) and 3 <= r['price_earnings_ttm'] < 200
         and ok(r.get('price_book_fq')) and 0 < r['price_book_fq'] < 100 and ok(r.get('return_on_equity')) and r['return_on_equity'] >= 5
         and ok(r.get('market_cap_basic')) and r['market_cap_basic'] >= min_cap]
    sec = {}
    for r in R:
        sec.setdefault(r.get('sector') or '-', []).append(r)
    med = {k: (statistics.median(x['price_earnings_ttm'] for x in v), statistics.median(x['price_book_fq'] for x in v), len(v)) for k, v in sec.items()}
    out = []
    for r in R:
        p, pe, pb = r['close'], r['price_earnings_ttm'], r['price_book_fq']
        g = p * math.sqrt(22.5 / (pe * pb))                       # Graham: kur birimi gerektirmez (oranlardan)
        mpe, mpb, n = med[r.get('sector') or '-']
        s = p * (mpe / pe + mpb / pb) / 2 if n >= 5 else None     # en az 5 şirketli sektörde
        a = r['price_target_average'] if ok(r.get('price_target_average')) and (r.get('recommendation_total') or 0) >= 3 else None
        M = [v for v in (g, s, a) if ok(v) and v > 0]
        if len(M) < 2:
            continue
        fair = statistics.median(M)
        if a is not None:
            fair = min(fair, a * 1.25)                            # temkin: analist hedefinin en fazla %25 üstü
        up = (fair / p - 1) * 100
        k = sum((v / p - 1) * 100 >= 15 for v in M)               # kaç yöntem en az %15 iskonto görüyor
        if up < 15 or k < 2 or (a is not None and (a / p - 1) * 100 < 0):
            continue  # analistler fiyatın altında hedef veriyorsa alma
        nm = (nmap.get(r['name']) or [r.get('description') or ''])[0] if nmap else r.get('description') or ''
        out.append([r['name'], nm, r2(p), r2(fair), r2(up, 1), k, len(M), r2(g), r2(s), r2(a), r2(pe, 1), r2(pb, 2),
                    r2(r['return_on_equity'], 1), r2(r.get('dividends_yield_current'), 1), r.get('sector') or '', r2(mpe, 1), r2(mpb, 2)])
    # aynı şirketin farklı hisse sınıfları (KRDMA/B/D gibi): en çok işlem göreni kalsın
    vol = {r['name']: r.get('average_volume_10d_calc') or 0 for r in R}
    best = {}
    for x in out:
        key = (x[7], x[8], x[9])
        if key not in best or vol.get(x[0], 0) * x[2] > vol.get(best[key][0], 0) * best[key][2]:
            best[key] = x
    out = list(best.values())
    out.sort(key=lambda x: (-x[5], -min(x[4], 150)))
    return out[:N_OUT], len(R), med


def fmap(rows, med):
    """Hisse sayfası için her şirketin adil değer bileşenleri: SYM -> [graham, sektör, analist, analist sayısı, F/K, PD/DD, ROE, sektör F/K, sektör PD/DD, durum, fiyat].
    durum: '' hesaplandı, 'z' zarar ediyor, 'o' özsermaye eksi, 'v' veri yok. Değerler tarama anındaki fiyata göre mutlak tutardır."""
    M = {}
    for r in rows:
        p, pe, pb = r.get('close'), r.get('price_earnings_ttm'), r.get('price_book_fq')
        if not ok(p) or p <= 0:
            continue
        a = r['price_target_average'] if ok(r.get('price_target_average')) and (r.get('recommendation_total') or 0) >= 3 else None
        mpe, mpb, n = med.get(r.get('sector') or '-', (None, None, 0))
        st, g, sv = '', None, None
        if not ok(pb) or pb <= 0:
            st = 'o' if ok(pb) else 'v'
        elif not ok(pe) or pe <= 0:
            st = 'z' if ok(r.get('earnings_per_share_basic_ttm')) and r['earnings_per_share_basic_ttm'] < 0 else 'v'
        else:
            g = p * math.sqrt(22.5 / (pe * pb))
            if n >= 5:
                sv = p * (mpe / pe + mpb / pb) / 2
        M[r['name']] = [r2(g), r2(sv), r2(a), r.get('recommendation_total') or 0, r2(pe, 1), r2(pb, 2), r2(r.get('return_on_equity'), 1),
                        r2(mpe, 1) if n >= 5 else None, r2(mpb, 2) if n >= 5 else None, st, r2(p)]
    return M


def main(out):
    res, adil = {}, {}
    try:
        b = json.loads((out / 'bist.json').read_text())
        syms = [s for s, v in (b.get('q') or {}).items() if v and v[0] is not None and not s.startswith('X')]
        rows = scan('turkey', {'columns': COLS, 'symbols': {'tickers': ['BIST:' + s for s in syms]}})
        L, n, med = value(rows, 10e9, b.get('n') or {})
        adil['bist'] = fmap(rows, med)
        res['bist'] = {'n': 'Borsa İstanbul', 'cur': '₺', 'N': n, 'L': L}
    except Exception as e:  # noqa: BLE001
        print('bist:', type(e).__name__, e, file=sys.stderr)
    try:
        rows = scan('america', {'columns': COLS + ['indexes'], 'filter': [{'left': 'type', 'operation': 'equal', 'right': 'stock'}],
                                'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'}, 'range': [0, 1500]})
        seen, R = set(), []
        for r in rows:
            if r['name'] not in seen and any(isinstance(e, dict) and e.get('proname') == 'SP:SPX' for e in (r.get('indexes') or [])):
                seen.add(r['name']); R.append(r)
        L, n, med = value(R, 0)
        adil['us'] = fmap(rows, med)
        res['us'] = {'n': 'ABD (S&P 500)', 'cur': '$', 'N': n, 'L': L}
    except Exception as e:  # noqa: BLE001
        print('abd:', type(e).__name__, e, file=sys.stderr)
    if not res:
        print('değer taraması: veri yok'); return
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    (out / 'adil.json').write_text(json.dumps({'t': now.strftime('%Y-%m-%dT%H:%M'), 'm': adil}, ensure_ascii=False, separators=(',', ':')))
    (out / 'ucuz.json').write_text(json.dumps({'t': now.strftime('%Y-%m-%dT%H:%M'), 'm': res}, ensure_ascii=False, separators=(',', ':')))
    print('değer taraması yazıldı:', ', '.join(f'{k} {len(v["L"])}/{v["N"]}' for k, v in res.items()))


if __name__ == '__main__':
    _out = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live')
    try:
        main(_out)
    finally:  # kurum karnesi (ABD hedef fiyat geçmişi): aynı adımda kısa bütçeyle
        import subprocess
        try:
            subprocess.run([sys.executable, '-I', str(pathlib.Path(__file__).with_name('us_targets.py')), '--out', str(_out)], timeout=170, check=False)
        except Exception as e:  # noqa: BLE001
            print('kurum karnesi alınamadı:', type(e).__name__)
