#!/usr/bin/env python3
"""Formasyon tarayıcı: Borsa İstanbul hisselerinde günlük mumlarla grafik formasyonları (LONG / SHORT).

İkili dip (W) / ikili tepe (M), üçlü dip / üçlü tepe, TOBO / OBO. Dönüş noktaları: 5 gün sağ-sol en yüksek/en düşük.
Durum: "kırdı" = kapanış boyun çizgisini son 5 günde geçti; "oluşuyor" = son dip/tepe yapıldı, fiyat boyun çizgisine yaklaşıyor.
Hedef = boyun ± formasyon yüksekliği; zarar kes = formasyonun ucu ∓ 0,5 ATR (kırıldıysa boyun ∓ 1 ATR). R/Ö bugünkü fiyata göre.
Girdi live/bh/*.json, live/bist.json; ABD hisseleri, kripto, emtia/endeks/döviz için Yahoo günlük mumları (50 dakikada bir). Çıktı live/formasyon.json. Kullanım: python3 -I scripts/formations.py --out live"""
import concurrent.futures as cf
import datetime as dt
import json
import os
import pathlib
import sys
import time
import urllib.parse
import urllib.request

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


SMC = 'Likidite + kırılım + retest'


def smc(O, H, L, C, V, A, hi, lo):
    """Likidite süpürmesi → yapı kırılımı → geri test.
    LONG: fiyat önceki bir dibin altına iğne atıp (stop avı) üstünde kapatır; ardından aradaki son tepeyi kapanışla kırar;
    sonra kırılan seviyeye geri döner ve üstünde tutunur. SHORT tersi.
    Durum: 'k' = geri test geldi ve tuttu (giriş bölgesi), 'o' = kırıldı, geri test bekleniyor. Zarar kes = süpürme ucunun 0,3 ATR ötesi;
    hedef = kırılan seviye + 2 × (seviye − zarar kes)."""
    n, out, last = len(C), [], len(C) - 1
    for d, piv in ((1, lo), (-1, hi)):
        P = [i for i in piv if i >= n - 90]
        found = None
        for p in reversed(P):
            ref = L[p] if d > 0 else H[p]
            # süpürme: p'den 3–40 gün sonra uç fiyat seviyeyi geçer ama kapanış geri döner
            s_i = None
            for k in range(p + 3, min(n, p + 41)):
                if (d > 0 and L[k] < ref and C[k] > ref) or (d < 0 and H[k] > ref and C[k] < ref):
                    s_i = k
                    break
                if (d > 0 and C[k] < ref) or (d < 0 and C[k] > ref):
                    break  # kapanışla kırıldı: süpürme değil, gerçek kırılım
            if s_i is None or last - s_i > 30:
                continue
            seg = range(p + 1, s_i)
            if not seg:
                continue
            lv_i = max(seg, key=lambda k: H[k]) if d > 0 else min(seg, key=lambda k: L[k])
            lvl = H[lv_i] if d > 0 else L[lv_i]
            if abs(lvl - ref) < A[s_i] * 1.5:
                continue
            b = None
            for k in range(s_i + 1, min(n, s_i + 16)):
                if (d > 0 and C[k] > lvl) or (d < 0 and C[k] < lvl):
                    b = k
                    break
                if (d > 0 and L[k] < L[s_i]) or (d < 0 and H[k] > H[s_i]):
                    break  # süpürme ucu bozuldu
            if b is None or last - b > 12:
                continue
            ext = min(L[s_i:b + 1]) if d > 0 else max(H[s_i:b + 1])
            at = A[last]
            stop = ext - 0.3 * at if d > 0 else ext + 0.3 * at
            after = range(b + 1, n)
            if any((C[k] < stop) if d > 0 else (C[k] > stop) for k in after):
                continue
            rt = [k for k in after if ((L[k] <= lvl + 0.35 * at) if d > 0 else (H[k] >= lvl - 0.35 * at))]
            if rt and any((C[k] < lvl - 0.6 * at) if d > 0 else (C[k] > lvl + 0.6 * at) for k in range(rt[0], n)):
                continue  # geri testte seviye kaybedildi
            st = 'k' if rt else 'o'
            tgt = lvl + 2 * (lvl - stop) if d > 0 else lvl - 2 * (stop - lvl)
            p0 = C[last]
            risk = (p0 - stop) if d > 0 else (stop - p0)
            rew = (tgt - p0) if d > 0 else (p0 - tgt)
            if risk <= 0 or rew <= 0 or rew / risk < 0.8:
                continue
            vv = [x for x in V[-21:-1] if x]
            vr = (V[last] / (sum(vv) / len(vv))) if vv and V[last] else None
            found = {'f': SMC, 'd': d, 's': st, 'ago': last - b, 'i1': p, 'neck': lvl, 'stop': stop, 'tgt': tgt, 'rr': rew / risk, 'vr': vr, 'h': abs(lvl - ext)}
            break
        if found:
            out.append(found)
    return out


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
            if (d > 0 and C[last] < neck) or (d < 0 and C[last] > neck):
                return  # kırdı ama geri döndü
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
    res += smc(O, H, L, C, V, A, hi, lo)
    # aynı yönde birden çok bulgu: kırılmış olan ve en yeni olan kalsın (likidite kurulumu ayrı tutulur)
    best = {}
    for r in res:
        k = (r['d'], r['f'] == SMC)
        if k not in best or (r['s'] == 'k', -(r['ago'] or 99), r['i1']) > (best[k]['s'] == 'k', -(best[k]['ago'] or 99), best[k]['i1']):
            best[k] = r
    return list(best.values()), C[last], (C[last] / C[last - 1] - 1) * 100 if C[last - 1] else 0


