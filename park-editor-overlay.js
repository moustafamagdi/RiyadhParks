/* Editor-only public build: GET curated park deltas, no visitor form or widget. */
(async function(){
 const origin="https://riyadhparks-cms-live.moustafa-magdi.workers.dev";
 try {
  const res=await fetch(origin+'/api/public/overlay',{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)});
  if(!res.ok)return;
  const overlay=await res.json(); if(!overlay.ok)return;
  const fields=['name','district','region','lat','lng','hours24','hoursText','isFree','feeText','familyFriendly','features','description','mapUrl','fenced','surface'];
  const select=data=>Object.fromEntries(fields.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]));
  for(const p of state.parks) {
   const delta=overlay.overrides[p.id];if(!delta)continue;
   Object.assign(p,select(delta)); if(delta.district)p.districtKey=delta.district;
  }
  for(const p of overlay.addedParks) {
   if(state.parks.some(x=>x.id===p.id))continue;
   state.parks.push({id:p.id,area:null,rating:null,reviews:null,nameEn:'',features:[],isFree:null,hours24:false,description:'',feeText:'رسوم الدخول غير مؤكدة',hoursText:'المواعيد غير مؤكدة',fenced:null,surface:null,...select(p)});
  }
  populateDistrictSelect();renderAll();
 } catch { /* Baseline map continues without the editor API. */ }
})();
