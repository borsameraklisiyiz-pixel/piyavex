"""Petrol (WTI ve Brent) teknik sinyal bildirimi: günlük grafikte 4 koşulun hepsi YENİ sağlandığında ya da
bozulduğunda Telegram'a (TELEGRAM_CHAT) mesaj gönderir. Kaynak: TradingView tarayıcısı (vadeli kontrat, gecikmeli).
Durum <out>/oilal.json dosyasında tutulur. Yatırım tavsiyesi değildir; açık kurallı teknik durum bildirimidir.
Kullanım: python3 -I scripts/oil_alert.py --out live [--dry]"""
import json, os, pathlib, sys, time, urllib.parse, urllib.request

SYMS = {'NYMEX:CL1!': 'WTI ham petrol', 'ICEEUR:BRN1!': 'Brent petrol'}
COLS = ['close', 'change', 'RSI', 'EMA20', 'EMA50', 'MACD.macd', 'MACD.signal', 'Recommend.All']


def scan():
    body = json.dumps({'symbols': {'tickers': list(SYMS)}, 'columns': COLS}).encode()
    rq = urllib.request.Request('https://scanner.tradingview.com/futures/scan', body, {'Content-Type': 'application/json', 'User-Agent': 'SinanlaFinans/1.0'})
    with urllib.request.urlopen(rq, timeout=30) as r:
        return {x['s']: dict(zip(COLS, x['d'])) for x in json.loads(r.read()).get('data') or []}


def checks(d):
    g = lambda k: d.get(k)
    if any(g(k) is None for k in COLS):
        return None
    return [
        ('Fiyat 20 günlük ortalamanın üstünde', g('close') > g('EMA20')),
        ('RSI 50 üstünde (%.0f)' % g('RSI'), g('RSI') > 50),
        ('MACD sinyal çizgisinin üstünde', g('MACD.macd') > g('MACD.signal')),
        ('TradingView teknik özeti "Al" (%.2f)' % g('Recommend.All'), g('Recommend.All') >= 0.1),
    ]


def send(text):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        print('Telegram ayarı yok; gönderilmedi.'); return False
    data = urllib.parse.urlencode({'chat_id': chat, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': 'true'}).encode()
    urllib.request.urlopen('https://api.telegram.org/bot' + tok + '/sendMessage', data=data, timeout=30).read()
    return True


def main(out, dry=False):
    sf = out / 'oilal.json'
    try:
        st = json.loads(sf.read_text())
    except (OSError, ValueError):
        st = {}
    first = not st
    data = scan()
    msgs = []
    for s, name in SYMS.items():
        d = data.get(s)
        ck = checks(d) if d else None
        if ck is None:
            continue
        ok = all(v for _, v in ck)
        prev = st.get(s)
        lines = '\n'.join(('✅ ' if v else '▫️ ') + t for t, v in ck)
        head = f"<b>{name}</b>: {d['close']:.2f} $ ({d['change']:+.2f}%)"
        if first:
            msgs.append(f"🛢️ Petrol takibi açıldı. {head}\n{'Koşulların hepsi sağlanıyor.' if ok else 'Henüz hepsi sağlanmıyor; sağlanınca haber vereceğim.'}\n{lines}")
        elif ok and prev is False:
            msgs.append(f"🟢 <b>Petrol: alım koşulları sağlandı</b>\n{head}\n{lines}")
        elif not ok and prev is True:
            msgs.append(f"🔴 Petrol: koşullar bozuldu\n{head}\n{lines}")
        st[s] = ok
    st['t'] = time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime())
    if msgs:
        text = '\n\n'.join(msgs) + '\n\n<i>Günlük grafik, gecikmeli veri. Açık kurallı teknik durum bildirimidir, yatırım tavsiyesi değildir.</i>'
        if dry:
            print(text)
        elif not send(text):
            return  # gönderilemediyse durumu kaydetme; sonraki çalışmada yeniden dener
    if not dry:
        out.mkdir(parents=True, exist_ok=True)
        sf.write_text(json.dumps(st))


if __name__ == '__main__':
    o = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live')
    main(o, dry='--dry' in sys.argv)
