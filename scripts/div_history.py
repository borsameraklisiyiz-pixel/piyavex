#!/usr/bin/env python3
"""Temettü geçmişi: temettü veren BIST ve ABD hisseleri ile ABD ETF'leri için son 5 yılın dağıtımları.

Kaynak: Yahoo Finance grafik servisi (events=div). Tutarlar brüt, hisse başı ve bölünmelere göre düzeltilmiştir.
Temettü veren semboller, market_data.py'nin yazdığı live dalındaki fund.json / bist_fund.json'dan seçilir.

Çıktı: <out>/div.json = {t, u: {SYM: [[gün (1970'ten), tutar], ...]}, b: {...}, e: {...}, at: {SYM: son güncelleme günü}}
Her çalışmada en eski güncellenmiş semboller, bütçe dolana kadar yenilenir.
"""
import argparse
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/'
UA = 'Mozilla/5.0'  # Yahoo, uzun tarayıcı kimliğini otomatik istekte sınırlıyor


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def payers(j, kind):
    c = j[kind]['cols']
    i, dy = c.index('dar'), c.index('dy')
    return [s for s, v in j[kind]['a'].items() if v[i] or v[dy]]


def ysym(m, s):
    if m == 'b':
        return s + '.IS'
    return s.replace('/', '-').replace('.', '-')


def fetch(m, s):
    j = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{ysym(m, s)}?range=5y&interval=1mo&events=div')
    r = (j.get('chart') or {}).get('result') or []
    if not r:
        return []
    d = (r[0].get('events') or {}).get('dividends') or {}
    out = sorted({int(v['date'] // 86400): round(float(v['amount']), 6) for v in d.values() if v.get('amount')}.items())
    return [[k, v] for k, v in out][-24:]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--prev', default='')
    ap.add_argument('--budget', type=float, default=25, help='dakika')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    st = {}
    if a.prev and Path(a.prev).exists():
        try:
            st = json.loads(Path(a.prev).read_text())
        except Exception:  # noqa: BLE001
            st = {}
    for k in ('u', 'b', 'e', 'at'):
        st.setdefault(k, {})
    us, bi = get(RAW + 'fund.json'), get(RAW + 'bist_fund.json')
    want = [('b', s) for s in payers(bi, 'h')] + [('u', s) for s in payers(us, 'h')] + [('e', s) for s in payers(us, 'e')]
    today = int(time.time() // 86400)
    key = lambda ms: f'{ms[0]}:{ms[1]}'  # noqa: E731
    want.sort(key=lambda ms: st['at'].get(key(ms), 0))
    t0, n, err = time.time(), 0, 0
    for m, s in want:
        if time.time() - t0 > a.budget * 60:
            break
        if today - st['at'].get(key((m, s)), 0) < 7:
            continue
        try:
            rows = fetch(m, s)
        except urllib.error.HTTPError as e:
            err += 1
            if e.code == 429:
                print('Yahoo sınırladı, kalan sonraki çalışmaya', file=sys.stderr)
                break
            rows = None
        except Exception:  # noqa: BLE001
            err += 1
            rows = None
        if rows is not None:
            if rows:
                st[m][s] = rows
            else:
                st[m].pop(s, None)
            st['at'][key((m, s))] = today
            n += 1
        time.sleep(0.35)
    st['t'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    (out / 'div.json').write_text(json.dumps(st, separators=(',', ':')))
    left = sum(1 for ms in want if today - st['at'].get(key(ms), 0) >= 7)
    print(f'temettü geçmişi: {n} sembol güncellendi, {err} hata, kalan {left}; BIST {len(st["b"])}, ABD {len(st["u"])}, ETF {len(st["e"])}', file=sys.stderr)


if __name__ == '__main__':
    main()
