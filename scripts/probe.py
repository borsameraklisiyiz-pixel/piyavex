"""Kaynak denemesi: verilen adreslere istek atar, durum ve ilk baytları yazar (GitHub Actions'tan erişim testi)."""
import json
import sys
import time
import urllib.request

UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
for spec in json.loads(sys.argv[1]):
    url, body = spec[0], (spec[1] if len(spec) > 1 else None)
    hdr = {'User-Agent': UA, 'Accept': 'application/json, text/plain, */*'}
    hdr.update(spec[2] if len(spec) > 2 else {})
    data = None
    if body is not None:
        data = body.encode() if isinstance(body, str) else json.dumps(body).encode()
        hdr.setdefault('Content-Type', 'application/json' if not isinstance(body, str) else 'application/x-www-form-urlencoded; charset=UTF-8')
    t0 = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=hdr), timeout=25) as r:
            raw = r.read()
            n = spec[3] if len(spec) > 3 else 700
            print(f'OK  {r.status} {len(raw)}B {time.time() - t0:.1f}s {url[:90]}\n    ' + raw[:n].decode('utf-8', 'replace').replace('\n', ' '))
    except Exception as e:  # noqa: BLE001
        print(f'ERR {time.time() - t0:.1f}s {url[:90]} {repr(e)[:200]}')
