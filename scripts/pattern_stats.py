#!/usr/bin/env python3
"""Mum ve grafik formasyonlarından sonra Borsa İstanbul hisselerinde ne olmuş?

live/bh/*.json günlük mumlarından (açılış/en yüksek/en düşük/kapanış) son 10 yılda her formasyonu
sitedeki grafikle aynı kurallarla bulur; formasyon günündeki kapanıştan 5, 10 ve 20 işlem günü sonraki
getirileri toplar. Karşılaştırma için aynı hisselerde herhangi bir günün (formasyon şartı olmadan)
getirisi de yazılır. Çıktı: live/pattern_stats.json
"""
import argparse
import json
import statistics
import sys
import time
from pathlib import Path

HZ = (5, 10, 20)
YEARS = 10
MAX_MOVE = 0.6   # bölünme / veri hatası şüphesi: 20 günde %60'tan büyük sıçrayan gözlem atılır

# yön: 1 yükseliş, -1 düşüş, 0 kararsızlık
DIR = {
    'Doji': 0, 'Çekiç': 1, 'Ters çekiç': 1, 'Asılı adam': -1, 'Kayan yıldız': -1,
    'Yutan boğa': 1, 'Yutan ayı': -1, 'Boğa harami': 1, 'Ayı harami': -1,
    'Sabah yıldızı': 1, 'Akşam yıldızı': -1, 'Üç beyaz asker': 1, 'Üç kara karga': -1,
    'İkili dip (W)': 1, 'İkili tepe (M)': -1,
}


def load(f):
    j = json.loads(f.read_text())
    c, o, h, lo = j.get('c'), j.get('o'), j.get('h'), j.get('l')
    if not (c and o and h and lo) or not (len(c) == len(o) == len(h) == len(lo)):
        return None
    d = j['d0']
    t = [d]
    for x in j['dd']:
        d += x
        t.append(d)
    return t, o, h, lo, c


def candles(O, H, L, C, i, atr):
    """Bir günün mum formasyonları (sitedeki grafikle aynı ölçüler)."""
    out = []
    body = abs(C[i] - O[i])
    rng = (H[i] - L[i]) or 1e-12
    up = H[i] - max(O[i], C[i])
    dn = min(O[i], C[i]) - L[i]
    pb = abs(C[i - 1] - O[i - 1])
    fall = C[i - 1] < C[max(0, i - 5)]
    rise = C[i - 1] > C[max(0, i - 5)]
    bull, bear = C[i] > O[i], C[i] < O[i]
    pbull, pbear = C[i - 1] > O[i - 1], C[i - 1] < O[i - 1]
    if bull and pbear and C[i] >= O[i - 1] and O[i] <= C[i - 1] and body > pb and fall:
        out.append('Yutan boğa')
    elif bear and pbull and C[i] <= O[i - 1] and O[i] >= C[i - 1] and body > pb and rise:
        out.append('Yutan ayı')
    elif dn >= 2 * body and up <= body * 0.6 and body / rng > 0.08 and rng > atr * 0.8 and (fall or rise):
        out.append('Çekiç' if fall else 'Asılı adam')
    elif up >= 2 * body and dn <= body * 0.6 and body / rng > 0.08 and rng > atr * 0.8 and (fall or rise):
        out.append('Kayan yıldız' if rise else 'Ters çekiç')
    elif body <= rng * 0.08 and rng > atr * 0.9:
        out.append('Doji')
    # harami: küçük gövde, önceki büyük gövdenin içinde
    if pb > atr * 0.8 and body < pb * 0.5 and max(O[i], C[i]) <= max(O[i - 1], C[i - 1]) and min(O[i], C[i]) >= min(O[i - 1], C[i - 1]):
        if pbear and fall:
            out.append('Boğa harami')
        elif pbull and rise:
            out.append('Ayı harami')
    if i >= 2:
        b2 = abs(C[i - 2] - O[i - 2])
        mid2 = (O[i - 2] + C[i - 2]) / 2
        small = pb < b2 * 0.35
        f2 = C[i - 3] > C[i - 2] if i >= 3 else False
        r2 = C[i - 3] < C[i - 2] if i >= 3 else False
        if C[i - 2] < O[i - 2] and b2 > atr * 0.8 and small and bull and C[i] > mid2 and (f2 or C[max(0, i - 7)] > C[i - 2]):
            out.append('Sabah yıldızı')
        if C[i - 2] > O[i - 2] and b2 > atr * 0.8 and small and bear and C[i] < mid2 and (r2 or C[max(0, i - 7)] < C[i - 2]):
            out.append('Akşam yıldızı')
        three = [i - 2, i - 1, i]
        if all(C[k] > O[k] and abs(C[k] - O[k]) > atr * 0.5 and C[k] > C[k - 1] and O[k - 1] <= O[k] <= C[k - 1] + 1e-12 for k in three[1:]) \
                and C[i - 2] > O[i - 2] and abs(C[i - 2] - O[i - 2]) > atr * 0.5 and C[max(0, i - 7)] > C[i - 3 if i >= 3 else 0]:
            out.append('Üç beyaz asker')
        if all(C[k] < O[k] and abs(C[k] - O[k]) > atr * 0.5 and C[k] < C[k - 1] and C[k - 1] - 1e-12 <= O[k] <= O[k - 1] for k in three[1:]) \
                and C[i - 2] < O[i - 2] and abs(C[i - 2] - O[i - 2]) > atr * 0.5 and C[max(0, i - 7)] < C[i - 3 if i >= 3 else 0]:
            out.append('Üç kara karga')
    return out


