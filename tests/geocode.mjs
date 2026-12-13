import assert from 'node:assert/strict';
import {makeInstance,call} from './harness.mjs';
import {digest} from '../worker/members.js';
const {app,env,sqlite:db}=makeInstance();Object.assign(env,{MEMBERS_ENABLED:'true',SITE_ORIGIN:'http://test.local'});
const token='g'.repeat(43),now=Date.now(),headers={Cookie:'__Host-rp_session='+token};db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').run('geo','Explorer',now);db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').run(await digest(token),'geo',now,now+86400000);
const payload={query:'شارع عام الرياض',language:'ar'},send=(body=payload,opts={})=>call(app,env,'/api/member/social/address-search',{method:'POST',headers,body,...opts});
const clearGate=()=>db.prepare("DELETE FROM rate_limits WHERE ip_hash='address-global'").run();
const original=globalThis.fetch;let calls=0,requestUrl,requestOptions,response;
globalThis.fetch=async(url,options)=>{calls++;requestUrl=new URL(url);requestOptions=options;return response();};
const feature=(lng,lat,extra={})=>({geometry:{type:'Point',coordinates:[lng,lat]},properties:{name:'المعيزلية',countrycode:'SA',...extra}});
try{
 assert.equal((await send(payload,{headers:{}})).status,401);assert.equal((await send(payload,{headers:{...headers,Origin:'https://evil.invalid'}})).status,403);
 for(const body of [{query:'ab',language:'ar'},{query:'x'.repeat(161),language:'en'},{query:'person@example.com',language:'ar'},{query:'0551234567',language:'ar'},{query:'055 123 4567',language:'ar'},{...payload,url:'http://localhost'},{...payload,language:'invalid'}])assert.equal((await send(body)).status,400);
 assert.equal(calls,0);const local=await send({query:'حي المعيزلية',language:'ar'});assert.equal(local.data.results[0].lng,46.84497);assert.equal(calls,0);
 response=()=>Response.json({features:[feature(46.84497,24.78512),feature(46.84497,24.78512),feature(10,10),feature(46.8,24.7,{countrycode:'DE'}),{geometry:{type:'Polygon',coordinates:[46.8,24.7]}}]});
 let out=await send();assert.equal(out.status,200);assert.equal(out.data.results.length,1);assert.equal(out.data.results[0].lat,24.78512);assert.match(out.data.attribution,/OpenStreetMap/);assert.equal(requestUrl.hostname,'photon.komoot.io');assert.equal(requestUrl.searchParams.get('bbox'),'46.0,23.9,47.6,25.3');assert.equal(requestUrl.searchParams.get('countrycode'),'SA');assert.equal(requestUrl.searchParams.get('q'),payload.query);assert.match(requestOptions.headers['User-Agent'],/RiyadhParks/);
 assert.equal((await send()).data.error,'address_busy');assert.equal(calls,1);
 clearGate();assert.equal((await send({query:'1234 شارع عام الرياض 12345',language:'ar'})).status,200,'Building and postcode numbers separated by a street name are valid addresses');
 clearGate();out=await send({...payload,language:'en'});assert.equal(out.status,200);assert.equal(requestUrl.searchParams.get('lang'),'en');
 clearGate();response=()=>Response.json({features:[]});assert.deepEqual((await send()).data.results,[]);
 clearGate();response=()=>new Response('Unavailable',{status:503});assert.equal((await send()).status,503);
 clearGate();response=()=>new Response('x'.repeat(140000));assert.equal((await send()).status,503);
 clearGate();response=()=>{throw Error('network');};assert.equal((await send()).data.error,'address_unavailable');
 clearGate();response=()=>Response.json({features:[]});db.prepare("INSERT INTO rate_limits VALUES('address-global',?,100,?)").run('day:'+new Date(now+10800000).toISOString().slice(0,10),now+86400000);assert.equal((await send()).data.error,'address_busy');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM social_trip_members').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM rate_limits WHERE bucket LIKE ?').get('%المعيزلية%').n,0,'Search text must not be stored in rate-limit keys');
 console.log('Address search: sign-in/CSRF, input/privacy validation, fixed provider/bounds, safe result filtering, throttling, no-result/failure handling and no persisted address queries passed.');
}finally{globalThis.fetch=original;}
