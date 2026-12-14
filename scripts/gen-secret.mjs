// Genera un secreto y lo escribe solo por la salida estándar (para pasarlo directamente a "wrangler secret put").
// Nadie lo ve: el flujo de GitHub lo envía a Cloudflare sin mostrarlo.
import { webcrypto as crypto } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
const kind = process.argv[2];
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
if (kind === 'data') process.stdout.write(Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'));
else if (kind === 'session') process.stdout.write(b64url(crypto.getRandomValues(new Uint8Array(48))));
else if (kind === 'vapid') {
  // genera el par de claves de avisos y lo deja en un archivo temporal que el flujo borra
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  const priv = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey));
  writeFileSync('/tmp/vapid_pub', pub); writeFileSync('/tmp/vapid_priv', priv);
} else { console.error('uso: gen-secret.mjs data|session|vapid'); process.exit(1); }
