#!/usr/bin/env python3
"""Türkiye TÜFE aylık endeksi (TÜİK verisi, OECD SDMX API üzerinden; anahtar gerekmez).

Çıktı: OUT/tufe.json = {"t": "...", "src": "...", "m": [["2021-01", 123.4], ...]}
Fon sayfasındaki getiri karşılaştırmada enflasyon için kullanılır: iki ay arasındaki
enflasyon = endeks(son ay) / endeks(başlangıç ayı) - 1.
"""
import argparse, csv, io, json, os, sys, time, urllib.request
from datetime import datetime, timezone

UA = 'Mozilla/5.0 (compatible; finans-veri/1.0)'
BASE = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,'
# önce tam anahtar, olmazsa joker karakterli anahtar (boyutlar süzgeçle seçilir)
KEYS = ['TUR.M.N.CPI.IX._T.N._Z', 'TUR.M..CPI.IX._T..', 'TUR.M..CPI...']


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/vnd.sdmx.data+csv; charset=utf-8, text/csv'})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode('utf-8-sig')
        except Exception as e:
            print('  hata:', url[-60:], e, file=sys.stderr)
            time.sleep(3 * (i + 1))
    return None


def parse(txt):
    out = {}
    for row in csv.DictReader(io.StringIO(txt)):
        g = lambda k: (row.get(k) or '').strip()
        if g('REF_AREA') not in ('TUR', '') or g('FREQ') not in ('M', ''):
            continue
        if g('MEASURE') not in ('CPI', '') or g('UNIT_MEASURE') not in ('IX', ''):
            continue
        if g('EXPENDITURE') not in ('_T', '') or g('TRANSFORMATION') not in ('_Z', ''):
            continue
        if g('METHODOLOGY') not in ('N', '') or g('ADJUSTMENT') not in ('N', ''):
            continue
        k, v = g('TIME_PERIOD'), g('OBS_VALUE')
        if len(k) == 7 and k[4] == '-' and v:
            try:
                out[k] = float(v)
            except ValueError:
                pass
    return out


def fetch(start):
    for key in KEYS:
        txt = get(f'{BASE}/{key}?startPeriod={start}&dimensionAtObservation=AllDimensions&format=csvfile')
        if not txt:
            continue
        m = parse(txt)
        print(f'  {key}: {len(m)} ay' + (f', son {max(m)}' if m else ''))
        if len(m) >= 24:
            return m
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--max-age-hours', type=float, default=12)
    a = ap.parse_args()
    f = os.path.join(a.out, 'tufe.json')
    old = None
    if os.path.exists(f):
        try:
            old = json.load(open(f, encoding='utf-8'))
            age = (datetime.now(timezone.utc) - datetime.fromisoformat(old['t'].replace('Z', '+00:00'))).total_seconds() / 3600
            if age < a.max_age_hours:
                print(f'tüfe: {age:.1f} saat önce alınmış, atlandı (son ay {old["m"][-1][0]})')
                return
        except Exception:
            old = None
    y = datetime.now(timezone.utc).year
    m = fetch(f'{y - 6}-01')
    if not m:
        print('tüfe: alınamadı; eski dosya korunuyor')
        return
    if old and old.get('m') and max(m) < old['m'][-1][0]:
        print('tüfe: gelen veri eskisinden geride; eski dosya korunuyor')
        return
    j = {'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'src': 'TÜİK TÜFE (OECD veri servisi)',
         'm': [[k, round(m[k], 4)] for k in sorted(m)]}
    os.makedirs(a.out, exist_ok=True)
    with open(f, 'w', encoding='utf-8') as fh:
        json.dump(j, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'tüfe: {len(m)} ay, son {j["m"][-1][0]}')


if __name__ == '__main__':
    main()
