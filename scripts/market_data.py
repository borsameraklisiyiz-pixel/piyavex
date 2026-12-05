"""PIYAVEX piyasa verisi (GitHub Actions, 'live' dalına yazar).

--live : tüm ABD hisse ve ETF'lerinin fiyatı, günlük değişimi, hacmi, piyasa değeri (Nasdaq, ~10 dk)
--perf : günlük kapanışları biriktirir (hist.json.gz), 1 hafta / 1-3-5-6 ay / yılbaşı / 1 yıl getirileri,
         7 günlük trend, 30 günlük ortalama hacim (göreceli hacim için) ve ABD enflasyonu (BLS)
Kaynaklar: Nasdaq (api.nasdaq.com), BLS. Yahoo ve Stooq GitHub sunucularını engellediği için kullanılmaz."""
import argparse
import bisect
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
HDR = {'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9',
       'Origin': 'https://www.nasdaq.com', 'Referer': 'https://www.nasdaq.com/'}
NQ = 'https://api.nasdaq.com/api/'
PERIODS = [('1H', 7), ('1A', 30), ('3A', 91), ('5A', 152), ('6A', 182), ('YB', None), ('1Y', 365)]
KEEP_DAYS = 400
# önce bunlar (karşılaştırma ve en çok bakılan ETF'ler), sonra hisseler piyasa değerine göre, en son diğer ETF'ler
PRIORITY = ['SPY', 'QQQ', 'DIA', 'IWM', 'GLD', 'SLV', 'PPLT', 'USO', 'BNO', 'TLT', 'IEF', 'VOO', 'IVV', 'VTI', 'VT', 'VEA', 'VWO',
            'SCHD', 'VUG', 'VTV', 'XLK', 'XLF', 'XLE', 'XLV', 'XLY', 'XLP', 'XLI', 'XLU', 'XLB', 'XLRE', 'XLC', 'SMH', 'SOXX',
            'ARKK', 'IBIT', 'FBTC', 'ETHA', 'TQQQ', 'SQQQ', 'SOXL', 'JEPI', 'JEPQ', 'BND', 'AGG', 'HYG', 'LQD', 'EEM', 'EFA',
            'GDX', 'IAU', 'SPLG', 'RSP', 'QQQM', 'MDY', 'IJH', 'IJR', 'VGT', 'VYM', 'DGRO', 'SPYD', 'COWZ', 'MAGS', 'KRE', 'XBI']


