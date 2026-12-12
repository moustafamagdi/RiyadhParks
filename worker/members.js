import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {verifyGoogleToken} from './google.js';

const SESSION='__Host-rp_session',CHALLENGE='__Host-rp_webauthn',DAY=86400000;
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const encode=bytes=>btoa(String.fromCharCode(...bytes));
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
const cookie=(name,value,seconds)=>`${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
const readCookie=(r,name)=>(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
const reply=(data,status=200,cookies=[])=>{const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff'});for(const c of cookies)h.append('Set-Cookie',c);return new Response(JSON.stringify(data),{status,headers:h});};
const fail=(error,status=400)=>reply({ok:false,error},status);
const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);

export async function currentMember(request,env) {
  if(env.MEMBERS_ENABLED!=='true')return null;
  const token=readCookie(request,SESSION);if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  return env.DB.prepare('SELECT m.id,m.alias,m.created_at,s.created_at AS authenticated_at FROM member_sessions s JOIN members m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>?').bind(await digest(token),Date.now()).first();
}

async function limited(request,env,hashIp,bucket,max,span) {
  const now=Date.now(),key='member:'+bucket+':'+Math.floor(now/span);
  const result=await env.DB.prepare('INSERT INTO rate_limits(ip_hash,bucket,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(ip_hash,bucket) DO UPDATE SET count=count+1 RETURNING count').bind(await hashIp(request,env),key,now+span).first();
  return result.count<=max;
}
async function bodyOf(request){if(Number(request.headers.get('Content-Length')||0)>24576)return null;const text=await request.text();if(text.length>24576)return null;try{const v=JSON.parse(text);return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{return null;}}
async function challenge(env,kind,options,payload) {
  const token=random();await env.DB.prepare('INSERT INTO member_challenges(token_hash,kind,challenge,payload,expires_at) VALUES(?,?,?,?,?)').bind(await digest(token),kind,options.challenge,JSON.stringify(payload),Date.now()+300000).run();
  return reply({ok:true,options},200,[cookie(CHALLENGE,token,300)]);
}
async function consumeChallenge(request,env,kind) {
  const token=readCookie(request,CHALLENGE);if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  return env.DB.prepare('DELETE FROM member_challenges WHERE token_hash=? AND kind=? AND expires_at>? RETURNING *').bind(await digest(token),kind,Date.now()).first();
}
const guard=(env,query,args)=>env.DB.prepare(`INSERT INTO member_guard(ok) SELECT CASE WHEN (${query}) THEN 1 ELSE 0 END`).bind(...args);
async function newSession(env,id) {
  const token=random(),now=Date.now();return {token,statement:env.DB.prepare('INSERT INTO member_sessions(token_hash,member_id,created_at,expires_at) VALUES(?,?,?,?)').bind(await digest(token),id,now,now+30*DAY)};
}
async function profile(env,member) {
  const [totals,history]=await env.DB.batch([
    env.DB.prepare("SELECT COALESCE(SUM(points),0) AS points,COUNT(*) AS accepted,SUM(kind='correction') AS corrections,SUM(kind='new_park') AS parks,SUM(kind='review') AS reviews FROM member_rewards WHERE member_id=? AND active=1").bind(member.id),
    env.DB.prepare('SELECT s.id,s.type,s.park_id AS parkId,s.status,s.submitted_at AS submittedAt,COALESCE(r.points*r.active,0) AS points,CASE WHEN r.active=0 THEN 1 ELSE 0 END AS withdrawn FROM member_submissions a JOIN submissions s ON s.id=a.submission_id LEFT JOIN member_rewards r ON r.submission_id=s.id WHERE a.member_id=? ORDER BY s.submitted_at DESC LIMIT 30').bind(member.id),
  ]);
  const stats=totals.results[0],badges=[];
  if(stats.accepted>0)badges.push('first');if(stats.corrections>=5)badges.push('observer');if(stats.parks>=3)badges.push('mapper');if(stats.reviews>=5)badges.push('reviewer');
  const next=stats.points<50?50:stats.points<150?150:null,level=stats.points<50?'explorer':stats.points<150?'contributor':'expert';
  return {ok:true,member:{id:member.id,alias:member.alias},stats,badges,level,next,submissions:history.results};
}

export async function handleMemberRequest(request,env,{verifyVisitor,createSubmission,hashIp,verifyGoogle=verifyGoogleToken}) {
  if(env.MEMBERS_ENABLED!=='true')return fail('members_unavailable',503);
  const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'');
  const expectedOrigin=env.SITE_ORIGIN||url.origin,rpID=new URL(expectedOrigin).hostname;
  if(!['GET','HEAD'].includes(request.method)&&request.headers.get('Origin')!==expectedOrigin)return fail('forbidden',403);
  const member=await currentMember(request,env);
  const googleEnabled=env.GOOGLE_ENABLED==='true'&&/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID||'');
  if(path==='/api/member/me'&&request.method==='GET'){
    const google={enabled:googleEnabled,...(googleEnabled?{clientId:env.GOOGLE_CLIENT_ID,linked:!!(member&&await env.DB.prepare('SELECT subject FROM member_google_identities WHERE member_id=?').bind(member.id).first())}:{})};
    return reply({...member?await profile(env,member):{ok:true,member:null},google});
  }
  if(path.startsWith('/api/member/google/')&&request.method==='POST'){
    if(!googleEnabled)return fail('google_unavailable',503);
    if(!(await limited(request,env,hashIp,'google',30,3600000)))return fail('rate_limited',429);
    const body=await bodyOf(request);if(!body)return fail('invalid_request');
    const GOOGLE_FLOW='__Host-rp_google';
    if(path==='/api/member/google/options'){
      if(!['login','link'].includes(body.intent))return fail('invalid_request');
      if(body.intent==='login'&&member)return fail('already_signed_in',409);
      if(body.intent==='link'&&(!member||Date.now()-member.authenticated_at>600000))return fail('reauthenticate',401);
      const token=random(),nonce=random();
      await env.DB.prepare('INSERT INTO member_google_flows(token_hash,nonce_hash,member_id,session_hash,expires_at) VALUES(?,?,?,?,?)').bind(await digest(token),await digest(nonce),member?.id||null,member?await digest(readCookie(request,SESSION)):null,Date.now()+300000).run();
      return reply({ok:true,nonce},200,[cookie(GOOGLE_FLOW,token,300)]);
    }
    if(path!=='/api/member/google/verify')return fail('not_found',404);
    const token=readCookie(request,GOOGLE_FLOW);if(!/^[A-Za-z0-9_-]{43}$/.test(token)||typeof body.credential!=='string'||body.credential.length>16000)return fail('invalid_google',401);
    const flow=await env.DB.prepare('DELETE FROM member_google_flows WHERE token_hash=? AND expires_at>? RETURNING *').bind(await digest(token),Date.now()).first();if(!flow)return fail('challenge_expired',401);
    try{
      const subject=await verifyGoogle(body.credential,env.GOOGLE_CLIENT_ID,flow.nonce_hash,digest);
      const identity=await env.DB.prepare('SELECT member_id FROM member_google_identities WHERE subject=?').bind(subject).first();
      if(flow.member_id){
        if(!member||member.id!==flow.member_id||await digest(readCookie(request,SESSION))!==flow.session_hash||Date.now()-member.authenticated_at>600000)return fail('reauthenticate',401);
        if(identity&&identity.member_id!==member.id)return fail('google_already_linked',409);
        const existing=await env.DB.prepare('SELECT subject FROM member_google_identities WHERE member_id=?').bind(member.id).first();if(existing&&existing.subject!==subject)return fail('google_already_linked',409);
        await env.DB.batch([guard(env,'EXISTS(SELECT 1 FROM member_sessions WHERE token_hash=? AND member_id=? AND expires_at>?)',[flow.session_hash,member.id,Date.now()]),env.DB.prepare('INSERT OR IGNORE INTO member_google_identities(subject,member_id) VALUES(?,?)').bind(subject,member.id),guard(env,'EXISTS(SELECT 1 FROM member_google_identities WHERE subject=? AND member_id=?)',[subject,member.id]),env.DB.prepare('DELETE FROM member_guard')]);
        return reply({ok:true,linked:true},200,[cookie(GOOGLE_FLOW,'',0)]);
      }
      if(member)return fail('already_signed_in',409);
      if(identity){const session=await newSession(env,identity.member_id);await session.statement.run();return reply({ok:true},200,[cookie(SESSION,session.token,30*86400),cookie(GOOGLE_FLOW,'',0)]);}
      if(!(await limited(request,env,hashIp,'register',3,DAY)))return fail('rate_limited',429);
      const id=crypto.randomUUID(),recoveryCode='RP-'+random(),session=await newSession(env,id);
      await env.DB.batch([env.DB.prepare('INSERT INTO members(id,alias,recovery_hash,created_at) VALUES(?,?,?,?)').bind(id,'Explorer',await digest(recoveryCode),Date.now()),env.DB.prepare('INSERT INTO member_google_identities(subject,member_id) VALUES(?,?)').bind(subject,id),session.statement]);
      return reply({ok:true,recoveryCode},200,[cookie(SESSION,session.token,30*86400),cookie(GOOGLE_FLOW,'',0)]);
    }catch{return fail('invalid_google',401);}
  }
  if(path==='/api/member/logout'&&request.method==='POST') {
    await env.DB.prepare('DELETE FROM member_sessions WHERE token_hash=?').bind(await digest(readCookie(request,SESSION))).run();return reply({ok:true},200,[cookie(SESSION,'',0)]);
  }
  if(path==='/api/member/submissions'&&request.method==='POST') {
    if(!['facts','complete'].includes(env.COMMUNITY_MODE))return fail('not_found',404);
    if(env.SUBMISSIONS_ENABLED!=='true'||!/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+[.]html$/i.test(env.PRIVACY_NOTICE_URL||''))return fail('submissions_disabled',503);
    if(readCookie(request,SESSION)&&!member)return fail('login_required',401);
    const result=await createSubmission(request,env,verifyVisitor,member);
    return reply(result,result.ok?202:result.error==='rate_limited'?429:400);
  }
  if(path==='/api/member/account'&&request.method==='DELETE') {
    if(!member)return fail('login_required',401);
    if(Date.now()-member.authenticated_at>600000)return fail('reauthenticate',401);
    if((await bodyOf(request))?.confirm!=='DELETE')return fail('confirmation_required');
    await env.DB.batch([
      env.DB.prepare("DELETE FROM submissions WHERE id IN (SELECT submission_id FROM member_submissions WHERE member_id=?) AND status IN ('pending','rejected')").bind(member.id),
      env.DB.prepare('UPDATE admin_revision SET rev=rev+1 WHERE id=1 AND changes()>0'),
      env.DB.prepare('DELETE FROM members WHERE id=?').bind(member.id),
    ]);return reply({ok:true},200,[cookie(SESSION,'',0)]);
  }
  const match=path.match(/^\/api\/member\/(register|login|recover)\/(options|verify)$/);
  if(!match||request.method!=='POST')return fail('not_found',404);
  const [,kind,step]=match;
  if(!(await limited(request,env,hashIp,'auth',40,3600000)))return fail('rate_limited',429);
  const body=await bodyOf(request);if(!body)return fail('invalid_request');
  if(step==='options') {
    if(kind==='login')return challenge(env,kind,await generateAuthenticationOptions({rpID,userVerification:'required'}),{});
    if(member)return fail('already_signed_in',409);
    let id=crypto.randomUUID(),alias;
    if(kind==='register') {
      if(!(await verifyVisitor(body.challenge,env)))return fail('challenge_required');
      if(!(await limited(request,env,hashIp,'register',3,DAY)))return fail('rate_limited',429);
      alias=typeof body.alias==='string'?body.alias.trim():'';
      if(!/^[\p{L}\p{M}\d٠-٩ -]{3,30}$/u.test(alias)||/[\d٠-٩]{6,}/u.test(alias))return fail('invalid_alias');
    } else {
      if(!(await limited(request,env,hashIp,'recover',8,3600000)))return fail('rate_limited',429);
      if(typeof body.recoveryCode!=='string'||!/^RP-[A-Za-z0-9_-]{43}$/.test(body.recoveryCode))return fail('invalid_recovery',401);
      const row=await env.DB.prepare('SELECT id,alias FROM members WHERE recovery_hash=?').bind(await digest(body.recoveryCode)).first();if(!row)return fail('invalid_recovery',401);id=row.id;alias=row.alias;
    }
    const options=await generateRegistrationOptions({rpName:'Riyadh Parks',rpID,userID:new TextEncoder().encode(id),userName:alias,userDisplayName:alias,attestationType:'none',supportedAlgorithmIDs:[-7,-257],authenticatorSelection:{residentKey:'required',userVerification:'required'}});
    return challenge(env,kind,options,{id,alias,...(kind==='recover'?{recoveryHash:await digest(body.recoveryCode)}:{})});
  }
  const current=await consumeChallenge(request,env,kind);if(!current)return fail('challenge_expired',401);
  try {
    const response=body.response;if(!response||typeof response.id!=='string')return fail('invalid_credential');
    if(kind==='login') {
      const cred=await env.DB.prepare('SELECT * FROM member_credentials WHERE id=?').bind(response.id).first();if(!cred)return fail('invalid_credential',401);
      const check=await verifyAuthenticationResponse({response,expectedChallenge:current.challenge,expectedOrigin,expectedRPID:rpID,requireUserVerification:true,credential:{id:cred.id,publicKey:decode(cred.public_key),counter:cred.counter,transports:JSON.parse(cred.transports)}});
      if(!check.verified)return fail('invalid_credential',401);
      const session=await newSession(env,cred.member_id);
      await env.DB.batch([guard(env,'EXISTS(SELECT 1 FROM member_credentials WHERE id=? AND counter=?)',[cred.id,cred.counter]),env.DB.prepare('UPDATE member_credentials SET counter=? WHERE id=?').bind(check.authenticationInfo.newCounter,cred.id),session.statement,env.DB.prepare('DELETE FROM member_guard')]);
      return reply({ok:true},200,[cookie(SESSION,session.token,30*86400),cookie(CHALLENGE,'',0)]);
    }
    const check=await verifyRegistrationResponse({response,expectedChallenge:current.challenge,expectedOrigin,expectedRPID:rpID,requireUserVerification:true});if(!check.verified)return fail('invalid_credential',401);
    const {id,alias,recoveryHash}=JSON.parse(current.payload),credential=check.registrationInfo.credential;
    const recoveryCode='RP-'+random(),nextRecovery=await digest(recoveryCode),session=await newSession(env,id),statements=[];
    if(kind==='recover')statements.push(guard(env,'EXISTS(SELECT 1 FROM members WHERE id=? AND recovery_hash=?)',[id,recoveryHash]),env.DB.prepare('UPDATE members SET recovery_hash=? WHERE id=?').bind(nextRecovery,id),env.DB.prepare('DELETE FROM member_sessions WHERE member_id=?').bind(id),env.DB.prepare('DELETE FROM member_credentials WHERE member_id=?').bind(id),env.DB.prepare('DELETE FROM member_google_identities WHERE member_id=?').bind(id));
    else statements.push(env.DB.prepare('INSERT INTO members(id,alias,recovery_hash,created_at) VALUES(?,?,?,?)').bind(id,alias,nextRecovery,Date.now()));
    statements.push(env.DB.prepare('INSERT INTO member_credentials(id,member_id,public_key,counter,transports) VALUES(?,?,?,?,?)').bind(credential.id,id,encode(credential.publicKey),credential.counter,JSON.stringify(response.response?.transports||[])),session.statement,env.DB.prepare('DELETE FROM member_guard'));
    await env.DB.batch(statements);return reply({ok:true,recoveryCode},200,[cookie(SESSION,session.token,30*86400),cookie(CHALLENGE,'',0)]);
  } catch {return fail('invalid_credential',401);}
}

// Called inside the same admin transaction as approval. Anonymous legacy submissions never match.
export function rewardStatements(env,rec,payload,target) {
  if(env.MEMBERS_ENABLED!=='true')return [];
  const points=rec.type==='new_park'?30:rec.type==='correction'?15:(typeof payload.text==='string'&&payload.text.trim().length>=20?5:0);
  if(!points)return [];
  const actionKey=rec.type==='new_park'?`new:${Math.round(payload.park.lat*1000)}:${Math.round(payload.park.lng*1000)}`:`${rec.type}:${rec.park_id}`;
  return [env.DB.prepare(`INSERT OR IGNORE INTO member_rewards(submission_id,member_id,action_key,kind,target,points,day,active)
    SELECT ?,a.member_id,?,?,?,?,?,1 FROM member_submissions a WHERE a.submission_id=?
    AND COALESCE((SELECT SUM(points) FROM member_rewards WHERE member_id=a.member_id AND day=?),0)+?<=60`).bind(rec.id,actionKey,rec.type,target,points,day(),rec.id,day(),points)];
}
export const revokeRewards=(env,id)=>env.MEMBERS_ENABLED==='true'?[env.DB.prepare('UPDATE member_rewards SET active=0 WHERE submission_id=?').bind(id)]:[];
