"""Long / short bildirimi (Telegram, yalnız TELEGRAM_CHAT).
1) Nasdaq 100, BTC, ETH, altın, gümüş, WTI, Brent: her çalışmada long ve short.
2) BIST 100'ün en hacimli 50 hissesi ve Nasdaq 100 hisseleri: kapanıştan sonra günde bir kez,
   işlem değil "zayıf, alma" uyarısı (geçmiş testte hisse short'u ortalamada zarar ettirdi).
Short kuralı: fiyat son 20 günün dibini kırdı ve 20/50 günlük ortalamaların altında (long tersi).
Giriş son fiyat, zarar kes 1,5 ATR, hedefler 2 ve 3,5 ATR. Açık kurulumlar izlenir: hedef / zarar kes gelince yazılır.
Kaynak: TradingView tarayıcısı (gecikmeli). Durum <out>/oilal.json. Yatırım tavsiyesi değildir.
Kullanım: python3 -I scripts/oil_alert.py --out live [--dry]"""
import datetime as dt
import json, os, pathlib, sys, time, urllib.parse, urllib.request

# sembol: (ad, simge, (long işlem, kazanma %, ort. R), (short ...)) — son 10 yılda aynı kuralın geçmiş testi
ASSETS = {
    'NASDAQ:NDX': ('Nasdaq 100', '📊', (75, 52, .27), (45, 38, -.21)),
    'BINANCE:BTCUSDT': ('Bitcoin', '₿', (97, 52, .22), (60, 43, .02)),
    'BINANCE:ETHUSDT': ('Ethereum', 'Ξ', (78, 47, .16), (54, 48, .08)),
    'OANDA:XAUUSD': ('Altın (ons)', '🥇', (62, 52, .30), (36, 42, -.07)),
    'OANDA:XAGUSD': ('Gümüş (ons)', '🥈', (74, 54, .18), (54, 37, -.15)),
    'NYMEX:CL1!': ('WTI petrol', '🛢️', (52, 52, .22), (44, 50, .02)),
    'ICEEUR:BRN1!': ('Brent petrol', '🛢️', (57, 47, .13), (44, 50, -.02)),
}
STOCK_STAT = {'tr': (2108, 40, -.16), 'us': (4902, 37, -0.21)}
MK = {'tr': ('🇹🇷 BIST 100', 'turkey', 'SYML:BIST;XU100', 50, (15, 45)), 'us': ('🇺🇸 Nasdaq 100 hisseleri', 'america', 'SYML:NASDAQ;NDX', 101, (21, 15))}
COLS = ['close', 'change', 'ATR', 'EMA20', 'EMA50', 'SMA50', 'DonchCh20.Lower[1]', 'DonchCh20.Upper[1]', 'Value.Traded', 'time']
TOP = 5  # pazar başına günde en çok bu kadar hisse


def scan(ep, body):
    body = json.dumps(dict(body, columns=COLS)).encode()
    rq = urllib.request.Request(f'https://scanner.tradingview.com/{ep}/scan', body, {'Content-Type': 'application/json', 'User-Agent': 'SinanlaFinans/1.0'})
    with urllib.request.urlopen(rq, timeout=30) as r:
        return {x['s']: dict(zip(COLS, x['d'])) for x in json.loads(r.read()).get('data') or []}


def side_of(d):
    """'L' / 'S' / '' ; veri eksikse None"""
    if any(d.get(k) is None for k in COLS[:8]) or not d['ATR'] > 0:
        return None
    c, ma = d['close'], (d['EMA20'], d['EMA50'], d['SMA50'])
    if c < d['DonchCh20.Lower[1]'] and c < min(ma):
        return 'S'
    if c > d['DonchCh20.Upper[1]'] and c > max(ma):
        return 'L'
    return ''


def fp(v):
    n = 2 if v >= 100 else 3 if v >= 10 else 4
    return f'{v:,.{n}f}'.replace(',', ' ').replace('.', ',').replace(' ', '.')


def pc(v):
    return f'{v:+.1f}'.replace('.', ',').replace('+', '+%').replace('-', '−%')


def new_pos(d, side, today):
    c, a, k = d['close'], d['ATR'], 1 if side == 'L' else -1
    return {'s': side, 'e': c, 'st': c - k * 1.5 * a, 't1': c + k * 2 * a, 't2': c + k * 3.5 * a, 'd': today}


def lv(p, cur):
    g = lambda v: f"{fp(v)} {cur} ({pc((v / p['e'] - 1) * 100)})"
    return (f"Giriş: {fp(p['e'])} {cur}\n🛑 Zarar kes: {g(p['st'])} {'altı' if p['s'] == 'L' else 'üstü'}\n"
            f"🎯 Hedef 1: {g(p['t1'])}\n🎯 Hedef 2: {g(p['t2'])}")


