"""Yılın özeti: her piyasa için yılbaşından bu yana endeks eğrisi, en çok yükselen ve düşen 20.
live/yil/<yıl>.json yazar (yalnız içinde bulunulan yıl; geçmiş yılların dosyalarına dokunmaz, böylece her yıl arşivde kalır)
ve live/yil/list.json'a yılları ekler. Kullanım: python3 -I scripts/year_review.py --out live"""
import datetime as dt
import json
import pathlib
import sys
import urllib.request

TVS = 'https://scanner.tradingview.com/'
RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/'
UA = 'Mozilla/5.0 (compatible; pvx-year)'
STABLE = {'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'USDE', 'USDS', 'PYUSD', 'USD1', 'BUSD', 'USDD', 'RLUSD', 'USDG', 'USD0', 'GUSD', 'EURC', 'XAUT', 'PAXG', 'BSC-USD', 'USDF', 'USDTB', 'SUSDE', 'BFUSD', 'USDX', 'OUSD', 'USDQ', 'AUSD', 'USDO', 'FRAX', 'LUSD', 'CRVUSD', 'GHO'}


# geçerli ve kullanımdaki ISO 4217 para birimleri (endeks birimleri, eski ve türev kodlar hariç)
ISO = set('''AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST YER ZAR ZMW ZWG'''.split())


def get(u, timeout=40):
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=timeout) as r:
        return json.loads(r.read())


def scan(market, payload):
    req = urllib.request.Request(TVS + market + '/scan', data=json.dumps(payload).encode(), headers={
        'User-Agent': UA, 'Content-Type': 'application/json', 'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'})
    with urllib.request.urlopen(req, timeout=90) as r:
        return [x['d'] for x in json.loads(r.read()).get('data') or []]


def r2(v):
    return round(float(v), 2)


def top(rows, n=20):
    """rows: [(sembol, ad, yüzde)] → (yükselen 20, düşen 20)"""
    rows = [x for x in rows if isinstance(x[2], (int, float)) and abs(x[2]) < 100000]
    up = sorted(rows, key=lambda x: -x[2])[:n]
    dn = sorted(rows, key=lambda x: x[2])[:n]
    f = lambda L: [[s, (nm or '')[:40], r2(v)] for s, nm, v in L]
    return f(up), f(dn), len(rows)


def curve(days, closes, year):
    """yılbaşından bu yana % değişim: [[gün, %], ...]; baz = önceki yılın son kapanışı"""
    y0 = (dt.date(year, 1, 1) - dt.date(1970, 1, 1)).days
    base, pts = None, []
    for d, c in zip(days, closes):
        if c is None:
            continue
        if d < y0:
            base = c
        elif base:
            pts.append([d, r2((c / base - 1) * 100)])
    return pts


def hist_days(j):
    d, out = j['d0'], []
    for i, c in enumerate(j['c']):
        if i:
            d += j['dd'][i - 1]
        out.append(d)
    return out, [float(x) if x is not None else None for x in j['c']]


