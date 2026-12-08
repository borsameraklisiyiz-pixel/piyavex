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
        old = {r[0]: r for r in j.get('e', []) if kind(r[4], r[5])}  # süzgeç değişirse eski kayıtlar da yeniden elenir
        son = date.fromisoformat(j['son'])
    except Exception:  # noqa: BLE001
        pass
    today = datetime.now(TR).date()
    d0 = (son - timedelta(days=3)) if son else today - timedelta(days=a.days)
    subj_n = {}
    n_new = 0
    ok_to = None
    d = d0
    while d <= today:
        e = min(today, d + timedelta(days=6))
        try:
            rows = fetch(d, e)
        except Exception as ex:  # noqa: BLE001
            print('KAP bildirim listesi alınamadı:', d, e, repr(ex)[:200], file=sys.stderr)
            break
        for r in rows or []:
            subj, summ = (r.get('subject') or '').strip(), (r.get('summary') or '').strip()
            k = kind(subj, summ)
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
            old[idx] = [idx, pd, codes[0], k, subj[:120], summ[:240], (r.get('kapTitle') or '').strip()[:90]]
        ok_to = e
        d = e + timedelta(days=1)
        time.sleep(1.5)
    if ok_to is None:
        print('KAP şirket bildirimleri: yeni veri yok', file=sys.stderr)
        return
    cut = (today - timedelta(days=KEEP_DAYS)).isoformat()
    E = sorted((r for r in old.values() if r[1] >= cut), key=lambda r: r[1], reverse=True)
    f.write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'son': ok_to.isoformat(), 'e': E}, ensure_ascii=False, separators=(',', ':')))
    print(f'KAP şirket bildirimleri: {len(E)} kayıt ({sum(r[3] == "sa" for r in E)} sermaye, {sum(r[3] == "ga" for r in E)} geri alım), {n_new} yeni; {d0} - {ok_to}', file=sys.stderr)
    print('konular:', sorted(subj_n.items(), key=lambda x: -x[1])[:15], file=sys.stderr)


if __name__ == '__main__':
    main()
