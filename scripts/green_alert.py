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


def main():
    prev_p, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    prev = json.loads(prev_p.read_text()).get('g', []) if prev_p.exists() else None
    now = green(get(RAW + 'bist.json'), get(RAW + 'bist_fund.json'))
    print('Yeşil hisse sayısı:', len(now))  # depo herkese açık: hisse adları kayda yazılmaz
    if os.environ.get('YS_TEST') == '1':
        top = sorted(now, key=lambda k: -now[k]['m1'])
        send('✅ <b>Sinanla Finans bildirimi kuruldu.</b>\nHafta içi her akşam 18:47 civarı, yeşil ışığa yeni dönen hisseler buraya gelecek.\n\nŞu an tüm ışıkları yeşil: ' + str(len(now)) + (' hisse\n' + ', '.join(top[:30]) if now else ''))
    if prev is not None:
        new = [s for s in now if s not in prev]
        gone = [s for s in prev if s not in now]
        if new:
            lines = ['🟢 <b>Yeşil ışık: yeni hisseler</b>', '']
            for s in sorted(new, key=lambda k: -now[k]['m1']):
                d = now[s]
                lines.append(f"<b>{s}</b> {d['p']:.2f} ₺ · 1 ay %{d['m1']:.1f} · RSI {d['rsi']}\nÇıkış seviyesi (50G ort.): {d['s50']:.2f} ₺\nhttps://sinanlafinans.web.app/?h={s}")
            if gone:
                lines += ['', '⚪ Listeden çıkanlar: ' + ', '.join(sorted(gone))]
            lines += ['', 'Toplam yeşil: ' + str(len(now)) + '. Yatırım tavsiyesi değildir.']
            send('\n'.join(lines))
        elif gone:
            send('⚪ Yeşil ışıktan çıkanlar: ' + ', '.join(sorted(gone)) + '\nToplam yeşil: ' + str(len(now)))
    (out / 'state.json').write_text(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'g': sorted(now)}))


if __name__ == '__main__':
    main()
