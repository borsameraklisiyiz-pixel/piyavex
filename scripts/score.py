#!/usr/bin/env python3
"""Borsa İstanbul hisse puanı (0-100).

TradingView tarayıcısından (scanner.tradingview.com, tek istek) her hissenin teknik ve temel
göstergelerini alır, dört bileşenli bir puan hesaplar ve son 30 işlem gününün puan geçmişiyle
birlikte score.json'a yazar. Puan eğitim amaçlıdır, yatırım tavsiyesi değildir.

Bileşenler: Trend (25) · Momentum (25) · Hacim ve konum (20) · Temel (30)
"""
import argparse, json, time, datetime, urllib.request
from pathlib import Path

COLS = ["name", "description", "close", "change", "relative_volume_10d_calc", "RSI", "SMA20", "SMA50", "SMA200",
        "Perf.W", "Perf.1M", "Perf.3M", "price_52_week_high", "price_52_week_low", "price_earnings_ttm",
        "price_book_ratio", "return_on_equity", "net_margin", "debt_to_equity", "net_income_yoy_growth_ttm",
        "total_revenue_yoy_growth_ttm", "dividends_yield", "market_cap_basic", "sector", "ADX",
        "MACD.macd", "MACD.signal", "volume", "type", "typespecs"]

SEC = {'Finance': 'Finans', 'Utilities': 'Enerji', 'Energy Minerals': 'Enerji', 'Process Industries': 'Kimya ve sanayi',
       'Producer Manufacturing': 'Sanayi', 'Consumer Non-Durables': 'Gıda ve tüketim', 'Consumer Durables': 'Dayanıklı tüketim',
       'Retail Trade': 'Perakende', 'Non-Energy Minerals': 'Metal ve maden', 'Transportation': 'Ulaştırma',
       'Electronic Technology': 'Teknoloji', 'Technology Services': 'Teknoloji', 'Communications': 'İletişim',
       'Health Technology': 'Sağlık', 'Health Services': 'Sağlık', 'Industrial Services': 'Sanayi hizmetleri',
       'Commercial Services': 'Ticari hizmetler', 'Consumer Services': 'Turizm ve hizmet', 'Distribution Services': 'Dağıtım',
       'Miscellaneous': 'Holding ve diğer'}


def fetch():
    q = {"markets": ["turkey"], "symbols": {"query": {"types": []}},
         "filter": [{"left": "type", "operation": "equal", "right": "stock"}], "columns": COLS, "range": [0, 1500]}
    req = urllib.request.Request("https://scanner.tradingview.com/turkey/scan", data=json.dumps(q).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r)["data"]
        except Exception:
            time.sleep(3 * (i + 1))
    raise SystemExit("tarayıcıya ulaşılamadı")


def pct_rank(vals):
    v = sorted(x for x in vals if x is not None)
    n = len(v)
    def f(x):
        if x is None or not n:
            return 0.5
        lo, hi = 0, n
        while lo < hi:
            m = (lo + hi) // 2
            if v[m] < x: lo = m + 1
            else: hi = m
        return lo / max(1, n - 1)
    return f