YH = 'https://query1.finance.yahoo.com/v8/finance/chart/'
CR = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT', 'LTC', 'TRX', 'BCH', 'XLM', 'ATOM', 'NEAR', 'UNI', 'ETC', 'FIL', 'AAVE']
EMY = [('GC=F', 'OANDA:XAUUSD', 'Altın'), ('SI=F', 'OANDA:XAGUSD', 'Gümüş'), ('PL=F', 'OANDA:XPTUSD', 'Platin'), ('HG=F', 'OANDA:XCUUSD', 'Bakır'),
       ('CL=F', 'OANDA:WTICOUSD', 'WTI petrol'), ('BZ=F', 'OANDA:BCOUSD', 'Brent petrol'), ('NG=F', 'OANDA:NATGASUSD', 'Doğalgaz'),
       ('^GSPC', 'FOREXCOM:SPXUSD', 'S&P 500'), ('^NDX', 'FOREXCOM:NSXUSD', 'Nasdaq 100'), ('^DJI', 'FOREXCOM:DJI', 'Dow Jones'),
       ('^GDAXI', 'OANDA:DE30EUR', 'DAX'), ('^FTSE', 'OANDA:UK100GBP', 'FTSE 100'), ('^N225', 'OANDA:JP225USD', 'Nikkei 225'),
       ('DX-Y.NYB', 'CAPITALCOM:DXY', 'Dolar endeksi')]
FXY = ['EURUSD', 'EURTRY', 'USDTRY', 'EURGBP', 'EURJPY', 'EURCHF', 'EURAUD', 'EURCAD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD',
       'NZDUSD', 'GBPJPY', 'GBPTRY', 'XAUUSD', 'XAGUSD']


def yget(ys):
    url = YH + urllib.parse.quote(ys) + '?range=1y&interval=1d'
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=20) as r:
                res = (json.loads(r.read()).get('chart') or {}).get('result') or []
            if not res:
                return None
            q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
            O, H, L, C, V = [], [], [], [], []
            for i in range(len(res[0].get('timestamp') or [])):
                try:
                    o, h, lo, c = (q[f][i] for f in ('open', 'high', 'low', 'close'))
                except (IndexError, KeyError, TypeError):
                    continue
                if None in (o, h, lo, c) or c <= 0:
                    continue
                O.append(o); H.append(max(h, o, c)); L.append(min(lo, o, c)); C.append(c); V.append((q.get('volume') or [0] * (i + 1))[i] or None)
            return (O, H, L, C, V) if len(C) >= 80 else None
        except Exception:  # noqa: BLE001
            time.sleep(2 * (k + 1))
    return None


