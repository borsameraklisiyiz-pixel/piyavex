"""Yeşil ışık bildirimi: Borsa İstanbul'da 8 koşulun hepsi yeşile YENİ dönen hisseleri Telegram'a gönderir.
Koşullar sitedeki (yalnız sahibine görünen) Yeşil ışık bölümüyle aynıdır. Önceki liste state.json'da tutulur.
Kullanım: green_alert.py <önceki state.json veya yok> <çıktı klasörü>   (TELEGRAM_TOKEN, TELEGRAM_CHAT ortam değişkenleri)"""
import json, os, pathlib, sys, time, urllib.parse, urllib.request

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/'


def get(u):
    if 'raw.githubusercontent' in u:
        u += '?v=' + str(int(time.time()))
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'SinanlaFinans/1.0'}), timeout=60) as r:
        return json.loads(r.read())


def rules(p, s50, s200, e20, e50, m1, m3, rsi, h52):
    if any(v is None for v in (p, s50, s200, e20, e50, m1, m3, rsi, h52)):
        return False
    return all([p > s50, p > s200, s50 > s200, e20 > e50, m1 > 0, m3 > 0, 50 <= rsi <= 70, p >= h52 * 0.85])


def fcol(f):
    h = f['h']; ix = {c: i for i, c in enumerate(h['cols'])}
    return lambda s, k: (lambda a: a[ix[k]] if a and k in ix and ix[k] < len(a) else None)(h['a'].get(s))


def green(b, f):
    """Borsa İstanbul: bist.json + bist_fund.json"""
    pi = {k: i for i, k in enumerate(b['periods'])}
    g = fcol(f); out = {}
    for s, q in b['q'].items():
        n = b['n'].get(s)
        if not n or n[3] != 'H' or not q or q[0] is None:
            continue
        tv = (b.get('tv') or {}).get(s)
        if tv is None or tv * 1e6 < 5e6:
            continue
        pf = (b.get('pf') or {}).get(s) or []
        per = lambda k: pf[pi[k]] if k in pi and pi[k] < len(pf) else None
        p = q[0]
        if rules(p, g(s, 's50'), g(s, 's200'), g(s, 'ema20'), g(s, 'ema50'), per('1A'), per('3A'), g(s, 'rsi'), g(s, 'h52')):
            out[s] = {'p': p, 'm1': per('1A'), 'rsi': round(g(s, 'rsi'), 1), 's50': g(s, 's50')}
    return out


def green_us(lv, pf, f):
    """ABD hisseleri: live.json + pf.json + fund.json (yalnız hisseler; piyasa değeri 10 mr $, günlük işlem 50 mn $ üstü)"""
    pi = {k: i for i, k in enumerate(pf['periods'])}
    g = fcol(f); out = {}
    for s, q in lv['q'].items():
        if s not in f['h']['a'] or not q or q[0] is None or not q[2] or q[0] * q[2] < 5e7 or (len(q) > 3 and (q[3] or 0) < 1e4):
            continue
        a = pf['a'].get(s) or []
        per = lambda k: a[pi[k]] if k in pi and pi[k] < len(a) else None
        p = q[0]
        if rules(p, g(s, 's50'), g(s, 's200'), g(s, 'ema20'), g(s, 'ema50'), per('1A'), per('3A'), g(s, 'rsi'), g(s, 'h52')):
            out[s] = {'p': p, 'm1': per('1A'), 'rsi': round(g(s, 'rsi'), 1), 's50': g(s, 's50')}
    return out


def sma(c, n):
    return sum(c[-n:]) / n if len(c) >= n else None


def ema(c, n):
    if len(c) < n:
        return None
    k = 2 / (n + 1); e = sum(c[:n]) / n
    for v in c[n:]:
        e = v * k + e * (1 - k)
    return e


def rsi14(c, n=14):
    if len(c) <= n:
        return None
    g = l = 0.0
    for i in range(1, n + 1):
        d = c[i] - c[i - 1]; g += max(d, 0); l += max(-d, 0)
    g /= n; l /= n
    for i in range(n + 1, len(c)):
        d = c[i] - c[i - 1]
        g = (g * (n - 1) + max(d, 0)) / n; l = (l * (n - 1) + max(-d, 0)) / n
    return 100.0 if l == 0 else 100 - 100 / (1 + g / l)