def main(out, now_tr):
    year = now_tr.year
    res, ok = {}, []
    # ---- Borsa İstanbul: BIST 100 üyeleri
    try:
        b = json.loads((out / 'bist.json').read_text())
        mem = list(((b.get('ix') or {}).get('XU100') or {}).keys())
        names = b.get('n') or {}
        rows = scan('turkey', {'columns': ['name', 'Perf.YTD'], 'symbols': {'tickers': ['BIST:' + s for s in mem + ['XU100']]}})
        ix = next((v for s, v in rows if s == 'XU100'), None)
        u, d, n = top([(s, (names.get(s) or [s])[0], v) for s, v in rows if s != 'XU100'])
        cv = []
        p = out / 'bh' / 'XU100.json'
        if p.exists():
            cv = curve(*hist_days(json.loads(p.read_text())), year)
        res['bist'] = {'n': 'Borsa İstanbul', 'ix': 'BIST 100', 'iv': r2(ix) if ix is not None else None, 'cv': cv, 'up': u, 'dn': d, 'N': n, 'cur': '₺'}
        ok.append('bist')
    except Exception as e:  # noqa: BLE001
        print('bist yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # ---- ABD: Nasdaq-100 ve S&P 500 üyeleri
    try:
        rows = scan('america', {'columns': ['name', 'description', 'Perf.YTD', 'indexes'], 'filter': [{'left': 'type', 'operation': 'equal', 'right': 'stock'}],
                                'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'}, 'range': [0, 1500]})
        has = lambda r, k: any(isinstance(e, dict) and e.get('proname') == k for e in (r[3] or []))
        ivs = {x[0]: x[1] for x in scan('america', {'columns': ['name', 'Perf.YTD'], 'symbols': {'tickers': ['NASDAQ:QQQ', 'AMEX:SPY']}})}
        for key, idx, nm, etf in (('ndx', 'NASDAQ:NDX', 'Nasdaq-100', 'QQQ'), ('spx', 'SP:SPX', 'S&P 500', 'SPY')):
            seen, R = set(), []
            for r in rows:
                if has(r, idx) and r[0] not in seen:
                    seen.add(r[0]); R.append((r[0], r[1], r[2]))
            u, d, n = top(R)
            cv = []
            try:
                cv = curve(*hist_days(get(RAW + 'wh/' + etf + '.json')), year)
            except Exception as e:  # noqa: BLE001
                print(etf, 'eğrisi yok:', type(e).__name__, file=sys.stderr)
            res[key] = {'n': 'ABD · ' + nm, 'ix': nm, 'iv': r2(ivs[etf]) if ivs.get(etf) is not None else None, 'ivn': etf + ' ile', 'cv': cv, 'up': u, 'dn': d, 'N': n, 'cur': '$'}
            ok.append(key)
    except Exception as e:  # noqa: BLE001
        print('abd yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # ---- ETF: en büyük 500 ABD ETF'i
    try:
        rows = scan('america', {'columns': ['name', 'description', 'Perf.YTD'], 'filter': [{'left': 'typespecs', 'operation': 'has', 'right': ['etf']}],
                                'sort': {'sortBy': 'aum', 'sortOrder': 'desc'}, 'range': [0, 500]})
        u, d, n = top([(s, nm, v) for s, nm, v in rows])
        res['etf'] = {'n': 'ABD ETF’leri', 'ix': 'En büyük 500 ETF', 'iv': None, 'cv': [], 'up': u, 'dn': d, 'N': n, 'cur': '$'}
        ok.append('etf')
    except Exception as e:  # noqa: BLE001
        print('etf yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # ---- Kripto: piyasa değerine göre ilk 100 (sabit coinler hariç)
    try:
        rows = scan('coin', {'columns': ['base_currency', 'base_currency_desc', 'Perf.YTD'], 'sort': {'sortBy': 'market_cap_calc', 'sortOrder': 'desc'}, 'range': [0, 130]})
        R = [(s, nm, v) for s, nm, v in rows if s and s.upper() not in STABLE and not ('USD' in s.upper() and isinstance(v, (int, float)) and abs(v) < 3)][:100]
        btc = next((v for s, _, v in R if s == 'BTC'), None)
        u, d, n = top(R)
        cv = []
        try:
            k = get('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=400')
            cv = curve([int(x[0] // 86400000) for x in k], [float(x[4]) for x in k], year)
        except Exception as e:  # noqa: BLE001
            print('btc eğrisi yok:', type(e).__name__, file=sys.stderr)
        res['kripto'] = {'n': 'Kripto', 'ix': 'Bitcoin', 'iv': r2(btc) if btc is not None else None, 'cv': cv, 'up': u, 'dn': d, 'N': n, 'cur': '$'}
        ok.append('kripto')
    except Exception as e:  # noqa: BLE001
        print('kripto yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # ---- Döviz: doların para birimleri karşısında yılbaşından bu yana değişimi
    try:
        rows = scan('forex', {'columns': ['name', 'Perf.YTD', 'currency'], 'filter': [{'left': 'base_currency', 'operation': 'equal', 'right': 'USD'}, {'left': 'exchange', 'operation': 'equal', 'right': 'FX_IDC'}], 'range': [0, 800]})
        R, seen = [], set()
        for s_, v, q in rows:
            if not s_ or not s_.startswith('USD') or len(s_) != 6:
                continue
            q = s_[3:]
            if q in seen or q not in ISO or not isinstance(v, (int, float)) or v < -50:  # yalnız geçerli ISO para birimleri; sıfır atan paralar hariç
                continue
            seen.add(q); R.append(('USD/' + q, q, v))
        if len(R) >= 30:
            u, d, n = top(R)
            srt = sorted(R, key=lambda x: -x[2])
            tr = next((i + 1 for i, x in enumerate(srt) if x[1] == 'TRY'), None)
            upn = sum(1 for x in R if x[2] > 0)
            trv = next((x[2] for x in R if x[1] == 'TRY'), None)
            cv = []
            p = out / 'bh' / 'USDTRY.json'
            if p.exists():
                cv = curve(*hist_days(json.loads(p.read_text())), year)
            res['doviz'] = {'n': 'Döviz · doların yükselişi', 'ix': 'Dolar/TL', 'iv': r2(trv) if trv is not None else None, 'cv': cv, 'up': u, 'dn': d, 'N': n, 'cur': '',
                            'not': (f'Türk lirası {tr}. sırada · ' if tr else '') + f'Dolar {upn}/{n} para birimi karşısında yükseldi'}
            ok.append('doviz')
    except Exception as e:  # noqa: BLE001
        print('döviz yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # ---- Fonlar (TEFAS, aylık rapor) ve BES (EGM, günlük)
    try:
        fj = get(RAW + 'fon/funds.json')
        nm = {r[0]: r[1] for r in fj['f']}
        typ = {r[0]: r[6] for r in fj['f']}
        sm = get(RAW + 'fon/fp/_sum.json').get('f') or {}
        R, mon = [], ''
        for c, v in sm.items():
            if typ.get(c) == 'E' or not v or v[4] is None or not (v[1] or 0) >= 50e6:  # 50 milyon ₺ altı küçük fonlar dışarıda
                continue
            if str(v[0])[:4] != str(year):
                continue
            if c in nm:
                R.append((c, nm[c], v[4]))
            mon = max(mon, str(v[0]))
        if R:
            u, d, n = top(R)
            res['fon'] = {'n': 'Fonlar (TEFAS)', 'ix': 'Yatırım fonları', 'iv': None, 'cv': [], 'up': u, 'dn': d, 'N': n, 'cur': '₺', 'not': f'{mon} sonu KAP raporuna göre, 50 milyon ₺ üstü fonlar'}
            ok.append('fon')
        bd = get(RAW + 'fon/bes_d.json')
        if str(bd.get('d', ''))[:4] == str(year):
            R = [(c, nm.get(c, c), v) for c, v in (bd.get('y') or {}).items() if v is not None]
            u, d, n = top(R)
            res['bes'] = {'n': 'BES fonları', 'ix': 'Emeklilik fonları', 'iv': None, 'cv': [], 'up': u, 'dn': d, 'N': n, 'cur': '₺', 'not': f'EGM verisi, {bd.get("d")}'}
            ok.append('bes')
    except Exception as e:  # noqa: BLE001
        print('fon/bes yıl özeti:', type(e).__name__, e, file=sys.stderr)
    # yıl başında tarayıcının "yılbaşından bu yana" alanı ilk seansa kadar geçen yılı gösterir: bu yıl seansı olmayan piyasa yazılmaz
    if now_tr.month == 1:
        us_ok = bool((res.get('ndx') or {}).get('cv') or (res.get('spx') or {}).get('cv'))
        for k in ('bist', 'ndx', 'spx', 'etf', 'doviz'):
            if k in res and not ((us_ok if k == 'etf' else res[k].get('cv'))):
                del res[k]; ok = [x for x in ok if x != k]
    # yeni yılda henüz işlem günü yoksa (1 Ocak) yazma: geçen yılın dosyası olduğu gibi kalır
    if not any(res.get(k, {}).get('cv') for k in ('bist', 'ndx', 'kripto')):
        print('yıl özeti: bu yıl henüz işlem günü yok, yazılmadı'); return
    d = out / 'yil'
    d.mkdir(parents=True, exist_ok=True)
    (d / f'{year}.json').write_text(json.dumps({'y': year, 't': now_tr.strftime('%Y-%m-%dT%H:%M'), 'm': res}, ensure_ascii=False, separators=(',', ':')))
    lf = d / 'list.json'
    try:
        ys = json.loads(lf.read_text())
    except Exception:  # noqa: BLE001
        ys = []
    ys = sorted(set(ys) | {year} | {int(p.stem) for p in d.glob('[0-9][0-9][0-9][0-9].json')})
    lf.write_text(json.dumps(ys))
    print('yıl özeti yazıldı:', year, ', '.join(ok))


if __name__ == '__main__':
    o = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live')
    main(o, dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3))
