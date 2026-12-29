#!/usr/bin/env python3
"""VİOP vadeli işlem kontratları ve Borsa İstanbul opsiyonları (TradingView tarayıcısından, 15 dk gecikmeli).

Çıktı: <out>/viop.json
  t: güncelleme zamanı
  f: vadeli kontratlar [sembol, dayanak, ad, son, günlük %, hacim, açık pozisyon, vade (yyyymmdd), yüksek, düşük, para birimi]
  o: opsiyonlar {dayanak: [[vade, kullanım fiyatı, 'C'/'P', alış, satış, son, delta, gamma, theta, vega, örtük oynaklık], ...]}
  s: dayanak son fiyatları {dayanak: fiyat}
Varantlar TradingView'da yayımlanmadığı için yoktur.
"""
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

TVS = 'https://scanner.tradingview.com/'
HDR = {'User-Agent': 'Mozilla/5.0', 'Content-Type': 'application/json', 'Accept': 'application/json',
       'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'}


def scan(market, payload, tries=4):
    for i in range(tries):
        req = urllib.request.Request(TVS + market + '/scan', data=json.dumps(payload).encode(), headers=HDR)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                j = json.loads(r.read())
            return j.get('data') or []
        except (urllib.error.URLError, TimeoutError) as e:
            if i == tries - 1:
                raise
            print(f'{market}: yeniden deneniyor ({e})', file=sys.stderr)
            time.sleep(4 * (i + 1))
    return []


def rnd(v, n=4):
    return None if v is None else round(v, n)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else 'out')
    out.mkdir(parents=True, exist_ok=True)
    cols = ['name', 'description', 'close', 'change', 'volume', 'open_interest', 'expiration', 'high', 'low', 'currency', 'underlying_symbol']
    rows = scan('futures', {'filter': [{'left': 'exchange', 'operation': 'equal', 'right': 'BIST'}, {'left': 'subtype', 'operation': 'equal', 'right': 'dynamic'}],
                            'columns': cols, 'range': [0, 2000]})
    F = []
    for r in rows:
        d = dict(zip(cols, r['d']))
        if d['close'] is None or not d['expiration']:
            continue
        und = (d['underlying_symbol'] or '').replace('BIST:', '')
        F.append([d['name'], und, d['description'], d['close'], rnd(d['change'], 3), d['volume'] or 0, d['open_interest'] or 0,
                  int(d['expiration']), d['high'], d['low'], d['currency'] or 'TRY'])
    # opsiyonlar: vadeli kontratı olan hisseler ve BIST 30 endeksi
    unds = sorted({f[1] for f in F if f[1]} | {'XU030'})
    ocols = ['strike', 'option-type', 'expiration', 'bid', 'ask', 'close', 'delta', 'gamma', 'theta', 'vega', 'iv']
    O = {}
    for u in unds:
        try:
            rs = scan('options', {'filter': [{'left': 'type', 'operation': 'equal', 'right': 'option'}],
                                  'index_filters': [{'name': 'underlying_symbol', 'values': ['BIST:' + u]}], 'columns': ocols, 'range': [0, 1500]})
        except Exception as e:  # noqa: BLE001
            print(f'opsiyon alınamadı: {u} ({e})', file=sys.stderr)
            continue
        L = []
        for r in rs:
            d = dict(zip(ocols, r['d']))
            if d['strike'] is None or not d['expiration']:
                continue
            L.append([int(d['expiration']), d['strike'], 'C' if d['option-type'] == 'call' else 'P', d['bid'], d['ask'], d['close'],
                      rnd(d['delta']), rnd(d['gamma'], 6), rnd(d['theta']), rnd(d['vega']), rnd(d['iv'])])
        if L:
            O['XU030D' if u == 'XU030' else u] = sorted(L)
        time.sleep(0.3)
    # dayanak son fiyatları (hisseler ve endeksler)
    S = {}
    syms = sorted({f[1] for f in F if f[1]} | {'XU030'})
    try:
        rs = scan('turkey', {'symbols': {'tickers': ['BIST:' + s for s in syms]}, 'columns': ['close']})
        S = {r['s'].replace('BIST:', ''): r['d'][0] for r in rs if r['d'][0] is not None}
    except Exception as e:  # noqa: BLE001
        print(f'dayanak fiyatları alınamadı ({e})', file=sys.stderr)
    j = {'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'f': F, 'o': O, 's': S}
    (out / 'viop.json').write_text(json.dumps(j, separators=(',', ':')))
    print(f'VİOP: {len(F)} vadeli kontrat, {len(O)} dayanakta {sum(len(v) for v in O.values())} opsiyon, {len(S)} dayanak fiyatı', file=sys.stderr)


if __name__ == '__main__':
    main()
