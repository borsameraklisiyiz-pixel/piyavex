#!/bin/sh
# js/app.js -> js/app.min.js (eski telefon tarayıcıları için ES2017'ye çevrilir, küçültülür)
# index.html'deki JS ve CSS adreslerine sürüm etiketi eklenir; telefonlar eski dosyayı önbellekten açmaz.
set -e
cd "$(dirname "$0")"
npx --yes esbuild@0.24.2 js/app.js --target=es2017,safari11,chrome61,firefox60 --minify --charset=utf8 --outfile=js/app.min.js --log-level=warning
v=$(sha1sum js/app.min.js | cut -c1-8)
c=$(sha1sum css/style.css | cut -c1-8)
sed -i "s#js/app\(\.min\)\?\.js\(?v=[0-9a-f]*\)\?\"#js/app.min.js?v=$v\"#" index.html
sed -i "s#css/style\.css\(?v=[0-9a-f]*\)\?\"#css/style.css?v=$c\"#" index.html
echo "js/app.min.js hazır (v=$v), css v=$c"
