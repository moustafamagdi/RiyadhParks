import assert from 'node:assert/strict';
import {makeInstance,call,adminHeaders} from './harness.mjs';
const {app,env:e,sqlite:db}=makeInstance();
const parkId='king-abdullah-malaz';let n=60;
const complete={...e,COMMUNITY_MODE:'complete'};
const editorOnly={...e,COMMUNITY_MODE:'false'};
const review=extra=>call(app,complete,'/api/submissions',{method:'POST',ip:`192.0.2.${n++}`,body:{type:'review',parkId,rating:4,...extra}});

// double decision must not overwrite state
const r=await review({});assert.equal(r.status,202);
assert.ok((await call(app,complete,`/api/admin/submissions/${r.data.id}/decision`,{method:'POST',headers:adminHeaders,body:{decision:'approve'}})).data.ok);
const again=await call(app,complete,`/api/admin/submissions/${r.data.id}/decision`,{method:'POST',headers:adminHeaders,body:{decision:'approve'}});
assert.equal(again.data.error,'already_decided');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM history WHERE ref_id=?').get(r.data.id).n,1);

// editor-only mode: intake and visitor review endpoints closed, editor still works, no visitor aggregates in overlay
for(const path of ['/api/submissions','/api/public/reviews/'+parkId]) assert.equal((await call(app,editorOnly,path)).status,404);
assert.equal((await call(app,editorOnly,'/api/submissions',{method:'POST',body:{type:'review',parkId,rating:5}})).status,404);
const ov=await call(app,editorOnly,'/api/public/overlay');
assert.deepEqual(ov.data.visitorRatings,{});
const edit=await call(app,editorOnly,'/api/admin/parks/'+parkId,{method:'PUT',headers:adminHeaders,body:{fields:{feeText:'15 ريال'}}});
assert.equal(edit.data.ok,true);

// complete mode: review type rejected when mode is facts
const facts={...e,COMMUNITY_MODE:'facts'};
assert.equal((await call(app,facts,'/api/submissions',{method:'POST',ip:'192.0.2.99',body:{type:'review',parkId,rating:5}})).data.error,'unsupported_type');
console.log('Isolation: double decision rejected with single audit event; editor-only mode closes intake and visitor reviews, keeps editor; facts mode rejects review type.');

// redaction of personal data accidentally approved into a park label
const person='خالد بن فهد العتيبي';
const add=await call(app,complete,'/api/admin/parks',{method:'POST',headers:adminHeaders,body:{park:{name:'حديقة '+person,district:'النرجس',region:'شمال الرياض',lat:24.82,lng:46.69}}});
assert.equal(add.data.ok,true);const addedId=add.data.park.id;
const fix=await call(app,complete,'/api/admin/parks/'+addedId,{method:'PUT',headers:adminHeaders,body:{fields:{name:'حديقة النرجس العامة'}}});
assert.equal(fix.data.ok,true);
// live value still containing the string must block redaction
// redaction while the live record still contains the string must fail closed
const other='سلمان الحربي';
const add2=await call(app,complete,'/api/admin/parks',{method:'POST',headers:adminHeaders,body:{park:{name:'حديقة '+other,district:'الياسمين',region:'شمال الرياض',lat:24.83,lng:46.70}}});
const dirty=await call(app,complete,'/api/admin/parks/'+add2.data.park.id+'/redact',{method:'POST',headers:adminHeaders,body:{field:'name',value:other}});
assert.equal(dirty.data.error,'still_present');
// unauthenticated redact denied
assert.equal((await call(app,complete,'/api/admin/parks/'+addedId+'/redact',{method:'POST',body:{field:'name',value:person}})).status,403);
const red=await call(app,complete,'/api/admin/parks/'+addedId+'/redact',{method:'POST',headers:adminHeaders,body:{field:'name',value:person}});
assert.equal(red.data.ok,true);assert.ok(red.data.redactedRows>=2);
const hist=await call(app,complete,'/api/admin/history?limit=100',{headers:adminHeaders});
assert.ok(!JSON.stringify(hist.data).includes(person),'history scrubbed');
const redactEntry=hist.data.entries.find(e=>e.kind==='redact');
assert.ok(redactEntry);assert.equal(redactEntry.before,null);assert.equal(redactEntry.after,null);
// redacted entries fail closed on rollback
const firstAdd=hist.data.entries.filter(e=>e.target===addedId&&e.kind==='park-add')[0];
const rb=await call(app,complete,'/api/admin/rollback',{method:'POST',headers:adminHeaders,body:{seq:firstAdd.seq}});
assert.equal(rb.data.error,'rollback_conflict');
// rollback of the redact event itself is not allowed
assert.equal((await call(app,complete,'/api/admin/rollback',{method:'POST',headers:adminHeaders,body:{seq:redactEntry.seq}})).data.error,'not_revertable');
// live park unaffected and clean
const live=await call(app,complete,'/api/public/overlay');
assert.equal(live.data.addedParks.find(p=>p.id===addedId).name,'حديقة النرجس العامة');
console.log('Redaction: exact string scrubbed from history after live correction, audit carries no content, redacted entries fail closed, live data unchanged.');
