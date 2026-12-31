"""KAP fon bildirimlerinden kâr payı (temettü / kupon) dağıtımları → fdiv.json

Fonların "Genel Açıklama" / "Özel Durum Açıklaması" bildirimlerinden konu veya özetinde kâr payı, temettü ya da kupon
geçenleri bulur, bildirim metninden pay başına tutarı ve yüzdeyi okur. Her çalışmada son günleri yeniler ve
geçmişi bütçe elverdiğince geriye doğru doldurur (en çok 10 yıl).
fdiv.json: {t, ileri: 'YYYY-AA-GG', geri: 'YYYY-AA-GG', f: {KOD: [[ödeme tarihi 'YYYY-AA-GG', pay başı tutar|null, yüzde|null, bildirim no, para birimi ('' = TL)], ...]}}
Metinde tutar bulunamazsa satır yine eklenir (tutar null); ayrıntı için bildirim numarasından KAP'a bağlantı verilir.
"""
import argparse
import html as H
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

LIST = 'https://www.kap.org.tr/tr/api/disclosure/funds/byCriteria'
DET = 'https://www.kap.org.tr/tr/Bildirim/'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
TR = timezone(timedelta(hours=3))
MAX_BACK = 3650
HIT = re.compile(r'k[aâ]r\s*pay|temett[üu]|kupon', re.I)
SKIP = re.compile(r'kaldıraç|risk limit|izahname|içtüzük|iç tüzük|unvan|ünvan|tasfiye', re.I)