def stat(s):
    n, w, r = s
    y = 'kazandırdı' if r >= .1 else 'kaybettirdi' if r <= -.05 else 'yaklaşık başa baş'
    return f"📚 Geçmiş test: {n} işlem, %{w} kârlı, ortalamada {y}"


def follow(st, data, names, today):
    """Açık kurulumlar: hedef, zarar kes ve 60 gün sınırı"""
    out = []
    for s, p in list(st['pos'].items()):
        d = data.get(s)
        if not d or d.get('close') is None:
            continue
        c, k = d['close'], 1 if p['s'] == 'L' else -1
        if not .6 < c / p['e'] < 1.7:  # bölünme vb.: sessizce bırak
            del st['pos'][s]; continue
        nm, cur = names(s)
        yon = 'LONG' if k > 0 else 'SHORT'
        g = k * (c / p['e'] - 1) * 100
        sgn = f"{fp(c)} {cur} · {'kâr' if g >= 0 else 'zarar'} %" + f'{abs(g):.1f}'.replace('.', ',')
        if k * (c - p['t2']) >= 0:
            out.append(f"🎯🎯 <b>{nm} {yon} · HEDEF 2 geldi, kalanı kapat</b>\n{sgn}"); del st['pos'][s]
            st['cd'][s] = today  # hareket sürerse ertesi gün yeni kurulum yazılabilir
        elif k * (c - p['st']) <= 0:
            out.append(f"🛑 <b>{nm} {yon} · {'girişe çekilen stop' if p.get('h') else 'ZARAR KES'} çalıştı, çık</b>\n{sgn}"); del st['pos'][s]
        elif not p.get('h') and k * (c - p['t1']) >= 0:
            p['h'] = 1; p['st'] = p['e']
            out.append(f"🎯 <b>{nm} {yon} · HEDEF 1 geldi, {'yükseliş' if k > 0 else 'düşüş'} sürüyor</b>\n{sgn}\nYarısını kapat, stopu girişe ({fp(p['e'])}) çek. Sıradaki hedef {fp(p['t2'])} {cur}")
        elif (dt.date.fromisoformat(today) - dt.date.fromisoformat(p['d'])).days > 85:
            out.append(f"⌛ <b>{nm} {yon} · süre doldu, kapat</b>\n{sgn}"); del st['pos'][s]
    return out


def session(now, hm):
    """Kapanışı geçmiş son hafta içi gün"""
    d = now.date()
    if (now.hour, now.minute) < hm:
        d -= dt.timedelta(days=1)
    while d.weekday() > 4:
        d -= dt.timedelta(days=1)
    return d.isoformat()


