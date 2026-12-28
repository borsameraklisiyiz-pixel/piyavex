"""Borsa İstanbul şirket künyesi (KAP genel bilgiler sayfası): ortaklık yapısı (%3+ paylar), dahil olduğu endeksler,
sektör, pazar, faaliyet konusu, adres, internet adresi, kuruluş (tescil) tarihi, ödenmiş sermaye.
Ayrıca ABD endeks üyelikleri (S&P 500, Nasdaq 100, Dow Jones) Wikipedia listelerinden.
Çıktı: <out>/profile.json -> {t, b: {KOD: {...}}, u: {SEMBOL: [endeksler]}}"""
import concurrent.futures as cf, html, json, pathlib, re, sys, time, urllib.request

UA = {'User-Agent': 'Mozilla/5.0 (compatible; SinanlaFinans/1.0)', 'Accept-Language': 'tr-TR,tr;q=0.9'}


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception:  # noqa: BLE001
            time.sleep(3 * (i + 1))
    return None


def clean(v):
    v = re.sub(r'\\+u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), v).replace('\\', '')
    v = html.unescape(re.sub(r'<[^>]+>', ' ', v))
    return re.sub(r'\s+', ' ', v).strip()


def num(v):
    try:
        return float(v.replace('.', '').replace(',', '.'))
    except Exception:  # noqa: BLE001
        return None


def members():
    s = get('https://www.kap.org.tr/tr/bist-sirketler')
    if not s:
        return {}
    s = s.replace('\\"', '"')
    out = {}
    for m in re.finditer(r'"mkkMemberOid":"([0-9a-f]{32})","kapMemberTitle":"([^"]*)"[^{}]*?"stockCode":"([^"]*)"', s):
        oid, title, codes = m.groups()
        for c in re.split(r'[,\s]+', codes):
            if c and c not in out:
                out[c] = (oid, title)
    return out


def profile(code, oid):
    s = get('https://www.kap.org.tr/tr/sirket-bilgileri/genel/' + oid)
    if not s:
        return code, None
    s = s.replace('\\"', '"')
    it = {k: v for k, v in re.findall(r'"itemKey":"(kpy41_[a-z0-9_]+)","value":"((?:[^"\\]|\\.)*)"', s)}
    m = re.search(r'"itemKey":"kpy41_acc2_faaliyet_konu","value":"(.*?)","disclosureIndex"', s, re.S)
    if m:
        it['kpy41_acc2_faaliyet_konu'] = m.group(1)
    sh = []
    for name, cap, pct in re.findall(r'"shareholder":"([^"]*)","shareInCapital":"([^"]*)","ratioInCapital":"([^"]*)"', s):
        p = num(pct)
        if p is None or name.startswith('Toplam'):
            continue
        name = re.sub(r'\s*\((Other|Diğer)\)\s*$', '', clean(name)).strip() or 'Diğer'
        if any(x[0] == name for x in sh):
            continue
        sh.append([name, round(p, 2)])
    idx = [x.strip() for x in clean(it.get('kpy41_acc3_endeksler', '')).split('/') if x.strip()]
    d = {
        'o': sh,
        'e': idx,
        'sek': clean(it.get('kpy41_acc2_sektor', '')),
        'paz': clean(it.get('kpy41_acc3_sermaye_arac_pazar', '')),
        'fk': clean(it.get('kpy41_acc2_faaliyet_konu', ''))[:400],
        'adr': clean(it.get('kpy41_acc1_merkez_adresi', '')),
        'web': clean(it.get('kpy41_acc1_int_addres', '')),
        'kur': (re.match(r'(\d\d/\d\d/\d{4})', it.get('kpy41_acc4_tescil_tarihi', '')) or [None, None])[1],
        'ser': num(it.get('kpy41_acc5_odenmis_sermaye', '') or 'x'),
        'bdk': clean(it.get('kpy41_acc2_bdk', '')),
    }
    return code, {k: v for k, v in d.items() if v not in ('', None, [])}


def us_index():
    """S&P 500, Nasdaq 100, Dow Jones üyeleri (Wikipedia tabloları)."""
    res = {}
    for nm, url, col in [('S&P 500', 'https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', None),
                         ('Nasdaq 100', 'https://en.wikipedia.org/wiki/List_of_Nasdaq-100_companies', None),
                         ('Dow Jones', 'https://en.wikipedia.org/wiki/Dow_Jones_Industrial_Average', None)]:
        s = get(url)
        if not s:
            continue
        best = set()
        for tbl in re.findall(r'<table[^>]*class="wikitable[^"]*"[^>]*>(.*?)</table>', s, re.S):
            syms = set()
            for row in re.findall(r'<tr[^>]*>(.*?)</tr>', tbl, re.S):
                for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', row, re.S)[:3]:
                    t = clean(c)
                    if re.fullmatch(r'[A-Z]{1,5}(\.[A-Z])?', t) and t not in ('NYSE', 'NASDAQ', 'AMEX', 'ARCA'):
                        syms.add(t.replace('.', '-'))
                        break
            if len(syms) > len(best):
                best = syms
        syms = best
        if len(syms) > 20:
            for x in syms:
                res.setdefault(x, []).append(nm)
        print(nm, len(syms), file=sys.stderr)
    return res


def main():
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else None
    mem = members()
    print('KAP şirket:', len(mem), file=sys.stderr)
    old = {}
    if not only:
        try:
            old = json.loads(get('https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/kp/profile.json') or '{}').get('b', {})
        except Exception:  # noqa: BLE001
            old = {}
    todo = sorted([(c, o) for c, (o, _) in mem.items() if not only or c in only], key=lambda t: t[0] in old)
    b = {}
    with cf.ThreadPoolExecutor(3) as ex:
        for f in cf.as_completed([ex.submit(profile, c, o) for c, o in todo]):
            c, d = f.result()
            if d:
                b[c] = d
    print('Künye alınan:', len(b), '/', len(todo), file=sys.stderr)
    for c, d in old.items():
        if c not in b and c in mem:
            b[c] = d
    print('Eskilerle birlikte:', len(b), file=sys.stderr)
    if not only and len(b) < 300:
        sys.exit('Çok az şirket alındı, yayınlanmadı')
    u = us_index() if not only else {}
    (out / 'profile.json').write_text(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'b': b, 'u': u}, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
