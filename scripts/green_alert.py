"""Yeşil ışık bildirimi: Borsa İstanbul'da 8 koşulun hepsi yeşile YENİ dönen hisseleri Telegram'a gönderir.
Koşullar sitedeki (yalnız sahibine görünen) Yeşil ışık bölümüyle aynıdır. Önceki liste state.json'da tutulur.
Kullanım: green_alert.py <önceki state.json veya yok> <çıktı klasörü>   (TELEGRAM_TOKEN, TELEGRAM_CHAT ortam değişkenleri)"""
import json, os, pathlib, sys, time, urllib.error, urllib.parse, urllib.request

RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/'


def get(u):
    if 'raw.githubusercontent' in u:
        u += '?v=' + str(int(time.time()))
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'SinanlaFinans/1.0'}), timeout=60) as r:
        return json.loads(r.read())


def age_h(j):
    """Veri dosyasının yaşı (saat); damga yoksa çok eski say"""
    try:
        import calendar
        return (time.time() - calendar.timegm(time.strptime(j['t'][:16], '%Y-%m-%dT%H:%M'))) / 3600
    except Exception:  # noqa: BLE001
        return 999.0


def bar_day(m):
    """Piyasanın son işlem günü (TradingView günlük mum tarihi); alınamazsa None"""
    ep, tk = {'b': ('turkey', 'BIST:XU100'), 'u': ('america', 'AMEX:SPY')}[m]
    try:
        rq = urllib.request.Request(f'https://scanner.tradingview.com/{ep}/scan', json.dumps({'symbols': {'tickers': [tk]}, 'columns': ['time']}).encode(),
                                    {'Content-Type': 'application/json', 'User-Agent': 'SinanlaFinans/1.0'})
        with urllib.request.urlopen(rq, timeout=30) as r:
            return time.strftime('%Y-%m-%d', time.gmtime(json.loads(r.read())['data'][0]['d'][0] + 3 * 3600))
    except Exception:  # noqa: BLE001
        return None


def stale(m, files, sched):
    """Sinyal üretmeye engel bir durum varsa nedeni, yoksa ''. Eski veriyle AL/SAT yazılmaz."""
    if age_h(files[0]) > 4:
        return f'fiyat verisi {age_h(files[0]):.0f} saattir yenilenmedi'
    if any(age_h(f) > 48 for f in files[1:]):
        return 'ortalama ve gösterge verisi 2 günden eski'
    if sched:
        d, want = bar_day(m), time.strftime('%Y-%m-%d', time.gmtime(time.time() - 8 * 3600))
        if d and d < want:
            return 'bugün işlem yok (tatil) ya da bugünün verisi gelmedi'
    return ''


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
        if tv is None or tv * 1e6 < 5e7:  # günlük işlem en az 50 mn TL (geçmiş testte seçildi)
            continue
        pf = (b.get('pf') or {}).get(s) or []
        per = lambda k: pf[pi[k]] if k in pi and pi[k] < len(pf) else None
        p = q[0]
        if rules(p, g(s, 's50'), g(s, 's200'), g(s, 'ema20'), g(s, 'ema50'), per('1A'), per('3A'), g(s, 'rsi'), g(s, 'h52')):
            out[s] = {'p': p, 'm1': per('1A'), 'rsi': round(g(s, 'rsi'), 1), 's50': g(s, 's50'), 's200': g(s, 's200'), 'e20': g(s, 'ema20'), 'e50': g(s, 'ema50'), 'm3': per('3A'), 'h52': g(s, 'h52'), 'tv': tv * 1e6}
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
            out[s] = {'p': p, 'm1': per('1A'), 'rsi': round(g(s, 'rsi'), 1), 's50': g(s, 's50'), 's200': g(s, 's200'), 'e20': g(s, 'ema20'), 'e50': g(s, 'ema50'), 'm3': per('3A'), 'h52': g(s, 'h52'), 'tv': q[0] * q[2]}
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
        k = [x for x in k if x[6] < time.time() * 1000]  # yalnız kapanmış günlük mumlar (Binance günü 03:00 TSİ'de kapanır)
        if not k or time.time() - k[-1][6] / 1000 > 26 * 3600:  # mum eski: bu coinden sinyal üretme
            continue
        c = [float(x[4]) for x in k]; h = [float(x[2]) for x in k]
        if len(c) < 220:
            continue
        p = c[-1]
        m1 = (p / c[-31] - 1) * 100; m3 = (p / c[-91] - 1) * 100
        s50, s200, e20, e50, r, h52 = sma(c, 50), sma(c, 200), ema(c, 20), ema(c, 50), rsi14(c), max(h[-365:])
        if rules(p, s50, s200, e20, e50, m1, m3, r, h52):
            out[sym[:-4]] = {'p': p, 'm1': m1, 'rsi': round(r, 1), 's50': s50, 's200': s200, 'e20': e20, 'e50': e50, 'm3': m3, 'h52': h52, 'tv': float(t['quoteVolume']),
                             'ohlc': [[float(x[1]), float(x[2]), float(x[3]), float(x[4])] for x in k[-130:]]}
        time.sleep(0.1)
    return out


