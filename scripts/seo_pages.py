"""Google için sembol sayfaları: /hisse/<KOD>.html, /fon/<KOD>.html, /abd/<SEMBOL>.html ve sitemap.xml.

Sayfalarda yalnızca değişmeyen bilgiler (ad, sektör, tür) yazılıdır; fiyat ve oranlar sayfa açılınca
sitenin güncel veri dosyalarından okunur. Böylece dosyalar her gün değişmez, yalnızca yeni sembol
eklendiğinde ya da ad değiştiğinde yazılır. Yeni halka arzlar için betik yeniden çalıştırılır:

    python3 scripts/seo_pages.py
"""
import datetime as dt
import html
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://sinanlafinans.web.app'
RAW = 'https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/'
BRAND = 'Sinan’la Finans'
TODAY = dt.date.today().isoformat()

SECTOR_TR = {
    'Electronic Technology': 'Elektronik teknoloji', 'Finance': 'Finans', 'Energy Minerals': 'Enerji', 'Retail Trade': 'Perakende',
    'Industrial Services': 'Endüstriyel hizmetler', 'Transportation': 'Ulaştırma', 'Consumer Non-Durables': 'Dayanıksız tüketim',
    'Consumer Durables': 'Dayanıklı tüketim', 'Producer Manufacturing': 'İmalat', 'Non-Energy Minerals': 'Madencilik ve metal',
    'Process Industries': 'Kimya ve proses sanayi', 'Utilities': 'Enerji dağıtım ve altyapı', 'Communications': 'Telekomünikasyon',
    'Technology Services': 'Teknoloji hizmetleri', 'Health Technology': 'Sağlık teknolojisi', 'Health Services': 'Sağlık hizmetleri',
    'Consumer Services': 'Tüketici hizmetleri', 'Distribution Services': 'Dağıtım', 'Commercial Services': 'Ticari hizmetler',
    'Miscellaneous': 'Diğer', 'Government': 'Kamu',
    'Technology': 'Teknoloji', 'Health Care': 'Sağlık', 'Consumer Discretionary': 'Tüketici ürünleri', 'Industrials': 'Sanayi',
    'Energy': 'Enerji', 'Real Estate': 'Gayrimenkul', 'Basic Materials': 'Temel malzemeler', 'Consumer Staples': 'Temel tüketim',
    'Telecommunications': 'Telekomünikasyon', 'Financials': 'Finans',
}

