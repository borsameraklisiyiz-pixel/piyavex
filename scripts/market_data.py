"""PIYAVEX piyasa verisi: tüm ABD hisse ve ETF'lerinin fiyatı, günlük değişimi, hacmi (canlı, ~10 dk)
ve 1-3-5 ay / 1 yıllık performansı (günlük). Ayrıca altın, gümüş, bitcoin, dolar/TL ve ABD enflasyonu.

Kullanım:
  python3 scripts/market_data.py --live --out live      # live/live.json
  python3 scripts/market_data.py --perf --out live      # live/perf.json
Kaynaklar: Yahoo Finance (fiyat, geçmiş), Nasdaq (yedek), FRED (ABD TÜFE)."""
import argparse
import datetime as dt
import http.cookiejar
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 PIYAVEX'
# karşılaştırma varlıkları: site adı -> Yahoo sembolü
REF = {'ALTIN': 'GC=F', 'GUMUS': 'SI=F', 'USDTRY': 'TRY=X', 'BTC': 'BTC-USD', 'SPX': '^GSPC', 'NDX': '^NDX'}
PERIODS = [('1A', 30), ('3A', 91), ('5A', 152), ('1Y', 365)]

opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
opener.addheaders = [('User-Agent', UA), ('Accept', 'application/json,text/plain,*/*'), ('Accept-Language', 'en-US,en;q=0.9')]
CRUMB = [None]


