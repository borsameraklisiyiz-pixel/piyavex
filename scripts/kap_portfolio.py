"""KAP'taki aylık "Portföy Dağılım Raporu" bildirimlerinden fon sayfası verisi üretir.

Her fonun aylık raporu (SPK'nın standart biçimi) şunları içerir: toplam değer, pay sayısı, ay sonu pay fiyatı,
aylık / yılbaşından beri / yıllık getiri, aylık ortalama varlık dağılımı ve ay sonundaki bütün pozisyonlar
(hisse, tahvil, fon, repo, mevduat …; fon toplam değerine göre ağırlıklarıyla).

Çıktılar (<out>/fp/):
  <KOD>.json   {t, m: [[ay, toplam_değer, pay_sayısı, pay_fiyatı, aylık%, yb%, yıllık%], ...] (eskiden yeniye),
                son: {ay, kaynak, tarih, dag: {sınıf: %}, ort: {sınıf: %}, gider, h: [[sembol, sınıf, %, nominal, ad]]},
                once: {ay, h: [...]}  (bir önceki ayın pozisyonları: artırılan/azaltılan için)}
  _sum.json    {t, f: {KOD: [ay, toplam_değer, pay_fiyatı, aylık%, yb%, yıllık%]}}  (fon listesindeki sütunlar için)
  _state.json  bulunan bildirimler ve tarama imleçleri

--sample KOD,KOD,... : yalnızca bu fonların son raporlarının metnini <out>/pfx/ altına yazar (biçim incelemesi için)
"""
import argparse
import concurrent.futures as cf
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BASE = 'https://www.kap.org.tr/tr/api/'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
KEEP_MONTHS = 121  # en çok 10 yıl + 1 ay geriye
SLEEP = 1.3
AYLAR_K = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


class Throttled(Exception):
    pass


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
            if e.code == 429:
                if i < tries - 1:
                    time.sleep(60 * (i + 1))
                    continue
                raise Throttled() from e
            if e.code >= 500 and i < tries - 1:
                time.sleep(5)
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(5)
                continue
            raise


E_CODES = set()   # emeklilik fonu kodları (main doldurur): bildirim konuları tanı için sayılır
E_DIAG = {}


def reports(d0: date, d1: date):
    """[d0, d1] aralığındaki portföy dağılım raporu bildirimleri (KAP tek sorguda en çok 2000 kayıt verir; aralık bölünür)"""
    out, step = [], 3
    d = d0
    while d <= d1:
        e = min(d1, d + timedelta(days=step - 1))
        rows = json.loads(req(BASE + 'disclosure/funds/byCriteria', {'fromDate': d.isoformat(), 'toDate': e.isoformat()}))
        if len(rows) >= 2000 and step > 1:
            step = 1
            continue
        for r in rows:
            subj = (r.get('subject') or '').strip()
            if r.get('fundCode') in E_CODES:
                E_DIAG[subj] = E_DIAG.get(subj, 0) + 1
            ok = subj == 'Portföy Dağılım Raporu' or (r.get('fundCode') in E_CODES and 'Portföy' in subj and 'Dağılım' in subj)
            if ok and r.get('attachmentCount') and r.get('fundCode'):
                out.append(r)
        d = e + timedelta(days=1)
        step = 3
        time.sleep(SLEEP)
    return out


def attachments(idx):
    j = json.loads(req(BASE + f'notification/attachment-detail/{idx}'))
    att = []
    for x in j if isinstance(j, list) else [j]:
        att += x.get('attachments') or []
    return att


def pdf_text(b, max_pages=40):
    """Raporun I-IV. bölümlerinin metni (V. bölüme gelince durur)"""
    import pdfplumber
    pages = []
    with pdfplumber.open(io.BytesIO(b)) as pdf:
        for p in pdf.pages[:max_pages]:
            t = p.extract_text(layout=True) or ''
            pages.append(t)
            if 'VI-A-' in t or 'VII-' in t:
                break
    return '\n\f\n'.join(pages)


# ---------- ayrıştırma ----------
NUM = r'-?[\d.]+,\d+'


def num(s):
    s = (s or '').strip()
    if not s:
        return None
    if ',' in s:
        s = s.replace('.', '').replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


def field(t, pat):
    m = re.search(pat + r'\s*:\s*(' + NUM + r'|-?\d+(?:\.\d+)?)', t)
    return num(m.group(1)) if m else None


ORT = [('Hisse Senedi', 'Hisse senedi'), ('Hazine Bonosu', 'Hazine bonosu'), ('Devlet Tahvili', 'Devlet tahvili'),
       ('Özel Sektör Tahvili', 'Özel sektör tahvili'), ('Kira Sertifikaları', 'Kira sertifikası'), ('Finansman Bonusu', 'Finansman bonosu'),
       ('TPP-TPP Borçlanma', 'Takasbank para piyasası'), ('BPP-BPP Borçlanma', 'Borsa para piyasası'), ('Opsiyon', 'Opsiyon'), ('Varant', 'Varant'),
       ('Değerli Maden', 'Kıymetli maden'), ('Mevduat', 'Mevduat'), ('Katilim Hesabı', 'Katılım hesabı'), ('Diğer', 'Diğer'),
       ('Teminat', 'Teminat'), ('Yatırım Fonu', 'Yatırım fonu'), ('Borsa Yatırım Fonu', 'Borsa yatırım fonu'), ('Repo-Trepo', 'Repo / ters repo'),
       ('Taahhütlü Alış-Satış İşlemleri', 'Taahhütlü işlemler'), ('Vaad Sözleşmesi İşlemleri', 'Vaad sözleşmesi')]

