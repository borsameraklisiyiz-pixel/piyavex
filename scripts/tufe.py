#!/usr/bin/env python3
"""Türkiye TÜFE aylık endeksi (TÜİK verisi; anahtar gerekmez).

Kaynaklar: OECD SDMX API'deki endeks (geçmiş) ve TCMB "Tüketici Fiyatları" sayfasındaki
aylık % değişimler (OECD'nin henüz almadığı son aylar). Endeks, OECD'nin son ayından sonra
TCMB'nin aylık değişimleriyle zincirlenerek uzatılır.

Çıktı: OUT/tufe.json = {"t": "...", "src": "...", "m": [["2021-01", 123.4], ...]}
Fon sayfasındaki getiri karşılaştırmada enflasyon için kullanılır: iki ay arasındaki
enflasyon = endeks(son ay) / endeks(başlangıç ayı) - 1.
"""
import argparse, csv, html, io, json, os, re, sys, time, urllib.request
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


TCMB = 'https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari'


def pnum(x):
    x = x.strip().replace('%', '').replace('\u2212', '-')
    if ',' in x:
        x = x.replace('.', '').replace(',', '.')
    return float(x)


def tcmb_monthly():
    """TCMB sayfasındaki tablodan {"YYYY-MM": aylık % değişim}."""
    txt = get(TCMB)
    if not txt:
        return {}
    out = {}
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', txt, re.S | re.I):
        cells = [html.unescape(re.sub(r'<[^>]+>', ' ', c)).strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S | re.I)]
        cells = [re.sub(r'\s+', ' ', c) for c in cells if c.strip()]
        if len(cells) < 3:
            continue
        m = re.match(r'^(\d{1,2})[-./](\d{4})$', cells[0])
        if not m:
            continue
        try:
            yil, ay = pnum(cells[1]), pnum(cells[2])
        except ValueError:
            continue
        if -20 < ay < 30 and -10 < yil < 200:
            out[f'{m.group(2)}-{int(m.group(1)):02d}'] = ay
    print(f'  tcmb: {len(out)} ay' + (f', son {max(out)} (aylık %{out[max(out)]})' if out else ''))
    if not out:
        print('  tcmb sayfa başı:', re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', txt))[:600])
    return out


def ym_next(k):
    y, m = int(k[:4]), int(k[5:])
    return f'{y + (m == 12)}-{m % 12 + 1:02d}'


def combine(idx, mom):
    """OECD endeksini TCMB aylık değişimleriyle son açıklanan aya kadar uzatır."""
    idx = dict(idx or {})
    if not idx and mom:
        # OECD yoksa yalnızca TCMB'den, 100'den başlayarak
        ks = sorted(mom)
        idx[ks[0]] = 100.0
    if not idx:
        return idx
    # çakışan aylarda iki kaynağın tutarlılığı (bilgi için)
    diffs = []
    for k in sorted(idx):
        n = ym_next(k)
        if n in idx and n in mom:
            diffs.append(abs((idx[n] / idx[k] - 1) * 100 - mom[n]))
    if diffs:
        print(f'  çakışan {len(diffs)} ayda OECD-TCMB aylık fark: en çok {max(diffs):.2f} puan')
    k = max(idx)
    while ym_next(k) in mom:
        n = ym_next(k)
        idx[n] = idx[k] * (1 + mom[n] / 100)
        k = n
    return idx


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
            now = datetime.now(timezone.utc)
            fresh = old['m'][-1][0] >= f'{now.year - (now.month <= 2)}-{(now.month - 3) % 12 + 1:02d}'
            if age < a.max_age_hours and fresh:
                print(f'tüfe: {age:.1f} saat önce alınmış, atlandı (son ay {old["m"][-1][0]})')
                return
        except Exception:
            old = None
    y = datetime.now(timezone.utc).year
    m = combine(fetch(f'{y - 6}-01'), tcmb_monthly())
    if not m or len(m) < 13:
        print('tüfe: alınamadı; eski dosya korunuyor')
        return
    if old and old.get('m') and max(m) < old['m'][-1][0]:
        print('tüfe: gelen veri eskisinden geride; eski dosya korunuyor')
        return
    j = {'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'src': 'TÜİK TÜFE (OECD veri servisi ve TCMB)',
         'm': [[k, round(m[k], 4)] for k in sorted(m)]}
    os.makedirs(a.out, exist_ok=True)
    with open(f, 'w', encoding='utf-8') as fh:
        json.dump(j, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'tüfe: {len(m)} ay, son {j["m"][-1][0]}')


if __name__ == '__main__':
    main()
