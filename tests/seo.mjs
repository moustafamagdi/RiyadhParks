import assert from 'node:assert/strict';
import {mkdtemp,readFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';
import {buildSeo,mergeCatalog} from '../scripts/seo.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=await mkdtemp(resolve(tmpdir(),'riyadhparks-seo-'));
const ghafId='amana-375',ghafOverlay={features:['accessible','fenced','food','kids','parking','restrooms','rubber','walking'],fenced:false,surface:'rubber'};
const id='al-fairouz-awali',malicious='</script><script>window.injected=true</script>';
const fixture={ok:true,version:27,overrides:{[id]:{surface:'rubber',lat:24.6,lng:46.6},[ghafId]:ghafOverlay},addedParks:[{id:'approved-new',name:malicious,nameEn:malicious,district:'حي العوالي',lat:24.61,lng:46.61,description:malicious,descriptionEn:malicious}]};
const base=JSON.parse(await readFile(resolve(root,'admin/parks-base.json'),'utf8'));
assert.equal(mergeCatalog(base,{addedParks:[{id:'../../bad',name:'bad',lat:24,lng:46}]}).length,base.length);
let server,browser;
try {
  const result=await buildSeo({root,out,api:'https://approved.example.invalid',overlay:fixture});
  assert.equal(result.parks.length,base.length+1);
  const sitemap=await readFile(resolve(out,'sitemap.xml'),'utf8');
  const redirects=await readFile(resolve(out,'_redirects'),'utf8');
  assert.equal(redirects,'/en /en/parks/ 301\n/en/ /en/parks/ 301\n');
  assert.ok(!sitemap.includes('<loc>https://riyadhparks.com/en</loc>'));
  assert.ok(!sitemap.includes('<loc>https://riyadhparks.com/en/</loc>'));
  const directory=await readFile(resolve(out,'en/parks/index.html'),'utf8');
  assert.ok(directory.includes('rel="canonical" href="https://riyadhparks.com/en/parks/"'));
  const urls=[...sitemap.matchAll(/<loc>https:\/\/riyadhparks\.com([^<]*)<\/loc>/g)].map(m=>m[1]);
  assert.equal(urls.length,(base.length+1)*2+3);assert.equal(new Set(urls).size,urls.length);
  for(const path of result.urls){const html=await readFile(resolve(out,path.slice(1),'index.html'),'utf8');assert.ok(html.includes(`rel="canonical" href="https://riyadhparks.com${path}"`));assert.ok(html.includes('hreflang="ar"'));assert.ok(html.includes('hreflang="en"'));assert.match(html,/<h1(?: [^>]*)?>.+?<\/h1>/);}
  const ar=await readFile(resolve(out,'parks',id,'index.html'),'utf8');
  const en=await readFile(resolve(out,'en/parks',id,'index.html'),'utf8');
  assert.ok(ar.includes('أرضية ألعاب ترتان'));assert.ok(en.includes('Rubber playground'));
  const ld=JSON.parse(en.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);assert.equal(ld.geo.latitude,24.6);assert.equal(ld['@type'],'Park');assert.ok(!('aggregateRating' in ld));
  assert.equal(base.filter(p=>p.id===ghafId).length,1);
  for(const [prefix,name] of [['parks','حديقة الغاف'],['en/parks','Al Ghaf Park']]) {
    const html=await readFile(resolve(out,prefix,ghafId,'index.html'),'utf8');
    assert.ok(html.includes('<h1 data-park-field="name">'+name+'</h1>'));
    const metadata=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(metadata.name,name);
    assert.deepEqual(metadata.alternateName,['حديقة القدس 3','Al Quds 3']);
    assert.deepEqual(metadata.geo,{'@type':'GeoCoordinates',latitude:24.76433,longitude:46.75814});
  }
  const unsafe=await readFile(resolve(out,'parks/approved-new/index.html'),'utf8');assert.ok(!unsafe.includes(malicious));assert.ok(unsafe.includes('\\u003c/script>'));
  for(const f of ['seo.js','seo.css','analytics.js'])await copyFile(resolve(root,'site',f),resolve(out,f));
  await copyFile(resolve(root,'site/park-facts.cjs'),resolve(out,'park-facts.js'));
  server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;const file=resolve(out,'.'+path+(path.endsWith('/')?'index.html':''));if(!file.startsWith(out)){res.writeHead(404).end();return;}const bytes=await readFile(file);res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(bytes);}catch{res.writeHead(404).end();}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
  const staticPage=await browser.newPage({javaScriptEnabled:false});await staticPage.goto(origin+'/parks/'+id+'/');assert.ok((await staticPage.locator('h1').innerText()).includes('الفيروز'));await staticPage.getByRole('link',{name:'English',exact:true}).click();assert.equal(await staticPage.locator('html').getAttribute('lang'),'en');assert.equal(await staticPage.locator('h1').innerText(),'Al Fairouz Park');
  const detailCases=[
    {path:'/parks/',other:['مهيأة لذوي الإعاقة','مقاهٍ أو أكشاك','ألعاب أطفال','مواقف سيارات','دورات مياه','مسارات مشي'],no:'غير مسوّرة',yes:'مسوّرة',rubber:'أرضية ألعاب ترتان',sand:'أرضية ألعاب رملية',fresh:'تم تحميل أحدث المعلومات المعتمدة.'},
    {path:'/en/parks/',other:['Accessible','Cafés or kiosks','Playground','Parking','Restrooms','Walking paths'],no:'Not fenced',yes:'Fenced',rubber:'Rubber playground',sand:'Sand playground',fresh:'Latest approved information loaded.'},
  ];
  for(const d of detailCases){
    await staticPage.goto(origin+d.path+ghafId+'/');
    assert.deepEqual(await staticPage.locator('#rpDetailFeatures li').allTextContents(),[...d.other,d.no,d.rubber]);
    const refresh=await browser.newPage();
    let overlay=ghafOverlay;
    await refresh.route('https://approved.example.invalid/api/public/overlay',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,overrides:{[ghafId]:overlay}})}));
    await refresh.goto(origin+d.path+ghafId+'/');
    await refresh.getByText(d.fresh,{exact:true}).waitFor();
    assert.deepEqual(await refresh.locator('#rpDetailFeatures li').allTextContents(),[...d.other,d.no,d.rubber]);
    overlay={...ghafOverlay,fenced:true,surface:'sand'};
    await refresh.reload();
    await refresh.getByText(d.fresh,{exact:true}).waitFor();
    assert.deepEqual(await refresh.locator('#rpDetailFeatures li').allTextContents(),[...d.other,d.yes,d.sand]);
    await staticPage.goto(origin+d.path+'al-hamra-first/');
    assert.ok((await staticPage.locator('#rpDetailFeatures li').allTextContents()).includes(d.sand));
    overlay={features:['accessible','toString','unfenced','sand'],fenced:null,surface:null};
    await refresh.reload();
    await refresh.getByText(d.fresh,{exact:true}).waitFor();
    assert.deepEqual(await refresh.locator('#rpDetailFeatures li').allTextContents(),[d.other[0]]);
    await refresh.close();
  }
  await staticPage.goto(origin+'/parks/approved-new/');assert.equal(await staticPage.locator('h1').innerText(),malicious);
  const page=await browser.newPage({viewport:{width:390,height:844}});await page.route('https://approved.example.invalid/api/public/overlay',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,overrides:{[id]:{lat:24.65,lng:46.65,features:['restrooms'],surface:'rubber'}}})}));await page.goto(origin+'/en/parks/'+id+'/');await page.getByText('Latest approved information loaded.',{exact:true}).waitFor();assert.equal(await page.locator('h1').innerText(),'Al Fairouz Park');assert.deepEqual(await page.locator('#rpDetailFeatures li').allTextContents(),['Restrooms','Rubber playground']);assert.match(await page.locator('.actions .primary').getAttribute('href'),/24.65,46.65/);await page.locator('#seoTheme').click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await page.reload();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  for(const width of [320,390,768])for(const prefix of ['/parks/','/en/parks/']) {
    await page.setViewportSize({width,height:844});await page.goto(origin+prefix+id+'/');
    const dimensions=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(dimensions.page<=dimensions.viewport,`Horizontal overflow at ${width}px on ${prefix}: ${JSON.stringify(dimensions)}`);
  }
  console.log('SEO: all bilingual pages and canonical/hreflang URLs, approved overlay, safe structured data, no-JS content, language navigation, mobile layout and saved theme passed.');
} finally {await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(out,{recursive:true,force:true});}