def req(url, body=None, tries=3):
    data = json.dumps(body).encode() if body is not None else None
    h = {'User-Agent': UA, 'Accept': 'application/json, text/html, */*', 'Accept-Language': 'tr'}
    if data:
        h['Content-Type'] = 'application/json'
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                time.sleep(30 * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(5)
                continue
            raise


def low(s):
    return (s or '').replace('I', 'ı').replace('İ', 'i').lower()


def num(x):
    """'0,005737' / '0.005737164932' / '38,384,516.02' / '1.234,56' → float"""
    x = x.strip().rstrip('.,')
    if ',' in x and '.' in x:
        x = x.replace('.', '').replace(',', '.') if x.rfind(',') > x.rfind('.') else x.replace(',', '')
    elif ',' in x:
        x = x.replace(',', '.') if x.count(',') == 1 else x.replace(',', '')
    elif x.count('.') > 1:
        x = x.replace('.', '')
    try:
        return float(x)
    except ValueError:
        return None


def body_text(raw):
    s = raw.decode('utf-8', 'replace').replace('\\u003c', '<').replace('\\u003e', '>').replace('\\"', '"').replace('\\u0026', '&').replace('\\n', ' ')
    i = s.find('Summernote')
    if i > 0:
        s = s[i:]
    t = re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', s)))
    t = re.sub(r'^Summernote [\d.]+ · Project · Issues 1 x 1 www\.google\.com 100% 50% 25% ', '', t)
    j = t.find('× Resim ekle')
    return t[:j] if j > 0 else t[:4000]


NUM = r'(\d[\d.,]*\d|\d)'


def parse(t, pub):
    """metinden (pay başı tutar, yüzde, ödeme tarihi, para birimi)"""
    tl = low(t)
    per = cur = None
    for rx in (r'pay(?:ı|ına|a)?\s+başına\s+[^.\d]{0,60}?' + NUM + r'\s*(usd|eur|tl|try|dolar|avro)?',
               r'(?:bir|1)\s+adet\s+(?:fon\s+)?(?:katılma\s+)?pay(?:ı|ına|a)?\s+(?:için\s+|başına\s+|karşılığı\s+)?[^.\d]{0,40}?' + NUM + r'\s*(usd|eur|tl|try|dolar|avro)?',
               r'pay(?:ı)?\s+başı\s+[^.\d]{0,40}?' + NUM + r'\s*(usd|eur|tl|try|dolar|avro)?'):
        m = re.search(rx, tl)
        if m:
            v = num(m.group(1))
            if v is not None and 0 < v < 100000:
                per = v
                c = m.group(2) or ''
                cur = 'USD' if c in ('usd', 'dolar') else 'EUR' if c in ('eur', 'avro') else ''
                break
    pct = None
    for rx in (r'%\s*\(?' + NUM, NUM + r'\s*%', r'yüzde\s*' + NUM):
        for m in re.finditer(rx, tl):
            v = num(m.group(1))
            ctx = tl[max(0, m.start() - 90):m.end() + 40]
            after = tl[m.end():m.end() + 6]
            if v is None or not (0 < v < 40) or re.match(r"\s*'?\s*(s[iı]|n[iı]n|ine|ına|lik|l[iı]k)", after):
                continue
            if re.search(r'stopaj|vergi|ücret|komisyon|en az|en fazla|gelirlerin|endeks', ctx):
                continue
            if re.search(r'oran|toplam değer|getiri|k[aâ]r\s*pay|temett|kupon|dağıt', ctx):
                pct = v
                break
        if pct is not None:
            break
    px = None
    m = re.search(r'(?:tl pay grubu fiyatı|birim pay fiyatı|pay fiyatı)(?![a-zçğıöşü])\s*(?:[a-zçğıöşü:]+\s+){0,3}?' + NUM + r'(?![./]\d{1,2}[./]20)', tl)
    if m:
        px = num(m.group(1))
    if pct is None and per and px and not cur and 0 < per < px:
        pct = round(per / (px + per) * 100, 4)  # yansıma sonrası fiyat + pay başı tutar ≈ önceki fiyat
    pay = None
    best = None
    for m in re.finditer(r'(\d{1,2})[./](\d{1,2})[./](20\d\d)', t):
        try:
            d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            continue
        if abs((d - pub).days) > 45:
            continue
        ctx = tl[max(0, m.start() - 60):m.end() + 60]
        sc = 2 if re.search(r'ödeme tarihi|ödeme yapıl|ödendi|ödenecek|ödemesi .{0,20}tarihinde|tarihinde .{0,30}ödeme', ctx) else 1 if re.search(r'dağıt|yansıt|kullanım', ctx) else 0
        if sc and (best is None or sc > best):
            best, pay = sc, d
    return per, pct, pay or pub, cur


def day_list(d):
    try:
        return json.loads(req(LIST, {'fromDate': d.isoformat(), 'toDate': d.isoformat()}))
    except Exception as e:  # noqa: BLE001
        print('liste alınamadı', d, type(e).__name__)
        return None


def scan_day(d, F, seen, stats):
    rows = day_list(d)
    if rows is None:
        return False
    for r in rows:
        subj, summ = r.get('subject') or '', r.get('summary') or ''
        code = (r.get('fundCode') or '').strip().split(',')[0].strip()
        idx = r.get('disclosureIndex')
        if not code or not idx or idx in seen:
            continue
        if not re.search(r'genel açıklama|özel durum', low(subj)):
            continue
        txt = subj + ' ' + summ
        if not HIT.search(txt) or SKIP.search(txt):
            continue
        try:
            pub = datetime.strptime((r.get('publishDate') or '')[:10], '%d.%m.%Y').date()
        except ValueError:
            pub = d
        try:
            t = body_text(req(DET + str(idx)))
            time.sleep(0.8)
        except Exception as e:  # noqa: BLE001
            print('bildirim alınamadı', idx, type(e).__name__)
            continue
        if re.search(r'dağıtılmayacak|dağıtım yapılmayacak|ödeme yapılmayacak|kar payı dağıtmama', low(t)):
            continue
        per, pct, pay, cur = parse(t, pub)
        seen.add(idx)
        F.setdefault(code, []).append([pay.isoformat(), per, pct, idx, cur or ''])
        stats['n'] += 1
        stats['tam'] += per is not None
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='fon')
    ap.add_argument('--budget', type=float, default=8, help='dakika')
    ap.add_argument('--recent', type=int, default=4, help='her çalışmada yeniden okunacak gün')
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    fp = out / 'fdiv.json'
    try:
        old = json.loads(fp.read_text())
    except (OSError, ValueError):
        old = {}
    F = old.get('f') or {}
    seen = {x[3] for L in F.values() for x in L}
    today = datetime.now(TR).date()
    end_t = time.time() + a.budget * 60
    stats = {'n': 0, 'tam': 0}
    ileri = date.fromisoformat(old['ileri']) if old.get('ileri') else today - timedelta(days=a.recent)
    geri = date.fromisoformat(old['geri']) if old.get('geri') else ileri
    d = max(today - timedelta(days=a.recent), min(ileri, today))
    while d <= today and time.time() < end_t:  # ileri: son günler
        if scan_day(d, F, seen, stats):
            ileri = max(ileri, d)
        d += timedelta(days=1)
    limit = today - timedelta(days=MAX_BACK)
    while geri > limit and time.time() < end_t:  # geri: geçmişi doldur
        nd = geri - timedelta(days=1)
        if not scan_day(nd, F, seen, stats):
            break
        geri = nd
        time.sleep(0.4)
    for k in F:
        F[k].sort(key=lambda x: x[0], reverse=True)
    fp.write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'ileri': ileri.isoformat(), 'geri': geri.isoformat(), 'f': F},
                             ensure_ascii=False, separators=(',', ':')))
    print(f"fon kâr payı: {stats['n']} yeni bildirim ({stats['tam']} tutarlı), {len(F)} fon, kapsam {geri} → {ileri}")


if __name__ == '__main__':
    sys.exit(main())
