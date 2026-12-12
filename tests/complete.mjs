import assert from 'node:assert/strict';
import {makeInstance,call,adminHeaders} from './harness.mjs';
import {cleanup} from '../worker/worker.js';
const {app,env:e,sqlite:db}=makeInstance();const env={...e,COMMUNITY_MODE:'complete'};
const parkId='king-abdullah-malaz';let n=20;
const review=extra=>call(app,env,'/api/submissions',{method:'POST',ip:`192.0.2.${n++}`,body:{type:'review',parkId,rating:4,...extra}});
const browse=()=>call(app,env,'/api/public/reviews/'+parkId);
const decide=(id,decision)=>call(app,env,'/api/admin/submissions/'+id+'/decision',{method:'POST',headers:adminHeaders,body:{decision}});
assert.equal((await review({author:'Name'})).status,400);
assert.equal((await review({text:'اتصل على ٠٥٠١٢٣٤٥٦٧ عند الوصول'})).status,400);
assert.equal((await review({text:'اكتب هنا mail@example.test'})).status,400);
const star=await review({});const prose=await review({text:'الممشى مظلل صباحًا ومناسب للمشي.'});assert.equal(star.status,202);assert.equal(prose.status,202);
assert.deepEqual((await browse()).data.reviews,[]);
assert.ok((await decide(star.data.id,'approve')).data.ok);
assert.ok((await decide(prose.data.id,'approve')).data.ok);
let rows=(await browse()).data.reviews;assert.equal(rows.length,2);assert.ok(rows.every(x=>x.author==='زائر'));assert.ok(rows.some(r=>r.text===''));
assert.equal(db.prepare('SELECT payload FROM submissions WHERE id=?').get(prose.data.id).payload,'{}');
assert.equal(JSON.parse(db.prepare('SELECT after_json FROM history WHERE ref_id=?').get(prose.data.id).after_json).text,undefined);
assert.equal((await call(app,env,'/api/admin/reviews/erase',{method:'POST',body:{id:prose.data.id}})).status,403);
assert.ok((await call(app,env,'/api/admin/reviews/erase',{method:'POST',headers:adminHeaders,body:{id:prose.data.id}})).data.ok);
assert.equal((await browse()).data.reviews.length,1);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE id=?').get(prose.data.id).n,0);
assert.equal(db.prepare('SELECT after_json FROM history WHERE ref_id=?').get(prose.data.id).after_json,null);
const hist=db.prepare('SELECT seq FROM history WHERE ref_id=?').get(star.data.id);
assert.ok((await call(app,env,'/api/admin/rollback',{method:'POST',headers:adminHeaders,body:{seq:hist.seq}})).data.ok);
assert.deepEqual((await browse()).data.reviews,[]);
const old=await review({text:'نص تجريبي للاحتفاظ المحدود بالمراجعات'});assert.equal(old.status,202);
await cleanup({scheduledTime:Date.now()+31*86400000},env);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE id=?').get(old.data.id).n,0);
console.log('Complete mode: star/text private pending and then approved, personal contacts rejected, no duplicated text, unauthorized erasure fails, authorized erasure scrubs active data and audit, rollback and timed expiry pass.');

// Owner pin adjustments must be validated and committed with approval atomically.
const proposal=await call(app,env,'/api/submissions',{method:'POST',ip:'192.0.2.199',body:{type:'new_park',park:{name:'حديقة اختبار الموقع',district:'النرجس',region:'شمال الرياض',lat:24.82,lng:46.69}}});
assert.equal(proposal.status,202);
const route='/api/admin/submissions/'+proposal.data.id+'/decision';
for(const location of [{lat:30,lng:46.7},{lat:24.8},{lat:'24.8',lng:46.7},{lat:24.8,lng:46.7,name:'unallowed'}]) {
 const result=await call(app,env,route,{method:'POST',headers:adminHeaders,body:{decision:'approve',location}});assert.equal(result.data.error,'bad_location');
 assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(proposal.data.id).status,'pending');
}
assert.equal((await call(app,env,route,{method:'POST',body:{decision:'approve',location:{lat:24.81,lng:46.71}}})).status,403);
const approved=await call(app,env,route,{method:'POST',headers:adminHeaders,body:{decision:'approve',location:{lat:24.81,lng:46.71}}});assert.ok(approved.data.ok);
const stored=JSON.parse(db.prepare('SELECT data FROM added_parks WHERE id=?').get(approved.data.target).data);assert.equal(stored.lat,24.81);assert.equal(stored.lng,46.71);
console.log('Owner proposal pin: invalid/unauthorized adjustments rejected; valid location committed with approval.');
for(const nameEn of [42,'x'.repeat(121)])assert.equal((await call(app,env,'/api/admin/parks/'+parkId,{method:'PUT',headers:adminHeaders,body:{fields:{nameEn}}})).data.error,'bad_english_text');
assert.ok((await call(app,env,'/api/admin/parks/'+parkId,{method:'PUT',headers:adminHeaders,body:{fields:{nameEn:'King Abdullah Park',descriptionEn:'A public park in Riyadh.'}}})).data.ok);
assert.equal(JSON.parse(db.prepare("SELECT value FROM overrides WHERE park_id=? AND field='nameEn'").get(parkId).value),'King Abdullah Park');