# alt başlık → (sınıf adı, tür)  tür: h=hisse, f=fon, b=borçlanma/diğer menkul, x=toplu gösterilen (repo, mevduat …), -=atla
CLS = [
    (r'Hisse\s+Yabanc', ('Yabancı hisse', 'h')), (r'^Hisse|HİSSE', ('Hisse senedi', 'h')), (r'Ödünç', ('Ödünç verilen', '-')),
    (r'Borsa\s+Y\.?\s*Fon|BORSA YATIRIM', ('Borsa yatırım fonu', 'f')), (r'Y\.\s*Fonu|Yatırım Fon|YATIRIM FON|Gayrimenkul Y|Girişim Serm', ('Yatırım fonu', 'f')),
    (r'Eurobond|EUROBOND', ('Eurobond', 'b')), (r'Kira Sert|KİRA SERT|Sukuk', ('Kira sertifikası', 'b')),
    (r'Hazine Bonosu|HAZİNE BONO', ('Hazine bonosu', 'b')), (r'Devlet Tahvil|DEVLET TAHV|Kamu|KAMU|DİBS', ('Devlet tahvili', 'b')),
    (r'Özel Sektör|ÖZEL SEKTÖR|Finansman Bono|Banka Bono|Varlığa Dayalı|İpoteğe|Yapılandırılmış|ÖST', ('Özel sektör borçlanma', 'b')),
    (r'Altın|ALTIN|Gümüş|GÜMÜŞ|Değerli Maden|DEĞERLİ MADEN|Kıymetli|KIYMETLİ', ('Kıymetli maden', 'b')),
    (r'REPO|Repo', ('Repo / ters repo', 'x')), (r'^TPP|^BPP|Para Piyasası|PARA PİYASASI', ('Takasbank para piyasası', 'x')),
    (r'MEVDUAT|Mevduat', ('Mevduat', 'x')), (r'KATILIM|Katılım Hesab', ('Katılım hesabı', 'x')),
    (r'VIOP|VİOP|Teminat|TEMİNAT', ('VİOP teminatı', 'x')), (r'Döviz|DÖVİZ', ('Döviz', 'x')),
    (r'TÜREV|Futures|Opsiyon|OPSİYON|Varant|VARANT|^Uzun$|^Kısa$|Forward|Swap', ('Türev', '-')),
    (r'^DİĞER$|^BORÇLANMA SENETLERİ$', None),
]
CUR = {'TL', 'TRY', 'USD', 'EUR', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'CNY', 'SAR', 'RUB', 'KWD', 'AED', 'QAR', 'XAU', 'XAG'}
ISIN = re.compile(r'^[A-Z]{2}[A-Z0-9]{9}\d$')
SKIP_HDR = ('VADEYE', 'DÖVİZ İHRAÇCI', 'MENKUL KIYMET', 'CİNSİ', 'GÜN ORANI', 'GRUP TOPLAMI', 'FON PORTFÖY DEĞERİ')


def classify(h):
    for pat, v in CLS:
        if re.search(pat, h):
            return v if v else ('Diğer', 'b')
    return None


def numx(s):
    """Hem 1.234,56 hem 1,234.56 biçimini okur; %, boşluk ve eksi işaretinin yeri önemsiz"""
    s = (s or '').replace('%', '').replace(' ', '').strip()
    neg = s.startswith('-') or s.endswith('-') or '(' in s
    s = s.strip('-()')
    if not s or not re.fullmatch(r'[\d.,]+', s):
        return None
    if ',' in s and '.' in s:
        s = s.replace('.', '').replace(',', '.') if s.rfind(',') > s.rfind('.') else s.replace(',', '')
    elif ',' in s:
        s = s.replace(',', '') if s.count(',') > 1 else s.replace(',', '.')
    elif s.count('.') > 1:
        s = s.replace('.', '')
    try:
        v = float(s)
    except ValueError:
        return None
    return -v if neg else v


