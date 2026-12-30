#!/usr/bin/env python3
"""Formasyon tarayıcının geçmiş karnesi (son 2 yıl).

Her gün, o güne kadarki mumlarla formations.find() çalıştırılır; boyun çizgisini o gün kıran (yeni kırdı, 0 gün) formasyonlar alınır.
Giriş: kırılım günü kapanışı. Sonraki 40 gün içinde önce hedef mi, önce zarar kes mi? Aynı gün ikisi de görülürse zarar sayılır (temkinli).
40 günde ikisi de olmazsa 40. gün kapanışından çıkılır. Getiriler komisyonsuz, temettü hariç.
Girdi: live/bh (BIST), Yahoo günlük mumlar (ABD, forex, kripto, emtia). Çıktı: data/formasyon_karne.json
Kullanım: python3 -I scripts/formations_bt.py --live live --out data/formasyon_karne.json"""
import concurrent.futures as cf
import datetime as dt
import json
import pathlib
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import formations as F  # noqa: E402

DAYS, HOLD, WIN = 500, 40, F.LOOK + 30


def ybars(ys):
    url = F.YH + urllib.parse.quote(ys) + '?range=3y&interval=1d'
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as r:
            res = (json.loads(r.read()).get('chart') or {}).get('result') or []
        q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
        O, H, L, C, V = [], [], [], [], []
        for i in range(len(res[0].get('timestamp') or [])):
            o, h, lo, c = (q[f][i] for f in ('open', 'high', 'low', 'close'))
            if None in (o, h, lo, c) or c <= 0:
                continue
            O.append(o); H.append(max(h, o, c)); L.append(min(lo, o, c)); C.append(c); V.append((q.get('volume') or [None] * (i + 1))[i])
        return O, H, L, C, V
    except Exception:  # noqa: BLE001
        return None


def bhbars(f):
    j = json.loads(f.read_text())
    c, o, h, lo, v = j.get('c'), j.get('o'), j.get('h'), j.get('l'), j.get('v')
    if not (c and o and h and lo) or not (len(c) == len(o) == len(h) == len(lo)):
        return None
    n = min(len(c), DAYS + WIN + HOLD)
    O, H, L, C = o[-n:], h[-n:], lo[-n:], c[-n:]
    V = v[-n:] if v and len(v) == len(c) else [None] * n
    for i in range(n):
        if C[i] is None:
            if not i:
                return None
            C[i] = C[i - 1]
        O[i] = O[i] if O[i] is not None else C[i]
        H[i] = max(H[i] if H[i] is not None else C[i], C[i], O[i])
        L[i] = min(L[i] if L[i] is not None else C[i], C[i], O[i])
    return O, H, L, C, V


def test(b):
    O, H, L, C, V = b
    n, out = len(C), []
    for t in range(max(WIN, n - DAYS - HOLD), n - 1):
        s = slice(t + 1 - WIN, t + 1)
        try:
            found, _, _ = F.find(O[s], H[s], L[s], C[s], V[s])
        except (ValueError, ZeroDivisionError, IndexError):
            continue
        for r in found:
            if r['s'] != 'k' or r['ago'] != 0:
                continue
            d, en, sl, tp = r['d'], C[t], r['stop'], r['tgt']
            res, ret = 'z', None
            for k in range(t + 1, min(n, t + 1 + HOLD)):
                hs = L[k] <= sl if d > 0 else H[k] >= sl
                ht = H[k] >= tp if d > 0 else L[k] <= tp
                if hs:
                    res, ret = 's', (sl / en - 1) * d
                    break
                if ht:
                    res, ret = 'h', (tp / en - 1) * d
                    break
            if ret is None:
                k = min(n - 1, t + HOLD)
                if k - t < HOLD and k == n - 1:
                    continue  # henüz sonuçlanmadı
                ret = (C[k] / en - 1) * d
            out.append((r['f'], d, res, ret * 100))
    return out


def summarize(trades):
    agg = {}
    for f, d, res, ret in trades:
        for key in (f + '|' + ('L' if d > 0 else 'S'), 'Tümü|' + ('L' if d > 0 else 'S'), 'Tümü|A'):
            a = agg.setdefault(key, [0, 0, 0, 0, 0.0, 0])
            a[0] += 1
            a[1] += res == 'h'
            a[2] += res == 's'
            a[3] += res == 'z'
            a[4] += ret
            a[5] += ret > 0
    return {k: {'n': a[0], 'h': round(a[1] / a[0] * 100), 's': round(a[2] / a[0] * 100), 'z': round(a[3] / a[0] * 100),
                'r': round(a[4] / a[0], 2), 'p': round(a[5] / a[0] * 100)} for k, a in agg.items() if a[0]}


def main():
    live = pathlib.Path(sys.argv[sys.argv.index('--live') + 1] if '--live' in sys.argv else 'live')
    out = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'data/formasyon_karne.json')
    M = {}
    T = []
    for f in sorted((live / 'bh').glob('*.json')):
        if f.stem.startswith('X') or f.stem in ('USDTRY', 'EURTRY', 'XAUTRY'):
            continue
        try:
            b = bhbars(f)
        except (OSError, ValueError):
            continue
        if b and len(b[3]) > WIN + 60:
            T += test(b)
    M['bist'] = summarize(T)
    print('bist', len(T), file=sys.stderr)
    us = [r[0].replace('.', '-') for r in json.loads(pathlib.Path('data/us.json').read_text()) if r[3] == 'H'][:300]
    groups = {'us': us, 'fx': [{'XAUUSD': 'GC=F', 'XAGUSD': 'SI=F'}.get(x, x + '=X') for x in F.FXY], 'cr': [c + '-USD' for c in F.CR], 'em': [y for y, _, _ in F.EMY]}
    for mk, syms in groups.items():
        T = []
        with cf.ThreadPoolExecutor(8) as ex:
            for b in ex.map(ybars, syms):
                if b and len(b[3]) > WIN + 60:
                    T += test(b)
        M[mk] = summarize(T)
        print(mk, len(T), file=sys.stderr)
    out.write_text(json.dumps({'t': dt.date.today().isoformat(), 'gun': DAYS, 'tut': HOLD, 'm': M}, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
