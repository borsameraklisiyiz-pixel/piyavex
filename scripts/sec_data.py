"""SEC EDGAR verilerini PIYAVEX için hazırlar.

  data/cik.json            sembol -> SEC şirket numarası (CIK)
  data/insider/SYM.json    şirket yöneticilerinin alım-satımları (Form 4), son 365 gün
  data/insider/_son.json   son 30 günün en büyük yönetici alımları ve satışları
  data/sec/SYM.json        şirketin kendi hisse geri alımı, hisse satışı ve hisse sayısı (10-K/10-Q)
  data/sec/_frames.json    yıllık "en çok geri alan / satan" sıralaması
  data/etf/SYM.json        ETF'nin SEC'e verdiği son portföy raporu (N-PORT): içindeki şirketler ve ağırlıkları

SEC, otomatik isteklerde iletişim bilgisi içeren bir User-Agent ister:
  SEC_UA="PIYAVEX ad@ornek.com" python3 scripts/sec_data.py --days 5
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import http.cookiejar
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
INS = DATA / 'insider'
KEEP_DAYS = 365
UA = os.environ.get('SEC_UA', '').strip()

_last = [0.0]


def get(url, tries=4):
    """SEC'in saniyede 10 istek sınırının altında kalır (en fazla ~8/sn)."""
    for i in range(tries):
        wait = 0.125 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (403, 429, 500, 502, 503) and i < tries - 1:
                time.sleep(2 + 4 * i)
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(2 + 4 * i)
                continue
            raise
    return None


def norm(sym):
    return re.sub(r'[./]', '-', sym.upper())


def load_cik():
    us = json.loads((DATA / 'us.json').read_text())
    known = {norm(r[0]) for r in us}
    raw = json.loads(get('https://www.sec.gov/files/company_tickers.json'))
    cik = {}
    for v in raw.values():
        t = norm(v['ticker'])
        if t in known and t not in cik:
            cik[t] = int(v['cik_str'])
    (DATA / 'cik.json').write_text(json.dumps(cik, separators=(',', ':'), sort_keys=True))
    print('cik.json', len(cik), 'sembol', file=sys.stderr)
    return cik, us


def universe(cik, us):
    """Piyasa değeri 10 mr $ üzeri hisseler + S&P 500, Nasdaq-100, Dow üyeleri."""
    etf = json.loads((DATA / 'etf.json').read_text())
    syms = {r[0] for r in us if r[3] == 'H' and (r[5] or 0) >= 10000}
    for rows in etf['idx'].values():
        syms.update(r[0] for r in rows)
    by_cik = {}
    cap = {r[0]: r[5] or 0 for r in us}
    for s in sorted(syms, key=lambda s: -cap.get(s, 0)):
        c = cik.get(norm(s))
        if c and c not in by_cik:
            by_cik[c] = s
    return by_cik


def txt(el, path):
    x = el.find(path)
    return (x.text or '').strip() if x is not None and x.text else ''


def num(el, path):
    try:
        return float(txt(el, path))
    except ValueError:
        return None


ENTITY = re.compile(r'\b(INC|LLC|L\.?P|LP|CORP|CORPORATION|TRUST|FUND|LTD|HOLDINGS?|PARTNERS|CAPITAL|GROUP|CO|PLC|N\.?V|S\.?A|AG|MANAGEMENT|ADVISORS|INVESTMENTS?|FOUNDATION|BANK)\b\.?', re.I)


def person(name):
    """'COOK TIMOTHY D' -> 'Timothy D. Cook'; şirket adları olduğu gibi kalır."""
    name = ' '.join(name.replace(',', ' ').split())
    if ENTITY.search(name):
        return name.title() if name.isupper() else name
    parts = name.split(' ')
    suffix = [p for p in parts[1:] if p.upper().rstrip('.') in ('JR', 'SR', 'II', 'III', 'IV')]
    parts = [p for p in parts if p not in suffix]
    if len(parts) >= 2:
        parts = parts[1:] + parts[:1]
    out = []
    for p in parts:
        p = p.title() if p.isupper() or p.islower() else p
        out.append(p + '.' if len(p) == 1 else p)
    out += [x.upper().rstrip('.') if x.upper().startswith('I') else x.title().rstrip('.') + '.' for x in suffix]
    return ' '.join(out)


