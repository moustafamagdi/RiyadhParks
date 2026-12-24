import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {build} from '../node_modules/esbuild/lib/main.js';
import {digest} from '../worker/members.js';
const root=fileURLToPath(new URL('..',import.meta.url)).slice(0,-1);
const modules=['app.js','base-ids.js'].map(path=>({type:'ESModule',path:`${root}/worker/${path}`}));
modules.unshift({type:'ESModule',path:`${root}/worker/local-test-only.js`,contents:`import {createApp} from './app.js'; export default createApp({verifyAdmin:async()=>({email:'owner@example.test'}),verifyVisitor:async()=>true});`});
const bundled=await build({stdin:{contents:modules[0].contents,resolveDir:`${root}/worker`},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
const mf=new Miniflare({modules:[{type:'ESModule',path:modules[0].path,contents:bundled.outputFiles[0].text}],modulesRoot:`${root}/worker`,compatibilityDate:'2026-08-06',d1Databases:['DB'],bindings:{MEMBERS_ENABLED:'true',COMMUNITY_MODE:'complete', SUBMISSIONS_ENABLED:'true',PRIVACY_NOTICE_URL:'https://site.example/privacy.html',RATE_KEY:'local-fixture-not-a-deployed-secret',SITE_ORIGIN:'https://site.example'}});
try {
const db=await mf.getD1Database('DB');
const sql=readFileSync(`${root}/worker/schema.sql`,'utf8').replace(/--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
// Start with the previous constraint, then apply the pending D1 migration over a real saved answer.
await db.batch(sql.map(s=>db.prepare(s.replace("('surface','restrooms','fenced','kids','walking','parking','shade')","('surface','restrooms','fenced')"))));
await db.batch([
 db.prepare("INSERT INTO members(id,alias,created_at) VALUES('visit-member','Example tester',0)"),
 db.prepare("INSERT INTO submissions(id,type,park_id,payload,status,submitted_at) VALUES('legacy-answer','correction','park','{}','approved','2026-01-01')"),
 db.prepare("INSERT INTO visit_answers VALUES('legacy-answer','visit-member','park','fenced','no','2026-01','2026-01-01')"),
]);
const migrate=readFileSync(`${root}/worker/migrations/0010_expand_visit_questions.sql`,'utf8').replace(/--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
await db.batch(migrate.map(s=>db.prepare(s)));
const shadeMigration=readFileSync(`${root}/worker/migrations/0011_playground_shade.sql`,'utf8').replace(/--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
await db.batch(shadeMigration.map(s=>db.prepare(s)));
assert.equal((await db.prepare("SELECT answer FROM visit_answers WHERE submission_id='legacy-answer'").first()).answer,'no');
await db.batch([
 db.prepare("INSERT INTO submissions(id,type,park_id,payload,status,submitted_at) VALUES('new-answer','correction','park','{}','pending','2026-01-02')"),
 db.prepare("INSERT INTO visit_answers VALUES('new-answer','visit-member','park','parking','yes','2026-01','2026-01-02')"),
]);
await db.prepare("DELETE FROM submissions WHERE id='legacy-answer'").run();
assert.equal(await db.prepare("SELECT answer FROM visit_answers WHERE submission_id='legacy-answer'").first(),null);
assert.equal((await db.prepare("SELECT answer FROM visit_answers WHERE submission_id='new-answer'").first()).answer,'yes');
await db.prepare("DELETE FROM members WHERE id='visit-member'").run();
assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM visit_answers').first()).n,0);
const origin='https://local.example';
const req=async(path,method='GET',data)=>{const res=await mf.dispatchFetch(origin+path,{method,...(data?{body:JSON.stringify(data),headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.11'}}:{})});return [res.status,await res.json()];};
const parkId='king-abdullah-malaz';
const ov='/api/public/overlay';
const submit=await req('/api/submissions','POST',{type:'review',parkId,rating:4,text:'Ordinary locally generated review.'}); assert.equal(submit[0],202);
const uri='/api/admin/submissions/'+submit[1].id+'/decision';
const [p1,p2]=await Promise.all([req(uri,'POST',{decision:'approve'}),req(uri,'POST',{decision:'approve'})]);
assert.equal([p1,p2].filter(p=>p[1].ok).length,1);
const log=await req('/api/admin/history');assert.equal(log[1].entries.length,1);
assert.equal((await req(ov))[1].visitorRatings[parkId].count,1);
const seq=log[1].entries[0].seq;const [q1,q2]=await Promise.all([req('/api/admin/rollback','POST',{seq}),req('/api/admin/rollback','POST',{seq})]);
assert.equal([q1,q2].filter(p=>p[1].ok).length,1);
assert.equal((await req('/api/admin/history'))[1].entries.length,2);
assert.equal((await req(ov))[1].visitorRatings[parkId],undefined);
const version=(await req(ov))[1].version;
const [e1,e2]=await Promise.all(['7 ريال','10 ريال'].map(feeText=>req('/api/admin/parks/'+parkId,'PUT',{fields:{feeText},version})));
assert.equal([e1,e2].filter(e=>e[1].ok).length,1); assert.equal([e1,e2].filter(e=>e[1].error==='stale_change').length,1);
// Use the migrated D1 through the actual visit routes, including its transactional batch.
const visitNow=Date.now(),day=new Date(visitNow+10800000).toISOString().slice(0,10),token='v'.repeat(43);
const visitTime=new Date(visitNow).toISOString();
await db.batch([
 db.prepare("INSERT INTO members(id,alias,created_at) VALUES('daily-visit','Daily tester',?)").bind(visitNow),
 db.prepare("INSERT INTO member_sessions VALUES(?,'daily-visit',?,?)").bind(await digest(token),visitNow,visitNow+3600000),
 db.prepare("INSERT INTO submissions(id,type,park_id,payload,status,submitted_at) VALUES('monthly-visit','correction',?,'{}','pending',?)").bind(parkId,visitTime),
 db.prepare("INSERT INTO visit_answers VALUES('monthly-visit','daily-visit',?,'fenced','yes',?,?)").bind(parkId,day.slice(0,7),visitTime)
]);
const visitCall=async(answers)=>{
 const headers={Cookie:'__Host-rp_session='+token,Origin:'https://site.example','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.82'};
 const res=await mf.dispatchFetch(origin+(answers?'/api/member/visit-answers':'/api/member/visit-questions?parkId='+parkId),answers?{method:'POST',headers,body:JSON.stringify({parkId,answers})}:{headers});
 return [res.status,await res.json()];
};
assert.deepEqual((await visitCall())[1].answered,['fenced']);
assert.deepEqual(await visitCall({fenced:'no'}),[200,{ok:true,saved:0,alreadyAnswered:['fenced']}]);
const parallel=await Promise.all([visitCall({parking:'yes'}),visitCall({parking:'no'})]);
assert.equal(parallel.filter(([status])=>status===202).length,1);
assert.ok(parallel.every(([status])=>[200,202,409].includes(status)));
assert.deepEqual((await db.prepare("SELECT period FROM visit_answers WHERE member_id='daily-visit' ORDER BY period").all()).results.map(r=>r.period),[day.slice(0,7),day]);
console.log('Local Workers + D1: concurrent approval, rollback, edits, audit/public state, and legacy + concurrent daily visit deduplication passed.');
} finally {await mf.dispose();}