def double(O, H, L, C, atr, start):
    """İkili dip / ikili tepe: sitedeki grafikle aynı dönüş noktaları; boyun çizgisi kırıldığı gün sayılır."""
    n, w = len(C), 5
    hi, lo = [], []
    for i in range(max(w, start - 80), n - w):
        seg_h, seg_l = H[i - w:i + w + 1], L[i - w:i + w + 1]
        if H[i] >= max(seg_h):
            hi.append(i)
        if L[i] <= min(seg_l):
            lo.append(i)
    ev = []
    used = set()

    def scan(piv, is_low):
        for a in range(len(piv)):
            for b in range(a + 1, len(piv)):
                i1, i2 = piv[a], piv[b]
                if i2 - i1 < 8:
                    continue
                if i2 - i1 > 60:
                    break
                at = atr[i2]
                tol = max(at * 1.2, C[i2] * 0.015)
                if is_low:
                    if abs(L[i1] - L[i2]) > tol:
                        continue
                    m = max(range(i1, i2 + 1), key=lambda k: H[k])
                    if H[m] - max(L[i1], L[i2]) < at * 2.5 or min(L[i1:i2 + 1]) < min(L[i1], L[i2]) - tol * 0.5:
                        continue
                    neck = H[m]
                    hit = next((k for k in range(i2 + 1, min(n, i2 + 31)) if C[k] > neck), None)
                    if hit is not None and L[i2 + 1:hit + 1] and min(L[i2 + 1:hit + 1]) < min(L[i1], L[i2]) - tol:
                        hit = None
                else:
                    if abs(H[i1] - H[i2]) > tol:
                        continue
                    m = min(range(i1, i2 + 1), key=lambda k: L[k])
                    if min(H[i1], H[i2]) - L[m] < at * 2.5 or max(H[i1:i2 + 1]) > max(H[i1], H[i2]) + tol * 0.5:
                        continue
                    neck = L[m]
                    hit = next((k for k in range(i2 + 1, min(n, i2 + 31)) if C[k] < neck), None)
                    if hit is not None and H[i2 + 1:hit + 1] and max(H[i2 + 1:hit + 1]) > max(H[i1], H[i2]) + tol:
                        hit = None
                if hit is not None and hit >= start and hit not in used:
                    used.add(hit)
                    ev.append((hit, 'İkili dip (W)' if is_low else 'İkili tepe (M)'))
    scan(lo, True)
    scan(hi, False)
    return ev


