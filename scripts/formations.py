#!/usr/bin/env python3
"""Formasyon tarayıcı: Borsa İstanbul hisselerinde günlük mumlarla grafik formasyonları (LONG / SHORT).

İkili dip (W) / ikili tepe (M), üçlü dip / üçlü tepe, TOBO / OBO. Dönüş noktaları: 5 gün sağ-sol en yüksek/en düşük.
Durum: "kırdı" = kapanış boyun çizgisini son 5 günde geçti; "oluşuyor" = son dip/tepe yapıldı, fiyat boyun çizgisine yaklaşıyor.
Hedef = boyun ± formasyon yüksekliği; zarar kes = formasyonun ucu ∓ 0,5 ATR (kırıldıysa boyun ∓ 1 ATR). R/Ö bugünkü fiyata göre.
Girdi live/bh/*.json, live/bist.json. Çıktı live/formasyon.json. Kullanım: python3 -I scripts/formations.py --out live"""
import datetime as dt
import json
import pathlib
import sys

W = 5          # dönüş noktası penceresi
LOOK = 140     # son kaç günde aranır


def load(f):
    j = json.loads(f.read_text())
    c, o, h, lo, v = j.get('c'), j.get('o'), j.get('h'), j.get('l'), j.get('v')
    if not (c and o and h and lo) or not (len(c) == len(o) == len(h) == len(lo)) or len(c) < 80:
        return None
    n = min(len(c), LOOK + 30)
    cut = lambda a: [x if x is not None else None for x in a[-n:]]  # noqa: E731
    C, O, H, L = cut(c), cut(o), cut(h), cut(lo)
    V = cut(v) if v and len(v) == len(c) else [None] * n
    for i in range(n):  # eksik mum: önceki kapanışla doldur
        if C[i] is None:
            C[i] = C[i - 1] if i else None
        if C[i] is None:
            return None
        O[i] = O[i] if O[i] is not None else C[i]
        H[i] = max(H[i] if H[i] is not None else C[i], C[i], O[i])
        L[i] = min(L[i] if L[i] is not None else C[i], C[i], O[i])
    return O, H, L, C, V


def atr14(H, L, C):
    a, out = None, []
    for i in range(len(C)):
        tr = H[i] - L[i] if i == 0 else max(H[i] - L[i], abs(H[i] - C[i - 1]), abs(L[i] - C[i - 1]))
        a = tr if a is None else (a * 13 + tr) / 14
        out.append(a)
    return out


def pivots(H, L):
    n, hi, lo = len(H), [], []
    for i in range(W, n - W):
        if H[i] >= max(H[i - W:i + W + 1]):
            hi.append(i)
        if L[i] <= min(L[i - W:i + W + 1]):
            lo.append(i)
    # son günlerde sağ tarafı tamamlanmamış dönüş noktası (oluşuyor durumu için): son W gün içindeki en uç nokta, ardından 2+ gün tepki
    for i in range(max(W, n - W), n - 2):
        if H[i] >= max(H[i - W:]) and H[i] > max(H[i + 1:]):
            hi.append(i)
        if L[i] <= min(L[i - W:]) and L[i] < min(L[i + 1:]):
            lo.append(i)
    return sorted(set(hi)), sorted(set(lo))


