"""Milyarderlerin halka açık şirketlerdeki payları (SEC Form 3/4/5 bildirimlerinden).

Her kişi için SEC'teki kendi kimlik numarası bulunur, son bildirimleri okunur ve
her şirket ve pay sınıfı için en son bildirilen pay adedi alınır. Fiyat ve değer
sitede canlı hesaplanır. Opsiyonlar (türev araçlar) sayılmaz.

Çıktı: data/billionaires.json
Kullanım (yalnızca GitHub iş akışında): SEC_UA="..." python3 -I scripts/billionaires.py
"""
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'billionaires.json'
UA = os.environ.get('SEC_UA', '').strip()

# id, görünen ad, SEC'te aranacak ad, SEC adında geçmesi gereken soyad, kısa açıklama, bilinen diğer varlıklar (değeri hesaba katılmaz)
PEOPLE = [
    ('musk', 'Elon Musk', 'musk elon', 'MUSK', 'Tesla, SpaceX', ['xAI', 'Neuralink', 'The Boring Company']),
    ('bezos', 'Jeff Bezos', 'bezos jeffrey', 'BEZOS', 'Amazon kurucusu', ['Blue Origin', 'The Washington Post', 'Bezos Expeditions yatırımları']),
    ('zuckerberg', 'Mark Zuckerberg', 'zuckerberg mark', 'ZUCKERBERG', 'Meta kurucusu', ['Chan Zuckerberg Initiative', 'gayrimenkuller']),
    ('ellison', 'Larry Ellison', 'ellison lawrence', 'ELLISON', 'Oracle kurucusu', ['Lanai adası', 'Paramount Skydance payı (dolaylı)']),
    ('page', 'Larry Page', 'page lawrence e|page larry|page lawrence', 'PAGE', 'Google kurucu ortağı', ['girişim yatırımları']),
    ('brin', 'Sergey Brin', 'brin sergey', 'BRIN', 'Google kurucu ortağı', ['girişim yatırımları']),
    ('huang', 'Jensen Huang', 'huang jen hsun', 'HUANG', 'NVIDIA kurucusu', []),
    ('saylor', 'Michael Saylor', 'saylor michael', 'SAYLOR', 'Strategy (MicroStrategy) kurucusu', []),
    ('dell', 'Michael Dell', 'dell michael', 'DELL', 'Dell Technologies kurucusu', ['MSD Capital yatırımları']),
    ('knight', 'Phil Knight', 'knight philip', 'KNIGHT', 'Nike kurucu ortağı', []),
    ('amodei', 'Dario Amodei', 'amodei dario', 'AMODEI', 'Anthropic kurucu ortağı', []),
    ('armstrong', 'Brian Armstrong', 'armstrong brian', 'ARMSTRONG', 'Coinbase kurucusu', []),
]

_last = [0.0]


def get(url, tries=4):
    for i in range(tries):
        wait = 0.15 - (time.time() - _last[0])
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


def candidates(q):
    """SEC arama kutusu önerileri, olmazsa EDGAR şirket/kişi araması."""
    out = []
    try:
        raw = get('https://efts.sec.gov/LATEST/search-index?keysTyped=' + urllib.parse.quote(q))
        for h in (json.loads(raw or b'{}').get('hits') or {}).get('hits') or []:
            src = h.get('_source') or {}
            try:
                out.append((int(h.get('_id')), src.get('entity') or ''))
            except (TypeError, ValueError):
                pass
    except Exception as e:  # noqa: BLE001
        print('öneri araması olmadı:', repr(e)[:120], file=sys.stderr)
    if not out:
        try:
            raw = get('https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=' + urllib.parse.quote(q)
                      + '&type=4&dateb=&owner=include&count=40&output=atom') or b''
            for m in re.finditer(rb'<cik>(\d+)</cik>.*?<name>([^<]+)</name>|<name>([^<]+)</name>.*?<cik>(\d+)</cik>', raw, re.S):
                if m.group(1):
                    out.append((int(m.group(1)), m.group(2).decode('utf-8', 'replace')))
                else:
                    out.append((int(m.group(4)), m.group(3).decode('utf-8', 'replace')))
            for m in re.finditer(rb'CIK=(\d{10})[^>]*>[^<]*</a>\s*</td>\s*<td[^>]*>([^<]+)', raw):
                out.append((int(m.group(1)), m.group(2).decode('utf-8', 'replace')))
        except Exception as e:  # noqa: BLE001
            print('EDGAR araması olmadı:', repr(e)[:120], file=sys.stderr)
    return out


def subs(cik):
    raw = get('https://data.sec.gov/submissions/CIK%010d.json' % cik)
    return json.loads(raw) if raw else None


def own_filings(sj, years=4):
    r = ((sj or {}).get('filings') or {}).get('recent') or {}
    cut = (dt.date.today() - dt.timedelta(days=365 * years)).isoformat()
    out = []
    for f, a, d, p in zip(r.get('form', []), r.get('accessionNumber', []), r.get('filingDate', []), r.get('primaryDocument', [])):
        if f in ('3', '4', '5', '3/A', '4/A', '5/A') and d >= cut:
            out.append((d, a, p, f))
    return out


def find_owner(q, sur):
    best = None
    seen = set()
    for cik, nm in [c for qq in q.split('|') for c in candidates(qq)]:
        if cik in seen or sur not in (nm or '').upper():
            continue
        seen.add(cik)
        if len(seen) > 6:
            break
        sj = subs(cik)
        if not sj or sur not in (sj.get('name') or '').upper():
            continue
        fl = own_filings(sj)
        if fl and (best is None or len(fl) > len(best[2])):
            best = (cik, sj.get('name'), fl)
    return best


