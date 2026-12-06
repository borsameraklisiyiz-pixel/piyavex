"""KAP'taki aylık "Portföy Dağılım Raporu" bildirimlerini bulur ve ekli PDF'leri indirir.

--sample KOD,KOD,...  : bu fonların son raporlarının metnini <out>/pfx/KOD.txt olarak yazar (biçim incelemesi için)
"""
import argparse
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, timedelta
from pathlib import Path

BASE = 'https://www.kap.org.tr/tr/api/'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'


def req(url, body=None, timeout=60, tries=3):
    data = json.dumps(body).encode() if body is not None else None
    h = {'User-Agent': UA, 'Accept': 'application/json, */*', 'Accept-Language': 'tr'}
    if data:
        h['Content-Type'] = 'application/json'
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429 and i < tries - 1:
                time.sleep(60 * (i + 1))
                continue
            raise


def reports(d0: date, d1: date):
    """[d0, d1] aralığındaki portföy dağılım raporu bildirimleri (KAP tek sorguda en çok 2000 kayıt verir; aralık bölünür)"""
    out, step = {}, 3
    d = d0
    while d <= d1:
        e = min(d1, d + timedelta(days=step - 1))
        rows = json.loads(req(BASE + 'disclosure/funds/byCriteria', {'fromDate': d.isoformat(), 'toDate': e.isoformat()}))
        if len(rows) >= 2000 and step > 1:
            step = 1
            continue
        for r in rows:
            if (r.get('subject') or '').strip() == 'Portföy Dağılım Raporu' and r.get('attachmentCount'):
                out[r['disclosureIndex']] = r
        d = e + timedelta(days=1)
        time.sleep(1)
    return list(out.values())


def attachments(idx):
    j = json.loads(req(BASE + f'notification/attachment-detail/{idx}'))
    att = []
    for x in j if isinstance(j, list) else [j]:
        att += x.get('attachments') or []
    return att


def pdf_text(b):
    import pdfplumber
    pages = []
    with pdfplumber.open(io.BytesIO(b)) as pdf:
        for p in pdf.pages[:12]:
            pages.append(p.extract_text(layout=True) or '')
    return '\n\f\n'.join(pages)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    ap.add_argument('--sample', default='')
    ap.add_argument('--days', type=int, default=12)
    a = ap.parse_args()
    out = Path(a.out) / 'pfx'
    out.mkdir(parents=True, exist_ok=True)
    want = [c.strip().upper() for c in a.sample.split(',') if c.strip()]
    rs = reports(date.today() - timedelta(days=a.days), date.today())
    print('portföy raporu bildirimi:', len(rs), file=sys.stderr)
    latest = {}
    for r in rs:
        c = r.get('fundCode')
        if c and (c not in latest or r['disclosureIndex'] > latest[c]['disclosureIndex']):
            latest[c] = r
    (out / 'index.json').write_text(json.dumps(sorted(latest), ensure_ascii=False))
    for c in want:
        r = latest.get(c)
        if not r:
            print('rapor yok:', c, file=sys.stderr)
            continue
        try:
            att = attachments(r['disclosureIndex'])
            for k, f in enumerate(att[:2]):
                b = req(BASE + 'file/download/' + f['objId'])
                ext = (f.get('fileExtension') or '').lower()
                txt = pdf_text(b) if ext == 'pdf' else b[:200000].decode('utf-8', 'replace')
                (out / f'{c}_{k}.txt').write_text(f"# {f.get('fileName')} {r['publishDate']} {r.get('ruleType')}\n" + txt)
                print('örnek yazıldı:', c, f.get('fileName'), len(txt), file=sys.stderr)
                time.sleep(1.5)
        except Exception as e:  # noqa: BLE001
            print('hata:', c, repr(e)[:200], file=sys.stderr)


if __name__ == '__main__':
    main()
