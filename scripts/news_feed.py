"""Türkçe ekonomi / borsa / kripto haberlerini RSS'ten ve YouTube kanalının son videolarını toplar.

Çıktılar (--out klasörüne):
  news.json  {t, items: [{h: başlık, u: bağlantı, s: kaynak, d: unix saniye, i: görsel, a: [alanlar]}]}
  yt.json    {t, ch: kanal kimliği, items: [{id, h: başlık, d: unix saniye}]}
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
            if kind != 'k':
                a.append('g')
            if img.startswith('//'):
                img = 'https:' + img
            items.append({'h': t[:220], 'u': u, 's': src, 'd': d, 'i': img if img.startswith('https://') else '', 'a': a})
            n += 1
        print(f'{src}: {n} haber', file=sys.stderr)
    if not ok:
        print('hiçbir haber kaynağı açılmadı, news.json korunuyor', file=sys.stderr)
        return
    items.sort(key=lambda x: -x['d'])
    # her alan için yeterli haber kalsın diye toplamı sınırla
    keep, cnt = [], {}
    for x in items:
        tags = x['a']
        if len(keep) < 160 or any(cnt.get(k, 0) < 40 for k in tags):
            keep.append(x)
            for k in tags:
                cnt[k] = cnt.get(k, 0) + 1
        if len(keep) >= 300:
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    news(out)
    youtube(out)


if __name__ == '__main__':
    main()
