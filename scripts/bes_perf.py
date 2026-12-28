#!/usr/bin/env python3
"""Emeklilik (BES) fonlarının yıllık getirisi: KAP'taki "Performans Sunum Raporu" eklerinden.

Emeklilik fonları KAP'a aylık portföy raporu göndermez; her yılın başında geçen yılın performans
sunum raporunu yayımlar. Bu betik o raporlardan fonun yıllık net getirisini ve karşılaştırma
ölçütünün getirisini okur.

Çıktı: <out>/fp/bes.json = {t, y, f: {KOD: [getiri %, ölçüt % ya da null, tam_yıl 1/0]}, idx: {KOD: bildirim no}}
Her çalışmada bütçe kadar fon işlenir; okunanlar bir daha indirilmez.
"""
import argparse
import io
import json
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kap_portfolio as K  # noqa: E402

AY = {a.lower(): i + 1 for i, a in enumerate(K.AYLAR_K)}


def num(s):
    s = (s or '').strip().replace('%', '').replace(' ', '')
    if not s:
        return None
    s = s.replace('.', '').replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


def discover(y, today):
    """Y yılına ait performans sunum raporları: KOD -> en son bildirim no"""
    from datetime import timedelta
    d, d1 = date(y + 1, 1, 1), min(today, date(y + 1, 5, 31))
    idx = {}
    while d <= d1:
        e = min(d1, d + timedelta(days=2))
        rows = json.loads(K.req(K.BASE + 'disclosure/funds/byCriteria', {'fromDate': d.isoformat(), 'toDate': e.isoformat()}))
        for r in rows:
            c, subj = r.get('fundCode'), (r.get('subject') or '').strip()
            if c in K.E_CODES and subj.startswith('Performans Sun') and r.get('attachmentCount'):
                summ = r.get('summary') or ''
                if str(y) not in summ and str(y) not in (r.get('kapTitle') or '') and r.get('year') not in (None, y):
                    continue
                if r['disclosureIndex'] > idx.get(c, 0):
                    idx[c] = r['disclosureIndex']
        d = e + timedelta(days=1)
        time.sleep(K.SLEEP)
    return idx


def text(b):
    import pdfplumber
    out = []
    with pdfplumber.open(io.BytesIO(b)) as pdf:
        for p in pdf.pages[:30]:
            out.append(p.extract_text(layout=True) or '')
    return '\n'.join(out)


def parse(t, y):
    """(getiri, ölçüt, tam_yıl) ya da None. Raporların biçimi kurucuya göre değişir:
    "Fon 02 Ocak 2025 - 31 Aralık 2025 döneminde net 51,91% getiri" ya da "Fon 1.01.2025 - 31.12.2025 döneminde net %28,83 oranında"."""
    ret = bench = None
    full = 1
    N = r'%?\s*(-?[\d.]+,\d+)\s*%?'
    m = re.search(r'(\d{1,2})[.\s/]+([0-9]{1,2}|[A-Za-zÇĞİÖŞÜçğıöşü]+)[.\s/]+(\d{4})\s*-\s*\S+(?:\s+\S+){0,2}?\s+döneminde\s+net\s+' + N, t)
    if m:
        ret = num(m.group(4))
        mo = m.group(2)
        ay0 = int(mo) if mo.isdigit() else AY.get(mo.lower().replace('i̇', 'i'), AY.get(mo.capitalize().lower(), 0))
        if int(m.group(3)) != y or ay0 > 1 or int(m.group(1)) > 7:
            full = 0
    row = re.search(rf'^\s*{y}\s+{N}\s+{N}', t, re.M)
    if row:
        if ret is None:
            ret = num(row.group(1))
        bench = num(row.group(2))
    if ret is None:
        return None
    return [round(ret, 2), None if bench is None else round(bench, 2), full]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--budget', type=float, default=8, help='dakika')
    a = ap.parse_args()
    out = Path(a.out)
    funds = json.loads((out / 'funds.json').read_text())['f']
    K.E_CODES.update(r[0] for r in funds if r[6] == 'E')
    today = date.today()
    y = today.year - 1
    p = out / 'fp' / 'bes.json'
    st = K.load(p, {})
    if st.get('y') != y:
        st = {'y': y, 'f': {}, 'idx': {}, 'bad': {}}
    st.setdefault('bad', {})
    if st.get('v') != 2:   # okuyucu değişti: okunamayanları yeniden dene
        st['bad'], st['v'] = {}, 2
    t0 = time.time()
    found = {}
    try:
        if st.get('disc') != today.isoformat():
            found = discover(y, today)
            st['disc'] = today.isoformat()
    except Exception as e:  # noqa: BLE001
        print(f'BES rapor listesi alınamadı: {e!r:.160}', file=sys.stderr)
        found = {}
    for c, i in found.items():
        if i > st['idx'].get(c, 0):
            st['idx'][c] = i
            st['f'].pop(c, None)
            st['bad'].pop(c, None)
    todo = [c for c, i in st['idx'].items() if c not in st['f'] and st['bad'].get(c) != i]
    n = bad = 0
    for c in todo:
        if time.time() - t0 > a.budget * 60:
            break
        i = st['idx'][c]
        try:
            att = K.attachments(i)
            time.sleep(K.SLEEP)
            f = next((x for x in att if (x.get('fileExtension') or '').lower() == 'pdf'), None)
            r = None
            if f:
                b = K.req(K.BASE + 'file/download/' + f['objId'], timeout=90)
                time.sleep(K.SLEEP)
                r = parse(text(b), y)
        except K.Throttled:
            print('KAP sınırladı, kalan sonraki çalışmaya', file=sys.stderr)
            break
        except Exception as e:  # noqa: BLE001
            print(f'BES {c}: {e!r:.120}', file=sys.stderr)
            r = None
        if r:
            st['f'][c] = r
            n += 1
        else:
            st['bad'][c] = i
            bad += 1
    st['t'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')))
    left = len([c for c, i in st['idx'].items() if c not in st['f'] and st['bad'].get(c) != i])
    print(f'BES {y}: {n} okundu, {bad} okunamadı, toplam {len(st["f"])} fon, kalan {left}', file=sys.stderr)


if __name__ == '__main__':
    main()
