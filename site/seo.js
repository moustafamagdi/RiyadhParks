/* Language links use separate, crawlable pages; theme is shared with the map. */
(() => {
  let theme;try{theme=localStorage.getItem('rp-theme');}catch{}
  if(!['light','dark'].includes(theme))theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  const apply=()=>{document.documentElement.dataset.theme=theme;const b=document.getElementById('seoTheme');if(b){b.textContent=document.documentElement.lang==='en'?(theme==='dark'?'☀ Light mode':'☾ Dark mode'):(theme==='dark'?'☀ الوضع الفاتح':'☾ الوضع الداكن');b.setAttribute('aria-pressed',String(theme==='dark'));}};
  apply();document.getElementById('seoTheme')?.addEventListener('click',()=>{theme=theme==='dark'?'light':'dark';try{localStorage.setItem('rp-theme',theme);}catch{}apply();});
})();

/* Keep crawlable details in sync with the same approved overlay used by Explore. */
(async()=>{
 const park=window.RP_PAGE_PARK;if(!park||!window.RP_API_BASE)return;
 const en=document.documentElement.lang==='en',status=document.getElementById('rpDetailFreshness');
 try{
  const r=await fetch(window.RP_API_BASE+'/api/public/overlay',{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json();if(!data.ok)throw Error();
  Object.assign(park,data.overrides?.[park.id]||{});
  const value=k=>String(en?(park[k+'En']||window.RPUI?.english?.(park[k])||park[k]||''):park[k]||'');
  for(const k of ['name','description']){const e=document.querySelector('[data-park-field="'+k+'"]');if(e)e.textContent=value(k);}
  const facts=[value('district'),value('region'),value('feeText'),park.hours24?(en?'Listed as open 24 hours; confirm before visiting':'مسجلة كمفتوحة 24 ساعة؛ تحقق قبل الزيارة'):value('hoursText')];
  facts.forEach((v,i)=>{const e=document.querySelector('[data-park-fact="'+i+'"]');if(e)e.textContent=v;});
  const features={walking:['مسارات مشي','Walking paths'],kids:['ألعاب أطفال','Playground'],cycling:['مسار دراجات','Cycling path'],sports:['ملاعب رياضية','Sports courts'],water:['بحيرة أو نوافير','Lake or fountains'],restrooms:['دورات مياه','Restrooms'],parking:['مواقف سيارات','Parking'],food:['مقاهٍ أو أكشاك','Cafés or kiosks'],accessible:['مهيأة لذوي الإعاقة','Accessible'],...window.RPFacilityFacts.labels};
  const list=document.getElementById('rpDetailFeatures');if(list){list.replaceChildren();
   const {amenities,fence,surface,shade}=window.RPFacilityFacts.read(park);
   for(const key of [...amenities,fence,surface,shade]){if(!Object.hasOwn(features,key))continue;const li=document.createElement('li');li.textContent=features[key][en?1:0];list.append(li);}}
  const dir=document.querySelector('.actions .primary');if(dir)dir.href='https://www.google.com/maps/dir/?api=1&destination='+Number(park.lat)+','+Number(park.lng);
  if(status)status.textContent=en?'Latest approved information loaded.':'تم تحميل أحدث المعلومات المعتمدة.';
 }catch{if(status)status.textContent=en?'Showing the saved directory version; updates are currently unavailable.':'تُعرض نسخة الدليل المحفوظة؛ تعذر جلب التحديثات حاليًا.';}
})();
