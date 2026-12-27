# AlphaTrend alım satım botu (OKX / Bybit / Binance)

Bot, seçtiğin kripto paritelerinde **AlphaTrend** göstergesine bakar:
- **AL** sinyalinde alır.
- **SAT** sinyalinde, yalnızca kendi aldığı miktarı satar. Hesabındaki diğer coinlere dokunmaz.

Sinyal, sitedeki AlphaTrend ile aynı formülle ve yalnızca **kapanmış mumlardan** hesaplanır.

> Yatırım tavsiyesi değildir. Kripto çok oynaktır; bot zarar edebilir. Kaybetmeyi göze alabileceğin küçük tutarlarla başla.

## Kurulum (Windows)

1. **Python'u kur.** https://www.python.org/downloads/ adresinden **Python install manager** (`python-manager-....msix`) dosyasını indir, çift tıklayıp kur. Sonra terminali açıp `py install 3.13` yaz ve kurulmasını bekle.
2. **Bu klasörü bilgisayarına indir.** GitHub'daki depodan `bot` klasörünü indir (Code → Download ZIP, sonra `bot` klasörünü çıkar).
3. **Gerekli paketi kur.** Klasörde boş bir yere Shift + sağ tık → "Terminalde aç", sonra:
   ```
   py -m pip install -r requirements.txt
   ```
4. **Ayarları hazırla.** `ayarlar.ornek.json` dosyasını kopyala ve adını **`ayarlar.json`** yap. Not defteriyle açıp düzenle (aşağıdaki tabloya bak).
5. **API anahtarı oluştur** (OKX veya Bybit hesabında):
   - İzinler: yalnızca **Okuma** ve **İşlem (Trade)**.
   - **Para çekme (Withdraw) iznini kesinlikle verme.**
   - Mümkünse anahtarı kendi IP adresine kısıtla.
6. **Anahtarları yaz.** `anahtarlar.ornek.env` dosyasını kopyala, adını **`anahtarlar.env`** yap ve anahtarlarını yaz. OKX bir de "passphrase" (parola) ister. Bu dosyayı kimseyle paylaşma, sohbete yapıştırma.
7. **Botu başlat.** **`baslat.bat`** dosyasına çift tıkla. Pencere açık kaldığı sürece bot her dakika kontrol eder. Durdurmak için pencereyi kapat ya da Ctrl + C'ye bas.

## Önce deneme modu

`ayarlar.json` içinde `"deneme_modu": true` iken bot **emir göndermez**. Sadece "şu fiyattan alınırdı / satılırdı" diye yazar ve kâr/zararı hesaplar.

- Birkaç gün böyle izle.
- Sonuçlar içine sinerse `"deneme_modu": false` yap; o andan itibaren gerçek emir verir.
- İstersen önce borsanın sahte paralı **demo hesabıyla** dene: `"demo_hesap": true`. Bunun için demo hesap anahtarı gerekir.

## Ayarlar

| Ayar | Anlamı | Örnek |
|---|---|---|
| `borsa` | `okx`, `bybit` ya da `binance` | `"okx"` |
| `pariteler` | İzlenecek pariteler | `["BTC/USDT", "ETH/USDT"]` |
| `periyot` | Mum süresi: `1h`, `4h`, `1d` | `"4h"` |
| `carpan`, `periyot_uzunlugu` | AlphaTrend ayarları. Yatay piyasada çarpanı 1,2–2'ye çıkar, erken sinyal için 0,8–0,9 yap. | `1`, `14` |
| `islem_yuzdesi` | Her alımda USDT bakiyenin yüzde kaçı kullanılsın | `10` |
| `en_az_islem` / `en_fazla_islem` | İşlem tutarının alt ve üst sınırı (USDT) | `5` / `50` |
| `gunluk_en_fazla_islem` | Bir günde en fazla kaç işlem (alım + satım) | `6` |
| `gunluk_zarar_siniri` | Gün içi zarar bu tutara ulaşınca yeni alım yapılmaz (USDT) | `15` |
| `deneme_modu` | `true` iken emir gönderilmez | `true` |

**İşlem tutarı kazanca göre değişir.** Bakiye büyüdükçe işlem tutarı büyür, küçüldükçe küçülür; her zaman alt ve üst sınırın içinde kalır. Örneğin `%10`, en az 5 $, en fazla 50 $ ayarıyla:

| USDT bakiye | İşlem tutarı |
|---|---|
| 50 $ | 5 $ |
| 100 $ | 10 $ |
| 300 $ | 30 $ |
| 1.000 $ | 50 $ |

## Kayıtlar

- `bot_kayit.log`: botun her kararı (sinyal, alım, satım, hata).
- `bot_durum.json`: açık pozisyonlar, işlem geçmişi ve toplam kâr/zarar. Bot kapanıp açılınca kaldığı yerden devam eder.

## Bilmen gerekenler

- Bot yalnızca **bilgisayar açıkken** çalışır. Bilgisayar uykuya geçerse sinyal kaçabilir. 7/24 çalışması için Türkiye ya da Avrupa'da küçük bir kiralık sunucu (VPS) gerekir.
- Bot **stop-loss koymaz**; satış yalnızca AlphaTrend SAT sinyaliyle olur. Sert düşüşlerde sinyal gecikebilir.
- Borsaların en küçük işlem tutarları vardır (genelde 1–5 $). Bunun altındaki emirler reddedilir.
- Botu çalıştırmadan önce elle aldığın bir coini bot satmaz; yalnızca kendi açtığı pozisyonu kapatır.