CSS = """*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#f4f6fb;color:#0f172a;line-height:1.5}
a{color:#4338ca}.w{max-width:960px;margin:0 auto;padding:0 16px}
header{background:#fff;box-shadow:0 1px 0 #e2e8f0}header .w{display:flex;align-items:center;gap:12px;height:58px}
.lg{display:flex;align-items:center;gap:8px;font-weight:900;font-size:18px;color:#1e3a8a;text-decoration:none}.lg i{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;color:#fff;font-style:normal;background:linear-gradient(160deg,#60a5fa,#1e3a8a);box-shadow:0 3px 0 #1e1b4b}
nav.bc{font-size:13px;margin:16px 0 8px;color:#64748b}nav.bc a{color:#64748b}
.hero{padding:22px 22px 18px;border-radius:22px;color:#fff;background:linear-gradient(150deg,#0f172a,#1e3a8a 60%,#4338ca);box-shadow:inset 0 1px 0 rgba(255,255,255,.15),0 6px 0 #0b1024,0 18px 34px rgba(30,58,138,.3)}
h1{margin:0 0 4px;font-size:clamp(24px,4.5vw,34px);line-height:1.15;letter-spacing:-.02em}.sub{color:#c7d2fe;margin:0}
.px{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-top:14px}.px b{font-size:32px;font-weight:900;color:#fde68a}.px em{font-style:normal;font-weight:800}.up{color:#86efac}.dn{color:#fca5a5}.px small{color:#c7d2fe}
.cta{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}.btn{display:inline-flex;align-items:center;gap:6px;padding:12px 18px;border-radius:14px;font-weight:800;text-decoration:none;color:#fff;background:linear-gradient(160deg,#6366f1,#4338ca);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 3px 0 #312e81,0 8px 16px rgba(67,56,202,.3)}
.btn.s{color:#1e293b;background:linear-gradient(160deg,#fff,#e2e8f0);box-shadow:inset 0 1px 0 #fff,0 3px 0 #94a3b8}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:14px 0}
.k{padding:12px 14px;border-radius:14px;background:linear-gradient(160deg,#fff,#eef2f7);box-shadow:inset 0 1px 0 #fff,0 3px 0 rgba(15,23,42,.08),0 8px 16px rgba(15,23,42,.06)}.k span{display:block;font-size:12px;color:#64748b}.k b{font-size:18px}
h2{font-size:20px;margin:26px 0 8px}p.t{color:#334155}
.rel{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.rel a{display:inline-block;padding:7px 12px;border-radius:999px;background:#fff;box-shadow:0 2px 0 rgba(15,23,42,.08);text-decoration:none;font-size:14px;font-weight:600}
footer{margin:34px 0 0;padding:20px 0 30px;font-size:12.5px;color:#64748b;border-top:1px solid #e2e8f0}footer a{color:#64748b;margin-right:12px}
@media (prefers-color-scheme:dark){body{background:#0b1220;color:#e5e7eb}header{background:#0f172a;box-shadow:0 1px 0 #1e293b}.k{background:linear-gradient(160deg,#1e293b,#111827);box-shadow:0 8px 16px rgba(0,0,0,.3)}.k span{color:#94a3b8}p.t{color:#cbd5e1}.rel a{background:#1e293b;color:#c7d2fe}.btn.s{background:#1e293b;color:#e5e7eb;box-shadow:0 3px 0 #020617}}"""

E = html.escape


def get_json(branch, path):
    with urllib.request.urlopen(RAW + branch + '/' + path, timeout=60) as r:
        return json.loads(r.read())


def tr_title(s):
    out = []
    for w in (s or '').split():
        core = re.sub(r'[^\wİıŞşĞğÜüÖöÇç]', '', w)
        if w.upper() in ('VE', 'VEYA'):
            out.append(w.replace('I', 'ı').replace('İ', 'i').lower())
        elif '.' in w or core.upper() in ('BIST', 'KKM', 'BES', 'OKS', 'TL', 'USD', 'EUR', 'ABD', 'ETF', 'PPF', 'GYF', 'GSYF', 'TEFAS', 'QNB', 'ING', 'HSBC', 'YKB', 'TEB', 'BNP', 'DWS', 'ZKB', 'ESG', 'AB', 'S&P', 'NASDAQ'):
            out.append(w)
        else:
            lo = w.replace('I', 'ı').replace('İ', 'i').lower()
            i = next((k for k, ch in enumerate(lo) if ch.isalpha()), 0)
            c = lo[i:i + 1]
            out.append(lo[:i] + ({'i': 'İ', 'ı': 'I'}.get(c) or c.upper()) + lo[i + 1:])
    return ' '.join(out)


def clean_name(n):
    n = re.sub(r'\s+Class [A-Z]\b.*$', '', n or '').strip()
    return n


