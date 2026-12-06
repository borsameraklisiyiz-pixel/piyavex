# Sinanla Finans — bakım rehberi

Site: **https://sinanlafinans.web.app** (Firebase Hosting). GitHub Pages adresi oraya yönlenir.

## Kendi kendine çalışanlar (GitHub Actions)
| İş | Ne zaman | Ne yapar | Veri dalı |
|---|---|---|---|
| `market.yml` Piyasa verisi | Hafta içi 10 dakikada bir; her saat haberler | ABD ve Borsa İstanbul fiyatları, getiriler, 5 yıllık geçmiş, haberler, YouTube | `live` |
| `funds.yml` Fon verisi | Yarım saatte bir | KAP fon listesi ve bilgileri, aylık portföy raporları, enflasyon (TÜFE) | `fon` |
| `sec.yml` SEC verileri | Hafta içi günde iki kez | ABD yönetici alım-satımları (“Kim aldı, kim sattı”) | `live` |
| `firebase.yml` Yayın | `main`e her gönderimde | Siteyi sinanlafinans.web.app’e yükler | — |

`market.yml` günde bir kez zamanlanmış işleri yeniden etkinleştirir; GitHub, herkese açık depolarda
60 gün commit olmazsa zamanlanmış işleri kapatır. Yine de kapanırsa: GitHub → **Actions** → işi seç → **Enable workflow**.

## Gizli anahtarlar (GitHub → Settings → Secrets and variables → Actions)
- `FIREBASE_SERVICE_ACCOUNT`: Firebase yayını için. Asla sohbete ya da koda yapıştırılmaz.
- `SEC_UA`: SEC’in istediği tanıtıcı (ad ve e-posta).

## Küçük bir değişikliği elle yapmak
1. GitHub’da dosyayı aç (ör. `index.html`), kalem simgesiyle düzenle, **Commit changes**.
2. Birkaç dakika içinde `firebase.yml` siteyi kendiliğinden yayınlar.
3. `js/app.js` değişirse `js/app.min.js` de yeniden üretilmelidir (aşağıda). Yalnızca `index.html` ya da
   `css/style.css` metni değişiyorsa buna gerek yoktur.

## Yeni bir Claude Code oturumu için teknik notlar
- `js/app.js` tek bir `{ 'use strict'; ... }` bloğudur; yeni kod son `}`’dan önce eklenir.
- Derleme: `./build_js.sh` (ES2017 `app.min.js` üretir, `?v=` önbellek numaralarını günceller), ardından `python3 build_single.py` (`PIYAVEX.html`).
- Önyüz verileri: `live` dalı (piyasa, haber, `bh/` geçmiş) ve `fon` dalı (`funds.json`, `fd/` fon bilgileri, `fp/` aylık portföy, `tufe.json`), raw.githubusercontent üzerinden okunur.
- KAP portföy raporları: `scripts/kap_portfolio.py` (iki PDF şablonu; görüntü PDF’ler okunamaz).
- Enflasyon: `scripts/tufe.py` (OECD endeksi + TCMB aylık değişimleri).
- TEFAS’ın bot korumasını aşmaya çalışılmaz; yalnızca TEFAS sayfalarına bağlantı verilir. Fintables verisi kopyalanmaz.
- Giriş (Firebase Auth) yalnızca sinanlafinans.web.app’te çalışır; başka alan adı eklenirse Firebase → Authentication → Settings → Authorized domains’e eklenmelidir.

## Google Search Console
Mülk: `https://sinanlafinans.web.app/` (doğrulandı). Site haritası: `sitemap.xml`.
