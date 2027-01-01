"""ABD hisseleri için özet finansallar (SEC XBRL companyfacts).

Tarayıcı SEC'e doğrudan bağlanamadığı için (CORS izni yok) sitedeki "özet finansallar"
bölümünün kullandığı kalemler burada toplanır: data/fin/<SEMBOL>.json
Yalnızca 10-Q / 10-K raporlarının dolar değerleri, son ~4 yıl.

Kullanım (yalnızca GitHub iş akışında): SEC_UA="..." python3 -I scripts/us_fin.py --n 300
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'fin'
UA = os.environ.get('SEC_UA', '').strip()
TAGS = ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'GrossProfit',
        'OperatingIncomeLoss', 'NetIncomeLoss', 'ProfitLoss', 'AssetsCurrent', 'Assets',
        'CashAndCashEquivalentsAtCarryingValue', 'LongTermDebtNoncurrent', 'LongTermDebt', 'StockholdersEquity',
        'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest']
_last = [0.0]


def get(url, tries=4):
    for i in range(tries):
        wait = 0.13 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (403, 429, 500, 502, 503) and i < tries - 1:
                time.sleep(2 + 4 * i)
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(2 + 4 * i)
                continue
            raise
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--n', type=int, default=300, help='piyasa değeri en büyük kaç hisse')
    ap.add_argument('--max-age', type=float, default=6, help='dosya bundan yeniyse (gün) atla')
    ap.add_argument('--minutes', type=float, default=8)
    a = ap.parse_args()
    if not re.search(r'\S+@\S+\.\S+', UA):
        sys.exit('SEC_UA gerekli')
    OUT.mkdir(parents=True, exist_ok=True)
    cik = json.loads((ROOT / 'data' / 'cik.json').read_text())
    us = json.loads((ROOT / 'data' / 'us.json').read_text())
    syms = [r[0] for r in us if len(r) > 3 and r[3] == 'H'][:a.n]
    cut = (dt.date.today() - dt.timedelta(days=4 * 365 + 60)).isoformat()
    stop = time.monotonic() + a.minutes * 60
    done = skip = err = 0
    for s in syms:
        if time.monotonic() > stop:
            break
        c = cik.get(s)
        if not c:
            continue
        fp = OUT / (re.sub(r'[./]', '-', s).upper() + '.json')
        if fp.exists() and time.time() - fp.stat().st_mtime < a.max_age * 86400:
            try:
                if (dt.datetime.now(dt.timezone.utc) - dt.datetime.strptime(json.loads(fp.read_text())['t'], '%Y-%m-%d').replace(tzinfo=dt.timezone.utc)).days < a.max_age:
                    skip += 1
                    continue
            except Exception:  # noqa: BLE001
                pass
        try:
            raw = get('https://data.sec.gov/api/xbrl/companyfacts/CIK%010d.json' % int(c))
            if not raw:
                continue
            g = (json.loads(raw).get('facts') or {}).get('us-gaap') or {}
            out = {}
            for t in TAGS:
                u = ((g.get(t) or {}).get('units') or {}).get('USD') or []
                L = [{k: x[k] for k in ('start', 'end', 'val', 'form') if k in x} for x in u
                     if re.match(r'10-[QK]', x.get('form', '')) and x.get('end', '') >= cut and x.get('val') is not None]
                if L:
                    seen, dd = set(), []
                    for x in L:
                        k = (x.get('start'), x['end'])
                        if k in seen:
                            continue
                        seen.add(k)
                        dd.append(x)
                    out[t] = dd
            if out:
                fp.write_text(json.dumps({'t': dt.date.today().isoformat(), 'u': out}, separators=(',', ':')))
                done += 1
        except Exception as e:  # noqa: BLE001
            err += 1
            print('finansal atlandı:', s, repr(e)[:120], file=sys.stderr)
    print(f'özet finansallar: {done} yazıldı, {skip} güncel, {err} hata', file=sys.stderr)


if __name__ == '__main__':
    main()