CLS_B = [
    (r'YABANCI HİSSE', ('Yabancı hisse', 'h')), (r'HİSSE', ('Hisse senedi', 'h')), (r'VARANT|OPSİYON|VİOP İŞLEM|SWAP|FORWARD', ('Türev', '-')),
    (r'DEVLET TAHV|HAZİNE', ('Devlet tahvili', 'b')), (r'KİRA SERT', ('Kira sertifikası', 'b')), (r'YABANCI SABİT|EUROBOND', ('Eurobond', 'b')),
    (r'BANKA BONO|FİNANSMAN BONO|ÖZEL SEKTÖR|VARLIĞA DAYALI|GELİR ORTAKLIĞI|GELİRE ENDEKS|DÖVİZE ENDEKS|İPOTEĞE', ('Özel sektör borçlanma', 'b')),
    (r'ALTIN|KIYMETLİ MADEN|GÜMÜŞ', ('Kıymetli maden', 'b')), (r'KATILMA HESAB', ('Katılım hesabı', 'x')),
    (r'BORSA YATIRIM FON', ('Borsa yatırım fonu', 'f')), (r'KATILMA BELGE|YATIRIM FON|GİRİŞİM|GAYRİMENKUL', ('Yatırım fonu', 'f')),
    (r'VİOP NAKİT|TEMİNAT', ('VİOP teminatı', 'x')), (r'REPO', ('Repo / ters repo', 'x')), (r'PARA PİYASASI', ('Takasbank para piyasası', 'x')),
    (r'MEVDUAT', ('Mevduat', 'x')), (r'DÖVİZ', ('Döviz', 'x')), (r'DİĞER', ('Diğer', 'b')),
]
ORT_B = [('Hisse Senedi', 'Hisse senedi'), ('Devlet Tahvili Repo', 'Repo / ters repo'), ('Hazine Bonosu Repo', 'Repo / ters repo'), ('Devlet Tahvili', 'Devlet tahvili'),
         ('Özel Sektör Tahvili', 'Özel sektör tahvili'), ('Finansman Bonosu', 'Finansman bonosu'), ('Banka Bonosu', 'Banka bonosu'), ('Hazine Bonosu', 'Hazine bonosu'),
         ('Varlığa Dayalı Menkuller', 'Varlığa dayalı menkul'), ('Katılma Hesabı', 'Katılım hesabı'), ('Katılma Belgesi', 'Yatırım fonu'),
         ('Takasbank Para Piyasası', 'Takasbank para piyasası'), ('Kıymetli Madenler', 'Kıymetli maden'), ('VİOP Nakit Teminat İşlemleri', 'Teminat'),
         ('Euro Bond (Euro Tahvil Türk)', 'Eurobond'), ('Yabancı Hisse Senetleri', 'Yabancı hisse'), ('Vadeli Mevduat Döviz', 'Mevduat'),
         ('Borsa Yatırım Fonu', 'Borsa yatırım fonu'), ('Kira Sertifikası', 'Kira sertifikası'), ('Mevduat', 'Mevduat')]
NUMX = r'-?%?-?[\d.,]*\d%?'


def parse_b(t, code, head_only=False):
    """İkinci yaygın şablon ("1- FONU TANITICI BİLGİLER", "3- FON PORTFÖY DEĞERİ TABLOSU")"""
    flat = re.sub(r'\s+', ' ', t)
    head = flat[:8000]

    def f(pat):
        m = re.search(pat + r'\s*:\s*(' + NUMX + ')', head)
        return numx(m.group(1)) if m else None
    r = {'ay': None, 'v': f(r'TOPLAM DEĞER\s*/\s*NET VARLIK DEĞERİ'), 'n': f(r'KATILMA PAYI SAYISI'),
         'p': f(r'AY SONU KATILMA PAYI FİYATI'), 'pp': f(r'ÖNCEKİ AY KATILMA PAYI FİYATI'),
         'r1': f(r'AYLIK KATILMA PAYI FİYATI ARTIŞ ORANI'), 'ry': f(r'YILBAŞINA GÖRE FİYAT ARTIŞ ORANI'),
         'r12': f(r'YILLIK KATILMA PAYI FİYATI ARTIŞ ORANI'), 'gider': None}
    if r['v'] is None or r['p'] is None:
        return None
    fsec = head.split('AYLIK ORTALAMA PORTFÖYDEKİ', 1)[-1].split('G. AYLIK', 1)[0]
    ort = {}
    for k, lbl in ORT_B:
        m = re.search(r'(?<![\wİıŞşĞğÜüÖöÇç])' + re.escape(k) + r'\s*:\s*(' + NUMX + ')', fsec)
        if m:
            v = numx(m.group(1))
            if v:
                ort[lbl] = round(ort.get(lbl, 0) + v, 2)
            fsec = fsec.replace(m.group(0), ' ')
    r['ort'] = ort
    if head_only:
        return r
    sec = t.split('3- FON PORTFÖY DEĞERİ TABLOSU', 1)[-1]
    sec = re.split(r'\n\s*4- FON TOPLAM DEĞERİ', sec, maxsplit=1)[0]
    cur, agg, order, dag = None, {}, [], {}
    for ln in sec.split('\n'):
        s = re.sub(r'\s+', ' ', ln).strip()
        if not s:
            continue
        mh = re.match(r'^[A-ZÇĞİÖŞÜ]{1,2}\)\s+(.+)$', s)
        if mh:
            cur = next((v for pat, v in CLS_B if re.search(pat, mh.group(1))), ('Diğer', 'b'))
            continue
        if cur is None:
            continue
        if s.startswith('GRUP TOPLAMI'):
            last = s.split()[-1]
            w = numx(last) if '%' not in last else None
            if w is not None and cur[1] != '-':
                dag[cur[0]] = round(dag.get(cur[0], 0) + w, 2)
            continue
        if cur[1] in 'x-':
            continue
        tok = s.split()
        if not tok or tok[0] not in CUR and tok[0] != 'TRY':
            continue
        pi = next((i for i, x in enumerate(tok) if '%' in x), None)
        nums = [i for i, x in enumerate(tok[:pi]) if re.fullmatch(r'-?[\d.,]*\d', x) and numx(x) is not None and not re.fullmatch(r'\d\d\.\d\d\.\d\d(\d\d)?', x)]
        if not nums:
            continue
        if pi is not None and pi + 2 < len(tok) + 1 and len(tok) - pi == 3 and '%' not in tok[-1]:
            w = numx(tok[-1])
        else:
            val = numx(tok[nums[-1]])
            w = val / r['v'] * 100 if val is not None and r['v'] else None
        if w is None:
            continue
        isin = next((x for x in tok if ISIN.match(x)), None)
        first = nums[0]
        sym = isin if cur[1] == 'b' and isin else (tok[first - 1] if first > 1 and re.fullmatch(r'[A-Z0-9.]{2,8}', tok[first - 1]) else (isin or ' '.join(tok[1:4])))
        nm = ' '.join(x for x in tok[1:first - (0 if cur[1] == 'b' else 1)] if not re.search(r'\d', x))[:40]
        nom = numx(tok[first]) if cur[1] in 'hf' else None
        key = (cur[0], sym)
        if key not in agg:
            agg[key] = [sym, cur[0], 0.0, None, nm]
            order.append(key)
        a = agg[key]
        a[2] += w
        if nom is not None:
            a[3] = (a[3] or 0) + nom
    hs = [agg[k] for k in order]
    for a in hs:
        a[2] = round(a[2], 2)
        if a[3] is not None:
            a[3] = round(a[3], 2)
    for k in ('Repo / ters repo', 'Takasbank para piyasası', 'Mevduat', 'Katılım hesabı', 'VİOP teminatı', 'Döviz'):
        if dag.get(k):
            hs.append([k, k, dag[k], None, ''])
    if not dag:
        for a in hs:
            dag[a[1]] = round(dag.get(a[1], 0) + a[2], 2)
    rest = round(100 - sum(dag.values()), 2)
    if abs(rest) >= 0.05:
        dag['Diğer (alacak, borç, nakit)'] = rest
    r['dag'] = {k: v for k, v in sorted(dag.items(), key=lambda kv: -kv[1]) if abs(v) >= 0.01}
    r['h'] = sorted([a for a in hs if abs(a[2]) >= 0.005], key=lambda a: -a[2])
    if any(abs(v) > 150 for v in r['dag'].values()) or not r['h']:
        r['dag'] = r['h'] = None   # tablo okunamadı (bozuk metin): yalnızca başlık değerleri kalır
    return r


