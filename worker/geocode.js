// Explicit, occasional address searches only. No address text or results are persisted.
export async function addressSearch(request,env,member,{reply,fail,bodyOf,limited,hashIp},fetcher=fetch){
 if(request.method!=='POST')return fail('not_found',404);
 const body=await bodyOf(request),query=typeof body?.query==='string'?body.query.normalize('NFC').trim().replace(/\s+/gu,' '):'';
 const hasPhone=[...query.matchAll(/[0-9\u0660-\u0669][0-9\u0660-\u0669 +()-]{7,}[0-9\u0660-\u0669]/gu)].some(match=>match[0].replace(/[^0-9\u0660-\u0669]/gu,'').length>=9);
 if(!body||Object.keys(body).some(k=>!['query','language'].includes(k))||query.length<3||query.length>160||/[\u0000-\u001f@]|https?:\/\//iu.test(query)||hasPhone||!['ar','en'].includes(body.language))return fail('invalid_address');
 if(!(await limited(request,env,hashIp,'address',10,3600000)))return fail('rate_limited',429);
 const districtQuery=query.toLowerCase().replace(/[\s-]/gu,'').replace(/ة/g,'ه');
 if(['المعيزليه','حيالمعيزليه','المعيزله','حيالمعيزله','almuayzilah','almuayzilahriyadh'].includes(districtQuery))return reply({ok:true,results:[{label:body.language==='en'?'Al Muayzilah, Riyadh — approximate district point':'حي المعيزلية، الرياض — نقطة تقريبية للحي',lat:24.78512,lng:46.84497}],attribution:'© OpenStreetMap contributors · Photon'});
 const now=Date.now(),day=new Date(now+10800000).toISOString().slice(0,10);
 // Conservative application-wide demo-service limits, shared across Worker instances.
 const second=await env.DB.prepare("INSERT INTO rate_limits(ip_hash,bucket,count,expires_at) VALUES('address-global',?,1,?) ON CONFLICT(ip_hash,bucket) DO UPDATE SET count=count+1 RETURNING count").bind('second:'+Math.floor(now/1000),now+60000).first();
 if(second.count>1)return fail('address_busy',429);
 const daily=await env.DB.prepare("INSERT INTO rate_limits(ip_hash,bucket,count,expires_at) VALUES('address-global',?,1,?) ON CONFLICT(ip_hash,bucket) DO UPDATE SET count=count+1 RETURNING count").bind('day:'+day,now+2*86400000).first();
 if(daily.count>100)return fail('address_busy',429);
 const origin=env.PHOTON_ORIGIN||'https://photon.komoot.io';if(!/^https:\/\/[a-z0-9.-]+$/i.test(origin))return fail('address_unavailable',503);
 const url=new URL('/api/',origin);url.search=new URLSearchParams({q:query,limit:'5',bbox:'46.0,23.9,47.6,25.3',lat:'24.7',lon:'46.7',countrycode:'SA',...(body.language==='en'?{lang:'en'}:{})});
 try{
  const response=await fetcher(url.href,{headers:{Accept:'application/json','User-Agent':'RiyadhParks/1.0 (+https://riyadhparks.com/privacy.html)'},signal:AbortSignal.timeout(8000)});
  if(!response.ok||!response.body)return fail('address_unavailable',503);
  const reader=response.body.getReader(),chunks=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>131072){await reader.cancel();return fail('address_unavailable',503);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
  const json=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(json.features))return fail('address_unavailable',503);
  const seen=new Set(),results=[];
  for(const feature of json.features.slice(0,50)){
   const [lng,lat]=feature.geometry?.coordinates||[],p=feature.properties||{};
   if(feature.geometry?.type!=='Point'||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<23.9||lat>25.3||lng<46||lng>47.6||p.countrycode?.toUpperCase()!=='SA')continue;
   const label=[p.name,[p.housenumber,p.street].filter(v=>typeof v==='string').join(' '),p.district,p.city||p.county].filter(v=>typeof v==='string'&&v.trim());
   const name=[...new Set(label)].join('، ').slice(0,250);if(!name)continue;const key=lat.toFixed(5)+','+lng.toFixed(5);if(seen.has(key))continue;seen.add(key);results.push({label:name,lat,lng});if(results.length===5)break;
  }
  return reply({ok:true,results,attribution:'© OpenStreetMap contributors · Photon'});
 }catch{return fail('address_unavailable',503);}
}
