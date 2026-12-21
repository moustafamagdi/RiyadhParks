import assert from 'node:assert/strict';
import {SignJWT,generateKeyPair,exportJWK,createLocalJWKSet} from 'jose';
import {makeInstance,req} from './harness.mjs';
import {createApp} from '../worker/app.js';
import {verifyGoogleToken} from '../worker/google.js';
import {digest} from '../worker/members.js';
const {env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',GOOGLE_ENABLED:'true',GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',SITE_ORIGIN:'http://test.local'});
const {privateKey,publicKey}=await generateKeyPair('RS256');const jwk={...await exportJWK(publicKey),kid:'fixture'};const resolver=createLocalJWKSet({keys:[jwk]});
const app=createApp({verifyAdmin:async()=>null,verifyVisitor:async()=>true,verifyGoogle:(token,id,nonce,hash)=>verifyGoogleToken(token,id,nonce,hash,resolver)});
const sign=(nonce,sub='subject-one',patch={})=>new SignJWT({iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub,nonce,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300,...patch}).setProtectedHeader({alg:'RS256',kid:'fixture'}).sign(privateKey);
async function request(path,body,jar={},method='POST',extra={}){
 const r=await app.fetch(req('/api/member'+path,{method,body,headers:{Cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; '),...extra}}),env,{});
 for(const c of r.headers.getSetCookie()){const [name,value]=c.split(';')[0].split('=');if(c.includes('Max-Age=0'))delete jar[name];else jar[name]=value;}
 return {status:r.status,data:await r.json()};
}
const me=jar=>request('/me',undefined,jar,'GET');
const login=async(jar,subject='subject-one')=>{const a=await request('/google/options',{intent:'login'},jar);return request('/google/verify',{credential:await sign(a.data.nonce,subject),publicNickname:true},jar);};
const first={};assert.equal((await request('/google/options',{intent:'login'},first,'POST',{Origin:'https://evil.invalid'})).status,403);
const created=await login(first);assert.equal(created.status,200);assert.equal(created.data.recoveryCode,undefined);const profile=(await me(first)).data.member,id=profile.id;assert.equal(profile.leaderboardVisible,true);assert.match(profile.alias,/^Explorer [a-z]{10}$/);
assert.equal((await request('/leaderboard',{visible:false},first,'PATCH')).status,200);
assert.deepEqual(db.prepare('PRAGMA table_info(member_google_identities)').all().map(x=>x.name),['subject','member_id']);
assert.equal((await request('/google/verify',{credential:'replayed'},first)).status,401);
await request('/logout',{},first);assert.equal((await login(first)).status,200);assert.equal((await me(first)).data.member.id,id);assert.equal((await me(first)).data.member.leaderboardVisible,false,'Returning sign-in preserves explicit hiding');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM members').get().n,1);
const second={};let a=await request('/google/options',{intent:'login'},second);
for(const patch of [{aud:'wrong.apps.googleusercontent.com'},{iss:'https://evil.invalid'},{exp:1},{iat:Math.floor(Date.now()/1000)+600},{azp:'wrong'}, {nonce:'wrong'}]){
 a=await request('/google/options',{intent:'login'},second);assert.equal((await request('/google/verify',{credential:await sign(a.data.nonce,'attacker',patch)},second)).status,401);
}
const token='s'.repeat(43),now=Date.now();db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run('existing','Existing Explorer',now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(token),'existing',now,now+3600000);const existing={'__Host-rp_session':token};
db.prepare('INSERT INTO member_rewards VALUES(?,?,?,?,?,?,?,?)').run('old-award','existing','correction:park','correction','park',15,'2026-12-12',1);
a=await request('/google/options',{intent:'link'},existing);assert.equal((await request('/google/verify',{credential:await sign(a.data.nonce)},existing)).status,409);
a=await request('/google/options',{intent:'link'},existing);assert.equal((await request('/google/verify',{credential:await sign(a.data.nonce,'subject-two')},existing)).data.linked,true);assert.equal((await me(existing)).data.stats.points,15);
await request('/logout',{},existing);assert.equal((await login(existing,'subject-two')).status,200);assert.equal((await me(existing)).data.member.id,'existing');assert.equal((await me(existing)).data.stats.points,15);
assert.equal((await request('/account',{confirm:'DELETE'},existing,'DELETE')).status,200);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_google_identities WHERE member_id=?').get('existing').n,0);
env.GOOGLE_ENABLED='false';assert.equal((await request('/google/options',{intent:'login'},{})).status,503);
console.log('Google: real RSA signature checks, issuer/audience/expiry/nonce/azp, CSRF and replay protection, returning account, explicit linking without merges, preserved points, identity erasure and feature flag passed.');