def role(rel):
    t = txt(rel, 'officerTitle')
    bits = []
    if t:
        bits.append(t)
    if txt(rel, 'isDirector') in ('1', 'true') and not t:
        bits.append('Director')
    if txt(rel, 'isTenPercentOwner') in ('1', 'true'):
        bits.append('10% Owner')
    if not bits and txt(rel, 'isOther') in ('1', 'true'):
        bits.append(txt(rel, 'otherText') or 'Other')
    return ', '.join(bits)


def parse_form4(raw, acc):
    m = re.search(rb'<ownershipDocument>.*?</ownershipDocument>', raw, re.S)
    if not m:
        return None, []
    doc = ET.fromstring(m.group(0))
    issuer_cik = int(txt(doc, 'issuer/issuerCik') or 0)
    owner = doc.find('reportingOwner')
    if owner is None:
        return issuer_cik, []
    name = person(txt(owner, 'reportingOwnerId/rptOwnerName'))
    title = role(owner.find('reportingOwnerRelationship'))
    foot = ' '.join((f.text or '') for f in doc.iter('footnote'))
    plan = txt(doc, 'aff10b5One') in ('1', 'true') or '10b5-1' in foot
    merged = {}
    for t in doc.iter('nonDerivativeTransaction'):
        code = txt(t, 'transactionCoding/transactionCode')
        date = txt(t, 'transactionDate/value')[:10]
        ad = txt(t, 'transactionAmounts/transactionAcquiredDisposedCode/value')
        sh = num(t, 'transactionAmounts/transactionShares/value') or 0
        px = num(t, 'transactionAmounts/transactionPricePerShare/value') or 0
        after = num(t, 'postTransactionAmounts/sharesOwnedFollowingTransaction/value')
        direct = txt(t, 'ownershipNature/directOrIndirectOwnership/value') or 'D'
        if not code or not date or sh <= 0:
            continue
        k = (date, code, ad, direct)
        o = merged.setdefault(k, {'sh': 0.0, 'val': 0.0, 'after': None})
        o['sh'] += sh
        o['val'] += sh * px
        if after is not None:
            o['after'] = after
    rows = []
    for (date, code, ad, direct), o in merged.items():
        px = round(o['val'] / o['sh'], 4) if o['sh'] else 0
        rows.append([date, name, title, code, ad, round(o['sh']), px,
                     None if o['after'] is None else round(o['after']), 1 if plan else 0, acc,
                     1 if direct == 'I' else 0])
    return issuer_cik, rows


IDX_STAT = {'ok': 0, 'yok': 0}


def daily_index(day):
    q = (day.month - 1) // 3 + 1
    url = f'https://www.sec.gov/Archives/edgar/daily-index/{day.year}/QTR{q}/form.{day:%Y%m%d}.idx'
    try:
        raw = get(url, tries=2)
    except urllib.error.HTTPError as e:
        if e.code != 403:
            raise
        raw = None  # tatil günü ya da henüz yayımlanmamış liste: SEC 403 döndürür
    IDX_STAT['ok' if raw else 'yok'] += 1
    if not raw:
        return []
    out = []
    for line in raw.decode('latin-1').splitlines():
        if not line.startswith('4 '):
            continue
        m = re.match(r'^4\s+.+?\s+(\d+)\s+(\d{8})\s+(edgar/\S+\.txt)\s*$', line)
        if m:
            out.append((int(m.group(1)), m.group(3)))
    return out


def load_file(sym):
    p = INS / f'{norm(sym)}.json'
    if p.exists():
        return json.loads(p.read_text())
    return {'sym': sym, 'cik': None, 'rows': []}


