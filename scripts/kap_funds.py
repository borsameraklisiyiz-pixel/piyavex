"""KAP'ın herkese açık fon listelerinden (yatırım fonları, emeklilik fonları) tüm fonları ve fon sayfalarındaki ayrıntıları toplar.

Çıktılar:
  funds.json      {t, k: [kurucular], f: [[kod, ad, kurucu_no, şemsiye/tür, kategori, serbest(0/1), grup('Y'|'E'), kap_adresi], ...]}
  fd/<KOD>.json   fonun KAP sayfasındaki bilgiler (yönetim ücreti, risk değeri, strateji, yöneticiler, alım-satım esasları …)
Fiyat ve getiri KAP'ta yok (yalnızca TEFAS'ta).
"""
import argparse
import calendar
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = 'https://www.kap.org.tr'
LISTS = [('YF', 'Y'), ('EYF', 'E'), ('OKS', 'E')]
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
TR_ASCII = str.maketrans({'ç': 'c', 'Ç': 'c', 'ğ': 'g', 'Ğ': 'g', 'ı': 'i', 'I': 'i', 'İ': 'i', 'ö': 'o', 'Ö': 'o', 'ş': 's', 'Ş': 's',
                          'ü': 'u', 'Ü': 'u', 'â': 'a', 'Â': 'a', 'î': 'i', 'Î': 'i', 'û': 'u', 'Û': 'u'})
TR_UP = str.maketrans('iı', 'İI')


def up(s):
    return (s or '').translate(TR_UP).upper()


def slug(code, name):
    s = (code + ' ' + (name or '')).translate(TR_ASCII).lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


SEMSIYE = [
    ('PARA PİYASASI', 'Para Piyasası'), ('BORÇLANMA ARAÇLARI', 'Borçlanma Araçları'), ('HİSSE SENEDİ', 'Hisse Senedi'),
    ('DEĞİŞKEN', 'Değişken'), ('KARMA', 'Karma'), ('FON SEPETİ', 'Fon Sepeti'), ('KIYMETLİ MADEN', 'Kıymetli Madenler'),
    ('KATILIM', 'Katılım'), ('SERBEST', 'Serbest'), ('GAYRİMENKUL', 'Gayrimenkul'), ('GİRİŞİM', 'Girişim'),
]
EMEKLILIK = [
    ('OKS', 'OKS (Otomatik Katılım)'), ('OTOMATİK KATILIM', 'OKS (Otomatik Katılım)'), ('KATKI', 'Katkı'), ('BAŞLANGIÇ', 'Başlangıç'),
    ('STANDART', 'Standart'), ('KATILIM', 'Katılım'), ('PARA PİYASASI', 'Para Piyasası'), ('ALTIN', 'Altın'),
    ('HİSSE', 'Hisse Senedi'), ('BORÇLANMA', 'Borçlanma Araçları'), ('KAMU', 'Borçlanma Araçları'), ('DÖVİZ', 'Döviz'),
    ('EUROBOND', 'Döviz'), ('ENDEKS', 'Endeks'), ('DEĞİŞKEN', 'Değişken'), ('KARMA', 'Karma'), ('FON SEPETİ', 'Fon Sepeti'),
]
KATEGORI = [
    ('PARA PİYASASI', 'Para Piyasası'), ('KİRA SERTİFİKA', 'Kira Sertifikası'), ('EUROBOND', 'Eurobond'),
    ('GÜMÜŞ', 'Gümüş'), ('ALTIN', 'Altın'), ('KIYMETLİ MADEN', 'Kıymetli Madenler'),
    ('TEKNOLOJİ', 'Teknoloji'), ('BANKA', 'Bankacılık'), ('TEMETTÜ', 'Temettü'), ('SÜRDÜRÜLEBİLİR', 'Sürdürülebilirlik'),
    ('ENERJİ', 'Enerji'), ('SAĞLIK', 'Sağlık'), ('SPOR', 'Spor'), ('İHRACAT', 'İhracatçı Şirketler'),
    ('ARBİTRAJ', 'Arbitraj'), ('ENDEKS', 'Endeks'), ('BIST 30', 'Endeks'), ('BIST 100', 'Endeks'),
    ('YABANCI', 'Yabancı'), ('DÖVİZ', 'Döviz'), ('KISA VADELİ', 'Kısa Vadeli Borçlanma'), ('UZUN VADELİ', 'Uzun Vadeli Borçlanma'),
    ('FON SEPETİ', 'Fon Sepeti'), ('KATILIM', 'Katılım'), ('HİSSE', 'Hisse Senedi'), ('BORÇLANMA', 'Borçlanma Araçları'),
    ('DEĞİŞKEN', 'Değişken'), ('KARMA', 'Karma'),
]


