// Referral rewards are for new browser visitors, never for opening a share sheet.
import {digest} from './members.js';
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const visitorCookie='__Host-rp_ref_visitor';
export async function shareRequest(request,env,member,{reply,fail,bodyOf,limited,hashIp}){
 const path=new URL(request.url).pathname;
 if(path==='/api/member/share-link'&&request.method==='POST'){
  if(!member)return fail('login_required',401);
  await env.DB.prepare('INSERT OR IGNORE INTO member_share_links(member_id,code) VALUES(?,?)').bind(member.id,random().slice(0,12)).run();
  const link=await env.DB.prepare('SELECT code FROM member_share_links WHERE member_id=?').bind(member.id).first();
  return reply({ok:true,url:(env.SITE_ORIGIN||new URL(request.url).origin)+'/?r='+link.code});
 }
 if(path!=='/api/member/share-open'||request.method!=='POST')return fail('not_found',404);
 const body=await bodyOf(request);if(!body||Object.keys(body).some(k=>k!=='code')||!/^[A-Za-z0-9_-]{12}$/.test(body.code||''))return fail('invalid_request');
 if(!(await limited(request,env,hashIp,'referral',30,3600000)))return fail('rate_limited',429);
 const owner=await env.DB.prepare('SELECT member_id FROM member_share_links WHERE code=?').bind(body.code).first();
 if(!owner||owner.member_id===member?.id)return reply({ok:true});
 let token=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(visitorCookie+'='))?.slice(visitorCookie.length+1);
 if(!/^[A-Za-z0-9_-]{32}$/.test(token||''))token=random();
 const day=new Date(Date.now()+10800000).toISOString().slice(0,10),ip=await digest(day+':'+await hashIp(request,env));
 // One reward per browser, plus one per network each Riyadh day. Both unique
 // constraints and the combined daily cap are checked in a single SQL write.
 await env.DB.prepare(`INSERT OR IGNORE INTO member_share_visits(member_id,visitor_hash,ip_hash,day)
 SELECT ?,?,?,? WHERE
 COALESCE((SELECT SUM(points) FROM member_rewards WHERE member_id=? AND day=?),0)
 +COALESCE((SELECT SUM(points) FROM member_share_visits WHERE member_id=? AND day=?),0)+2<=60`).bind(owner.member_id,await digest(token),ip,day,owner.member_id,day,owner.member_id,day).run();
 return reply({ok:true},200,[`${visitorCookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000`]);
}
