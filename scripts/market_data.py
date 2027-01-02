"""PIYAVEX piyasa verisi (GitHub Actions, 'live' dalına yazar).

--live : ABD ve Borsa İstanbul: fiyat, değişim, hacim, piyasa değeri, 1 hafta-5 yıl getiriler, temel göstergeler
         (TradingView tarayıcısı; ABD için yedek kaynak Nasdaq)
--perf : günlük kapanışları biriktirir (hist.json.gz), 1 hafta / 1-3-5-6 ay / yılbaşı / 1 yıl getirileri,
         7 günlük trend, 30 günlük ortalama hacim (göreceli hacim için) ve ABD enflasyonu (BLS)
Kaynaklar: Nasdaq (api.nasdaq.com), BLS. Yahoo ve Stooq GitHub sunucularını engellediği için kullanılmaz."""
import argparse
import bisect
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
HDR = {'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9',
       'Origin': 'https://www.nasdaq.com', 'Referer': 'https://www.nasdaq.com/'}
NQ = 'https://api.nasdaq.com/api/'
PERIODS = [('1H', 7), ('1A', 30), ('3A', 91), ('5A', 152), ('6A', 182), ('YB', None), ('1Y', 365)]
KEEP_DAYS = 400
# önce bunlar (karşılaştırma ve en çok bakılan ETF'ler), sonra hisseler piyasa değerine göre, en son diğer ETF'ler
PRIORITY = ['SPY', 'QQQ', 'DIA', 'IWM', 'GLD', 'SLV', 'PPLT', 'USO', 'BNO', 'TLT', 'IEF', 'VOO', 'IVV', 'VTI', 'VT', 'VEA', 'VWO',
            'SCHD', 'VUG', 'VTV', 'XLK', 'XLF', 'XLE', 'XLV', 'XLY', 'XLP', 'XLI', 'XLU', 'XLB', 'XLRE', 'XLC', 'SMH', 'SOXX',
            'ARKK', 'IBIT', 'FBTC', 'ETHA', 'TQQQ', 'SQQQ', 'SOXL', 'JEPI', 'JEPQ', 'BND', 'AGG', 'HYG', 'LQD', 'EEM', 'EFA',
            'GDX', 'IAU', 'SPLG', 'RSP', 'QQQM', 'MDY', 'IJH', 'IJR', 'VGT', 'VYM', 'DGRO', 'SPYD', 'COWZ', 'MAGS', 'KRE', 'XBI']
# spot Bitcoin / Ethereum ETF'leri: grafik geçmişi her zaman alınır
CRYPTO_ETF = ['IBIT', 'FBTC', 'GBTC', 'BTC', 'ARKB', 'BITB', 'HODL', 'BRRR', 'BTCO', 'EZBC', 'BTCW', 'DEFI', 'BITO', 'BITX', 'BITI',
              'ETHA', 'ETHE', 'ETH', 'FETH', 'ETHW', 'CETH', 'QETH', 'EZET', 'ETHV', 'MSTY', 'WGMI']


def get(url, tries=3, timeout=25):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HDR), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                time.sleep(4 * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(4 * (i + 1))
                continue
            raise


def num(v):
    try:
        return float(str(v).replace('$', '').replace(',', '').replace('%', '').strip())
    except (ValueError, TypeError):
        return None


def load_us():
    us = json.loads((ROOT / 'data/us.json').read_text())
    return [r for r in us if not any(r[0].endswith(x) for x in ('.WS', '.U', '.R', '.RT', '.W'))]


def nsym(s):
    return s.strip().replace('/', '.').upper()


# ---------------- anlık: fiyat, değişim, hacim ----------------
def screener():
    """q[sembol] = [fiyat, günlük %, hacim, piyasa değeri (mn $)]; ETF'ler için ayrıca 1 yıllık %."""
    q, e1y = {}, {}
    j = json.loads(get(NQ + 'screener/stocks?tableonly=true&limit=25000&download=true'))
    for r in j['data']['rows']:
        p = num(r.get('lastsale'))
        if p:
            mc = num(r.get('marketCap'))
            q[nsym(r['symbol'])] = [p, num(r.get('pctchange')) or 0, int(num(r.get('volume')) or 0), round(mc / 1e6) if mc else None]
    j = json.loads(get(NQ + 'screener/etf?tableonly=true&limit=25000&download=true'))
    d = j['data']
    rows = ((d.get('records') or {}).get('data') or d.get('data') or d).get('rows') or []
    for r in rows:
        p = num(r.get('lastSalePrice'))
        if p and r.get('symbol'):
            s = nsym(r['symbol'])
            q.setdefault(s, [p, num(r.get('percentageChange')) or 0, 0, None])
            y = num(r.get('oneYearPercentage'))
            if y is not None:
                e1y[s] = y
    return q, e1y


def index_quote(sym):
    try:
        d = json.loads(get(NQ + f'quote/{sym}/info?assetclass=index'))['data']['primaryData']
        return [num(d['lastSalePrice']), num(d['percentageChange'])]
    except Exception:  # noqa: BLE001
        return None


# ---------------- TradingView tarayıcısı: anlık fiyat, getiriler, temel göstergeler (ABD ve Borsa İstanbul) ----------------
TVS = 'https://scanner.tradingview.com/'
BASE = ['name', 'description', 'close', 'change', 'volume', 'Value.Traded', 'market_cap_basic', 'relative_volume_10d_calc',
        'average_volume_30d_calc', 'sector', 'type', 'subtype', 'logoid']
PF = [('1H', 'Perf.W'), ('1A', 'Perf.1M'), ('3A', 'Perf.3M'), ('6A', 'Perf.6M'), ('YB', 'Perf.YTD'), ('1Y', 'Perf.Y'), ('5Y', 'Perf.5Y'), ('ALL', 'Perf.All')]
# hisseler için temel göstergeler: (kısa ad, TradingView alanı)
FUND = [('pe', 'price_earnings_ttm'), ('pb', 'price_book_fq'), ('ps', 'price_sales_current'), ('evebitda', 'enterprise_value_ebitda_ttm'),
        ('peg', 'price_earnings_growth_ttm'), ('roe', 'return_on_equity'), ('roa', 'return_on_assets'), ('roic', 'return_on_invested_capital'),
        ('gm', 'gross_margin'), ('om', 'operating_margin'), ('nm', 'net_margin'), ('cr', 'current_ratio'), ('qr', 'quick_ratio'),
        ('de', 'debt_to_equity'), ('nde', 'net_debt_to_ebitda_fq'), ('float', 'float_shares_percent_current'),
        ('dy', 'dividends_yield_current'), ('beta', 'beta_1_year'), ('rev', 'total_revenue_ttm'), ('revg', 'total_revenue_yoy_growth_ttm'),
        ('ni', 'net_income_ttm'), ('epsg', 'earnings_per_share_diluted_yoy_growth_ttm'), ('eps', 'earnings_per_share_diluted_ttm'),
        ('ebitda', 'ebitda_ttm'), ('fcf', 'free_cash_flow_ttm'), ('assets', 'total_assets'), ('debt', 'total_debt'), ('ndebt', 'net_debt'),
        ('tgt', 'price_target_average'), ('rec', 'recommendation_mark'), ('emp', 'number_of_employees')]
# temettü takvimi: son ve sıradaki temettünün hak kullanım (ex) ve ödeme günü, hisse başı tutarı; yıllık hisse başı temettü
DIV = [('dxr', 'dividend_ex_date_recent'), ('dpr', 'dividend_payment_date_recent'), ('dar', 'dividend_amount_recent'),
       ('dxu', 'dividend_ex_date_upcoming'), ('dpu', 'dividend_payment_date_upcoming'), ('dau', 'dividend_amount_upcoming')]
DAY = {k for k, _ in DIV if k[1] in 'xp'}  # tarih alanları: gün sayısı (1970'ten beri) olarak saklanır
FUND += DIV + [('dps', 'dps_common_stock_prim_issue_fy')]
# hisse tarayıcı: teknikler, büyüme, marjlar, değerleme ve temettü sürekliliği (bilinmeyen alan tv_scan'de atlanır)
FUND += [(k.lower(), k) for k in ('EMA5', 'EMA10', 'EMA20', 'EMA30', 'EMA50', 'EMA100', 'EMA200', 'SMA5', 'SMA10', 'SMA20', 'SMA30', 'SMA100')]
FUND += [('rsi', 'RSI'), ('s50', 'SMA50'), ('s200', 'SMA200'), ('ta', 'Recommend.All'), ('h52', 'price_52_week_high'), ('l52', 'price_52_week_low'),
         ('vola', 'Volatility.M'), ('revq', 'total_revenue_qoq_growth_fq'), ('epsq', 'earnings_per_share_diluted_qoq_growth_fq'),
         ('nig', 'net_income_yoy_growth_ttm'), ('ebg', 'ebitda_yoy_growth_ttm'), ('ptm', 'pre_tax_margin'), ('fcfm', 'free_cash_flow_margin_ttm'),
         ('pfcf', 'price_free_cash_flow_ttm'), ('payout', 'dividend_payout_ratio_ttm'), ('dgy', 'continuous_dividend_growth'),
         ('dpy', 'continuous_dividend_payout'), ('dpsg', 'dps_common_stock_prim_issue_yoy_growth_fy')]
# fonlar (ETF / borsa yatırım fonu)
EFUND = [('aum', 'aum'), ('er', 'expense_ratio'), ('f1m', 'fund_flows.1M'), ('f3m', 'fund_flows.3M'), ('f1y', 'fund_flows.1Y'),
         ('dy', 'dividends_yield'), ('nav', 'nav_discount_premium')] + DIV
BIST_IDX = ['XU100', 'XU030', 'XU050', 'XUTUM', 'XBANK', 'XKTUM', 'XK100', 'XSIST', 'XUSIN', 'XUMAL', 'XUTEK', 'XUHIZ', 'XHOLD', 'XELKT',
            'XGIDA', 'XILTM', 'XTRZM', 'XSGRT', 'XGMYO', 'XULAS', 'XMANA', 'XKMYA', 'XTCRT', 'XTEKS', 'XINSA', 'XBLSM', 'XSPOR', 'XTAST',
            'XMADN', 'XKAGT', 'XFINK', 'XAKUR', 'XYORT', 'XUSRD', 'XKURY', 'XTM25', 'XYUZO', 'XLBNK', 'X10XB', 'XU500', 'XBANA', 'XKOBI']

FX_TICK = ['FX_IDC:USDTRY', 'FX_IDC:EURTRY', 'FX_IDC:GBPTRY', 'FX:EURUSD', 'FX_IDC:XAUTRYG', 'FX_IDC:XAGTRYG']
CFD_TICK = ['TVC:GOLD', 'TVC:SILVER', 'TVC:UKOIL', 'TVC:USOIL', 'TVC:DXY', 'TVC:US10Y']
US_IDX = ['SP:SPX', 'NASDAQ:NDX', 'DJ:DJI', 'NASDAQ:IXIC', 'TVC:RUT', 'CBOE:VIX']
# piyasa tablosu: dünya endeksleri, ek emtia, döviz ve tahvil faizleri (tarayıcı pazarı, semboller)
WORLD = [
    ('global', ['XETR:DAX', 'TVC:UKX', 'EURONEXT:PX1', 'TVC:SX5E', 'BME:IBC', 'SIX:SMI', 'TVC:NI225', 'TVC:HSI', 'SSE:000001',
                'KRX:KOSPI', 'BSE:SENSEX', 'ASX:XJO', 'TWSE:TAIEX', 'TADAWUL:TASI', 'DFM:DFMGI', 'ADX:FADGI', 'TASE:TA35',
                'QSE:GNRI', 'EGX:EGX30', 'JSE:J203']),
    ('cfd', ['TVC:PLATINUM', 'TVC:PALLADIUM']),
    ('futures', ['COMEX:HG1!', 'NYMEX:NG1!', 'CBOT:ZW1!', 'ICEUS:KC1!', 'ICEUS:CT1!', 'ICEUS:CC1!', 'ICEUS:SB1!', 'CBOT:ZC1!', 'CBOT:ZS1!']),
    ('forex', ['FX:GBPUSD', 'FX:USDJPY', 'FX:USDCHF', 'FX:AUDUSD', 'FX:USDCAD', 'FX_IDC:CHFTRY', 'FX_IDC:JPYTRY', 'FX_IDC:SARTRY',
               'FX_IDC:AEDTRY', 'FX_IDC:CNYTRY', 'FX_IDC:RUBTRY',
               'FX_IDC:USDMXN', 'FX_IDC:USDCZK', 'FX_IDC:USDPLN', 'FX_IDC:USDHUF', 'FX_IDC:USDRUB', 'FX_IDC:USDZAR', 'FX_IDC:USDBRL', 'FX_IDC:USDINR', 'FX_IDC:USDCNH']),
]
# ülke pazarı yedeği: 'global' bir sembolü vermezse
WORLD_MKT = {'XETR': 'germany', 'TVC': 'cfd', 'EURONEXT': 'france', 'BME': 'spain', 'SIX': 'switzerland', 'SSE': 'china',
             'KRX': 'korea', 'BSE': 'india', 'ASX': 'australia', 'TWSE': 'taiwan', 'TADAWUL': 'ksa', 'DFM': 'uae', 'ADX': 'uae',
             'TASE': 'israel', 'QSE': 'qatar', 'EGX': 'egypt', 'JSE': 'rsa'}
WX_COLS = ['name', 'close', 'change', 'change_abs', 'high', 'low', 'Perf.W', 'Perf.1M', 'Perf.YTD', 'Perf.Y']


def wx_row(d):
    r = lambda k, n=4: None if d.get(k) is None else round(d[k], n)
    return [r('close'), r('change', 2), r('change_abs'), r('high'), r('low'), r('Perf.W', 2), r('Perf.1M', 2), r('Perf.YTD', 2), r('Perf.Y', 2)]


# ABD devlet tahvili getirileri (Yahoo Finance endeksleri; TradingView tarayıcısı bunları vermiyor)
US_YLD = {'US03M': '^IRX', 'US05Y': '^FVX', 'US10Y': '^TNX', 'US30Y': '^TYX'}


def us_yields(wx):
    for k, ys in US_YLD.items():
        try:
            url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(ys) + '?range=1y&interval=1d'
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=30) as r:
                res = json.loads(r.read())['chart']['result'][0]
            m, ts = res['meta'], res.get('timestamp') or []
            q = res['indicators']['quote'][0]
            pts = [(t, c) for t, c in zip(ts, q.get('close') or []) if c]
            if len(pts) < 30:
                continue
            last = m.get('regularMarketPrice') or pts[-1][1]
            rt = m.get('regularMarketTime') or pts[-1][0]
            prev = pts[-2][1] if time.gmtime(pts[-1][0])[:3] == time.gmtime(rt)[:3] else pts[-1][1]
            yr = time.gmtime(pts[-1][0]).tm_year
            ytd = next((c for t, c in pts if time.gmtime(t).tm_year == yr), None)
            base_ytd = next((c for t, c in reversed(pts) if time.gmtime(t).tm_year < yr), ytd)
            pc = lambda b: None if not b else round((last / b - 1) * 100, 2)
            wx[k] = [round(last, 4), pc(prev), round(last - prev, 4), m.get('regularMarketDayHigh'), m.get('regularMarketDayLow'),
                     pc(pts[-6][1]), pc(pts[-22][1]), pc(base_ytd), pc(pts[0][1])]
        except Exception as e:  # noqa: BLE001
            print('faiz alınamadı', k, e, file=sys.stderr)
    print('ABD faizleri:', [k for k in US_YLD if k in wx], file=sys.stderr)


