import assert from 'node:assert/strict';
import {verifyAccessAdmin} from '../worker/auth.js';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const enc=new TextEncoder();
const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'fixture-key'};
const env={ACCESS_TEAM:'fixture',ACCESS_AUD:'fixture-aud',ADMIN_EMAIL:'owner@example.test'};
const issuer='https://fixture.cloudflareaccess.com';
const exp=Math.floor(Date.now()/1000)+300;
const base={iss:issuer,aud:[env.ACCESS_AUD],email:env.ADMIN_EMAIL,exp};
const origFetch=globalThis.fetch;
globalThis.fetch=async url=> { assert.equal(url,issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]}); };
const info=async payload=>{
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const text=b64({alg:'RS256',kid:jwk.kid})+'.'+b64(payload);
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,enc.encode(text));
 return new Request('https://test.example/admin',{headers:{'Cf-Access-Jwt-Assertion':text+'.'+Buffer.from(signature).toString('base64url')}});
};
try {
 assert.deepEqual(await verifyAccessAdmin(await info(base),env),{email:env.ADMIN_EMAIL});
 assert.equal(await verifyAccessAdmin(await info({...base,email:'another@example.test'}),env),null);
 for (const patch of [{iss:'https://other.example'},{aud:['other']},{exp:exp-3600},{exp:undefined},{nbf:exp}]) {
  const req=await info({...base,...patch}); await assert.rejects(verifyAccessAdmin(req,env));
 }
 console.log('Local signed claims: correct owner accepted; wrong email/audience/issuer, expired or missing expiry, and future validity rejected.');
} finally {globalThis.fetch=origFetch;}
