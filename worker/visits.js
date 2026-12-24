import base from './visit-base.js';
const byId=new Map(base.map(p=>[p.id,p]));
export const VISIT_QUESTIONS=['surface','restrooms','fenced','kids','walking','parking','shade'];
const dayMs=86400000,riyadhOffsetMs=10800000;
function visitDay(now){
  // Riyadh is UTC+03:00 year-round. ISO day keys keep the existing UNIQUE constraint usable.
  const start=Math.floor((now+riyadhOffsetMs)/dayMs)*dayMs-riyadhOffsetMs;
  const day=new Date(start+riyadhOffsetMs).toISOString().slice(0,10);
  return {day,legacyMonth:day.slice(0,7),start:new Date(start).toISOString(),end:new Date(start+dayMs).toISOString()};
}
const answeredToday=async(env,memberId,parkId,{day,legacyMonth,start,end})=>(await env.DB.prepare(
  'SELECT DISTINCT question FROM visit_answers WHERE member_id=? AND park_id=? AND (period=? OR (period=? AND submitted_at>=? AND submitted_at<?))'
).bind(memberId,parkId,day,legacyMonth,start,end).all()).results.map(r=>r.question);
const validAnswer=(q,a)=>q==='shade'?['present','full','partial','none'].includes(a):q==='surface'?['sand','rubber'].includes(a):['yes','no'].includes(a);
export async function visitPark(env,id){
  const added=await env.DB.prepare('SELECT data FROM added_parks WHERE id=?').bind(id).first();
  let park=added?JSON.parse(added.data):byId.get(id);if(!park)return null;
  const {results}=await env.DB.prepare('SELECT field,value FROM overrides WHERE park_id=?').bind(id).all();
  return {...park,...Object.fromEntries(results.map(r=>[r.field,JSON.parse(r.value)])),_featuresKnown:!!(added&&Object.hasOwn(park,'features'))||results.some(r=>r.field==='features')};
}
export function visitFields(park,question,answer){
  if(question==='shade')return {shade:answer};
  const features=[...new Set(park.features||[])];const feature=question==='surface'?'rubber':question;
  const on=question==='surface'?answer==='rubber':answer==='yes';
  const fields={features:features.filter(f=>f!==feature)};if(on)fields.features.push(feature);
  if(question==='surface')fields.surface=answer;if(question==='fenced')fields.fenced=on;
  return fields;
}
export async function visitRequest(request,env,member,{reply,fail,bodyOf,limited,hashIp}){
  const url=new URL(request.url);
  if(url.pathname==='/api/member/visit-questions'&&request.method==='GET'){
    const id=url.searchParams.get('parkId');if(!/^[a-z0-9-]{1,100}$/.test(id||''))return fail('unknown_park',404);
    const park=await visitPark(env,id);if(!park)return fail('unknown_park',404);
    const priority=[];
    if(!park.shade||park.shade==='present')priority.push('shade');
    if(!park.surface&&!park.features?.includes('rubber'))priority.push('surface');
    const today=visitDay(Date.now()),answered=member?await answeredToday(env,member.id,id,today):[];
    return reply({ok:true,parkId:id,period:today.day,signedIn:!!member,questions:VISIT_QUESTIONS,priority,answered});
  }
  if(url.pathname!=='/api/member/visit-answers'||request.method!=='POST')return fail('not_found',404);
  if(!member)return fail('login_required',401);
  if(env.SUBMISSIONS_ENABLED!=='true'||!['facts','complete'].includes(env.COMMUNITY_MODE)||!/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+[.]html$/i.test(env.PRIVACY_NOTICE_URL||''))return fail('submissions_disabled',503);
  const body=await bodyOf(request);
  if(!body||Object.keys(body).some(k=>!['parkId','answers'].includes(k))||!body.answers||typeof body.answers!=='object'||Array.isArray(body.answers)||!/^[a-z0-9-]{1,100}$/.test(body.parkId||''))return fail('invalid_request');
  for(const [q,a]of Object.entries(body.answers))if(!VISIT_QUESTIONS.includes(q)||(a!=='unsure'&&!validAnswer(q,a)))return fail('invalid_request');
  const park=await visitPark(env,body.parkId);if(!park)return fail('unknown_park',404);
  const timestamp=Date.now(),today=visitDay(timestamp),old=await answeredToday(env,member.id,body.parkId,today);
  const answers=Object.entries(body.answers).filter(([q,a])=>validAnswer(q,a)&&!old.includes(q));
  if(!answers.length)return old.length?reply({ok:true,saved:0,alreadyAnswered:old}):fail('no_answers');
  if(!await limited(request,env,hashIp,'visits',10,3600000))return fail('rate_limited',429);
  const cutoff=new Date(timestamp-dayMs).toISOString();
  const recent=await env.DB.prepare('SELECT COUNT(*) AS n FROM visit_answers WHERE member_id=? AND submitted_at>=?').bind(member.id,cutoff).first();if(recent.n+answers.length>30)return fail('rate_limited',429);
  const now=new Date(timestamp).toISOString(),ids=[],statements=[env.DB.prepare("INSERT INTO visit_guard(ok) SELECT CASE WHEN (SELECT COUNT(*) FROM submissions WHERE status='pending')+?<=100 AND (SELECT COUNT(*) FROM visit_answers WHERE member_id=? AND submitted_at>=?)+?<=30 THEN 1 ELSE 0 END").bind(answers.length,member.id,cutoff,answers.length)];
  for(const [question,answer]of answers){
    const id='sub-'+crypto.randomUUID();ids.push(id);
    // Recheck legacy rows inside the batch. If another writer committed a monthly row
    // for today since the read, use its key so the UNIQUE constraint rolls back the batch.
    statements.push(env.DB.prepare("INSERT INTO submissions(id,type,park_id,payload,status,submitted_at) VALUES(?,'correction',?,?,'pending',?)").bind(id,body.parkId,JSON.stringify({fields:visitFields(park,question,answer),visitQuestion:question,visitAnswer:answer}),now),env.DB.prepare('INSERT INTO member_submissions(submission_id,member_id) VALUES(?,?)').bind(id,member.id),env.DB.prepare(`INSERT INTO visit_answers(submission_id,member_id,park_id,question,answer,period,submitted_at)
      VALUES(?,?,?,?,?,COALESCE((SELECT period FROM visit_answers WHERE member_id=? AND park_id=? AND question=? AND period=? AND submitted_at>=? AND submitted_at<?),?),?)`
    ).bind(id,member.id,body.parkId,question,answer,member.id,body.parkId,question,today.legacyMonth,today.start,today.end,today.day,now));
  }
  statements.push(env.DB.prepare('DELETE FROM visit_guard'));
  try{await env.DB.batch(statements);}catch(error){if(/UNIQUE constraint failed/i.test(String(error)))return fail('already_answered',409);if(String(error).includes('visit_queue_full'))return fail('queue_full',503);throw error;}
  return reply({ok:true,saved:ids.length,ids},202);
}
export async function visitSummary(env){
  const since=new Date(Date.now()-90*86400000).toISOString();
  const {results}=await env.DB.prepare(`WITH latest AS (
    SELECT v.*,s.status,ROW_NUMBER() OVER(PARTITION BY v.member_id,v.park_id,v.question ORDER BY v.submitted_at DESC,v.submission_id DESC) AS rn
    FROM visit_answers v JOIN submissions s ON s.id=v.submission_id WHERE s.status IN ('pending','approved') AND v.submitted_at>=? AND NOT EXISTS(SELECT 1 FROM history h WHERE h.kind='submission-approve' AND h.ref_id=v.submission_id AND h.reverted=1)
  ), selected AS (SELECT park_id,question,MAX(submitted_at) AS last_seen FROM latest WHERE rn=1 GROUP BY park_id,question ORDER BY last_seen DESC LIMIT 20)
  SELECT l.park_id AS parkId,l.question,l.answer,COUNT(*) AS count,SUM(l.status='pending') AS pending,SUM(l.status='approved') AS approved,MAX(l.submitted_at) AS latest
  FROM latest l JOIN selected g ON g.park_id=l.park_id AND g.question=l.question WHERE l.rn=1 GROUP BY l.park_id,l.question,l.answer ORDER BY latest DESC`).bind(since).all();
  const groups=new Map(),parks=new Map();
  for(const row of results){const key=row.parkId+':'+row.question;if(!groups.has(key)){if(groups.size>=20)continue;groups.set(key,{parkId:row.parkId,question:row.question,answers:[]});}groups.get(key).answers.push({answer:row.answer,count:row.count,pending:row.pending,approved:row.approved});}
  for(const group of groups.values()){
    if(!parks.has(group.parkId))parks.set(group.parkId,await visitPark(env,group.parkId));const p=parks.get(group.parkId);
    group.current=!p?null:group.question==='shade'?p.shade??null:group.question==='surface'?p.surface:group.question==='fenced'?(typeof p.fenced==='boolean'?(p.fenced?'yes':'no'):null):((p.features||[]).includes(group.question)?'yes':p._featuresKnown?'no':null);
    group.disputed=group.answers.length>1;
  }
  return {ok:true,since,groups:[...groups.values()]};
}