def send(text):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        print('Telegram ayarı yok; gönderilmedi.'); return False
    data = urllib.parse.urlencode({'chat_id': chat, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': 'true'}).encode()
    urllib.request.urlopen('https://api.telegram.org/bot' + tok + '/sendMessage', data=data, timeout=30).read()
    return True


def main(out, dry=False, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    today = (now + dt.timedelta(hours=3)).date().isoformat()
    sf = out / 'oilal.json'
    try:
        st = json.loads(sf.read_text())
    except (OSError, ValueError):
        st = {}
    first = st.get('v') != 2
    if first:
        st = {'v': 2}
    for k in ('pos', 'sig', 'cd', 'day', 'lst'):
        st.setdefault(k, {})
    st['pos'] = {s: p for s, p in st['pos'].items() if s in ASSETS}  # hisseler işlem olarak izlenmez
    names = lambda s: (ASSETS[s][0], '$') if s in ASSETS else (s.split(':')[1], '₺' if s.startswith('BIST:') else '$')
    data = scan('global', {'symbols': {'tickers': list(ASSETS) + [s for s in st['pos'] if s not in ASSETS]}})
    lim_d = lambda s: 1.6 if s.startswith('BINANCE:') else 4.5  # son mumun en fazla yaşı (gün); eskiyse sinyal de takip de yok
    data = {s: d for s, d in data.items() if d.get('time') and now.timestamp() - d['time'] < lim_d(s) * 86400}
    msgs = follow(st, data, names, today)
    intro = []
    for s, (nm, ic, ls, ss) in ASSETS.items():
        d = data.get(s)
        side = side_of(d) if d else None
        if side is None:
            continue
        p = st['pos'].get(s)
        again = st['cd'].get(s) and st['cd'][s] != today
        if side and (side != st['sig'].get(s) or again) and not (p and p['s'] == side):
            st['cd'].pop(s, None)
            if p:
                msgs.append(f"🔁 <b>{nm}</b>: yön döndü, açık {'long' if p['s'] == 'L' else 'short'} işlemi kapat")
            p = st['pos'][s] = new_pos(d, side, today)
            t = '🟢 <b>LONG' if side == 'L' else '🔴 <b>SHORT'
            why = 'Son 20 günün zirvesini kırdı, yükseliş sürüyor' if side == 'L' else 'Son 20 günün dibini kırdı, düşüş sürüyor'
            msgs.append(f"{t} · {ic} {nm}</b> ({pc(d['change'])})\n{why}\n{lv(p, '$')}\n{stat(ls if side == 'L' else ss)}")
        elif first:
            up, dn = d['DonchCh20.Upper[1]'], d['DonchCh20.Lower[1]']
            intro.append(f"{ic} {nm} {fp(d['close'])} $ → short: {fp(min(dn, d['EMA20'], d['EMA50'], d['SMA50']))} altı · long: {fp(max(up, d['EMA20'], d['EMA50'], d['SMA50']))} üstü")
        st['sig'][s] = side
    for m, (title, ep, sset, lim, hm) in MK.items():
        key = session(now, hm)
        if st['day'].get(m) == key:
            continue
        try:
            q = scan(ep, {'symbols': {'symbolset': [sset]}, 'sort': {'sortBy': 'Value.Traded', 'sortOrder': 'desc'}, 'range': [0, lim]})
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden dener
            print(m, 'alınamadı:', type(e).__name__); continue
        if len(q) < lim * .7:
            continue
        bars = sorted(dt.datetime.fromtimestamp(d['time'] + 3 * 3600, dt.timezone.utc).date().isoformat() for d in q.values() if d.get('time'))
        if not bars or bars[len(bars) // 2] < key:  # tatil ya da günün verisi gelmedi: uyarı yazılmaz
            print(m, 'günün verisi yok, atlandı'); continue
        S = [s for s, d in q.items() if side_of(d) == 'S']  # hacim sırasında
        new = [s for s in S if s not in st['lst'].get(m, [])]
        if new:
            L = [f"⚠️ <b>ZAYIF HİSSELER · {title}</b> ({len(new)} yeni{f', hacmi en yüksek {TOP}' if len(new) > TOP else ''})",
                 'Son 20 günün dibini kırdılar, düşüş sürüyor: <b>şimdi alma, elindeyse dikkat et.</b>', '']
            for s in new[:TOP]:
                d, cur = q[s], names(s)[1]
                L.append(f"🔻 <b>{names(s)[0]}</b> {fp(d['close'])} {cur} ({pc(d['change'])}) · toparlanma: {fp(max(d['EMA20'], d['SMA50']))} üstü")
            if len(new) > TOP:
                L += ['', 'Diğerleri: ' + ', '.join(names(s)[0] for s in new[TOP:25])]
            n, w, _ = STOCK_STAT[m]
            L += ['', f'📚 Short işlemi olarak önerilmez: geçmişte {n} denemenin yalnız %{w}’si kârlıydı.' if w % 10 != 0 else f'📚 Short işlemi olarak önerilmez: geçmişte {n} denemenin yalnız %{w}’ı kârlıydı.']
            msgs.append('\n'.join(L))
        st['lst'][m], st['day'][m] = S, key
    if first:
        msgs.insert(0, '📡 <b>Short / long takibi açık</b>\nNasdaq 100, BTC, ETH, altın, gümüş, petrol saatlik; BIST 100’ün hacimli hisseleri ve Nasdaq hisselerinde zayıflayanlar her gün kapanıştan sonra (uyarı).\n\n'
                    + ('<b>Haber vereceğim seviyeler:</b>\n' + '\n'.join(intro) if intro else ''))
    print('mesaj', len(msgs), 'açık', len(st['pos']))  # depo herkese açık: adlar kayda yazılmaz
    st['t'] = now.strftime('%Y-%m-%dT%H:%MZ')
    chunks, cur = [], ''
    for x in msgs:
        if len(cur) + len(x) > 3600:
            chunks.append(cur); cur = ''
        cur += x + '\n\n'
    if cur:
        chunks.append(cur)
    for i, x in enumerate(chunks):
        x += '<i>Gecikmeli veri, kurallı hesap; yatırım tavsiyesi değildir. Short yalnız vadeli / kaldıraçlı üründe açılır, risk yüksektir.</i>'
        if dry:
            print(x, '\n-----')
        elif not send(x) and not i:
            return  # gönderilemediyse durumu kaydetme; sonraki çalışmada yeniden dener
    if not dry:
        out.mkdir(parents=True, exist_ok=True)
        sf.write_text(json.dumps(st))


if __name__ == '__main__':
    o = pathlib.Path(sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'live')
    main(o, dry='--dry' in sys.argv)
