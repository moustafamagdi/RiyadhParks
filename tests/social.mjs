import assert from 'node:assert/strict';
import {makeInstance,call} from './harness.mjs';
import {digest} from '../worker/members.js';
import {recommend,distance} from '../worker/social.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',SITE_ORIGIN:'http://test.local'});
const now=Date.now(),users={};for(const [i,id]of ['one','two','three','stranger'].entries()){const token=String(i).repeat(43);users[id]={Cookie:'__Host-rp_session='+token};db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run(id,id,now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(token),id,now,now+86400000);}
const request=(who,path='',body,method)=>call(app,env,'/api/member/social'+path,{headers:users[who],...(body===undefined?{}:{body}),method:method||(body?'POST':'GET')});
const prefs=(lat=24.7,required=[],preferred=[])=>({lat,lng:46.7,required,preferred});
const canopyParks=['full','partial','present','none',null].map(shade=>({id:String(shade),lat:24.7,lng:46.7,shade,surface:'rubber'}));
assert.deepEqual(recommend(canopyParks,[{preferences:prefs(24.7,['shaded'])},{preferences:prefs(24.7,['rubber'])}]).parks.map(p=>p.id),['full','partial','present']);
assert.equal((await call(app,env,'/api/member/social')).status,401);
assert.equal((await call(app,env,'/api/member/social/friend-link',{method:'POST',body:{},headers:{...users.one,Origin:'https://evil.invalid'}})).status,403);
async function befriend(a,b){const link=await request(a,'/friend-link',{}),code=new URL(link.data.url).hash.slice(8);assert.match(code,/^[a-f0-9]{24}$/);assert.equal((await request(b,'/friend-preview',{code})).data.alias,a);assert.equal((await request(b,'/friend-accept',{code})).status,200);return code;}
assert.equal((await request('stranger','/profile',{alias:'Friend Scout'})).status,200);assert.equal(db.prepare('SELECT leaderboard_visible FROM members WHERE id=?').get('stranger').leaderboard_visible,0);assert.equal((await request('stranger','/profile',{alias:'email@example.com'})).status,400);
const used=await befriend('one','two');assert.equal((await request('stranger','/friend-accept',{code:used})).status,400);await befriend('one','three');
assert.equal((await request('two')).data.friends[0].id,'one');
const expired='e'.repeat(24);db.prepare('INSERT INTO social_friend_invites VALUES(?,?,?)').run(expired,'one',now-1);assert.equal((await request('stranger','/friend-preview',{code:expired})).status,400);
const self=(await request('one','/friend-link',{})).data.url.split('#friend=')[1];assert.equal((await request('one','/friend-accept',{code:self})).status,400);
const created=await request('one','/trips',{title:'Park outing'});assert.equal(created.status,201);const path='/trips/'+created.data.id;
assert.equal((await request('stranger',path)).status,404);
assert.equal((await request('one',path+'/invite',{memberId:'stranger'})).status,403);
await request('one',path+'/invite',{memberId:'two'});await request('one',path+'/invite',{memberId:'three'});
const pending=(await request('two',path)).data.trip;assert.equal(pending.status,'pending');assert.equal(pending.preferences,undefined);assert.equal(pending.participants,undefined);
assert.equal((await request('two',path+'/preferences',{preferences:prefs()})).status,403);
await request('two',path+'/join',{});await request('three',path+'/join',{});
assert.equal((await request('two',path+'/invite',{memberId:'one'})).status,403);
assert.equal((await request('two',path+'/preferences',{preferences:prefs(0)})).status,400);
assert.equal((await request('two',path+'/preferences',{preferences:{...prefs(),required:['email']}})).status,400);
await request('one',path+'/preferences',{preferences:prefs(24.65,['free'],['kids'])});await request('two',path+'/preferences',{preferences:prefs(24.75,['walking'])});
assert.equal((await request('one',path)).data.trip.recommendations.ready,false);
await request('three',path+'/preferences',{preferences:prefs(24.7,[],['restrooms'])});
let trip=(await request('one',path)).data.trip;assert.equal(trip.recommendations.ready,true);assert.equal(trip.recommendations.parks.length,3);
assert.equal(trip.participants.length,3);assert.ok(trip.participants.every(p=>!Object.hasOwn(p,'preferences')&&!Object.hasOwn(p,'lat')&&!Object.hasOwn(p,'lng')));assert.equal(trip.preferences.lat,24.65);
const park=trip.recommendations.parks[0];assert.equal(park.distances.length,3);assert.ok(park.maxKm<=trip.recommendations.parks[1].maxKm);assert.equal(park.distances[0].lat,undefined);
assert.equal((await request('stranger',path+'/vote',{parkId:park.id})).status,404);
assert.equal((await request('two',path+'/vote',{parkId:'not-a-park'})).status,400);
await request('two',path+'/vote',{parkId:park.id});assert.equal((await request('two',path+'/finalize',{parkId:park.id})).status,403);await request('one',path+'/finalize',{parkId:park.id});assert.equal((await request('one',path)).data.trip.finalPark,park.id);
await request('three',path+'/preferences',{preferences:prefs(24.69,['sand','rubber'])});trip=(await request('two',path)).data.trip;assert.equal(trip.finalPark,null);assert.ok(trip.participants.every(p=>p.vote===null));assert.equal(trip.recommendations.parks.length,0);assert.ok(trip.recommendations.alternatives.every(p=>p.missing.length>0));assert.equal((await request('one',path+'/finalize',{parkId:park.id})).status,400);
await request('three',path+'/leave',{});assert.equal((await request('three',path)).status,404);assert.equal((await request('one',path)).data.trip.participants.length,2);
assert.equal((await request('one',path+'/leave',{})).status,403);
// Removing a friend cancels pending invitations, not accepted outings.
await request('one',path+'/invite',{memberId:'three'});await request('one','/friends/three',undefined,'DELETE');assert.equal((await request('three',path)).status,404);
// Recommendation fairness: minimize the furthest participant, not distance to only the organizer.
const cases=[{id:'a',name:'A',lat:24.6,lng:46.7,isFree:true,features:[]},{id:'b',name:'B',lat:24.7,lng:46.7,isFree:true,features:[]},{id:'c',name:'C',lat:24.8,lng:46.7,isFree:false,features:[]}];
const result=recommend(cases,[{preferences:prefs(24.6,['free'])},{preferences:prefs(24.8)}]);assert.equal(result.parks[0].id,'b');assert.ok(Math.abs(distance(cases[0],cases[1])-11.119)<.01);
// Same-revision simultaneous edits: one succeeds, one retries without partial writes.
const originalPrepare=env.DB.prepare.bind(env.DB);let arrivals=0,release;const barrier=new Promise(r=>release=r);
env.DB.prepare=query=>{const statement=originalPrepare(query);if(query.startsWith('SELECT * FROM social_trips')){const bind=statement.bind.bind(statement);statement.bind=(...args)=>{const bound=bind(...args),first=bound.first.bind(bound);bound.first=async()=>{const row=await first();if(++arrivals===2)release();await barrier;return row;};return bound;};}return statement;};
const changes=await Promise.all([request('one',path+'/preferences',{preferences:prefs(24.66)}),request('two',path+'/preferences',{preferences:prefs(24.77)})]);env.DB.prepare=originalPrepare;assert.equal(changes.filter(x=>x.status===200).length,1);assert.equal(changes.filter(x=>x.status===409).length,1);
assert.equal((await request('two',path,undefined,'DELETE')).status,403);
await request('one',path,undefined,'DELETE');assert.equal(db.prepare('SELECT COUNT(*) n FROM social_trip_members').get().n,0);
const own=await request('one','/trips',{title:'Private'});await call(app,env,'/api/member/account',{method:'DELETE',headers:users.one,body:{confirm:'DELETE'}});assert.equal(db.prepare('SELECT COUNT(*) n FROM social_trips WHERE id=?').get(own.data.id).n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM social_friends WHERE a=? OR b=?').get('one','one').n,0);
console.log('Social: mutual consent, expired invites, authenticated access, private locations, group preferences, fair matching, conflicts, votes/final choice, concurrent edits, removal/leave and account erasure passed.');
