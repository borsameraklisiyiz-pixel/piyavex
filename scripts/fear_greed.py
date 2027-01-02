"""Korku ve açgözlülük göstergesi (Sinanla Finans hesaplaması), ABD ve Borsa İstanbul için.

Her bileşen 0 (aşırı korku) ile 100 (aşırı açgözlülük) arasında puanlanır; gösterge bileşenlerin ortalamasıdır.
Kaynaklar: sitenin topladığı günlük kapanışlar (hist.json.gz), Borsa İstanbul anlık verisi (bist.json) ve
teknik göstergeleri (bist_ta.json). Çıktı: <out>/fg.json  {t, us: {v, c, h}, bist: {v, c, h}}
  c: [[anahtar, ad, puan, açıklama]], h: [[tarih, değer]] (günlük, en çok 400 gün)
"""
import argparse
import gzip
import json
from datetime import date, datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TR = timezone(timedelta(hours=3))


def clamp(x):
    return max(0.0, min(100.0, x))


def sma(a, n, i):
    w = [x for x in a[max(0, i - n + 1):i + 1] if x]
    return sum(w) / len(w) if len(w) >= n * 0.8 else None


def ret(a, n, i):
    if i - n < 0 or not a[i] or not a[i - n]:
        return None
    return a[i] / a[i - n] - 1


def pct(x):
    return f"%{x:.1f}".replace('.', ',')


def us_day(c, uni, i, vix_now=None):
    """i. gün için ABD bileşenleri; veri yetmezse None döner."""
    spy, vixy, tlt, hyg, ief = (c.get(k) for k in ('SPY', 'VIXY', 'TLT', 'HYG', 'IEF'))
    out = []
    if spy and spy[i]:
        m = sma(spy, 125, i)
        if m:
            d = spy[i] / m - 1
            out.append(['mom', 'Piyasa ivmesi', clamp(50 + d * 500), f"S&P 500 (SPY) 125 günlük ortalamasının {pct(abs(d) * 100)} {'üstünde' if d >= 0 else 'altında'}"])
    hi = lo = above = tot = 0
    for s in uni:
        a = c.get(s)
        if not a or not a[i]:
            continue
        w = [x for x in a[max(0, i - 251):i + 1] if x]
        if len(w) < 200:
            continue
        p = a[i]
        if p >= max(w) * 0.98:
            hi += 1
        elif p <= min(w) * 1.02:
            lo += 1
        m50 = sma(a, 50, i)
        if m50:
            tot += 1
            above += p > m50
    if hi + lo >= 10:
        out.append(['hl', 'Zirve / dip dengesi', clamp(hi / (hi + lo) * 100), f"52 haftalık zirvesine yakın {hi}, dibine yakın {lo} hisse"])
    if tot >= 100:
        r = above / tot * 100
        out.append(['br', 'Piyasa genişliği', clamp((r - 20) / 60 * 100), f"Hisselerin {pct(r)}’i 50 günlük ortalamasının üstünde"])
    if vixy and vixy[i]:
        m = sma(vixy, 50, i)
        if m:
            d = vixy[i] / m - 1
            out.append(['vix', 'Oynaklık (VIX)', clamp(50 - d * 250), f"Oynaklık 50 günlük ortalamasının {pct(abs(d) * 100)} {'üstünde' if d >= 0 else 'altında'}"])
    if vix_now and not any(x[0] == 'vix' for x in out):
        out.append(['vix', 'Oynaklık (VIX)', clamp((30 - vix_now) / 18 * 100), f"VIX korku endeksi {vix_now:.1f}".replace('.', ',') + (' (sakin)' if vix_now < 17 else ' (gergin)' if vix_now > 24 else ' (normal)')])
    if spy and tlt:
        a, b = ret(spy, 20, i), ret(tlt, 20, i)
        if a is not None and b is not None:
            d = a - b
            out.append(['safe', 'Güvenli liman talebi', clamp(50 + d * 625), f"Son 20 günde hisseler tahvillerden {pct(abs(d) * 100)} {'iyi' if d >= 0 else 'kötü'}"])
    if hyg and ief:
        a, b = ret(hyg, 20, i), ret(ief, 20, i)
        if a is not None and b is not None:
            d = a - b
            out.append(['junk', 'Riskli tahvil talebi', clamp(50 + d * 2000), f"Yüksek getirili tahviller son 20 günde güvenli tahvillerden {pct(abs(d) * 100)} {'iyi' if d >= 0 else 'kötü'}"])
    return out if len(out) >= 4 else None


