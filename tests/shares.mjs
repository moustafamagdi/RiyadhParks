import assert from 'node:assert/strict';
import {makeInstance,call,req,adminHeaders} from './harness.mjs';
import {digest} from '../worker/members.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',SITE_ORIGIN:'http://test.local'});
const now=Date.now(),token='s'.repeat(43),headers={Cookie:'__Host-rp_session='+token};
db.prepare('INSERT INTO members(id,alias,created_at,leaderboard_visible) VALUES(?,?,?,1)').run('owner','Sharer',now);
db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(token),'owner',now,now+86400000);
const send=(code,opts={})=>call(app,env,'/api/member/share-open',{method:'POST',body:{code},...opts});
assert.equal((await call(app,env,'/api/member/share-link',{method:'POST',body:{}})).status,401);
const first=await call(app,env,'/api/member/share-link',{method:'POST',headers,body:{}}),code=new URL(first.data.url).searchParams.get('r');assert.match(code,/^[\w-]{12}$/);
assert.equal((await call(app,env,'/api/member/share-link',{method:'POST',headers,body:{}})).data.url,first.data.url);
assert.equal((await send(code,{headers:{Origin:'https://evil.invalid'}})).status,403);
await send(code,{headers});assert.equal(db.prepare('SELECT COUNT(*) n FROM member_share_visits').get().n,0);
const result=await app.fetch(req('/api/member/share-open',{method:'POST',body:{code}}),env,{});assert.equal(result.status,200);const cookie=result.headers.get('Set-Cookie').split(';')[0];assert.match(result.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Lax/);
await send(code,{headers:{Cookie:cookie},ip:'192.0.2.11'}); // same browser, new network
await send(code); // new browser, same network today
assert.equal(db.prepare('SELECT COUNT(*) n FROM member_share_visits').get().n,1);
const profile=()=>call(app,env,'/api/member/me',{headers});assert.equal((await profile()).data.stats.points,2);assert.equal((await profile()).data.stats.accepted,0);assert.equal((await profile()).data.stats.shareVisits,1);
for(let i=0;i<35;i++)await send(code,{ip:'192.0.2.'+(20+i)});
assert.equal((await profile()).data.stats.points,60);
const board=await call(app,env,'/api/member/leaderboard');assert.equal(board.data.entries[0].points,60);assert.equal(board.data.entries[0].contributions,0);assert.deepEqual(Object.keys(board.data.entries[0]).sort(),['alias','contributions','points','rank']);
assert.equal((await send(code,{body:{code,latitude:1}})).status,400);
const proposal=await call(app,env,'/api/member/submissions',{method:'POST',headers,body:{type:'correction',parkId:'al-fairouz-awali',fields:{surface:'sand'},challenge:'test'}});assert.equal(proposal.status,202);
assert.equal((await call(app,env,'/api/admin/submissions/'+proposal.data.id+'/decision',{method:'POST',headers:adminHeaders,body:{decision:'approve'}})).status,200);
assert.equal((await profile()).data.stats.points,60,'Moderation rewards must include referral points in daily cap');
await call(app,env,'/api/member/account',{method:'DELETE',headers,body:{confirm:'DELETE'}});
assert.equal(db.prepare('SELECT COUNT(*) n FROM member_share_visits').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM member_share_links').get().n,0);
console.log('Referrals: private random links, authentication, CSRF, self exclusion, cookie and network deduplication, shared daily cap, leaderboard and account deletion passed.');
