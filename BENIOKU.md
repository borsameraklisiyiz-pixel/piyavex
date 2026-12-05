# Sinanla Finans — Global Markets

Dünyanın tüm piyasaları tek ekranda. Bordo-beyaz, tek sayfalık, kurulum gerektirmeyen bir web sitesi.

## Dosyalar
- `index.html`: sayfa yapısı (Ana sayfa, Piyasalar, Hisse & ETF, Kripto, Karşılaştır, Portföy oluştur, Haberler; canlı işlemler)
- `css/style.css`: bordo-beyaz tasarım, telefon ve masaüstü uyumu
- `js/app.js`: canlı veri, alım-satım akışı, haberler, portföy

## Nasıl yayınlanır
Sunucu veya derleme gerekmez. Klasörü olduğu gibi herhangi bir statik barındırmaya yükleyin:
- **Netlify Drop** (en kolayı): app.netlify.com/drop adresine `piyavex` klasörünü sürükleyin.
- **GitHub Pages**, **Vercel** veya **Cloudflare Pages** da olur.
- Kendi alan adınız (ör. piyavex.com) bu servislerin ayarlarından bağlanır.

Bilgisayarda denemek için `index.html` dosyasını Chrome’da açmanız yeterli.

## Veriler nereden geliyor
| Bölüm | Kaynak | Anahtar |
|---|---|---|
| Tüm kripto paralar (Binance'teki bütün USDT pariteleri, saniyelik) | Binance; erişilemezse OKX (saniyelik) ve CoinGecko (dakikalık) | Gerekmez |
| Tüm ABD hisseleri ve ETF'ler (12.807 sembol, arama) | `data/us.json` (Nasdaq listeleri, 4 Aralık 2026) + TradingView fiyat | Gerekmez |
| Alım-satım akışı, balina işlemleri, emir defteri | Binance → OKX → Coinbase (ilk ulaşılan) | Gerekmez |
| Nasdaq 100, hisse grafikleri, ısı haritası, en çok işlem görenler | TradingView widget | Gerekmez |
| Haberler (Türkçe) | TradingView haber akışı | Gerekmez |
| Şirket ve kripto logoları | Financial Modeling Prep, Parqet, CoinGecko, cryptocurrency-icons; bulunamazsa baş harfler | Gerekmez |
| ETF içerikleri (QQQ, SPY, VOO, IVV, RSP, DIA, TQQQ, SQQQ, XL* sektör ETF'leri) | `data/etf.json`: endeks bileşenleri Wikipedia'dan, ağırlıklar piyasa değerinden yaklaşık (4 Aralık 2026) | Gerekmez |
| Nasdaq hisselerinde saniyelik işlem bandı ve portföy fiyatı | Finnhub | Ücretsiz anahtar (site içinden girilir) |

## Notlar
- Portföy, ziyaretçinin kendi tarayıcısında saklanır (localStorage). Hesap ve sunucu tarafında kayıt istenirse sonraki adımda eklenebilir.
- ABD borsaları alıcı ve satıcının kimliğini paylaşmaz. Hisselerde yön, fiyat hareketinden (tik kuralı) tahmin edilir. Kriptoda yön borsanın kendi verisidir.
- Binance'e ulaşılamazsa site kendiliğinden OKX, Coinbase ve CoinGecko'ya geçer; fiyatın kaynağı sitede yazar.
- Tek dosyalık sürümü yenilemek için: `python3 build_single.py`
- Site yatırım tavsiyesi vermez.
