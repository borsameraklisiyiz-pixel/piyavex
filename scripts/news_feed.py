"""Türkçe ekonomi / borsa / kripto haberlerini RSS'ten ve YouTube kanalının son videolarını toplar.

Çıktılar (--out klasörüne):
  news.json  {t, items: [{h: başlık, u: bağlantı, s: kaynak, d: unix saniye, i: görsel, a: [alanlar]}]}
  yt.json    {t, ch: kanal kimliği, items: [{id, h: başlık, d: unix saniye}]}
  uz.json    {t, ids: {tutamak: kanal}, items: [{p: kişi, g: tr|w, id: video ya da u: yazı bağlantısı, h, d}], fix: kalıcı kaynaklar}
Bir kaynak açılmazsa atlanır; hepsi açılmazsa eski dosya korunur.
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timedelta, timezone
from pathlib import Path

UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
YT_CHANNEL = 'UCodVSw4_jStoPQj2ehvB5YQ'   # youtube.com/@Sinanlafinans

# (kaynak adı, adres, tür): 'g' genel ekonomi, 'k' kripto, 'h' hisse/borsa
FEEDS = [
    ('Anadolu Ajansı', 'https://www.aa.com.tr/tr/rss/default?cat=ekonomi', 'g'),
    ('Bloomberg HT', 'https://www.bloomberght.com/rss', 'g'),
    ('Dünya', 'https://www.dunya.com/rss?dunya', 'g'),
    ('Habertürk', 'https://www.haberturk.com/rss/ekonomi.xml', 'g'),
    ('NTV', 'https://www.ntv.com.tr/ekonomi.rss', 'g'),
    ('TRT Haber', 'https://www.trthaber.com/ekonomi_articles.rss', 'g'),
    ('Ekonomim', 'https://www.ekonomim.com/rss', 'g'),
    ('Investing.com', 'https://tr.investing.com/rss/news.rss', 'g'),
    ('Investing.com', 'https://tr.investing.com/rss/news_25.rss', 'h'),
    ('Koin Bülteni', 'https://koinbulteni.com/feed', 'k'),
    ('BTCHaber', 'https://www.btchaber.com/feed/', 'k'),
    ('CoinTürk', 'https://coin-turk.com/feed', 'k'),
    # dünya basını: Türkçe yayın yapan uluslararası kurumlar ('w') ve İngilizce kaynaklar ('e'); yalnız başlık ve bağlantı
    ('BBC Türkçe', 'https://feeds.bbci.co.uk/turkce/rss.xml', 'w'),
    ('DW Türkçe', 'https://rss.dw.com/rdf/rss-tur-all', 'w'),
    ('BBC News', 'https://feeds.bbci.co.uk/news/business/rss.xml', 'e'),
    ('BBC News', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'e'),
    ('The Guardian', 'https://www.theguardian.com/uk/business/rss', 'e'),
    ('CNBC', 'https://www.cnbc.com/id/100003114/device/rss/rss.html', 'e'),
]

KW = {
    'us': r'\bABD\b|Wall Street|\bFed\b|Fed\'|Nasdaq|S&P|Dow Jones|New York borsa|Amerikan|Powell|Nvidia|Apple|Tesla|Microsoft|Amazon|Alphabet|Google|Meta\b|\bETF|Trump|Hazine tahvil',
    'kripto': r'[Bb]itcoin|\bBTC\b|[Kk]ripto|Ethereum|\bETH\b|Solana|\bXRP\b|Binance|[Ss]tablecoin|[Aa]ltcoin|[Bb]lokzincir',
    'bist': r'Borsa İstanbul|\bBIST\b|BIST ?100|BIST ?30|\bhisse|\bKAP\b|temettü|bedelsiz|halka arz|SPK\b|[Bb]orsa',
    'fon': r'\b[Ff]on(u|lar|ları|larda|ların|un)?\b|\bBYF\b|TEFAS|[Aa]ltın|[Gg]ümüş|[Dd]öviz|[Dd]olar|[Ee]uro\b|[Ff]aiz|[Ee]nflasyon|Merkez Bankası|TCMB',
}
KW = {k: re.compile(v) for k, v in KW.items()}
# ekonomi dışı bölümler (sağlık, yaşam, spor, magazin…)
OFF = re.compile(r'/(yasam|saglik|foto-?galeri|video-?galeri|galeri|magazin|spor|kultur|kultur-sanat|otomobil|otomotiv|astroloji|burc|yemek|seyahat|egitim|kadin|cocuk|ozel-haber/yasam)(/|-|$)', re.I)


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*', 'Accept-Language': 'tr'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def clean(s):
    s = re.sub(r'<[^>]+>', ' ', html.unescape(s or ''))
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def when(s):
    s = (s or '').strip()
    if not s:
        return 0
    try:
        return int(parsedate_to_datetime(s).timestamp())
    except Exception:  # noqa: BLE001
        pass
    try:
        d = datetime.fromisoformat(s.replace('Z', '+00:00'))
        if d.tzinfo is None:
            d = d.replace(tzinfo=timezone(timedelta(hours=3)))
        return int(d.timestamp())
    except Exception:  # noqa: BLE001
        return 0


def local(tag):
    return tag.rsplit('}', 1)[-1].lower()


def parse_feed(raw):
    """RSS 2.0 ve Atom: [(başlık, bağlantı, zaman, görsel, özet)]"""
    raw = re.sub(rb'^[^<]+', b'', raw)
    root = ET.fromstring(raw)
    out = []
    for it in root.iter():
        if local(it.tag) not in ('item', 'entry'):
            continue
        t = u = d = img = desc = ''
        for c in it:
            n = local(c.tag)
            if n == 'title':
                t = c.text or ''
            elif n == 'link':
                u = (c.text or '').strip() or c.get('href', '') if not u else u
            elif n in ('pubdate', 'published', 'updated', 'date') and not d:
                d = c.text or ''
            elif n in ('enclosure', 'content', 'thumbnail') and not img:
                ty, src = c.get('type', ''), c.get('url', '')
                if src and (ty.startswith('image') or n == 'thumbnail' or re.search(r'\.(jpe?g|png|webp)(\?|$)', src, re.I)):
                    img = src
                for g in c:
                    if local(g.tag) == 'thumbnail' and g.get('url') and not img:
                        img = g.get('url')
            elif n == 'image' and not img:
                img = (c.text or '').strip() or c.get('url', '')
            elif n in ('description', 'summary', 'encoded') and not desc:
                desc = c.text or ''
        if not img and desc:
            m = re.search(r'<img[^>]+src=["\']([^"\']+)', html.unescape(desc))
            if m:
                img = m.group(1)
        out.append((clean(t), u.strip(), when(d), img.strip(), clean(desc)[:400]))
    return out


def news(out: Path):
    now = int(time.time())
    items, seen, ok = [], set(), 0
    for src, url, kind in FEEDS:
        try:
            rows = parse_feed(get(url))
            ok += 1
        except Exception as e:  # noqa: BLE001
            print(f'haber kaynağı açılmadı: {src} {url}: {e!r:.160}', file=sys.stderr)
            continue
        n = 0
        for t, u, d, img, desc in rows:
            if not t or not u.startswith('http') or OFF.search(u):
                continue
            key = re.sub(r'\W+', '', t.lower())[:80]
            if key in seen or u in seen:
                continue
            if d > now + 3600:
                d = now
            if not d or d < now - 4 * 86400:
                continue
            seen.add(key)
            seen.add(u)
            txt = t + ' ' + desc
            a = [k for k, rx in KW.items() if rx.search(txt)]
            if kind == 'k' and 'kripto' not in a:
                a.append('kripto')
            if kind == 'h' and 'us' not in a:
                a.append('us')
            if kind == 'w':
                a.append('w')
            elif kind == 'e':
                a = ['e']
            elif kind != 'k':
                a.append('g')
            if img.startswith('//'):
                img = 'https:' + img
            items.append({'h': t[:220], 'u': u, 's': src, 'd': d, 'i': img if img.startswith('https://') else '', 'a': a})
            n += 1
        print(f'{src}: {n} haber', file=sys.stderr)
    if not ok:
        print('hiçbir haber kaynağı açılmadı, news.json korunuyor', file=sys.stderr)
        return
    # dünün gündemi için önceki dosyadaki son 50 saatin haberlerini de tut
    try:
        seen = {x['u'] for x in items}
        lim = datetime.now(timezone.utc).timestamp() - 50 * 3600
        for x in json.loads((out / 'news.json').read_text()).get('items') or []:
            if x.get('u') and x['u'] not in seen and (x.get('d') or 0) > lim:
                items.append(x); seen.add(x['u'])
    except (OSError, ValueError):
        pass
    items.sort(key=lambda x: -x['d'])
    # her alan için yeterli haber kalsın diye toplamı sınırla
    keep, cnt = [], {}
    for x in items:
        tags = x['a']
        if len(keep) < 420 or any(cnt.get(k, 0) < 40 for k in tags):
            keep.append(x)
            for k in tags:
                cnt[k] = cnt.get(k, 0) + 1
        if len(keep) >= 520:
            break
    (out / 'news.json').write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'items': keep}, ensure_ascii=False, separators=(',', ':')))
    print('haberler:', len(keep), {k: cnt[k] for k in sorted(cnt)}, file=sys.stderr)


def youtube(out: Path):
    try:
        root = ET.fromstring(get(f'https://www.youtube.com/feeds/videos.xml?channel_id={YT_CHANNEL}'))
    except Exception as e:  # noqa: BLE001
        print('YouTube akışı açılmadı:', repr(e)[:200], file=sys.stderr)
        return
    vids = []
    for en in root:
        if local(en.tag) != 'entry':
            continue
        v = {'id': '', 'h': '', 'd': 0}
        for c in en:
            n = local(c.tag)
            if n == 'videoid':
                v['id'] = (c.text or '').strip()
            elif n == 'title':
                v['h'] = clean(c.text)
            elif n == 'published':
                v['d'] = when(c.text)
        if re.fullmatch(r'[\w-]{11}', v['id']):
            vids.append(v)
    if not vids:
        print('YouTube akışında video yok, yt.json korunuyor', file=sys.stderr)
        return
    (out / 'yt.json').write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'ch': YT_CHANNEL, 'items': vids[:15]}, ensure_ascii=False, separators=(',', ':')))
    print('YouTube:', len(vids), 'video', file=sys.stderr)


# Ünlü analist ve yatırımcılar. Her kişi için YouTube tutamakları (ilk açılan kullanılır) ve/veya yazı akışı.
# Yalnızca başlık, tarih ve bağlantı gösterilir; içerik kopyalanmaz.
UZ = [
    # (kişi, grup, [YouTube tutamakları], RSS adresi)
    ('Mahfi Eğilmez', 'tr', [], 'https://www.mahfiegilmez.com/feeds/posts/default?alt=rss'),
    ('İslam Memiş', 'tr', ['@islammemis', '@IslamMemis'], ''),
    ('Evren Devrim Zelyut', 'tr', ['@EvrenDevrimZelyut', '@evrendevrimzelyut'], ''),
    ('Mert Başaran', 'tr', ['@MertBasaran', '@mertbasaran', '@MertBasaranTV'], ''),
    ('Berk Dinçtürk', 'tr', ['@BerkDincturk', '@berkdincturk'], ''),
    ('Ray Dalio', 'w', ['@principlesbyraydalio', '@RayDalio'], ''),
    ('Cathie Wood (ARK Invest)', 'w', ['@ARKInvest2015', '@arkinvest'], ''),
    ('Howard Marks (Oaktree)', 'w', ['@OaktreeCapital', '@oaktreecapitalmanagement'], ''),
    ('Bridgewater Associates', 'w', ['@BridgewaterAssociates', '@bridgewater'], ''),
]
UZ_FIX = [
    {'p': 'Warren Buffett', 'h': 'Berkshire Hathaway hissedar mektupları (1977’den bugüne)', 'u': 'https://www.berkshirehathaway.com/letters/letters.html'},
    {'p': 'Warren Buffett', 'h': 'Berkshire genel kurul videoları arşivi', 'u': 'https://buffett.cnbc.com/'},
    {'p': 'Howard Marks', 'h': 'Oaktree memoları: piyasa ve risk üzerine notlar', 'u': 'https://www.oaktreecapital.com/insights/memos'},
    {'p': 'Ray Dalio', 'h': 'Principles: makaleler ve analizler', 'u': 'https://www.principles.com/'},
    {'p': 'Cathie Wood', 'h': 'ARK Invest araştırma ve analizleri', 'u': 'https://www.ark-invest.com/research'},
]


UZ_KEY = {'Selçuk Geçer': 'gecer', 'İslam Memiş': 'memis', 'Mert Başaran': 'basaran', 'Berk Dinçtürk': 'dincturk',
          'Evren Devrim Zelyut': 'zelyut', 'Ray Dalio': 'dalio|principles', 'Cathie Wood (ARK Invest)': 'ark',
          'Howard Marks (Oaktree)': 'oaktree', 'Bridgewater Associates': 'bridgewater'}


def fold(t):
    return t.lower().translate(str.maketrans('çğıöşüâîû', 'cgiosuaiu')).replace('i̇', 'i')


def yt_channel(handle, name=''):
    raw = get('https://www.youtube.com/' + handle).decode('utf-8', 'replace')
    # yanlış kişinin kanalı gelmesin: kanal adı kişinin adını içermeli
    tm = re.search(r'<meta property="og:title" content="([^"]*)"', raw) or re.search(r'<title>([^<]*)</title>', raw)
    key = UZ_KEY.get(name, '')
    if key and not (tm and re.search(key, fold(html.unescape(tm.group(1))))):
        print('kanal adı uyuşmadı:', name, handle, (tm.group(1) if tm else '')[:60], file=sys.stderr)
        return ''
    m = re.search(r'"externalId":"(UC[\w-]{22})"', raw) or re.search(r'youtube\.com/channel/(UC[\w-]{22})', raw) or re.search(r'"channelId":"(UC[\w-]{22})"', raw)
    return m.group(1) if m else ''


def yt_feed(ch):
    root = ET.fromstring(get(f'https://www.youtube.com/feeds/videos.xml?channel_id={ch}'))
    vids = []
    for en in root:
        if local(en.tag) != 'entry':
            continue
        v = {'id': '', 'h': '', 'd': 0}
        for c in en:
            n = local(c.tag)
            if n == 'videoid':
                v['id'] = (c.text or '').strip()
            elif n == 'title':
                v['h'] = clean(c.text)
            elif n == 'published':
                v['d'] = when(c.text)
        if re.fullmatch(r'[\w-]{11}', v['id']) and '#shorts' not in v['h'].lower():
            vids.append(v)
    return vids


def experts(out: Path):
    f = out / 'uz.json'
    old = {}
    try:
        old = json.loads(f.read_text())
    except Exception:  # noqa: BLE001
        old = {}
    ids = dict(old.get('ids') or {})
    prev = {}
    for it in old.get('items') or []:
        prev.setdefault(it.get('p'), []).append(it)
    items, ok = [], 0
    for name, grp, handles, rss in UZ:
        got = []
        if rss:
            try:
                for t, u, d, _img, _ds in parse_feed(get(rss))[:6]:
                    if t and u.startswith('https://'):
                        got.append({'p': name, 'g': grp, 'u': u, 'h': t, 'd': d})
            except Exception as e:  # noqa: BLE001
                print('uzman akışı açılmadı:', name, repr(e)[:120], file=sys.stderr)
        for hd in handles:
            ch = ids.get(hd, '')
            try:
                if not ch:
                    ch = yt_channel(hd, name)
                    if ch:
                        ids[hd] = ch
                if not ch:
                    continue
                for v in yt_feed(ch)[:6]:
                    got.append({'p': name, 'g': grp, 'id': v['id'], 'h': v['h'], 'd': v['d'], 'c': hd})
                if got:
                    break
                # videosu olmayan kanal (büyük ihtimalle yanlış kişi): sıradaki adresi dene
                print('uzman kanalında video yok:', name, hd, ch, file=sys.stderr)
                ids.pop(hd, None)
            except Exception as e:  # noqa: BLE001
                print('uzman YouTube açılmadı:', name, hd, repr(e)[:120], file=sys.stderr)
            time.sleep(0.5)
        if got:
            ok += 1
        else:
            got = prev.get(name, [])
        items += got
    if not items:
        print('uzman içeriği yok, uz.json korunuyor', file=sys.stderr)
        return
    items.sort(key=lambda x: -x.get('d', 0))
    f.write_text(json.dumps({'t': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'ids': ids, 'items': items[:120], 'fix': UZ_FIX},
                            ensure_ascii=False, separators=(',', ':')))
    print('uzmanlar:', ok, 'kişi,', len(items), 'içerik', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    news(out)
    youtube(out)
    try:
        experts(out)
    except Exception as e:  # noqa: BLE001
        print('uzmanlar atlandı:', repr(e)[:200], file=sys.stderr)


if __name__ == '__main__':
    main()