def bist_now(bist, ta):
    q, cols, A = bist.get('q', {}), ta.get('cols', []), ta.get('a', {})
    ix = {k: cols.index(k) for k in ('rsi', 's50', 's200', 'h52', 'l52') if k in cols}
    if len(ix) < 5:
        return None
    a50 = a200 = n50 = n200 = hi = lo = 0
    rs = []
    for s, r in A.items():
        p = (q.get(s) or [None])[0]
        if not p:
            continue
        v = {k: r[i] if i < len(r) else None for k, i in ix.items()}
        if v['s50']:
            n50 += 1
            a50 += p > v['s50']
        if v['s200']:
            n200 += 1
            a200 += p > v['s200']
        if v['h52'] and p >= v['h52'] * 0.97:
            hi += 1
        elif v['l52'] and p <= v['l52'] * 1.03:
            lo += 1
        if v['rsi']:
            rs.append(v['rsi'])
    out = []
    xu = (bist.get('pf') or {}).get('XU100')
    if xu and len(xu) > 1 and xu[1] is not None:
        m = xu[1]
        out.append(['mom', 'Piyasa ivmesi', clamp(50 + m * 5), f"BIST 100 son 1 ayda {pct(abs(m))} {'yükseldi' if m >= 0 else 'düştü'}"])
    if hi + lo >= 5:
        out.append(['hl', 'Zirve / dip dengesi', clamp(hi / (hi + lo) * 100), f"52 haftalık zirvesine yakın {hi}, dibine yakın {lo} hisse"])
    if n50 >= 50:
        r = a50 / n50 * 100
        out.append(['br', 'Kısa vadeli genişlik', clamp((r - 20) / 60 * 100), f"Hisselerin {pct(r)}’i 50 günlük ortalamasının üstünde"])
    if n200 >= 50:
        r = a200 / n200 * 100
        out.append(['br2', 'Uzun vadeli genişlik', clamp((r - 20) / 60 * 100), f"Hisselerin {pct(r)}’i 200 günlük ortalamasının üstünde"])
    if len(rs) >= 50:
        m = sum(rs) / len(rs)
        out.append(['rsi', 'Alım / satım baskısı (RSI)', clamp((m - 30) / 40 * 100), f"Hisselerin ortalama RSI değeri {m:.1f}".replace('.', ',')])
    return out if len(out) >= 3 else None


def bist_day(out, comp, old):
    """Göstergenin ait olduğu seans: bugün hafta içi, saat 10'dan sonra ve fiyatlar son kapanıştan farklıysa bugün; değilse son seans."""
    now = datetime.now(TR)
    try:
        j = json.loads((out / 'bh' / 'XU100.json').read_text())
        last = (date(1970, 1, 1) + timedelta(days=j['d0'] + sum(j['dd']))).isoformat()
        px = (json.loads((out / 'bist.json').read_text()).get('q') or {}).get('XU100')
        if now.weekday() < 5 and now.hour >= 10 and px and abs(px[0] / j['c'][-1] - 1) > 2e-5:
            return now.date().isoformat()
        return last
    except Exception:  # noqa: BLE001
        d = now.date()
        while d.weekday() > 4:
            d -= timedelta(days=1)
        return d.isoformat()


def avg(c):
    return round(sum(x[2] for x in c) / len(c), 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    a = ap.parse_args()
    out = Path(a.out)
    f = out / 'fg.json'
    try:
        old = json.loads(f.read_text())
    except Exception:  # noqa: BLE001
        old = {}
    res = {'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')}
    # ABD: günlük kapanışlardan; geçmiş de aynı yöntemle yeniden hesaplanır
    try:
        h = json.loads(gzip.decompress((out / 'hist.json.gz').read_bytes()))
        dates, c = h['dates'], h['c']
        us = json.loads((ROOT / 'data' / 'us.json').read_text())
        uni = [r[0] for r in us if r[3] == 'H' and (r[5] or 0) >= 2000 and r[0] in c]
        try:
            vix_now = json.loads((out / 'bist.json').read_text())['fx']['VIX'][0]
        except Exception:  # noqa: BLE001
            vix_now = None
        hist = []
        for i in range(max(130, len(dates) - 260), len(dates)):
            comp = us_day(c, uni, i, vix_now if i == len(dates) - 1 else None)
            if comp:
                hist.append([dates[i], avg(comp)])
                last = comp
        if hist:
            res['us'] = {'v': hist[-1][1], 'd': hist[-1][0], 'c': [[k, n, round(s, 1), t] for k, n, s, t in last], 'h': hist}
    except Exception as e:  # noqa: BLE001
        print('ABD göstergesi hesaplanamadı:', repr(e)[:200])
        if old.get('us'):
            res['us'] = old['us']
    # Borsa İstanbul: anlık; geçmiş gün gün birikir
    try:
        bist = json.loads((out / 'bist.json').read_text())
        ta = json.loads((out / 'bist_ta.json').read_text())
        comp = bist_now(bist, ta)
        if comp:
            day = bist_day(out, comp, (old.get('bist') or {}))
            hist = [x for x in (old.get('bist') or {}).get('h', []) if x[0] < day and date.fromisoformat(x[0]).weekday() < 5]
            hist.append([day, avg(comp)])
            res['bist'] = {'v': avg(comp), 'd': day, 'c': [[k, n, round(s, 1), t] for k, n, s, t in comp], 'h': hist[-400:]}
        elif old.get('bist'):
            res['bist'] = old['bist']
    except Exception as e:  # noqa: BLE001
        print('BIST göstergesi hesaplanamadı:', repr(e)[:200])
        if old.get('bist'):
            res['bist'] = old['bist']
    if 'us' in res or 'bist' in res:
        f.write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')))
        print('korku/açgözlülük:', {k: res[k]['v'] for k in ('us', 'bist') if k in res})


if __name__ == '__main__':
    main()
