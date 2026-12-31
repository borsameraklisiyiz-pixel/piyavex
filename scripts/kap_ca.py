"""KAP şirket bildirimlerinden sermaye artırımı / azaltımı ve pay geri alım bildirimleri → ca.json

Her çalışmada son birkaç günü yeniden okur, önceki ca.json ile birleştirir (ilk çalışmada 1 yıl geriye).
ca.json: {t, son: 'YYYY-AA-GG', e: [[bildirim no, 'YYYY-AA-GGTSS:DD', sembol, tür ('sa'|'ga'), konu, özet, şirket]]}
Yalnızca KAP'ın bildirim listesindeki konu ve özet kullanılır; ayrıntı için bildirimin KAP sayfasına bağlantı verilir.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

URL = 'https://www.kap.org.tr/tr/api/disclosure/members/byCriteria'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
KEEP_DAYS = 400
TR = timezone(timedelta(hours=3))


def fetch(d0, d1, tries=3):
    body = json.dumps({'fromDate': d0.isoformat(), 'toDate': d1.isoformat()}).encode()
    h = {'User-Agent': UA, 'Accept': 'application/json, */*', 'Accept-Language': 'tr', 'Content-Type': 'application/json'}
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, data=body, headers=h), timeout=60) as r:
                return json.loads(r.read())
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


def kind(subj, summ):
    s, m = low(subj), low(summ)
    # tahvil/bono, fon kullanım raporu, sermaye tavanı ve izahname bildirimleri dışarıda
    if s.startswith('pay dışı') or 'fonun kullanım' in s or 'tavan' in s or 'izahname' in s or 'tedbir' in s or 'özsermaye' in s:
        return None
    if 'geri al' in s or ('geri al' in m and 'pay' in m):
        return 'ga'
    if 'sermaye artırım' in s or 'sermaye azaltım' in s or 'bedelsiz' in s or 'bedelli' in s or 'tahsisli' in s:
        return 'sa'
    if ('sermaye artırım' in m or 'bedelsiz' in m or 'bedelli' in m or 'sermaye azaltım' in m) and 'tavan' not in m:
        return 'sa'
    return None


DET_URL = 'https://www.kap.org.tr/tr/Bildirim/'
DET_DAYS = 40


def _num(x):
    x = x.strip().replace('.', '').replace(',', '.')
    try:
        return float(x)
    except ValueError:
        return None


def ga_rows(s):
    """Bildirim sayfasındaki 'Geri Alım İşlemlerinin Detayları' tablosu → [[tarih, nominal TL, fiyat TL]]"""
    import html as H
    import re
    s = s.replace('\\u003c', '<').replace('\\u003e', '>').replace('\\"', '"').replace('\\u0026', '&')
    i = s.find('Geri Alım İşlemlerinin Detayları')
    if i < 0:
        return []
    j = s.find('</table>', i)
    out = []
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', s[i:j], flags=re.S):
        td = [H.unescape(re.sub(r'<[^>]+>', '', c)).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', tr, flags=re.S)]
        if len(td) < 5 or not re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', td[1]):
            continue
        nom, px = _num(td[2]), _num(td[4])
        if nom and px and 0 < px < 1e6:
            parts = [x.strip() for x in td[0].split(',')]
            code = next((x for x in parts if re.fullmatch(r'[A-Z0-9]{3,6}', x) and not x.startswith('TR')), '')
            out.append([f'{td[1][6:]}-{td[1][3:5]}-{td[1][:2]}', nom, px, code])
    return out


def ga_details(out, E, today, budget=120):
    """Son DET_DAYS gündeki geri alım bildirimlerinin işlem satırları; her tarih için o tarihi içeren en yeni bildirim esas alınır
    (bildirimler program başından beri yapılan işlemleri tekrar listeleyebilir)."""
    cf = out / 'ga_det.json'
    try:
        cache = json.loads(cf.read_text())
    except Exception:  # noqa: BLE001
        cache = {}
    cut = (today - timedelta(days=DET_DAYS)).isoformat()
    todo = [r for r in E if r[3] == 'ga' and r[1][:10] >= cut and str(r[0]) not in cache]
    n = 0
    for r in sorted(todo, key=lambda r: r[1], reverse=True)[:budget]:
        try:
            req = urllib.request.Request(DET_URL + str(r[0]), headers={'User-Agent': UA, 'Accept-Language': 'tr'})
            with urllib.request.urlopen(req, timeout=60) as x:
                rows = ga_rows(x.read().decode('utf-8', 'ignore'))
        except Exception as ex:  # noqa: BLE001
            print('geri alım ayrıntısı alınamadı', r[0], repr(ex)[:120], file=sys.stderr)
            continue
        cache[str(r[0])] = [r[2], r[1], rows]
        n += 1
        time.sleep(0.8)
    cache = {k: v for k, v in cache.items() if v[1][:10] >= cut}
    cf.write_text(json.dumps(cache, separators=(',', ':')))
    by = {}
    for sym, pd, rows in sorted(cache.values(), key=lambda v: v[1]):
        # işlem gören pay kodu bildirimde yazar (ör. İş Bankası bildirimi ISATR ile gelir, alınan pay ISCTR'dir)
        for c in {(x[3] if len(x) > 3 and x[3] else sym) for x in rows}:
            rc = [x for x in rows if (x[3] if len(x) > 3 and x[3] else sym) == c]
            for d in {x[0] for x in rc}:
                by.setdefault(c, {})[d] = [x[:3] for x in rc if x[0] == d]
    gd = {s: [x for d in sorted(m) if d >= cut for x in m[d]] for s, m in by.items()}
    print(f'geri alım ayrıntısı: {n} yeni bildirim okundu, {len(cache)} bildirim, {len(gd)} şirket', file=sys.stderr)
    return {s: v for s, v in gd.items() if v}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='fon')
    ap.add_argument('--days', type=int, default=365, help='ilk çalışmada kaç gün geriye')
    a = ap.parse_args()
    out = Path(a.out)
    f = out / 'ca.json'
    old = {}
    son = None
    try:
        j = json.loads(f.read_text())
        old = {r[0]: r for r in j.get('e', []) if r[3] == 'fr' or kind(r[4], r[5])}  # süzgeç değişirse eski kayıtlar da yeniden elenir
        son = date.fromisoformat(j['son'])
    except Exception:  # noqa: BLE001
        pass
    today = datetime.now(TR).date()
    d0 = (son - timedelta(days=3)) if son else today - timedelta(days=a.days)
    # finansal rapor bildirimleri ilk kez eklendiğinde son 75 gün de taranır
    if son and not any(r[3] == 'fr' for r in old.values()):
        d0 = min(d0, today - timedelta(days=75))
    subj_n = {}
    n_new = 0
    ok_to = None
    d = d0
    while d <= today:
        e = min(today, d + timedelta(days=1))
        try:
            rows = fetch(d, e)
        except Exception as ex:  # noqa: BLE001
            print('KAP bildirim listesi alınamadı:', d, e, repr(ex)[:200], file=sys.stderr)
            break
        for r in rows or []:
            subj, summ = (r.get('subject') or '').strip(), (r.get('summary') or '').strip()
            k = 'fr' if subj == 'Finansal Rapor' else kind(subj, summ)
            if 'ermaye' in subj or 'eri Al' in subj:
                subj_n[subj] = subj_n.get(subj, 0) + 1
            if not k:
                continue
            idx = r.get('disclosureIndex')
            codes = [c.strip() for c in (r.get('stockCodes') or '').replace(';', ',').split(',') if c.strip()]
            if not idx or not codes:
                continue
            try:
                pd = datetime.strptime(r.get('publishDate') or '', '%d.%m.%Y %H:%M:%S').strftime('%Y-%m-%dT%H:%M')
            except ValueError:
                continue
            if idx not in old:
                n_new += 1
            if k == 'fr':
                summ = ' '.join(str(x) for x in (r.get('year'), r.get('ruleType')) if x)
            old[idx] = [idx, pd, codes[0], k, subj[:120], summ[:240], (r.get('kapTitle') or '').strip()[:90]]
        ok_to = e
        d = e + timedelta(days=1)
        time.sleep(1.5)
    if ok_to is None:
        print('KAP şirket bildirimleri: yeni veri yok', file=sys.stderr)
        return
    cut = (today - timedelta(days=KEEP_DAYS)).isoformat()
    cut_fr = (today - timedelta(days=120)).isoformat()
    E = sorted((r for r in old.values() if r[1] >= (cut_fr if r[3] == 'fr' else cut)), key=lambda r: r[1], reverse=True)
    try:
        gd = ga_details(out, E, today)
    except Exception as ex:  # noqa: BLE001
        print('geri alım ayrıntısı hatası:', repr(ex)[:200], file=sys.stderr)
        gd = {}
    f.write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'son': ok_to.isoformat(), 'e': E, 'gd': gd}, ensure_ascii=False, separators=(',', ':')))
    print(f'KAP şirket bildirimleri: {len(E)} kayıt ({sum(r[3] == "sa" for r in E)} sermaye, {sum(r[3] == "ga" for r in E)} geri alım), {n_new} yeni; {d0} - {ok_to}', file=sys.stderr)
    print('konular:', sorted(subj_n.items(), key=lambda x: -x[1])[:15], file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    finally:  # fon kâr payı dağıtımları (KAP fon bildirimleri): aynı adımda, kısa bütçeyle
        import subprocess
        _o = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'fon'
        try:
            subprocess.run([sys.executable, '-I', str(Path(__file__).with_name('kap_fdiv.py')), '--out', _o, '--budget', '3'], timeout=300, check=False)
        except Exception as e:  # noqa: BLE001
            print('fon kâr payı alınamadı:', type(e).__name__, file=sys.stderr)
