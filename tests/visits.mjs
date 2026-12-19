import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {makeInstance,call,adminHeaders} from './harness.mjs';
import {digest} from '../worker/members.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',COMMUNITY_MODE:'complete',SITE_ORIGIN:'http://test.local'});
const parkId='al-fairouz-awali',now=Date.parse('2026-12-19T20:59:59.000Z'),tokens=['a'.repeat(43),'b'.repeat(43)],headers=[];
mock.timers.enable({apis:['Date'],now});
for(let i=0;i<2;i++){db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run('member'+i,'Explorer '+i,now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(tokens[i]),'member'+i,now,now+86400000);headers.push({Cookie:'__Host-rp_session='+tokens[i]});}
const submit=(answers,who=0,extra={})=>call(app,env,'/api/member/visit-answers',{method:'POST',headers:headers[who],body:{parkId,answers,...extra}});
const questions=()=>call(app,env,'/api/member/visit-questions?parkId='+parkId,{headers:headers[0]});
const summary=()=>call(app,env,'/api/admin/visit-answers',{headers:adminHeaders});
const decide=(id,decision='approve')=>call(app,env,'/api/admin/submissions/'+id+'/decision',{method:'POST',headers:adminHeaders,body:{decision}});
const profile=()=>call(app,env,'/api/member/me',{headers:headers[0]});
assert.equal((await call(app,env,'/api/member/visit-answers',{method:'POST',body:{parkId,answers:{fenced:'yes'}}})).status,401);
assert.equal((await call(app,env,'/api/admin/visit-answers')).status,403);
assert.equal((await questions()).data.period,'2026-12-19');
assert.equal((await submit({surface:'unsure',restrooms:'unsure'})).data.error,'no_answers');
assert.equal((await call(app,env,'/api/member/visit-answers',{method:'POST',headers:{...headers[0],Origin:'https://evil.invalid'},body:{parkId,answers:{fenced:'yes'}}})).status,403);
assert.equal((await submit({surface:'wood'})).status,400);
assert.equal((await submit({kids:'rubber'})).status,400);
assert.equal((await submit({lighting:'yes'})).status,400);
assert.deepEqual((await questions()).data.questions,['surface','restrooms','fenced','kids','walking','parking']);
env.SUBMISSIONS_ENABLED='false';
assert.equal((await submit({walking:'yes'})).data.error,'submissions_disabled');
env.SUBMISSIONS_ENABLED='true';
assert.equal((await submit({fenced:'yes'},0,{lat:24.7})).status,400,'Device coordinates must never be accepted');
const accepted=await submit({surface:'rubber',restrooms:'no',fenced:'yes'});assert.equal(accepted.status,202);assert.equal(accepted.data.saved,3);
assert.equal(db.prepare('SELECT COUNT(*) n FROM overrides').get().n,0);assert.equal((await profile()).data.stats.points,0);
assert.equal(db.prepare('SELECT period FROM visit_answers WHERE submission_id=?').get(accepted.data.ids[0]).period,'2026-12-19');
// Simulate a pre-release answer submitted just before Riyadh midnight. It remains booked today.
db.prepare('UPDATE visit_answers SET period=? WHERE submission_id=?').run('2026-12',accepted.data.ids[2]);
assert.equal((await submit({fenced:'no'})).data.saved,0);assert.equal((await questions()).data.answered.length,3);
const other=await submit({fenced:'no'},1);assert.equal(other.status,202);
let groups=(await summary()).data.groups;assert.equal(groups.find(g=>g.question==='fenced').disputed,true);assert.equal(groups.find(g=>g.question==='fenced').answers.reduce((n,a)=>n+a.count,0),2);assert.ok(!JSON.stringify(groups).includes('member0'));
const queue=(await call(app,env,'/api/admin/submissions',{headers:adminHeaders})).data.submissions;assert.ok(queue.every(s=>s.visit));
const id=q=>queue.find(s=>s.visit.question===q&&accepted.data.ids.includes(s.id)).id;
await call(app,env,'/api/admin/parks/'+parkId,{method:'PUT',headers:adminHeaders,body:{fields:{features:['walking','parking','restrooms','food']}}});
assert.ok((await decide(id('restrooms'))).data.ok);let features=JSON.parse(db.prepare("SELECT value FROM overrides WHERE park_id=? AND field='features'").get(parkId).value);assert.deepEqual(features,['walking','parking','food'],'Approval must preserve amenities edited after submission');
assert.ok((await decide(id('surface'))).data.ok);assert.ok((await decide(id('fenced'))).data.ok);assert.equal((await profile()).data.stats.points,15);
const history=db.prepare("SELECT seq FROM history WHERE ref_id=? AND kind='submission-approve'").get(id('fenced'));
assert.ok((await call(app,env,'/api/admin/rollback',{method:'POST',headers:adminHeaders,body:{seq:history.seq}})).data.ok);assert.equal((await profile()).data.stats.points,10);
mock.timers.setTime(now+1000); // 21:00:00 UTC is midnight in Riyadh, still the same UTC date/month.
const tomorrow=await questions();
assert.equal(tomorrow.data.period,'2026-12-20');
assert.deepEqual(tomorrow.data.answered,[],'Midnight resets availability even though the legacy month is unchanged');
const repeated=await submit({fenced:'yes',surface:'sand',restrooms:'no'});
assert.equal(repeated.data.saved,3);
for(const sid of repeated.data.ids)assert.ok((await decide(sid)).data.ok);
assert.equal((await profile()).data.stats.points,10,'Later confirmations must not reopen previously rewarded actions');
assert.deepEqual({...db.prepare('SELECT period,submitted_at FROM visit_answers WHERE submission_id=?').get(id('fenced'))},{period:'2026-12',submitted_at:'2026-12-19T20:59:59.000Z'},'Legacy rows are not rewritten');
groups=(await summary()).data.groups;assert.equal(groups.find(g=>g.question==='fenced').answers.reduce((n,a)=>n+a.count,0),2);
assert.deepEqual(groups.find(g=>g.question==='surface').answers.map(({answer,count})=>({answer,count})),[{answer:'sand',count:1}],'Admin aggregation counts only the latest answer from each account across days');
const older=other.data.ids[0],beforeStale=(await call(app,env,'/api/public/overlay')).data;
const prepare=env.DB.prepare;
let skipFirstFreshnessRead=true; // A newer approval became visible to the write transaction, but not this preflight.
env.DB.prepare=(sql)=>{
  const stmt=prepare(sql);
  if(skipFirstFreshnessRead&&sql.includes('SELECT 1 FROM visit_answers newer')&&sql.endsWith(' LIMIT 1')){
    skipFirstFreshnessRead=false;
    stmt.first=async()=>null;
  }
  return stmt;
};
assert.equal((await decide(older)).data.error,'stale_change','A newer approval must abort all effects even at commit time');
env.DB.prepare=prepare;
assert.equal((await decide(older)).data.error,'visit_answer_superseded');
assert.deepEqual((await call(app,env,'/api/public/overlay')).data,beforeStale);
assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(older).status,'pending');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_rewards WHERE submission_id=?').get(older).n,0);
assert.ok((await decide(older,'reject')).data.ok,'An outdated visit answer may still be rejected');