def parse(text, code, head_only=False):
    t = text.replace('\f', '\n')
    if 'III-FON PORTF' not in t and ('1- FONU TANITICI' in t or '3- FON PORTFÖY DEĞERİ TABLOSU' in t or 'KATILMA PAYI FİYATI' in t):
        return parse_b(t, code, head_only)
    if 'Toplam Değer' not in t or not head_only and 'III-FON PORTF' not in t:
        return None
    lines = [ln for ln in t.split('\n')]
    flat = re.sub(r'\s+', ' ', t)
    head = flat[:6000]
    m = re.search(r'(' + '|'.join(AYLAR_K) + r')\s*-\s*(\d{4})', head)
    ay = f'{m.group(2)}-{AYLAR_K.index(m.group(1)) + 1:02d}' if m else None
    r = {
        'ay': ay,
        'v': field(head, r'Toplam Değer/Net Varlık Değeri'),
        'n': field(head, r'Katılma Payı Sayısı'),
        'p': field(head, r'Ay Sonu Pay Fiyatı \(TL\)'),
        'pp': field(head, r'Önceki Ay Pay Fiyatı \(TL\)'),
        'r1': field(head, r'Aylık Pay Fiyatı Artış Oranı \(TL\)'),
        'ry': field(head, r'Yılbaşına Göre Fiyat Artış Oranı'),
        'r12': field(head, r'Yıllık Pay Fiyatı Artış Oranı'),
    }
    fsec = flat.split('F-)Aylık Ortalama', 1)[-1].split('G-)Aylık Ortalama', 1)[0]
    ort = {}
    for k, lbl in ORT:
        mm = re.search(r'[a-z]\d?-\)\s*' + re.escape(k) + r'\s*:\s*(' + NUM + r'|-?\d+\.\d+)', fsec)
        v = num(mm.group(1)) if mm else None
        if v:
            ort[lbl] = round(v, 2)
    r['ort'] = ort
    if head_only:
        return r
    vsec = flat.split('V-AY İÇİNDE YAPILAN GİDERLER', 1)[-1].split('VI-', 1)[0] if 'V-AY İÇİNDE YAPILAN GİDERLER' in flat else ''
    pairs = re.findall(r'(' + NUM + r')\s+(' + NUM + r')\s*%', vsec)
    r['gider'] = num(pairs[-1][1]) if pairs else None

    # III. bölüm: pozisyonlar
    sec, on = [], False
    for ln in lines:
        if 'III-FON PORTF' in ln:
            on = True
            continue
        if on and ('IV-FON TOPLAM' in ln or re.match(r'\s*FON PORTFÖY DEĞERİ', ln)):
            break
        if on:
            sec.append(ln)
    mt = re.search(r'A-\)Fonun Adı\s*:\s*(.+?)\s+B-\)', head)
    title = mt.group(1).strip() if mt else '#'
    cur = ('Hisse senedi', 'h')
    agg, order = {}, []
    rowre = re.compile(r'(' + NUM + r')\s+(' + NUM + r')(?:\s+(' + NUM + r'))?\s*$')
    for ln in sec:
        s = re.sub(r'\s+', ' ', ln).strip()
        if not s or s == title or re.fullmatch(r'\S+-\d{4}', s) or s.startswith(SKIP_HDR):
            continue
        ind = len(ln) - len(ln.lstrip())
        mrow = rowre.search(s)
        if not mrow:
            if ind <= 8 and not re.search(r'\d', s):
                c = classify(s)
                if c:
                    cur = c
            continue
        if s.startswith('GRUP TOPLAMI'):
            continue
        if cur[1] == '-':
            continue
        nums = re.findall(NUM, s)
        w = num(nums[-1])
        if w is None:
            continue
        tok = s.split()
        if cur[1] == 'x':
            key = (cur[0], cur[0])
            nm, nom = '', None
        else:
            ci = next((i for i, x in enumerate(tok[:5]) if x in CUR), None)
            sym = tok[0]
            if cur[1] == 'f':
                sym = re.split(r'[-\s]', sym)[0]
            first_num = next((x for x in tok[1:] if re.fullmatch(NUM, x)), None)
            nom = num(first_num) if cur[1] in 'hf' else None
            nm = ''
            if ci is not None:
                ws = []
                for x in tok[ci + 1:]:
                    if re.fullmatch(NUM, x) or re.fullmatch(r'[\d/]+', x) or ISIN.match(x):
                        break
                    ws.append(x)
                nm = ' '.join(ws)[:40]
            key = (cur[0], sym)
        if key not in agg:
            agg[key] = [key[1], cur[0], 0.0, None, nm]
            order.append(key)
        a = agg[key]
        a[2] += w
        if nom is not None:
            a[3] = (a[3] or 0) + nom
    hs = [agg[k] for k in order]
    for a in hs:
        a[2] = round(a[2], 2)
        if a[3] is not None:
            a[3] = round(a[3], 2)
    dag = {}
    for a in hs:
        dag[a[1]] = round(dag.get(a[1], 0) + a[2], 2)
    rest = round(100 - sum(dag.values()), 2)
    if abs(rest) >= 0.05:
        dag['Diğer (alacak, borç, nakit)'] = rest
    r['dag'] = {k: v for k, v in sorted(dag.items(), key=lambda kv: -kv[1]) if abs(v) >= 0.01}
    r['h'] = sorted([a for a in hs if a[1] not in ('Türev',) and abs(a[2]) >= 0.005], key=lambda a: -a[2])
    return r


