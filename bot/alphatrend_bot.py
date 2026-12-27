#!/usr/bin/env python3
"""Sinanla Finans – AlphaTrend alım satım botu (OKX / Bybit, spot).

Ne yapar:
  * Seçilen paritelerin kapanmış mumlarında AlphaTrend hesaplar (sitedeki göstergeyle aynı formül).
  * AL sinyalinde, bakiyenin belirli bir yüzdesi kadar (alt ve üst sınırlar içinde) piyasa emriyle alır.
  * SAT sinyalinde yalnızca botun kendi aldığı miktarı satar; hesaptaki diğer coinlere dokunmaz.
  * Günlük işlem sayısı ve günlük zarar sınırına ulaşınca o gün yeni alım yapmaz.

Güvenlik:
  * Varsayılan olarak DENEME MODUNDA çalışır: emir göndermez, yalnızca ne yapacağını yazar.
  * API anahtarları yalnızca bu bilgisayardaki ortam değişkenlerinden okunur; hiçbir yere gönderilmez.
  * Borsada API anahtarına PARA ÇEKME izni vermeyin; yalnızca "okuma" ve "işlem" izni yeterlidir.

Bu program yatırım tavsiyesi değildir. Kripto piyasası çok oynaktır; bot zarar edebilir.
"""
import json
import math
import os
import sys
import time
from datetime import datetime, timezone

try:
    import ccxt
except ImportError:
    sys.exit('ccxt kurulu değil. Önce şunu çalıştırın:  pip install -r requirements.txt')

HERE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(HERE, 'bot_durum.json')
LOG_FILE = os.path.join(HERE, 'bot_kayit.log')


# ---------------------------------------------------------------- yardımcılar
def log(msg):
    line = f"{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}  {msg}"
    print(line, flush=True)
    with open(LOG_FILE, 'a', encoding='utf-8') as f:
        f.write(line + '\n')


def load_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save_json(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# ---------------------------------------------------------------- AlphaTrend
def sma(a, n):
    out = [None] * len(a)
    s, cnt = 0.0, 0
    for i, v in enumerate(a):
        s += v
        cnt += 1
        if i >= n:
            s -= a[i - n]
            cnt -= 1
        if cnt == n:
            out[i] = s / n
    return out


def rsi(c, n):
    out = [None] * len(c)
    if len(c) <= n:
        return out
    g = l = 0.0
    for i in range(1, n + 1):
        d = c[i] - c[i - 1]
        g += max(d, 0)
        l += max(-d, 0)
    g /= n
    l /= n
    out[n] = 100 if l == 0 else 100 - 100 / (1 + g / l)
    for i in range(n + 1, len(c)):
        d = c[i] - c[i - 1]
        g = (g * (n - 1) + max(d, 0)) / n
        l = (l * (n - 1) + max(-d, 0)) / n
        out[i] = 100 if l == 0 else 100 - 100 / (1 + g / l)
    return out


def alphatrend(o, h, l, c, v, mult=1.0, n=14):
    """AlphaTrend çizgisi ve sinyaller (+1 AL, -1 SAT, 0 yok). Sitedeki hesapla aynı."""
    N = len(c)
    tr = [h[0] - l[0]] + [max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])) for i in range(1, N)]
    atr = sma(tr, n)
    has_v = any(x > 0 for x in v)
    rs = rsi(c, n)
    tp = [(c[i] + h[i] + l[i]) / 3 for i in range(N)]
    mom = [None] * N
    for i in range(N):
        if not has_v:
            mom[i] = None if rs[i] is None else rs[i] >= 50
            continue
        if i < n:
            continue
        p = q = 0.0
        for j in range(i - n + 1, i + 1):
            f = tp[j] * v[j]
            if tp[j] > tp[j - 1]:
                p += f
            elif tp[j] < tp[j - 1]:
                q += f
        mom[i] = (p / (p + q) >= 0.5) if (p + q) else True
    A = [None] * N
    for i in range(N):
        if atr[i] is None or mom[i] is None:
            continue
        up, dn = l[i] - atr[i] * mult, h[i] + atr[i] * mult
        pv = A[i - 1] if i else None
        if mom[i]:
            A[i] = pv if (pv is not None and up < pv) else up
        else:
            A[i] = pv if (pv is not None and dn > pv) else dn
    A2 = [None, None] + A[:-2] if N >= 2 else [None] * N
    sig = [0] * N
    last = 0
    for i in range(3, N):
        if None in (A[i], A2[i], A[i - 1], A2[i - 1]):
            continue
        if A[i] > A2[i] and A[i - 1] <= A2[i - 1] and last != 1:
            sig[i] = 1
            last = 1
        elif A[i] < A2[i] and A[i - 1] >= A2[i - 1] and last != -1:
            sig[i] = -1
            last = -1
    return A, sig


