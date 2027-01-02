"""Long / short teknik durum bildirimi: BTC, ETH, altın, gümüş, WTI ve Brent.
Günlük grafikte 4 koşulun hepsi yükseliş yönünde YENİ sağlandığında (long), hepsi düşüş yönünde YENİ sağlandığında
(short) ya da kurulum bozulduğunda Telegram'a (TELEGRAM_CHAT) giriş, zarar kes ve hedeflerle mesaj gönderir.
Seviyeler ATR (ortalama günlük oynaklık) ile hesaplanır. Kaynak: TradingView tarayıcısı (gecikmeli).
Durum <out>/oilal.json dosyasında tutulur. Yatırım tavsiyesi değildir; açık kurallı teknik durum bildirimidir.
Kullanım: python3 -I scripts/oil_alert.py --out live [--dry]"""
import json, os, pathlib, sys, time, urllib.parse, urllib.request

# (tarayıcı, sembol) -> (ad, simge)
SYMS = {
    ('crypto', 'BINANCE:BTCUSDT'): ('Bitcoin', '₿'),
    ('crypto', 'BINANCE:ETHUSDT'): ('Ethereum', 'Ξ'),
    ('cfd', 'OANDA:XAUUSD'): ('Altın (ons)', '🥇'),
    ('cfd', 'OANDA:XAGUSD'): ('Gümüş (ons)', '🥈'),
    ('futures', 'NYMEX:CL1!'): ('WTI ham petrol', '🛢️'),
    ('futures', 'ICEEUR:BRN1!'): ('Brent petrol', '🛢️'),
}
COLS = ['close', 'change', 'RSI', 'EMA20', 'MACD.macd', 'MACD.signal', 'Recommend.All', 'ATR']


def scan():
    out = {}
    for ep in sorted({e for e, _ in SYMS}):
        tick = [s for e, s in SYMS if e == ep]
        body = json.dumps({'symbols': {'tickers': tick}, 'columns': COLS}).encode()
        rq = urllib.request.Request(f'https://scanner.tradingview.com/{ep}/scan', body, {'Content-Type': 'application/json', 'User-Agent': 'SinanlaFinans/1.0'})
        try:
            with urllib.request.urlopen(rq, timeout=30) as r:
                for x in json.loads(r.read()).get('data') or []:
                    out[x['s']] = dict(zip(COLS, x['d']))
        except Exception as e:  # bir pazar alınamazsa diğerleri yine değerlendirilir
            print(ep, 'alınamadı:', e)
    return out


def checks(d):
    g = lambda k: d.get(k)
    if any(g(k) is None for k in COLS):
        return None
    up = [
        ('Fiyat 20 günlük ortalamanın ' + ('üstünde' if g('close') > g('EMA20') else 'altında'), g('close') > g('EMA20'), g('close') < g('EMA20')),
        ('RSI %.0f' % g('RSI'), g('RSI') > 50, g('RSI') < 50),
        ('MACD sinyalin ' + ('üstünde' if g('MACD.macd') > g('MACD.signal') else 'altında'), g('MACD.macd') > g('MACD.signal'), g('MACD.macd') < g('MACD.signal')),
        ('TradingView teknik özeti %.2f' % g('Recommend.All'), g('Recommend.All') >= 0.1, g('Recommend.All') <= -0.1),
    ]
    return up


def fp(v):
    return f'{v:,.2f}' if v >= 100 else f'{v:,.4f}' if v < 10 else f'{v:,.3f}'


def levels(d, side):
    c, a = d['close'], d['ATR']
    k = 1 if side == 'L' else -1
    stop = c - k * 1.5 * a
    return (c - k * 0.3 * a, c), stop, c + k * 2 * a, c + k * 3.5 * a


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
    data = scan()
    msgs, intro = [], []
    for (_, s), (name, ic) in SYMS.items():
        d = data.get(s)
        ck = checks(d) if d else None
        if ck is None:
            continue
        side = 'L' if all(u for _, u, _ in ck) else 'S' if all(dn for _, _, dn in ck) else 'N'
        prev = st.get(s)
        if prev is True:
            prev = 'L'
        elif prev is False:
            prev = 'N'
        # eşik etrafında gidip gelmede mesaj yağmasın: 4 koşuldan 3'ü sürüyorsa kurulum korunur
        if side == 'N' and prev in ('L', 'S') and sum(c[1 if prev == 'L' else 2] for c in ck) >= 3:
            side = prev
        head = f"{ic} <b>{name}</b>: {fp(d['close'])} $ ({d['change']:+.2f}%)"
        lines = '\n'.join(('🟩 ' if u else '🟥 ' if dn else '▫️ ') + t for t, u, dn in ck)
        if side in 'LS':
            (e1, e2), stop, t1, t2 = levels(d, side)
            lv = (f"Giriş: {fp(min(e1, e2))} – {fp(max(e1, e2))}\nZarar kes: {fp(stop)} {'altı' if side == 'L' else 'üstü'}\n"
                  f"Hedef 1: {fp(t1)} · Hedef 2: {fp(t2)}")
        if prev is None:
            intro.append(f"{head} · {'🟢 long kurulumu' if side == 'L' else '🔴 short kurulumu' if side == 'S' else 'kurulum yok'}" + (f"\n{lv}" if side in 'LS' else ''))
        elif side != prev:
            if side == 'L':
                msgs.append(f"🟢 <b>LONG kurulumu: {name}</b>\n{head}\n{lv}\n{lines}")
            elif side == 'S':
                msgs.append(f"🔴 <b>SHORT kurulumu: {name}</b>\n{head}\n{lv}\n{lines}\n<i>Short yalnızca vadeli / kaldıraçlı ürünlerde açılabilir.</i>")
            else:
                msgs.append(f"⚪ {name}: {'long' if prev == 'L' else 'short'} kurulumu bozuldu, yön belirsiz\n{head}\n{lines}")
        st[s] = side
    if intro:
        msgs.insert(0, '📡 Long / short takibi açık. Kurulum oluşunca ya da bozulunca giriş, zarar kes ve hedeflerle haber vereceğim.\n' + '\n'.join(intro))
    st['t'] = time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime())
    if msgs:
        text = '\n\n'.join(msgs) + '\n\n<i>Günlük grafik, gecikmeli veri. Seviyeler ATR ile kurallı hesaplanır; yatırım tavsiyesi değildir.</i>'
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
