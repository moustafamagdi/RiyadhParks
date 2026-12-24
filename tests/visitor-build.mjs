import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const demo=await startProject();let browser;
const server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')) {
    const chunks=[];for await(const c of req)chunks.push(c);
    const headers={Origin:demo.url};if(req.headers['content-type'])headers['Content-Type']=req.headers['content-type'];
    const r=await fetch(demo.url+url.pathname+url.search,{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})});
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));return;
  }
  let path=url.pathname==='/'?'/index.html':url.pathname;if(path.endsWith('/'))path+='index.html';
  const file=resolve(dist,'.'+path);if(!file.startsWith(dist+ '/'.replace('/',process.platform==='win32'?'\\':'/'))){res.writeHead(404).end();return;}
  const bytes=await readFile(file);res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html; charset=utf-8');res.end(bytes);
}catch{res.writeHead(404).end();}});
try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  await promisify(execFile)(process.execPath,['scripts/build.mjs','--preview'],{cwd:root,env:{...process.env,RP_API_BASE:origin,RP_SITE_KEY:'local-fixture',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html',RP_SUBMISSIONS_ENABLED:'true',RP_SEO_OVERLAY:'false'}});
  const html=await readFile(resolve(dist,'index.html'),'utf8');assert.ok(!/cdn.tailwindcss.com|unpkg.com/.test(html));
  const mapUrl=html.match(/src="(\/assets\/map\.[^"]+\.js)"/)[1];const mapCode=await readFile(resolve(dist,mapUrl.slice(1)),'utf8');
  assert.ok(!mapCode.includes('liveReviews'));assert.ok(Buffer.byteLength(mapCode)<650000,'Unused legacy review bodies must not return to the map bundle');
  browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
  const noJs=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
  await noJs.goto(origin);assert.equal(await noJs.locator('#parksList article').count(),50,'Homepage must contain real park content without JavaScript');
  assert.equal(await noJs.locator('link[rel=canonical]').getAttribute('href'),'https://riyadhparks.com/');
  const firstPark=await noJs.locator('#parksList h2').first().innerText();
  assert.equal(await noJs.locator('#parksList .park-detail-link').first().getAttribute('href'),'/parks/king-abdullah-malaz/','Static cards already use popularity order without JavaScript');
  await noJs.locator('#parksList .park-detail-link').first().click();assert.equal(await noJs.locator('main h1').innerText(),firstPark);await noJs.close();
  const cold=await browser.newPage({viewport:{width:390,height:844}});
  await cold.addInitScript(()=>{window.testShifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.testShifts.push({value:e.value,sources:e.sources.map(s=>({node:s.node?.id||s.node?.tagName,from:s.previousRect.toJSON(),to:s.currentRect.toJSON()}))});}).observe({type:'layout-shift',buffered:true});});
  await cold.route(/arcgisonline\.com|overpass|openstreetmap\.org/,r=>r.abort());
  let releaseMap;const mapGate=new Promise(r=>releaseMap=r);
  await cold.route('**/assets/map.*.js',async r=>{await mapGate;await r.continue();});
  const coldNavigation=cold.goto(origin,{waitUntil:'domcontentloaded'});
  await cold.waitForFunction(()=>performance.getEntriesByType('paint').length>0&&document.getElementById('parksList'));
  const before=await cold.locator('#parksList').evaluate(el=>el.getBoundingClientRect().top);
  releaseMap();await coldNavigation;await cold.locator('#parksList article').first().waitFor();
  const after=await cold.locator('#parksList').evaluate(el=>el.getBoundingClientRect().top);
  assert.ok(Math.abs(after-before)<10,`Deferred initialization moved the park list by ${after-before}px`);
  const shifts=await cold.evaluate(()=>window.testShifts);assert.ok(shifts.reduce((a,b)=>a+b.value,0)<0.1,'Cold-load layout must remain stable: '+JSON.stringify(shifts));await cold.close();
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});page.setDefaultTimeout(15000);
  const errors=[],externalCode=[],tiles=[],osm=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(['script','stylesheet'].includes(r.resourceType())&&!r.url().startsWith(origin)&&!r.url().includes('challenges.cloudflare.com'))externalCode.push(r.url());if(r.url().includes('arcgisonline.com'))tiles.push(r.url());if(r.url().includes('overpass'))osm.push(r.url());});
  await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'text/javascript',body:"window.turnstile={render(n,o){n.textContent='Local test challenge';o.callback('local-synthetic-challenge');return 0},remove(){},reset(){}}"}));
  await page.route(/arcgisonline\.com|overpass|openstreetmap\.org/,r=>r.abort());
  await page.goto(origin);await page.locator('#parksList article').first().waitFor();
  assert.equal(osm.length,0,'Opening the catalogue must not depend on the optional OSM service');
  assert.equal(await page.locator('#parksList h3').count(),0);assert.ok(await page.locator('#parksList h2').count());
  const labels=await page.locator('#parksList .park-detail-link').evaluateAll(links=>links.map(l=>l.getAttribute('aria-label')));
  assert.ok(labels.every(Boolean));assert.equal(new Set(labels).size,labels.length,'Park detail links need a distinct accessible purpose');
  const ratingContrast=await page.locator('#parksList .rp-park-rating').first().evaluate(el=>{
    const luminance=css=>{const rgb=css.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;});return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;};
    const a=luminance(getComputedStyle(el).color),b=luminance(getComputedStyle(el.closest('article')).backgroundColor);return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  });assert.ok(ratingContrast>=4.5,'Small rating text must have at least 4.5:1 contrast');
  assert.equal(await page.locator('#mapPanel').isVisible(),false);assert.equal(tiles.length,0,'A hidden mobile map must not request basemap tiles');
  assert.ok(await page.locator('svg.lucide').count());
  assert.equal(await page.evaluate(()=>{const first=document.querySelector('svg.lucide');lucide.createIcons();return first===document.querySelector('svg.lucide');}),true,'Icon refresh must preserve existing SVGs');
  assert.equal(await page.locator('i[data-lucide]').count(),0);
  assert.equal(await page.evaluate(()=>[...document.scripts].filter(s=>s.src).every(s=>s.defer)),true);
  const checkHeader=async()=>{assert.equal(await page.locator('.rp-primary-nav > *').count(),4);assert.ok(await page.locator('header').evaluate(e=>e.getBoundingClientRect().height)<220);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);};
  await mkdir(new URL('artifacts/',import.meta.url),{recursive:true});await page.screenshot({path:fileURLToPath(new URL('artifacts/header-mobile-light.png',import.meta.url))});
  await checkHeader();await page.setViewportSize({width:320,height:844});await checkHeader();await page.setViewportSize({width:390,height:844});
  for(const name of ['حديقة الغاف','حديقة القدس 3']) {
    await page.locator('#searchInput').fill(name);
    await page.getByRole('heading',{name:'حديقة الغاف',exact:true}).waitFor();
    assert.equal(await page.locator('#parksList article').count(),1);
    assert.equal(await page.locator('#parksList .park-detail-link').getAttribute('href'),'/parks/amana-375/');
  }
  await tool(page,'languageToggle');
  await page.getByRole('heading',{name:'Riyadh Parks Guide',exact:true}).waitFor();
  for(const name of ['Al Ghaf Park','Al Quds 3']) {
    await page.locator('#searchInput').fill(name);
    await page.getByRole('heading',{name:'Al Ghaf Park',exact:true}).waitFor();
    assert.equal(await page.locator('#parksList article').count(),1);
    assert.equal(await page.locator('#parksList .park-detail-link').getAttribute('href'),'/en/parks/amana-375/');
  }
  await tool(page,'languageToggle');
  await page.getByRole('heading',{name:'دليل حدائق الرياض',exact:true}).waitFor();
  await page.locator('#searchInput').fill('Fairouz');await page.getByRole('heading',{name:'حديقة الفيروز',exact:true}).waitFor();
  const firstTile=page.waitForRequest(r=>r.url().includes('arcgisonline.com'));
  await page.locator('#parksList .park-map-btn').first().click();await page.locator('.leaflet-popup-content').waitFor();await firstTile;assert.ok(tiles.length>0);
  await tool(page,'languageToggle');await page.getByRole('heading',{name:'Riyadh Parks Guide',exact:true}).waitFor();
  await page.locator('#searchInput').fill('Fairouz');
  await tool(page,'themeToggle');assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await checkHeader();await page.locator('#presetLocationSelect').selectOption({index:1});await page.locator('[data-mobile-view=list]').click();await page.locator('#nearestBanner').waitFor();
  const nearestContrast=await page.locator('#nearestBanner').evaluate(banner=>{
    const lum=css=>{const a=css.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return a[0]*.2126+a[1]*.7152+a[2]*.0722;};const ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const stops=getComputedStyle(banner).backgroundImage.match(/rgb\([^)]+\)/g)||[];if(stops.length!==2)return [];
    const labels=[banner.querySelector('#nearestName'),banner.querySelector('#nearestMeta'),banner.querySelector('#userLocLabel'),banner.querySelector('[class*=text-amber-800]')];const values=labels.flatMap(n=>stops.map(bg=>ratio(lum(getComputedStyle(n).color),lum(bg))));for(const id of ['focusNearestBtn','nearestDirectionsLink']){const n=document.getElementById(id),style=getComputedStyle(n);values.push(ratio(lum(style.color),lum(style.backgroundColor)));}return values;
  });assert.equal(nearestContrast.length,10);assert.ok(nearestContrast.every(n=>n>=4.5),'Nearest park banner must meet 4.5:1 contrast at both gradient stops: '+nearestContrast.join(','));
  await page.screenshot({path:fileURLToPath(new URL('artifacts/nearest-mobile-dark.png',import.meta.url))});
  await tool(page,'communityBtn');await page.getByRole('textbox',{name:'Park name',exact:true}).fill('Test Park');await page.getByRole('textbox',{name:'District',exact:true}).fill('Test District');await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByRole('heading',{name:'Contribute to Riyadh Parks Guide'}).waitFor();
  const picker=page.getByRole('region',{name:'Choose the park location',exact:true});await picker.getByRole('button',{name:'Satellite',exact:true}).click();assert.equal(await picker.getAttribute('data-map-palette'),'natural');
  assert.ok(await page.getByRole('button',{name:'Use my current location',exact:true}).isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.goto(origin+'/?park=al-fairouz-awali&lang=en');await page.locator('.leaflet-popup-content').getByRole('heading',{name:'Al Fairouz Park',exact:true}).last().waitFor();
  // The same approved facts must win in the card, map popup and facility filters.
  const factsPage=await browser.newPage({viewport:{width:390,height:844}});
  await factsPage.route(/arcgisonline|overpass|openstreetmap/,r=>r.abort());
  await factsPage.route('**/api/public/overlay',r=>r.fulfill({json:{ok:true,overrides:{'amana-375':{fenced:false,shade:'present',surface:'rubber',features:['fenced','restrooms']}},addedParks:[]}}));
  await factsPage.goto(origin+'/?lang=ar');
  await factsPage.locator('#searchInput').fill('الغاف');
  const cards=factsPage.locator('#parksList article');
  await cards.getByText('غير مسوّرة',{exact:true}).waitFor();
  assert.equal(await cards.getByText('أرضية ألعاب ترتان',{exact:true}).count(),1);
  assert.equal(await cards.getByText('دورات مياه',{exact:true}).count(),1);
  await factsPage.locator('#toggleFiltersBtn').click();
  await factsPage.locator('#featureChips').getByRole('button',{name:'مسوّرة (بسور)',exact:true}).click();
  assert.equal(await cards.count(),0,'Explicit no fence must not match a stale positive tag');
  await factsPage.locator('#resetFiltersQuickBtn').click();
  await factsPage.locator('#featureChips').getByRole('button',{name:'ألعاب ترتان/مطاطية',exact:true}).click();
  await factsPage.locator('#featureChips').getByRole('button',{name:'ألعاب بمظلة',exact:true}).click();
  assert.match(await cards.first().innerText(),/توجد مظلة/);
  assert.equal(await cards.count(),1,'Approved rubber must match even without its legacy tag');
  await cards.locator('.park-map-btn').click();
  const samePopup=factsPage.locator('.leaflet-popup:not([hidden]) .leaflet-popup-content');
  await samePopup.getByText('غير مسوّرة',{exact:true}).waitFor();
  assert.equal(await samePopup.getByText('مسوّرة (بسور)',{exact:true}).count(),0);
  assert.equal(await samePopup.getByText('أرضية ألعاب ترتان',{exact:true}).count(),1);
  await factsPage.close();
  assert.deepEqual(errors,[]);assert.deepEqual(externalCode,[]);
  console.log('Production visitor build: deferred assets, stable layout, rating contrast, heading hierarchy, distinct link labels, optional OSM discovery, map deep links, languages, themes and contribution pin picker passed.');
} finally {await browser?.close();await new Promise(r=>server.close(r));await demo.close();}