def insider(days, by_cik):
    INS.mkdir(parents=True, exist_ok=True)
    files = {}
    seen = set()
    for p in INS.glob('*.json'):
        if p.name.startswith('_'):
            continue
        j = json.loads(p.read_text())
        files[j['sym']] = j
        seen.update(r[9] for r in j['rows'])
    today = dt.date.today()
    todo = []
    for i in range(days, -1, -1):
        day = today - dt.timedelta(days=i)
        if day.weekday() >= 5:
            continue
        for c, fn in daily_index(day):
            if c in by_cik:
                acc = fn.rsplit('/', 1)[1][:-4]
                if acc not in seen:
                    seen.add(acc)
                    todo.append((c, fn, acc))
    print('günlük liste:', IDX_STAT, 'yeni Form 4:', len(todo), file=sys.stderr)
    if not IDX_STAT['ok'] and IDX_STAT['yok'] > 3:
        sys.exit('SEC günlük listeleri vermedi (403). SEC_UA içinde gerçek bir e-posta olmalı.')
    t0 = time.time()
    for n, (c, fn, acc) in enumerate(todo, 1):
        try:
            raw = get('https://www.sec.gov/Archives/' + fn)
            if not raw:
                continue
            ic, rows = parse_form4(raw, acc)
        except (ET.ParseError, urllib.error.URLError, TimeoutError, ValueError) as e:
            print('atlandı', fn, e, file=sys.stderr)
            continue
        sym = by_cik.get(ic) or by_cik.get(c)
        if not sym or not rows:
            continue
        f = files.get(sym) or load_file(sym)
        f['cik'] = ic or c
        f['rows'].extend(rows)
        files[sym] = f
        if n % 250 == 0:
            print(f'{n}/{len(todo)} ({time.time() - t0:.0f} sn)', file=sys.stderr)
    cut = (today - dt.timedelta(days=KEEP_DAYS)).isoformat()
    now = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    for sym, f in files.items():
        uniq = {}
        for r in f['rows']:
            if r[0] >= cut:
                uniq[(r[9], r[0], r[3], r[4], r[10] if len(r) > 10 else 0)] = r
        f['rows'] = sorted(uniq.values(), key=lambda r: (r[0], r[9]), reverse=True)
        f['asOf'] = now
        (INS / f'{norm(sym)}.json').write_text(json.dumps(f, ensure_ascii=False, separators=(',', ':')))
    # son 30 günün en büyük açık piyasa alımları (P) ve satışları (S)
    cut30 = (today - dt.timedelta(days=30)).isoformat()
    buys, sells = [], []
    for sym, f in files.items():
        for r in f['rows']:
            if r[0] < cut30 or r[3] not in ('P', 'S') or not r[6]:
                continue
            item = [sym, r[0], r[1], r[2], r[5], r[6], round(r[5] * r[6]), r[8]]
            (buys if r[3] == 'P' else sells).append(item)
    buys.sort(key=lambda x: -x[6])
    sells.sort(key=lambda x: -x[6])
    (INS / '_son.json').write_text(json.dumps({'asOf': now, 'buys': buys[:40], 'sells': sells[:40],
                                               'companies': len(by_cik)}, ensure_ascii=False, separators=(',', ':')))
    print('şirket dosyası:', len(files), file=sys.stderr)


SECD = DATA / 'sec'
BUY_TAGS = ['PaymentsForRepurchaseOfCommonStock', 'PaymentsForRepurchaseOfEquity']
SELL_TAGS = ['ProceedsFromIssuanceOfCommonStock', 'ProceedsFromIssuanceOrSaleOfEquity']


def concept(cik, tax, tag):
    raw = get(f'https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}/{tax}/{tag}.json', tries=3)
    return json.loads(raw) if raw else None


def trim_usd(j, cut):
    """Yalnızca 10-K/10-Q'daki süre değerleri; tarayıcı çeyrekleri kendisi hesaplar."""
    rows = [{'start': f['start'], 'end': f['end'], 'val': f['val'], 'form': f['form'], 'filed': f['filed']}
            for f in (j or {}).get('units', {}).get('USD', [])
            if f.get('start') and f.get('end', '') >= cut and str(f.get('form', '')).startswith(('10-K', '10-Q'))]
    return {'units': {'USD': rows}} if rows else None


def best(cik, tags, cut):
    out = None
    for t in tags:
        j = trim_usd(concept(cik, 'us-gaap', t), cut)
        if j and (not out or max(f['end'] for f in j['units']['USD']) > max(f['end'] for f in out['units']['USD'])):
            out = j
        # ilk etiket güncelse ikinciye bakmaya gerek yok
        if out and max(f['end'] for f in out['units']['USD']) >= (dt.date.today() - dt.timedelta(days=400)).isoformat():
            break
    return out