def fmt(x, d=1):
    return f"{x:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def score(r, rk1, rk3):
    g = lambda k: r.get(k)
    c, s20, s50, s200, rsi = g("close"), g("SMA20"), g("SMA50"), g("SMA200"), g("RSI")
    R = []  # (ağırlık, metin) — en güçlü ve en zayıf nedenler
    # Trend
    tr = 0
    if c and s20 and c > s20: tr += 5
    if c and s50 and c > s50: tr += 6
    if c and s200 and c > s200: tr += 8
    if s50 and s200 and s50 > s200: tr += 6
    if tr >= 19: R.append((tr, "Fiyat 20, 50 ve 200 günlük ortalamaların üstünde; trend yukarı"))
    elif c and s200 and c < s200 and s50 and c < s50: R.append((-8, "Fiyat 50 ve 200 günlük ortalamanın altında; trend aşağı"))
    elif c and s200 and c > s200: R.append((4, "Fiyat 200 günlük ortalamanın üstünde"))
    # Momentum
    mo = 0
    if rsi is not None:
        if 50 <= rsi <= 70: mo += 8
        elif 70 < rsi <= 80: mo += 5; R.append((1, f"RSI {fmt(rsi, 0)}: güçlü ama ısınmış"))
        elif rsi > 80: mo += 2; R.append((-3, f"RSI {fmt(rsi, 0)}: aşırı alım bölgesinde"))
        elif 40 <= rsi < 50: mo += 4
        else: R.append((-4, f"RSI {fmt(rsi, 0)}: zayıf momentum"))
    if g("MACD.macd") is not None and g("MACD.signal") is not None and g("MACD.macd") > g("MACD.signal"): mo += 6
    p1, p3 = rk1(g("Perf.1M")), rk3(g("Perf.3M"))
    mo += round(6 * p1) + round(5 * p3)
    if p3 >= 0.85 and g("Perf.3M") is not None: R.append((6, f"Son 3 ayda %{fmt(g('Perf.3M'), 0)} yükselişle hisselerin en iyi %15'inde"))
    elif p3 <= 0.15 and g("Perf.3M") is not None: R.append((-5, f"Son 3 ayda %{fmt(abs(g('Perf.3M')), 0)} {'düştü' if g('Perf.3M') < 0 else 'arttı'}; en zayıf %15'te"))
    # Hacim ve konum
    hc = 0
    rv, ch = g("relative_volume_10d_calc"), g("change") or 0
    if rv and ch > 0:
        if rv >= 2: hc += 8; R.append((5, f"Bugün hacim 10 günlük ortalamanın {fmt(rv, 1)} katı ve fiyat artıda"))
        elif rv >= 1.2: hc += 5
        else: hc += 2
    if g("ADX") and g("ADX") > 25 and tr >= 11: hc += 6
    h52, l52 = g("price_52_week_high"), g("price_52_week_low")
    if c and h52 and l52 and h52 > l52:
        pos = (c - l52) / (h52 - l52)
        hc += round(6 * pos)
        if c >= h52 * 0.97: R.append((5, "52 haftalık zirveye %3'ten yakın"))
        elif pos < 0.15: R.append((-3, "52 haftalık dibe yakın"))
    # Temel
    tm = 0
    pe, pb, roe, de = g("price_earnings_ttm"), g("price_book_ratio"), g("return_on_equity"), g("debt_to_equity")
    nig, nm = g("net_income_yoy_growth_ttm"), g("net_margin")
    if pe is not None and pe > 0:
        if pe < 10: tm += 8; R.append((4, f"F/K {fmt(pe, 1)}: kârına göre ucuz"))
        elif pe < 20: tm += 5
        elif pe < 40: tm += 2
    else: R.append((-4, "Son 12 ayda zarar ediyor (F/K yok)"))
    if pb is not None and 0 < pb:
        tm += 5 if pb < 1.5 else 3 if pb < 3 else 1 if pb < 6 else 0
    if roe is not None:
        if roe >= 30: tm += 6; R.append((4, f"Özsermaye kârlılığı %{fmt(roe, 0)}: yüksek"))
        elif roe >= 15: tm += 4
        elif roe > 0: tm += 2
    if nig is not None:
        if nig > 50: tm += 6; R.append((5, f"Net kâr bir yılda %{fmt(nig, 0)} arttı"))
        elif nig > 0: tm += 4
        elif nig < -50: R.append((-4, f"Net kâr bir yılda %{fmt(abs(nig), 0)} azaldı"))
    if de is not None and de >= 0:
        tm += 5 if de < 0.5 else 3 if de < 1 else 1 if de < 2 else 0
        if de >= 2: R.append((-3, f"Borç / özsermaye {fmt(de, 1)}: borç yüksek"))
    tot = max(0, min(100, tr + mo + hc + tm))
    R.sort(key=lambda x: -abs(x[0]))
    return tot, [tr, mo, hc, tm], [("+" if w > 0 else "-") + t for w, t in R[:5]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="live")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    p = out / "score.json"
    old = {}
    try: old = json.loads(p.read_text())
    except Exception: pass
    rows = []
    for d in fetch():
        r = dict(zip(COLS, d["d"]))
        if not r.get("close") or (r.get("typespecs") and "preferred" in r["typespecs"]): continue
        rows.append(r)
    rk1 = pct_rank([r.get("Perf.1M") for r in rows]); rk3 = pct_rank([r.get("Perf.3M") for r in rows])
    tsi = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=3)
    if tsi.hour < 10: tsi -= datetime.timedelta(days=1)  # seans öncesi: önceki işlem günü
    while tsi.weekday() >= 5: tsi -= datetime.timedelta(days=1)
    today = tsi.strftime("%Y-%m-%d")
    dates = list(old.get("d", []))
    oh = old.get("h", {})
    if not dates or dates[-1] != today:
        dates.append(today)
    keep = dates[-30:]
    S, H = {}, {}
    r2 = lambda x, n=2: None if x is None else round(x, n)
    for r in rows:
        sym = r["name"]
        tot, comp, why = score(r, rk1, rk3)
        S[sym] = [r.get("description") or sym, tot, comp, why, r2(r.get("close"), 4), r2(r.get("change")),
                  SEC.get(r.get("sector"), r.get("sector") or ''),
                  [r2(r.get("price_earnings_ttm"), 1), r2(r.get("price_book_ratio")), r2(r.get("return_on_equity"), 1),
                   r2(r.get("net_margin"), 1), r2(r.get("net_income_yoy_growth_ttm"), 0), r2(r.get("total_revenue_yoy_growth_ttm"), 0),
                   r2(r.get("dividends_yield")), r2(r.get("debt_to_equity")), r.get("market_cap_basic") and round(r["market_cap_basic"])]]
        prev = oh.get(sym, [])
        prev = dict(zip(old.get("d", [])[-len(prev):] if prev else [], prev))
        prev[today] = tot
        H[sym] = [prev.get(x) for x in keep]
    p.write_text(json.dumps({"t": int(time.time()), "d": keep, "s": S, "h": H}, ensure_ascii=False, separators=(",", ":")))
    print("hisse:", len(S))


if __name__ == "__main__":
    main()
