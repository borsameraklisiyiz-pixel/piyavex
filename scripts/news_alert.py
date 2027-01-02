"""Önemli haber bildirimi: news.json'daki başlıklardan piyasayı etkileyebilecek olanları Telegram'a gönderir.
Önem = konu ağırlığı (faiz kararı, merkez bankası altın, bitcoin/kuantum, sert hareket, savaş...) + kaç farklı kaynağın aynı haberi verdiği.
Gönderilenler live/nwal.json'da tutulur (yalnız başlık özetleri, kişisel veri yok). İlk çalışmada mevcut haberler gönderilmeden işaretlenir.
Kullanım: python3 -I scripts/news_alert.py --out live   (TELEGRAM_TOKEN, TELEGRAM_CHAT ortam değişkenleri)"""
import hashlib
import html
import json
import os
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

# (ad, simge, ağırlık, kalıp): ağırlık 3 = tek kaynak yeter, 2 = en az 2 kaynak, 1 = en az 3 kaynak
TOPICS = [
    ('Faiz kararı', '🏦', 3, r'faiz(i)? (karar|indir|art[ıi]r|sabit)|politika faizi|PPK|FOMC|rate (cut|hike|decision)|cuts? rates|raises? rates|holds? rates'),
    ('Merkez bankası', '🏛️', 2, r'\bFed\b|Powell|TCMB|Karahan|Merkez Bankas|ECB|Lagarde|BoJ|central bank'),
    ('Altın', '🥇', 2, r'(merkez bank|central bank).{0,40}(alt[ıi]n|gold)|(alt[ıi]n|gold).{0,40}(merkez bank|central bank)|alt[ıi]n.{0,25}(rekor|tarihi)|gold.{0,25}record'),
    ('Bitcoin', '🪙', 2, r'bitcoin|\bBTC\b|ethereum|kripto|crypto'),
    ('Kuantum', '⚛️', 2, r'kuantum|quantum'),
    ('Enflasyon / veri', '🧾', 2, r'enflasyon (rakam|veri|açıkland)|TÜFE|\bCPI\b|\bPCE\b|tar[ıi]m d[ıi]ş[ıi]|nonfarm|payrolls|işsizlik oran|büyüme rakam|GDP'),
    ('Sert hareket', '⚡', 2, r'rekor|tarihi zirve|çöktü|çakıldı|sert (düş|yüksel|sat)|devre kesici|crash|plunge|tumble|soar|surge|all-time high|record high|sell-?off'),
    ('Jeopolitik', '🌍', 1, r'savaş|saldır|füze|ateşkes|yaptırım|işgal|\bwar\b|strikes?\b|missile|ceasefire|sanction|invasion'),
    ('Ticaret / tarife', '📦', 2, r'tarife|gümrük vergi|tariff|trade war|ticaret savaş'),
    ('Türkiye ekonomi', '🇹🇷', 2, r'Şimşek|BDDK|SPK|kredi not|Moody|Fitch|S&P Global|asgari ücret|vergi paketi|kur korumal'),
    ('Trump', '🇺🇸', 2, r'Trump|Beyaz Saray|White House'),
    ('Borsa', '📈', 1, r'Borsa İstanbul|BIST ?100|Wall Street|Nasdaq|S&P 500|Dow Jones|stocks?\b|borsa'),
]
STOP = set('ve ile bir bu da de için olarak sonra gibi daha en çok the a an of to in on for and is as at by with from after over its says said new'.split())
MAX_PER_RUN, MAX_PER_DAY = 3, 18
WEAK = {'Bitcoin', 'Merkez bankası', 'Borsa', 'Jeopolitik'}   # yalnız bunlar varsa en az 3 kaynak gerekir
ROUTINE = r'(karışık|yükselişle|düşüşle|ekside|artıda|yatay|sakin|pozitif|negatif)( seyirle)? (açıldı|başladı|kapandı|kapattı|tamamladı)|güne .{0,20}başladı|günün özeti|piyasalarda (bugün|gün)|günü .{0,15}(tamamladı|kapattı)|(opens?|closes?|ends?) (mixed|higher|lower)|things to watch|what to watch|canlı blog|live updates'


def norm(t):
    t = t.lower().replace('i̇', 'i')
    return [w for w in re.findall(r'[a-zçğıöşü0-9%$]+', t) if len(w) > 2 and w not in STOP]


def sim(a, b):
    A, B = set(a), set(b)
    return len(A & B) / max(1, min(len(A), len(B)))


def news_chat():
    """Bot kanala eklenince kanal kimliğini tgcfg dalına yazar."""
    try:
        return urllib.request.urlopen('https://raw.githubusercontent.com/' + os.environ.get('GITHUB_REPOSITORY', 'borsameraklisiyiz-pixel/piyavex') + '/tgcfg/news_chat.txt?t=' + str(int(time.time())), timeout=15).read().decode().strip()
    except Exception:  # noqa: BLE001
        return ''


