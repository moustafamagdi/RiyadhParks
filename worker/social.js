import {addressSearch} from './geocode.js';
import {notification,friendRequestStatements,notificationsRequest} from './notifications.js';
import base from './visit-base.js';
import parkFacts from '../site/park-facts.cjs';
const DAY=86400000,TTL=30*DAY;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
export const REQUIREMENTS=['walking','kids','cycling','sports','water','restrooms','parking','food','accessible','fenced','rubber','sand','shaded','free','hours24'];
export const distance=(a,b)=>{const rad=n=>n*Math.PI/180,dlat=rad(b.lat-a.lat),dlng=rad(b.lng-a.lng);const h=Math.sin(dlat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dlng/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));};
const has=(p,k)=>k==='shaded'?['present','full','partial'].includes(p.shade):k==='free'?p.isFree===true:k==='hours24'?parkFacts.hasVerified24Hours(p):k==='sand'?p.surface==='sand':k==='rubber'?(p.surface==='rubber'||(p.surface==null&&(p.features||[]).includes('rubber'))):k==='fenced'?(p.fenced===true||(p.fenced==null&&(p.features||[]).includes('fenced'))):(p.features||[]).includes(k);
export function recommend(parks,participants){
 if(participants.length<2||participants.some(p=>!p.preferences))return {ready:false,parks:[],alternatives:[]};
 const prefs=participants.map(p=>typeof p.preferences==='string'?JSON.parse(p.preferences):p.preferences),required=[...new Set(prefs.flatMap(p=>p.required))];
 const scores=parks.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)).map(p=>{
  const distances=prefs.map(x=>distance(x,p)),missing=required.filter(k=>!has(p,k)),preferred=prefs.reduce((n,x)=>n+x.preferred.filter(k=>has(p,k)).length,0);
  return {id:p.id,name:p.name,nameEn:p.nameEn||'',district:p.district||'',districtEn:p.districtEn||'',lat:p.lat,lng:p.lng,missing,preferred,maxKm:Math.max(...distances),totalKm:distances.reduce((a,b)=>a+b,0),distances};
 }).sort((a,b)=>a.missing.length-b.missing.length||a.maxKm-b.maxKm||a.totalKm-b.totalKm||b.preferred-a.preferred||a.id.localeCompare(b.id));
 const matches=scores.filter(p=>!p.missing.length).slice(0,3);
 return {ready:true,required,parks:matches,alternatives:matches.length?[]:scores.slice(0,3)};
}
async function catalogue(env){
 const [added,overrides]=await env.DB.batch([env.DB.prepare('SELECT id,data FROM added_parks'),env.DB.prepare('SELECT park_id,field,value FROM overrides')]);
 const parks=new Map(base.map(p=>[p.id,{...p}]));for(const r of added.results)parks.set(r.id,{...JSON.parse(r.data),id:r.id});
 const changes=new Map();for(const r of overrides.results){if(!changes.has(r.park_id))changes.set(r.park_id,{});changes.get(r.park_id)[r.field]=JSON.parse(r.value);}
 for(const [id,delta] of changes)if(parks.has(id))parkFacts.applyParkOverlay(parks.get(id),delta);
 return [...parks.values()];
}
const validPrefs=p=>p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>['lat','lng','required','preferred'].includes(k))&&Number.isFinite(p.lat)&&p.lat>=23.9&&p.lat<=25.3&&Number.isFinite(p.lng)&&p.lng>=46&&p.lng<=47.6&&['required','preferred'].every(k=>Array.isArray(p[k])&&p[k].length<=REQUIREMENTS.length&&new Set(p[k]).size===p[k].length&&p[k].every(x=>REQUIREMENTS.includes(x)))&&!p.required.some(k=>p.preferred.includes(k));
export async function socialRequest(request,env,member,helpers){
 const {reply,fail}=helpers;if(!member)return fail('login_required',401);
 try{return await handle(request,env,member,helpers);}catch(e){if(/social_stale|UNIQUE constraint failed/i.test(String(e)))return fail('social_stale',409);throw e;}
}
async function handle(request,env,member,{reply,fail,bodyOf,limited,hashIp}){
 const url=new URL(request.url),path=url.pathname.replace(/\/+$/,''),now=Date.now(),id=member.id;
 if(!['GET','POST','DELETE'].includes(request.method))return fail('not_found',404);
 if(request.method!=='GET'&&!(await limited(request,env,hashIp,'social',100,3600000)))return fail('rate_limited',429);
 if(path==='/api/member/social/updates'||path.startsWith('/api/member/social/notifications'))return await notificationsRequest(request,env,member,{reply,fail,bodyOf},now)||fail('not_found',404);
 if(path==='/api/member/social/address-search')return addressSearch(request,env,member,{reply,fail,bodyOf,limited,hashIp});
 const json=request.method==='POST'?await bodyOf(request):null;
 if(request.method==='POST'&&!json)return fail('invalid_request');
 const friendList=()=>env.DB.prepare('SELECT m.id,m.alias FROM social_friends f JOIN members m ON m.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE f.a=? OR f.b=? ORDER BY m.alias LIMIT 100').bind(id,id,id).all();
 if(path==='/api/member/social/profile'&&request.method==='POST'){
  const alias=typeof json.alias==='string'?json.alias.normalize('NFC').trim().replace(/\s+/gu,' '):'';
  if(Object.keys(json).some(k=>k!=='alias')||!/^[\p{L}\p{M}\p{N} -]{3,30}$/u.test(alias)||!/[\p{L}\p{N}]/u.test(alias)||alias.replace(/[^\p{N}]/gu,'').length>=6)return fail('invalid_alias');
  try{await env.DB.prepare('UPDATE members SET alias=? WHERE id=?').bind(alias,id).run();}catch(e){if(/UNIQUE constraint failed/i.test(String(e)))return fail('alias_taken',409);throw e;}
  return reply({ok:true});
 }
 if(path==='/api/member/social'&&request.method==='GET'){
  const [friends,trips]=await Promise.all([friendList(),env.DB.prepare('SELECT t.id,t.title,t.owner_id=? AS isOwner,t.final_park AS finalPark,tm.status,m.alias AS owner FROM social_trips t JOIN social_trip_members tm ON tm.trip_id=t.id JOIN members m ON m.id=t.owner_id WHERE tm.member_id=? AND t.updated_at>? ORDER BY t.updated_at DESC LIMIT 50').bind(id,id,now-TTL).all()]);
  return reply({ok:true,friends:friends.results,trips:trips.results});
 }
 if(path==='/api/member/social/friend-link'&&request.method==='POST'){
  if((await friendList()).results.length>=100)return fail('social_limit');
  const old=await env.DB.prepare('SELECT code FROM social_friend_invites WHERE owner_id=? AND expires_at>? ORDER BY expires_at DESC LIMIT 1').bind(id,now).first();
  const code=old?.code||random();if(!old)await env.DB.prepare('INSERT INTO social_friend_invites VALUES(?,?,?)').bind(code,id,now+7*DAY).run();
  return reply({ok:true,url:(env.SITE_ORIGIN||url.origin)+'/#friend='+code});
 }
 if(path==='/api/member/social/friend-request'&&request.method==='POST'){
  if(Object.keys(json).some(k=>k!=='code')||!/^[a-f0-9]{24}$/.test(json.code||''))return fail('invalid_request');
  const target=await env.DB.prepare('SELECT owner_id FROM social_friend_invites WHERE code=? AND expires_at>?').bind(json.code,now).first();
  if(!target||target.owner_id===id)return fail('social_invite');
  const [a,b]=[id,target.owner_id].sort();if(await env.DB.prepare('SELECT 1 FROM social_friends WHERE a=? AND b=?').bind(a,b).first())return reply({ok:true});
  await env.DB.batch(friendRequestStatements(env,{sender:id,recipient:target.owner_id,code:json.code,now}));return reply({ok:true},202);
 }
 if(path==='/api/member/social/friend-response'&&request.method==='POST'){
  if(Object.keys(json).some(k=>!['requestId','accept'].includes(k))||!/^[a-f0-9]{24}$/.test(json.requestId||'')||typeof json.accept!=='boolean')return fail('invalid_request');
  const pending=await env.DB.prepare("SELECT r.sender_id,r.invite_code FROM social_friend_requests r JOIN social_friend_invites i ON i.code=r.invite_code WHERE r.id=? AND r.recipient_id=? AND r.status='pending' AND i.expires_at>?").bind(json.requestId,id,now).first();
  if(!pending)return fail('social_invite');
  if(!json.accept){await env.DB.batch([env.DB.prepare("UPDATE social_friend_requests SET status='rejected' WHERE id=? AND recipient_id=?").bind(json.requestId,id),env.DB.prepare('UPDATE social_notifications SET read_at=? WHERE request_id=? AND recipient_id=?').bind(now,json.requestId,id)]);return reply({ok:true});}
  const [a,b]=[id,pending.sender_id].sort();
  await env.DB.batch([
   env.DB.prepare("INSERT INTO social_guard SELECT CASE WHEN EXISTS(SELECT 1 FROM social_friend_requests r JOIN social_friend_invites i ON i.code=r.invite_code WHERE r.id=? AND r.recipient_id=? AND r.status='pending' AND i.expires_at>?) AND (SELECT COUNT(*) FROM social_friends WHERE a=? OR b=?)<100 AND (SELECT COUNT(*) FROM social_friends WHERE a=? OR b=?)<100 THEN 1 ELSE 0 END").bind(json.requestId,id,now,id,id,pending.sender_id,pending.sender_id),
   env.DB.prepare('INSERT OR IGNORE INTO social_friends VALUES(?,?,?)').bind(a,b,now),
   notification(env,{recipient:pending.sender_id,actor:id,kind:'friend_accepted',key:'friend-accepted:'+pending.invite_code,now}),
   env.DB.prepare('DELETE FROM social_friend_invites WHERE code=?').bind(pending.invite_code),env.DB.prepare('DELETE FROM social_guard')]);
  return reply({ok:true});
 }
 if(['/api/member/social/friend-preview','/api/member/social/friend-accept','/api/member/social/friend-decline'].includes(path)&&request.method==='POST'){
  if(!/^[a-f0-9]{24}$/.test(json.code||''))return fail('invalid_request');
  const invite=await env.DB.prepare('SELECT i.owner_id,m.alias FROM social_friend_invites i JOIN members m ON m.id=i.owner_id WHERE i.code=? AND i.expires_at>?').bind(json.code,now).first();
  if(!invite||invite.owner_id===id)return fail('social_invite');
  if(path.endsWith('preview')){const [a,b]=[id,invite.owner_id].sort();if(!await env.DB.prepare('SELECT 1 FROM social_friends WHERE a=? AND b=?').bind(a,b).first())await env.DB.batch(friendRequestStatements(env,{sender:invite.owner_id,recipient:id,code:json.code,now}));return reply({ok:true,alias:invite.alias});}
  if(path.endsWith('decline')){await env.DB.batch([env.DB.prepare("UPDATE social_friend_requests SET status='rejected' WHERE invite_code=? AND recipient_id=?").bind(json.code,id),env.DB.prepare('UPDATE social_notifications SET read_at=? WHERE recipient_id=? AND request_id IN (SELECT id FROM social_friend_requests WHERE invite_code=?)').bind(now,id,json.code)]);return reply({ok:true});} // Only the creator may invalidate a shared invitation.
  const [a,b]=[id,invite.owner_id].sort();
  if((await friendList()).results.length>=100)return fail('social_limit');
  await env.DB.batch([
   env.DB.prepare('INSERT INTO social_guard SELECT CASE WHEN EXISTS(SELECT 1 FROM social_friend_invites WHERE code=? AND expires_at>?) AND (SELECT COUNT(*) FROM social_friends WHERE a=? OR b=?)<100 AND (SELECT COUNT(*) FROM social_friends WHERE a=? OR b=?)<100 THEN 1 ELSE 0 END').bind(json.code,now,invite.owner_id,invite.owner_id,id,id),
   env.DB.prepare('INSERT OR IGNORE INTO social_friends VALUES(?,?,?)').bind(a,b,now),
   notification(env,{recipient:invite.owner_id,actor:id,kind:'friend_accepted',key:'friend-accepted:'+json.code,now}),
   env.DB.prepare('DELETE FROM social_friend_invites WHERE code=?').bind(json.code),env.DB.prepare('DELETE FROM social_guard')]);
  return reply({ok:true});
 }
 const remove=path.match(/^\/api\/member\/social\/friends\/([a-zA-Z0-9_-]{1,100})$/);
 if(remove&&request.method==='DELETE'){
  const [a,b]=[id,remove[1]].sort();await env.DB.batch([env.DB.prepare('DELETE FROM social_friends WHERE a=? AND b=?').bind(a,b),env.DB.prepare("DELETE FROM social_trip_members WHERE status='pending' AND ((member_id=? AND trip_id IN (SELECT id FROM social_trips WHERE owner_id=?)) OR (member_id=? AND trip_id IN (SELECT id FROM social_trips WHERE owner_id=?)))").bind(id,remove[1],remove[1],id)]);return reply({ok:true});
 }
 if(path==='/api/member/social/trips'&&request.method==='POST'){
  if(typeof json.title!=='string'||!json.title.trim()||json.title.trim().length>60)return fail('invalid_request');
  const trip=random();await env.DB.batch([
   env.DB.prepare('INSERT INTO social_guard SELECT CASE WHEN (SELECT COUNT(*) FROM social_trips WHERE owner_id=? AND updated_at>?)<20 THEN 1 ELSE 0 END').bind(id,now-TTL),
   env.DB.prepare('INSERT INTO social_trips(id,owner_id,title,updated_at) VALUES(?,?,?,?)').bind(trip,id,json.title.trim(),now),
   env.DB.prepare("INSERT INTO social_trip_members(trip_id,member_id,status) VALUES(?,?,'joined')").bind(trip,id),env.DB.prepare('DELETE FROM social_guard')]);
  return reply({ok:true,id:trip},201);
 }
 const route=path.match(/^\/api\/member\/social\/trips\/([a-f0-9]{24})(?:\/(invite|join|decline|preferences|vote|finalize|leave))?$/);
 if(!route)return fail('not_found',404);
 const tripId=route[1],action=route[2];
 const trip=await env.DB.prepare('SELECT * FROM social_trips WHERE id=? AND updated_at>?').bind(tripId,now-TTL).first();if(!trip)return fail('not_found',404);
 const {results:participants}=await env.DB.prepare('SELECT tm.*,m.alias FROM social_trip_members tm JOIN members m ON m.id=tm.member_id WHERE trip_id=? ORDER BY tm.member_id').bind(tripId).all();
 const mine=participants.find(p=>p.member_id===id),owner=trip.owner_id===id;
 if(!mine)return fail('not_found',404);
 const joined=participants.filter(p=>p.status==='joined');
 const recommendNow=async()=>recommend(await catalogue(env),joined);
 if(!action&&request.method==='GET'){
  if(mine.status==='pending')return reply({ok:true,trip:{id:trip.id,title:trip.title,owner:participants.find(p=>p.member_id===trip.owner_id)?.alias,status:'pending'}});
  const recommendations=await recommendNow();
  const safe=p=>({id:p.id,name:p.name,nameEn:p.nameEn,district:p.district,districtEn:p.districtEn,lat:p.lat,lng:p.lng,missing:p.missing,preferred:p.preferred,maxKm:+p.maxKm.toFixed(1),totalKm:+p.totalKm.toFixed(1),distances:joined.map((m,i)=>({alias:m.alias,km:+p.distances[i].toFixed(1)}))});
  return reply({ok:true,trip:{id:trip.id,title:trip.title,isOwner:owner,status:'joined',rev:trip.rev,finalPark:trip.final_park,preferences:mine.preferences?JSON.parse(mine.preferences):null,participants:participants.map(p=>({id:p.member_id,alias:p.alias,status:p.status,ready:!!p.preferences,vote:p.vote,isMe:p.member_id===id})),recommendations:{...recommendations,parks:recommendations.parks.map(safe),alternatives:recommendations.alternatives.map(safe)}}});
 }
 const commit=async(statements,{reset=false,erase=false,kind=null,recipients=null}={})=>{
  await env.DB.batch([
   env.DB.prepare('INSERT INTO social_guard SELECT CASE WHEN EXISTS(SELECT 1 FROM social_trips WHERE id=? AND rev=? AND updated_at>?) AND EXISTS(SELECT 1 FROM social_trip_members WHERE trip_id=? AND member_id=? AND status=?) THEN 1 ELSE 0 END').bind(tripId,trip.rev,now-TTL,tripId,id,mine.status),
   ...statements,
   ...(['leave','decline'].includes(action)?[env.DB.prepare('DELETE FROM social_notifications WHERE trip_id=? AND recipient_id=?').bind(tripId,id)]:[]),
   ...(kind?(recipients||joined.map(p=>p.member_id)).filter(recipient=>recipient!==id).map(recipient=>notification(env,{recipient,actor:id,kind,trip:tripId,key:kind+':'+tripId+':'+trip.rev+':'+id,now})):[]),
   ...(erase?[]:[env.DB.prepare('UPDATE social_trips SET rev=rev+1,updated_at=?,final_park=CASE WHEN ? THEN NULL ELSE final_park END WHERE id=?').bind(now,reset?1:0,tripId)]),
   ...(reset?[env.DB.prepare('UPDATE social_trip_members SET vote=NULL WHERE trip_id=?').bind(tripId)]:[]),env.DB.prepare('DELETE FROM social_guard')]);return reply({ok:true});
 };
 if(!action&&request.method==='DELETE'&&owner)return commit([env.DB.prepare('DELETE FROM social_trips WHERE id=?').bind(tripId)],{erase:true});
 if(request.method!=='POST'||!action)return fail('social_forbidden',403);
 if(['join','decline'].includes(action)&&mine.status==='pending')return action==='join'?commit([env.DB.prepare("UPDATE social_trip_members SET status='joined' WHERE trip_id=? AND member_id=?").bind(tripId,id)],{reset:true,kind:'trip_joined'}):commit([env.DB.prepare('DELETE FROM social_trip_members WHERE trip_id=? AND member_id=?').bind(tripId,id)]);
 if(mine.status!=='joined')return fail('social_forbidden',403);
 if(action==='leave'&&!owner)return commit([env.DB.prepare('DELETE FROM social_trip_members WHERE trip_id=? AND member_id=?').bind(tripId,id)],{reset:true});
 if(action==='invite'&&owner){
  const target=json.memberId,[a,b]=[id,typeof target==='string'?target:''].sort();
  if(typeof target!=='string'||participants.some(p=>p.member_id===target)||participants.length>=8)return fail('social_limit');
  if(!await env.DB.prepare('SELECT 1 FROM social_friends WHERE a=? AND b=?').bind(a,b).first())return fail('social_forbidden',403);
  return commit([env.DB.prepare('INSERT INTO social_guard SELECT CASE WHEN EXISTS(SELECT 1 FROM social_friends WHERE a=? AND b=?) THEN 1 ELSE 0 END').bind(a,b),env.DB.prepare("INSERT INTO social_trip_members(trip_id,member_id,status) VALUES(?,?,'pending')").bind(tripId,target)],{reset:true,kind:'trip_invite',recipients:[target]});
 }
 if(action==='preferences'){
  if(!validPrefs(json.preferences))return fail('invalid_preferences');
  // Only this participant's own location may be written; locations never appear in group responses.
  const p=json.preferences,preferences={lat:+p.lat.toFixed(5),lng:+p.lng.toFixed(5),required:p.required,preferred:p.preferred};
  if(mine.preferences===JSON.stringify(preferences))return reply({ok:true});
  return commit([env.DB.prepare('UPDATE social_trip_members SET preferences=? WHERE trip_id=? AND member_id=?').bind(JSON.stringify(preferences),tripId,id)],{reset:true,kind:'trip_preferences'});
 }
 if(action==='vote'||action==='finalize'){
  if(action==='finalize'&&!owner)return fail('social_forbidden',403);
  if((action==='vote'&&mine.vote===json.parkId)||(action==='finalize'&&trip.final_park===json.parkId))return reply({ok:true});
  const rec=await recommendNow();if(!rec.parks.some(p=>p.id===json.parkId))return fail('social_no_match');
  return action==='vote'?commit([env.DB.prepare('UPDATE social_trip_members SET vote=? WHERE trip_id=? AND member_id=?').bind(json.parkId,tripId,id)],{kind:'trip_vote'}):commit([env.DB.prepare('UPDATE social_trips SET final_park=? WHERE id=?').bind(json.parkId,tripId)],{kind:'trip_finalized'});
 }
 return fail('social_forbidden',403);
}