def txt(el, path):
    x = el.find(path)
    return (x.text or '').strip() if x is not None and x.text else ''


def num(el, path):
    try:
        return float(txt(el, path).replace(',', ''))
    except ValueError:
        return None


def parse(raw):
    m = re.search(rb'<ownershipDocument>.*?</ownershipDocument>', raw or b'', re.S)
    if not m:
        return None
    doc = ET.fromstring(m.group(0))
    icik = int(txt(doc, 'issuer/issuerCik') or 0)
    iname = txt(doc, 'issuer/issuerName')
    isym = txt(doc, 'issuer/issuerTradingSymbol').upper()
    rows = {}
    for tag in ('nonDerivativeTransaction', 'nonDerivativeHolding'):
        for t in doc.iter(tag):
            title = re.sub(r'\s+', ' ', txt(t, 'securityTitle/value'))
            after = num(t, 'postTransactionAmounts/sharesOwnedFollowingTransaction/value')
            if after is None:
                continue
            di = txt(t, 'ownershipNature/directOrIndirectOwnership/value') or 'D'
            nat = re.sub(r'\s+', ' ', txt(t, 'ownershipNature/natureOfOwnership/value'))[:80]
            rows[(title.lower(), di, nat.lower())] = (title, di, nat, after)
    # borsada işlem görmeyen, 1'e 1 dönüştürülebilir pay sınıfları (ör. Class B) ikinci tabloda bildirilir
    for tag in ('derivativeTransaction', 'derivativeHolding'):
        for t in doc.iter(tag):
            title = re.sub(r'\s+', ' ', txt(t, 'securityTitle/value'))
            tl = title.lower()
            if not re.search(r'class [a-z]|series [a-z]', tl) or re.search(r'option|unit|right|warrant|award|note|preferred', tl):
                continue
            px = num(t, 'conversionOrExercisePrice/value')
            if px:
                continue
            after = num(t, 'postTransactionAmounts/sharesOwnedFollowingTransaction/value')
            if after is None:
                continue
            di = txt(t, 'ownershipNature/directOrIndirectOwnership/value') or 'D'
            nat = re.sub(r'\s+', ' ', txt(t, 'ownershipNature/natureOfOwnership/value'))[:80]
            rows[('conv ' + tl, di, nat.lower())] = (title, di, nat, after)
    return icik, iname, isym, rows


def price_ticker(title, sym, tickers):
    t = title.lower()
    ts = set(tickers)
    if 'class c' in t and 'GOOG' in ts:
        return 'GOOG'
    if sym.startswith('BRK') or 'BRK.A' in ts:
        if 'class a' in t:
            return 'BRK.A'
        return 'BRK.B'
    return sym


def main():
    if not re.search(r'\S+@\S+\.\S+', UA):
        sys.exit('SEC_UA gerekli')
    cmap = json.loads((ROOT / 'data' / 'cik.json').read_text())
    by_cik = {}
    for s, c in cmap.items():
        by_cik.setdefault(int(c), []).append(s)
    old = {}
    if OUT.exists():
        try:
            old = {p['id']: p for p in json.loads(OUT.read_text()).get('p', [])}
        except Exception:  # noqa: BLE001
            old = {}
    res = []
    for pid, name, q, sur, desc, other in PEOPLE:
        try:
            o = find_owner(q, sur)
            if not o:
                raise ValueError('SEC kaydı bulunamadı')
            ocik, oname, fl = o
            per = {}
            for d, acc, prim, form in fl[:60]:
                base = prim.split('/')[-1]
                url = 'https://www.sec.gov/Archives/edgar/data/%d/%s/%s' % (ocik, acc.replace('-', ''), base)
                p = parse(get(url))
                if not p:
                    continue
                icik, iname, isym, rows = p
                e = per.setdefault(icik, {'n': iname, 'sym': isym, 'd': d, 'k': {}})
                for k, v in rows.items():
                    if k not in e['k']:
                        e['k'][k] = (v, d)
            hold = []
            cut = (dt.date.today() - dt.timedelta(days=730)).isoformat()
            for icik, e in sorted(per.items(), key=lambda kv: kv[1]['d'], reverse=True):
                if e['d'] < cut:
                    continue
                tick = by_cik.get(icik) or []
                sym = e['sym'] if e['sym'] in tick or not tick else (e['sym'] if e['sym'] else tick[0])
                if not sym or sym in ('NONE', 'N/A'):
                    continue
                cls = {}
                for (title, di, nat, after), d in e['k'].values():
                    pt = price_ticker(title, sym, tick)
                    c = cls.setdefault(pt, {'sh': 0.0, 'd': d, 'dir': 0.0, 't': set()})
                    c['sh'] += after
                    c['t'].add(title)
                    if di == 'D':
                        c['dir'] += after
                    c['d'] = max(c['d'], d)
                for pt, c in cls.items():
                    if c['sh'] < 1 or any(h['s'] == pt for h in hold):
                        continue
                    hold.append({'s': pt, 'n': e['n'], 'sh': round(c['sh']), 'dir': round(c['dir']),
                                 'd': c['d'], 'cls': sorted(c['t'])[:4]})
            if not hold:
                raise ValueError('pay bilgisi çıkmadı')
            res.append({'id': pid, 'n': name, 'desc': desc, 'cik': ocik, 'sec': oname, 'h': hold, 'o': other})
            print('tamam:', name, len(hold), 'şirket', file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print('atlandı:', name, repr(e)[:160], file=sys.stderr)
            if pid in old:
                res.append(old[pid])
    if not res:
        sys.exit('hiç kişi çıkmadı')
    OUT.write_text(json.dumps({'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'p': res},
                              ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
