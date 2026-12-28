import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {tool} from './ux-helpers.mjs';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [320,360,390])for(const lang of ['ar','en']){
  const context=await browser.newContext({viewport:{width,height:844}}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());
  await p.route('https://local.example.invalid/api/public/overlay',r=>r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({ok:true,overrides:{'amana-379':{hours24:true,hoursText:'24/7',hoursSource:'Synthetic public schedule',hoursVerifiedOn:'2026-01-01'}},addedParks:[]})}));
  await p.goto(origin+'/?lang='+lang);await p.locator('.rp-primary-nav').waitFor();await p.locator('#parksList article').first().waitFor();await p.waitForFunction(()=>window.RPParks?.get().find(p=>p.id==='amana-379')?.hoursSource);
  assert.equal(await p.locator('.rp-primary-nav > *').count(),4);
  const compact=await p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const header=box('header'),card=box('#parksList article'),dock=box('.rp-primary-nav');
    const locate=box('#locateBtn'),preset=box('#presetLocationSelect'),pin=box('#pickOnMapBtn');
    const quick=box('[data-quick-feature=kids]'),reset=box('#resetFiltersQuickBtn');
    return {header:header.height,cardTop:card.top,cardBottom:card.bottom,dock:dock.top,locationRow:Math.abs(locate.y-preset.y)<3&&Math.abs(locate.y-pin.y)<3,quickRow:Math.abs(quick.y-reset.y)<3,minTap:Math.min(locate.height,preset.height,pin.height,pin.width,quick.height,reset.height)};
  });
  console.log('Compact Explore:',width,lang,JSON.stringify(compact));
  assert.ok(compact.header<=135&&compact.cardTop<=325,'Explore should reach the first result without wasting screen space');
  assert.ok(compact.cardBottom<compact.dock,'The entire first card fits above the bottom navigation');
  assert.ok(compact.locationRow&&compact.quickRow&&compact.minTap>=44,'Location and quick filters share rows without shrinking touch targets');
  assert.equal(await p.locator('#locationStatusText').isVisible(),false);
  assert.equal(await p.locator('#parksList [data-rp-visit]').count(),0,'Visit questions belong in details, not every result');
  await p.locator('[data-mobile-view=map]').click();assert.equal(await p.locator('#searchInput').isVisible(),true);
  const search=p.locator('#searchInput'),clear=p.locator('#clearSearchBtn'),reset=p.locator('#resetFiltersQuickBtn'),kids=p.locator('[data-quick-feature=kids]'),filters=p.locator('#toggleFiltersBtn');
  assert.equal(await clear.isVisible(),false);
  assert.equal(await reset.isVisible(),true);assert.equal(await filters.getAttribute('aria-expanded'),'false');
  assert.equal(await reset.getAttribute('aria-label'),lang==='en'?'Reset filters':'إعادة ضبط الفلاتر');
  assert.equal(await reset.innerText(),lang==='en'?'Reset':'إعادة ضبط');
  await search.fill('المعيزلية');await kids.click();assert.equal(await kids.getAttribute('aria-pressed'),'true');
  assert.equal(await clear.isVisible(),true);
  assert.equal(await clear.getAttribute('aria-label'),lang==='en'?'Clear search':'مسح البحث');
  const clearBox=await clear.boundingBox();assert.ok(clearBox.width>=44&&clearBox.height>=44);
  await clear.press('Enter');assert.equal(await search.inputValue(),'');assert.equal(await clear.isVisible(),false);
  assert.equal(await search.evaluate(el=>document.activeElement===el),true);
  assert.equal(await kids.getAttribute('aria-pressed'),'true','Clearing only the query preserves filters');
  await search.fill('المعيزلية');await reset.click();
  assert.equal(await search.inputValue(),'المعيزلية');assert.equal(await clear.isVisible(),true);
  assert.equal(await kids.getAttribute('aria-pressed'),'false');assert.equal(await filters.getAttribute('aria-expanded'),'false');
  await kids.click();await filters.click();await p.locator('#resetFiltersBtn').click();
  assert.equal(await kids.getAttribute('aria-pressed'),'false');assert.equal(await search.inputValue(),'المعيزلية');await filters.click();
  await p.locator('[data-mobile-view=list]').click();await p.locator('#searchInput').fill('المعيزلية');await p.locator('#parksList article').first().waitFor();
  await p.locator('#toggleFiltersBtn').click();await p.locator('[data-entry=free]').click();await p.locator('#hours24Btn').click();await p.locator('#sortSelect').selectOption('area');await p.locator('#toggleFiltersBtn').click();
  const parkLink=p.locator('#parksList .park-detail-link').first();await parkLink.click();await p.locator('main h1').waitFor();assert.ok(await p.locator('header').evaluate(e=>e.getBoundingClientRect().height)<110);await p.goBack();await p.locator('#parksList article').first().waitFor();assert.equal(await p.locator('#searchInput').inputValue(),'المعيزلية');assert.equal(await p.locator('[data-entry=free]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#hours24Btn').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#sortSelect').inputValue(),'area');
  await p.locator('#rpFavorites').click();await p.getByRole('dialog').waitFor();assert.equal(await p.locator('.rp-app-dialog[open] #rpAccount').isVisible(),true);await p.locator('#rpAccount').click();await p.locator('.rp-app-dialog[open] #rpFavorites').click();await p.goBack();assert.equal(await p.locator('.rp-app-dialog:not(.rp-settings)[open]').count(),0,'Browser Back closes the current app screen');
  await tool(p,'themeToggle');assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  const navColor=await p.locator('#rpAccount').evaluate(e=>getComputedStyle(e).color);assert.equal(navColor,'rgb(199, 215, 231)');
  assert.equal(await clear.isVisible(),true);
  await search.press('Escape');assert.equal(await search.inputValue(),'');assert.equal(await clear.isVisible(),false);
  assert.equal(await p.locator('[data-entry=free]').getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  await context.close();
 }
 // Popularity is the default; locating switches all displayed results to distance.
 for(const lang of ['ar','en']){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());
  await p.addInitScript(()=>{
    if(!sessionStorage.getItem('rp-explore-v1'))sessionStorage.setItem('rp-explore-v1',JSON.stringify({sort:'nearest'}));
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail){
      if(window.testLocationAllowed)ok({coords:{latitude:24.76433,longitude:46.75814,accuracy:400}});
      else fail({code:1});
    }}});
  });
  await p.goto(origin+'/?lang='+lang);
  await p.waitForFunction(()=>window.RPParks&&document.documentElement.lang===new URL(location.href).searchParams.get('lang'));
  const sort=p.locator('#sortSelect'),first=p.locator('#parksList .park-detail-link').first();
  assert.equal(await sort.inputValue(),'popular','Old automatic nearest cannot restore without a location');
  assert.equal(await sort.locator('option[value=popular]').textContent(),lang==='en'?'Most popular (review count)':'الأشهر (عدد التقييمات)');
  assert.ok((await first.getAttribute('href')).endsWith('/parks/king-abdullah-malaz/'));
  await p.locator('#locateBtn').click();
  assert.equal(await sort.inputValue(),'popular','Denied location must not replace popularity ordering');
  await p.locator('#toggleFiltersBtn').click();
  await sort.selectOption('rating');
  await sort.selectOption('nearest');
  assert.equal(await sort.inputValue(),'rating','Unavailable distance sort preserves a manual choice');
  await p.locator('#toggleFiltersBtn').click();
  await p.evaluate(()=>{window.testLocationAllowed=true;});
  await p.locator('#locateBtn').click();
  assert.equal(await sort.inputValue(),'nearest');
  assert.ok((await first.getAttribute('href')).endsWith('/parks/amana-375/'),'The synthetic location is at Al Ghaf Park');
  await p.locator('#searchInput').fill('الغاف');
  assert.equal(await sort.inputValue(),'nearest','Filtering retains distance order');
  await p.locator('#clearSearchBtn').click();
  await p.reload();
  await p.waitForFunction(()=>!!window.RPParks);
  assert.equal(await sort.inputValue(),'popular','Automatic distance sort does not survive reloading without coordinates');
  await p.close();
 }
 // The compact map card can open the canonical detail page or toggle the existing device-local favorite.
 for(const [width,lang] of [[320,'ar'],[390,'en']]){
  const p=await browser.newPage({viewport:{width,height:780}});
  await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());
  await p.goto(origin+'/?park=amana-375&lang='+lang);
  const popup=p.locator('.leaflet-popup:not([hidden]) .leaflet-popup-content');
  const title=lang==='en'?'Al Ghaf Park':'حديقة الغاف';
  await popup.getByRole('heading',{name:title,exact:true}).waitFor();
  if(lang==='en')await tool(p,'themeToggle');
  const favorite=popup.locator('[data-rp-favorite=amana-375]'),details=popup.locator('.rp-popup-details');
  assert.equal(await details.innerText(),lang==='en'?'Park details':'تفاصيل الحديقة');
  assert.equal(await details.getAttribute('href'),(lang==='en'?'/en':'')+'/parks/amana-375/');
  assert.equal(await favorite.getAttribute('aria-pressed'),'false');
  // Popup redraws may detach the heart between separate waits and measurements.
  // Resolve the live node and sample its visible dimensions in the same frame.
  const box=await p.waitForFunction(selector=>{
   const heart=document.querySelector(selector);
   if(!heart||getComputedStyle(heart).visibility!=='visible')return false;
   const {width,height}=heart.getBoundingClientRect();
   return width>=44-1/1024&&height>=44-1/1024;
  },'.leaflet-popup:not([hidden]) .leaflet-popup-content [data-rp-favorite=amana-375]',{timeout:5000})
   .catch(error=>{throw new Error(`The ${lang} map favorite did not reach a visible 44 px touch target`,{cause:error});});
  await box.dispose();
  assert.equal(await popup.locator('.rp-popup-directions').isVisible(),true);
  assert.equal(await popup.locator('.rp-popup-correction').isVisible(),true);
  assert.equal(await popup.locator('.rp-popup-review').isVisible(),true);
  await favorite.click();assert.equal(await favorite.getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('rp-favorites-v1'))[0].id),'amana-375');
  await p.reload();
  await popup.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await favorite.getAttribute('aria-pressed'),'true','Opening a saved park again shows its existing heart');
  await details.click();
  await p.getByRole('heading',{name:title,exact:true,level:1}).waitFor();
  assert.ok(new URL(p.url()).pathname.endsWith('/parks/amana-375/'));
  const onDetail=p.locator('main [data-rp-favorite=amana-375]');
  assert.equal(await onDetail.getAttribute('aria-pressed'),'true');
  await onDetail.click();
  await p.goBack();
  await popup.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await favorite.getAttribute('aria-pressed'),'false','The heart stays in sync across the details page and the map');
  await p.close();
 }
 // Favorites uses a prominent navigation link and keeps removal as a separate action.
 for(const [width,lang] of [[320,'ar'],[390,'en']]){
  const p=await browser.newPage({viewport:{width,height:780}});
  await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());
  await p.addInitScript(()=>{
    if(localStorage.getItem('rp-favorites-v1')===null)localStorage.setItem('rp-favorites-v1',JSON.stringify([{id:'amana-375',name:'حديقة القدس 3',nameEn:'Al Quds 3',district:'حي قديم',districtEn:'Old district'},{id:'al-fairouz-awali',name:'حديقة الفيروز',nameEn:'Al Fairouz Park'},{id:'osm-test-park',name:'حديقة اختبار',nameEn:'Test OSM Park'}]));
  });
  await p.goto(origin+'/?lang='+lang);
  if(lang==='en')await tool(p,'themeToggle');
  const title=lang==='en'?'Al Ghaf Park':'حديقة الغاف';
  const mapText=lang==='en'?'Show on map':'عرض على الخريطة',removeText=lang==='en'?'Remove from favorites':'إزالة من المفضلة';
  await p.locator('#rpFavorites').click();
  const dialog=p.getByRole('dialog'),card=dialog.locator('.rp-app-favorite').filter({has:p.getByRole('heading',{name:title,exact:true})});
  assert.equal(await dialog.locator('.rp-app-favorite-map').count(),3);
  const original=await p.evaluate(()=>localStorage.getItem('rp-favorites-v1'));
  const district=lang==='en'?'Al Quds':'حي القدس';
  assert.equal(await card.locator('p').innerText().then(s=>s.includes(district)),true,'A legacy saved card uses the current catalog district');
  await dialog.getByRole('heading',{name:lang==='en'?'Test OSM Park':'حديقة اختبار',exact:true}).waitFor();

  assert.equal(await dialog.locator('.rp-app-favorite-detail').count(),2,'A saved OSM result without a published page is not a link');
  const canonical=(lang==='en'?'/en':'')+'/parks/amana-375/';
  const detail=card.getByRole('link',{name:title,exact:true});
  assert.equal(await detail.getAttribute('href'),canonical);
  await detail.click();
  await p.getByRole('heading',{name:title,exact:true,level:1}).waitFor();
  assert.equal(new URL(p.url()).pathname,canonical);
  await p.locator('#rpFavorites').click();
  const anotherCard=dialog.locator('.rp-app-favorite').filter({has:p.getByRole('heading',{name:lang==='en'?'Al Fairouz Park':'حديقة الفيروز',exact:true})});
  const anotherCanonical=(lang==='en'?'/en':'')+'/parks/al-fairouz-awali/';
  assert.equal(await anotherCard.locator('.rp-app-favorite-detail').getAttribute('href'),anotherCanonical,'Legacy favorites still navigate from a static detail page');
  await anotherCard.click({position:{x:8,y:8}});
  await p.waitForURL(u=>u.pathname===anotherCanonical);
  await p.locator('#rpFavorites').click();
  assert.equal(await card.locator('p').innerText().then(s=>s.includes(district)),true,'An unrelated static detail page resolves the current label by stable ID');
  assert.equal(await p.evaluate(()=>localStorage.getItem('rp-favorites-v1')),original,'Rendering newer labels never overwrites the saved fallback');
  const map=card.getByRole('link',{name:mapText+' — '+title,exact:true}),remove=card.getByRole('button',{name:removeText+' — '+title,exact:true});
  assert.equal(await map.innerText(),mapText);
  assert.equal(await map.getAttribute('href'),'/?park=amana-375&lang='+lang);
  const style=await map.evaluate(e=>{
    const css=getComputedStyle(e),box=e.getBoundingClientRect(),card=e.closest('article').getBoundingClientRect();
    return {width:box.width,height:box.height,bg:css.backgroundColor,line:css.textDecorationLine,inside:box.left>=card.left&&box.right<=card.right};
  });
  assert.ok(style.width>=44&&style.height>=44&&style.inside);
  assert.equal(style.line,'none');
  assert.equal(style.bg,lang==='en'?'rgb(110, 231, 183)':'rgb(4, 120, 87)');
  assert.notEqual(await remove.evaluate(e=>getComputedStyle(e).backgroundColor),style.bg);
  await p.keyboard.press('Tab');await map.focus();
  assert.equal(await map.evaluate(e=>e.matches(':focus-visible')&&getComputedStyle(e).outlineStyle==='solid'),true);
  await map.press('Enter');
  await p.locator('.leaflet-popup-content').getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(new URL(p.url()).searchParams.get('park'),'amana-375');
  assert.equal(new URL(p.url()).searchParams.get('lang'),lang);
  await p.locator('#rpFavorites').click();await remove.click();
  assert.equal(await card.count(),0);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('rp-favorites-v1')).map(p=>p.id)),['al-fairouz-awali','osm-test-park']);
  await p.close();
 }
 const p=await browser.newPage({viewport:{width:390,height:844}});await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());await p.goto(origin);
 await tool(p,'communityBtn');const dialog=p.getByRole('dialog');
 await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).fill('حديقة اختبار المراحل');await dialog.getByRole('textbox',{name:'الحي',exact:true}).fill('العوالي');
 await dialog.getByRole('button',{name:'تقييم حديقة',exact:true}).click();assert.equal(await dialog.getByRole('combobox',{name:'الحديقة',exact:true}).inputValue(),'');
 await dialog.getByRole('searchbox',{name:'ابحث لاختيار الحديقة',exact:true}).fill('الفيروز');
 const options=await dialog.getByRole('combobox',{name:'الحديقة',exact:true}).locator('option').evaluateAll(es=>es.filter(e=>!e.hidden&&e.value).map(e=>e.value));assert.ok(options.includes('al-fairouz-awali'));
 await dialog.getByRole('button',{name:'إضافة حديقة',exact:true}).click();assert.equal(await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).inputValue(),'حديقة اختبار المراحل');
 await dialog.getByRole('button',{name:'التالي',exact:true}).click();await dialog.getByRole('button',{name:'التالي',exact:true}).click();await dialog.getByText('اختر مكان الحديقة على الخريطة قبل الإرسال.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'وضع الدبوس في منتصف الخريطة',exact:true}).click();await dialog.getByRole('button',{name:'التالي',exact:true}).click();
 await dialog.getByRole('button',{name:'رجوع',exact:true}).click();assert.equal(await dialog.locator('.leaflet-marker-icon').count(),1);await dialog.getByRole('button',{name:'التالي',exact:true}).click();
 await dialog.getByRole('button',{name:'إرسال الحديقة للمراجعة',exact:true}).waitFor();assert.equal((await demo.db.prepare('SELECT COUNT(*) AS n FROM submissions').first()).n,0,'Review navigation must not submit a contribution');
 await dialog.getByRole('button',{name:'إرسال الحديقة للمراجعة',exact:true}).click();await dialog.getByText('وصلت مشاركتك للمراجعة.',{exact:true}).waitFor();await dialog.getByRole('button',{name:'تقييم حديقة',exact:true}).click();await dialog.getByRole('button',{name:'إضافة حديقة',exact:true}).click();assert.equal(await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).inputValue(),'','A completed form must not replace the next proposal with a hidden draft');
 console.log('Mobile UX: Arabic/English 320/360/390 layouts, compact header, map search and quick-filter sync, saved browsing state, browser Back, dark navigation contrast, explicit searchable park selection and three-step proposal draft/pin preservation passed.');
}finally{await browser.close();await demo.close();}
