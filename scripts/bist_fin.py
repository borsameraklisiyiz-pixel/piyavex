"""Borsa İstanbul hisseleri: çeyreklik finansal özet (TradingView tarama servisi, resmi uç).
Son 8 çeyrek satış (hisse başı kâr 32 çeyrek), brüt kâr, FAVÖK, net kâr, toplam varlık ve finansal borç; son bilanço kalemleri.
Çıktı: <out>/fin.json  {t, q: {SYM: {e, r, g, b, n, a, dh, d, nd, eq, f}}}  (tutarlar milyon TL)"""
import json, os, sys, time, urllib.request

OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live'
H = ['total_revenue_fq_h', 'gross_profit_fq_h', 'ebitda_fq_h', 'net_income_fq_h', 'total_assets_fq_h', 'total_debt_fq_h', 'free_cash_flow_fq_h']
C = ['total_debt_fq', 'net_debt_fq', 'total_equity_fq', 'fiscal_period_end_fq', 'earnings_per_share_diluted_fq_h']
K = ['r', 'g', 'b', 'n', 'a', 'dh', 'f']


def m(v):
    return None if v is None else round(v / 1e6, 1)


def main():
    body = {'filter': [{'left': 'type', 'operation': 'equal', 'right': 'stock'}], 'columns': H + C,
            'range': [0, 2000], 'markets': ['turkey']}
    rq = urllib.request.Request('https://scanner.tradingview.com/turkey/scan', json.dumps(body).encode(),
                                {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0'})
    for i in range(4):
        try:
            d = json.load(urllib.request.urlopen(rq, timeout=60)); break
        except Exception as e:
            print('tarama denemesi', i + 1, type(e).__name__); time.sleep(5 * (i + 1))
    else:
        sys.exit(1)
    q = {}
    for row in d.get('data', []):
        s = row['s'].split(':')[1]; v = row['d']
        if not v[0] or not v[10]:
            continue
        o = {'e': time.strftime('%Y-%m-%d', time.gmtime(v[10]))}
        for k, arr in zip(K, v[:7]):
            if arr:
                o[k] = [m(x) for x in arr[:8]]
        o['d'], o['nd'], o['eq'] = m(v[7]), m(v[8]), m(v[9])
        if len(v) > 11 and v[11]:  # hisse başı kâr (seyreltilmiş), son 32 çeyrek: adil değer geçmişi için
            o['eps'] = [None if x is None else round(x, 4) for x in v[11][:32]]
        q[s] = o
    os.makedirs(OUT, exist_ok=True)
    json.dump({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'q': q}, open(os.path.join(OUT, 'fin.json'), 'w'), separators=(',', ':'))
    print('finansal özet:', len(q), 'hisse')


main()
