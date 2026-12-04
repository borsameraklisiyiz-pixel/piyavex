"""SEC EDGAR verilerini PIYAVEX için hazırlar.

  data/cik.json            sembol -> SEC şirket numarası (CIK)
  data/insider/SYM.json    şirket yöneticilerinin alım-satımları (Form 4), son 365 gün
  data/insider/_son.json   son 30 günün en büyük yönetici alımları ve satışları
  data/sec/SYM.json        şirketin kendi hisse geri alımı, hisse satışı ve hisse sayısı (10-K/10-Q)
  data/sec/_frames.json    yıllık "en çok geri alan / satan" sıralaması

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
import urllib.error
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
                if age.days < max_age_days:
                    continue
            except (ValueError, KeyError):
                pass
        if done >= budget:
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=5, help='kaç günlük Form 4 taransın')
    ap.add_argument('--backfill', type=int, default=120, help='hiç veri yoksa kaç gün geriye gidilsin')
    ap.add_argument('--only', choices=['insider', 'buyback'], help='yalnızca bir bölümü güncelle')
    a = ap.parse_args()
    if not any(p for p in INS.glob('*.json') if not p.name.startswith('_')):
        a.days = max(a.days, a.backfill)
    if not re.search(r'\S+@\S+\.\S+', UA):
        sys.exit('SEC_UA ortam değişkeni gerekli, ör. SEC_UA="PIYAVEX ad@ornek.com"')
    cik, us = load_cik()
    if a.only != 'insider':
        frames(cik)
        buybacks(cik, us)
    if a.only != 'buyback':
        insider(a.days, universe(cik, us))


if __name__ == '__main__':
    main()