const amenities=await submit({kids:'yes',walking:'no',parking:'yes'});assert.equal(amenities.status,202);assert.equal(amenities.data.saved,3);
const saved=await questions();assert.deepEqual(new Set(saved.data.answered),new Set(saved.data.questions));
assert.ok(!(JSON.parse(db.prepare("SELECT value FROM overrides WHERE park_id=? AND field='features'").get(parkId).value)).includes('kids'),'New answers stay pending');
for(const id of amenities.data.ids)assert.ok((await decide(id)).data.ok);
features=JSON.parse(db.prepare("SELECT value FROM overrides WHERE park_id=? AND field='features'").get(parkId).value);
assert.ok(features.includes('kids')&&features.includes('parking')&&!features.includes('walking')&&features.includes('food'),'All new answers rebase on the latest amenities');
assert.equal((await profile()).data.stats.points,25);
const updatedSummary=(await summary()).data.groups;
assert.equal(updatedSummary.find(g=>g.question==='parking').current,'yes');
assert.equal(updatedSummary.find(g=>g.question==='walking').current,'no');
const pair=await Promise.all([submit({restrooms:'yes'},1),submit({restrooms:'yes'},1)]);assert.equal(pair.filter(r=>r.status===202).length,1);assert.ok(pair.every(r=>[200,202,409].includes(r.status)));
assert.equal(db.prepare("SELECT COUNT(*) n FROM visit_answers WHERE member_id='member1' AND question='restrooms'").get().n,1);
await call(app,env,'/api/member/account',{method:'DELETE',headers:headers[0],body:{confirm:'DELETE'}});assert.equal(db.prepare("SELECT COUNT(*) n FROM visit_answers WHERE member_id='member0'").get().n,0);
assert.equal(db.prepare("SELECT COUNT(*) n FROM member_rewards WHERE member_id='member0'").get().n,0);
const prior=(db.prepare('SELECT COUNT(*) n FROM visit_answers').get()).n;let pending=db.prepare("SELECT COUNT(*) n FROM submissions WHERE status='pending'").get().n;for(;pending<100;pending++)db.prepare("INSERT INTO submissions(id,type,park_id,payload,status,submitted_at) VALUES(?,'correction',?,'{}','pending',?)").run('fill-'+pending,parkId,new Date().toISOString());assert.equal((await submit({surface:'rubber'},1)).data.error,'queue_full');assert.equal(db.prepare('SELECT COUNT(*) n FROM visit_answers').get().n,prior);
mock.timers.reset();
console.log('Visit answers: authentication, no location payloads, skipped answers, Riyadh midnight rollover, legacy and daily deduplication, private disagreements, no automatic edits, rebased approval, one-time points, stale approval prevention, rollback, concurrent answers and account erasure passed.');
