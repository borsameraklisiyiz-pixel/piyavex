"""Kurum karnesi: ABD'nin en büyük hisselerinde Wall Street kurumlarının not ve hedef fiyat değişiklikleri (Yahoo Finance)
ve bir yıl önce verilen hedeflerin tutup tutmadığı → ut.json

Her çalışmada kısa bir bütçeyle birkaç hisseyi yeniler (her hisse en çok 3 günde bir); veri live/ut.json'da birikir.
ut.json: {t, s: {SYM: {f: son çekiliş (gün), h: [[gün, kurum, eylem, not, hedef, önceki hedef], ...] (son 420 gün),
                       y: [[kurum, gün, hedef, o günkü kapanış, tuttu 0/1, tuttuğu gün|null], ...]}},
          k: {kurum: [tutan, toplam]}}
Hedef "tuttu": hedef verildiği gün fiyatın üstündeyse sonraki 365 günde en yüksek fiyat hedefe ulaştı; altındaysa en düşük fiyat hedefe indi.
Bir yıl önceki pencere: bugünden 335–395 gün önce; her kurumun o penceredeki son hedefi sayılır.
"""
import http.cookiejar
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/'
TOP = 150
KEEP = 420
EVERY = 3


def yahoo():
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [('User-Agent', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36')]
    try:
        op.open('https://fc.yahoo.com', timeout=15)
    except urllib.error.HTTPError:
        pass  # 404 döner ama çerezi verir
    crumb = op.open('https://query1.finance.yahoo.com/v1/test/getcrumb', timeout=15).read().decode().strip()
    return op, crumb


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u + ('&' if '?' in u else '?') + 'v=' + str(int(time.time())), headers={'User-Agent': 'pvx'}), timeout=30) as r:
        return json.loads(r.read())


def hist(sym):
    j = get(RAW + 'wh/' + sym.replace('.', '-') + '.json')
    days, d = [], j['d0']
    for dd in j['dd']:
        d += dd
        days.append(d)
    c = [float(x) for x in j['c']]
    hi = [float(x) if x is not None else c[i] for i, x in enumerate(j.get('h') or j['c'])]
    lo = [float(x) if x is not None else c[i] for i, x in enumerate(j.get('l') or j['c'])]
    return days, c, hi, lo


def score(h, H, today):
    days, c, hi, lo = H
    last = {}
    for d, firm, act, gr, tg, pr in h:
        if 335 <= today - d <= 395 and tg:
            if firm not in last or d > last[firm][0]:
                last[firm] = (d, tg)
    out = []
    for firm, (d, tg) in sorted(last.items()):
        i0 = next((i for i, x in enumerate(days) if x >= d), None)
        if i0 is None:
            continue
        p0 = c[i0]
        up = tg >= p0
        hit, when = 0, None
        for i in range(i0, len(days)):
            if days[i] > d + 365:
                break
            if (up and hi[i] >= tg) or (not up and lo[i] <= tg):
                hit, when = 1, days[i]
                break
        out.append([firm, d, round(tg, 2), round(p0, 2), hit, when])
    return out


def main(out, budget=110):
    out = Path(out)
    fp = out / 'ut.json'
    try:
        st = json.loads(fp.read_text())
    except (OSError, ValueError):
        st = {}
    S = st.get('s') or {}
    today = int(time.time() // 86400)
    try:
        q = get(RAW + 'live/live.json')['q']
    except Exception as e:  # noqa: BLE001
        print('liste alınamadı', type(e).__name__); return
    syms = [s for s, v in sorted(q.items(), key=lambda kv: -((kv[1][3] or 0) if len(kv[1]) > 3 else 0))][:TOP]
    todo = sorted((s for s in syms if today - (S.get(s) or {}).get('f', 0) >= EVERY), key=lambda s: (S.get(s) or {}).get('f', 0))
    if not todo:
        print('kurum karnesi: yenilenecek hisse yok'); return
    try:
        op, crumb = yahoo()
    except Exception as e:  # noqa: BLE001
        print('Yahoo oturumu açılamadı:', type(e).__name__, str(e)[:80]); return
    end, n, err = time.time() + budget, 0, 0
    for s in todo:
        if time.time() > end or err >= 5:
            break
        try:
            u = f'https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(s.replace(".", "-"))}?modules=upgradeDowngradeHistory&crumb={urllib.parse.quote(crumb)}'
            r = json.loads(op.open(u, timeout=20).read())['quoteSummary']['result'][0]
            L = (r.get('upgradeDowngradeHistory') or {}).get('history') or []
        except Exception as e:  # noqa: BLE001
            err += 1
            print('alınamadı', s, type(e).__name__)
            time.sleep(2)
            continue
        h = []
        for x in L:
            d = int((x.get('epochGradeDate') or 0) // 86400)
            if today - d > KEEP:
                continue
            h.append([d, (x.get('firm') or '').strip(), x.get('priceTargetAction') or x.get('action') or '', x.get('toGrade') or '',
                      round(float(x['currentPriceTarget']), 2) if x.get('currentPriceTarget') else None,
                      round(float(x['priorPriceTarget']), 2) if x.get('priorPriceTarget') else None])
        h.sort(key=lambda z: -z[0])
        y = []
        try:
            y = score(h, hist(s), today)
        except Exception as e:  # noqa: BLE001
            print('fiyat geçmişi yok', s, type(e).__name__)
        S[s] = {'f': today, 'h': h, 'y': y}
        n += 1
        time.sleep(0.6)
    S = {k: v for k, v in S.items() if k in syms}
    K = {}
    for v in S.values():
        for firm, *_r in v.get('y') or []:
            K.setdefault(firm, [0, 0])
        for row in v.get('y') or []:
            K[row[0]][0] += row[4]; K[row[0]][1] += 1
    fp.write_text(json.dumps({'t': int(time.time()), 's': S, 'k': K}, ensure_ascii=False, separators=(',', ':')))
    print(f'kurum karnesi: {n} hisse yenilendi, {len(S)} hisse, {len(K)} kurum')


if __name__ == '__main__':
    o = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live'
    main(o)
