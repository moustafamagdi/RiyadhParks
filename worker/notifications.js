const TTL=30*86400000;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
export const notification=(env,{recipient,actor,kind,trip=null,request=null,key,now=Date.now()})=>env.DB.prepare('INSERT OR IGNORE INTO social_notifications(recipient_id,actor_id,kind,trip_id,request_id,event_key,created_at) VALUES(?,?,?,?,?,?,?)').bind(recipient,actor,kind,trip,request,key+':'+recipient,now);
export function friendRequestStatements(env,{sender,recipient,code,now}){
 return [env.DB.prepare('INSERT OR IGNORE INTO social_friend_requests(id,invite_code,sender_id,recipient_id,created_at) VALUES(?,?,?,?,?)').bind(random(),code,sender,recipient,now),
 env.DB.prepare(`INSERT OR IGNORE INTO social_notifications(recipient_id,actor_id,kind,request_id,event_key,created_at)
 SELECT recipient_id,sender_id,'friend_request',id,'friend-request:'||id,created_at FROM social_friend_requests
 WHERE invite_code=? AND sender_id=? AND recipient_id=? AND status='pending'`).bind(code,sender,recipient)];
}
export async function notificationsRequest(request,env,member,{reply,fail,bodyOf},now=Date.now()){
 const url=new URL(request.url),path=url.pathname,id=member.id;
 if(path==='/api/member/social/updates'&&request.method==='GET'){
  const trip=url.searchParams.get('tripId')||'';if(trip&&!/^[a-f0-9]{24}$/.test(trip))return fail('invalid_request');
  const [notices,state,selected]=await env.DB.batch([
   env.DB.prepare('SELECT COUNT(*) AS total,COALESCE(SUM(read_at IS NULL),0) AS unread,COALESCE(MAX(id),0) AS latest FROM social_notifications n WHERE recipient_id=? AND created_at>? AND (trip_id IS NULL OR EXISTS(SELECT 1 FROM social_trip_members tm WHERE tm.trip_id=n.trip_id AND tm.member_id=n.recipient_id))').bind(id,now-TTL),
   env.DB.prepare(`SELECT (SELECT COUNT(*)||':'||COALESCE(MAX(created_at),0) FROM social_friends WHERE a=? OR b=?) AS friends,
    COUNT(*)||':'||COALESCE(SUM(t.rev),0)||':'||COALESCE(SUM(t.updated_at),0)||':'||COALESCE(SUM(tm.status='joined'),0) AS trips
    FROM social_trips t JOIN social_trip_members tm ON tm.trip_id=t.id WHERE tm.member_id=? AND t.updated_at>?`).bind(id,id,id,now-TTL),
   env.DB.prepare('SELECT t.rev,tm.status FROM social_trips t JOIN social_trip_members tm ON tm.trip_id=t.id WHERE t.id=? AND tm.member_id=? AND t.updated_at>?').bind(trip,id,now-TTL)]);
  const n=notices.results[0],s=state.results[0];return reply({ok:true,...n,version:s.friends+':'+s.trips,trip:selected.results[0]||null});
 }
 if(path==='/api/member/social/notifications'&&request.method==='GET'){
  const {results}=await env.DB.prepare(`SELECT n.id,n.kind,n.trip_id AS tripId,n.request_id AS requestId,n.created_at AS createdAt,n.read_at AS readAt,m.alias AS actor,t.title,
   r.status AS requestStatus FROM social_notifications n LEFT JOIN members m ON m.id=n.actor_id
   LEFT JOIN social_trips t ON t.id=n.trip_id LEFT JOIN social_friend_requests r ON r.id=n.request_id
   WHERE n.recipient_id=? AND n.created_at>? AND (n.trip_id IS NULL OR EXISTS(SELECT 1 FROM social_trip_members tm WHERE tm.trip_id=n.trip_id AND tm.member_id=n.recipient_id)) ORDER BY (n.read_at IS NULL) DESC,n.id DESC LIMIT 50`).bind(id,now-TTL).all();
  return reply({ok:true,notifications:results});
 }
 if(path==='/api/member/social/notifications/read'&&request.method==='POST'){
  const body=await bodyOf(request);if(!body||Object.keys(body).some(k=>k!=='ids')||!Array.isArray(body.ids)||body.ids.length>50||!body.ids.every(n=>Number.isSafeInteger(n)&&n>0))return fail('invalid_request');
  if(body.ids.length)await env.DB.prepare('UPDATE social_notifications SET read_at=COALESCE(read_at,?) WHERE recipient_id=? AND id IN ('+body.ids.map(()=>'?').join(',')+')').bind(now,id,...body.ids).run();
  return reply({ok:true});
 }
 return null;
}