# ---------- iş akışı ----------
def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def load(p, default):
    try:
        return json.loads(p.read_text())
    except Exception:  # noqa: BLE001
        return default


MONTH_RE = re.compile(r'^\d{4}-(0[1-9]|1[0-2])$')


def month_key(r):
    """Yalnızca aylık raporlar ("11. Ay"); bazı fonların haftalık raporları atlanır"""
    m = re.match(r'\s*(\d{1,2})\s*\.\s*Ay\b', r.get('ruleType') or '')
    y = r.get('year')
    if not m or not y:
        return None
    mo = int(m.group(1))
    try:
        return f'{int(y)}-{mo:02d}' if 1 <= mo <= 12 else None
    except (TypeError, ValueError):
        return None


def discover(st, today, back_days):
    """Yeni bildirimleri bul: son günler + geriye doğru (her çalışmada back_days gün)"""
    idx = st.setdefault('idx', {})

    def add(rows):
        n = 0
        for r in rows:
            mk = month_key(r)
            if not mk:
                continue
            d = idx.setdefault(r['fundCode'], {})
            if mk not in d or r['disclosureIndex'] > d[mk][0]:
                d[mk] = [r['disclosureIndex'], (r.get('publishDate') or '')[:10]]
                n += 1
        return n
    fwd = date.fromisoformat(st.get('fwd') or (today - timedelta(days=8)).isoformat())
    n = add(reports(min(fwd, today) - timedelta(days=2), today))
    st['fwd'] = today.isoformat()
    limit = today - timedelta(days=31 * KEEP_MONTHS + 10)
    back = date.fromisoformat(st.get('back') or (today - timedelta(days=8)).isoformat())
    if back > limit and back_days > 0:
        b0 = max(limit, back - timedelta(days=back_days))
        n += add(reports(b0, back - timedelta(days=1)))
        st['back'] = b0.isoformat()
    top = sorted(E_DIAG.items(), key=lambda kv: -kv[1])[:8]
    print(f'emeklilik fonu bildirimleri (konu: adet): {top}', file=sys.stderr)
    return n


def pick_main(att, code):
    """İki ek varsa (rapor + 'A' ekli alım-satım listesi) asıl raporu öne al"""
    def score(f):
        n = (f.get('fileName') or '').upper()
        e = (f.get('fileExtension') or '').lower()
        return (e != 'pdf', bool(re.search(r'\d{4}\.\d{2}[A-Z]\.PDF$', n)), n)
    return sorted(att, key=score)


def download(code, idx):
    """Asıl rapor PDF'ini indir: (dosya adı, bayt) ya da None"""
    att = attachments(idx)
    time.sleep(SLEEP)
    for f in pick_main(att, code)[:1]:
        if (f.get('fileExtension') or '').lower() != 'pdf':
            return None
        b = req(BASE + 'file/download/' + f['objId'], timeout=90)
        time.sleep(SLEEP)
        return f.get('fileName'), b
    return None


def parse_pdf(b, code, head_only, fname):
    """Ayrı süreçte çalışır (PDF okuma yavaş; indirmeyle paralel yürür)"""
    try:
        r = parse(pdf_text(b, 1 if head_only else 40), code, head_only)
    except Exception as e:  # noqa: BLE001
        return None, f'pdf okunamadı: {code} {fname} {repr(e)[:120]}'
    if r:
        r['kaynak'] = fname
    return r, None


def write_fund(out, code, months, latest, prev):
    m = [[k] + [months[k].get(x) for x in ('v', 'n', 'p', 'r1', 'ry', 'r12')] for k in sorted(months)]
    j = {'t': now_iso(), 'm': m}
    if latest:
        j['son'] = {k: latest.get(k) for k in ('ay', 'kaynak', 'tarih', 'dag', 'ort', 'gider', 'h')}
    if prev:
        j['once'] = {'ay': prev.get('ay'), 'h': prev.get('h')}
    (out / f'{code}.json').write_text(json.dumps(j, ensure_ascii=False, separators=(',', ':')))


