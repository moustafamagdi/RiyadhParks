import assert from 'node:assert/strict';
import {makeInstance,call,adminHeaders,req} from './harness.mjs';
import {digest} from '../worker/members.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',COMMUNITY_MODE:'complete',SITE_ORIGIN:'http://test.local'});
const token='x'.repeat(43),other='y'.repeat(43),now=Date.now();
for(const [id,t] of [['one',token],['two',other]]){db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run(id,'Explorer',now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(t),id,now,now+86400000);}
const headers={Cookie:'__Host-rp_session='+token},otherHeaders={Cookie:'__Host-rp_session='+other};
const send=(body,opts={})=>call(app,env,'/api/member/submissions',{method:'POST',headers,body:{challenge:'test',...body},...opts});
const approve=id=>call(app,env,'/api/admin/submissions/'+id+'/decision',{method:'POST',headers:adminHeaders,body:{decision:'approve'}});
const me=()=>call(app,env,'/api/member/me',{headers});
assert.equal((await call(app,env,'/api/member/me')).data.member,null);
assert.equal((await send({},{headers:{...headers,Origin:'https://attacker.invalid'}})).status,403);
const parkId='al-fairouz-awali';
const a=await send({type:'review',parkId,rating:1,text:'The playground needs repairs and more shade.'});assert.equal(a.status,202);assert.equal(a.data.linked,true);
assert.equal((await me()).data.stats.points,0);
assert.equal((await call(app,env,'/api/member/me',{headers:otherHeaders})).data.submissions.length,0);
assert.ok((await approve(a.data.id)).data.ok);await approve(a.data.id);assert.equal((await me()).data.stats.points,5);
const duplicate=await send({type:'review',parkId,rating:5,text:'The playground is clean and the paths are pleasant.'});await approve(duplicate.data.id);assert.equal((await me()).data.stats.points,5);
const stars=await send({type:'review',parkId:'king-abdullah-malaz',rating:5});await approve(stars.data.id);assert.equal((await me()).data.stats.points,5);
const erased=await call(app,env,'/api/admin/reviews/erase',{method:'POST',headers:adminHeaders,body:{id:a.data.id}});assert.ok(erased.data.ok);assert.equal((await me()).data.stats.points,0);
assert.equal(db.prepare('SELECT active FROM member_rewards WHERE submission_id=?').get(a.data.id).active,0);
// Different parks share the daily cap. Reversal deducts points without reopening quota.
const additions=[];
for(let i=0;i<3;i++){
 const r=await send({type:'new_park',park:{name:'حديقة اختبار',district:'حي الاختبار',region:'شمال الرياض',lat:24.8+i*.01,lng:46.7}},{headers:otherHeaders,ip:'192.0.2.'+(80+i)});assert.equal(r.status,202,JSON.stringify(r));additions.push(r.data.id);assert.ok((await approve(r.data.id)).data.ok);
}
assert.equal((await call(app,env,'/api/member/me',{headers:otherHeaders})).data.stats.points,60);
const h=db.prepare("SELECT seq FROM history WHERE ref_id=? AND kind='submission-approve'").get(additions[1]);
assert.ok((await call(app,env,'/api/admin/rollback',{method:'POST',headers:adminHeaders,body:{seq:h.seq}})).data.ok);
assert.equal((await call(app,env,'/api/member/me',{headers:otherHeaders})).data.stats.points,30);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_rewards WHERE member_id=?').get('two').n,2);
const privateResponse=await app.fetch(req('/api/member/me',{headers}),env,{});assert.match(privateResponse.headers.get('Cache-Control'),/no-store/);
assert.notEqual(db.prepare('SELECT token_hash FROM member_sessions WHERE member_id=?').get('one').token_hash,token);
const deleted=await call(app,env,'/api/member/account',{method:'DELETE',headers,body:{confirm:'DELETE'}});assert.equal(deleted.status,200);assert.equal((await me()).data.member,null);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_submissions WHERE member_id=?').get('one').n,0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_rewards WHERE member_id=?').get('one').n,0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reviews WHERE id=?').get(db.prepare('SELECT approved_target FROM submissions WHERE id=?').get(duplicate.data.id).approved_target).n,1);
console.log('Members: private profiles, CSRF, pending points, approval deduplication, negative reviews, star-only exclusion, erasure revocation, hashed sessions and account deletion passed.');


for(const path of ['/register/options','/register/verify','/login/options','/login/verify','/recover/options','/recover/verify'])assert.equal((await call(app,env,'/api/member'+path,{method:'POST',body:{}})).status,404);