def classify(table, text, default=''):
    for k, v in table:
        if k in text:
            return v
    return default


def get(url, timeout=60):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html', 'Accept-Language': 'tr'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def flight(html):
    """Next.js sayfasındaki self.__next_f.push([1,"…"]) parçalarını birleştirip çözer."""
    out = []
    for m in re.finditer(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', html):
        try:
            out.append(json.loads('"' + m.group(1) + '"'))
        except Exception:  # noqa: BLE001
            pass
    return ''.join(out) + '\n' + html.replace('\\"', '"')


REF = re.compile(r'^\$([0-9a-f]{1,6})$')


def resolver(t):
    """Next.js RSC akışında uzun metinler ayrı satırda durur ("3f:T1a2,<metin>"); değerde yalnızca "$3f" görünür."""
    cache = {}

    def text(ref):
        if ref not in cache:
            m = re.search(r'(?:^|\n|\])' + ref + r':T([0-9a-f]+),', t)
            if not m:
                cache[ref] = None
            else:
                n = int(m.group(1), 16)
                cache[ref] = t[m.end():m.end() + n * 2].encode('utf-8')[:n].decode('utf-8', 'ignore')
        return cache[ref]

    def walk(v):
        if isinstance(v, str):
            m = REF.match(v)
            if m:
                r = text(m.group(1))
                return r if r is not None else ''
            return v
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        return v
    return walk


def fix(s):
    if not isinstance(s, str):
        return s
    s = re.sub(r'(?<=[\w)])\?(?=\w)', '’', s)  # KAP verisinde kesme işareti "?" olarak geliyor
    return re.sub(r'[ \t]+', ' ', s.replace('\\n', '\n')).strip()


# ---------------------------------------------------------------- liste
def fund_list(out: Path, max_age):
    f = out / 'funds.json'
    if f.exists():   # yaş, içindeki "t" alanından: dosya her çalışmada daldan yeniden açıldığı için dosya tarihi hep yenidir
        try:
            old = json.loads(f.read_text())
            age = time.time() - calendar.timegm(time.strptime(old['t'], '%Y-%m-%dT%H:%MZ'))
            if age < max_age * 3600 and old.get('f') and len(old['f'][0]) >= 8:
                print('fon listesi güncel, atlandı', file=sys.stderr)
                return old
        except Exception:  # noqa: BLE001
            pass
    recs = {}
    for path, grp in LISTS:
        try:
            t = flight(get(f'{BASE}/tr/YatirimFonlari/{path}'))
        except Exception as e:  # noqa: BLE001
            print(f'KAP {path} listesi açılmadı:', repr(e)[:200], file=sys.stderr)
            continue
        n = 0
        for o in re.findall(r'\{[^{}]*?"fundCode":"[A-Z0-9]+"[^{}]*\}', t):
            try:
                j = json.loads(o)
            except Exception:  # noqa: BLE001
                continue
            if j.get('fundState', 'Y') != 'Y' or j['fundCode'] in recs or not (j.get('fundName') or '').strip():
                continue
            j['_grp'], j['_list'] = grp, path
            recs[j['fundCode']] = j
            n += 1
        print(f'KAP {path}: {n} fon', file=sys.stderr)
    if len(recs) < 300:
        print('KAP fon listesi beklenenden kısa:', len(recs), '— funds.json korunuyor', file=sys.stderr)
        return json.loads(f.read_text()) if f.exists() else None
    kur, kix, rows = [], {}, []
    for code in sorted(recs):
        j = recs[code]
        name = re.sub(r'\s+', ' ', j.get('fundName') or '').strip()
        mem = re.sub(r'\s+', ' ', j.get('fundMemberTitle') or j.get('umbMemberTitle') or '').strip()
        if mem not in kix:
            kix[mem] = len(kur)
            kur.append(mem)
        umb, nm = up(j.get('umbFundName')), up(name)
        if j['_grp'] == 'E':
            sem = 'OKS (Otomatik Katılım)' if j['_list'] == 'OKS' else classify(EMEKLILIK, nm, 'Diğer')
            serbest = 0
        else:
            sem = classify(SEMSIYE, umb) or classify(SEMSIYE, nm, 'Diğer')
            serbest = 1 if (j.get('fundClass') == 'SF' or 'SERBEST' in umb or 'SERBEST' in nm) else 0
        kat = classify(KATEGORI, nm, sem)
        rows.append([code, name, kix[mem], sem, kat, serbest, j['_grp'], slug(code, name)])
    data = {'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'k': kur, 'f': rows}
    f.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    print('KAP fon listesi:', len(rows), 'fon,', len(kur), 'kurucu', file=sys.stderr)
    return data


# ---------------------------------------------------------------- fon sayfası
def first(v):
    return v[0] if isinstance(v, list) and v and isinstance(v[0], dict) else {}


def detail(code, sl):
    t = flight(get(f'{BASE}/tr/fon-bilgileri/genel/{sl}', timeout=40))
    dec = json.JSONDecoder()
    it = {}
    for m in re.finditer(r'\{"itemName":"((?:[^"\\]|\\.)*)","itemKey":"(\w+)","value":', t):
        try:
            v, _ = dec.raw_decode(t, m.end())
        except Exception:  # noqa: BLE001
            continue
        it[m.group(2)] = (fix(m.group(1)), v)
    if not it:
        return None
    walk = resolver(t)
    g = lambda k: walk(it.get(k, ('', None))[1])  # noqa: E731
    d = {'c': code}
    u = first(g('kpy81_acc2_fon_ucret_kom_info'))
    if u:
        d['ucret'] = u.get('uygulananYonetimUcretiOranYillikYuzde') or u.get('uygulananYonetimUcretiOraniYillikYuzde') or u.get('ictuzukteYerAlanYonetimUcretiOraniYillikYuzde')
        for k, kk in (('giris', 'girisKomisyonu'), ('cikis', 'cikisKomisyonu'), ('perf', 'performansUcretiOrani'), ('cikisAc', 'cikisKomisyonunaIliskinAciklama')):
            if u.get(kk):
                d[k] = fix(u[kk])
    # emeklilik (BES/OKS) fonları: yönetim ücreti yerine fon işletim gideri ve toplam gider kesintisi
    gi = first(g('kpy81_acc7_fon_gider_info'))
    if gi:
        isl = gi.get('uygulananFonIsletimGideriOraniYillik') or gi.get('fonIcTuzugundeYerAlanFonIsletimGideriOraniYillik')
        if isl and not d.get('ucret'):
            d['ucret'], d['ucretT'] = fix(str(isl)), 'isletim'
        if gi.get('fonToplamGiderKesintisiOrani'):
            d['tgk'] = fix(str(gi['fonToplamGiderKesintisiOrani']))
    d['v'] = 2
    st = first(g('kpy81_acc1_amac_strateji'))
    if st:
        d['strateji'] = fix(st.get('fonunYatirimAmaci') or '')
        if st.get('riskDegeri'):
            d['risk'] = st['riskDegeri']
    rv = g('kpy81_acc1_fonun_risk_degeri')
    if rv and not d.get('risk'):
        d['risk'] = rv if isinstance(rv, str) else first(rv).get('riskDegeri')
    ol = g('kpy81_acc1_fon_karsilastirma') or g('kpy81_acc1_fon_karsilastirma_2')
    if isinstance(ol, list):
        d['olcut'] = [[fix(x.get('karsilastirmaOlcutu') or ''), x.get('karsilastirmaOlcutununOrani') or ''] for x in ol if isinstance(x, dict) and x.get('karsilastirmaOlcutu')]
    al = first(g('kpy81_acc1_temel_alim_satim_info')) or first(g('kpy81_acc1_temel_alim_satim_info_2'))
    if al:
        d['alim'] = {k: fix(al[k]) for k in ('alimSatimSaatleri', 'alimSatimYerleri', 'alinabilecekAsgariPayAdedi', 'digerOnemliBilgiler') if al.get(k)}
    for k, kk in (('isin', 'kpy81_acc1_ISIN'), ('sure', 'kpy81_acc1_fon_sure'), ('sem', 'kpy81_acc1_fon_sem_unvan'), ('kurucu', 'kpy81_acc1_kurucu_unvan'),
                  ('denetim', 'kpy81_acc1_bdk'), ('tur', 'kpy81_acc1_fon_tur')):
        v = g(kk)
        if isinstance(v, str) and v.strip():
            d[k] = fix(v)
    ha = first(g('kpy81_acc1_halka_arz2')) or first(g('kpy81_acc1_halka_arz1'))
    if ha:
        v = str(ha.get('halkaArzTarihleri') or ha.get('halkaArzTarihi') or '')
        if re.match(r'\d{8}', v):
            d['arz'] = f'{v[6:8]}.{v[4:6]}.{v[0:4]}'
    web = first(g('kpy81_acc1_fon_portfoy_info')).get('fonBilgilerineErisilebilecekInternetAdresi')
    if web:
        d['web'] = web.strip()
    yon = g('kpy81_acc3_fon_yonetici') or g('kpy81_acc11_fon_portfoy_yoneticileri')
    if isinstance(yon, list):
        d['yonetici'] = [fix(x.get('adSoyad') or '') for x in yon if isinstance(x, dict) and x.get('adSoyad')]
    md = g('kpy81_acc3_fon_mudur') or g('kpy81_acc11_fon_mudur')
    if isinstance(md, list):
        d['mudur'] = [fix(x.get('adSoyad') or '') for x in md if isinstance(x, dict) and x.get('adSoyad')]
    band = g('kpy81_acc1_fon_yatirim_bant_info') or g('kpy81_acc1_fon_yatirim_bant_info_2') or g('kpy81_acc1_portfoy_dagilim')
    if isinstance(band, list) and band and isinstance(band[0], dict):
        d['bant'] = [{k: fix(v) for k, v in x.items() if v not in (None, '') and k != 'ihracSiraNumarasi'} for x in band[:40]]
    return d


def details(out: Path, data, budget_min, max_age_days):
    fd = out / 'fd'
    fd.mkdir(exist_ok=True)
    now = time.time()
    todo = []
    for r in data['f']:
        p = fd / f'{r[0]}.json'
        age = 1e12
        if p.exists():
            try:
                raw = p.read_text()
                j = json.loads(raw)
                age = now - datetime.strptime(j.get('t', '2000-01-01'), '%Y-%m-%d').replace(tzinfo=timezone.utc).timestamp()
                if re.search(r'":"\$[0-9a-f]{1,6}"', raw):
                    age = 1e11
                elif not j.get('ucret') and j.get('v', 1) < 2:
                    age = 1e10  # eski sürümde emeklilik fonlarının gideri okunmuyordu
            except Exception:  # noqa: BLE001
                pass
        if age > max_age_days * 86400:
            todo.append((r[5], -age, r))  # önce herkese açık fonlar, sonra en eski dosyalar
    todo.sort(key=lambda x: (x[0], x[1]))
    end = now + budget_min * 60
    done = fail = 0
    limited = 0
    for _, _, r in todo:
        if time.time() > end:
            break
        err = 'boş sayfa'
        try:
            d = detail(r[0], r[7])
            limited = 0
        except urllib.error.HTTPError as e:
            if e.code == 429:  # KAP istek sınırı: bekle, üst üste olursa bu çalışmayı bitir
                limited += 1
                if limited >= 3:
                    print('KAP istek sınırına takıldı, kalanlar sonraki çalışmaya', file=sys.stderr)
                    break
                time.sleep(60 * limited)
                continue
            d, err = None, repr(e)[:120]
        except Exception as e:  # noqa: BLE001
            d, err = None, repr(e)[:120]
        if d:
            d['t'] = datetime.now(timezone.utc).strftime('%Y-%m-%d')
            (fd / f'{r[0]}.json').write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
            done += 1
        else:
            fail += 1
            if fail <= 15:
                print('fon sayfası alınamadı:', r[0], err, file=sys.stderr)
        time.sleep(1.2)
    print(f'fon ayrıntıları: {done} güncellendi, {fail} hata, {max(0, len(todo) - done - fail)} sonraya kaldı', file=sys.stderr)
    write_sum(fd)


def pf(v):
    try:
        x = float(str(v).replace('%', '').replace(',', '.').strip())
        return x if 0 <= x < 30 else None
    except (TypeError, ValueError):
        return None


def write_sum(fd: Path):
    """Liste için özet: fd/_sum.json = {t, f: {KOD: [yıllık yönetim ücreti %, giriş komisyonu, çıkış komisyonu, risk, halka arz günü]}}"""
    S = {}
    for p in fd.glob('*.json'):
        if p.name.startswith('_'):
            continue
        try:
            d = json.loads(p.read_text())
        except Exception:  # noqa: BLE001
            continue
        arz = None
        try:
            if d.get('arz'):
                g, a, y = d['arz'].split('.')
                arz = (datetime(int(y), int(a), int(g), tzinfo=timezone.utc) - datetime(1970, 1, 1, tzinfo=timezone.utc)).days
        except Exception:  # noqa: BLE001
            arz = None
        S[p.stem] = [pf(d.get('ucret')), d.get('giris') or None, d.get('cikis') or None, d.get('risk') or None, arz]
    (fd / '_sum.json').write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'f': S}, ensure_ascii=False, separators=(',', ':')))
    print(f'fon ayrıntı özeti: {len(S)} fon', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    ap.add_argument('--max-age', type=float, default=20, help='liste için saat')
    ap.add_argument('--details', action='store_true')
    ap.add_argument('--budget', type=float, default=10, help='ayrıntılar için en fazla dakika')
    ap.add_argument('--detail-age', type=float, default=7, help='ayrıntı dosyası kaç günde bir yenilenir')
    ap.add_argument('--dump', default='', help='inceleme: bu fonların KAP sayfasındaki bütün alanları yaz (virgülle)')
    a = ap.parse_args()
    out = Path(a.out)
    if a.dump:
        data = json.loads((out / 'funds.json').read_text()) if (out / 'funds.json').exists() else fund_list(out, 1e9)
        by = {r[0]: r for r in data['f']}
        for c in a.dump.upper().split(','):
            r = by.get(c.strip())
            if not r:
                print('yok:', c); continue
            t = flight(get(f'{BASE}/tr/fon-bilgileri/genel/{r[7]}', timeout=40))
            walk, dec = resolver(t), json.JSONDecoder()
            print('=====', c)
            for m in re.finditer(r'\{"itemName":"((?:[^"\\]|\\.)*)","itemKey":"(\w+)","value":', t):
                try:
                    v, _ = dec.raw_decode(t, m.end())
                except Exception:  # noqa: BLE001
                    continue
                print(f'{m.group(2)} | {m.group(1)[:50]} | {json.dumps(walk(v), ensure_ascii=False)[:4000 if "alim" in m.group(2) or "ucret" in m.group(2) else 300]}')
            time.sleep(1.5)
        return
    out.mkdir(parents=True, exist_ok=True)
    data = fund_list(out, a.max_age)
    if data and a.details:
        details(out, data, a.budget, a.detail_age)


if __name__ == '__main__':
    main()