def run(out_root: Path, budget_min, back_days, prio_codes):
    t0 = time.time()
    out = out_root / 'fp'
    out.mkdir(parents=True, exist_ok=True)
    st = load(out / '_state.json', {})
    today = datetime.now(timezone.utc).date()
    try:
        n = discover(st, today, back_days)
        print('yeni/güncellenen bildirim:', n, file=sys.stderr)
    except Throttled:
        print('KAP istek sınırı (bildirim taraması)', file=sys.stderr)
    except Exception as e:  # noqa: BLE001
        print('bildirim taraması hatası:', repr(e)[:200], file=sys.stderr)
    (out / '_state.json').write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')))

    done = st.setdefault('done', {})    # KOD -> {ay: disclosureIndex}
    if st.get('ver') != 2:   # ikinci rapor şablonu eklendi: okunamayanları yeniden dene
        st['bad'] = {}
        st['ver'] = 2
    # eski sürümün ay sandığı haftalık rapor kayıtlarını temizle
    for key in ('idx', 'done', 'bad'):
        for c, d in list(st.get(key, {}).items()):
            for k in [k for k in d if not MONTH_RE.match(k)]:
                d.pop(k)
            if not d:
                st[key].pop(c)
    for pth in out.glob('.*.raw.json'):
        raw = load(pth, {})
        badk = [k for k in raw if not MONTH_RE.match(k)]
        if badk:
            for k in badk:
                raw.pop(k)
            c = pth.name[1:-9]
            if raw:
                pth.write_text(json.dumps(raw, ensure_ascii=False, separators=(',', ':')))
                ks = sorted(raw)
                write_fund(out, c, raw, raw[ks[-1]] if raw[ks[-1]].get('h') is not None else None,
                           raw[ks[-2]] if len(ks) > 1 and raw[ks[-2]].get('h') is not None else None)
            else:
                pth.unlink()
                (out / f'{c}.json').unlink(missing_ok=True)
    bad = st.setdefault('bad', {})      # KOD -> {ay: disclosureIndex} (ayrıştırılamadı)
    idx = st.get('idx', {})
    prio = {c: i for i, c in enumerate(prio_codes)}
    todo = []
    for c, ms in idx.items():
        for mk, (di, pd) in ms.items():
            if done.get(c, {}).get(mk) == di or bad.get(c, {}).get(mk) == di:
                continue
            todo.append((mk, c, di, pd))
    # getiri tablosunun ihtiyaç duyduğu aylar önce (her fonun son ayından 1, 3, 6, 12, 36, 60, 120 ay önce ve önceki aralık),
    # sonra en yeni ay (herkese açık fonlar önce) ve geriye doğru
    def mshift(mk, n):
        t = int(mk[:4]) * 12 + int(mk[5:7]) - 1 - n
        return f'{t // 12}-{t % 12 + 1:02d}'
    key_m = {}
    for c, ms in idx.items():
        if ms:
            top = max(ms)
            key_m[c] = {top, f'{int(top[:4]) - 1}-12'} | {mshift(top, n) for n in (1, 3, 6, 12, 24, 36, 60, 120)}
    todo.sort(key=lambda x: (x[0] not in key_m.get(x[1], ()), -int(x[0].replace('-', '')), prio.get(x[1], 10 ** 6), x[1]))
    print('işlenecek rapor:', len(todo), file=sys.stderr)
    cache = {}
    cnt = {'ok': 0, 'err': 0}

    def store(item, r, msg):
        mk, c, di, pd = item
        if not r:
            bad.setdefault(c, {})[mk] = di
            cnt['err'] += 1
            if msg:
                print(msg, file=sys.stderr)
            return
        r['tarih'] = pd
        r['ay'] = mk
        if c not in cache:
            cache[c] = load(out / f'.{c}.raw.json', {})
        raw = cache[c]
        raw[mk] = r
        # yalnızca son iki ayın pozisyonları saklanır; eski aylarda başlık değerleri yeter
        keep = sorted(raw)[-2:]
        for k in raw:
            if k not in keep:
                for x in ('h', 'dag', 'ort', 'gider', 'kaynak'):
                    raw[k].pop(x, None)
        for k in sorted(raw)[:-KEEP_MONTHS]:
            raw.pop(k)
        (out / f'.{c}.raw.json').write_text(json.dumps(raw, ensure_ascii=False, separators=(',', ':')))
        ks = sorted(raw)
        write_fund(out, c, raw, raw[ks[-1]] if raw[ks[-1]].get('h') is not None else None,
                   raw[ks[-2]] if len(ks) > 1 and raw[ks[-2]].get('h') is not None else None)
        done.setdefault(c, {})[mk] = di
        cnt['ok'] += 1
        if cnt['ok'] % 25 == 0:
            (out / '_state.json').write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')))

    strikes = 0
    pending = {}

    def drain(block=False, limit=0):
        while pending and (block or len(pending) > limit or any(f.done() for f in pending)):
            fs = [f for f in pending if f.done()]
            if not fs:
                f = next(iter(cf.wait(list(pending), return_when=cf.FIRST_COMPLETED)[0]))
                fs = [f]
            for f in fs:
                item = pending.pop(f)
                try:
                    r, msg = f.result()
                except Exception as e:  # noqa: BLE001
                    r, msg = None, f'ayrıştırma hatası: {item[1]} {repr(e)[:120]}'
                store(item, r, msg)
            if not block and len(pending) <= limit:
                break

    with cf.ProcessPoolExecutor(max_workers=3) as pool:
        for item in todo:
            mk, c, di, pd = item
            if time.time() - t0 > budget_min * 60:
                break
            # pozisyonlar yalnızca fonun en yeni iki ayı için gerekir; daha eski aylarda ilk sayfa (başlık değerleri) yeter
            newest = sorted(idx.get(c, {}))[-2:]
            try:
                got = download(c, di)
                strikes = 0
            except Throttled:
                strikes += 1
                print('KAP istek sınırı; bekleniyor', file=sys.stderr)
                if strikes >= 3:
                    break
                time.sleep(120)
                continue
            except Exception as e:  # noqa: BLE001
                store(item, None, f'hata: {c} {mk} {repr(e)[:160]}')
                continue
            if not got:
                store(item, None, f'PDF yok: {c} {mk}')
                continue
            pending[pool.submit(parse_pdf, got[1], c, mk not in newest, got[0])] = item
            drain(limit=6)
        drain(block=True)
    ok, err = cnt['ok'], cnt['err']
    (out / '_state.json').write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')))
    # özet: fon listesi sütunları
    summ, pxs = {}, {}
    for p in out.glob('.*.raw.json'):
        c = p.name[1:-9]
        raw = load(p, {})
        if not raw:
            continue
        k = max(raw)
        x = raw[k]
        # getiri tablosu için geçmiş ay sonu fiyatları: 1, 3, 6 ay, yıl başı (önceki aralık), 1, 3, 5 yıl önce
        y0, m0 = int(k[:4]), int(k[5:7])

        def back(n):
            t = y0 * 12 + m0 - 1 - n
            return f'{t // 12}-{t % 12 + 1:02d}'

        def px(mk):
            v = (raw.get(mk) or {}).get('p')
            return v if isinstance(v, (int, float)) and v > 0 else None
        hist = [px(back(n)) for n in (1, 3, 6)] + [px(f'{y0 - 1}-12')] + [px(back(n)) for n in (12, 36, 60, 120)]
        summ[c] = [k, x.get('v'), x.get('p'), x.get('r1'), x.get('ry'), x.get('r12'), hist]
        # seçilen tarih aralığı için aylık ay sonu fiyat serisi: [ilk ay, fiyat, fiyat, ...] (eksik ay null)
        ks = sorted(m for m in raw if px(m))
        if ks:
            a0 = int(ks[0][:4]) * 12 + int(ks[0][5:7]) - 1
            a1 = int(ks[-1][:4]) * 12 + int(ks[-1][5:7]) - 1
            pxs[c] = [ks[0]] + [px(f'{t // 12}-{t % 12 + 1:02d}') for t in range(a0, a1 + 1)]
    (out / '_sum.json').write_text(json.dumps({'t': now_iso(), 'f': summ}, ensure_ascii=False, separators=(',', ':')))
    (out / '_px.json').write_text(json.dumps({'t': now_iso(), 'f': pxs}, separators=(',', ':')))
    print(f'portföy raporu: {ok} işlendi, {err} hata, kalan {max(0, len(todo) - ok - err)}, özet {len(summ)} fon', file=sys.stderr)
    write_hold(out)