# ---------------------------------------------------------------- borsa
def load_keys_file():
    """anahtarlar.env (yalnızca bu bilgisayarda, paylaşmayın): ANAHTAR=değer satırları."""
    path = os.path.join(HERE, 'anahtarlar.env')
    if not os.path.exists(path):
        return
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def make_exchange(cfg):
    load_keys_file()
    name = cfg['borsa'].lower()
    if name not in ('okx', 'bybit', 'binance'):
        sys.exit('Ayarlarda "borsa" okx, bybit ya da binance olmalı.')
    pre = name.upper()
    key, secret = os.environ.get(f'{pre}_API_KEY', ''), os.environ.get(f'{pre}_API_SECRET', '')
    params = {'enableRateLimit': True, 'options': {'defaultType': 'spot'}}
    if key and secret:
        params.update(apiKey=key, secret=secret)
        if name == 'okx':
            params['password'] = os.environ.get('OKX_API_PASSPHRASE', '')
    params['timeout'] = 30000
    host = (cfg.get('borsa_adresi') or '').strip().replace('https://', '').strip('/')
    if host:
        params['hostname'] = host
    ex = getattr(ccxt, name)(params)
    if cfg.get('demo_hesap'):
        ex.set_sandbox_mode(True)  # borsanın sahte parayla çalışan deneme hesabı
    elif name == 'okx' and not host:
        # adres verilmediyse ulaşılabilen OKX adresini bul (Türkiye'den www.okx.com bazen açılmaz)
        ok = False
        for h in ('www.okx.com', 'tr.okx.com', 'my.okx.com', 'app.okx.com', 'aws.okx.com'):
            ex.hostname = h
            try:
                ex.timeout = 8000
                ex.fetch_time()
                log(f'OKX adresi: {h}')
                ok = True
                break
            except Exception as e:
                log(f'{h} adresine ulaşılamadı ({type(e).__name__}).')
        if not ok:
            ex.hostname = 'www.okx.com'
            log('Hiçbir OKX adresine ulaşılamadı. İnternet bağlantısını, VPN ya da güvenlik duvarını kontrol edin; olmazsa ayarlarda "borsa": "bybit" deneyin.')
        ex.timeout = 30000
    return ex, bool(key and secret)


def closed_candles(ex, symbol, tf, limit=300):
    rows = ex.fetch_ohlcv(symbol, tf, limit=limit)
    # son mum henüz kapanmadı: sinyal yalnızca kapanmış mumlardan
    tf_ms = ex.parse_timeframe(tf) * 1000
    now = ex.milliseconds()
    rows = [r for r in rows if r[0] + tf_ms <= now]
    return rows


def free_balance(ex, coin):
    b = ex.fetch_balance()
    return float((b.get('free') or {}).get(coin) or 0)


# ---------------------------------------------------------------- karar
def trade_size(cfg, usdt_free):
    """İşlem tutarı kazanca göre büyür/küçülür: bakiyenin yüzdesi, alt ve üst sınır içinde."""
    pct = float(cfg['islem_yuzdesi']) / 100
    lo, hi = float(cfg['en_az_islem']), float(cfg['en_fazla_islem'])
    amt = min(hi, max(lo, usdt_free * pct))
    return amt if amt <= usdt_free else 0.0