def find(O, H, L, C, V):
    n = len(C)
    A = atr14(H, L, C)
    hi, lo = pivots(H, L)
    res = []
    last = n - 1

    def neck_break(neck, start, up):
        for k in range(start, n):
            if (C[k] > neck) if up else (C[k] < neck):
                return k
        return None

    def add(name, d, i_first, i_last, extreme, neck, height):
        at = A[last]
        k = neck_break(neck, i_last + 1, d > 0)
        p = C[last]
        if k is not None:
            if last - k > 5:
                return  # eski kırılım
            # kırıldıktan sonra formasyonun ucunu geçtiyse geçersiz
            if (d > 0 and min(L[k:]) < extreme) or (d < 0 and max(H[k:]) > extreme):
                return
            st = 'k'
        else:
            if last - i_last > 15 or last - i_last < 2:
                return
            if (d > 0 and (p < extreme or min(L[i_last + 1:]) < extreme)) or (d < 0 and (p > extreme or max(H[i_last + 1:]) > extreme)):
                return
            # boyun çizgisine yarıdan fazla yaklaşmış olsun
            if abs(neck - p) > abs(neck - extreme) * 0.5:
                return
            st = 'o'
        stop = extreme - 0.5 * at if d > 0 else extreme + 0.5 * at
        if st == 'k':  # kırılımdan sonra: boyun çizgisinin 1 ATR altı/üstü (geri test bozulursa çık)
            stop = max(stop, neck - at) if d > 0 else min(stop, neck + at)
        tgt = neck + height if d > 0 else neck - height
        risk = (p - stop) if d > 0 else (stop - p)
        rew = (tgt - p) if d > 0 else (p - tgt)
        if risk <= 0 or rew <= 0 or rew / risk < 0.5:
            return  # hedefe zaten yaklaşmış
        vv = [x for x in V[-21:-1] if x]
        vr = (V[last] / (sum(vv) / len(vv))) if vv and V[last] else None
        res.append({'f': name, 'd': d, 's': st, 'ago': (last - k) if k is not None else None, 'i1': i_first, 'neck': neck, 'stop': stop,
                    'tgt': tgt, 'rr': rew / risk, 'vr': vr, 'h': height})

    def tol(i):
        return max(A[i] * 1.2, C[i] * 0.015)

    for piv, low in ((lo, True), (hi, False)):
        P = [i for i in piv if i >= n - LOOK]
        X = L if low else H
        for b in range(len(P)):
            for a in range(b - 1, -1, -1):
                i1, i2 = P[a], P[b]
                if i2 - i1 < 8:
                    continue
                if i2 - i1 > 60:
                    break
                t = tol(i2)
                seg = range(i1, i2 + 1)
                if abs(X[i1] - X[i2]) <= t:
                    # ikili
                    if low:
                        m = max(seg, key=lambda k: H[k]); neck = H[m]; ext = min(L[i1], L[i2])
                        if neck - ext < A[i2] * 2.5 or min(L[i1:i2 + 1]) < ext - t * 0.5:
                            continue
                    else:
                        m = min(seg, key=lambda k: L[k]); neck = L[m]; ext = max(H[i1], H[i2])
                        if ext - neck < A[i2] * 2.5 or max(H[i1:i2 + 1]) > ext + t * 0.5:
                            continue
                    # arada üçüncü bir eşit dip/tepe var mı → üçlü
                    mids = [k for k in P if i1 < k < i2 and abs(X[k] - X[i2]) <= t and min(abs(k - i1), abs(i2 - k)) >= 5]
                    if mids:
                        add('Üçlü dip' if low else 'Üçlü tepe', 1 if low else -1, i1, i2, ext, neck, abs(neck - ext))
                    else:
                        add('İkili dip (W)' if low else 'İkili tepe (M)', 1 if low else -1, i1, i2, ext, neck, abs(neck - ext))
                else:
                    # TOBO / OBO: ortada daha derin baş, iki omuz birbirine yakın
                    heads = [k for k in P if i1 + 4 <= k <= i2 - 4]
                    if not heads:
                        continue
                    hd = min(heads, key=lambda k: L[k]) if low else max(heads, key=lambda k: H[k])
                    if abs(X[i1] - X[i2]) > t * 1.3:
                        continue
                    if low:
                        if not (L[hd] < min(L[i1], L[i2]) - A[hd] * 0.8):
                            continue
                        n1 = max(range(i1, hd + 1), key=lambda k: H[k]); n2 = max(range(hd, i2 + 1), key=lambda k: H[k])
                        neck = max(H[n1], H[n2]); ext = L[hd]
                    else:
                        if not (H[hd] > max(H[i1], H[i2]) + A[hd] * 0.8):
                            continue
                        n1 = min(range(i1, hd + 1), key=lambda k: L[k]); n2 = min(range(hd, i2 + 1), key=lambda k: L[k])
                        neck = min(L[n1], L[n2]); ext = H[hd]
                    if abs(neck - ext) < A[i2] * 3:
                        continue
                    add('TOBO' if low else 'OBO', 1 if low else -1, i1, i2, min(L[i1], L[i2]) if low else max(H[i1], H[i2]), neck, abs(neck - ext))
    # aynı yönde birden çok bulgu: kırılmış olan ve en yeni olan kalsın
    best = {}
    for r in res:
        k = r['d']
        if k not in best or (r['s'] == 'k', -(r['ago'] or 99), r['i1']) > (best[k]['s'] == 'k', -(best[k]['ago'] or 99), best[k]['i1']):
            best[k] = r
    return list(best.values()), C[last], (C[last] / C[last - 1] - 1) * 100 if C[last - 1] else 0


def main(out):
    try:
        b = json.loads((out / 'bist.json').read_text())
    except (OSError, ValueError):
        b = {}
    nm, q = b.get('n') or {}, b.get('q') or {}
    rows = []
    for f in sorted((out / 'bh').glob('*.json')):
        s = f.stem
        if s.startswith('X') or s in ('USDTRY', 'EURTRY', 'XAUTRY') or (nm.get(s) or [None, None, None, 'H'])[3] not in ('H', None):
            continue
        try:
            d = load(f)
        except (OSError, ValueError):
            continue
        if not d:
            continue
        O, H, L, C, V = d
        live = (q.get(s) or [None])[0]
        if live:  # bugünkü canlı fiyat
            C[-1] = live; H[-1] = max(H[-1], live); L[-1] = min(L[-1], live)
        try:
            found, p, ch = find(O, H, L, C, V)
        except (ValueError, ZeroDivisionError, IndexError):
            continue
        if live and q.get(s) and q[s][1] is not None:
            ch = q[s][1]
        rv = q[s][4] if q.get(s) and len(q[s]) > 4 and q[s][4] else None  # göreli hacim (bugün / ortalama)
        for r in found:
            rd = lambda x: round(x, 4 if x < 1 else 2)  # noqa: E731
            rows.append([s, (nm.get(s) or [''])[0], r['f'], r['d'], r['s'], r['ago'], rd(p), rd(r['neck']), rd(r['stop']), rd(r['tgt']),
                         round(r['rr'], 1), round(rv or r['vr'], 1) if (rv or r['vr']) else None, round(ch, 2)])
    rows.sort(key=lambda x: (x[4] != 'k', x[5] if x[5] is not None else 9, -(x[11] or 0)))
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    (out / 'formasyon.json').write_text(json.dumps({'t': now.strftime('%Y-%m-%dT%H:%M'), 'm': {'bist': rows}}, ensure_ascii=False, separators=(',', ':')))
    print('formasyon:', len(rows), 'bulgu,', sum(r[3] > 0 for r in rows), 'LONG,', sum(r[3] < 0 for r in rows), 'SHORT')


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live'))
