"""Yeşil ışık bildirimi: Borsa İstanbul'da 8 koşulun hepsi yeşile YENİ dönen hisseleri Telegram'a gönderir.
Koşullar sitedeki (yalnız sahibine görünen) Yeşil ışık bölümüyle aynıdır. Önceki liste state.json'da tutulur.
Kullanım: green_alert.py <önceki state.json veya yok> <çıktı klasörü>   (TELEGRAM_TOKEN, TELEGRAM_CHAT ortam değişkenleri)"""
import json, os, pathlib, sys, time, urllib.parse, urllib.request

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/'


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u + '?v=' + str(int(time.time())), headers={'User-Agent': 'SinanlaFinans/1.0'}), timeout=60) as r:
        return json.loads(r.read())


def green(b, f):
    pi = {k: i for i, k in enumerate(b['periods'])}
    h = f['h']; ix = {c: i for i, c in enumerate(h['cols'])}
    out = {}
    for s, q in b['q'].items():
        n = b['n'].get(s)
        if not n or n[3] != 'H' or not q or q[0] is None:
            continue
        tv = (b.get('tv') or {}).get(s)
        if tv is None or tv * 1e6 < 5e6:
            continue
        a = h['a'].get(s)
        if not a:
            continue
        g = lambda k: a[ix[k]] if k in ix and ix[k] < len(a) else None
        pf = (b.get('pf') or {}).get(s) or []
        per = lambda k: pf[pi[k]] if k in pi and pi[k] < len(pf) else None
        p = q[0]
        vals = [g('s50'), g('s200'), g('ema20'), g('ema50'), per('1A'), per('3A'), g('rsi'), g('h52')]
        if any(v is None for v in vals):
            continue
        s50, s200, e20, e50, m1, m3, rsi, h52 = vals
        ok = [p > s50, p > s200, s50 > s200, e20 > e50, m1 > 0, m3 > 0, 50 <= rsi <= 70, p >= h52 * 0.85]
        if all(ok):
            out[s] = {'p': p, 'n': n[0], 'm1': m1, 'm3': m3, 'rsi': round(rsi, 1), 's50': round(s50, 2)}
    return out


def send(text):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        print('Telegram ayarı yok; mesaj gönderilmedi.')
        return
    data = urllib.parse.urlencode({'chat_id': chat, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': 'true'}).encode()
    urllib.request.urlopen('https://api.telegram.org/bot' + tok + '/sendMessage', data=data, timeout=30).read()


def levels(d):
    """Giriş üst sınırı, stop ve hedefler: stop 50G ortalama; ama fiyatın en az %4, en çok %8 altında."""
    p = d['p']
    stop = min(max(d['s50'], p * 0.92), p * 0.96)
    risk = p - stop
    return {'lim': p * 1.02, 'stop': stop, 'risk': risk / p * 100, 't1': p + 2 * risk, 't2': p + 3 * risk}


def fmt(v):
    return f"{v:,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')


def entry_msg(s, d):
    L = levels(d)
    return (f"🟢 <b>{s}</b> · {fmt(d['p'])} ₺\n"
            f"Alım: en fazla {fmt(L['lim'])} ₺ (limit emir)\n"
            f"🛑 Stop: {fmt(L['stop'])} ₺ altında kapanış (risk %{fmt(L['risk'])})\n"
            f"🎯 Hedef 1: {fmt(L['t1'])} ₺ · Hedef 2: {fmt(L['t2'])} ₺\n"
            f"1 ay %{fmt(d['m1'])} · RSI {fmt(d['rsi'])}\nhttps://sinanlafinans.web.app/?h={s}")


def main():
    prev_p, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    st = json.loads(prev_p.read_text()) if prev_p.exists() else None
    prev = st.get('g', []) if st else None
    if os.environ.get('YS_ALL') == '1':
        prev = []  # elle: şu an yeşil olanların hepsini sinyal olarak gönder
    track = (st or {}).get('tr', {})  # sinyal verilmiş hisseler: {kod: {stop, t1, t2, gün, giriş}}
    b, f = get(RAW + 'bist.json'), get(RAW + 'bist_fund.json')
    now = green(b, f)
    print('Yeşil hisse sayısı:', len(now))  # depo herkese açık: hisse adları kayda yazılmaz
    today = time.strftime('%Y-%m-%d')
    msgs = []
    if os.environ.get('YS_TEST') == '1':
        top = sorted(now, key=lambda k: -now[k]['m1'])
        msgs.append('✅ <b>Sinanla Finans bildirimi kuruldu.</b>\nHafta içi her akşam 18:47 civarı yeşil ışığa yeni dönen hisseler; giriş, stop ve hedef seviyeleriyle buraya gelecek.\n\nŞu an tüm ışıkları yeşil: ' + str(len(now)) + ' hisse')
        if top:
            msgs.append('Örnek mesaj:\n\n' + entry_msg(top[0], now[top[0]]))
    # takip: stop ve hedef kontrolü (sinyal verilen hisseler)
    ex = []
    for s, t in list(track.items()):
        q = b['q'].get(s)
        if not q or q[0] is None:
            continue
        p = q[0]
        if p < t['stop']:
            ex.append(f"🛑 <b>{s} STOP</b> · kapanış {fmt(p)} ₺, stop {fmt(t['stop'])} ₺ (girişten %{(p / t['e'] - 1) * 100:+.1f})")
            del track[s]
        elif not t.get('h1') and p >= t['t1']:
            ex.append(f"🎯 <b>{s} Hedef 1</b> geldi · {fmt(p)} ₺ (%{(p / t['e'] - 1) * 100:+.1f}). Stopu giriş fiyatına ({fmt(t['e'])} ₺) çekebilirsiniz.")
            t['h1'] = 1; t['stop'] = max(t['stop'], t['e'])
        elif p >= t['t2']:
            ex.append(f"🎯 <b>{s} Hedef 2</b> geldi · {fmt(p)} ₺ (%{(p / t['e'] - 1) * 100:+.1f}). Kâr almayı düşünebilirsiniz.")
            del track[s]
        else:
            # iz süren stop: 50G ortalama yükseldikçe stop da yükselir
            a = f['h']['a'].get(s); ix = {c: i for i, c in enumerate(f['h']['cols'])}
            s50 = a[ix['s50']] if a and 's50' in ix and ix['s50'] < len(a) else None
            if s50 and s50 > t['stop']:
                t['stop'] = s50
    if prev is not None:
        new = [s for s in now if s not in prev]
        if new:
            body = ['🟢 <b>Yeşil ışık: yeni sinyal</b>', '']
            for s in sorted(new, key=lambda k: -now[k]['m1']):
                d = now[s]; L = levels(d)
                body += [entry_msg(s, d), '']
                track[s] = {'e': d['p'], 'stop': L['stop'], 't1': L['t1'], 't2': L['t2'], 'd': today}
            body.append('Stop ve hedefe gelince ayrıca mesaj atılır. Yatırım tavsiyesi değildir.')
            msgs.append('\n'.join(body))
    if ex:
        msgs.append('\n\n'.join(ex))
    for m in msgs:
        send(m)
    (out / 'state.json').write_text(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'g': sorted(now), 'tr': track}))


if __name__ == '__main__':
    main()