def step(ex, cfg, state, live):
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    day = state.setdefault('gun', {})
    if day.get('tarih') != today:
        day.clear()
        day.update(tarih=today, islem=0, kar=0.0)
    quote = cfg.get('karsi_para', 'USDT')
    for symbol in cfg['pariteler']:
        try:
            rows = closed_candles(ex, symbol, cfg['periyot'])
        except Exception as e:  # ağ hatası vb.: bu turu atla
            log(f'{symbol}: mum verisi alınamadı ({e.__class__.__name__}: {e})')
            continue
        if len(rows) < 60:
            log(f'{symbol}: yeterli mum yok')
            continue
        t = [r[0] for r in rows]
        o, h, l, c, v = ([float(r[k]) for r in rows] for k in (1, 2, 3, 4, 5))
        A, sig = alphatrend(o, h, l, c, v, float(cfg['carpan']), int(cfg['periyot_uzunlugu']))
        last_t, s = t[-1], sig[-1]
        pos = state.setdefault('pozisyon', {}).get(symbol)
        seen = state.setdefault('son_mum', {})
        if seen.get(symbol) == last_t:
            continue
        seen[symbol] = last_t
        price = c[-1]
        when = datetime.fromtimestamp(last_t / 1000, timezone.utc).strftime('%d.%m %H:%M UTC')
        log(f'{symbol} {when} kapanış {price:g}  AlphaTrend {A[-1]:.6g}  sinyal {"AL" if s == 1 else "SAT" if s == -1 else "-"}'
            f'  pozisyon {"var" if pos else "yok"}')
        if s == 1 and not pos:
            if day['islem'] >= int(cfg['gunluk_en_fazla_islem']):
                log(f'{symbol}: günlük işlem sınırı doldu, alım yapılmadı')
                continue
            if day['kar'] <= -abs(float(cfg['gunluk_zarar_siniri'])):
                log(f'{symbol}: günlük zarar sınırına ulaşıldı, alım yapılmadı')
                continue
            usdt = free_balance(ex, quote) if live else float(cfg.get('deneme_bakiye', 100))
            cost = trade_size(cfg, usdt)
            if cost <= 0:
                log(f'{symbol}: bakiye yetersiz ({usdt:.2f} {quote})')
                continue
            if live and not cfg['deneme_modu']:
                order = ex.create_market_buy_order_with_cost(symbol, cost)
                time.sleep(2)
                try:
                    order = ex.fetch_order(order['id'], symbol)
                except Exception:
                    pass
                qty = float(order.get('filled') or 0) or cost / price
                fee = order.get('fee') or {}
                if fee.get('currency') == symbol.split('/')[0]:
                    qty -= float(fee.get('cost') or 0)
                avg = float(order.get('average') or price)
                log(f'{symbol}: ALINDI {qty:g} @ {avg:g}  ({cost:.2f} {quote})  emir {order.get("id")}')
            else:
                qty, avg = cost / price, price
                log(f'{symbol}: [DENEME] {cost:.2f} {quote} ile {qty:g} alınırdı @ {price:g}')
            state['pozisyon'][symbol] = {'miktar': qty, 'fiyat': avg, 'tutar': cost, 'zaman': last_t}
            day['islem'] += 1
        elif s == -1 and pos:
            qty = pos['miktar']
            base = symbol.split('/')[0]
            if live and not cfg['deneme_modu']:
                qty = min(qty, free_balance(ex, base))
                qty = float(ex.amount_to_precision(symbol, qty))
                if qty <= 0:
                    log(f'{symbol}: satılacak bakiye bulunamadı; pozisyon kaydı silindi')
                    state['pozisyon'].pop(symbol, None)
                    continue
                order = ex.create_market_sell_order(symbol, qty)
                time.sleep(2)
                try:
                    order = ex.fetch_order(order['id'], symbol)
                except Exception:
                    pass
                avg = float(order.get('average') or price)
                log(f'{symbol}: SATILDI {qty:g} @ {avg:g}  emir {order.get("id")}')
            else:
                avg = price
                log(f'{symbol}: [DENEME] {qty:g} satılırdı @ {price:g}')
            pnl = qty * avg - pos['tutar']
            day['kar'] += pnl
            day['islem'] += 1
            hist = state.setdefault('gecmis', [])
            hist.append({'parite': symbol, 'alis': pos['fiyat'], 'satis': avg, 'kar': round(pnl, 4), 'zaman': last_t})
            state['toplam_kar'] = round(state.get('toplam_kar', 0) + pnl, 4)
            state['pozisyon'].pop(symbol, None)
            log(f'{symbol}: işlem sonucu {pnl:+.2f} {quote}  ·  toplam {state["toplam_kar"]:+.2f} {quote}')


def main():
    cfg_path = os.path.join(HERE, 'ayarlar.json')
    if not os.path.exists(cfg_path):
        sys.exit('ayarlar.json bulunamadı. ayarlar.ornek.json dosyasını ayarlar.json adıyla kopyalayın.')
    cfg = load_json(cfg_path, {})
    ex, live = make_exchange(cfg)
    mode = 'DENEME MODU (emir gönderilmez)' if cfg['deneme_modu'] or not live else 'GERÇEK EMİR MODU'
    log(f'Bot başladı · {cfg["borsa"].upper()} · {", ".join(cfg["pariteler"])} · {cfg["periyot"]} · {mode}')
    if not live:
        log('API anahtarı bulunamadı; yalnızca sinyaller izlenecek.')
    if live:
        ex.load_markets()
        log(f'Bakiye: {free_balance(ex, cfg.get("karsi_para", "USDT")):.2f} {cfg.get("karsi_para", "USDT")}')
    state = load_json(STATE_FILE, {})
    once = '--bir-kez' in sys.argv
    while True:
        try:
            step(ex, cfg, state, live)
            save_json(STATE_FILE, state)
        except ccxt.AuthenticationError as e:
            log(f'API anahtarı reddedildi: {e}. Anahtarı ve izinlerini kontrol edin.')
            break
        except Exception as e:
            log(f'Hata: {e.__class__.__name__}: {e} (1 dakika sonra tekrar denenecek)')
        if once:
            break
        time.sleep(int(cfg.get('kontrol_saniye', 60)))


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        log('Bot durduruldu.')