def _bench(mk):
    """Pazarın ölçütü: (ad, günler, kapanışlar, son değer, bugünkü %, sembolün bugünkü %'si fonksiyonu, gün etiketi)"""
    import datetime as _dt
    WH = RAW.replace('/live/', '/wh/')

    def series(h):
        days, d = [], h['d0']
        for dd in h['dd']:
            d += dd
            days.append(d)
        return days, [float(v) if v is not None else None for v in h['c']]
    if mk == 'b':
        b = get(RAW + 'bist.json'); q = b.get('q') or {}; x = q.get('XU100')
        days, C = series(get(RAW + 'bh/XU100.json'))
        f = lambda s: float(q[s][1]) if q.get(s) and q[s][1] is not None else None  # noqa: E731
        return 'BIST 100', days, C, float(x[0]) if x and x[0] else C[-1], float(x[1]) if x and x[1] is not None else None, f, 'Bugün'
    if mk == 'u':
        b = get(RAW + 'bist.json'); x = (b.get('wx') or {}).get('SPX') or (b.get('fx') or {}).get('SPX')
        days, C = series(get(WH + 'FOREXCOM_SPXUSD.json'))
        q = get(RAW + 'live.json').get('q') or {}
        f = lambda s: float(q[s][1]) if q.get(s) and q[s][1] is not None else None  # noqa: E731
        return 'S&P 500', days, C, float(x[0]) if x and x[0] else C[-1], float(x[1]) if x and x[1] is not None else None, f, 'Bugün'
    if mk == 'c':
        k = get(BN + 'klines?symbol=BTCUSDT&interval=1d&limit=400')
        days = [int(r[0] // 86400000) for r in k]; C = [float(r[4]) for r in k]
        cache = {}

        def f(s):
            if s not in cache:
                try:
                    cache[s] = float(get(BN + 'ticker/24hr?symbol=' + s.replace('USDT', '') + 'USDT')['priceChangePercent'])
                except Exception:  # noqa: BLE001
                    cache[s] = None
            return cache[s]
        return 'Bitcoin', days, C, C[-1], (C[-1] / C[-2] - 1) * 100 if len(C) > 1 else None, f, 'Son 24 saat'
    return None


def bench_lines(op, closed, today):
    """Her pazarda kendi ölçütüyle kıyas (BIST 100, S&P 500, Bitcoin): bugünkü getiri ve sinyal açılışından bu yana."""
    import datetime as _dt
    out = []
    for mk in ('b', 'u', 'c'):
        ob = [z for z in op if z[0].startswith(mk + ':')]
        cl = [c for c in closed if c['k'].startswith(mk + ':')]
        if not ob and not cl:
            continue
        try:
            nm, days, C, xnow, xch, sig, lab = _bench(mk)
        except Exception as e:  # noqa: BLE001
            print('ölçüt alınamadı:', mk, type(e).__name__)
            continue

        def ix_at(ds):
            try:
                dn = (_dt.date.fromisoformat(ds[:10]) - _dt.date(1970, 1, 1)).days
            except ValueError:
                return None
            v = None
            for i, dy in enumerate(days):
                if dy > dn:
                    break
                if C[i]:
                    v = C[i]
            return v
        tag = MK[mk][0].split(' ', 1)[0]
        if xch is not None:
            dl = [v for v in (sig(z[0].split(':', 1)[1]) for z in ob) if v is not None]
            if dl:
                avg = sum(dl) / len(dl)
                out.append(f"{tag} {lab} {nm} %{fmt(xch)} · açık sinyaller ort. %{fmt(avg)} → " + ('endeksi <b>geçiyoruz</b> ✅' if avg > xch else 'endeksin <b>gerisindeyiz</b> ❌'))
            else:
                out.append(f"{tag} {lab} {nm} %{fmt(xch)}")
        rs, ix = [], []
        for k, t, r in ob:
            e = ix_at(t['d'])
            if e:
                rs.append(r); ix.append((xnow / e - 1) * 100)
        for c in cl:
            e, xx = ix_at(c['d']), ix_at(c['xd'])
            if e and xx:
                rs.append(c['r']); ix.append((xx / e - 1) * 100)
        if rs:
            beat = sum(1 for a, b2 in zip(rs, ix) if a > b2)
            ma, mb = sum(rs) / len(rs), sum(ix) / len(ix)
            out.append(f"   Açılıştan bu yana ({len(rs)} işlem): algoritma ort. %{fmt(ma)} · aynı günlerde {nm} %{fmt(mb)} → "
                       + (f"%{fmt(ma - mb)} puan <b>önde</b>" if ma > mb else f"%{fmt(mb - ma)} puan <b>geride</b>") + f" · {beat}/{len(rs)} işlem geçti")
    return out


def karne_pdf(op, closed, today):
    """Algoritma karnesi PDF: özet kutuları, pazar başına açık sinyaller, kapanan işlemler."""
    from fpdf import FPDF
    import glob
    reg = (glob.glob('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf') or [None])[0]
    bold = (glob.glob('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') or [None])[0]
    pdf = FPDF(format='A4'); pdf.set_auto_page_break(True, 14); pdf.set_margins(12, 12, 12)
    fam = 'Helvetica'
    if reg and bold:
        pdf.add_font('DV', '', reg); pdf.add_font('DV', 'B', bold); fam = 'DV'
    pdf.add_page()
    NAVY, GRN, RED, MUT, LINE = (31, 79, 209), (15, 138, 95), (198, 47, 59), (107, 114, 128), (234, 236, 240)
    pdf.set_fill_color(*NAVY); pdf.rect(0, 0, 210, 26, 'F')
    pdf.set_text_color(255, 255, 255); pdf.set_font(fam, 'B', 17); pdf.set_xy(12, 7); pdf.cell(0, 8, 'Yeşil Işık Algoritması · Karne')
    pdf.set_font(fam, '', 9.5); pdf.set_xy(12, 15); pdf.cell(0, 6, f'Sinanla Finans · {today} · Kişisel takip, yatırım tavsiyesi değildir')
    pdf.set_text_color(17, 19, 24); pdf.set_y(32)
    win = [c for c in closed if c['r'] > 0]
    allr = [c['r'] for c in closed] + [z[2] for z in op]
    boxes = [('Kapanan işlem', str(len(closed))), ('Kazanma oranı', f"%{fmt(len(win) / len(closed) * 100)}" if closed else '—'),
             ('Kapanan ort.', f"%{fmt(sum(c['r'] for c in closed) / len(closed))}" if closed else '—'),
             ('Açık sinyal', str(len(op))), ('Açık ort.', f"%{fmt(sum(z[2] for z in op) / len(op))}" if op else '—'),
             ('Tümü ort.', f"%{fmt(sum(allr) / len(allr))}" if allr else '—')]
    w = 186 / 3
    for i, (k, v) in enumerate(boxes):
        x, y = 12 + (i % 3) * w, 32 + (i // 3) * 19
        pdf.set_draw_color(*LINE); pdf.set_fill_color(246, 247, 249); pdf.rect(x + 1, y, w - 2, 16, 'DF')
        pdf.set_xy(x + 4, y + 2); pdf.set_font(fam, '', 8.5); pdf.set_text_color(*MUT); pdf.cell(w - 8, 4, k)
        col = (17, 19, 24)
        if v.startswith('%'):
            try:
                n = float(v[1:].replace('.', '').replace(',', '.')); col = GRN if n > 0 else RED if n < 0 else col
            except ValueError:
                pass
        pdf.set_xy(x + 4, y + 7); pdf.set_font(fam, 'B', 13); pdf.set_text_color(*col); pdf.cell(w - 8, 7, v)
    pdf.set_y(72); pdf.set_text_color(17, 19, 24)

    def table(title, head, widths, rows, rcol):
        if pdf.get_y() > 250:
            pdf.add_page()
        pdf.set_font(fam, 'B', 12); pdf.cell(0, 9, title, new_x='LMARGIN', new_y='NEXT')
        pdf.set_fill_color(*NAVY); pdf.set_text_color(255, 255, 255); pdf.set_font(fam, 'B', 8.5)
        for h, wd in zip(head, widths):
            pdf.cell(wd, 7, h, border=0, fill=True, align='C')
        pdf.ln()
        pdf.set_font(fam, '', 8.5)
        for i, r in enumerate(rows):
            if pdf.get_y() > 280:
                pdf.add_page()
            pdf.set_fill_color(*((248, 250, 253) if i % 2 else (255, 255, 255)))
            for j, (v, wd) in enumerate(zip(r, widths)):
                if j == rcol:
                    try:
                        n = float(str(v).replace('%', '').replace('.', '').replace(',', '.'))
                        pdf.set_text_color(*(GRN if n > 0.05 else RED if n < -0.05 else MUT))
                    except ValueError:
                        pass
                else:
                    pdf.set_text_color(17, 19, 24)
                pdf.cell(wd, 6.4, str(v), border='B', fill=True, align='L' if j == 0 else 'C')
            pdf.ln()
        pdf.ln(3)
    for mk in ('b', 'u', 'c', 'x'):
        L = [z for z in op if z[0].startswith(mk + ':')]
        if not L:
            continue
        cur = MK[mk][1]
        rows = [[k.split(':', 1)[1], t['d'], px(t['e'], cur), px(t.get('last', t['e']), cur), f"%{fmt(r)}", f"%{fmt(t.get('mx', 0))}", px(t['stop'], cur), str(int((time.mktime(time.strptime(today, '%Y-%m-%d')) - time.mktime(time.strptime(t['d'], '%Y-%m-%d'))) // 86400))] for k, t, r in L]
        table(MK[mk][0][2:].strip() + ' · açık sinyaller', ['Kod', 'Sinyal', 'Giriş', 'Son', 'Getiri', 'En yüksek', 'Çıkış çizgisi', 'Gün'],
              [24, 22, 24, 24, 20, 22, 32, 18], rows, 4)
    if closed:
        rows = [[c['k'].split(':', 1)[1], {'b': 'BIST', 'u': 'ABD', 'c': 'Kripto', 'x': 'Özel'}[c['k'][0]], c['d'], c['xd'], px(c['e'], MK[c['k'][0]][1]), px(c['x'], MK[c['k'][0]][1]), f"%{fmt(c['r'])}", c['w']] for c in reversed(closed[-200:])]
        table('Kapanan işlemler', ['Kod', 'Pazar', 'Sinyal', 'Çıkış', 'Giriş', 'Çıkış fiyatı', 'Getiri', 'Neden'], [22, 22, 22, 22, 24, 26, 20, 28], rows, 6)
    pdf.set_font(fam, '', 7.5); pdf.set_text_color(*MUT)
    pdf.multi_cell(0, 4, 'Kurallar: fiyat 50 ve 200 günlük ortalamanın üstünde, 50G > 200G, 20G > 50G, 1 ve 3 ay artıda, RSI 50–70, 52 hafta zirvesine %15 yakın. '
                         'Çıkış: kapanış 50 günlük ortalamanın %2 altına inince; en fazla 3 ay. BIST\'te günlük işlem en az 50 mn TL. Kapanış fiyatlarıyla hesaplanır.')
    return bytes(pdf.output())


def send_doc(name, data, caption=''):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        return
    bd = '----pvx' + str(int(time.time()))
    parts = []
    for k, v in (('chat_id', chat), ('caption', caption), ('parse_mode', 'HTML')):
        parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="document"; filename="{name}"\r\nContent-Type: application/pdf\r\n\r\n'.encode() + data + b'\r\n')
    parts.append(f'--{bd}--\r\n'.encode())
    req = urllib.request.Request('https://api.telegram.org/bot' + tok + '/sendDocument', data=b''.join(parts),
                                 headers={'Content-Type': 'multipart/form-data; boundary=' + bd})
    for k in range(4):  # Telegram bağlantısı ara sıra kopuyor: tekrar dene; olmazsa rapor atlanır, iş düşmez
        try:
            urllib.request.urlopen(req, timeout=60).read()
            return
        except (urllib.error.URLError, OSError) as e:
            print('PDF gönderilemedi, tekrar denenecek:', type(e).__name__)
            time.sleep(5 * (k + 1))
    print('PDF raporu bu sefer gönderilemedi.')


def send(text):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        print('Telegram ayarı yok; mesaj gönderilmedi.')
        return
    data = urllib.parse.urlencode({'chat_id': chat, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': 'true'}).encode()
    for k in range(4):
        try:
            urllib.request.urlopen('https://api.telegram.org/bot' + tok + '/sendMessage', data=data, timeout=30).read()
            return
        except urllib.error.HTTPError:
            raise
        except (urllib.error.URLError, OSError) as e:
            if k == 3:
                raise
            print('Mesaj gönderilemedi, tekrar denenecek:', type(e).__name__)
            time.sleep(5 * (k + 1))


def levels(d):
    """Giriş üst sınırı ve çıkış çizgisi: kapanış 50 günlük ortalamanın %2 altına inerse çık (her gün güncellenir)."""
    if d.get('L'):
        return d['L']
    p = d['p']; stop = d['s50'] * 0.98
    return {'lim': p * 1.02, 'stop': stop, 'risk': (p - stop) / p * 100, 'tgt': p + 2 * (p - stop), 'tgt2': p + 4 * (p - stop)}


def tg2(t):
    return t.get('tgt2') or (t['e'] + 2 * (t['tgt'] - t['e']) if t.get('tgt') else None)


def lvl(t, cur):
    """Takipteki işlemin bütün seviyeleri tek satırda: grafik açmaya gerek kalmasın"""
    r = [f"Giriş {px(t['e'], cur)}", f"Stop {px(t['stop'], cur)}"]
    if t.get('tgt'):
        r.append(f"Hedef 1 {px(t['tgt'], cur)}{' ✅' if t.get('th') else ''}")
    if tg2(t):
        r.append(f"Hedef 2 {px(tg2(t), cur)}")
    return ' · '.join(r)


def reasons(d):
    """Sinyalin nedeni: 8 koşulun okunur hali"""
    if d.get('R'):
        return d['R']
    R = []
    if d.get('s200'): R.append(f"Fiyat 50 ve 200 günlük ortalamanın üstünde; 50G > 200G (uzun vadeli yükseliş trendi)")
    if d.get('e20') and d.get('e50'): R.append("Kısa vadeli ortalama (EMA20) orta vadelinin (EMA50) üstünde: momentum yukarı")
    if d.get('m3') is not None: R.append(f"Getiri: 1 ay %{fmt(d['m1'])}, 3 ay %{fmt(d['m3'])} (ikisi de artıda)")
    R.append(f"RSI {fmt(d['rsi'])}: güçlü ama aşırı alımda değil (50–70 arası)")
    if d.get('h52'):
        g52 = (1 - d['p'] / d['h52']) * 100
        R.append('52 haftalık zirvede' if g52 <= 0.05 else f"52 haftalık zirvenin %{fmt(g52)} altında (zirveye yakın)")
    return R


def hist_ohlc(m, s, d):
    """Grafik için son ~130 günlük mum verisi"""
    if d.get('ohlc'):
        return d['ohlc']
    if d.get('cs'):
        c = d['cs']; return [[c[i - 1] if i else c[i], max(c[i], c[i - 1] if i else c[i]), min(c[i], c[i - 1] if i else c[i]), c[i]] for i in range(len(c))]
    try:
        if m == 'b':
            j = get(RAW + 'bh/' + s + '.json')
        elif m == 'u':
            j = get('https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/wh/' + s + '.json')
        else:
            return None
        c = j['c']; n = len(c)
        o, h, l = (j.get('o'), j.get('h'), j.get('l'))
        ok = lambda a: a if a and len(a) == n else None
        o, h, l = ok(o), ok(h), ok(l)
        rows = [[(o[i] if o else c[i - 1] if i else c[i]), (h[i] if h else c[i]), (l[i] if l else c[i]), c[i]] for i in range(n)]
        return rows[-130:]
    except Exception as e:  # noqa: BLE001
        print('Grafik verisi alınamadı:', type(e).__name__)
        return None


def chart_png(s, d, m):
    """İşlem planı görseli: mumlar, 50G ortalama, Giriş / Stop / Hedef çizgileri ve Neden kutusu"""
    try:
        import io
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        from matplotlib.patches import Rectangle
    except Exception:  # noqa: BLE001
        return None
    rows = hist_ohlc(m, s, d)
    if not rows or len(rows) < 30:
        return None
    L = levels(d); cur = MK[m][1]
    rows = rows[-120:]
    rows[-1][3] = d['p']
    bg, grid, up, dn = '#0b1220', '#1e293b', '#22c55e', '#ef4444'
    fig, ax = plt.subplots(figsize=(8, 5.2), dpi=130)
    fig.patch.set_facecolor(bg); ax.set_facecolor(bg)
    for i, (o, h, l, c) in enumerate(rows):
        col = up if c >= o else dn
        ax.plot([i, i], [l, h], color=col, lw=0.8, zorder=2)
        ax.add_patch(Rectangle((i - 0.33, min(o, c)), 0.66, max(abs(c - o), (h - l) * 0.02 or 1e-9), color=col, zorder=3))
    cl = [r[3] for r in rows]
    ma = [sum(cl[max(0, i - 49):i + 1]) / len(cl[max(0, i - 49):i + 1]) for i in range(len(cl))]
    ax.plot(range(len(cl)), ma, color='#60a5fa', lw=1.2, alpha=.8, zorder=1, label='50 günlük ort.')
    n = len(rows); x0 = n - 1; xe = n + 14
    for y, lab, col in ((L['tgt2'], 'Hedef 2', '#16a34a'), (L['tgt'], 'Hedef 1', up), (d['p'], 'Giriş', '#e2e8f0'), (L['stop'], 'Stop', dn)):
        ax.plot([x0, xe], [y, y], color=col, lw=2, zorder=4)
        ax.scatter([xe], [y], s=60, color=col, zorder=5)
        ax.annotate(f" {lab}  {px(y, cur)} ", (xe + 1, y), va='center', ha='left', fontsize=10, fontweight='bold',
                    color='#0b1220' if lab != 'Stop' else 'white', bbox=dict(boxstyle='round,pad=0.3', fc=col, ec='none'), zorder=6)
    ax.annotate('', xy=(x0 + 6, L['tgt2']), xytext=(x0 + 6, d['p']), arrowprops=dict(arrowstyle='->', color=up, lw=1.6))
    lo = min(min(r[2] for r in rows), L['stop']); hi = max(max(r[1] for r in rows), L['tgt2'])
    pad = (hi - lo) * 0.06; ax.set_ylim(lo - pad, hi + pad); ax.set_xlim(-1, xe + 13)
    # neden kutusu: sinyalin oluştuğu son 10 mum
    ax.add_patch(Rectangle((n - 11, min(r[2] for r in rows[-10:])), 10, max(r[1] for r in rows[-10:]) - min(r[2] for r in rows[-10:]),
                           fill=True, fc=(0.98, 0.75, 0.15, 0.12), ec='#f59e0b', lw=1.4, zorder=1))
    ax.annotate('Neden: ' + (d.get('NB') or 'trend + momentum'), (n - 11, max(r[1] for r in rows[-10:])), xytext=(0, 6), textcoords='offset points', fontsize=8.5,
                color='#0b1220', fontweight='bold', bbox=dict(boxstyle='round,pad=0.25', fc='#f59e0b', ec='none'), zorder=6)
    ax.grid(color=grid, lw=0.6); ax.tick_params(colors='#94a3b8', labelsize=8); ax.set_xticks([])
    for sp in ax.spines.values(): sp.set_color(grid)
    ax.yaxis.tick_right()
    ttl = {'b': 'Borsa İstanbul', 'u': 'ABD', 'c': 'Kripto', 'x': 'kısa vade · 1 hafta'}.get(m, '')
    ax.set_title(f"İŞLEM PLANI · {d.get('name') or s}  ({ttl})", color='white', fontsize=13, fontweight='bold', loc='left', pad=10)
    ax.text(0.01, 0.02, 'Sinanla Finans · yatırım tavsiyesi değildir', transform=ax.transAxes, color='#64748b', fontsize=7.5)
    buf = io.BytesIO(); fig.savefig(buf, format='png', facecolor=bg, bbox_inches='tight'); plt.close(fig)
    return buf.getvalue()


def send_photo(png, caption):
    tok, chat = (os.environ.get('TELEGRAM_TOKEN') or '').strip(), (os.environ.get('TELEGRAM_CHAT') or '').strip()
    if not tok or not chat:
        return False
    bd = '----pvx' + str(int(time.time() * 1000))
    parts = [f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in (('chat_id', chat), ('caption', caption[:1020]), ('parse_mode', 'HTML'))]
    parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="photo"; filename="plan.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + png + b'\r\n')
    parts.append(f'--{bd}--\r\n'.encode())
    try:
        urllib.request.urlopen(urllib.request.Request('https://api.telegram.org/bot' + tok + '/sendPhoto', data=b''.join(parts),
                                                      headers={'Content-Type': 'multipart/form-data; boundary=' + bd}), timeout=60).read()
        return True
    except Exception as e:  # noqa: BLE001
        print('Fotoğraf gönderilemedi:', type(e).__name__)
        return False


def plan_caption(s, d, m):
    L = levels(d); cur = MK[m][1]
    R = reasons(d)
    return (f"🟢 <b>ŞİMDİ AL · {d.get('name') or s}</b> · {px(d['p'], cur)}  ({MK[m][0]})\n"
            + (f"⭐ <i>{d['TOP']}</i>\n" if d.get('TOP') else '') + "\n"
            f"✅ <b>Giriş:</b> şimdi, en fazla {px(L['lim'], cur)} (limit emir)\n"
            f"🛑 <b>Stop:</b> kapanış {px(L['stop'], cur)} altına inerse çık (risk %{fmt(L['risk'])}{' ⚠️ yüksek, küçük pozisyon' if L['risk'] > 15 else ''})\n"
            f"🎯 <b>Hedef 1:</b> {px(L['tgt'], cur)} (%{fmt((L['tgt'] / d['p'] - 1) * 100)}) → yarısını sat, stopu girişe çek\n"
            f"🎯 <b>Hedef 2:</b> {px(L['tgt2'], cur)} (%{fmt((L['tgt2'] / d['p'] - 1) * 100)}) → kalanını sat\n"
            + (f"📌 {d['TX']}\n" if d.get('TX') else '') + (f"💧 Günlük işlem: {big(d['tv'], cur)}\n" if d.get('tv') else '') + "\n"
            f"🔎 <b>Neden:</b>\n" + '\n'.join('• ' + r for r in R) + f"\n\n{link(m, s)}")


def sma_last(c, n=200):
    return sum(c[-n:]) / n if len(c) >= n else None


XL = [('XAUUSD', 'Altın ons (XAU/USD)', 'w', 'GOLD'), ('XAGUSD', 'Gümüş ons (XAG/USD)', 'w', 'SILVER'), ('NASDAQ', 'Nasdaq 100 endeksi (NDX)', 'n', 'NDX'),
      ('BTC', 'Bitcoin', 'c', 'BTCUSDT'), ('ETH', 'Ethereum', 'c', 'ETHUSDT'), ('EURUSD', 'Euro/Dolar paritesi (EUR/USD)', 'f', 'EURUSD')]

# kısa vade risk ölçüsü (%): limit payı, stop, hedef. Parite az oynadığı için dar tutulur.
XR = {'EURUSD': (0.25, 1.0, 2.0)}


def xr(s):
    return XR.get(s, (1.0, 4.0, 8.0))


XN = {k: n for k, n, *_ in XL}


def green_x():
    """Özel liste: altın, gümüş, Nasdaq, BTC, ETH. Aynı 8 kural; durumları her gün raporlanır."""
    st = {}
    for key, name, src, sym in XL:
        try:
            if src in ('w', 'f'):  # günlük geçmiş (wh dalı) + bugünkü canlı fiyat
                w = get(RAW.replace('/live/', '/wh/') + ('OANDA_' if src == 'w' else 'FX_') + key + '.json'); c = list(w['c']); h = c
                last = w['d0'] + sum(w['dd']); today_d = int(time.time() // 86400)
                if today_d - last > 5:
                    print('Günlük geçmiş eski, atlandı:', key); continue
                try:
                    jb = get(RAW + 'bist.json'); lp = jb['fx'][sym][0] if age_h(jb) < 12 else None
                    if lp and last < today_d:
                        c.append(float(lp))
                except Exception:  # noqa: BLE001
                    pass
                n1, n3, nh = 22, 64, 252
            elif src == 'n':  # Nasdaq 100 endeksi: günlük şekil QQQ geçmişinden, seviye canlı NDX puanına ölçeklenir
                c = get(RAW + 'uh/QQQ.json')['d']['c']
                jb = get(RAW + 'bist.json'); lp = float(jb['fx'][sym][0])
                if age_h(jb) > 12:
                    print('Nasdaq fiyatı eski, atlandı'); continue
                c = [v * lp / c[-1] for v in c]; h = c; n1, n3, nh = 22, 64, 252
            else:
                k = [x for x in get(BN + 'klines?symbol=' + sym + '&interval=1d&limit=400') if x[6] < time.time() * 1000]
                c = [float(x[4]) for x in k]; h = [float(x[2]) for x in k]; n1, n3, nh = 31, 91, 365
        except Exception as e:  # noqa: BLE001
            print('Özel liste verisi alınamadı:', key, type(e).__name__); continue
        if len(c) < 220:
            continue
        # kısa vade (1 hafta): fiyat 50G ortalamanın üstünde ve bugün 10 günün en yüksek kapanışını ilk kez yaptı
        p = c[-1]; s50, e10 = sma(c, 50), ema(c, 10); hi10 = max(c[-10:])
        brk = p >= hi10 and c[-2] < max(c[-11:-1])
        st[key] = {'p': p, 'm1': (p / c[-n1] - 1) * 100, 'rsi': round(rsi14(c), 1), 's50': s50, 'e10': e10, 'up': p > s50,
                   'g': p > s50 and brk, 'gap': (p / hi10 - 1) * 100, 'name': name, 'sym': sym, 'src': src,
                   'ohlc': [[float(x[1]), float(x[2]), float(x[3]), float(x[4])] for x in k[-130:]] if src == 'c' else None, 'cs': c[-130:]}
    return st


def cr_s50(sym):
    try:
        k = [x for x in get(BN + 'klines?symbol=' + sym + 'USDT&interval=1d&limit=60') if x[6] < time.time() * 1000]
        c = [float(x[4]) for x in k]
        return (c[-1], sma_last(c, 50))
    except Exception:  # noqa: BLE001
        return (None, None)


def big(v, cur):
    return (f"{fmt(v / 1e9)} mr" if v >= 1e9 else f"{fmt(v / 1e6)} mn") + (' TL' if cur == '₺' else ' $')


def fmt(v):
    return f"{v:,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')


MK = {'b': ('🇹🇷 Borsa İstanbul', '₺'), 'u': ('🇺🇸 ABD', '$'), 'c': ('🪙 Kripto', '$'), 'x': ('⭐ Altın · Gümüş · Nasdaq · BTC · ETH · EUR/USD', '$')}
XTV = {'XAUUSD': 'OANDA-XAUUSD', 'XAGUSD': 'OANDA-XAGUSD', 'NASDAQ': 'NASDAQ-NDX', 'BTC': 'BINANCE-BTCUSDT', 'ETH': 'BINANCE-ETHUSDT', 'EURUSD': 'FX-EURUSD'}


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
            'c': 'https://www.tradingview.com/symbols/' + s + 'USDT/?exchange=BINANCE',
            'x': 'https://www.tradingview.com/symbols/' + XTV.get(s, s) + '/'}[m]


def entry_msg(s, d, m='b'):
    L = levels(d); cur = MK[m][1]
    return (f"🟢 <b>AL · {s}</b> · {px(d['p'], cur)}\n"
            f"Alım: en fazla {px(L['lim'], cur)} (limit emir)\n"
            f"🛑 Çıkış: kapanış {px(L['stop'], cur)} altına inerse (risk %{fmt(L['risk'])}{' ⚠️ yüksek, küçük pozisyon' if L['risk'] > 15 else ''})\n"
            f"🎯 Hedef 1: {px(L['tgt'], cur)} (%{fmt((L['tgt'] / d['p'] - 1) * 100)}) → yarısını sat, stopu girişe çek\n"
            f"🎯 Hedef 2: {px(L['tgt2'], cur)} (%{fmt((L['tgt2'] / d['p'] - 1) * 100)}) → kalanını sat\n"
            f"1 ay %{fmt(d['m1'])} · RSI {fmt(d['rsi'])}\n{link(m, s)}")


def intraday(prev_p, out):
    """Gün içi kontrol (seans açıkken 20 dakikada bir): takipteki işlemler stop, Hedef 1 ya da Hedef 2'ye değdi mi?
    Yalnız haber verir; stop kuralı kapanışa göre olduğu için işlemi kapatmaz. Aynı seviye için günde bir kez yazar."""
    st = json.loads(prev_p.read_text()) if prev_p.exists() else {}
    track = st.get('tr2') or {}
    if not track:
        print('takipte işlem yok'); return
    day = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 3 * 3600))
    src = {}
    try:
        src['b'] = get(RAW + 'bist.json')
    except Exception as e:  # noqa: BLE001
        print('bist.json alınamadı:', type(e).__name__)
    try:
        src['u'] = get(RAW + 'live.json')
    except Exception as e:  # noqa: BLE001
        print('live.json alınamadı:', type(e).__name__)
    for k in list(src):
        if age_h(src[k]) > 1.5:  # gün içi: 90 dakikadan eski fiyatla hedef/stop haberi verilmez
            print('gün içi fiyat eski, atlandı:', k); del src[k]
    fx = (src.get('b') or {}).get('fx') or {}
    xsym = {k: sym for k, _, _, sym in XL}

    def bn(sym):
        try:
            return float(get(BN + 'ticker/price?symbol=' + sym)['price'])
        except Exception:  # noqa: BLE001
            return None

    def live(m, s):
        try:
            if m == 'b':
                return src['b']['q'][s][0]
            if m == 'u':
                return src['u']['q'][s][0]
            if m == 'c':
                return bn(s + 'USDT')
            sym = xsym.get(s)
            if s in ('BTC', 'ETH'):
                return bn(sym)
            return float(fx[sym][0])
        except Exception:  # noqa: BLE001
            return None
    msgs = []
    for key, t in track.items():
        m, s = key.split(':', 1)
        p = live(m, s)
        if not p or not 0.5 < p / t['e'] < 2:
            continue
        cur = MK[m][1]; nm = XN.get(s, s) if m == 'x' else s; ch = (p / t['e'] - 1) * 100
        ia = t.setdefault('ia', {})
        hit = None
        if tg2(t) and p >= tg2(t):
            hit = ('h2', f"⚡🎯🎯 <b>Gün içi · {nm} HEDEF 2'ye ulaştı</b> · {px(p, cur)} (girişten %{fmt(ch)})\nKalanını satabilirsin.")
        elif t.get('tgt') and not t.get('th') and p >= t['tgt']:
            hit = ('h1', f"⚡🎯 <b>Gün içi · {nm} HEDEF 1'e ulaştı</b> · {px(p, cur)} (girişten %{fmt(ch)})\nYarısını satabilirsin; kalanında stopu giriş fiyatına çek.")
        elif t.get('th') and t.get('tgt') and p < t['tgt'] and p >= t['stop']:
            pk = max(t.get('pk') or p, p)
            hit = ('bz', f"⚠️ <b>Gün içi · {nm} Hedef 2 yolunda bozulma</b> · {px(p, cur)}, Hedef 1'in ({px(t['tgt'], cur)}) altına geri düştü"
                         + (f" (zirveden %{fmt((p / pk - 1) * 100)})" if pk > p else '') + "\nKârı korumak için kalanı satmayı düşün; stop girişte.")
        elif p < t['stop']:
            hit = ('st', f"⚠️ <b>Gün içi · {nm} stopun altında</b> · {px(p, cur)} (girişten %{fmt(ch)})\n"
                         + ("Kapanış da altında olursa SAT kesinleşir ve ayrıca yazılır. Beklemeden çıkmak istersen şimdi." if m != 'x' else "Kısa vadede stop kesin: SAT."))
        if t.get('th'):
            t['pk'] = max(t.get('pk') or p, p)  # hedef 1 sonrası görülen en yüksek fiyat
        if hit and ia.get(hit[0]) != day:
            ia[hit[0]] = day
            msgs.append(hit[1] + '\n' + lvl(t, cur))
    for mt in msgs:
        send(mt)
    print('gün içi bildirim:', len(msgs))
    st['tr2'] = track
    out.mkdir(parents=True, exist_ok=True)
    (out / 'state.json').write_text(json.dumps(st, ensure_ascii=False))


def main():
    if os.environ.get('YS_DEMO') == '1':  # örnek mesajlar (gerçek sinyal değil)
        try:
            jj = get(RAW + 'bh/THYAO.json'); cc = jj['c']
            dd = {'p': cc[-1], 'm1': (cc[-1] / cc[-22] - 1) * 100, 'm3': (cc[-1] / cc[-64] - 1) * 100, 'rsi': round(rsi14(cc), 1), 's50': sma(cc, 50), 's200': sma(cc, 200),
                  'e20': ema(cc, 20), 'e50': ema(cc, 50), 'h52': max(cc[-250:])}
            png = chart_png('THYAO', dd, 'b'); cap = '🧪 <b>ÖRNEK</b> (gerçek sinyal değildir: yeni işlem planı formatı)\n\n' + plan_caption('THYAO', dd, 'b')
            if not (png and send_photo(png, cap)):
                send(cap)
            L0 = levels(dd); e0 = dd['p']; R = L0['tgt'] - e0
            t = {'e': e0, 'stop': L0['stop'], 'tgt': L0['tgt'], 'tgt2': L0['tgt2']}
            ex = '🧪 <b>ÖRNEK</b> (gerçek değildir) · '
            send(ex + f"⚡🎯 <b>Gün içi · THYAO HEDEF 1'e ulaştı</b> · {px(L0['tgt'], '₺')} (girişten %{fmt((L0['tgt'] / e0 - 1) * 100)})\nYarısını satabilirsin; kalanında stopu giriş fiyatına çek.\n" + lvl(t, '₺'))
            t['th'] = '1'; t['stop'] = e0; pk = L0['tgt'] + R * 0.6; dn = L0['tgt'] - R * 0.15
            send(ex + f"⚠️ <b>Gün içi · THYAO Hedef 2 yolunda bozulma</b> · {px(dn, '₺')}, Hedef 1'in ({px(L0['tgt'], '₺')}) altına geri düştü (zirveden %{fmt((dn / pk - 1) * 100)})\nKârı korumak için kalanı satmayı düşün; stop girişte.\n" + lvl(t, '₺'))
            send(ex + f"⚡🎯🎯 <b>Gün içi · THYAO HEDEF 2'ye ulaştı</b> · {px(L0['tgt2'], '₺')} (girişten %{fmt((L0['tgt2'] / e0 - 1) * 100)})\nKalanını satabilirsin.\n" + lvl(t, '₺'))
            t2 = {'e': e0, 'stop': L0['stop'], 'tgt': L0['tgt'], 'tgt2': L0['tgt2']}; sp = L0['stop'] * 0.99
            send(ex + f"⚠️ <b>Gün içi · THYAO stopun altında</b> · {px(sp, '₺')} (girişten %{fmt((sp / e0 - 1) * 100)})\nKapanış da altında olursa SAT kesinleşir ve ayrıca yazılır. Beklemeden çıkmak istersen şimdi.\n" + lvl(t2, '₺'))
        except Exception as e:  # noqa: BLE001
            print('Örnek plan gönderilemedi:', type(e).__name__, e)
        return
    prev_p, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    if (os.environ.get('YS_MK') or '').strip() == 'i':
        return intraday(prev_p, out)
    st = json.loads(prev_p.read_text()) if prev_p.exists() else {}
    pg = st.get('gm') or ({'b': st['g']} if 'g' in st else {})  # pazar başına önceki yeşil liste
    track = st.get('tr2') or {('b:' + k): v for k, v in (st.get('tr') or {}).items()}
    closed = st.get('cl', [])  # kapanan sinyaller: karne için
    lastp = {}
    sa = (os.environ.get('YS_ALL') or '').strip()
    send_all = {'b', 'u', 'c', 'x'} if sa in ('1', 'true') else set(x for x in sa.split(',') if x in ('b', 'u', 'c', 'x'))
    MKS = [x for x in (os.environ.get('YS_MK') or 'b,u,c,x').split(',') if x in ('b', 'u', 'c', 'x')]  # bu çalışmada bakılacak pazarlar
    b = f = lv = pf = fu = None
    if 'b' in MKS:
        b, f = get(RAW + 'bist.json'), get(RAW + 'bist_fund.json')
    if 'u' in MKS:
        lv, pf, fu = get(RAW + 'live.json'), get(RAW + 'pf.json'), get(RAW + 'fund.json')
    nday = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 3 * 3600)); sched = os.environ.get('YS_SCHED') == '1'
    for m, fs in (('b', (b, f)), ('u', (lv, pf, fu))):
        why = stale(m, fs, sched) if m in MKS else ''
        if not why:
            continue
        print('sinyal üretilmedi:', m, why); MKS = [x for x in MKS if x != m]
        if m == 'b':
            b = f = None
        else:
            lv = pf = fu = None
        if st.setdefault('nt', {}).get(m) != nday:
            st['nt'][m] = nday
            send(f"⏸ <b>{MK[m][0]}: bugün sinyal yok</b>\nNeden: {why}. Eski veriyle AL/SAT yazmıyorum; açık işlemlerin stopunu aracı kurumundan takip et.")
    if not MKS:
        (out / 'state.json').write_text(json.dumps(st, ensure_ascii=False)); return
    now = {'b': green(b, f) if b else None, 'u': green_us(lv, pf, fu) if lv else None, 'c': green_cr() if 'c' in MKS else None}
    # kısa vade raporu günde bir kez: yedek saatlerde aynı gün yeniden gönderilmez (elle çalıştırma hariç)
    xday = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 3 * 3600))
    if 'x' in MKS and os.environ.get('YS_SCHED') == '1' and st.get('xd') == xday:
        print('kısa vade raporu bugün gönderildi, atlandı')
        MKS = [m for m in MKS if m != 'x']
    bdone = st.get('bd') == xday
    if MKS == ['b'] and os.environ.get('YS_SCHED') == '1' and bdone:
        print('BIST bildirimi bugün gönderildi, atlandı'); return
    xs = green_x() if 'x' in MKS else {}
    if 'x' in MKS:
        now['x'] = {k: v for k, v in xs.items() if v['g']}
    now = {m: v for m, v in now.items() if v is not None}
    print('Yeşil sayıları:', {k: len(v) for k, v in now.items()})  # depo herkese açık: adlar kayda yazılmaz
    cur_px = {'b': lambda s: (b['q'].get(s) or [None])[0], 'u': lambda s: (lv['q'].get(s) or [None])[0], 'c': lambda s: now['c'].get(s, {}).get('p'), 'x': lambda s: xs.get(s, {}).get('p')}
    s50_of = {'b': lambda s: fcol(f)(s, 's50'), 'u': lambda s: fcol(fu)(s, 's50'), 'c': lambda s: now['c'].get(s, {}).get('s50') or cr_s50(s)[1], 'x': lambda s: xs.get(s, {}).get('s50')}
    today = time.strftime('%Y-%m-%d'); msgs = []
    if os.environ.get('YS_TEST') == '1':
        msgs.append('✅ <b>Sinanla Finans bildirimi kuruldu.</b>\nYeşil ışığa yeni dönenler (Borsa İstanbul, ABD, kripto) giriş ve çıkış seviyesiyle buraya gelecek.\n\nŞu an yeşil: ' + ', '.join(f"{MK[m][0]} {len(v)}" for m, v in now.items()))
    # takip: stop / hedef
    ex = []
    for key, t in list(track.items()):
        if key.split(':', 1)[0] not in MKS:
            continue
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
        if m == 'x':  # kısa vade: stop (%4; EUR/USD %1), EMA10 altında kapanış ya da 7 gün
            if not 0.5 < p / t['e'] < 2:  # birim değişti (eski QQQ kaydı → NDX puanı): kaydı sessizce bırak
                del track[key]; continue
            e10 = xs.get(s, {}).get('e10'); nm = XN.get(s, s); lv0 = lvl(t, cur)
            if p < t['stop']:
                ex.append(f"🛑 <b>{nm} STOP · SAT</b> · kapanış {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('stop')
            elif tg2(t) and p >= tg2(t):
                ex.append(f"🎯🎯 <b>{nm} HEDEF 2 · KALANINI SAT</b> · {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('hedef 2')
            elif t.get('tgt') and not t.get('th') and p >= t['tgt']:
                t['th'] = today; t['stop'] = max(t['stop'], t['e'])
                ex.append(f"🎯 <b>{nm} HEDEF 1 · YARISINI SAT</b> · {px(p, cur)} (girişten %{fmt(ch)}). Stop girişe çekildi.\n{lvl(t, cur)}")
            elif t.get('th') and p < t['tgt'] and t.get('bzd') != today:
                t['bzd'] = today
                ex.append(f"⚠️ <b>{nm} Hedef 2 yolunda bozulma</b> · kapanış {px(p, cur)}, Hedef 1'in altına geri düştü (girişten %{fmt(ch)}). Kârı korumak için kalanı satmayı düşün.\n{lv0}")
            elif e10 and p < e10:
                ex.append(f"🔻 <b>{nm} SAT</b> · kapanış {px(p, cur)}, 10 günlük ortalamanın altında (girişten %{fmt(ch)})\n{lv0}"); close('çıkış')
            elif age >= 7:
                ex.append(f"⌛ <b>{nm} SAT</b> · 1 hafta doldu · {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('süre')
            continue
        v = s50_of[m](s)
        if v:
            t['stop'] = v * 0.98  # çıkış çizgisi her gün 50 günlük ortalamaya göre güncellenir
            if t.get('th'):
                t['stop'] = max(t['stop'], t['e'])  # hedef 1 geldiyse stop en az giriş fiyatı
        lv0 = lvl(t, cur)
        if p < t['stop']:
            ex.append(f"🛑 <b>{s} STOP · SAT</b> ({MK[m][0]}) · kapanış {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('çıkış')
        elif tg2(t) and p >= tg2(t):
            ex.append(f"🎯🎯 <b>{s} HEDEF 2 · KALANINI SAT</b> ({MK[m][0]}) · {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('hedef 2')
        elif t.get('tgt') and not t.get('th') and p >= t['tgt']:
            t['th'] = today; t['stop'] = max(t['stop'], t['e'])
            ex.append(f"🎯 <b>{s} HEDEF 1 · YARISINI SAT</b> ({MK[m][0]}) · {px(p, cur)} (girişten %{fmt(ch)}). Stop girişe çekildi.\n{lvl(t, cur)}")
        elif t.get('th') and p < t['tgt'] and t.get('bzd') != today:
            t['bzd'] = today
            ex.append(f"⚠️ <b>{s} Hedef 2 yolunda bozulma</b> ({MK[m][0]}) · kapanış {px(p, cur)}, Hedef 1'in altına geri düştü (girişten %{fmt(ch)}). Kârı korumak için kalanı satmayı düşün.\n{lv0}")
        elif age >= 91:
            ex.append(f"⌛ <b>{s} SAT</b> ({MK[m][0]}) 3 ay doldu · {px(p, cur)} (girişten %{fmt(ch)})\n{lv0}"); close('süre')
    pics = []
    for m in MKS:
        prev = [] if m in send_all else pg.get(m)
        if prev is None:  # bu pazar ilk kez: yalnız kaydet
            continue
        new = [s for s in now[m] if s not in prev and (m + ':' + s) not in track]  # zaten takipteyse yeniden sinyal verme (giriş fiyatı korunur)
        if not new:
            if m != 'x':  # yeni sinyal yoksa da günlük durum mesajı gönder
                cur = MK[m][1]
                op = [(k.split(':', 1)[1], t) for k, t in track.items() if k.startswith(m + ':')]
                ln = [f"📋 <b>{MK[m][0]} · günlük durum</b>", '', 'Bugün <b>yeni</b> al sinyali yok.']
                if now[m]:
                    ln.append(f"Şu an yeşil ışıkta ({len(now[m])}): " + ', '.join(sorted(now[m])[:40]))
                if op:
                    ln += ['', f"<b>Takipteki pozisyonlar ({len(op)}):</b>"]
                    for k, t in sorted(op, key=lambda z: -(z[1].get('last', z[1]['e']) / z[1]['e']))[:25]:
                        lp = t.get('last', t['e']); ch = (lp / t['e'] - 1) * 100
                        ln.append(f"{'🟢' if ch >= 0 else '🔴'} <b>{k}</b> şimdi {px(lp, cur)} (%{fmt(ch)})\n   {lvl(t, cur)}")
                msgs.append('\n'.join(ln))
            continue
        new.sort(key=lambda k: -(now[m][k].get('tv') or 0))  # önce hacmi yüksek olanlar
        TOPN = {'b': 5, 'u': 3, 'c': 3}.get(m, 15)
        body = [f"🟢 <b>{'Kısa vade (1 hafta) · ' if m == 'x' else 'Yeşil ışık · '}{MK[m][0]}</b> ({len(new)} sinyal" + (f", hacmi en yüksek {TOPN} tanesi" if len(new) > TOPN else '') + ")", '']
        for s in new[:TOPN]:
            d = now[m][s]; L = levels(d)
            if s == new[0] and len(new) > 1 and m != 'x':
                d['TOP'] = 'Günün seçimi: bugünkü sinyaller içinde hacmi en yüksek. Tek hisse alacaksan bu.'
            if m == 'x':
                p0 = d['p']; lm, sp, tg = xr(s)
                d['L'] = {'lim': p0 * (1 + lm / 100), 'stop': p0 * (1 - sp / 100), 'risk': sp, 'tgt': p0 * (1 + tg / 100), 'tgt2': p0 * (1 + 2 * tg / 100)}
                d['NB'] = '10 günün zirvesi kırıldı'
                d['TX'] = 'Hedefler gelmezse: kapanış 10 günlük ortalamanın altına inince ya da 1 hafta dolunca sat'
                d['R'] = ['Fiyat 50 günlük ortalamanın üstünde: ana trend yukarı',
                          f"Bugün 10 günün en yüksek kapanışı: yeni kırılım (1 ay %{fmt(d['m1'])})",
                          f"RSI {fmt(d['rsi'])}", f"Sat sinyali: kapanış 10 günlük ortalamanın ({px(d['e10'], '$')}) altına inerse"]
                pics.append((chart_png(s, d, m), plan_caption(s, d, m)))
                body += [f"🟢 <b>{d['name']}</b> · {px(p0, '$')} · işlem planı aşağıda 👇", '']
                track[m + ':' + s] = {'e': p0, 'stop': p0 * (1 - sp / 100), 'd': today, 'tgt': p0 * (1 + tg / 100), 'tgt2': p0 * (1 + 2 * tg / 100)}
                continue
                body += [f"🟢 <b>AL · {d['name']}</b> · {px(d['p'], '$')}\nAlım: en fazla {px(d['p'] * 1.01, '$')} (limit emir)\n🛑 Stop: {px(d['p'] * 0.96, '$')} altında kapanış (%4)\n🔻 Sat: kapanış 10 günlük ortalamanın ({px(d['e10'], '$')}) altına inince ya da 1 hafta dolunca\n{link(m, s)}", '']
                track[m + ':' + s] = {'e': d['p'], 'stop': d['p'] * 0.96, 'd': today}
                continue
            if len(pics) < 40:
                pics.append((chart_png(s, d, m), plan_caption(s, d, m)))
                body += [f"🟢 <b>{s}</b> · {px(d['p'], MK[m][1])} · işlem planı aşağıda 👇", '']
            else:
                body += [entry_msg(s, d, m), '']
            track[m + ':' + s] = {'e': d['p'], 'stop': L['stop'], 'd': today, 'tgt': L['tgt'], 'tgt2': L['tgt2']}
        if len(new) > TOPN:
            body += ['Diğer yeşiller (hacmi düşük, takipsiz): ' + ', '.join(new[TOPN:60]) + (' …' if len(new) > 60 else ''), '']
        body.append('Çıkış çizgisi her gün güncellenir; altında kapanınca ayrıca mesaj atılır. Yatırım tavsiyesi değildir.')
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
    if xs:
        L = ['⭐ <b>Kısa vade (1 hafta): altın, gümüş, Nasdaq, BTC, ETH, EUR/USD</b>', '']
        for key, *_ in XL:
            v = xs.get(key)
            if not v:
                continue
            tk = 'x:' + key
            if tk in track:
                t = track[tk]
                L.append(f"🟢 <b>{v['name']}</b> {px(v['p'], '$')} · {'<b>AL</b> (en fazla ' + px(t['e'] * (1 + xr(key)[0] / 100), '$') + ')' if v['p'] <= t['e'] * (1 + xr(key)[0] / 100) else 'elde tut, yeni alım yok'} · girişten %{fmt((v['p'] / t['e'] - 1) * 100)}\n   {lvl(t, '$')}")
            elif not v['up']:
                L.append(f"⚪ <b>{v['name']}</b> {px(v['p'], '$')} · trend aşağı (50G ort. altında) · bekle")
            else:
                L.append(f"🟡 <b>{v['name']}</b> {px(v['p'], '$')} · trend yukarı · " + ('10 günlük zirvede, yeni kırılım bekleniyor' if v['gap'] > -0.05 else f"10 günlük zirveye %{fmt(-v['gap'])} uzak · kırarsa al"))
        L += ['', 'Al: fiyat 50G ortalamanın üstündeyken 10 günün en yüksek kapanışını yapınca. Hedef 1 gelince yarısını, Hedef 2 gelince kalanını sat. Sat: stop (%4; EUR/USD %1), 10G ortalamanın altında kapanış ya da 1 hafta.']
        msgs.append('\n'.join(L))
    # ---- karne: açık ve kapanan sinyallerin sonucu ----
    closed_all = closed
    closed = [c for c in closed_all if c['k'].split(':', 1)[0] in MKS]
    mtrack = {k: t for k, t in track.items() if k.split(':', 1)[0] in MKS}
    if mtrack or closed:
        op = sorted(((k, t, (t.get('last', t['e']) / t['e'] - 1) * 100) for k, t in mtrack.items()), key=lambda z: -z[2])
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
        try:
            lines += bench_lines(op, closed, today)
        except Exception as e:  # noqa: BLE001
            print('kıyas hatası:', type(e).__name__)
        for mk in ('b', 'u', 'c', 'x'):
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
        try:
            csv = karne_pdf(op, closed, today)
        except Exception as e:  # noqa: BLE001
            print('PDF oluşturulamadı:', type(e).__name__, e); csv = None
        cut = next((i for i, x in enumerate(lines) if i > 1 and x.startswith('<b>')), len(lines))
        kar = [x for x in lines[:cut] if x][:10]
    else:
        csv = None; kar = []
    for mtxt in msgs:
        send(mtxt)
    for png, cap in pics:
        if not (png and send_photo(png, cap)):
            send(cap)
    (out / 'state.json').write_text(json.dumps({'nt': st.get('nt', {}), 't': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()),
                                               'gm': {**pg, **{m: sorted(v) for m, v in now.items()}}, 'tr2': track, 'cl': closed_all[-500:], 'xd': xday if xs else st.get('xd'), 'bd': xday if 'b' in MKS and now.get('b') is not None else st.get('bd')}))
    if csv:
        send_doc('algoritma_karnesi_' + today + '.pdf', csv, '\n'.join(kar))


if __name__ == '__main__':
    main()