def send(text):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_NEWS_CHAT') or news_chat()).strip()
    if not tok or not chat:
        print('Haber kanalı ayarı yok; gönderilmedi.')
        return False
    data = urllib.parse.urlencode({'chat_id': chat, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': 'false'}).encode()
    urllib.request.urlopen('https://api.telegram.org/bot' + tok + '/sendMessage', data=data, timeout=30).read()
    return True


def main(out, dry=False):
    try:
        items = json.loads((out / 'news.json').read_text()).get('items') or []
    except (OSError, ValueError):
        print('haber yok'); return
    sf = out / 'nwal.json'
    first = not sf.exists()
    try:
        st = json.loads(sf.read_text()) if not first else {}
    except ValueError:
        st = {}
    sent = st.get('s') or {}            # özet -> gönderim zamanı
    now = time.time()
    sent = {k: v for k, v in sent.items() if now - v < 3 * 86400}
    day = [v for v in (st.get('m') or []) if now - v < 86400]  # gerçekten gönderilen mesajların zamanları
    recent = [x for x in items if now - (x.get('d') or 0) < 3 * 3600 and x.get('h')]
    toks = [norm(x['h']) for x in recent]
    # aynı olayı veren haberleri kümele
    seen, clusters = set(), []
    for i, x in enumerate(recent):
        if i in seen:
            continue
        grp = [i] + [j for j in range(i + 1, len(recent)) if j not in seen and sim(toks[i], toks[j]) >= 0.5]
        seen.update(grp)
        clusters.append(grp)
    cand = []
    for g in clusters:
        X = [recent[i] for i in g]
        txt = ' '.join(x['h'] for x in X)
        hit = [(n, ic, w) for n, ic, w, rx in TOPICS if re.search(rx, txt, re.I)]
        if not hit:
            continue
        if re.search(ROUTINE, txt, re.I) and not any(h[0] in ('Sert hareket', 'Faiz kararı') for h in hit):
            continue
        srcs = len({x.get('s') for x in X})
        w = max(h[2] for h in hit)
        need = {3: 1, 2: 2, 1: 3}[w]
        if srcs < need and not (len(hit) >= 2 and srcs >= need - 1 and w >= 2):
            continue
        if all(h[0] in WEAK for h in hit) and srcs < 3:
            continue
        tr = [x for x in X if 'e' not in (x.get('a') or [])]
        if not tr:
            continue  # yalnız İngilizce kaynaklarda: Türkçe karşılığı gelince gönderilir
        rep = min(tr, key=lambda x: x.get('d') or 0)
        key = hashlib.sha1(' '.join(sorted(set(toks[g[0]]))[:12]).encode()).hexdigest()[:12]
        if key in sent or any(hashlib.sha1(' '.join(sorted(set(norm(x['h'])))[:12]).encode()).hexdigest()[:12] in sent for x in X):
            continue
        cand.append((w * 10 + srcs * 3 + len(hit), key, rep, hit, srcs, X))
    cand.sort(key=lambda c: -c[0])
    n_sent = 0
    ch = (os.environ.get('TELEGRAM_NEWS_CHAT') or news_chat()).strip()
    if ch and st.get('w') != ch and not dry:  # kanal yeni bağlandı: bir kez hoş geldin
        try:
            if send('📰 <b>Sinanla Finans · Önemli haberler</b>\n\nPiyasayı etkileyebilecek haberler (faiz kararları, merkez bankaları, altın, Bitcoin, kuantum, sert hareketler, jeopolitik) birkaç kaynak teyit ettikçe buraya düşecek.\n\nhttps://sinanlafinans.web.app\n<i>Yatırım tavsiyesi değildir.</i>'):
                st['w'] = ch
        except Exception as e:  # noqa: BLE001
            print('hoş geldin gönderilemedi:', type(e).__name__)
    for sc, key, rep, hit, srcs, X in cand:
        if not first and (n_sent >= MAX_PER_RUN or len(day) >= MAX_PER_DAY):
            continue  # sınır doldu: işaretleme, sonraki çalışmada yine aday olsun
        for x in X:  # kümedeki tüm başlıklar bir daha gönderilmesin
            sent[hashlib.sha1(' '.join(sorted(set(norm(x['h'])))[:12]).encode()).hexdigest()[:12]] = now if not first else 0
        sent[key] = now if not first else 0
        if first:
            continue
        tags = ' · '.join(f'{ic} {n}' for n, ic, _ in hit[:3])
        others = sorted({x.get('s') for x in X if x.get('s') != rep.get('s')})
        msg = (f"📰 <b>ÖNEMLİ HABER</b> · {html.escape(tags)}\n\n<b>{html.escape(rep['h'])}</b>\n\n"
               f"Kaynak: {html.escape(rep.get('s') or '')}" + (f" (+{len(others)} kaynak daha: {html.escape(', '.join(others[:3]))})" if others else '') + "\n"
               f"{html.escape(rep.get('u') or '')}")
        if dry:
            print(msg, '\n---'); n_sent += 1; continue
        try:
            if send(msg):
                n_sent += 1; day.append(now)
        except Exception as e:  # noqa: BLE001
            print('gönderilemedi:', type(e).__name__)
    sf.write_text(json.dumps({'t': int(now), 's': sent, 'w': st.get('w'), 'm': [int(v) for v in day]}, separators=(',', ':')))
    print(f'önemli haber: {len(cand)} aday, {n_sent} gönderildi' + (' (ilk çalışma: yalnız işaretlendi)' if first else ''))


if __name__ == '__main__':
    o = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live')
    main(o, dry='--dry' in sys.argv)
    try:  # petrol teknik sinyali (ayrı betik; hatası haber bildirimini etkilemez)
        import subprocess
        subprocess.run([sys.executable, '-I', str(pathlib.Path(__file__).with_name('oil_alert.py')), '--out', str(o)] + (['--dry'] if '--dry' in sys.argv else []), timeout=60, check=False)
    except Exception as e:  # noqa: BLE001
        print('petrol bildirimi çalışmadı:', repr(e)[:160], file=sys.stderr)
