import assert from 'node:assert/strict';
import {makeInstance,call,req} from './harness.mjs';
import {digest} from '../worker/members.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',SITE_ORIGIN:'http://test.local'});
const users={},now=Date.now();for(const [i,id]of ['one','two','three','outsider'].entries()){const token=String(i+1).repeat(43);users[id]={Cookie:'__Host-rp_session='+token};db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run(id,id,now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(token),id,now,now+86400000);}
const request=(who,path='',body,method)=>call(app,env,'/api/member/social'+path,{headers:users[who],...(body===undefined?{}:{body}),method:method||(body?'POST':'GET')});
const notices=async who=>(await request(who,'/notifications')).data.notifications;
const link=async who=>(await request(who,'/friend-link',{})).data.url.split('#friend=')[1];
assert.equal((await call(app,env,'/api/member/social/updates')).status,401);
assert.equal((await call(app,env,'/api/member/social/notifications/read',{method:'POST',headers:{...users.one,Origin:'https://evil.invalid'},body:{ids:[]}})).status,403);
let code=await link('one');await request('two','/friend-request',{code});await request('two','/friend-request',{code});
let list=await notices('one');assert.equal(list.length,1);assert.equal(list[0].kind,'friend_request');assert.equal(list[0].actor,'two');assert.ok(list[0].requestId);assert.deepEqual(await notices('outsider'),[]);
assert.equal((await request('two','/friend-response',{requestId:list[0].requestId,accept:true})).status,400);
await request('one','/friend-response',{requestId:list[0].requestId,accept:true});assert.equal((await notices('two'))[0].kind,'friend_accepted');assert.equal((await request('one')).data.friends[0].id,'two');
code=await link('one');await request('three','/friend-preview',{code});await request('three','/friend-preview',{code});assert.equal((await notices('three')).filter(n=>n.kind==='friend_request').length,1);await request('three','/friend-accept',{code});assert.ok((await notices('one')).some(n=>n.kind==='friend_accepted'));
// Rejected requests cannot repeatedly regenerate unread notifications with the same code.
const rejectCode=await link('outsider');await request('two','/friend-request',{code:rejectCode});const rejected=(await notices('outsider'))[0];await request('outsider','/friend-response',{requestId:rejected.requestId,accept:false});await request('two','/friend-request',{code:rejectCode});assert.equal((await request('outsider','/updates')).data.unread,0);
const trip=(await request('one','/trips',{title:'Private outing'})).data.id,path='/trips/'+trip;
for(const who of ['two','three'])await request('one',path+'/invite',{memberId:who});
assert.ok((await notices('two')).some(n=>n.kind==='trip_invite'&&n.tripId===trip));assert.equal((await request('outsider','/updates?tripId='+trip)).data.trip,null);
await request('two',path+'/join',{});assert.ok((await notices('one')).some(n=>n.kind==='trip_joined'));assert.equal((await notices('three')).some(n=>n.kind==='trip_joined'),false);await request('three',path+'/join',{});
for(const [i,who]of ['one','two','three'].entries())await request(who,path+'/preferences',{preferences:{lat:24.65+i*.03,lng:46.7,required:['kids'],preferred:[]}});
const park=(await request('one',path)).data.trip.recommendations.parks[0].id;
await request('two',path+'/vote',{parkId:park});const voteCount=db.prepare("SELECT COUNT(*) n FROM social_notifications WHERE kind='trip_vote'").get().n;assert.equal(voteCount,2);await request('two',path+'/vote',{parkId:park});assert.equal(db.prepare("SELECT COUNT(*) n FROM social_notifications WHERE kind='trip_vote'").get().n,voteCount);
assert.equal((await notices('two')).some(n=>n.kind==='trip_vote'),false);assert.ok((await notices('one')).some(n=>n.kind==='trip_vote'));await request('one',path+'/finalize',{parkId:park});assert.ok((await notices('two')).some(n=>n.kind==='trip_finalized'));
list=await notices('one');const otherId=list.find(n=>!n.readAt).id;await request('two','/notifications/read',{ids:[otherId]});assert.equal(db.prepare('SELECT read_at FROM social_notifications WHERE id=?').get(otherId).read_at,null);
await request('one','/notifications/read',{ids:list.map(n=>n.id)});assert.equal((await request('one','/updates')).data.unread,0);
const update=(await request('one','/updates?tripId='+trip)).data;assert.equal(typeof update.version,'string');assert.equal(update.trip.status,'joined');assert.ok(!JSON.stringify(update).includes('preferences'));
const publicFields=new Set(['id','kind','tripId','requestId','createdAt','readAt','actor','title','requestStatus']);for(const n of await notices('two'))assert.ok(Object.keys(n).every(k=>publicFields.has(k)));
const response=await app.fetch(req('/api/member/social/notifications',{headers:users.one}),env,{});assert.match(response.headers.get('Cache-Control'),/no-store, private/);
await request('two',path+'/leave',{});assert.equal((await notices('two')).some(n=>n.tripId===trip),false);
await request('one',path,undefined,'DELETE');assert.equal(db.prepare('SELECT COUNT(*) n FROM social_notifications WHERE trip_id=?').get(trip).n,0);
// Expired notifications are neither counted nor returned, even before cron cleanup.
db.prepare("INSERT INTO social_notifications(recipient_id,kind,event_key,created_at) VALUES('one','friend_accepted','old',?)").run(now-31*86400000);assert.equal((await notices('one')).some(n=>n.createdAt<now-30*86400000),false);
await call(app,env,'/api/member/account',{method:'DELETE',headers:users.three,body:{confirm:'DELETE'}});assert.equal(db.prepare('SELECT COUNT(*) n FROM social_notifications WHERE recipient_id=?').get('three').n,0);
console.log('Notifications: direct and link friend requests, consent, deduplication, rejection, private inbox/read ownership, transactional invite/join/vote/final events, lightweight revision feed, retention and erasure passed.');