STABLE = {'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'EUR', 'USDE', 'XUSD', 'USD1', 'RLUSD', 'PYUSD', 'EURI', 'BFUSD', 'AEUR', 'PAXG', 'WBTC', 'WBETH', 'BNSOL'}
BN = 'https://data-api.binance.vision/api/v3/'


def green_cr(top=60):
    """Kripto: Binance günlük mumları (data-api.binance.vision), USDT çiftleri, işlem hacmine göre ilk 60."""
    try:
        tk = get(BN + 'ticker/24hr')
    except Exception as e:  # noqa: BLE001
        print('Kripto verisi alınamadı:', type(e).__name__)
        return {}
    pairs = [t for t in tk if t['symbol'].endswith('USDT') and t['symbol'][:-4] not in STABLE and float(t.get('quoteVolume') or 0) > 0]
    pairs.sort(key=lambda t: -float(t['quoteVolume']))
    out = {}
    for t in pairs[:top]:
        sym = t['symbol']
        try:
            k = get(BN + 'klines?symbol=' + sym + '&interval=1d&limit=400')
        except Exception:  # noqa: BLE001
            continue
        c = [float(x[4]) for x in k]; h = [float(x[2]) for x in k]
        if len(c) < 220:
            continue
        p = c[-1]
        m1 = (p / c[-31] - 1) * 100; m3 = (p / c[-91] - 1) * 100
        s50, s200, e20, e50, r, h52 = sma(c, 50), sma(c, 200), ema(c, 20), ema(c, 50), rsi14(c), max(h[-365:])
        if rules(p, s50, s200, e20, e50, m1, m3, r, h52):
            out[sym[:-4]] = {'p': p, 'm1': m1, 'rsi': round(r, 1), 's50': s50}
        time.sleep(0.1)
    return out


def send_doc(name, data, caption=''):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        return
    bd = '----pvx' + str(int(time.time()))
    parts = []
    for k, v in (('chat_id', chat), ('caption', caption), ('parse_mode', 'HTML')):
        parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="document"; filename="{name}"\r\nContent-Type: text/csv\r\n\r\n'.encode() + data + b'\r\n')
    parts.append(f'--{bd}--\r\n'.encode())
    req = urllib.request.Request('https://api.telegram.org/bot' + tok + '/sendDocument', data=b''.join(parts),
                                 headers={'Content-Type': 'multipart/form-data; boundary=' + bd})
    urllib.request.urlopen(req, timeout=60).read()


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


MK = {'b': ('🇹🇷 Borsa İstanbul', '₺'), 'u': ('🇺🇸 ABD', '$'), 'c': ('🪙 Kripto', '$')}


def px(v, cur):
    if v >= 100:
        t = fmt(v)
    elif v >= 1:
        t = f"{v:,.4f}".replace(',', 'X').replace('.', ',').replace('X', '.') if cur == '$' and v < 10 else fmt(v)
    else:
        t = f"{v:.6g}".replace('.', ',')
    return t + ' ' + cur


def link(m, s):
    return {'b': 'https://sinanlafinans.web.app/?h=' + s, 'u': 'https://sinanlafinans.web.app/?d=' + s,
            'c': 'https://www.tradingview.com/symbols/' + s + 'USDT/?exchange=BINANCE'}[m]


def entry_msg(s, d, m='b'):
    L = levels(d); cur = MK[m][1]
    return (f"🟢 <b>{s}</b> · {px(d['p'], cur)}\n"
            f"Alım: en fazla {px(L['lim'], cur)} (limit emir)\n"
            f"🛑 Stop: {px(L['stop'], cur)} altında kapanış (risk %{fmt(L['risk'])})\n"
            f"🎯 Hedef 1: {px(L['t1'], cur)} · Hedef 2: {px(L['t2'], cur)}\n"
            f"1 ay %{fmt(d['m1'])} · RSI {fmt(d['rsi'])}\n{link(m, s)}")


def main():
    prev_p, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    st = json.loads(prev_p.read_text()) if prev_p.exists() else {}
    pg = st.get('gm') or ({'b': st['g']} if 'g' in st else {})  # pazar başına önceki yeşil liste
    track = st.get('tr2') or {('b:' + k): v for k, v in (st.get('tr') or {}).items()}
    closed = st.get('cl', [])  # kapanan sinyaller: karne için
    lastp = {}
    sa = (os.environ.get('YS_ALL') or '').strip()
    send_all = {'b', 'u', 'c'} if sa in ('1', 'true') else set(x for x in sa.split(',') if x in ('b', 'u', 'c'))
    b, f = get(RAW + 'bist.json'), get(RAW + 'bist_fund.json')
    lv, pf, fu = get(RAW + 'live.json'), get(RAW + 'pf.json'), get(RAW + 'fund.json')
    now = {'b': green(b, f), 'u': green_us(lv, pf, fu), 'c': green_cr()}
    print('Yeşil sayıları:', {k: len(v) for k, v in now.items()})  # depo herkese açık: adlar kayda yazılmaz
    cur_px = {'b': lambda s: (b['q'].get(s) or [None])[0], 'u': lambda s: (lv['q'].get(s) or [None])[0], 'c': lambda s: now['c'].get(s, {}).get('p')}
    s50_of = {'b': lambda s: fcol(f)(s, 's50'), 'u': lambda s: fcol(fu)(s, 's50'), 'c': lambda s: now['c'].get(s, {}).get('s50')}
    today = time.strftime('%Y-%m-%d'); msgs = []
    if os.environ.get('YS_TEST') == '1':
        msgs.append('✅ <b>Sinanla Finans bildirimi kuruldu.</b>\nYeşil ışığa yeni dönenler (Borsa İstanbul, ABD, kripto) giriş, stop ve hedefleriyle buraya gelecek.\n\nŞu an yeşil: ' + ', '.join(f"{MK[m][0]} {len(v)}" for m, v in now.items()))
    # takip: stop / hedef
    ex = []
    for key, t in list(track.items()):
        m, s = key.split(':', 1); cur = MK[m][1]
        p = cur_px[m](s)
        if p is None:
            if m == 'c':  # kripto: yeşil listede değilse fiyatı ayrıca al
                try:
                    p = float(get(BN + 'ticker/price?symbol=' + s + 'USDT')['price'])
                except Exception:  # noqa: BLE001
                    continue
            else:
                continue
        ch = (p / t['e'] - 1) * 100
        lastp[key] = p; t['last'] = p; t['mx'] = max(t.get('mx', ch), ch)
        age = (time.mktime(time.strptime(today, '%Y-%m-%d')) - time.mktime(time.strptime(t['d'], '%Y-%m-%d'))) / 86400
        def close(why):
            closed.append({'k': key, 'e': t['e'], 'd': t['d'], 'x': p, 'xd': today, 'r': round(ch, 2), 'w': why})
            del track[key]
        if age >= 42 and p >= t['stop'] and p < t['t2']:
            ex.append(f"⌛ <b>{s}</b> ({MK[m][0]}) 6 hafta doldu · {px(p, cur)} (girişten %{fmt(ch)}). Karnede kapatıldı."); close('süre')
            continue
        if p < t['stop']:
            ex.append(f"🛑 <b>{s} STOP</b> ({MK[m][0]}) · kapanış {px(p, cur)}, stop {px(t['stop'], cur)} (girişten %{fmt(ch)})"); close('stop')
        elif p >= t['t2']:
            ex.append(f"🎯 <b>{s} Hedef 2</b> ({MK[m][0]}) · {px(p, cur)} (%{fmt(ch)}). Kâr almayı düşünebilirsiniz."); close('hedef 2')
        elif not t.get('h1') and p >= t['t1']:
            ex.append(f"🎯 <b>{s} Hedef 1</b> ({MK[m][0]}) · {px(p, cur)} (%{fmt(ch)}). Stopu giriş fiyatına ({px(t['e'], cur)}) çekebilirsiniz.")
            t['h1'] = 1; t['stop'] = max(t['stop'], t['e'])
        else:
            v = s50_of[m](s)
            if v and v > t['stop'] and v < p:
                t['stop'] = v
    for m in ('b', 'u', 'c'):
        prev = [] if m in send_all else pg.get(m)
        if prev is None:  # bu pazar ilk kez: yalnız kaydet
            continue
        new = [s for s in now[m] if s not in prev]
        if not new:
            continue
        new.sort(key=lambda k: -(now[m][k]['m1'] or 0))
        body = [f'🟢 <b>Yeşil ışık · {MK[m][0]}</b> ({len(new)} sinyal)', '']
        for s in new[:15]:
            d = now[m][s]; L = levels(d)
            body += [entry_msg(s, d, m), '']
            track[m + ':' + s] = {'e': d['p'], 'stop': L['stop'], 't1': L['t1'], 't2': L['t2'], 'd': today}
        if len(new) > 15:
            body += ['Diğer yeşiller (takipsiz): ' + ', '.join(new[15:60]) + (' …' if len(new) > 60 else ''), '']
        body.append('Stop ve hedefe gelince ayrıca mesaj atılır. Yatırım tavsiyesi değildir.')
        # Telegram mesaj sınırı ~4096 karakter: böl
        chunk = ''
        for part in '\n'.join(body).split('\n\n'):
            if len(chunk) + len(part) > 3800:
                msgs.append(chunk); chunk = ''
            chunk += part + '\n\n'
        if chunk.strip():
            msgs.append(chunk.strip())
    if ex:
        msgs.append('\n\n'.join(ex))
    # ---- karne: açık ve kapanan sinyallerin sonucu ----
    if track or closed:
        op = sorted(((k, t, (t.get('last', t['e']) / t['e'] - 1) * 100) for k, t in track.items()), key=lambda z: -z[2])
        win = [c for c in closed if c['r'] > 0]
        allr = [c['r'] for c in closed] + [z[2] for z in op]
        lines = ['📊 <b>Algoritma karnesi</b>', '']
        if closed:
            lines.append(f"Kapanan: {len(closed)} işlem · kazanan {len(win)} (%{fmt(len(win) / len(closed) * 100)}) · ort. %{fmt(sum(c['r'] for c in closed) / len(closed))}")
        if op:
            pos = sum(1 for z in op if z[2] > 0.05); neg = sum(1 for z in op if z[2] < -0.05)
            lines.append(f"Açık: {len(op)} sinyal · artıda {pos}, ekside {neg} · ort. %{fmt(sum(z[2] for z in op) / len(op))}")
        if allr:
            lines.append(f"Tümü: ort. %{fmt(sum(allr) / len(allr))}")
        for mk in ('b', 'u', 'c'):
            L = [z for z in op if z[0].startswith(mk + ':')]
            if not L:
                continue
            lines += ['', f'<b>{MK[mk][0]}</b>']
            for k, t, r in L[:12]:
                lines.append(f"{'🟢' if r > 0.05 else '🔴' if r < -0.05 else '⚪'} {k.split(':', 1)[1]} %{fmt(r)} <i>({t['d'][5:]})</i>")
            if len(L) > 12:
                lines.append(f"… ve {len(L) - 12} sinyal daha (ekteki listede)")
        rec = [c for c in closed if c['xd'] == today]
        if rec:
            lines += ['', '<b>Bugün kapananlar</b>'] + [f"{'✅' if c['r'] > 0 else '❌'} {c['k'].split(':', 1)[1]} %{fmt(c['r'])} ({c['w']})" for c in rec]
        msgs.append('\n'.join(lines))
        # tam liste: CSV dosyası (Excel'de açılır)
        rows = ['Pazar;Kod;Sinyal günü;Giriş;Son/Çıkış;Getiri %;En yüksek %;Durum;Stop;Hedef 1;Hedef 2']
        for k, t, r in op:
            m, sy = k.split(':', 1)
            rows.append(f"{MK[m][0][2:].strip()};{sy};{t['d']};{t['e']};{t.get('last', t['e'])};{r:.2f};{t.get('mx', 0):.2f};açık;{t['stop']:.4f};{t['t1']:.4f};{t['t2']:.4f}".replace('.', ','))
        for c in closed:
            m, sy = c['k'].split(':', 1)
            rows.append(f"{MK[m][0][2:].strip()};{sy};{c['d']};{c['e']};{c['x']};{c['r']:.2f};;{c['w']} ({c['xd']});;;".replace('.', ','))
        csv = ('\ufeff' + '\n'.join(rows)).encode('utf-8')
    else:
        csv = None
    for mtxt in msgs:
        send(mtxt)
    (out / 'state.json').write_text(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()),
                                               'gm': {m: sorted(v) for m, v in now.items()}, 'tr2': track, 'cl': closed[-500:]}))
    if csv:
        send_doc('algoritma_karnesi_' + today + '.csv', csv, 'Tüm sinyaller: giriş, son fiyat, getiri, durum')


if __name__ == '__main__':
    main()
