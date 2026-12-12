/**
 * Production admin authentication: Cloudflare Access JWT + exact-email match.
 * Fail closed: any missing config, missing header, bad signature, wrong
 * audience/issuer/expiry, or non-owner email returns null (caller => 403).
 */

export async function verifyAccessAdmin(request, env) {
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  if (!/^[a-z0-9-]+$/.test(env.ACCESS_TEAM || '') || !env.ACCESS_AUD || !env.ADMIN_EMAIL) return null;
  const payload = await verifyAccessJwt(jwt, env);
  if (payload.email !== env.ADMIN_EMAIL) return null;
  return { email: payload.email };
}

let certCache = null;
async function verifyAccessJwt(token, env) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('format');
  const header = JSON.parse(b64urlDecode(parts[0]));
  const payload = JSON.parse(b64urlDecode(parts[1]));
  if (header.alg !== 'RS256') throw new Error('alg');
  if (!certCache || certCache.team !== env.ACCESS_TEAM || certCache.at < Date.now() - 3600e3) {
    const res = await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error('certs');
    certCache = { team:env.ACCESS_TEAM, at: Date.now(), keys: (await res.json()).keys };
  }
  const jwk = certCache.keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const data = new TextEncoder().encode(parts[0] + '.' + parts[1]);
  const sig = Uint8Array.from(atob(b64urlToB64(parts[2])), c => c.charCodeAt(0));
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data);
  if (!valid) throw new Error('sig');
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(payload.exp) || payload.exp <= now || (payload.nbf != null && (!Number.isFinite(payload.nbf) || payload.nbf > now))) throw new Error('time');
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new Error('aud');
  if (payload.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) throw new Error('iss');
  return payload;
}

function b64urlToB64(s) { return s.replace(/-/g, '+').replace(/_/g, '/'); }
function b64urlDecode(s) { return atob(b64urlToB64(s)); }