def write_hold(out):
    """Hisse sayfasındaki "Fon pozisyonu" için ters dizin: hs/<HİSSE>.json = {t, f: [[fon, %, lot, önceki_lot, ay, TL]]}.

    Her fonun en son aylık raporundaki BIST hisseleri; önceki lot, bir önceki ayın raporundan (yoksa null).
    """
    H, EXIT = {}, {}
    for p in out.glob('*.json'):
        if p.name.startswith(('_', '.')):
            continue
        j = load(p, {})
        son = j.get('son') or {}
        ay = son.get('ay')
        if not son.get('h') or not ay:
            continue
        # önceki ayda tutup bu ay hiç tutmadığı hisseler: fondan çıkış
        if (j.get('once') or {}).get('h'):
            now_s = {x[0] for x in son['h'] if x[1] == 'Hisse senedi'}
            for x in j['once']['h']:
                if x[1] == 'Hisse senedi' and x[3] and x[0] not in now_s and re.fullmatch(r'[A-ZÇĞİÖŞÜ0-9]{3,6}', x[0] or ''):
                    EXIT.setdefault(x[0], []).append([p.stem, x[3], ay])
        tot = None
        for r in reversed(j.get('m') or []):
            if r[0] == ay:
                tot = r[1]
                break
        prev = {}
        for x in (j.get('once') or {}).get('h') or []:
            if x[1] == 'Hisse senedi' and x[3] is not None:
                prev[x[0]] = x[3]
        for x in son['h']:
            sym, cls, w, lot = x[0], x[1], x[2], x[3]
            if cls != 'Hisse senedi' or not re.fullmatch(r'[A-ZÇĞİÖŞÜ0-9]{3,6}', sym or '') or not w:
                continue
            tl = round(tot * w / 100) if tot else None
            H.setdefault(sym, []).append([p.stem, w, lot, prev.get(sym, 0) if (j.get('once') or {}).get('h') else None, ay, tl])
    hd = out / 'hs'
    hd.mkdir(exist_ok=True)
    for f in hd.glob('*.json'):
        if f.stem not in H and not f.stem.startswith('_'):
            f.unlink()
    t = now_iso()
    for sym, rows in H.items():
        rows.sort(key=lambda r: -(r[5] or 0))
        (hd / f'{sym}.json').write_text(json.dumps({'t': t, 'f': rows}, ensure_ascii=False, separators=(',', ':')))
    print(f'fon pozisyonu: {len(H)} hisse', file=sys.stderr)
    write_top(hd, H, EXIT, t)


