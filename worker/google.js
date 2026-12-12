import {createRemoteJWKSet,jwtVerify} from 'jose';

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
// The verifier accepts a key resolver only for isolated signature tests; no test bypass exists.
export async function verifyGoogleToken(token,clientId,nonceHash,digest,resolver=keys) {
  const {payload}=await jwtVerify(token,resolver,{algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],audience:clientId,requiredClaims:['exp','iat','sub','nonce'],maxTokenAge:'10m'});
  if(typeof payload.sub!=='string'||payload.sub.length<1||payload.sub.length>255||typeof payload.nonce!=='string'||await digest(payload.nonce)!==nonceHash||(payload.azp!==undefined&&payload.azp!==clientId))throw Error('invalid_google');
  return payload.sub;
}
