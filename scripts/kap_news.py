#!/usr/bin/env python3
"""KAP şirket bildirimleri: hisse başına son bildirimler, son bildirim akışı ve SPK onaylarıyla ilgili bildirimler.

KAP'ın kendi sitesinin kullandığı herkese açık bildirim listesi (api/disclosure/list/main) okunur.
Çıktı (--out klasörü altında):
  kap/db.json     son 120 günün bildirimleri (birleştirme için)
  kap/s/SYM.json  hisse başına en yeni 60 bildirim
  kap/son.json    en yeni 300 bildirim (tüm şirketler)
  kap/spk.json    SPK onayı / ihraç / sermaye artırımı / birleşme bildirimleri (son 60 gün)
"""
import argparse, datetime as dt, json, os, re, sys, time, urllib.request

URL = 'https://www.kap.org.tr/tr/api/disclosure/list/main'
UA = 'Mozilla/5.0 (compatible; SinanlaFinans/1.0)'
NOISE = ('BORSA İSTANBUL BISTECH DEVRE KESİCİ UYGULAMASI',)
SPK_RE = re.compile(r'SPK|Sermaye Piyasası Kurulu|İhraç Belgesi|İzahname|Sermaye Artırımı|Sermaye Azaltımı|Birleşme|Bölünme|Halka Arz|İdari Para Cezası|İşlem Yasağı', re.I)
KEEP_DAYS = 120


def fetch(d0, d1):
    body = json.dumps({'fromDate': d0.strftime('%d.%m.%Y'), 'toDate': d1.strftime('%d.%m.%Y'), 'memberTypes': ['IGS', 'DDK']}).encode()
    for i in range(3):
        try:
            req = urllib.request.Request(URL, body, {'User-Agent': UA, 'Content-Type': 'application/json', 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        except Exception as e:
            print('KAP hata', d0, d1, e, file=sys.stderr)
            time.sleep(5 * (i + 1))
    return None


def codes(s):
    return [c.strip().upper() for c in re.split(r'[,;\s]+', s or '') if re.fullmatch(r'[A-Z0-9]{3,6}', c.strip().upper())]


def item(x):
    b = x.get('disclosureBasic') or {}
    if not b.get('disclosureIndex') or (b.get('companyTitle') or '') in NOISE:
        return None
    try:
        t = dt.datetime.strptime(b['publishDate'], '%d.%m.%Y %H:%M:%S').strftime('%Y-%m-%d %H:%M')
    except Exception:
        return None
    own = codes(b.get('stockCode'))
    rel = [c for c in codes(b.get('relatedStocks')) if c not in own]
    return {'i': b['disclosureIndex'], 't': t, 'o': own, 'r': rel, 'c': (b.get('companyTitle') or '').strip(),
            'h': (b.get('title') or '').strip(), 's': (b.get('summary') or '').strip(), 'k': b.get('disclosureClass') or '',
            'a': b.get('attachmentCount') or 0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='fon')
    ap.add_argument('--days', type=int, default=3)
    a = ap.parse_args()
    base = os.path.join(a.out, 'kap')
    os.makedirs(os.path.join(base, 's'), exist_ok=True)
    dbf = os.path.join(base, 'db.json')
    db = {}
    if os.path.exists(dbf):
        try:
            db = {x['i']: x for x in json.load(open(dbf, encoding='utf-8'))}
        except Exception:
            db = {}
    today = dt.date.today()
    days = a.days if db else 90          # ilk çalışma: 90 gün geriye
    got = 0
    d1 = today
    while (today - d1).days < days:
        d0 = max(d1 - dt.timedelta(days=29), today - dt.timedelta(days=days - 1))
        j = fetch(d0, d1)
        if j is None:
            break
        for x in j:
            it = item(x)
            if it:
                db[it['i']] = it
                got += 1
        d1 = d0 - dt.timedelta(days=1)
    if not got and not db:
        sys.exit('KAP bildirim listesi alınamadı')
    cut = (today - dt.timedelta(days=KEEP_DAYS)).isoformat()
    L = sorted((x for x in db.values() if x['t'] >= cut), key=lambda x: (x['t'], x['i']), reverse=True)
    json.dump(L, open(dbf, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    row = lambda x: [x['i'], x['t'], x['h'], x['s'], x['k'], x['a'], x['c'] if not x['o'] else '']
    per = {}
    for x in L:
        for c in x['o'] + x['r']:
            per.setdefault(c, [])
            if len(per[c]) < 60:
                per[c].append(row(x))
    now = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    for c, e in per.items():
        json.dump({'u': now, 'e': e}, open(os.path.join(base, 's', c + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    son = [[x['i'], x['t'], x['o'] + x['r'], x['h'], x['s'], x['k'], x['c']] for x in L[:300]]
    json.dump({'u': now, 'e': son}, open(os.path.join(base, 'son.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    cut2 = (today - dt.timedelta(days=45)).isoformat()
    spk = [[x['i'], x['t'], x['o'] + x['r'], x['h'], x['s'], x['k'], x['c']] for x in L
           if x['t'] >= cut2 and x['k'] != 'FR' and SPK_RE.search(x['h'] + ' ' + x['s'] + ' ' + x['c'])][:800]
    json.dump({'u': now, 'e': spk}, open(os.path.join(base, 'spk.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'KAP bildirimleri: {got} yeni/yenilenen, toplam {len(L)}, {len(per)} hisse, SPK ilgili {len(spk)}')


if __name__ == '__main__':
    main()