def tv_scan(market, payload, tries=40):
    """TradingView tarayıcısından satırlar: [(sembol, {alan: değer})]. Bilinmeyen alanı atıp yeniden dener."""
    cols = list(payload['columns'])
    hdr = {'User-Agent': UA, 'Content-Type': 'application/json', 'Accept': 'application/json',
           'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'}
    for i in range(tries):
        req = urllib.request.Request(TVS + market + '/scan', data=json.dumps(dict(payload, columns=cols)).encode(), headers=hdr)
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                j = json.loads(r.read())
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')
            try:
                msg += ' ' + str(json.loads(msg).get('error') or '')
            except Exception:  # noqa: BLE001
                pass
            bad = [c for c in cols if f'"{c}"' in msg or f' {c}' in msg]
            if e.code == 400 and bad:
                print(f'{market}: bilinmeyen alan atlandı: {bad[0]}', file=sys.stderr)
                cols.remove(bad[0])
                continue
            if e.code in (429, 500, 502, 503) and i < 3:
                time.sleep(5 * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < 3:
                time.sleep(5 * (i + 1))
                continue
            raise
        return [(x['s'], dict(zip(cols, x['d']))) for x in j.get('data') or []]
    raise RuntimeError('tarayıcı alanları reddedildi')


def g4(v):
    """4 anlamlı basamağa yuvarla (dosyayı küçük tutmak için)."""
    if not isinstance(v, (int, float)) or v != v or v in (float('inf'), float('-inf')):
        return None
    return int(v) if abs(v) >= 1e4 else float(f'{v:.4g}')


def mn(v):
    return round(v / 1e6) if isinstance(v, (int, float)) and v else None


def tv_table(rows, kind_of):
    """Ortak çıktı: q, pf (getiriler), av (ort. hacim), fund {h: hisse, e: fon}."""
    q, pf, av = {}, {}, {}
    fund = {'h': {'cols': [k for k, _ in FUND], 'a': {}}, 'e': {'cols': [k for k, _ in EFUND], 'a': {}}}
    for _, d in rows:
        s, p = d.get('name'), d.get('close')
        if not s or not p:
            continue
        kind = kind_of(d)
        if not kind:
            continue
        q[s] = [round(p, 4), round(d.get('change') or 0, 2), int(d.get('volume') or 0), mn(d.get('market_cap_basic')),
                g4(d.get('relative_volume_10d_calc'))]
        r = [None if d.get(f) is None else round(d[f], 2) for _, f in PF]
        if any(x is not None for x in r):
            pf[s] = r
        if d.get('average_volume_30d_calc'):
            av[s] = round(d['average_volume_30d_calc'])
        src = FUND if kind == 'H' else EFUND
        f = [(int(d[c]) // 86400 if isinstance(d.get(c), (int, float)) and d[c] > 0 else None) if k in DAY else g4(d.get(c)) for k, c in src]
        if any(x is not None for x in f):
            fund['h' if kind == 'H' else 'e']['a'][s] = f
    return q, pf, av, fund


def us_kind(d):
    if d.get('type') in ('stock', 'dr'):
        return 'H'
    if d.get('type') == 'fund':
        return 'E'
    return None


# ETF künyesi: kuruluş günü, ihraççı, marka, endeks sağlayıcısı, takip edilen endeks, 52 hafta yüksek/düşük, temettü sıklığı
ETX = ['launch_date', 'issuer', 'brand', 'index_provider', 'index_tracked', 'price_52_week_high', 'price_52_week_low', 'dividends_frequency']


def rnd(v):
    return round(v, 2) if isinstance(v, (int, float)) and v == v else None


def etf_card(rows):
    out = {}
    for _, d in rows:
        if d.get('type') != 'fund' or not d.get('name'):
            continue
        ld = d.get('launch_date')
        r = [int(ld) // 86400 if isinstance(ld, (int, float)) and ld > 0 else None,
             d.get('issuer'), d.get('brand'), d.get('index_provider'), d.get('index_tracked'),
             rnd(d.get('price_52_week_high')), rnd(d.get('price_52_week_low')), d.get('dividends_frequency')]
        r = [x if not isinstance(x, str) else x.strip()[:90] or None for x in r]
        if any(x is not None for x in r):
            out[d['name']] = r
    return out


def tv_us(out, now):
    cols = BASE + [f for _, f in PF] + [f for _, f in FUND] + [f for _, f in EFUND if f not in BASE] + ETX
    cols = list(dict.fromkeys(cols))
    rows = tv_scan('america', {'columns': cols, 'range': [0, 20000], 'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'},
                               'filter': [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr', 'fund']},
                                          {'left': 'exchange', 'operation': 'in_range', 'right': ['NASDAQ', 'NYSE', 'AMEX', 'CBOE']},
                                          {'left': 'is_primary', 'operation': 'equal', 'right': True}]})
    # birincil kaydı başka borsada olan şirketler (TSM, ASML, SAP…) ve ikinci pay sınıfları (GOOG, BRK.B); imtiyazlı paylar alınmaz
    try:
        have = {d.get('name') for _, d in rows}
        more = tv_scan('america', {'columns': cols, 'range': [0, 3000], 'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'},
                                   'filter': [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr']},
                                              {'left': 'exchange', 'operation': 'in_range', 'right': ['NASDAQ', 'NYSE', 'AMEX', 'CBOE']},
                                              {'left': 'is_primary', 'operation': 'equal', 'right': False}]})
        rows += [r for r in more if (r[1].get('type') == 'dr' or r[1].get('subtype') == 'common') and r[1].get('name') not in have]
    except Exception as e:  # noqa: BLE001
        print('TradingView ABD ek liste alınamadı:', e, file=sys.stderr)
    q, pf, av, fund = tv_table(rows, us_kind)
    print('TradingView ABD:', len(rows), 'satır,', len(q), 'fiyat,', len(fund['h']['a']), 'hisse göstergesi', file=sys.stderr)
    if len(q) < 3000:
        raise RuntimeError('az satır')
    (out / 'pf.json').write_text(json.dumps({'t': now, 'periods': [k for k, _ in PF], 'a': pf, 'av': av}, separators=(',', ':')))
    (out / 'fund.json').write_text(json.dumps(dict(fund, t=now), separators=(',', ':')))
    ex = etf_card(rows)
    if len(ex) > 500:
        (out / 'etfx.json').write_text(json.dumps({'t': now, 'cols': ['ld', 'iss', 'brand', 'iprov', 'idx', 'hi52', 'lo52', 'dfreq'], 'a': ex},
                                                  separators=(',', ':'), ensure_ascii=False))
    return q


def bist_kind(d):
    if d.get('type') in ('stock', 'dr'):
        return 'H'
    if d.get('type') == 'fund':
        return 'E' if d.get('subtype') == 'etf' else 'Y'
    if d.get('type') == 'index':
        return 'X'
    return None


# Analizler: BIST hisseleri için teknik görünüm (ayrı sorgu; gelmezse ana veri etkilenmez)
TA_COLS = [('rsi', 'RSI'), ('s20', 'SMA20'), ('s50', 'SMA50'), ('s200', 'SMA200'), ('ta', 'Recommend.All'), ('ma', 'Recommend.MA'), ('osc', 'Recommend.Other'),
           ('h52', 'price_52_week_high'), ('l52', 'price_52_week_low'), ('mm', 'MACD.macd'), ('ms', 'MACD.signal'), ('adx', 'ADX')]


def bist_ta(out, now):
    try:
        rows = tv_scan('turkey', {'columns': ['name', 'type'] + [f for _, f in TA_COLS], 'range': [0, 3000],
                                  'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'},
                                  'filter': [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr']}]})
    except Exception as e:  # noqa: BLE001
        print('BIST teknik görünüm alınamadı:', e, file=sys.stderr)
        return
    a = {}
    for _, d in rows:
        if d.get('name'):
            r = [g4(d.get(c)) for _, c in TA_COLS]
            if any(x is not None for x in r):
                a[d['name']] = r
    print('BIST teknik görünüm:', len(a), 'hisse', file=sys.stderr)
    if len(a) > 200:
        (out / 'bist_ta.json').write_text(json.dumps({'t': now, 'cols': [k for k, _ in TA_COLS], 'a': a}, separators=(',', ':')))


def tv_bist(out, now):
    cols = BASE + [f for _, f in PF] + [f for _, f in FUND] + [f for _, f in EFUND if f not in BASE] + ['high', 'low', 'open']
    cols = list(dict.fromkeys(cols))
    rows = tv_scan('turkey', {'columns': cols, 'range': [0, 3000], 'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'},
                              'filter': [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr', 'fund']}]})
    try:
        rows += tv_scan('turkey', {'columns': cols, 'symbols': {'tickers': ['BIST:' + x for x in BIST_IDX]}})
    except Exception as e:  # noqa: BLE001
        print('BIST endeksleri alınamadı:', e, file=sys.stderr)
    q, pf, av, fund = tv_table(rows, bist_kind)
    hl = {d['name']: [round(d['high'], 4), round(d['low'], 4)] for _, d in rows
          if d.get('name') in q and isinstance(d.get('high'), (int, float)) and isinstance(d.get('low'), (int, float))}
    # açılış seansında oluşan fiyat (açılış eşleşmesi)
    op = {d['name']: round(d['open'], 4) for _, d in rows if d.get('name') in q and isinstance(d.get('open'), (int, float)) and d['open'] > 0}
    fx, wx = {}, {}
    for market, tick in (('forex', FX_TICK), ('cfd', CFD_TICK), ('america', US_IDX)):
        try:
            for _, d in tv_scan(market, {'columns': ['name', 'close', 'change'] + [f for _, f in PF] + ['change_abs', 'high', 'low'], 'symbols': {'tickers': tick}}):
                if d.get('close'):
                    fx[d['name']] = [round(d['close'], 4), round(d.get('change') or 0, 2)] + [None if d.get(f) is None else round(d[f], 2) for _, f in PF]
                    wx[d['name']] = wx_row(d)
        except Exception as e:  # noqa: BLE001
            print(market, 'alınamadı:', e, file=sys.stderr)
    # piyasa tablosu: dünya endeksleri, ek emtia/döviz/tahvil (alınamayan sembol tabloda görünmez)
    for market, tick in WORLD:
        got = set()
        try:
            for sym, d in tv_scan(market, {'columns': WX_COLS, 'symbols': {'tickers': tick}}):
                if d.get('close'):
                    wx[d['name']] = wx_row(d)
                    got.add(sym)
        except Exception as e:  # noqa: BLE001
            print('tablo', market, 'alınamadı:', e, file=sys.stderr)
        miss = [t for t in tick if t not in got]
        by = {}
        if market == 'global':
            for t in miss:
                by.setdefault(WORLD_MKT.get(t.split(':')[0], 'global'), []).append(t)
        if by:
            for mk, tt in by.items():
                if mk == 'global':
                    continue
                try:
                    for _, d in tv_scan(mk, {'columns': WX_COLS, 'symbols': {'tickers': tt}}):
                        if d.get('close'):
                            wx[d['name']] = wx_row(d)
                except Exception as e:  # noqa: BLE001
                    print('tablo', mk, 'alınamadı:', e, file=sys.stderr)
    # Türkiye gösterge tahvil faizleri (2 ve 10 yıllık): tarayıcının tahvil pazarı, olmazsa cfd
    for mk in ('bond', 'cfd'):
        need = [t for t in ('TVC:TR02Y', 'TVC:TR05Y', 'TVC:TR10Y') if t.split(':')[1] not in wx]
        if not need:
            break
        try:
            for _, d in tv_scan(mk, {'columns': WX_COLS, 'symbols': {'tickers': need}}):
                if d.get('close'):
                    wx[d['name']] = wx_row(d)
        except Exception as e:  # noqa: BLE001
            print('TR faiz', mk, 'alınamadı:', e, file=sys.stderr)
    print('TR faiz:', [k for k in ('TR02Y', 'TR05Y', 'TR10Y') if k in wx], file=sys.stderr)
    us_yields(wx)
    print('piyasa tablosu:', len(wx), 'sembol', file=sys.stderr)
    # gram altın / gümüş gelmezse: ons fiyatı × dolar/TL ÷ 31,1035 (getiriler de iki getirinin bileşimi)
    for g, oz in (('XAUTRYG', 'GOLD'), ('XAGTRYG', 'SILVER')):
        if g not in fx and oz in fx and 'USDTRY' in fx:
            a, u = fx[oz], fx['USDTRY']
            fx[g] = [round(a[0] * u[0] / 31.1035, 2)] + [None if x is None or y is None else round(((1 + x / 100) * (1 + y / 100) - 1) * 100, 2)
                                                          for x, y in zip(a[1:], u[1:])]
    print('döviz ve emtia:', len(fx), file=sys.stderr)
    n = {}
    for _, d in rows:
        s = d.get('name')
        if s in q:
            n[s] = [d.get('description') or s, d.get('sector') or '', d.get('logoid') or '', bist_kind(d)]
            if n[s][3] == 'X':
                n[s][2] = ''
    print('TradingView BIST:', len(q), 'sembol', file=sys.stderr)
    if len(q) < 200:
        raise RuntimeError('az BIST satırı')
    # 7 günlük trend için günlük kapanışları biriktir (İstanbul tarihi)
    hp = out / 'bist_hist.json'
    h = json.loads(hp.read_text()) if hp.exists() else {'dates': [], 'c': {}}
    ist = dt.datetime.now(dt.timezone(dt.timedelta(hours=3)))
    if ist.weekday() < 5 and ist.hour >= 10:
        d = ist.date().isoformat()
        if d not in h['dates']:
            h['dates'].append(d)
            for s in h['c']:
                h['c'][s].append(None)
        i = h['dates'].index(d)
        for s, v in q.items():
            arr = h['c'].setdefault(s, [None] * len(h['dates']))
            arr += [None] * (len(h['dates']) - len(arr))
            arr[i] = v[0]
        while len(h['dates']) > 12:
            h['dates'].pop(0)
            for s in h['c']:
                h['c'][s].pop(0)
        h['c'] = {s: a for s, a in h['c'].items() if any(x is not None for x in a)}
        hp.write_text(json.dumps(h, separators=(',', ':')))
    sp = {s: [x for x in a if x is not None][-8:] for s, a in h['c'].items()}
    sp = {s: a for s, a in sp.items() if len(a) >= 2}
    tl = {d['name']: round(d['Value.Traded'] / 1e6, 2) for _, d in rows if d.get('name') in q and d.get('Value.Traded')}
    # endeks üyeliği ve halka açık pay sayısı: "endekse katkı" hesabı için (halka açık piyasa değeri ağırlığı, tahmini)
    ix = {}
    try:
        for _, d in tv_scan('turkey', {'columns': ['name', 'indexes', 'float_shares_outstanding'], 'range': [0, 3000],
                                       'filter': [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr']}]}):
            fs = d.get('float_shares_outstanding')
            if d.get('name') not in q or not isinstance(fs, (int, float)) or fs <= 0:
                continue
            for e in d.get('indexes') or []:
                k = (e.get('proname') or '').replace('BIST:', '') if isinstance(e, dict) else ''
                if k in ('XU100', 'XU030', 'XU050'):
                    ix.setdefault(k, {})[d['name']] = round(fs / 1e6, 3)
        print('endeks üyeliği:', {k: len(v) for k, v in ix.items()}, file=sys.stderr)
    except Exception as e:  # noqa: BLE001
        print('endeks üyeliği alınamadı:', e, file=sys.stderr)
    (out / 'bist.json').write_text(json.dumps({'t': now, 'src': 'TradingView', 'q': q, 'n': n, 'tv': tl, 'periods': [k for k, _ in PF],
                                               'pf': pf, 'av': av, 'sp': sp, 'fx': fx, 'wx': wx, 'hl': hl, 'op': op, 'ix': ix}, separators=(',', ':')))
    (out / 'bist_fund.json').write_text(json.dumps(dict(fund, t=now), separators=(',', ':')))


# ---------------- Borsa İstanbul: 5 yıllık günlük kapanış geçmişi (İş Yatırım) ----------------
IY_HIST = 'https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website/Common/ChartData.aspx/IndexHistoricalAll'
IY_HDR = {'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest',
          'Referer': 'https://www.isyatirim.com.tr/tr-tr/analiz/hisse/Sayfalar/default.aspx'}
BH_EXTRA = ['USDTRY', 'EURTRY', 'XAUTRY']
YH_FX = {'USDTRY': 'TRY=X', 'EURTRY': 'EURTRY=X'}


def extra_ohlc(sym):
    """Döviz ve altın için günlük mum verisi. Ons altın (TL) = ons altın ($) × dolar/TL; aynı günün değerleri çarpılır,
    sonra İş Yatırım kapanışına ölçeklenir (fitiller yaklaşık, gövdeler kapanışla tutarlı)."""
    if sym in YH_FX:
        return yahoo_ohlc(YH_FX[sym], raw=True)
    if sym == 'XAUTRY':
        g, u = yahoo_ohlc('GC=F', raw=True), yahoo_ohlc('TRY=X', raw=True)
        if not g or not u:
            return None
        return {t: (g[t][0] * u[t][0], g[t][1] * u[t][1], g[t][2] * u[t][2], g[t][3] * u[t][3], 0) for t in g if t in u}
    return None


def iy_history(sym, years=5):
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=3)))
    q = urllib.parse.urlencode({'period': 1440, 'from': (now - dt.timedelta(days=365 * years + 10)).strftime('%Y%m%d000000'),
                                'to': now.strftime('%Y%m%d235959'), 'endeks': sym})
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{IY_HIST}?{q}', headers=IY_HDR), timeout=30) as r:
                raw = r.read()
            if not raw.strip():
                return None
            rows = json.loads(raw).get('data') or []
            out = {}
            for ms, c in rows:
                if c:
                    out[int((ms + 3 * 3600e3) // 86400e3)] = float(f'{c:.6g}')   # İstanbul tarihi (1970'ten beri gün)
            return sorted(out.items())
        except (urllib.error.URLError, TimeoutError, ValueError):
            if i < 2:
                time.sleep(3 * (i + 1))
                continue
            raise


YH_CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/'
YH_STATE = {'off': 0}


def yahoo_ohlc(sym, raw=False):
    """Yahoo Finance'ten tüm geçmiş günlük açılış / en yüksek / en düşük / kapanış: {gün: (o, h, l, c)}.
    Yahoo sürekli reddederse (çok sayıda 429) geri kalan semboller için denemeyi bırakır."""
    if YH_STATE['off'] >= 12:
        return None
    url = YH_CHART + urllib.parse.quote(sym if raw else sym + '.IS') + '?period1=0&period2=' + str(int(time.time())) + '&interval=1d&includePrePost=false'
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=30) as r:  # tam tarayıcı kimliğine 429 veriyor
                j = json.loads(r.read())
            res = (j.get('chart') or {}).get('result') or []
            if not res:
                return None
            ts = res[0].get('timestamp') or []
            q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
            out = {}
            for k, t in enumerate(ts):
                o, h, l, c = (q.get(f) [k] if q.get(f) else None for f in ('open', 'high', 'low', 'close'))
                if None in (o, h, l, c) or c <= 0:
                    continue
                vol = q.get('volume')
                out[int((t + 3 * 3600) // 86400)] = (o, h, l, c, (vol[k] if vol else None) or 0)
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                YH_STATE['off'] += 1
            if i < 2:
                time.sleep(4 * (i + 1))
                continue
            return None
        except (urllib.error.URLError, TimeoutError, ValueError):
            if i < 2:
                time.sleep(3 * (i + 1))
                continue
            return None


def own_closes(out, sym, old):
    """İş Yatırım'da geçmişi olmayan semboller (çoğu borsa yatırım fonu): Yahoo'da en az 60 gün varsa ve son fiyatı bizim
    kapanışımızla uyuşuyorsa o; değilse kendi biriktirdiğimiz günlük kapanışlar. {gün: kapanış}, Yahoo mumları ya da None."""
    h, mine = old, {}
    arr = h['c'].get(sym) or []
    for i, d in enumerate(h['dates']):
        if i < len(arr) and arr[i]:
            moved = i == 0 or sum(1 for a in h['c'].values() if i < len(a) and a[i] and a[i] != a[i - 1]) > len(h['c']) * 0.2
            if moved:   # tatilde fiyatlar önceki günün aynısıdır: kayıt sayılmaz
                mine[(dt.date.fromisoformat(d) - dt.date(1970, 1, 1)).days] = arr[i]
    y = yahoo_ohlc(sym)
    common = sorted(set(y or {}) & set(mine))
    if y and len(y) >= 60 and common and all(abs(y[t][3] / mine[t] - 1) < 0.03 for t in common[:-1] or common):
        return {**{t: v[3] for t, v in y.items()}, **mine}, y
    try:
        j = json.loads((out / 'bh' / f'{sym}.json').read_text())
        t, prev = j['d0'], {j['d0']: j['c'][0]}
        for x, c in zip(j['dd'], j['c'][1:]):
            t += x
            prev[t] = c
    except Exception:  # noqa: BLE001
        prev = {}
    both = set(prev) & set(mine)
    if both and abs(prev[max(both)] / mine[max(both)] - 1) > 0.03:   # bölünme: eski fiyatlar yeni birime çekilir
        k = mine[max(both)] / prev[max(both)]
        prev = {t: c * k for t, c in prev.items()}
    return {**prev, **mine}, None


def bist_history(out):
    """Her BIST hissesi ve endeksi için bh/SEMBOL.json: {d0: ilk gün, dd: gün farkları, c: kapanışlar}."""
    try:
        syms = [s for s, n in json.loads((out / 'bist.json').read_text())['n'].items() if n[3] in ('H', 'X', 'E', 'Y')]
    except Exception as e:  # noqa: BLE001
        print('bist.json yok, geçmiş alınamadı:', e, file=sys.stderr)
        return
    d = out / 'bh'
    d.mkdir(exist_ok=True)
    ok = empty = fail = 0

    g6 = lambda v: float(f'{v:.6g}')
    stats = {'mum': 0, 'kendi': 0}
    try:
        closes = json.loads((out / 'bist_hist.json').read_text())
    except Exception:  # noqa: BLE001
        closes = {'dates': [], 'c': {}}

    def one(sym):
        try:
            rows = iy_history(sym, 40)   # tüm geçmiş
        except Exception:  # noqa: BLE001
            rows = None
        if not rows or len(rows) < 2:
            rows = iy_history(sym)  # uzun aralık reddedilirse son 5 yıl
        own = (not rows or len(rows) < 2) and sym not in BH_EXTRA
        if own:
            cl, y = own_closes(out, sym, closes)
            rows = sorted((t, float(f'{c:.6g}')) for t, c in cl.items())
            stats['kendi'] += len(rows) >= 2
        if not rows or len(rows) < 2:
            return sym, None
        if not own:
            y = yahoo_ohlc(sym) if sym not in BH_EXTRA else extra_ohlc(sym)
        if y:
            # İş Yatırım son ~5 yılı verir; daha eski günler Yahoo'dan, ilk ortak günde aynı fiyata ölçeklenerek eklenir
            d_first = rows[0][0]
            common = [t for t, _ in rows[:30] if t in y and y[t][3] > 0]
            older = sorted(t for t in y if t < d_first)
            if common and older:
                k0 = dict(rows)[common[0]] / y[common[0]][3]
                rows = [(t, g6(y[t][3] * k0)) for t in older] + list(rows)
        days = [r[0] for r in rows]
        data = {'d0': days[0], 'dd': [b - a for a, b in zip(days, days[1:])], 'c': [r[1] for r in rows]}
        if True:
            if y:
                # mumlar İş Yatırım kapanışına göre ölçeklenir (bölünme/bedelsiz farkları tutarlı olsun)
                o_, h_, l_, v_, hit = [], [], [], [], 0
                for t, c in rows:
                    v = y.get(t)
                    if v and v[3] > 0:
                        k = c / v[3]
                        o, h, l = v[0] * k, v[1] * k, v[2] * k
                        o_.append(g6(o)); h_.append(g6(max(h, o, c))); l_.append(g6(min(l, o, c))); v_.append(int(v[4] / k) if k > 0 else 0); hit += 1
                    else:
                        o_.append(c); h_.append(c); l_.append(c); v_.append(0)
                y0 = min(y)
                if hit >= sum(1 for t, _ in rows if t >= y0) * 0.6:
                    data.update(o=o_, h=h_, l=l_)
                    if any(v_):
                        data['v'] = v_
                    stats['mum'] += 1
        return sym, data

    with cf.ThreadPoolExecutor(4) as ex:
        for f in cf.as_completed([ex.submit(one, s) for s in syms + BH_EXTRA]):
            try:
                sym, data = f.result()
            except Exception as e:  # noqa: BLE001
                fail += 1
                if fail <= 5:
                    print('BIST geçmiş hatası:', e, file=sys.stderr)
                continue
            if data is None:
                empty += 1
                continue
            (d / f'{sym}.json').write_text(json.dumps(data, separators=(',', ':')))
            ok += 1
    print(f'BIST geçmişi: {ok} sembol ({stats["mum"]} mum verili, {stats["kendi"]} kendi kapanışlarımızdan), {empty} boş, {fail} hata', file=sys.stderr)


GI_FX = {'USDTRY': 'TRY=X', 'EURTRY': 'EURTRY=X'}


def yahoo_intra(ysym):
    """Yahoo'dan son 60 günün 15 dakikalık mumları: [(unix saniye, o, h, l, c, hacim)]."""
    if YH_STATE['off'] >= 12:
        return None
    url = YH_CHART + urllib.parse.quote(ysym) + '?range=60d&interval=15m&includePrePost=false'
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=30) as r:
                j = json.loads(r.read())
            res = (j.get('chart') or {}).get('result') or []
            if not res:
                return None
            ts = res[0].get('timestamp') or []
            q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
            col = {f: q.get(f) or [] for f in ('open', 'high', 'low', 'close', 'volume')}
            out = []
            for k, t in enumerate(ts):
                try:
                    o, h, l, c = (col[f][k] for f in ('open', 'high', 'low', 'close'))
                except IndexError:
                    continue
                if None in (o, h, l, c) or c <= 0:
                    continue
                v = col['volume'][k] if k < len(col['volume']) else 0
                out.append((int(t) // 900 * 900, o, max(h, o, c), min(l, o, c), c, int(v or 0)))
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                YH_STATE['off'] += 1
            if i < 2:
                time.sleep(4 * (i + 1))
                continue
            return None
        except (urllib.error.URLError, TimeoutError, ValueError):
            if i < 2:
                time.sleep(3 * (i + 1))
                continue
            return None


def bist_intraday(src, out, max_age=25 * 60):
    """Gün içi grafik için her BIST hissesi, endeksi, borsa fonu ve dolar/euro için gi/SEMBOL.json:
    {i: 15, t0: ilk mumun unix saniyesi, dt: mumlar arası 15 dakikalık adım sayısı, o, h, l, c, v}.
    max_age: son toplamadan bu yana geçen süre bundan azsa hiçbir şey yapmaz (10 dakikalık işlerde yarım saatte bir)."""
    ok_f = out / '_ok.json'
    now = int(time.time())
    try:
        if now - json.loads(ok_f.read_text())['t'] < max_age:
            print('gün içi veri yeni, atlandı', file=sys.stderr)
            return False
    except Exception:  # noqa: BLE001
        pass
    try:
        syms = [s for s, n in json.loads((src / 'bist.json').read_text())['n'].items() if n[3] in ('H', 'X', 'E')]
    except Exception as e:  # noqa: BLE001
        print('bist.json yok, gün içi veri alınamadı:', e, file=sys.stderr)
        return False
    out.mkdir(parents=True, exist_ok=True)
    g6 = lambda v: float(f'{v:.6g}')
    jobs = [(s, s + '.IS') for s in syms] + list(GI_FX.items())
    ok = empty = 0

    def one(job):
        s, ys = job
        rows = yahoo_intra(ys)
        if not rows or len(rows) < 2:
            return s, None
        seen = {}
        for r in rows:  # aynı 15 dakikaya düşen son kayıt geçerli
            seen[r[0]] = r
        rows = [seen[t] for t in sorted(seen)][-2200:]
        t0 = rows[0][0]
        return s, {'i': 15, 't0': t0, 'dt': [(b[0] - a[0]) // 900 for a, b in zip(rows, rows[1:])],
                   'o': [g6(r[1]) for r in rows], 'h': [g6(r[2]) for r in rows], 'l': [g6(r[3]) for r in rows],
                   'c': [g6(r[4]) for r in rows], 'v': [r[5] for r in rows]}

    with cf.ThreadPoolExecutor(4) as ex:
        for f in cf.as_completed([ex.submit(one, j) for j in jobs]):
            try:
                s, data = f.result()
            except Exception as e:  # noqa: BLE001
                print('gün içi veri hatası:', e, file=sys.stderr)
                continue
            if data is None:
                empty += 1
                continue
            (out / f'{s}.json').write_text(json.dumps(data, separators=(',', ':')))
            ok += 1
    print(f'gün içi (15 dk) veri: {ok} sembol, {empty} boş, Yahoo reddi {YH_STATE["off"]}', file=sys.stderr)
    if ok:
        ok_f.write_text(json.dumps({'t': now, 'n': ok, 'i': 15}))
    return ok > 0


def yeni_arz(out, now):
    """Yeni halka arzlar: BIST'te 5 yıllık geçmişi sonradan başlayan hisseler (ilk işlem günü), ABD'de halka arz tarihi (varsa)."""
    res = {'t': now, 'b': {}, 'u': {}}
    d = out / 'bh'
    if d.is_dir():
        rows = {}
        for p in d.glob('*.json'):
            try:
                j = json.loads(p.read_text())
            except Exception:  # noqa: BLE001
                continue
            if j.get('c'):
                o = j.get('o') or j['c']
                rows[p.stem] = [int(j['d0']), rnd(o[0]), rnd(j['c'][0])]
        if rows:
            start = min(r[0] for r in rows.values())  # geçmişin başladığı gün
            res['b'] = {s: r for s, r in rows.items() if r[0] > start + 30}
    try:  # ABD: TradingView halka arz alanları (yoksa atlanır)
        since = int(time.time()) - 400 * 86400
        for _, x in tv_scan('america', {'columns': ['name', 'type', 'ipo_offer_date', 'ipo_offer_price_usd'], 'range': [0, 2000],
                                        'filter': [{'left': 'ipo_offer_date', 'operation': 'greater', 'right': since},
                                                   {'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr']}]}):
            t = x.get('ipo_offer_date')
            if x.get('name') and isinstance(t, (int, float)) and t > since:
                res['u'][x['name']] = [int(t) // 86400, rnd(x.get('ipo_offer_price_usd'))]
    except Exception as e:  # noqa: BLE001
        print('ABD halka arz verisi alınamadı:', e, file=sys.stderr)
    print('yeni halka arz:', len(res['b']), 'BIST,', len(res['u']), 'ABD', file=sys.stderr)
    if res['b'] or res['u']:
        (out / 'yeni.json').write_text(json.dumps(res, separators=(',', ':')))


SIG_E = [5, 8, 9, 10, 13, 20, 21, 26, 30, 34, 50, 55, 89, 100, 144, 200]
SIG_S = [5, 10, 20, 30, 50, 100, 150, 200]


def bist_sig(out, now):
    """Hisse tarayıcı için BIST teknik sinyalleri (günlük kapanışlardan, bugünkü anlık fiyat eklenerek):
    fiyatın her EMA/SMA'ya uzaklığı (%), üst üste artı/eksi kapanış günleri, üst üste artı kapanan haftalar,
    5 günlük getiri ve ortalama kesişimlerinden bu yana geçen gün (+ yukarı, − aşağı kesişim)."""
    d = out / 'bh'
    try:
        b = json.loads((out / 'bist.json').read_text())
        q, kinds = b.get('q') or {}, {k: v[3] for k, v in (b.get('n') or {}).items()}
    except Exception as e:  # noqa: BLE001
        print('bist.json yok, sinyal hesaplanamadı:', e, file=sys.stderr)
        return
    if not d.is_dir():
        return
    today = int((time.time() + 3 * 3600) // 86400)

    def ema(c, n):
        k, v, out_ = 2 / (n + 1), None, []
        for i, x in enumerate(c):
            if i + 1 < n:
                out_.append(None)
                continue
            v = sum(c[:n]) / n if v is None else v + k * (x - v)
            out_.append(v)
        return out_

    def sma(c, n):
        out_, s_ = [], 0.0
        for i, x in enumerate(c):
            s_ += x
            if i >= n:
                s_ -= c[i - n]
            out_.append(s_ / n if i + 1 >= n else None)
        return out_

    def cross(a, b_, look=30):
        """a ile b'nin son kesişiminden bu yana geçen gün: + yukarı, − aşağı; yoksa None."""
        L = len(a)
        for j in range(L - 1, max(L - 1 - look, 0), -1):
            if None in (a[j], b_[j], a[j - 1], b_[j - 1]):
                return None
            if (a[j] > b_[j]) != (a[j - 1] > b_[j - 1]):
                g = L - 1 - j
                return g if a[j] > b_[j] else -g - 0.5  # −0,5: aynı gün aşağı kesişimi 0'dan ayırır
        return None

    res = {}
    for p in d.glob('*.json'):
        sym = p.stem
        if kinds.get(sym) != 'H':
            continue
        try:
            j = json.loads(p.read_text())
            c, days = list(j['c']), [j['d0']]
            for x in j['dd']:
                days.append(days[-1] + x)
        except Exception:  # noqa: BLE001
            continue
        px = (q.get(sym) or [None])[0]
        if isinstance(px, (int, float)) and px > 0 and days[-1] < today and abs(px / c[-1] - 1) > 1e-9:
            c.append(px)
            days.append(today)
        if len(c) < 30:
            continue
        last = c[-1]
        dist = lambda m: None if m is None or m <= 0 else round((last / m - 1) * 100, 2)
        E = {n: ema(c, n) for n in SIG_E}
        S = {n: sma(c, n) for n in SIG_S}
        up = dn = 0
        for i in range(len(c) - 1, 0, -1):
            if c[i] > c[i - 1] and not dn:
                up += 1
            elif c[i] < c[i - 1] and not up:
                dn += 1
            else:
                break
        wk, wcl = 0, {}
        for dd_, x in zip(days, c):
            wcl[(dd_ + 3) // 7] = x  # haftanın son kapanışı (pazartesi başlangıçlı hafta)
        ws = [wcl[k] for k in sorted(wcl)]
        wdn = 0
        for i in range(len(ws) - 1, 0, -1):
            if ws[i] > ws[i - 1] and not wdn:
                wk += 1
            elif ws[i] < ws[i - 1] and not wk:
                wdn += 1
            else:
                break
        r5 = round((last / c[-6] - 1) * 100, 2) if len(c) > 6 and c[-6] else None
        xu = xd = 0  # bugün fiyatın yukarı / aşağı kestiği ortalamalar (bit maskesi, SIG_E + SIG_S sırası)
        for b_i, m in enumerate([E[n] for n in SIG_E] + [S[n] for n in SIG_S]):
            if m[-1] is None or m[-2] is None:
                continue
            if c[-1] > m[-1] and c[-2] <= m[-2]:
                xu |= 1 << b_i
            elif c[-1] < m[-1] and c[-2] >= m[-2]:
                xd |= 1 << b_i
        e12, e26 = ema(c, 12), ema(c, 26)
        mac = [None if x is None or y is None else x - y for x, y in zip(e12, e26)]
        sg, kk, v_ = [], 2 / 10, None
        for x in mac:  # MACD'nin 9 günlük üssel ortalaması (sinyal çizgisi)
            if x is not None:
                v_ = x if v_ is None else v_ + kk * (x - v_)
            sg.append(None if x is None else v_)
        xm = cross(mac, sg) if len(c) > 40 else None
        m0 = None if mac[-1] is None else (1 if mac[-1] > 0 else -1)
        res[sym] = ([dist(E[n][-1]) for n in SIG_E] + [dist(S[n][-1]) for n in SIG_S] +
                    [up, dn, wk, wdn, r5, cross(E[5], E[13]), cross(E[9], E[21]), cross(E[20], E[50]), cross(S[50], S[200]), xu, xd, days[-1], xm, m0])
    cols = [f'e{n}' for n in SIG_E] + [f's{n}' for n in SIG_S] + ['upd', 'dnd', 'wup', 'wdn', 'r5', 'x5_13', 'x9_21', 'x20_50', 'x50_200', 'xu', 'xd', 'gun', 'xmacd', 'm0']
    print('BIST sinyalleri:', len(res), 'hisse', file=sys.stderr)
    if len(res) > 100:
        (out / 'bist_sig.json').write_text(json.dumps({'t': now, 'cols': cols, 'a': res}, separators=(',', ':')))


def eco_cal(out, now):
    """Ekonomik takvim: bu hafta ve gelecek hafta (TradingView takvimi). Saatte bir yenilenir; gelmezse eski dosya kalır."""
    f = out / 'takvim.json'
    try:
        old = json.loads(f.read_text())
        age = time.time() - dt.datetime.strptime(old['t'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc).timestamp()
        if age < 55 * 60:
            return
    except Exception:  # noqa: BLE001
        pass
    today = dt.datetime.now(dt.timezone.utc).date()
    mon = today - dt.timedelta(days=today.weekday())
    frm, to = mon - dt.timedelta(days=1), mon + dt.timedelta(days=21)
    q = urllib.parse.urlencode({'from': frm.isoformat() + 'T00:00:00.000Z', 'to': to.isoformat() + 'T00:00:00.000Z',
                                'countries': 'US,TR,EU,DE,GB,CN,JP', 'minImportance': '-1'})
    hdr = {'User-Agent': UA, 'Accept': 'application/json', 'Origin': 'https://www.tradingview.com', 'Referer': 'https://www.tradingview.com/'}
    try:
        with urllib.request.urlopen(urllib.request.Request('https://economic-calendar.tradingview.com/events?' + q, headers=hdr), timeout=60) as r:
            j = json.loads(r.read())
    except Exception as e:  # noqa: BLE001
        print('ekonomik takvim alınamadı:', e, file=sys.stderr)
        return
    ev = []
    for x in j.get('result') or []:
        try:
            t = int(dt.datetime.strptime(x['date'][:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=dt.timezone.utc).timestamp())
        except Exception:  # noqa: BLE001
            continue
        num = lambda v: v if isinstance(v, (int, float)) else None
        ev.append([t, x.get('country') or '', x.get('title') or x.get('indicator') or '', x.get('importance', -1),
                   num(x.get('actual')), num(x.get('forecast')), num(x.get('previous')),
                   x.get('unit') or '', x.get('scale') or '', x.get('period') or '', x.get('category') or ''])
    ev.sort(key=lambda e: e[0])
    print('ekonomik takvim:', len(ev), 'olay', file=sys.stderr)
    if ev:
        f.write_text(json.dumps({'t': now, 'w0': (mon - dt.date(1970, 1, 1)).days,
                                 'cols': ['t', 'ulke', 'baslik', 'onem', 'gercek', 'beklenti', 'onceki', 'birim', 'olcek', 'donem', 'kategori'],
                                 'e': ev}, ensure_ascii=False, separators=(',', ':')))


def ext_scan(out, now):
    """Tarayıcının ek sütunları (data/scr_fields.json kataloğu): her alan ayrı dosya, x/{us|bist}/{anahtar}.json = {sembol: değer}.
    Saatte bir yenilenir; TradingView'in tanımadığı alanlar atlanır, _ok.json gelen alanları ve dolu satır sayısını tutar."""
    okf = out / 'x' / '_ok.json'
    try:
        old = json.loads(okf.read_text())
        age = time.time() - dt.datetime.strptime(old['t'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc).timestamp()
        if age < 55 * 60:
            return
    except Exception:  # noqa: BLE001
        old = {}
    cat = json.loads((Path(__file__).resolve().parent.parent / 'data' / 'scr_fields.json').read_text(encoding='utf-8'))
    ok = {'t': now}
    for mk, market in (('us', 'america'), ('bist', 'turkey')):
        flt = [{'left': 'type', 'operation': 'in_range', 'right': ['stock', 'dr']}]
        if mk == 'us':
            flt.append({'left': 'exchange', 'operation': 'in_range', 'right': ['NASDAQ', 'NYSE', 'AMEX', 'CBOE']})
        vals, got = {}, {}
        for i in range(0, len(cat), 50):
            part = cat[i:i + 50]
            cols = ['name'] + [c[1] for c in part]
            try:
                rows = tv_scan(market, {'columns': cols, 'range': [0, 9000], 'filter': flt,
                                        'sort': {'sortBy': 'market_cap_basic', 'sortOrder': 'desc'}}, tries=len(cols) + 6)
            except Exception as e:  # noqa: BLE001
                print(f'ek sütunlar ({mk}) alınamadı:', e, file=sys.stderr)
                continue
            for key, tvf, _g, _l, fm in part:
                d = {}
                for _, x in rows:
                    s, v = x.get('name'), x.get(tvf)
                    if not s or v is None:
                        continue
                    if isinstance(v, str):
                        if fm == 'txt' and v.strip():
                            d[s] = v.strip()[:60]
                        continue
                    if not isinstance(v, (int, float)) or isinstance(v, bool) or v != v or v in (float('inf'), float('-inf')):
                        continue
                    if fm == 'dt':
                        if v > 0:
                            d[s] = int(v)
                    elif fm == 'px':
                        d[s] = float(f'{v:.6g}')
                    else:
                        d[s] = g4(v)
                if d:
                    vals[key], got[key] = d, len(d)
        if not got:
            if mk in old:
                ok[mk] = old[mk]
            continue
        dd = out / 'x' / mk
        dd.mkdir(parents=True, exist_ok=True)
        for key, d in vals.items():
            (dd / f'{key}.json').write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
        ok[mk] = got
        print(f'ek sütunlar ({mk}):', len(got), 'alan', file=sys.stderr)
    if len(ok) > 1:
        okf.parent.mkdir(parents=True, exist_ok=True)
        okf.write_text(json.dumps(ok, separators=(',', ':')))


def live(out):
    now = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    try:
        tv_bist(out, now)
    except Exception as e:  # noqa: BLE001
        print('BIST verisi alınamadı:', e, file=sys.stderr)
    bist_ta(out, now)
    yeni_arz(out, now)
    eco_cal(out, now)
    try:
        bist_sig(out, now)
    except Exception as e:  # noqa: BLE001
        print('BIST sinyalleri hesaplanamadı:', e, file=sys.stderr)
    try:
        ext_scan(out, now)
    except Exception as e:  # noqa: BLE001
        print('ek sütunlar hesaplanamadı:', e, file=sys.stderr)
    src, e1y = 'TradingView', {}
    try:
        q = tv_us(out, now)
    except Exception as e:  # noqa: BLE001
        print('TradingView ABD alınamadı, Nasdaq kullanılıyor:', e, file=sys.stderr)
        q, e1y = screener()
        src = 'Nasdaq'
    print('anlık fiyat:', len(q), 'sembol', file=sys.stderr)
    if len(q) < 3000:
        sys.exit('yeterli fiyat alınamadı')
    idx = {k: v for k in ('NDX', 'COMP', 'RUT') if (v := index_quote(k))}
    data = {'t': now, 'src': src, 'q': q, 'e1y': e1y, 'idx': idx}
    (out / 'live.json').write_text(json.dumps(data, separators=(',', ':')))
    return q


# ---------------- geçmiş ----------------
class Hist:
    """Ortak tarih ekseni üzerinde günlük kapanışlar; hisseler için son 30 günün hacmi."""

    def __init__(self, f):
        self.f = f
        d = json.loads(gzip.decompress(f.read_bytes())) if f.exists() else {}
        self.dates = d.get('dates', [])
        self.c = d.get('c', {})
        self.v = d.get('v', {})        # sembol -> [[tarih, hacim], ...]
        self.pos = {x: i for i, x in enumerate(self.dates)}

    def _add_date(self, date):
        i = bisect.bisect_left(self.dates, date)
        self.dates.insert(i, date)
        for arr in self.c.values():
            if i <= len(arr):
                arr.insert(i, None)
        self.pos = {x: k for k, x in enumerate(self.dates)}

    def set(self, sym, date, close):
        if date not in self.pos:
            self._add_date(date)
        i = self.pos[date]
        arr = self.c.setdefault(sym, [])
        if len(arr) < len(self.dates):
            arr.extend([None] * (len(self.dates) - len(arr)))
        arr[i] = close

    def add_vol(self, sym, date, vol):
        lst = [x for x in self.v.get(sym, []) if x[0] != date] + [[date, vol]]
        self.v[sym] = sorted(lst)[-30:]

    def filled(self, sym):
        return sum(1 for x in self.c.get(sym, []) if x is not None)

    def save(self):
        cut = (dt.date.today() - dt.timedelta(days=KEEP_DAYS)).isoformat()
        k = bisect.bisect_left(self.dates, cut)
        if k:
            self.dates = self.dates[k:]
            for s in self.c:
                self.c[s] = self.c[s][k:]
        n = len(self.dates)
        for s in self.c:
            self.c[s] = (self.c[s] + [None] * n)[:n]
        self.f.write_bytes(gzip.compress(json.dumps({'dates': self.dates, 'c': self.c, 'v': self.v}, separators=(',', ':')).encode(), 6))


def nasdaq_history(sym, etf, start):
    url = (NQ + f'quote/{urllib.parse.quote(sym.replace(".", "/"))}/historical?assetclass={"etf" if etf else "stocks"}'
           f'&fromdate={start}&todate={dt.date.today().isoformat()}&limit=9999')
    j = json.loads(get(url, tries=2))
    rows = (((j.get('data') or {}).get('tradesTable') or {}).get('rows')) or []
    out = []
    for r in rows:
        m, d, y = r['date'].split('/')
        c = num(r.get('close'))
        if c:
            out.append((f'{y}-{m}-{d}', c, int(num(r.get('volume')) or 0)))
    return sorted(out)


def backfill(h, us, minutes):
    """Geçmişi eksik sembollerin son 400 gününü Nasdaq'tan alır (süre sınırlı, piyasa değerine göre sırayla)."""
    pri = {s: i for i, s in enumerate(PRIORITY)}
    order = sorted(us, key=lambda r: (pri.get(r[0], 1e4), -(r[5] or 0) if r[3] == 'H' else 0, r[3]))
    todo = [r for r in order if h.filled(r[0]) < 150 and not h.v.get('_skip_' + r[0])]
    start = (dt.date.today() - dt.timedelta(days=KEEP_DAYS)).isoformat()
    deadline = time.monotonic() + minutes * 60
    done = fail = empty = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for i in range(0, len(todo), 60):
            if time.monotonic() > deadline:
                break
            part = todo[i:i + 60]
            futs = {ex.submit(nasdaq_history, r[0], r[3] == 'E', start): r for r in part}
            for f in cf.as_completed(futs):
                r = futs[f]
                try:
                    rows = f.result()
                except Exception:  # noqa: BLE001
                    fail += 1
                    continue
                if len(rows) < 150:
                    h.v['_skip_' + r[0]] = [[dt.date.today().isoformat(), len(rows)]]   # yeni ya da işlem görmeyen: bir daha sorma
                    empty += 1
                for d, c, v in rows:
                    h.set(r[0], d, c)
                    if r[3] == 'H' and d >= (dt.date.today() - dt.timedelta(days=45)).isoformat():
                        h.add_vol(r[0], d, v)
                done += 1
    print(f'geçmiş: {done} sembol alındı ({empty} kısa), {fail} hata, kalan {max(0, len(todo) - done - fail)}', file=sys.stderr)


def ret_since(dates, arr, when, last):
    """when tarihinde ya da öncesindeki son kapanıştan bugüne getiri (%)."""
    i = bisect.bisect_right(dates, when) - 1
    while i >= 0 and arr[i] is None:
        i -= 1
    if i < 0 or not arr[i]:
        return None
    return round((last / arr[i] - 1) * 100, 2)


def bls_cpi():
    try:
        j = json.loads(get('https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0'))
        rows = j['Results']['series'][0]['data']
        return sorted([f"{r['year']}-{r['period'][1:]}", num(r['value'])] for r in rows
                      if r['period'].startswith('M') and r['period'] != 'M13' and num(r.get('value')) is not None)
    except Exception as e:  # noqa: BLE001
        print('TÜFE alınamadı:', e, file=sys.stderr)
        return []


def us_session(out, now_utc):
    """Kapanmış son ABD seanslarının tarihleri ve kapanışları: ([(tarih, {sembol: kapanış}), ...], {sembol: hacim}).
    Saat ya da hafta içi varsayımı yok: seans tarihi SPY'ın son mumundan okunur; tatil günü için kayıt oluşmaz."""
    spy = tv_scan('america', {'columns': ['time'], 'symbols': {'tickers': ['AMEX:SPY']}})
    d = dt.datetime.fromtimestamp(spy[0][1]['time'], dt.timezone.utc).date()
    shut = dt.datetime(d.year, d.month, d.day, 21, 5, tzinfo=dt.timezone.utc)
    days = [d.isoformat()]
    try:   # önceki iki seansın tarihi: SPY günlük geçmişinden
        j = json.loads((out / 'uh' / 'SPY.json').read_text())['d']
        t = [j['t0']]
        for x in j['dt']:
            t.append(t[-1] + x)
        old = [(dt.date(1970, 1, 1) + dt.timedelta(days=x)).isoformat() for x in t]
        k = bisect.bisect_left(old, days[0])
        if k >= 2 and (d - dt.date.fromisoformat(old[k - 1])).days <= 5:
            days += [old[k - 1], old[k - 2]]
    except Exception as e:  # noqa: BLE001
        print('önceki seans tarihleri okunamadı:', repr(e)[:120], file=sys.stderr)
    cols = ['name', 'volume', 'close', 'close[1]', 'close[2]']
    got, vol = {x: {} for x in days}, {}
    for a in range(0, 24000, 8000):
        rows = tv_scan('america', {'columns': cols, 'sort': {'sortBy': 'name', 'sortOrder': 'asc'}, 'range': [a, a + 8000]})
        for _, r in rows:
            s = nsym(r['name'])
            for x, c in zip(days, cols[2:]):
                if r.get(c):
                    got[x][s] = r[c]
            vol[s] = r.get('volume')
        if len(rows) < 8000:
            break
    if now_utc < shut:   # seans sürüyor: bugünün kapanışı henüz belli değil
        got.pop(days[0])
        vol = {}
    return sorted(got.items()), vol


def perf(out, q, minutes):
    us = load_us()
    h = Hist(out / 'hist.json.gz')
    today = dt.date.today()
    now_utc = dt.datetime.now(dt.timezone.utc)
    # kapanmış son üç seans; zamanlayıcı gecikse ya da bir gece atlasa da eksik gün kalmaz
    try:
        days, vol = us_session(out, now_utc)
        for d, cl in days:
            for s, c in cl.items():
                if s in h.c:
                    h.set(s, d, c)
        if vol:
            for s, v in vol.items():
                if v and s in h.v:
                    h.add_vol(s, days[-1][0], int(v))
        print('ABD seansları eklendi:', [(d, len(c)) for d, c in days], file=sys.stderr)
    except Exception as e:  # noqa: BLE001
        print('ABD seans kapanışı alınamadı:', repr(e)[:200], file=sys.stderr)
    backfill(h, us, minutes)
    when = {k: (f'{today.year - 1}-12-31' if days is None else (today - dt.timedelta(days=days)).isoformat()) for k, days in PERIODS}
    a, sp, av = {}, {}, {}
    n = len(h.dates)
    for s, arr in h.c.items():
        arr = (arr + [None] * n)[:n]
        pts = [c for c in arr if c is not None]
        if len(pts) < 2:
            continue
        last = q[s][0] if q and s in q else pts[-1]
        a[s] = [ret_since(h.dates, arr, when[k], last) for k, _ in PERIODS]
        sp[s] = [round(c, 4) for c in pts[-8:]]
    for s, lst in h.v.items():
        vols = [x[1] for x in lst if not s.startswith('_') and x[1]]
        if len(vols) >= 5:
            av[s] = round(sum(vols[-30:]) / len(vols[-30:]))
    h.save()
    t = now_utc.strftime('%Y-%m-%dT%H:%MZ')
    (out / 'perf.json').write_text(json.dumps({'t': t, 'periods': [k for k, _ in PERIODS], 'dates': when, 'a': a, 'av': av,
                                               'cpi': bls_cpi()}, separators=(',', ':')))
    (out / 'spark.json').write_text(json.dumps({'t': t, 'sp': sp}, separators=(',', ':')))
    print('performans:', len(a), 'sembol', file=sys.stderr)


# Strateji testi için ABD hisse ve ETF geçmişi (Yahoo Finance; bölünmeye göre düzeltilmiş): uh/SEMBOL.json
US_HIST = ('AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO BRK-B JPM LLY V UNH XOM MA COST HD PG JNJ WMT NFLX ABBV BAC CRM ORCL KO CVX MRK AMD PEP '
           'ADBE TMO LIN ACN MCD CSCO ABT WFC DIS INTU QCOM IBM GE CAT TXN AMGN VZ PFE NOW ISRG UBER PM GS MS SPGI HON UNP RTX LOW BKNG '
           'AMAT NKE T BA ELV DE LMT SBUX MU INTC PANW PLTR SNOW SHOP PYPL COIN MSTR ARM SMCI ANET CRWD ABNB MRNA RIVN LCID SOFI HOOD NIO BABA '
           'TSM ASML PDD JD SPY QQQ DIA IWM VTI VOO GLD SLV TLT XLK XLF XLE SMH SOXX ARKK TQQQ SQQQ IBIT').split()


def us_history(out, max_min=12):
    d = out / 'uh'
    d.mkdir(exist_ok=True)
    g6 = lambda v: float(f'{v:.6g}')
    t_end = time.time() + max_min * 60

    def get(sym, q):
        url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(sym) + '?' + q
        for i in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=30) as r:
                    res = (json.loads(r.read()).get('chart') or {}).get('result') or []
                if not res:
                    return None
                ts = res[0].get('timestamp') or []
                qq = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
                o, c = qq.get('open') or [], qq.get('close') or []
                rows = [(t, o[k], c[k]) for k, t in enumerate(ts) if k < len(c) and c[k] and o[k]]
                return rows or None
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503) and i < 2:
                    time.sleep(4 * (i + 1))
                    continue
                return None
            except Exception:  # noqa: BLE001
                if i < 2:
                    time.sleep(3)
                    continue
                return None

    def pack(rows, unit, op=True):
        tt = [int(t // unit) for t, _, _ in rows]
        r = {'t0': tt[0], 'dt': [b - a for a, b in zip(tt, tt[1:])], 'c': [g6(x) for _, _, x in rows]}
        if op:
            r['o'] = [g6(x) for _, x, _ in rows]
        return r

    def one(sym):
        if time.time() > t_end:
            return sym, None
        dly = get(sym, 'range=10y&interval=1d')
        if not dly or len(dly) < 60:
            return sym, None
        data = {'d': pack(dly, 86400)}
        hr = get(sym, 'range=730d&interval=60m')
        if hr and len(hr) > 100:
            data['h'] = pack(hr, 60, False)  # dakika; gün içinde açılış ≈ önceki kapanış
        m15 = get(sym, 'range=60d&interval=15m')
        if m15 and len(m15) > 100:
            data['q'] = pack(m15, 60, False)
        return sym, data

    ok = 0
    with cf.ThreadPoolExecutor(4) as ex:
        for f in cf.as_completed([ex.submit(one, s0) for s0 in US_HIST]):
            try:
                sym, data = f.result()
            except Exception:  # noqa: BLE001
                continue
            if data:
                (d / (sym + '.json')).write_text(json.dumps(data, separators=(',', ':')))
                ok += 1
    (d / '_list.json').write_text(json.dumps(sorted(p.stem for p in d.glob('*.json') if not p.stem.startswith('_'))))
    print('ABD geçmişi (strateji testi):', ok, '/', len(US_HIST), 'sembol', file=sys.stderr)


# Sitedeki tek tip grafik için ABD hisse/ETF, dünya endeksleri, döviz ve emtia günlük geçmişi (Yahoo Finance): wh/ANAHTAR.json
WH_MACRO = {
    'FOREXCOM:SPXUSD': '^GSPC', 'FOREXCOM:NSXUSD': '^NDX', 'FOREXCOM:DJI': '^DJI', 'OANDA:US30USD': '^DJI', 'FOREXCOM:US2000': '^RUT',
    'TVC:US10Y': '^TNX', 'CAPITALCOM:VIX': '^VIX', 'CAPITALCOM:DXY': 'DX-Y.NYB', 'OANDA:UK100GBP': '^FTSE', 'OANDA:DE30EUR': '^GDAXI', 'XETR:DAX': '^GDAXI',
    'OANDA:FR40EUR': '^FCHI', 'EURONEXT:PX1': '^FCHI', 'OANDA:EU50EUR': '^STOXX50E', 'OANDA:JP225USD': '^N225', 'OANDA:HK33HKD': '^HSI',
    'OANDA:AU200AUD': '^AXJO', 'SSE:000001': '000001.SS', 'BSE:SENSEX': '^BSESN', 'SIX:SMI': '^SSMI', 'BME:IBC': '^IBEX', 'TASE:TA35': 'TA35.TA',
    'OANDA:XAUUSD': 'GC=F', 'OANDA:XAGUSD': 'SI=F', 'OANDA:XPTUSD': 'PL=F', 'TVC:PLATINUM': 'PL=F', 'OANDA:XPDUSD': 'PA=F', 'TVC:PALLADIUM': 'PA=F',
    'OANDA:BCOUSD': 'BZ=F', 'OANDA:WTICOUSD': 'CL=F', 'OANDA:XCUUSD': 'HG=F', 'OANDA:NATGASUSD': 'NG=F', 'OANDA:WHEATUSD': 'ZW=F', 'PEPPERSTONE:COFFEE': 'KC=F',
    # kripto: uzun günlük geçmiş (getiri yarışı ve grafik için)
    'BITSTAMP:BTCUSD': 'BTC-USD', 'BITSTAMP:ETHUSD': 'ETH-USD',
}
WH_FX = ('EURUSD GBPUSD USDJPY USDCHF AUDUSD USDCAD NZDUSD EURGBP EURJPY EURCHF EURAUD EURCAD GBPJPY GBPCHF GBPAUD AUDJPY AUDNZD CADJPY CHFJPY '
         'USDCNH USDHKD USDHUF USDMXN USDNOK USDPLN USDSEK USDZAR USDAED USDBRL USDINR USDKRW USDRUB USDSAR USDSGD '
         'USDTRY EURTRY GBPTRY CHFTRY AUDTRY CADTRY JPYTRY CNYTRY AEDTRY').split()


def world_history(src, out, n_stock=1500, n_etf=500, max_min=20):
    d = Path(out)
    d.mkdir(parents=True, exist_ok=True)
    g6 = lambda v: float(f'{v:.6g}')
    t_end = time.time() + max_min * 60
    jobs = {}  # dosya anahtarı -> Yahoo sembolü
    m = {}     # sitedeki TradingView sembolü -> dosya anahtarı
    for tv, y in WH_MACRO.items():
        k = tv.replace(':', '_')
        jobs[k] = y
        m[tv] = k
    for pair in WH_FX:
        k = 'FX_' + pair
        jobs[k] = pair + '=X'
        for ex in ('FX', 'FX_IDC'):
            m[ex + ':' + pair] = k
    rows = json.loads(Path(src).read_text())
    st = [r for r in rows if r[3] == 'H'][:n_stock]
    aum = {}
    try:
        fe = json.loads((Path(src).parent.parent / 'live' / 'fund.json').read_text() if not Path('live/fund.json').exists() else Path('live/fund.json').read_text())['e']
        ia = fe['cols'].index('aum')
        aum = {k: v[ia] or 0 for k, v in fe['a'].items()}
    except Exception as e:  # noqa: BLE001
        print('ETF büyüklükleri okunamadı:', e, file=sys.stderr)
    must = set(PRIORITY) | set(CRYPTO_ETF)
    et_all = [r for r in rows if r[3] == 'E']
    et = [r for r in et_all if r[0] in must]
    et += [r for r in sorted(et_all, key=lambda r: -(aum.get(r[0]) or 0)) if r[0] not in must][:max(0, n_etf - len(et))]
    us = []
    for r in st + et:
        jobs[r[0]] = r[0].replace('.', '-').replace('/', '-')
        us.append(r[0])
    state = {'off': 0}

    def get(ysym):
        if time.time() > t_end or state['off'] >= 25:
            return None
        url = YH_CHART + urllib.parse.quote(ysym) + '?period1=0&period2=' + str(int(time.time())) + '&interval=1d&includePrePost=false'
        for i in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}), timeout=30) as r:
                    res = (json.loads(r.read()).get('chart') or {}).get('result') or []
                if not res:
                    return None
                off = (res[0].get('meta') or {}).get('gmtoffset') or 0
                ts = res[0].get('timestamp') or []
                q = ((res[0].get('indicators') or {}).get('quote') or [{}])[0]
                o_, h_, l_, c_, v_ = (q.get(f) or [] for f in ('open', 'high', 'low', 'close', 'volume'))
                by = {}
                for k, t in enumerate(ts):
                    if k >= len(c_):
                        break
                    o, h, l, c = o_[k], h_[k], l_[k], c_[k]
                    if None in (o, h, l, c) or c <= 0:
                        continue
                    by[int((t + off) // 86400)] = (o, h, l, c, (v_[k] if k < len(v_) else 0) or 0)
                return by
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    state['off'] += 1
                if e.code in (429, 500, 502, 503) and i < 2:
                    time.sleep(4 * (i + 1))
                    continue
                return None
            except Exception:  # noqa: BLE001
                if i < 2:
                    time.sleep(3)
                    continue
                return None

    def one(key):
        by = get(jobs[key])
        if not by or len(by) < 20:
            return key, None
        days = sorted(by)
        for x in days:  # sıfır/eksik açılış, tepe, dip gelirse kapanışla doldur
            b = by[x]
            if not b[0] or b[0] <= 0: b[0] = b[3]
            if not b[1] or b[1] <= 0: b[1] = max(b[0], b[3])
            if not b[2] or b[2] <= 0: b[2] = min(b[0], b[3])
        o = [by[x][0] for x in days]
        h = [max(by[x][1], by[x][0], by[x][3]) for x in days]
        l = [min(by[x][2], by[x][0], by[x][3]) for x in days]
        c = [by[x][3] for x in days]
        r = {'d0': days[0], 'dd': [b - a for a, b in zip(days, days[1:])], 'c': [g6(x) for x in c], 'o': [g6(x) for x in o],
             'h': [g6(x) for x in h], 'l': [g6(x) for x in l]}
        v = [int(by[x][4]) for x in days]
        if any(v):
            r['v'] = v
        return key, r

    ok = set()
    with cf.ThreadPoolExecutor(8) as ex:
        for f in cf.as_completed([ex.submit(one, k) for k in jobs]):
            try:
                key, data = f.result()
            except Exception as e:  # noqa: BLE001
                print('dünya geçmişi hatası:', e, file=sys.stderr)
                continue
            if data:
                (d / (key.replace('/', '-') + '.json')).write_text(json.dumps(data, separators=(',', ':')))
                ok.add(key)
            elif (d / (key.replace('/', '-') + '.json')).exists():
                ok.add(key)  # bu sefer alınamadı: önceki dosya kalır
    m = {tv: k for tv, k in m.items() if k in ok}
    (d / '_list.json').write_text(json.dumps({'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'm': m,
                                              'u': sorted(x for x in us if x in ok)}, separators=(',', ':')))
    print('dünya geçmişi:', len(ok), '/', len(jobs), 'sembol', file=sys.stderr)
    return len(ok)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--live', action='store_true')
    ap.add_argument('--perf', action='store_true')
    ap.add_argument('--bist-hist', action='store_true', help='BIST 5 yıllık günlük geçmiş (İş Yatırım)')
    ap.add_argument('--us-hist', action='store_true', help='ABD hisse/ETF günlük ve gün içi geçmişi (Yahoo; strateji testi)')
    ap.add_argument('--out', default='live')
    ap.add_argument('--minutes', type=float, default=30, help='geçmiş doldurma için en fazla dakika')
    ap.add_argument('--limit', type=int, help='(kullanılmıyor)')
    ap.add_argument('--world-hist', metavar='KLASÖR', help='ABD/dünya günlük geçmişini (tek tip grafik) bu klasöre yaz')
    ap.add_argument('--us-list', default='data/us.json')
    ap.add_argument('--intraday', metavar='KLASÖR', help='gün içi 15 dakikalık mumları bu klasöre yaz (bist.json --out klasöründen okunur)')
    ap.add_argument('--intraday-age', type=float, default=25, help='son toplama bundan daha yeniyse (dakika) atla')
    a = ap.parse_args()
    out = Path(a.out)
    if a.world_hist:
        sys.exit(0 if world_history(a.us_list, a.world_hist, max_min=a.minutes) > 100 else 3)
    if a.intraday and not (a.live or a.perf or a.bist_hist or a.us_hist):
        sys.exit(0 if bist_intraday(out, Path(a.intraday), a.intraday_age * 60) else 3)
    out.mkdir(parents=True, exist_ok=True)
    q = live(out) if a.live else None
    if a.bist_hist:
        bist_history(out)
    if a.us_hist or (a.live and not (out / 'uh' / '_list.json').exists()):
        try:
            us_history(out)
        except Exception as e:  # noqa: BLE001
            print('ABD geçmişi alınamadı:', e, file=sys.stderr)
    if a.perf:
        if q is None:
            try:
                q, _ = screener()
            except Exception as e:  # noqa: BLE001
                print('anlık veri yok:', e, file=sys.stderr)
                q = {}
        perf(out, q, a.minutes)


if __name__ == '__main__':
    main()