def get(url, tries=3, timeout=20):
    for i in range(tries):
        try:
            with opener.open(url, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                time.sleep(3 * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(3 * (i + 1))
                continue
            raise


def crumb():
    if CRUMB[0] is None:
        CRUMB[0] = ''
        try:
            try:
                opener.open('https://fc.yahoo.com', timeout=15)
            except urllib.error.HTTPError:
                pass   # 404 döner ama çerezi verir
            CRUMB[0] = get('https://query1.finance.yahoo.com/v1/test/getcrumb').decode().strip()
        except Exception as e:  # noqa: BLE001
            print('Yahoo oturumu açılamadı:', e, file=sys.stderr)
    return CRUMB[0]


def ysym(s):
    return s.replace('.', '-').replace('/', '-')


def load_us():
    us = json.loads((ROOT / 'data/us.json').read_text())
    # varant, hak ve birim (unit) kağıtları dışarıda
    return [r for r in us if not any(r[0].endswith(x) for x in ('.WS', '.U', '.R', '.RT', '.W'))]


# ---------------- canlı fiyat, değişim, hacim ----------------
def yahoo_quotes(syms):
    c = crumb()
    if not c:
        return {}
    out, back = {}, {ysym(s): s for s in syms}
    ys = list(back)
    for i in range(0, len(ys), 150):
        part = ys[i:i + 150]
        url = ('https://query1.finance.yahoo.com/v7/finance/quote?symbols=' + urllib.parse.quote(','.join(part)) +
               '&fields=regularMarketPrice,regularMarketChangePercent,regularMarketVolume,regularMarketTime,marketState'
               '&crumb=' + urllib.parse.quote(c))
        try:
            res = json.loads(get(url))['quoteResponse']['result']
        except Exception as e:  # noqa: BLE001
            print('Yahoo fiyat parçası atlandı', i, e, file=sys.stderr)
            continue
        for q in res:
            s = back.get(q.get('symbol'))
            p = q.get('regularMarketPrice')
            if s and p:
                out[s] = [round(p, 4), round(q.get('regularMarketChangePercent') or 0, 2), int(q.get('regularMarketVolume') or 0)]
                if q.get('marketState'):
                    out.setdefault('_state', q['marketState'])
        time.sleep(0.25)
    return out


def num(v):
    try:
        return float(str(v).replace('$', '').replace(',', '').replace('%', '').strip() or 'x')
    except ValueError:
        return None


def nasdaq_quotes():
    """Yedek kaynak: Nasdaq hisse tarayıcısı (tek istekte tüm hisseler)."""
    out = {}
    try:
        j = json.loads(get('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=25000&download=true'))
        for r in j['data']['rows']:
            p = num(r.get('lastsale'))
            if p:
                out[r['symbol'].strip().replace('/', '.')] = [p, num(r.get('pctchange')) or 0, int(num(r.get('volume')) or 0)]
    except Exception as e:  # noqa: BLE001
        print('Nasdaq hisse listesi alınamadı:', e, file=sys.stderr)
    try:
        j = json.loads(get('https://api.nasdaq.com/api/screener/etf?tableonly=true&limit=25000&download=true'))
        rows = (j['data'].get('data') or j['data']).get('rows') or []
        for r in rows:
            p = num(r.get('lastSalePrice'))
            if p and r.get('symbol'):
                out.setdefault(r['symbol'].strip(), [p, num(r.get('percentageChange')) or 0, 0])
    except Exception as e:  # noqa: BLE001
        print('Nasdaq ETF listesi alınamadı:', e, file=sys.stderr)
    return out


def live(out_dir):
    us = load_us()
    syms = [r[0] for r in us]
    q = yahoo_quotes(syms)
    src = 'Yahoo Finance'
    if len(q) < len(syms) * 0.5:
        nq = nasdaq_quotes()
        for k, v in nq.items():
            q.setdefault(k, v)
        src = 'Nasdaq' if len(nq) > len(q) / 2 else src
    state = q.pop('_state', '')
    print('canlı fiyat:', len(q), 'sembol, kaynak', src, file=sys.stderr)
    if len(q) < 1000:
        sys.exit('yeterli fiyat alınamadı')
    data = {'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'src': src, 'state': state, 'q': q}
    (out_dir / 'live.json').write_text(json.dumps(data, separators=(',', ':')))


# ---------------- geçmiş performans ----------------
def spark(ysyms):
    """Yahoo spark: 20 sembol için 1 yıllık günlük kapanışlar."""
    url = 'https://query1.finance.yahoo.com/v8/finance/spark?symbols=' + urllib.parse.quote(','.join(ysyms)) + '&range=1y&interval=1d'
    c = crumb()
    if c:
        url += '&crumb=' + urllib.parse.quote(c)
    j = json.loads(get(url))
    out = {}
    if 'spark' in j:   # eski biçim
        for r in j['spark'].get('result') or []:
            resp = (r.get('response') or [{}])[0]
            out[r['symbol']] = (resp.get('timestamp') or [], ((resp.get('indicators') or {}).get('quote') or [{}])[0].get('close') or [])
    else:
        for s, v in j.items():
            if isinstance(v, dict):
                out[s] = (v.get('timestamp') or [], v.get('close') or [])
    return out


def chart(ysym_):
    j = json.loads(get(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(ysym_)}?range=1y&interval=1d'))
    r = j['chart']['result'][0]
    return r.get('timestamp') or [], ((r.get('indicators') or {}).get('quote') or [{}])[0].get('close') or []


def at_or_before(ts, cl, when):
    """Verilen günde ya da öncesindeki son kapanış."""
    best = None
    for t, c in zip(ts, cl):
        if c is None:
            continue
        if t <= when:
            best = c
        else:
            break
    return best


def points(ts, cl, now):
    pts = [c for c in cl if c is not None]
    if not pts:
        return None
    last = pts[-1]
    res = [round(last, 4)]
    for _, days in PERIODS:
        p = at_or_before(ts, cl, now - days * 86400)
        res.append(round(p, 4) if p else None)
    return res


def cpi():
    """FRED: ABD tüketici fiyat endeksi (aylık)."""
    try:
        raw = get('https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL').decode()
        rows = [line.split(',') for line in raw.strip().splitlines()[1:]]
        return [[d, float(v)] for d, v in rows if v not in ('.', '')][-30:]
    except Exception as e:  # noqa: BLE001
        print('TÜFE alınamadı:', e, file=sys.stderr)
        return []


def perf(out_dir, limit=None):
    us = load_us()
    syms = [r[0] for r in us][:limit]
    now = time.time()
    back = {ysym(s): s for s in syms}
    a, ref = {}, {}
    ys = list(back)
    ok = fail = 0
    for i in range(0, len(ys), 20):
        part = ys[i:i + 20]
        try:
            got = spark(part)
        except Exception as e:  # noqa: BLE001
            print('spark hatası', i, e, file=sys.stderr)
            got = {}
            fail += 1
            if fail > 25 and ok == 0:
                break
        else:
            ok += 1
        for y, (ts, cl) in got.items():
            p = points(ts, cl, now)
            if p and y in back:
                a[back[y]] = p
        time.sleep(0.3)
    print('geçmiş fiyat:', len(a), '/', len(syms), file=sys.stderr)
    if len(a) < len(syms) * 0.3:   # spark çalışmadıysa en büyük şirketleri tek tek al
        top = sorted(us, key=lambda r: -(r[5] or 0))[:1500]
        for r in top:
            if r[0] in a:
                continue
            try:
                p = points(*chart(ysym(r[0])), now)
                if p:
                    a[r[0]] = p
            except Exception:  # noqa: BLE001
                pass
            time.sleep(0.2)
        print('tek tek tamamlandı:', len(a), file=sys.stderr)
    for k, y in REF.items():
        try:
            p = points(*chart(y), now)
            if p:
                ref[k] = p
        except Exception as e:  # noqa: BLE001
            print('karşılaştırma varlığı alınamadı', k, e, file=sys.stderr)
    if len(a) < 500:
        sys.exit('yeterli geçmiş fiyat alınamadı')
    dates = {k: dt.datetime.fromtimestamp(now - d * 86400, dt.timezone.utc).strftime('%Y-%m-%d') for k, d in PERIODS}
    data = {'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'periods': [k for k, _ in PERIODS], 'dates': dates,
            'a': a, 'ref': ref, 'cpi': cpi()}
    (out_dir / 'perf.json').write_text(json.dumps(data, separators=(',', ':')))


def probe():
    """Kaynakları tek tek dener (hızlı tanı)."""
    tests = [
        ('nasdaq hist AAPL', lambda u='https://api.nasdaq.com/api/quote/AAPL/historical?assetclass=stocks&fromdate=2025-11-01&todate=2026-12-05&limit=9999': get(u, tries=1)[:500]),
        ('nasdaq hist SPY', lambda u='https://api.nasdaq.com/api/quote/SPY/historical?assetclass=etf&fromdate=2026-11-01&todate=2026-12-05&limit=9999': get(u, tries=1)[:500]),
        ('nasdaq SPX', lambda u='https://api.nasdaq.com/api/quote/SPX/info?assetclass=index': get(u, tries=1)[:500]),
        ('nasdaq NDX', lambda u='https://api.nasdaq.com/api/quote/NDX/info?assetclass=index': get(u, tries=1)[:500]),
        ('nasdaq DJI', lambda u='https://api.nasdaq.com/api/quote/DJI/info?assetclass=index': get(u, tries=1)[:500]),
        ('nasdaq INDU', lambda u='https://api.nasdaq.com/api/quote/INDU/info?assetclass=index': get(u, tries=1)[:500]),
        ('nasdaq gold', lambda u='https://api.nasdaq.com/api/quote/GC%3ACMX/info?assetclass=commodities': get(u, tries=1)[:500]),
        ('nasdaq silver', lambda u='https://api.nasdaq.com/api/quote/SI%3ACMX/info?assetclass=commodities': get(u, tries=1)[:500]),
        ('nasdaq plat', lambda u='https://api.nasdaq.com/api/quote/PL%3ANMX/info?assetclass=commodities': get(u, tries=1)[:500]),
        ('nasdaq wti', lambda u='https://api.nasdaq.com/api/quote/CL%3ANMX/info?assetclass=commodities': get(u, tries=1)[:500]),
        ('nasdaq brent', lambda u='https://api.nasdaq.com/api/quote/BZ%3ANMX/info?assetclass=commodities': get(u, tries=1)[:500]),
        ('nasdaq gold hist', lambda u='https://api.nasdaq.com/api/quote/GC%3ACMX/historical?assetclass=commodities&fromdate=2026-11-20&todate=2026-12-05&limit=50': get(u, tries=1)[:500]),
        ('nasdaq SPX hist', lambda u='https://api.nasdaq.com/api/quote/SPX/historical?assetclass=index&fromdate=2026-11-20&todate=2026-12-05&limit=50': get(u, tries=1)[:500]),
        ('nasdaq usdtry', lambda u='https://api.nasdaq.com/api/quote/USDTRY/info?assetclass=currencies': get(u, tries=1)[:500]),
        ('nasdaq summary AAPL', lambda u='https://api.nasdaq.com/api/quote/AAPL/summary?assetclass=stocks': get(u, tries=1)[:500]),
        ('nasdaq summary SPY', lambda u='https://api.nasdaq.com/api/quote/SPY/summary?assetclass=etf': get(u, tries=1)[:500]),
        ('nasdaq stocks dl', lambda u='https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=2&download=true': get(u, tries=1)[:500]),
        ('bls cpi', lambda u='https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0': get(u, tries=1)[:500]),
        ('treasury', lambda u='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv': get(u, tries=1)[:500]),
        ('tcmb', lambda u='https://www.tcmb.gov.tr/kurlar/today.xml': get(u, tries=1)[:500]),
    ]
    for name, f in tests:
        t0 = time.time()
        try:
            r = f()
            print(f'OK  {name} ({time.time() - t0:.1f}s):', r if isinstance(r, str) else r.decode('utf-8', 'replace'), file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print(f'ERR {name} ({time.time() - t0:.1f}s):', repr(e)[:300], file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--live', action='store_true')
    ap.add_argument('--perf', action='store_true')
    ap.add_argument('--out', default='live')
    ap.add_argument('--limit', type=int, help='deneme için sembol sayısı')
    ap.add_argument('--probe', action='store_true')
    a = ap.parse_args()
    if a.probe:
        probe()
        return
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    if a.live:
        live(out)
    if a.perf:
        perf(out, a.limit)


if __name__ == '__main__':
    main()