def get(url, tries=3, timeout=25):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HDR), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                time.sleep(4 * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(4 * (i + 1))
                continue
            raise


def num(v):
    try:
        return float(str(v).replace('$', '').replace(',', '').replace('%', '').strip())
    except (ValueError, TypeError):
        return None


def load_us():
    us = json.loads((ROOT / 'data/us.json').read_text())
    return [r for r in us if not any(r[0].endswith(x) for x in ('.WS', '.U', '.R', '.RT', '.W'))]


def nsym(s):
    return s.strip().replace('/', '.').upper()


# ---------------- anlık: fiyat, değişim, hacim ----------------
def screener():
    """q[sembol] = [fiyat, günlük %, hacim, piyasa değeri (mn $)]; ETF'ler için ayrıca 1 yıllık %."""
    q, e1y = {}, {}
    j = json.loads(get(NQ + 'screener/stocks?tableonly=true&limit=25000&download=true'))
    for r in j['data']['rows']:
        p = num(r.get('lastsale'))
        if p:
            mc = num(r.get('marketCap'))
            q[nsym(r['symbol'])] = [p, num(r.get('pctchange')) or 0, int(num(r.get('volume')) or 0), round(mc / 1e6) if mc else None]
    j = json.loads(get(NQ + 'screener/etf?tableonly=true&limit=25000&download=true'))
    d = j['data']
    rows = ((d.get('records') or {}).get('data') or d.get('data') or d).get('rows') or []
    for r in rows:
        p = num(r.get('lastSalePrice'))
        if p and r.get('symbol'):
            s = nsym(r['symbol'])
            q.setdefault(s, [p, num(r.get('percentageChange')) or 0, 0, None])
            y = num(r.get('oneYearPercentage'))
            if y is not None:
                e1y[s] = y
    return q, e1y


def index_quote(sym):
    try:
        d = json.loads(get(NQ + f'quote/{sym}/info?assetclass=index'))['data']['primaryData']
        return [num(d['lastSalePrice']), num(d['percentageChange'])]
    except Exception:  # noqa: BLE001
        return None


def live(out):
    q, e1y = screener()
    print('anlık fiyat:', len(q), 'sembol', file=sys.stderr)
    if len(q) < 3000:
        sys.exit('yeterli fiyat alınamadı')
    idx = {k: v for k in ('NDX', 'COMP', 'RUT') if (v := index_quote(k))}
    data = {'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'src': 'Nasdaq', 'q': q, 'e1y': e1y, 'idx': idx}
    (out / 'live.json').write_text(json.dumps(data, separators=(',', ':')))
    return q


# ---------------- geçmiş ----------------
class Hist:
    """Ortak tarih ekseni üzerinde günlük kapanışlar; hisseler için son 30 günün hacmi."""

    def __init__(self, f):
        self.f = f
        d = json.loads(gzip.decompress(f.read_bytes())) if f.exists() else {}
        self.dates = d.get('dates', [])
        self.c = d.get('c', {})
        self.v = d.get('v', {})        # sembol -> [[tarih, hacim], ...]
        self.pos = {x: i for i, x in enumerate(self.dates)}

    def _add_date(self, date):
        i = bisect.bisect_left(self.dates, date)
        self.dates.insert(i, date)
        for arr in self.c.values():
            if i <= len(arr):
                arr.insert(i, None)
        self.pos = {x: k for k, x in enumerate(self.dates)}

    def set(self, sym, date, close):
        if date not in self.pos:
            self._add_date(date)
        i = self.pos[date]
        arr = self.c.setdefault(sym, [])
        if len(arr) < len(self.dates):
            arr.extend([None] * (len(self.dates) - len(arr)))
        arr[i] = close

    def add_vol(self, sym, date, vol):
        lst = [x for x in self.v.get(sym, []) if x[0] != date] + [[date, vol]]
        self.v[sym] = sorted(lst)[-30:]

    def filled(self, sym):
        return sum(1 for x in self.c.get(sym, []) if x is not None)

    def save(self):
        cut = (dt.date.today() - dt.timedelta(days=KEEP_DAYS)).isoformat()
        k = bisect.bisect_left(self.dates, cut)
        if k:
            self.dates = self.dates[k:]
            for s in self.c:
                self.c[s] = self.c[s][k:]
        n = len(self.dates)
        for s in self.c:
            self.c[s] = (self.c[s] + [None] * n)[:n]
        self.f.write_bytes(gzip.compress(json.dumps({'dates': self.dates, 'c': self.c, 'v': self.v}, separators=(',', ':')).encode(), 6))


def nasdaq_history(sym, etf, start):
    url = (NQ + f'quote/{urllib.parse.quote(sym.replace(".", "/"))}/historical?assetclass={"etf" if etf else "stocks"}'
           f'&fromdate={start}&todate={dt.date.today().isoformat()}&limit=9999')
    j = json.loads(get(url, tries=2))
    rows = (((j.get('data') or {}).get('tradesTable') or {}).get('rows')) or []
    out = []
    for r in rows:
        m, d, y = r['date'].split('/')
        c = num(r.get('close'))
        if c:
            out.append((f'{y}-{m}-{d}', c, int(num(r.get('volume')) or 0)))
    return sorted(out)


def backfill(h, us, minutes):
    """Geçmişi eksik sembollerin son 400 gününü Nasdaq'tan alır (süre sınırlı, piyasa değerine göre sırayla)."""
    pri = {s: i for i, s in enumerate(PRIORITY)}
    order = sorted(us, key=lambda r: (pri.get(r[0], 1e4), -(r[5] or 0) if r[3] == 'H' else 0, r[3]))
    todo = [r for r in order if h.filled(r[0]) < 150 and not h.v.get('_skip_' + r[0])]
    start = (dt.date.today() - dt.timedelta(days=KEEP_DAYS)).isoformat()
    deadline = time.monotonic() + minutes * 60
    done = fail = empty = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for i in range(0, len(todo), 60):
            if time.monotonic() > deadline:
                break
            part = todo[i:i + 60]
            futs = {ex.submit(nasdaq_history, r[0], r[3] == 'E', start): r for r in part}
            for f in cf.as_completed(futs):
                r = futs[f]
                try:
                    rows = f.result()
                except Exception:  # noqa: BLE001
                    fail += 1
                    continue
                if len(rows) < 150:
                    h.v['_skip_' + r[0]] = [[dt.date.today().isoformat(), len(rows)]]   # yeni ya da işlem görmeyen: bir daha sorma
                    empty += 1
                for d, c, v in rows:
                    h.set(r[0], d, c)
                    if r[3] == 'H' and d >= (dt.date.today() - dt.timedelta(days=45)).isoformat():
                        h.add_vol(r[0], d, v)
                done += 1
    print(f'geçmiş: {done} sembol alındı ({empty} kısa), {fail} hata, kalan {max(0, len(todo) - done - fail)}', file=sys.stderr)


def ret_since(dates, arr, when, last):
    """when tarihinde ya da öncesindeki son kapanıştan bugüne getiri (%)."""
    i = bisect.bisect_right(dates, when) - 1
    while i >= 0 and arr[i] is None:
        i -= 1
    if i < 0 or not arr[i]:
        return None
    return round((last / arr[i] - 1) * 100, 2)


def bls_cpi():
    try:
        j = json.loads(get('https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0'))
        rows = j['Results']['series'][0]['data']
        return sorted([f"{r['year']}-{r['period'][1:]}", float(r['value'])] for r in rows if r['period'].startswith('M') and r['period'] != 'M13')
    except Exception as e:  # noqa: BLE001
        print('TÜFE alınamadı:', e, file=sys.stderr)
        return []


def perf(out, q, minutes):
    us = load_us()
    h = Hist(out / 'hist.json.gz')
    today = dt.date.today()
    now_utc = dt.datetime.now(dt.timezone.utc)
    # kapanıştan sonra (TSİ ~23:00+) bugünün kapanışı anlık veriden eklenir
    if q and today.weekday() < 5 and now_utc.hour >= 21:
        d = today.isoformat()
        for s, v in q.items():
            if s in h.c:
                h.set(s, d, v[0])
                if v[2] and s in h.v:
                    h.add_vol(s, d, v[2])
    backfill(h, us, minutes)
    when = {k: (f'{today.year - 1}-12-31' if days is None else (today - dt.timedelta(days=days)).isoformat()) for k, days in PERIODS}
    a, sp, av = {}, {}, {}
    n = len(h.dates)
    for s, arr in h.c.items():
        arr = (arr + [None] * n)[:n]
        pts = [c for c in arr if c is not None]
        if len(pts) < 2:
            continue
        last = q[s][0] if q and s in q else pts[-1]
        a[s] = [ret_since(h.dates, arr, when[k], last) for k, _ in PERIODS]
        sp[s] = [round(c, 4) for c in pts[-8:]]
    for s, lst in h.v.items():
        vols = [x[1] for x in lst if not s.startswith('_') and x[1]]
        if len(vols) >= 5:
            av[s] = round(sum(vols[-30:]) / len(vols[-30:]))
    h.save()
    t = now_utc.strftime('%Y-%m-%dT%H:%MZ')
    (out / 'perf.json').write_text(json.dumps({'t': t, 'periods': [k for k, _ in PERIODS], 'dates': when, 'a': a, 'av': av,
                                               'cpi': bls_cpi()}, separators=(',', ':')))
    (out / 'spark.json').write_text(json.dumps({'t': t, 'sp': sp}, separators=(',', ':')))
    print('performans:', len(a), 'sembol', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--live', action='store_true')
    ap.add_argument('--perf', action='store_true')
    ap.add_argument('--out', default='live')
    ap.add_argument('--minutes', type=float, default=30, help='geçmiş doldurma için en fazla dakika')
    ap.add_argument('--limit', type=int, help='(kullanılmıyor)')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    q = live(out) if a.live else None
    if a.perf:
        if q is None:
            try:
                q, _ = screener()
            except Exception as e:  # noqa: BLE001
                print('anlık veri yok:', e, file=sys.stderr)
                q = {}
        perf(out, q, a.minutes)


if __name__ == '__main__':
    main()
