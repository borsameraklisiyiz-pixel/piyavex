"""Firebase Hosting depolama temizliği (yayından hemen önce çalışır).
Son KEEP sürüm ve herhangi bir kanalda yayında olan sürüm kalır; daha eski sürümler silinir.
Canlı sürüm belirlenemezse hiçbir şey silinmez. Anahtar yalnız GitHub secret'ından gelir, yazdırılmaz."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

KEEP, SITE = 5, 'sites/sinanlafinans'
API = 'https://firebasehosting.googleapis.com/v1beta1/'
cred = service_account.Credentials.from_service_account_info(
    json.loads(os.environ['FIREBASE_SERVICE_ACCOUNT']), scopes=['https://www.googleapis.com/auth/firebase.hosting'])
S = AuthorizedSession(cred)


def pages(path, key, **q):
    out, tok = [], ''
    while True:
        r = S.get(API + path, params={**q, 'pageSize': 100, 'pageToken': tok}, timeout=40)
        r.raise_for_status()
        j = r.json()
        out += j.get(key, [])
        tok = j.get('nextPageToken', '')
        if not tok:
            return out


short = lambda n: n.rsplit('/', 1)[-1]
chans = pages(SITE + '/channels', 'channels')
used = {short(c['release']['version']['name']) for c in chans if c.get('release', {}).get('version', {}).get('name')}
live = [c for c in chans if short(c['name']) == 'live' and c.get('release', {}).get('version', {}).get('name')]
if not live:
    sys.exit('Canlı sürüm belirlenemedi; hiçbir şey silinmedi.')
vs = [v for v in pages(SITE + '/versions', 'versions', filter='status="FINALIZED"') if v.get('status') == 'FINALIZED']
vs.sort(key=lambda v: v.get('createTime', ''), reverse=True)
old = [v for v in vs[KEEP:] if short(v['name']) not in used]
gb = lambda L: sum(int(v.get('versionBytes', 0)) for v in L) / 1e9
print(f'{len(vs)} sürüm ({gb(vs):.1f} GB), silinecek {len(old)} ({gb(old):.1f} GB), yayındaki sürüm korunuyor')


def rm(v):
    return S.delete(API + SITE + '/versions/' + short(v['name']), timeout=40).status_code


with ThreadPoolExecutor(4) as ex:
    res = list(ex.map(rm, old))
print('silindi:', res.count(200), 'hata:', sorted({c for c in res if c != 200}))
r = S.patch(API + SITE + '/config', params={'updateMask': 'maxVersions'}, json={'maxVersions': str(KEEP)}, timeout=40)
print('otomatik saklama sınırı:', KEEP if r.ok else f'ayarlanamadı ({r.status_code})')
