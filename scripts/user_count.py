"""Firebase Authentication'daki kayıtlı kullanıcı sayısını sayar (yalnızca sayı; e-posta vb. hiçbir kişisel bilgi yazılmaz).
Servis hesabı JSON'u GOOGLE_APPLICATION_CREDENTIALS ile verilir. Çıktı: out/users.json -> {"t": ISO zaman, "n": sayı}"""
import json, sys, datetime, pathlib
import google.auth.transport.requests
from google.oauth2 import service_account

key = json.load(open(sys.argv[1]))
pid = key['project_id']
cr = service_account.Credentials.from_service_account_info(key, scopes=['https://www.googleapis.com/auth/cloud-platform'])
s = google.auth.transport.requests.AuthorizedSession(cr)
r = s.post(f'https://identitytoolkit.googleapis.com/v1/projects/{pid}/accounts:query', json={'returnUserInfo': False})
if r.status_code != 200:
    print('Kullanıcı sayısı alınamadı: HTTP', r.status_code, (r.json().get('error') or {}).get('status', '') if r.headers.get('content-type', '').startswith('application/json') else '')
    sys.exit(1)
n = int(r.json().get('recordsCount', 0))
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
(out / 'users.json').write_text(json.dumps({'t': datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%MZ'), 'n': n}))
print('Kayıtlı kullanıcı sayısı:', n)