def write_top(hd, H, EXIT, t):
    """Fonlar bölümündeki "fonların hisse tercihleri" özeti: hs/_top.json
    h: [[hisse, tutan_fon, toplam_TL, toplam_lot, artıran, azaltan, yeni_giren, çıkan, net_lot, tahmini_net_TL], ...]
    Net alım/satım önceki ayın raporu olan fonlardan hesaplanır; TL karşılığı fonların bildirdiği ay sonu değer/lot oranıyla tahmindir."""
    # yalnızca çoğu fonun raporladığı son ay: farklı aylar karışmasın
    months, funds = {}, {}
    for L in H.values():
        for r in L:
            funds.setdefault(r[4], set()).add(r[0])
    for k, v in funds.items():
        months[k] = len(v)
    ay = max(months, key=lambda k: (months[k], k)) if months else None
    # son ay ve bir önceki ay: fonların çoğu raporunu ayın ilk haftalarında yayımlar, yeni ay tamamlanana dek önceki ay da sayılır
    if ay:
        y, m = int(ay[:4]), int(ay[5:7])
        ay0 = f'{y - (m == 1)}-{12 if m == 1 else m - 1:02d}'
    else:
        ay0 = None
    ok = {ay, ay0}
    rows = []
    for sym in set(H) | set(EXIT):
        L, X = [r for r in H.get(sym, []) if r[4] in ok], [x for x in EXIT.get(sym, []) if x[2] in ok]
        if not L and not X:
            continue
        px = sorted(r[5] / r[2] for r in L if r[5] and r[2])
        price = px[len(px) // 2] if px else None
        up = dn = new = 0
        net = 0.0
        for r in L:
            if r[3] is None:
                continue
            d = (r[2] or 0) - r[3]
            if r[3] == 0:
                new += 1
            elif d > r[3] * 0.001:
                up += 1
            elif d < -r[3] * 0.001:
                dn += 1
            net += d
        for x in X:
            net -= x[1]
        tot_tl = sum(r[5] or 0 for r in L)
        tot_lot = sum(r[2] or 0 for r in L)
        rows.append([sym, len(L), round(tot_tl), round(tot_lot), up, dn, new, len(X), round(net), round(net * price) if price else None])
    rows.sort(key=lambda r: (-r[1], -r[2]))
    (hd / '_top.json').write_text(json.dumps({'t': t, 'ay': ay, 'ay0': ay0, 'nf': len(set().union(*(funds.get(k, set()) for k in ok))), 'nf1': months.get(ay, 0), 'h': rows}, ensure_ascii=False, separators=(',', ':')))
    print(f'fon tercihleri: {len(rows)} hisse, en yaygın rapor ayı {ay}', file=sys.stderr)


def sample(out_root, codes, days):
    out = out_root / 'pfx'
    out.mkdir(parents=True, exist_ok=True)
    rs = reports(date.today() - timedelta(days=days), date.today())
    latest = {}
    for r in rs:
        c = r.get('fundCode')
        if c and (c not in latest or r['disclosureIndex'] > latest[c]['disclosureIndex']):
            latest[c] = r
    for c in codes:
        r = latest.get(c)
        if not r:
            print('rapor yok:', c, file=sys.stderr)
            continue
        att = attachments(r['disclosureIndex'])
        print('ekler:', c, [(f.get('fileName'), f.get('fileExtension')) for f in att], file=sys.stderr)
        for k, f in enumerate(pick_main(att, c)[:2]):
            b = req(BASE + 'file/download/' + f['objId'])
            txt = pdf_text(b) if (f.get('fileExtension') or '').lower() == 'pdf' else b[:200000].decode('utf-8', 'replace')
            (out / f'{c}_{k}.txt').write_text(f"# {f.get('fileName')} {r['publishDate']} {r.get('ruleType')}\n" + txt)
            time.sleep(SLEEP)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    ap.add_argument('--sample', default='')
    ap.add_argument('--days', type=int, default=12)
    ap.add_argument('--budget', type=float, default=25, help='en çok kaç dakika')
    ap.add_argument('--back-days', type=int, default=24, help='her çalışmada geriye doğru kaç gün bildirim taranır')
    ap.add_argument('--parse', default='', help='yerel metin dosyasını ayrıştırıp yazdır (deneme)')
    a = ap.parse_args()
    if a.parse:
        print(json.dumps(parse(Path(a.parse).read_text(), ''), ensure_ascii=False, indent=1))
        return
    root = Path(a.out)
    if a.sample:
        sample(root, [c.strip().upper() for c in a.sample.split(',') if c.strip()], a.days)
        return
    funds = load(root / 'funds.json', {})
    # öncelik: herkese açık yatırım fonları, sonra emeklilik, en son serbest fonlar
    rows = funds.get('f') or []
    prio = [r[0] for r in rows if r[6] == 'Y' and not r[5]] + [r[0] for r in rows if r[6] == 'E'] + [r[0] for r in rows if r[6] == 'Y' and r[5]]
    E_CODES.update(r[0] for r in rows if r[6] == 'E')
    run(root, a.budget, a.back_days, prio)


if __name__ == '__main__':
    main()