def page(kind, code, title, desc, h1, sub, body, crumbs, about, app_url, live_js=''):
    url = f'{SITE}/{kind}/{code}.html'
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', 'url': url, 'name': title, 'description': desc, 'inLanguage': 'tr-TR', 'isPartOf': {'@type': 'WebSite', 'name': BRAND, 'url': SITE + '/'}, 'about': about},
        {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': SITE + u} for i, (n, u) in enumerate(crumbs)]}]}
    bc = ' › '.join(f'<a href="{u}">{E(n)}</a>' for n, u in crumbs[:-1]) + ' › ' + E(crumbs[-1][0])
    return f"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)}</title><meta name="description" content="{E(desc)}"><link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="{BRAND}"><meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(desc)}"><meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/og.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#1e3a8a">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<style>{CSS}</style></head><body>
<header><div class="w"><a class="lg" href="/"><i>S</i>{BRAND}</a></div></header>
<main class="w"><nav class="bc" aria-label="Sayfa yolu">{bc}</nav>
<section class="hero"><h1>{E(h1)}</h1><p class="sub">{E(sub)}</p><div class="px" id="px"><small>Güncel veriler yükleniyor…</small></div></section>
<div class="cta"><a class="btn" href="{app_url}">📈 Grafiği ve tüm analizleri aç</a><a class="btn s" href="/">Ana sayfa</a></div>
{body}
</main>
<footer><div class="w"><p>Fiyatlar Borsa İstanbul ve ABD için yaklaşık 15 dakika gecikmelidir. Bu sayfadaki bilgiler yatırım tavsiyesi değildir; yatırım kararlarınızı kendi araştırmanızla verin.</p>
<p><a href="/hakkimizda.html">Hakkımızda</a><a href="/gizlilik.html">Gizlilik ve çerezler</a><a href="/kullanim-kosullari.html">Kullanım koşulları</a><a href="/iletisim.html">İletişim</a></p></div></footer>
{live_js}
</body></html>
"""


LIVE_BIST = """<script>(function(){var C=%s,R='https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/',F=function(v,d){return v==null||!isFinite(v)?'—':Number(v).toLocaleString('tr-TR',{minimumFractionDigits:d,maximumFractionDigits:d})};
function j(u){return fetch(R+u,{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}
Promise.all([j('bist.json'),j('bist_fund.json')]).then(function(a){var b=a[0],f=a[1],q=b&&b.q&&b.q[C],px=document.getElementById('px');
if(!q){px.innerHTML='<small>Güncel fiyat şu an alınamadı.</small>';return}
var t=b.t?new Date(b.t).toLocaleString('tr-TR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'';
px.innerHTML='<b>'+F(q[0],2)+' ₺</b><em class="'+(q[1]>=0?'up':'dn')+'">'+(q[1]>=0?'+':'−')+'%%'+F(Math.abs(q[1]),2)+'</em><small>15 dk gecikmeli · '+t+'</small>';
var K=[],cap=b.tv&&b.tv[C];if(cap)K.push(['Günlük işlem hacmi (TL)',F(cap/1000,1)+' mr ₺']);if(q[2])K.push(['Günlük hacim (lot)',F(q[2],0)]);
var h=f&&f.h,row=h&&h.a&&h.a[C];if(row){var c=h.cols,g=function(k){var i=c.indexOf(k);return i<0?null:row[i]};
[['F/K','pe',2,''],['PD/DD','pb',2,''],['Özkaynak kârlılığı','roe',1,'%%'],['Net kâr marjı','nm',1,'%%'],['Temettü verimi','dy',2,'%%'],['Beta','beta',2,'']].forEach(function(x){var v=g(x[1]);if(v!=null)K.push([x[0],(x[3]?'%%':'')+F(v,x[2])])})}
var el=document.getElementById('kv');if(el&&K.length)el.innerHTML=K.map(function(k){return '<div class="k"><span>'+k[0]+'</span><b>'+k[1]+'</b></div>'}).join('')})})();</script>"""

LIVE_US = """<script>(function(){var C=%s,R='https://raw.githubusercontent.com/borsameraklisiyiz-pixel/piyavex/live/',F=function(v,d){return v==null||!isFinite(v)?'—':Number(v).toLocaleString('tr-TR',{minimumFractionDigits:d,maximumFractionDigits:d})};
fetch(R+'perf.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null}).then(function(p){var px=document.getElementById('px'),a=p&&p.a&&p.a[C];
if(!a){px.innerHTML='<small>Güncel getiri verisi şu an alınamadı.</small>';return}
var L={'1H':'1 hafta','1A':'1 ay','3A':'3 ay','6A':'6 ay','YB':'Yılbaşından','1Y':'1 yıl','5A':'5 ay'},P=p.periods||[],i1=P.indexOf('1Y');
px.innerHTML=i1>=0&&a[i1]!=null?'<b class="'+(a[i1]>=0?'up':'dn')+'">'+(a[i1]>=0?'+':'−')+'%%'+F(Math.abs(a[i1]),1)+'</b><small>son 1 yıl getirisi (dolar) · '+(p.t||'').slice(0,10)+'</small>':'';
var el=document.getElementById('kv');if(el)el.innerHTML=P.map(function(k,i){return a[i]==null||k==='5A'?'':'<div class="k"><span>'+(L[k]||k)+' getiri</span><b class="'+(a[i]>=0?'':'')+'">'+(a[i]>=0?'+':'−')+'%%'+F(Math.abs(a[i]),1)+'</b></div>'}).join('')})})();</script>"""


def write(path, text, changed):
    path.parent.mkdir(parents=True, exist_ok=True)
    old = path.read_text() if path.exists() else None
    if old != text:
        path.write_text(text)
        changed.add(str(path.relative_to(ROOT)))


def index_page(kind, title, desc, h1, groups):
    url = f'{SITE}/{kind}/'
    body = ''.join(f'<h2>{E(g)}</h2><ul class="rel">' + ''.join(f'<li><a href="/{kind}/{c}.html" title="{E(n)}">{E(c)}</a></li>' for c, n in items) + '</ul>' for g, items in groups)
    return f"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)}</title><meta name="description" content="{E(desc)}"><link rel="canonical" href="{url}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#1e3a8a"><style>{CSS}</style></head><body>
<header><div class="w"><a class="lg" href="/"><i>S</i>{BRAND}</a></div></header>
<main class="w"><nav class="bc"><a href="/">Ana sayfa</a> › {E(h1)}</nav><section class="hero"><h1>{E(h1)}</h1><p class="sub">{E(desc)}</p></section>{body}</main>
<footer><div class="w"><p>Yatırım tavsiyesi değildir.</p><p><a href="/hakkimizda.html">Hakkımızda</a><a href="/gizlilik.html">Gizlilik ve çerezler</a><a href="/kullanim-kosullari.html">Kullanım koşulları</a></p></div></footer></body></html>
"""


def main():
    changed = set()
    urls = []
    # ---- Borsa İstanbul hisseleri
    b = get_json('live', 'bist.json')
    names = b.get('n') or {}
    bist = sorted((c, v) for c, v in names.items() if re.fullmatch(r'[A-Z0-9]{3,6}', c) and (len(v) < 4 or v[3] == 'H'))
    by_sec = {}
    for c, v in bist:
        by_sec.setdefault(SECTOR_TR.get(v[1], v[1] or 'Diğer'), []).append((c, clean_name(v[0])))
    for c, v in bist:
        nm, sec = clean_name(v[0]), SECTOR_TR.get(v[1], v[1] or 'Diğer')
        rel = [x for x in by_sec.get(sec, []) if x[0] != c][:14]
        title = f'{c} hisse fiyatı, grafik ve analiz — {nm} | {BRAND}'
        desc = f'{c} ({nm}) hisse senedi: güncel fiyat (15 dk gecikmeli), günlük değişim, F/K, PD/DD, temettü verimi, grafik ve teknik analiz. Sektör: {sec}.'
        body = (f'<h2>{E(c)} temel veriler</h2><div class="g" id="kv"></div>'
                f'<h2>{E(nm)} hakkında</h2><p class="t">{E(nm)}, Borsa İstanbul’da <b>{E(c)}</b> koduyla işlem gören, <b>{E(sec)}</b> sektöründe bir şirkettir. '
                f'{BRAND}’ta {E(c)} için etkileşimli grafik, teknik göstergeler, formasyonlar, temettü geçmişi, fon pozisyonları ve fiyat alarmı bulunur.</p>'
                + (f'<h2>Aynı sektördeki diğer hisseler</h2><ul class="rel">' + ''.join(f'<li><a href="/hisse/{x}.html">{x}</a></li>' for x, _ in rel) + '</ul>' if rel else ''))
        write(ROOT / 'hisse' / f'{c}.html', page('hisse', c, title, desc, f'{c} · {nm}', f'Borsa İstanbul · {sec}', body,
                                              [('Ana sayfa', '/'), ('BIST hisseleri', '/hisse/'), (c, f'/hisse/{c}.html')],
                                              {'@type': 'Corporation', 'name': nm, 'tickerSymbol': f'BIST:{c}'}, f'/?h={c}', LIVE_BIST % json.dumps(c)), changed)
        urls.append(f'/hisse/{c}.html')
    write(ROOT / 'hisse' / 'index.html', index_page('hisse', f'Borsa İstanbul hisseleri: fiyat ve analiz | {BRAND}', f'Borsa İstanbul’da işlem gören {len(bist)} hisse, sektörlere göre.', 'Borsa İstanbul hisseleri', sorted(by_sec.items())), changed)
    urls.append('/hisse/')
    # ---- Yatırım fonları
    fj = get_json('fon', 'funds.json')
    kur = fj.get('k') or []
    funds = [r for r in fj.get('f') or [] if re.fullmatch(r'[A-Z0-9]{3}', r[0] or '')]
    by_t = {}
    for r in funds:
        by_t.setdefault(r[3] or 'Diğer', []).append((r[0], r[1]))
    for r in funds:
        c, nm, t = r[0], r[1].strip(), r[3] or 'Yatırım fonu'
        k = kur[r[2]] if isinstance(r[2], int) and r[2] < len(kur) else ''
        rel = [x for x in by_t.get(r[3] or 'Diğer', []) if x[0] != c][:14]
        title = f'{c} fon getirisi ve analizi — {tr_title(nm)} | {BRAND}'[:160]
        desc = f'{c} {tr_title(nm)}: getiri, risk, portföy dağılımı, aylık getiri haritası ve benzer fonlarla karşılaştırma. Fon türü: {t}.'
        body = (f'<h2>Fon bilgileri</h2><div class="g"><div class="k"><span>Fon kodu</span><b>{E(c)}</b></div><div class="k"><span>Fon türü</span><b>{E(t)}</b></div>'
                + (f'<div class="k"><span>Kurucu</span><b style="font-size:14px">{E(tr_title(k))}</b></div>' if k else '') + '</div>'
                f'<p class="t">{E(c)} kodlu fonun güncel getirisi, yıllık ve aylık performansı, risk değeri, portföy dağılımı ve benzer fonlarla karşılaştırması {BRAND}’ta fon sayfasında yer alır.</p>'
                + (f'<h2>Aynı türdeki diğer fonlar</h2><ul class="rel">' + ''.join(f'<li><a href="/fon/{x}.html">{x}</a></li>' for x, _ in rel) + '</ul>' if rel else ''))
        p = page('fon', c, title, desc, f'{c} · {tr_title(nm)}', t, body, [('Ana sayfa', '/'), ('Fonlar', '/fon/'), (c, f'/fon/{c}.html')],
                 {'@type': 'FinancialProduct', 'name': tr_title(nm), 'identifier': c}, f'/?f={c}')
        p = p.replace('<div class="px" id="px"><small>Güncel veriler yükleniyor…</small></div>', '')
        write(ROOT / 'fon' / f'{c}.html', p, changed)
        urls.append(f'/fon/{c}.html')
    write(ROOT / 'fon' / 'index.html', index_page('fon', f'Yatırım fonları: getiri ve analiz | {BRAND}', f'{len(funds)} yatırım ve emeklilik fonu, türlerine göre.', 'Yatırım fonları', sorted(by_t.items())), changed)
    urls.append('/fon/')
    # ---- ABD hisseleri ve ETF'ler (en büyükler)
    us = json.loads((ROOT / 'data' / 'us.json').read_text())
    hs = [r for r in us if len(r) > 3 and r[3] == 'H'][:500]
    es = [r for r in us if len(r) > 3 and r[3] == 'E'][:150]
    ug = {'ABD hisseleri': [], 'ETF’ler': []}
    for r in hs + es:
        s, nm, exch, typ = r[0], clean_name(r[1]), r[2], r[3]
        code = re.sub(r'[^A-Z0-9.-]', '', s)
        if not code:
            continue
        sec = SECTOR_TR.get(r[4], r[4]) if len(r) > 4 and r[4] else ('ETF' if typ == 'E' else '')
        kind = 'ETF' if typ == 'E' else 'hisse'
        ug['ETF’ler' if typ == 'E' else 'ABD hisseleri'].append((code, nm))
        title = f'{code} {kind} fiyatı ve analiz — {nm} | {BRAND}'
        desc = f'{code} ({nm}) {"ETF" if typ == "E" else "hisse senedi"}: getiri, grafik, temel veriler ve Türkçe analiz. {exch}{" · " + sec if sec else ""}.'
        body = (f'<h2>Getiriler</h2><div class="g" id="kv"></div><p class="t">{E(nm)}, {E(exch)} borsasında <b>{E(code)}</b> koduyla işlem görür'
                f'{" ve " + E(sec) + " sektöründedir" if sec and typ != "E" else ""}. {BRAND}’ta grafik, teknik göstergeler, özet finansallar ve yönetici işlemleri bulunur.</p>')
        write(ROOT / 'abd' / f'{code}.html', page('abd', code, title, desc, f'{code} · {nm}', f'{exch}{" · " + sec if sec else ""}', body,
                                                [('Ana sayfa', '/'), ('ABD hisseleri ve ETF’ler', '/abd/'), (code, f'/abd/{code}.html')],
                                                {'@type': 'Corporation' if typ != 'E' else 'FinancialProduct', 'name': nm, 'tickerSymbol': code}, f'/?u={code}', LIVE_US % json.dumps(code)), changed)
        urls.append(f'/abd/{code}.html')
    write(ROOT / 'abd' / 'index.html', index_page('abd', f'ABD hisseleri ve ETF’ler | {BRAND}', 'Piyasa değerine göre en büyük ABD hisseleri ve ETF’ler.', 'ABD hisseleri ve ETF’ler', list(ug.items())), changed)
    urls.append('/abd/')
    # ---- site haritası: ana sayfalar + sembol sayfaları (lastmod yalnızca değişen sayfa için güncellenir)
    old = {}
    sm = ROOT / 'sitemap.xml'
    if sm.exists():
        for m in re.finditer(r'<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>', sm.read_text()):
            old[m.group(1)] = m.group(2)
    base = [('/', 'hourly', '1.0')] + [(x, 'daily', '0.9') for x in ('/piyasalar/bist', '/piyasalar/abd', '/piyasalar/abd/hisseler', '/piyasalar/abd/etf', '/piyasalar/abd/analiz', '/piyasalar/abd/tarama', '/piyasalar/abd/radar', '/piyasalar/abd/sektorler', '/piyasalar/abd/bilanco', '/piyasalar/etf', '/piyasalar/doviz', '/fonlar', '/kripto', '/araclar/kim-aldi', '/araclar/1000-dolar')] + [
            ('/hakkimizda.html', 'monthly', '0.4'), ('/gizlilik.html', 'monthly', '0.4'),
            ('/kullanim-kosullari.html', 'monthly', '0.4'), ('/iletisim.html', 'monthly', '0.4')]
    rows = []
    for u, f, pr in base:
        rows.append(f'  <url><loc>{SITE}{u}</loc><lastmod>{old.get(SITE + u, TODAY)}</lastmod><changefreq>{f}</changefreq><priority>{pr}</priority></url>')
    for u in urls:
        rel = u.lstrip('/') + ('index.html' if u.endswith('/') else '')
        lm = TODAY if rel in changed else old.get(SITE + u, TODAY)
        rows.append(f'  <url><loc>{SITE}{u}</loc><lastmod>{lm}</lastmod><changefreq>daily</changefreq><priority>{"0.7" if u.endswith("/") else "0.6"}</priority></url>')
    sm.write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + '\n'.join(rows) + '\n</urlset>\n')
    print(f'{len(urls)} sayfa, {len(changed)} değişti')


if __name__ == '__main__':
    main()
