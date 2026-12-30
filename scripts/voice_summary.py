#!/usr/bin/env python3
"""Günlük piyasa özetinin sesli dosyası: metni live/bist.json'dan kurar, Piper (açık kaynak Türkçe yapay ses) ile okutur.

Kullanım: python3 -I scripts/voice_summary.py --live live --out ses --voices tr_TR-fahrettin-medium,tr_TR-dfki-medium
Model dosyaları --models klasöründe (<ses>.onnx ve <ses>.onnx.json). Çıktı: <out>/ozet_<ses>.mp3 ve <out>/ozet.json {t, metin, sesler}."""
import datetime as dt
import json
import pathlib
import subprocess
import sys
import urllib.request

AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
GUN = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']


def arg(k, d):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


def sayi(x, n=2):
    s = f'{x:,.{n}f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
    if n and s.endswith(',' + '0' * n):
        s = s[:-(n + 1)]
    return s


def yuzde(v, yuk='yükselişle', dus='düşüşle'):
    return f'yüzde {sayi(abs(v), 2)} {yuk if v >= 0 else dus}'


def btc():
    try:
        u = 'https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?range=5d&interval=1d'
        with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=15) as r:
            m = json.loads(r.read())['chart']['result'][0]['meta']
        p, pc = m.get('regularMarketPrice'), m.get('chartPreviousClose')
        return p, ((p / pc - 1) * 100 if p and pc else None)
    except Exception:  # noqa: BLE001
        return None, None


def metin(live):
    b = json.loads((live / 'bist.json').read_text())
    q, nm, fx = b.get('q') or {}, b.get('n') or {}, b.get('fx') or {}
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    P = [f'Merhaba, Sinanla Finans günlük piyasa özeti. {now.day} {AY[now.month - 1]} {GUN[now.weekday()]}, saat {now.hour:02d}.{now.minute:02d}.']
    x = q.get('XU100')
    if x:
        P.append(f'Bist yüz endeksi {yuzde(x[1])} {sayi(x[0], 0)} puanda.')
    st = [(s, v) for s, v in q.items() if (nm.get(s) or [None] * 4)[3] == 'H' and v and v[0] and v[1] is not None]
    if st:
        up, dn = sum(v[1] > 0 for _, v in st), sum(v[1] < 0 for _, v in st)
        P.append(f'{len(st)} hisseden {up} tanesi yükseldi, {dn} tanesi düştü.' + (' Piyasada alıcılar ağır basıyor.' if up > dn * 2 else ' Piyasada satıcılar ağır basıyor.' if dn > up * 2 else ''))
        big = sorted(st, key=lambda z: -((z[1][2] or 0) * (z[1][0] or 0)))[:60]
        gu = sorted(big, key=lambda z: -z[1][1])[:3]
        ls = sorted(big, key=lambda z: z[1][1])[:3]
        if gu and gu[0][1][1] > 0:
            P.append('İşlem hacmi yüksek hisselerde en çok yükselenler: ' + '; '.join(f'{s}, yüzde {sayi(v[1], 1)}' for s, v in gu) + '.')
        if ls and ls[0][1][1] < 0:
            P.append('En çok düşenler: ' + '; '.join(f'{s}, eksi yüzde {sayi(-v[1], 1)}' for s, v in ls) + '.')
    u, g = fx.get('USDTRY'), fx.get('XAUTRYG')
    if u:
        P.append(f'Dolar {sayi(u[0], 2)} lira, günlük {yuzde(u[1], "artışta", "düşüşte")}.')
    if g:
        P.append(f'Gram altın {sayi(g[0], 0)} lira, günlük {yuzde(g[1], "artışta", "düşüşte")}.')
    p, c = btc()
    if p:
        P.append(f'Bitcoin {sayi(p, 0)} dolar' + (f', son günde {yuzde(c, "yukarıda", "aşağıda")}.' if c is not None else '.'))
    P.append('Bu özet bilgi amaçlıdır, yatırım tavsiyesi değildir. İyi günler dileriz.')
    t = ' '.join(P)
    return t.replace('yüzde 0 ', 'yüzde sıfır ').replace(' ,', ',')


def main():
    live, out, models = pathlib.Path(arg('--live', 'live')), pathlib.Path(arg('--out', 'ses')), pathlib.Path(arg('--models', 'models'))
    voices = [v for v in arg('--voices', 'tr_TR-fahrettin-medium').split(',') if v]
    out.mkdir(parents=True, exist_ok=True)
    t = metin(live)
    print(t)
    done = []
    for v in voices:
        mdl = models / f'{v}.onnx'
        if not mdl.exists():
            print('model yok:', v, file=sys.stderr)
            continue
        wav = out / f'{v}.wav'
        r = subprocess.run(['piper', '--model', str(mdl), '--output_file', str(wav), '--length_scale', '0.95', '--sentence_silence', '0.25'],
                           input=t.encode(), capture_output=True)
        if r.returncode or not wav.exists():
            print('piper hata:', v, r.stderr.decode()[-400:], file=sys.stderr)
            continue
        mp3 = out / f'ozet_{v}.mp3'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-af', 'loudnorm=I=-16:TP=-1.5,highpass=f=70', '-ar', '24000', '-ac', '1',
                        '-codec:a', 'libmp3lame', '-b:a', '64k', str(mp3)], check=True)
        wav.unlink()
        done.append(v)
    (out / 'ozet.json').write_text(json.dumps({'t': (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M'), 'metin': t, 'sesler': done},
                                              ensure_ascii=False))
    print('ses dosyaları:', done)


if __name__ == '__main__':
    main()
