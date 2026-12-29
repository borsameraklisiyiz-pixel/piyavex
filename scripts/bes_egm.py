"""BES (emeklilik) fonlarının günlük getirisi — Emeklilik Gözetim Merkezi (emeklilik.egm.org.tr).

EGM'nin herkese açık "Emeklilik Yatırım Fonları ve Getirileri" sayfası her iş günü, her fonun
yılbaşından o güne kadarki getirisini yayınlar. Bu betik o tabloyu okur, TEFAS fon kodlarıyla
eşleştirir ve günlük getiriyi iki ardışık yayın arasındaki farktan hesaplar:
    günlük = (1 + yb_bugün) / (1 + yb_önceki) - 1     (yeni yılın ilk gününde: yb_bugün)

Çıktı: <out>/bes_d.json  {t, d: veri tarihi, p: önceki tarih, c: {kod: günlük %}, y: {kod: yılbaşından %}}
       <out>/bes_h.json  son 15 yayın tarihinin yılbaşından getirileri (günlük hesap için)
Sayfaya istek az tutulur: aynı veri tarihi zaten alınmışsa 3 saat içinde yeniden sorulmaz.
"""
import argparse
import html
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

B = 'https://emeklilik.egm.org.tr'
AY = {'Ocak': 1, 'Şubat': 2, 'Mart': 3, 'Nisan': 4, 'Mayıs': 5, 'Haziran': 6, 'Temmuz': 7, 'Ağustos': 8,
      'Eylül': 9, 'Ekim': 10, 'Kasım': 11, 'Aralık': 12}


def norm(x):
    return re.sub(r'[^A-ZÇĞİÖŞÜ0-9]', '', x.upper())


def fetch_table():
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    op.addheaders = [('User-Agent', 'Mozilla/5.0 (sinanlafinans fon verisi)')]

    def go(path, data=None):
        body = urllib.parse.urlencode(data, doseq=True).encode() if data is not None else None
        with op.open(B + path, body, timeout=90) as r:
            return r.read().decode('utf-8', 'ignore')

    today = time.strftime('%d/%m/%Y')
    go('/eyf-detay?start=true')
    go('/eyf-detay-1', {'eyf_rapor_tipi': '1', 'sent': 'ok'})
    s2 = go('/eyf-detay-2', {'faizlisiz': 'T', 'sdate': '01/01/2000', 'edate': today, 'sent': 'ok'})
    sir = re.findall(r'name="sirket\[\]"[^>]*value="(\d+)"', s2)
    s4 = go('/eyf-detay-4', {'sirket[]': sir, 'sent': 'ok'})
    fon = sorted(set(re.findall(r'name="fonlar\[\]"[^>]*value="([^"]+)"', s4)))
    go('/eyf-detay-5', {'fonlar[]': fon, 'sent': 'ok'})
    s6 = go('/eyf-detay-6', {'getiri_tipi': '2', 'getiri_donem': '5', 'endeks_kod[]': ['XU100'], 'sent': 'ok'})
    print('EGM: şirket', len(sir), 'fon', len(fon), file=sys.stderr)
    return s6


def parse(s6):
    txt = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s6)))
    m = re.search(r'yilbasindan (\d{1,2}) (\w+) (\d{4}) tarihine', txt, flags=re.I) or \
        re.search(r'yılbaşından (\d{1,2}) (\w+) (\d{4}) tarihine', txt, flags=re.I)
    if not m or m.group(2) not in AY:
        raise SystemExit('EGM: veri tarihi okunamadı')
    d = '%s-%02d-%02d' % (m.group(3), AY[m.group(2)], int(m.group(1)))
    out = {}
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', s6, flags=re.S):
        c = [html.unescape(re.sub(r'<[^>]+>|\s+', ' ', x)).strip() for x in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, flags=re.S)]
        if len(c) != 7 or 'FONU' not in c[0]:
            continue
        name = re.split(r' - \d\d/\d\d/\d{4}', c[0])[0].strip()
        try:
            out[norm(name)] = float(c[6])
        except ValueError:
            pass
    return d, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='fon')
    a = ap.parse_args()
    fd, fh = os.path.join(a.out, 'bes_d.json'), os.path.join(a.out, 'bes_h.json')
    try:
        old = json.load(open(fd, encoding='utf-8'))
    except Exception:  # noqa: BLE001
        old = {}
    if old.get('d') and time.time() - old.get('ts', 0) < 3 * 3600 and old.get('d') >= time.strftime('%Y-%m-%d', time.gmtime(time.time() - 86400)):
        print('EGM: güncel, atlandı', file=sys.stderr)
        return
    d, ytd = parse(fetch_table())
    funds = json.load(open(os.path.join(a.out, 'funds.json'), encoding='utf-8'))['f']
    code = {norm(r[1]): r[0] for r in funds if len(r) > 6 and r[6] == 'E'}
    y = {code[k]: v for k, v in ytd.items() if k in code}
    print('EGM: veri tarihi', d, 'eşleşen fon', len(y), '/', len(ytd), file=sys.stderr)
    if len(y) < 50:
        raise SystemExit('EGM: çok az fon eşleşti, yazılmadı')
    try:
        H = json.load(open(fh, encoding='utf-8'))
    except Exception:  # noqa: BLE001
        H = {}
    H[d] = y
    H = {k: H[k] for k in sorted(H)[-15:]}
    ds = sorted(H)
    p = ds[-2] if len(ds) > 1 else None
    c = {}
    if p:
        P = H[p]
        for k, v in y.items():
            if p[:4] != d[:4]:
                c[k] = round(v, 2)
            elif k in P and P[k] > -100:
                c[k] = round(((1 + v / 100) / (1 + P[k] / 100) - 1) * 100, 2)
    json.dump(H, open(fh, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'ts': int(time.time()), 'd': d, 'p': p, 'c': c, 'y': y},
              open(fd, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('EGM: günlük getiri', len(c), 'fon', '(önceki tarih %s)' % p, file=sys.stderr)


if __name__ == '__main__':
    main()
