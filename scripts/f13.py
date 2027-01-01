"""Büyük yatırımcıların portföyleri: SEC 13F-HR raporları (100 milyon $ üstü hisse yöneten herkes her çeyrek bildirir).

Çıktılar:
  data/f13/_list.json   {t, m: [{id, n, d, date, prev, tot, cnt, top: [[ad, sembol, %]]}], buy: [...], sell: [...]}
  data/f13/<id>.json    {id, n, d, date, prev, tot, h: [[ad, sembol, değer $, adet, %, adet değişimi %, durum]], sold: [[ad, sembol, önceki değer $, önceki adet]]}
Durum: y yeni, a artırdı, c azalttı, s aynı. Raporlar çeyrek bitiminden en geç 45 gün sonra verilir; anlık değildir.

SEC, otomatik isteklerde iletişim bilgisi içeren bir User-Agent ister: SEC_UA="PIYAVEX ad@ornek.com" python3 scripts/f13.py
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
OUT = ROOT / 'data' / 'f13'
UA = os.environ.get('SEC_UA', '').strip()
_last = [0.0]

# (kimlik, ad, açıklama, SEC şirket no, adında geçmesi gereken sözcük: yanlış kurumu engeller)
MANAGERS = [
    ('berkshire', 'Berkshire Hathaway (Warren Buffett)', 'Warren Buffett’ın holding şirketi; uzun vadeli değer yatırımı.', 1067983, 'BERKSHIRE'),
    ('scion', 'Scion Asset Management (Michael Burry)', '“The Big Short” ile tanınan Michael Burry’nin fonu.', 1649339, 'SCION'),
    ('pershing', 'Pershing Square (Bill Ackman)', 'Az sayıda büyük hisseye yoğunlaşan aktivist fon.', 1336528, 'PERSHING'),
    ('bridgewater', 'Bridgewater Associates (Ray Dalio)', 'Dünyanın en büyük hedge fonlarından; makro yaklaşım.', 1350694, 'BRIDGEWATER'),
    ('soros', 'Soros Fund Management (George Soros)', 'George Soros’un aile ofisi; makro ve hisse.', 1029160, 'SOROS'),
    ('appaloosa', 'Appaloosa (David Tepper)', 'David Tepper’ın fonu; değer ve fırsat yatırımları.', 1656456, 'APPALOOSA'),
    ('thirdpoint', 'Third Point (Dan Loeb)', 'Dan Loeb’un aktivist fonu.', 1040273, 'THIRD POINT'),
    ('duquesne', 'Duquesne Family Office (Stanley Druckenmiller)', 'Stanley Druckenmiller’ın aile ofisi.', 1536411, 'DUQUESNE'),
    ('baupost', 'Baupost Group (Seth Klarman)', 'Seth Klarman’ın değer yatırımı fonu.', 1061768, 'BAUPOST'),
    ('greenlight', 'Greenlight Capital (David Einhorn)', 'David Einhorn’un değer odaklı fonu.', 1079114, 'GREENLIGHT'),
    ('oaktree', 'Oaktree Capital (Howard Marks)', 'Howard Marks’ın kurduğu yatırım şirketi.', 949509, 'OAKTREE'),
    ('icahn', 'Icahn Capital (Carl Icahn)', 'Carl Icahn’ın aktivist yatırımları.', 921669, 'ICAHN'),
    ('ark', 'ARK Investment (Cathie Wood)', 'Yenilikçi teknoloji odaklı; günlük işlem yapan yönetici.', 1697748, 'ARK'),
    ('himalaya', 'Himalaya Capital (Li Lu)', 'Charlie Munger’ın emanet ettiği değer yatırımcısı Li Lu.', 1709323, 'HIMALAYA'),
    ('gates', 'Gates Vakfı Trust (Bill Gates)', 'Bill ve Melinda Gates Vakfı’nın yatırım fonu.', 1166559, 'GATES'),
    ('tiger', 'Tiger Global (Chase Coleman)', 'Teknoloji ve büyüme odaklı fon.', 1167483, 'TIGER GLOBAL'),
    ('coatue', 'Coatue Management (Philippe Laffont)', 'Teknoloji, medya ve telekom odaklı.', 1135730, 'COATUE'),
    ('tci', 'TCI Fund Management (Chris Hohn)', 'Az sayıda büyük hisse, uzun vadeli aktivist.', 1647251, 'TCI'),
    ('lonepine', 'Lone Pine Capital (Stephen Mandel)', 'Büyüme hisselerine odaklı fon.', 1061165, 'LONE PINE'),
    ('dodge', 'Dodge & Cox', 'San Francisco merkezli değer yatırımcısı.', 200217, 'DODGE'),
    ('renaissance', 'Renaissance Technologies (Jim Simons)', 'Matematik ve algoritma ile işlem yapan efsane fon.', 1037389, 'RENAISSANCE'),
    ('fundsmith', 'Fundsmith (Terry Smith)', 'Kaliteli şirketleri uzun vadede tutan İngiliz fon.', 1569205, 'FUNDSMITH'),
]


def get(url, tries=4):
    for i in range(tries):
        wait = 0.15 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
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


def filings(cik, need):
    j = json.loads(get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json'))
    name = j.get('name', '')
    if need not in name.upper():
        raise ValueError(f'kurum adı uymadı: {name!r}')
    r = j['filings']['recent']
    out = []
    for f, acc, rep in zip(r['form'], r['accessionNumber'], r['reportDate']):
        if f == '13F-HR' and rep and all(o[1] != rep for o in out):
            out.append((acc, rep))
        if len(out) >= 2:
            break
    return name, out


def holdings(cik, acc):
    base = f'https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace("-", "")}/'
    idx = json.loads(get(base + 'index.json'))
    xmls = [x['name'] for x in idx['directory']['item'] if x['name'].lower().endswith('.xml') and 'primary_doc' not in x['name'].lower()]
    H = {}
    for nm in xmls:
        raw = get(base + nm)
        if not raw or b'infoTable' not in raw:
            continue
        root = ET.fromstring(raw)
        for it in root.iter():
            if not it.tag.endswith('infoTable'):
                continue
            g = {c.tag.split('}')[-1]: c for c in it.iter()}
            if g.get('putCall') is not None and (g['putCall'].text or '').strip():
                continue   # opsiyonlar sayılmaz
            cusip = (g['cusip'].text or '').strip() if 'cusip' in g else ''
            try:
                val = float(g['value'].text)
                sh = float(g['sshPrnamt'].text) if 'sshPrnamt' in g else 0
            except (KeyError, TypeError, ValueError):
                continue
            o = H.setdefault(cusip, {'n': (g['nameOfIssuer'].text or '').strip() if 'nameOfIssuer' in g else cusip, 'v': 0.0, 's': 0.0})
            o['v'] += val
            o['s'] += sh
        break
    return H


STOP = re.compile(r'\b(INC|CORP|CORPORATION|CO|COMPANY|LTD|PLC|HOLDINGS?|GROUP|CL|CLASS|COM|NEW|DEL|THE|SA|NV|AG|SE|LP|ADR|SPONSORED|SHS|ORD|A|B|C)\b|[^A-Z0-9 ]')


def norm(s):
    return ' '.join(STOP.sub(' ', (s or '').upper().replace('&', ' AND ')).split())


def ticker_map():
    try:
        rows = json.loads((ROOT / 'data' / 'us.json').read_text())
    except Exception:  # noqa: BLE001
        return {}
    m = {}
    for r in rows:
        k = norm(r[1])
        if k and k not in m:
            m[k] = r[0]
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--max-age', type=float, default=5, help='liste bundan yeniyse (gün) atla')
    a = ap.parse_args()
    if not UA:
        sys.exit('SEC_UA gerekli')
    try:  # milyarderlerin payları (ayrı betik; hatası 13F'yi durdurmaz)
        import subprocess
        subprocess.run([sys.executable, '-I', str(Path(__file__).with_name('billionaires.py'))], timeout=600, check=False)
        subprocess.run([sys.executable, '-I', str(Path(__file__).with_name('us_fin.py'))], timeout=720, check=False)
        # Google için sembol sayfaları: yeni hisse/fon eklenince sayfası yazılır; iş akışının 'git add data' adımı hazırlananları da kaydeder
        if subprocess.run([sys.executable, '-I', str(Path(__file__).with_name('seo_pages.py'))], timeout=300, check=False).returncode == 0:
            subprocess.run(['git', 'add', '-A', 'hisse', 'fon', 'abd', 'sitemap.xml'], cwd=str(Path(__file__).resolve().parent.parent), check=False)
    except Exception as e:  # noqa: BLE001
        print('milyarder betiği çalışmadı:', repr(e)[:160], file=sys.stderr)
    OUT.mkdir(parents=True, exist_ok=True)
    lp = OUT / '_list.json'
    if a.max_age and lp.exists():
        try:
            t = dt.datetime.strptime(json.loads(lp.read_text())['t'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
            if (dt.datetime.now(dt.timezone.utc) - t).days < a.max_age:
                print('13F listesi yeni, atlandı', file=sys.stderr)
                return
        except Exception:  # noqa: BLE001
            pass
    TM = ticker_map()
    tick = lambda n: TM.get(norm(n))  # noqa: E731
    NW = []
    L, agg = [], {}
    for mid, name, desc, cik, need in MANAGERS:
        try:
            _, fl = filings(cik, need)
            if not fl:
                raise ValueError('13F yok')
            cur = holdings(cik, fl[0][0])
            prev = holdings(cik, fl[1][0]) if len(fl) > 1 else {}
        except Exception as e:  # noqa: BLE001
            print('13F atlandı:', name, repr(e)[:160], file=sys.stderr)
            continue
        if not cur:
            continue
        tot = sum(x['v'] for x in cur.values())
        rows = []
        for c, x in sorted(cur.items(), key=lambda kv: -kv[1]['v']):
            p = prev.get(c)
            if not prev:
                st, ch = 's', None
            elif not p or not p['s']:
                st, ch = 'y', None
            else:
                ch = (x['s'] / p['s'] - 1) * 100
                st = 'a' if ch > 0.5 else 'c' if ch < -0.5 else 's'
            rows.append([x['n'], tick(x['n']), round(x['v']), round(x['s']), round(x['v'] / tot * 100, 2), None if ch is None else round(ch, 1), st])
            if st in ('y', 'a', 'c'):
                g = agg.setdefault(c, {'n': x['n'], 't': tick(x['n']), 'b': [], 's': []})
                (g['b'] if st in ('y', 'a') else g['s']).append(mid)
        sold = [[p['n'], tick(p['n']), round(p['v']), round(p['s'])] for c, p in sorted(prev.items(), key=lambda kv: -kv[1]['v']) if c not in cur]
        for c, p in prev.items():
            if c not in cur:
                agg.setdefault(c, {'n': p['n'], 't': tick(p['n']), 'b': [], 's': []})['s'].append(mid)
        NW.extend([r[0], r[1], mid, r[2], r[4], r[6], r[5], fl[0][1]] for r in rows if (r[6] == 'y' or (r[6] == 'a' and (r[5] or 0) >= 10)) and r[2] >= 5e6)
        rec = {'id': mid, 'n': name, 'd': desc, 'date': fl[0][1], 'prev': fl[1][1] if len(fl) > 1 else None, 'tot': round(tot), 'h': rows[:300], 'sold': sold[:100]}
        (OUT / f'{mid}.json').write_text(json.dumps(rec, ensure_ascii=False, separators=(',', ':')))
        L.append({'id': mid, 'n': name, 'd': desc, 'date': rec['date'], 'prev': rec['prev'], 'tot': rec['tot'], 'cnt': len(rows),
                  'nb': sum(r[6] == 'y' for r in rows), 'ns': len(sold), 'top': [[r[0], r[1], r[4]] for r in rows[:5]]})
        print('13F:', name, fl[0][1], len(rows), 'hisse', file=sys.stderr)
    nw = sorted(NW, key=lambda r: -(r[3] if r[5] == 'y' else r[3] * r[6] / (100 + r[6])))[:80]  # eklenen tutara göre
    buy = sorted(agg.values(), key=lambda g: -len(g['b']))
    sell = sorted(agg.values(), key=lambda g: -len(g['s']))
    lp.write_text(json.dumps({'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'm': L,
                              'buy': [[g['n'], g['t'], g['b']] for g in buy if len(g['b']) >= 2][:25],
                              'sell': [[g['n'], g['t'], g['s']] for g in sell if len(g['s']) >= 2][:25], 'nw': nw}, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
