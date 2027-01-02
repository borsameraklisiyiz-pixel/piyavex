"""PIYAVEX.html (Sinanla Finans): tüm siteyi (CSS, JS, sembol listesi) tek dosyada toplar.
Kullanım: python3 build_single.py"""
import re
from pathlib import Path

root = Path(__file__).parent
html = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'css/style.css').read_text(encoding='utf-8')
js = (root / 'js/app.min.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
data = (root / 'data/us.json').read_text(encoding='utf-8').replace('</', '<\\/')
cik = (root / 'data/cik.json').read_text(encoding='utf-8')
etf = (root / 'data/etf.json').read_text(encoding='utf-8').replace('</', '<\\/')

html = re.sub(r'<link rel="stylesheet" href="/?css/style\.css[^"]*">', lambda m: '<style>\n' + css + '\n</style>', html)
html = re.sub(r'<script src="/?js/app\.min\.js[^"]*"></script>', lambda m: '<script>window.PVX_US=' + data + ';window.PVX_ETF=' + etf + ';window.PVX_CIK=' + cik + ';</script>\n<script>\n' + js + '\n</script>', html)
(root / 'PIYAVEX.html').write_text(html, encoding='utf-8')
print('PIYAVEX.html', len(html) // 1024, 'KB')