def yahoo_scan(us_list):
    items = []
    try:
        items += [('us', r[0], r[1], r[0].replace('.', '-'), 'NASDAQ:' + r[0] if r[2] == 'NASDAQ' else r[2] + ':' + r[0])
                  for r in json.loads(us_list.read_text()) if r[3] == 'H'][:300]
    except (OSError, ValueError, IndexError):
        pass
    items += [('cr', c, c, c + '-USD', 'BINANCE:' + c + 'USDT') for c in CR]
    items += [('em', nm, nm, ys, tv) for ys, tv, nm in EMY]
    items += [('fx', f[:3] + '/' + f[3:], f[:3] + '/' + f[3:], {'XAUUSD': 'GC=F', 'XAGUSD': 'SI=F'}.get(f, f + '=X'), ('OANDA:' if f[:3] in ('XAU', 'XAG') else 'FX_IDC:' if 'TRY' in f else 'FX:') + f) for f in FXY]

    def one(it):
        mk, s, nm, ys, tv = it
        d = yget(ys)
        if not d:
            return mk, []
        try:
            found, p, ch = find(*d)
        except (ValueError, ZeroDivisionError, IndexError):
            return mk, []
        if mk == 'us' and (p < 3):
            return mk, []
        rd = lambda x: round(x, 6 if x < 1 else 4 if x < 20 else 2)  # noqa: E731
        return mk, [[s, nm, r['f'], r['d'], r['s'], r['ago'], rd(p), rd(r['neck']), rd(r['stop']), rd(r['tgt']), round(r['rr'], 1),
                     round(r['vr'], 1) if r['vr'] else None, round(ch, 2), tv] for r in found]
    M = {'us': [], 'cr': [], 'em': [], 'fx': []}
    ok = 0
    with cf.ThreadPoolExecutor(8) as ex:
        for mk, rs in ex.map(one, items):
            M[mk] += rs
            ok += 1
    for k in M:
        M[k].sort(key=lambda x: (x[4] != 'k', x[5] if x[5] is not None else 9, -(x[11] or 0)))
    return M if any(M.values()) else None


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
    M = {'bist': rows}
    prev = {}
    try:
        prev = json.loads((out / 'formasyon.json').read_text())
    except (OSError, ValueError):
        pass
    ty = prev.get('ty')
    fresh = False
    try:
        fresh = (dt.datetime.now(dt.timezone.utc) - dt.datetime.strptime(ty, '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)).total_seconds() < 50 * 60
    except (TypeError, ValueError):
        pass
    fresh = fresh and 'fx' in (prev.get('m') or {})
    if fresh and not os.environ.get('FS_FORCE'):
        for k in ('us', 'cr', 'em', 'fx'):
            M[k] = (prev.get('m') or {}).get(k) or []
    else:
        y = yahoo_scan(pathlib.Path('data/us.json'))
        if y:
            M.update(y)
            ty = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
        else:
            for k in ('us', 'cr', 'em', 'fx'):
                M[k] = (prev.get('m') or {}).get(k) or []
    (out / 'formasyon.json').write_text(json.dumps({'t': now.strftime('%Y-%m-%dT%H:%M'), 'ty': ty, 'm': M}, ensure_ascii=False, separators=(',', ':')))
    print('formasyon diğer:', {k: len(M.get(k) or []) for k in ('us', 'cr', 'em')}, 'önceki' if (fresh and not os.environ.get('FS_FORCE')) else 'yeni')
    print('formasyon:', len(rows), 'bulgu,', sum(r[3] > 0 for r in rows), 'LONG,', sum(r[3] < 0 for r in rows), 'SHORT')


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live'))