def _last_quarter(buy):
    """Son raporlanan çeyreğin geri alım tutarı: 10-Q/10-K dönem başından birikimli verilir, iki raporun farkı alınır."""
    f = {}
    for x in (buy or {}).get('units', {}).get('USD', []):
        if not x.get('start'):
            continue
        k = (x['start'], x['end'])
        if k not in f or x.get('filed', '') > f[k].get('filed', ''):
            f[k] = x
    if not f:
        return None
    D = lambda a, b: (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days
    end = max(k[1] for k in f)
    cands = sorted((k for k in f if k[1] == end), key=lambda k: D(*k))
    for k in cands:
        n = D(*k)
        if n <= 100:
            return end, f[k]['val'], f[k].get('form', '')
        prev = [p for p in f if p[0] == k[0] and 75 <= D(p[1], end) <= 100]
        if prev:
            v = f[k]['val'] - f[max(prev, key=lambda p: p[1])]['val']
            return (end, v, f[k].get('form', '')) if v >= 0 else None
    return None


def buyback_top(us, n=40):
    """Nasdaq şirketlerinin son çeyrekte hisse geri alımına ödediği tutar → data/bb_top.json"""
    name = {norm(r[0]): (r[0], r[1]) for r in us if r[2] == 'NASDAQ'}
    cut = (dt.date.today() - dt.timedelta(days=200)).isoformat()
    out = []
    for p in SECD.glob('*.json'):
        sym = p.stem
        if sym not in name:
            continue
        try:
            q = _last_quarter(json.loads(p.read_text()).get('buy'))
        except (ValueError, KeyError, TypeError):
            continue
        if q and q[0] >= cut and q[1] > 0:
            out.append([name[sym][0], name[sym][1], q[0], q[1], q[2]])
    out.sort(key=lambda r: -r[3])
    (DATA / 'bb_top.json').write_text(json.dumps({'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'r': out[:n]}, ensure_ascii=False, separators=(',', ':')))
    print('geri alım sıralaması:', len(out), 'Nasdaq şirketi', file=sys.stderr)


def buybacks(cik_map, us, limit_min=2000, max_age_days=6, budget=2600):
    """Piyasa değeri 2 mr $ üzeri şirketlerin geri alım / hisse satışı / hisse sayısı verisi."""
    SECD.mkdir(parents=True, exist_ok=True)
    cut = (dt.date.today() - dt.timedelta(days=7 * 366)).isoformat()
    now = dt.datetime.now(dt.timezone.utc)
    done, seen = 0, set()
    for r in sorted((r for r in us if r[3] == 'H' and (r[5] or 0) >= limit_min), key=lambda r: -(r[5] or 0)):
        sym = norm(r[0])
        cik = cik_map.get(sym)
        if not cik or cik in seen:
            continue
        seen.add(cik)
        p = SECD / f'{sym}.json'
        if p.exists():
            try:
                old = json.loads(p.read_text())
                age = now - dt.datetime.fromisoformat(old['asOf'].replace('Z', '+00:00'))
                if age.days < max_age_days and json.loads(p.read_text()).get('v', 1) >= 5:
                    continue
            except (ValueError, KeyError):
                pass
        if done >= budget or time_up():
            break
        try:
            buy, sell = best(cik, BUY_TAGS, cut), best(cik, SELL_TAGS, cut)
            shj = concept(cik, 'dei', 'EntityCommonStockSharesOutstanding')
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            print('atlandı', sym, e, file=sys.stderr)
            continue
        sh = [{'end': f['end'], 'val': f['val'], 'accn': f.get('accn', '')}
              for f in (shj or {}).get('units', {}).get('shares', []) if f.get('end', '') >= cut]
        p.write_text(json.dumps({'sym': r[0], 'cik': cik, 'asOf': now.strftime('%Y-%m-%dT%H:%MZ'), 'buy': buy, 'sell': sell,
                                 'sh': {'units': {'shares': sh}} if sh else None}, separators=(',', ':')))
        done += 1
        if done % 200 == 0:
            print('geri alım:', done, 'şirket', file=sys.stderr)
    print('geri alım dosyası güncellendi:', done, file=sys.stderr)


def frames(cik_map):
    """'En çok geri alan / hisse satan şirketler' sıralaması için yıllık SEC tabloları."""
    SECD.mkdir(parents=True, exist_ok=True)
    listed = set(cik_map.values())
    d = dt.date.today()
    y0 = d.year - (1 if d.month >= 4 else 2)
    out = {'asOf': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'buy': {}, 'sell': {}}
    for kind, tag in (('buy', BUY_TAGS[0]), ('sell', SELL_TAGS[0])):
        for y in range(y0, y0 - 4, -1):
            raw = get(f'https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/USD/CY{y}.json', tries=3)
            if not raw:
                continue
            rows = [[x['cik'], x['val'], x.get('end', '')] for x in json.loads(raw).get('data', [])
                    if x.get('val', 0) > 0 and x['cik'] in listed]
            rows.sort(key=lambda x: -x[1])
            out[kind][str(y)] = rows[:400]
    (SECD / '_frames.json').write_text(json.dumps(out, separators=(',', ':')))
    print('sıralama yılları:', list(out['buy']), file=sys.stderr)


ETFD = DATA / 'etf'
POP_ETF = ['SPY', 'QQQ', 'VOO', 'IVV', 'VTI', 'TQQQ', 'SQQQ', 'SOXL', 'SMH', 'IWM', 'DIA', 'SCHD', 'JEPI', 'JEPQ', 'XLK',
           'XLF', 'XLE', 'VUG', 'VGT', 'ARKK', 'GLD', 'SLV', 'TLT', 'HYG', 'EEM', 'VEA', 'VWO', 'IBIT', 'FBTC', 'ETHA',
           'BITO', 'GBTC', 'SOXX', 'KWEB', 'UVXY', 'QQQM', 'SPLG', 'RSP', 'VIG', 'VYM', 'VXUS', 'IJH', 'IJR', 'IEFA',
           'AGG', 'BND', 'SCHG', 'SCHX', 'MGK', 'XLV', 'XLY', 'XLI', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC', 'ITA', 'IGV',
           'CIBR', 'BOTZ', 'ROBO', 'ICLN', 'TAN', 'URA', 'LIT', 'GDX', 'GDXJ', 'XBI', 'IBB', 'KRE', 'XHB', 'ITB', 'JETS',
           'MSTY', 'TSLY', 'NVDY', 'CONY', 'NVDL', 'TSLL', 'MSTU', 'CONL', 'FNGU', 'TECL', 'LABU', 'SPXL', 'UPRO', 'SSO',
           'QLD', 'USD', 'NUGT', 'DPST', 'BITX', 'ETHU', 'SPCH']
NAME_DROP = re.compile(r'\b(the|inc|incorporated|corp|corporation|co|company|ltd|limited|plc|holdings?|group|class [a-z]|cl [a-z]|'
                       r'common stock|capital stock|ordinary shares|shares|adr|ads|sponsored|n\.?v|s\.?a|ag|se|lp|l\.?p|llc|new|com|del)\b')


def name_key(s):
    s = re.sub(r'[^a-z0-9 ]', ' ', re.sub(r'\([^)]*\)', ' ', s.lower()).replace('&', ' and '))
    return ' '.join(NAME_DROP.sub(' ', s).split())


SERIES_CACHE = None
SEEN = None
SCANNED = set()
WINDOW = 250   # gün: son rapor + bir önceki rapor bu aralıkta aranır
DEADLINE = [float('inf')]   # ETF bölümünün süre sınırı (time.monotonic)


def time_up():
    return time.monotonic() > DEADLINE[0]


def series_cache():
    global SERIES_CACHE
    if SERIES_CACHE is None:
        f = ETFD / '_series.json'
        SERIES_CACHE = json.loads(f.read_text()) if f.exists() else {}
    return SERIES_CACHE


def seen_headers():
    global SEEN
    if SEEN is None:
        f = ETFD / '_seen.json'
        SEEN = json.loads(f.read_text()) if f.exists() else {}
    return SEEN


def add_report(sid, cik, acc, date):
    """Seri için en yeni iki raporu tutar: [tröst, rapor, tarih, önceki rapor, önceki tarih]."""
    cache = series_cache()
    e = cache.get(sid)
    reps = []
    if e:
        reps.append((e[1], e[2]))
        if len(e) > 4:
            reps.append((e[3], e[4]))
    if acc in {x[0] for x in reps}:
        return
    reps.append((acc, date))
    reps.sort(key=lambda x: x[1], reverse=True)
    cache[sid] = [cik, *reps[0]] + (list(reps[1]) if len(reps) > 1 else [])


def series_ready(sid):
    e = series_cache().get(sid)
    return bool(e) and len(e) > 4 and e[2] >= (dt.date.today() - dt.timedelta(days=150)).isoformat()


def scan_trust(cik, want, max_headers=1500):
    """Tröstün son aylardaki N-PORT raporlarının hangi seriye (fona) ait olduğunu başlık dosyasından bulur."""
    seen = seen_headers()
    raw = get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json', tries=3)
    if not raw:
        return
    r = json.loads(raw)['filings']['recent']
    cut = (dt.date.today() - dt.timedelta(days=WINDOW)).isoformat()
    n = 0
    for form, acc, date in zip(r['form'], r['accessionNumber'], r['filingDate']):
        if form != 'NPORT-P' or date < cut or acc in seen:
            continue
        if want and all(series_ready(x) for x in want):
            break
        if n >= max_headers or time_up():
            break
        n += 1
        nd = acc.replace('-', '')
        try:
            hdr = get(f'https://www.sec.gov/Archives/edgar/data/{cik}/{nd}/{acc}-index-headers.html', tries=2)
        except urllib.error.HTTPError:
            continue
        if not hdr:
            continue
        seen[acc] = date
        for sid in set(re.findall(rb'<SERIES-ID>\s*(S\d{9})', hdr)):
            add_report(sid.decode(), cik, acc, date)
    print(f'tröst {cik}: {n} rapor başlığı okundu', file=sys.stderr)


def holding_keys(r):
    """Aynı varlık bir raporda sembolle, ötekinde yalnızca adla eşleşebilir: ikisi de anahtar."""
    ks = []
    cusip = r[6] if len(r) > 6 else ''
    if cusip and cusip.strip('0') and cusip.upper() not in ('N/A', 'NA', 'NONE'):
        ks.append(('#' + cusip, r[3]))
    if r[0]:
        ks.append((r[0], r[3]))
    nk = name_key(r[1])
    ks.append((nk.replace(' ', ''), r[3]))
    return ks


def add_changes(out, prev):
    """Her varlığa önceki rapordaki ağırlığı ve adet değişimini ekler; fondan tamamen çıkanları listeler."""
    def group(rows):
        g, idx = [], {}
        for r in rows:
            ks = holding_keys(r)
            i = next((idx[k] for k in ks if k in idx), None)
            if i is None:
                i = len(g)
                g.append([0.0, 0.0, r])
            for k in ks:
                idx.setdefault(k, i)
            g[i][0] += r[2]
            g[i][1] += r[5] or 0
        return g, idx
    pg, pidx = group(prev['_all'])
    ng, nidx = group(out['_all'])
    for r in out['h']:
        ks = holding_keys(r)
        pi = next((pidx[k] for k in ks if k in pidx), None)
        if pi is None:
            r += [None, None]   # yeni giren
            continue
        pp, pb = pg[pi][0], pg[pi][1]
        if not r[0] and pg[pi][2][0]:
            r[0] = pg[pi][2][0]
        bal = ng[next(nidx[k] for k in ks if k in nidx)][1]
        r += [round(pp, 4), round((bal / pb - 1) * 100, 2) if pb > 0 and bal > 0 else None]
    gone = [(pct, r) for pct, _, r in pg if r[3] == 'EC' and pct > 0 and not any(k in nidx for k in holding_keys(r))]
    gone.sort(key=lambda x: -x[0])
    out['gone'] = [[r[0], r[1], round(pct, 4)] for pct, r in gone[:12]]
    out['prevRep'] = prev['rep']


def parse_nport(raw, by_name, by_sym):
    doc = ET.fromstring(raw)
    ns = {'n': 'http://www.sec.gov/edgar/nport'}

    def t(el, path):
        x = el.find(path, ns)
        return (x.text or '').strip() if x is not None and x.text else ''
    gen = doc.find('.//n:genInfo', ns)
    fund = doc.find('.//n:fundInfo', ns)
    rows = []
    for s in doc.iterfind('.//n:invstOrSecs/n:invstOrSec', ns):
        try:
            pct = float(t(s, 'n:pctVal') or 0)
        except ValueError:
            continue
        name = t(s, 'n:name') or t(s, 'n:title')
        tick = ''
        tk = s.find('n:identifiers/n:ticker', ns)
        if tk is not None and tk.get('value'):
            tick = tk.get('value').upper().replace('/', '.').replace(' ', '')
        if tick not in by_sym:
            nk, tk2 = name_key(name), name_key(t(s, 'n:title'))
            tick = by_name.get(nk) or by_name.get(tk2) or by_name.get(nk.replace(' ', '')) or by_name.get(tk2.replace(' ', ''), '')
        try:
            bal = float(t(s, 'n:balance') or 0)
        except ValueError:
            bal = 0
        rows.append([tick, name, round(pct, 4), t(s, 'n:assetCat'), t(s, 'n:payoffProfile'), bal, t(s, 'n:cusip')])
    rows.sort(key=lambda r: -abs(r[2]))
    try:
        net = float(t(fund, 'n:netAssets')) if fund is not None else None
    except ValueError:
        net = None
    return {'reg': t(gen, 'n:regName') if gen is not None else '', 'series': t(gen, 'n:seriesName') if gen is not None else '',
            'rep': t(gen, 'n:repPdDate') if gen is not None else '', 'net': net, 'n': len(rows), 'h': [list(r) for r in rows[:60]], '_all': rows}


def first_trade(sym):
    """Yahoo grafik verisindeki ilk işlem günü (fonun borsada işlem görmeye başladığı tarih)."""
    try:
        req = urllib.request.Request(f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=max&interval=3mo',
                                     headers={'User-Agent': 'Mozilla/5.0 PIYAVEX'})
        with urllib.request.urlopen(req, timeout=20) as r:
            meta = json.loads(r.read())['chart']['result'][0]['meta']
        ft = meta.get('firstTradeDate')
        return dt.datetime.fromtimestamp(ft, dt.timezone.utc).date().isoformat() if ft else None
    except Exception:  # noqa: BLE001 - isteğe bağlı bilgi
        return None


YH = None


def yahoo_assets(sym):
    """N-PORT vermeyen fonlar (SPY, DIA gibi UIT'ler, spot bitcoin/altın fonları) için fon büyüklüğü (Yahoo Finance)."""
    global YH
    if YH is None:
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        op.addheaders = [('User-Agent', 'Mozilla/5.0 PIYAVEX')]
        crumb = ''
        try:
            try:
                op.open('https://fc.yahoo.com', timeout=15)
            except urllib.error.HTTPError:
                pass   # 404 döner ama çerezi verir
            crumb = op.open('https://query1.finance.yahoo.com/v1/test/getcrumb', timeout=15).read().decode().strip()
        except Exception as e:  # noqa: BLE001 - isteğe bağlı bilgi
            print('Yahoo oturumu açılamadı', e, file=sys.stderr)
        YH = (op, crumb)
    op, crumb = YH
    if not crumb:
        return None
    try:
        url = f'https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(sym)}?modules=summaryDetail,defaultKeyStatistics&crumb={urllib.parse.quote(crumb)}'
        r = json.loads(op.open(url, timeout=20).read())['quoteSummary']['result'][0]
        for mod in ('summaryDetail', 'defaultKeyStatistics'):
            v = (r.get(mod) or {}).get('totalAssets')
            if isinstance(v, dict) and v.get('raw'):
                return float(v['raw'])
    except Exception as e:  # noqa: BLE001
        print('Yahoo fon büyüklüğü yok', sym, e, file=sys.stderr)
    return None


def cap_sum(rows, caps):
    """Fonun içindeki şirketlerin toplam piyasa değeri (mn $) ve bunun fon ağırlığının ne kadarını kapsadığı."""
    seen, tot, cov = set(), 0.0, 0.0
    for r in rows:
        if r[3] != 'EC' or r[2] <= 0 or not r[0] or r[0] not in caps:
            continue
        cov += r[2]
        key = caps[r[0]][1]
        if key in seen:
            continue
        seen.add(key)
        tot += caps[r[0]][0]
    return round(tot), round(cov, 1)


def etf_info(us, budget=400, max_age_days=30, only=None):
    ETFD.mkdir(parents=True, exist_ok=True)
    raw = json.loads(get('https://www.sec.gov/files/company_tickers_mf.json'))
    fields = raw['fields']
    series = {}
    for row in raw['data']:
        d = dict(zip(fields, row))
        series.setdefault(norm(str(d['symbol'])), (d['seriesId'], int(d['cik'])))
    by_sym = {r[0] for r in us}
    caps = {r[0]: (r[5] or 0, name_key(r[1]).replace(' ', '') or r[0]) for r in us if r[3] == 'H' and r[5]}   # aynı şirketin iki sınıfı bir kez sayılır
    by_name = {}
    for r in sorted(us, key=lambda r: -(r[5] or 0)):
        if r[3] == 'H':
            by_name.setdefault(name_key(r[1]), r[0])
    for k, v in list(by_name.items()):
        by_name.setdefault(k.replace(' ', ''), v)
    etfs = [r[0] for r in us if r[3] == 'E']
    order = [s for s in POP_ETF if s in set(etfs)] + sorted(set(etfs) - set(POP_ETF))
    if only:
        order = only
    now = dt.datetime.now(dt.timezone.utc)
    done = 0
    for sym in order:
        p = ETFD / f'{norm(sym)}.json'
        if p.exists() and not only:
            try:
                age = now - dt.datetime.fromisoformat(json.loads(p.read_text())['asOf'].replace('Z', '+00:00'))
                if age.days < max_age_days and json.loads(p.read_text()).get('v', 1) >= 5:
                    continue
            except (ValueError, KeyError):
                pass
        if done >= budget or time_up():
            break
        done += 1
        out = {'sym': sym, 'v': 5, 'asOf': now.strftime('%Y-%m-%dT%H:%MZ'), 'first': first_trade(sym)}
        sid, tcik = series.get(norm(sym)) or (None, None)
        out['seriesId'] = sid
        if sid:
            try:
                if not series_ready(sid) and tcik not in SCANNED:
                    SCANNED.add(tcik)
                    pending = [series[norm(x)][0] for x in order if norm(x) in series and series[norm(x)][1] == tcik][:400]
                    scan_trust(tcik, pending)
                hit = series_cache().get(sid)
                if hit and hit[2] >= (dt.date.today() - dt.timedelta(days=WINDOW)).isoformat():
                    xml = get(f'https://www.sec.gov/Archives/edgar/data/{hit[0]}/{hit[1].replace("-", "")}/primary_doc.xml', tries=3)
                    if xml:
                        out.update(parse_nport(xml, by_name, by_sym))
                        out['filed'] = hit[2]
                        if len(hit) > 4:
                            pxml = get(f'https://www.sec.gov/Archives/edgar/data/{hit[0]}/{hit[3].replace("-", "")}/primary_doc.xml', tries=3)
                            if pxml:
                                prev = parse_nport(pxml, by_name, by_sym)
                                if prev['rep'] and prev['rep'] < out['rep']:
                                    add_changes(out, prev)
            except (urllib.error.URLError, TimeoutError, ET.ParseError, ValueError) as e:
                print('ETF atlandı', sym, e, file=sys.stderr)
        if out.get('_all'):
            out['capSum'], out['capCov'] = cap_sum(out['_all'], caps)
        if not out.get('net'):
            a = yahoo_assets(sym)
            if a:
                out['net'], out['netSrc'] = a, 'Yahoo Finance'
        out.pop('_all', None)
        for r in out.get('h', []):
            del r[5:7]   # adet ve CUSIP dosyada gerekmez
        if only:
            print(sym, sid, out.get('reg'), out.get('rep'), out.get('n'), out.get('first'), (out.get('h') or [])[:3], file=sys.stderr)
        p.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    aum = {}
    for f in ETFD.glob('*.json'):
        if f.name.startswith('_'):
            continue
        try:
            d = json.loads(f.read_text())
        except ValueError:
            continue
        if d.get('net'):
            aum[d['sym']] = round(d['net'] / 1e6)   # mn $
    (ETFD / '_aum.json').write_text(json.dumps(aum, separators=(',', ':'), sort_keys=True))
    (ETFD / '_series.json').write_text(json.dumps(series_cache(), separators=(',', ':'), sort_keys=True))
    cut = (dt.date.today() - dt.timedelta(days=WINDOW + 10)).isoformat()
    (ETFD / '_seen.json').write_text(json.dumps({k: v for k, v in seen_headers().items() if v >= cut}, separators=(',', ':'), sort_keys=True))
    print('ETF dosyası güncellendi:', done, file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=5, help='kaç günlük Form 4 taransın')
    ap.add_argument('--backfill', type=int, default=120, help='hiç veri yoksa kaç gün geriye gidilsin')
    ap.add_argument('--only', choices=['insider', 'buyback', 'etf'], help='yalnızca bir bölümü güncelle')
    ap.add_argument('--etfs', default='', help='virgülle ETF sembolleri (deneme için)')
    ap.add_argument('--etf-budget', type=int, default=400)
    ap.add_argument('--etf-minutes', type=float, default=35, help='ETF bölümü en fazla kaç dakika sürsün')
    a = ap.parse_args()
    if not any(p for p in INS.glob('*.json') if not p.name.startswith('_')):
        a.days = max(a.days, a.backfill)
    if not re.search(r'\S+@\S+\.\S+', UA):
        sys.exit('SEC_UA ortam değişkeni gerekli, ör. SEC_UA="PIYAVEX ad@ornek.com"')
    cik, us = load_cik()
    DEADLINE[0] = time.monotonic() + a.etf_minutes * 60
    if a.only in (None, 'etf'):
        etf_info(us, budget=a.etf_budget, only=[s.strip().upper() for s in a.etfs.split(',') if s.strip()] or None)
    if a.only == 'etf':
        return
    if a.only != 'insider':
        frames(cik)
        buybacks(cik, us)
        buyback_top(us)
    if a.only != 'buyback':
        insider(a.days, universe(cik, us))


if __name__ == '__main__':
    main()
