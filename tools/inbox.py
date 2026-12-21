#!/usr/bin/env python3
"""Cortex inbox: encrypt records for the phone and place them in inbox/.

Only the phone's PUBLIC key is used here. Encryption: ephemeral ECDH P-256 + HKDF-SHA256
(salt "cortex-inbox-v1", info = item id) + AES-256-GCM (AAD = item id). The phone decrypts
with its private key, which never leaves the device. Nothing can be read back from inbox/.

  py tools/inbox.py pair cortex-pub:BASE64URL     store the phone's pairing code
  py tools/inbox.py send payload.json             encrypt and add to inbox/
  py tools/inbox.py list                          show inbox items

payload.json: {"put": [ {record}, ... ], "del": ["record-id", ...]}
Record types: note, map, event, account, category, txn, recurring, habit, goal,
client, project, invoice, person, trip, doc, asset (each needs "type").
Events take cal: "personal" | "business". Same id again = update.
"""
import base64, json, os, secrets, sys, time
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes, serialization

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX = os.path.join(ROOT, 'inbox')
PUBFILE = os.path.join(ROOT, 'tools', 'app.pub')
TYPES = {'note', 'map', 'event', 'account', 'category', 'txn', 'recurring', 'habit', 'goal', 'client', 'project', 'invoice', 'person', 'trip', 'doc', 'asset'}


def b64url(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


def ub64(s):
    s = s.replace('-', '+').replace('_', '/')
    return base64.b64decode(s + '=' * (-len(s) % 4))


def load_pub():
    if not os.path.exists(PUBFILE):
        sys.exit('No pairing code yet: run  pair cortex-pub:...')
    raw = ub64(open(PUBFILE).read().strip())
    return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)


def seal(pub, item_id, obj):
    eph = ec.generate_private_key(ec.SECP256R1())
    shared = eph.exchange(ec.ECDH(), pub)
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b'cortex-inbox-v1', info=item_id.encode()).derive(shared)
    iv = secrets.token_bytes(12)
    ct = AESGCM(key).encrypt(iv, json.dumps(obj, ensure_ascii=False).encode(), item_id.encode())
    epk = eph.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return {'v': 1, 'id': item_id, 'epk': base64.b64encode(epk).decode(), 'iv': base64.b64encode(iv).decode(), 'ct': base64.b64encode(ct).decode()}


def read_index():
    p = os.path.join(INBOX, 'index.json')
    if os.path.exists(p):
        return json.load(open(p, encoding='utf-8'))
    return {'v': 1, 'items': []}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cmd = sys.argv[1]
    if cmd == 'pair':
        code = sys.argv[2].strip()
        if code.startswith('cortex-pub:'):
            code = code[len('cortex-pub:'):]
        raw = ub64(code)
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)  # validates the point
        os.makedirs(os.path.dirname(PUBFILE), exist_ok=True)
        open(PUBFILE, 'w').write(b64url(raw) + '\n')
        print('paired, key fingerprint', b64url(raw)[:12])
    elif cmd == 'send':
        pub = load_pub()
        payload = json.load(open(sys.argv[2], encoding='utf-8'))
        now = int(time.time() * 1000)
        ops = []
        for r in payload.get('put', []):
            if r.get('type') not in TYPES:
                sys.exit('bad or missing type in record: %r' % r)
            r.setdefault('id', 'c_' + b64url(secrets.token_bytes(9)))
            r.setdefault('created', now)
            r['updated'] = now
            ops.append({'op': 'put', 'rec': r})
        for i in payload.get('del', []):
            ops.append({'op': 'del', 'id': i})
        if not ops:
            sys.exit('nothing to send')
        item_id = b64url(secrets.token_bytes(12))
        env = seal(pub, item_id, {'ops': ops})
        os.makedirs(INBOX, exist_ok=True)
        json.dump(env, open(os.path.join(INBOX, item_id + '.json'), 'w'), separators=(',', ':'))
        idx = read_index()
        idx['items'].append({'id': item_id, 'ts': now})
        json.dump(idx, open(os.path.join(INBOX, 'index.json'), 'w'), separators=(',', ':'))
        print('queued', item_id, 'with', len(ops), 'operations')
    elif cmd == 'list':
        for it in read_index()['items']:
            print(it['id'], time.strftime('%Y-%m-%d %H:%M', time.localtime(it['ts'] / 1000)))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