def summary(rs):
    out = {}
    for k, h in enumerate(HZ):
        v = [r[k] for r in rs if r[k] is not None]
        if not v:
            continue
        out[str(h)] = {'m': round(statistics.fmean(v) * 100, 2), 'med': round(statistics.median(v) * 100, 2),
                       'up': round(sum(1 for x in v if x > 0) / len(v) * 100, 1), 'n': len(v)}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--live', default='live')
    ap.add_argument('--out', default='live')
    a = ap.parse_args()
    live = Path(a.live)
    try:
        bj = json.loads((live / 'bist.json').read_text())
        names = bj['n']
    except Exception as e:  # noqa: BLE001
        print('bist.json okunamadı:', e, file=sys.stderr)
        return 0
    syms = sorted(s for s, v in names.items() if v[3] == 'H')
    # örnek grafikler bilinen hisselerden: işlem hacmi en yüksek 150 hisse
    q = bj.get('q') or {}
    liq = set(sorted((s for s in syms if s in q and len(q[s]) > 2 and q[s][2]), key=lambda s: -(q[s][0] or 0) * (q[s][2] or 0))[:150])
    today = int(time.time() // 86400)
    first = today - YEARS * 365
    res = {p: [] for p in DIR}
    ex = {p: [] for p in DIR}
    base = []
    used = 0
    for s in syms:
        f = live / 'bh' / (s + '.json')
        if not f.exists():
            continue
        d = load(f)
        if not d:
            continue
        T, O, H, L, C = d
        n = len(C)
        if n < 80:
            continue
        used += 1
        tr = [H[0] - L[0]] + [max(H[i] - L[i], abs(H[i] - C[i - 1]), abs(L[i] - C[i - 1])) for i in range(1, n)]
        atr = [0.0] * n
        acc = 0.0
        for i in range(n):
            acc += tr[i]
            if i >= 14:
                acc -= tr[i - 14]
            atr[i] = acc / min(i + 1, 14)
        start = next((i for i in range(n) if T[i] >= first), n)
        start = max(start, 20)

        def fwd(i):
            r = []
            for h in HZ:
                j = i + h
                if j >= n or C[i] <= 0:
                    r.append(None)
                    continue
                x = C[j] / C[i] - 1
                r.append(x if abs(x) <= MAX_MOVE and T[j] - T[i] <= h * 2 + 10 else None)
            return r
        for i in range(start, n):
            if (H[i] - L[i]) <= 0:      # o gün açılış/en yüksek/en düşük yok (yalnızca kapanış)
                continue
            r = fwd(i)
            if i % 5 == 0:
                base.append(r)
            for p in candles(O, H, L, C, i, atr[i]):
                res[p].append(r)
                ex[p].append((T[i], s, r[1]))
        for i, p in double(O, H, L, C, atr, start):
            r = fwd(i)
            res[p].append(r)
            ex[p].append((T[i], s, r[1]))
    if not used:
        print('mum verisi olan hisse yok', file=sys.stderr)
        return 0
    out = {'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'years': YEARS, 'stocks': used, 'hz': list(HZ),
           'base': summary(base), 'p': {}}
    for p, rs in res.items():
        e = sorted(ex[p], reverse=True)
        seen, pick = set(), []
        for t, s, r10 in e:   # son örnekler: her hisseden bir tane
            if s in seen or r10 is None or (liq and s not in liq):   # sonucu henüz belli olmayan (son 10 gün) örnek gösterilmez
                continue
            if pick and pick[-1][1] - t < 150:   # örnekler farklı dönemlerden: aralarında en az ~5 ay
                continue
            seen.add(s)
            pick.append([s, t, None if r10 is None else round(r10 * 100, 2)])
            if len(pick) >= 4:
                break
        out['p'][p] = {'d': DIR[p], 'n': len(rs), 's': summary(rs), 'ex': pick}
    Path(a.out).mkdir(parents=True, exist_ok=True)
    (Path(a.out) / 'pattern_stats.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print('formasyon istatistikleri:', used, 'hisse,', ', '.join(f'{p} {len(r)}' for p, r in res.items()))
    return 0


if __name__ == '__main__':
    sys.exit(main())
