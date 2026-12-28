import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import facts from '../site/park-facts.cjs';
import {recommend} from '../worker/social.js';
import {makeInstance,call,adminHeaders} from './harness.mjs';
import {startProject} from './local-project.mjs';

const base=JSON.parse(fs.readFileSync(new URL('../admin/parks-base.json',import.meta.url)));
const byId=id=>base.find(p=>p.id===id);
const date='2026-01-01',evidence={hours24:true,hoursText:'24/7',hoursSource:'Synthetic public operator schedule',hoursVerifiedOn:date};
const closed={...byId('al-suwaidi-park'),hours24:true,hoursText:'السبت: مغلق',hoursTextEn:'',hoursSource:'',hoursVerifiedOn:''},sat={...byId('amana-375'),hours24:true,hoursText:'السبت: نعمل على مدار 24 ساعة',hoursTextEn:'',hoursSource:'',hoursVerifiedOn:''},generic={hours24:true,hoursText:'حديقة عامة (بيانات أمانة منطقة الرياض)'},osm={hours24:true,hoursText:'مفتوحة للعموم (OpenStreetMap)'};
assert.ok(base.length>0);
assert.equal(base.filter(p=>!p.hoursSource||!p.hoursVerifiedOn).some(facts.hasVerified24Hours),false);
console.log('Hours catalogue audit:',base.length,'rows,',base.filter(p=>p.hours24).length,'raw flags,',base.filter(facts.hasVerified24Hours).length,'verified');
for(const p of [closed,sat,generic,osm,{hours24:true},{hours24:true,hoursText:'24/7'},{...evidence,hoursText:'السبت: نعمل على مدار 24 ساعة'},{...evidence,hoursTextEn:'Saturday: Closed'},{...evidence,hoursVerifiedOn:'2026-02-30'},{...evidence,hoursVerifiedOn:'2999-01-01'},{...evidence,hours24:false},{...evidence,hoursSource:''}])assert.equal(facts.hasVerified24Hours(p),false);
assert.equal(facts.hasVerified24Hours(evidence),true);
assert.equal(facts.hoursLabel(closed),'السبت: مغلق؛ باقي الأيام غير مؤكدة');
assert.equal(facts.hoursLabel(closed,true),'Saturday: Closed; other days unconfirmed');
assert.equal(facts.hoursLabel(sat,true),'Saturday: Open 24 hours; other days unconfirmed');
for(const p of [generic,osm])assert.equal(facts.hoursLabel(p,true),'Opening hours unconfirmed');
const changed=facts.applyParkOverlay({...evidence,hoursTextEn:'24/7'},{hoursText:'السبت: مغلق'});
assert.equal(facts.hasVerified24Hours(changed),false);assert.equal(facts.hoursLabel(changed,true),'Saturday: Closed; other days unconfirmed');
const rec=recommend([closed,sat,generic,osm,{...byId('amana-379'),...evidence}],[{preferences:{lat:24.7,lng:46.7,required:['hours24'],preferred:[]}},{preferences:{lat:24.7,lng:46.7,required:['hours24'],preferred:[]}}]);assert.deepEqual(rec.parks.map(p=>p.id),['amana-379']);
// Disposable admin and visitor moderation: fresh evidence persists; changing schedule clears it.
const {app,env}=makeInstance();
const edit=fields=>call(app,env,'/api/admin/parks/al-suwaidi-park',{method:'PUT',headers:adminHeaders,body:{fields}});
const overlay=async()=> (await call(app,env,'/api/public/overlay')).data.overrides['al-suwaidi-park'];
assert.equal((await edit(evidence)).data.ok,true);
assert.ok(facts.hasVerified24Hours(facts.applyParkOverlay({...closed},await overlay())));
assert.equal((await edit({hoursVerifiedOn:'2026-02-30'})).data.ok,false);
assert.equal((await edit({hoursText:'السبت: مغلق'})).data.ok,true);assert.equal((await overlay()).hoursVerifiedOn,'');assert.equal((await overlay()).hoursSource,'');
assert.equal((await edit(evidence)).data.ok,true);
const pending=await call(app,env,'/api/submissions',{method:'POST',body:{type:'correction',parkId:'al-suwaidi-park',fields:{hours24:true}}});assert.equal(pending.status,202);
const decision=await call(app,env,'/api/admin/submissions/'+pending.data.id+'/decision',{method:'POST',headers:adminHeaders,body:{decision:'approve'}});assert.equal(decision.data.ok,true);assert.equal((await overlay()).hoursSource,'');
assert.equal(facts.hasVerified24Hours(facts.applyParkOverlay({...closed},await overlay())),false);

execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_API_BASE:'https://hours.example.invalid'},stdio:'pipe'});
const demo=await startProject(0,{built:true}),origin=demo.url.replace('127.0.0.1','localhost');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 for(const lang of ['ar','en']){
  const en=lang==='en',prefix=en?'/en/parks/':'/parks/',local=await browser.newContext({viewport:{width:390,height:844}}),page=await local.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // No production or map requests: synthetic overlay only, all non-loopback traffic blocked.
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.request().url()==='https://hours.example.invalid/api/public/overlay'?r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({ok:true,overrides:{'al-suwaidi-park':closed,'amana-375':sat,'amana-379':evidence},addedParks:[]})}):r.abort());
  await page.goto(origin+'/?lang='+lang);
  await page.waitForFunction(()=>window.RPFacilityFacts&&window.RPParks);
  await page.waitForFunction(()=>window.RPParks.get().find(p=>p.id==='amana-379').hoursSource);
  await page.locator('#searchInput').fill('منتزه السويدي');
  await page.locator('#parksList article').first().waitFor();
  const card=page.locator('#parksList article').first(),label=en?'Saturday: Closed; other days unconfirmed':'السبت: مغلق؛ باقي الأيام غير مؤكدة';
  assert.ok((await card.innerText()).includes(label));
  await card.locator('.park-map-btn').click();
  await page.locator('.rp-popup-body').waitFor();
  assert.ok((await page.locator('.rp-popup-body').innerText()).includes(label));
  await page.locator('[data-mobile-view=list]').click();
  await page.locator('#searchInput').fill('المعيزلية');
  const filters=page.locator('#toggleFiltersBtn');if(await filters.getAttribute('aria-expanded')==='false')await filters.click();
  await page.locator('#hours24Btn').click();
  await page.waitForFunction(()=>/^عرض 1 حديقة مطابقة$|^1 matching parks$/.test(document.querySelector('#resultsSummary').textContent));
  await page.locator('#parksList article').first().waitFor({state:'attached'});
  assert.equal(await page.locator('#parksList article').count(),1);
  assert.ok((await page.locator('#parksList .park-detail-link').first().getAttribute('href')).includes('amana-379'));
  const staticPage=await local.newPage();await staticPage.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  await staticPage.goto(origin+prefix+'al-suwaidi-park/');assert.equal(await staticPage.locator('[data-park-fact="3"]').innerText(),facts.hoursLabel(byId('al-suwaidi-park'),en));
  await staticPage.goto(origin+prefix+'amana-375/');assert.equal(await staticPage.locator('[data-park-fact="3"]').innerText(),facts.hoursLabel(byId('amana-375'),en));
  await page.goto(origin+prefix+'amana-379/');await page.getByText(en?'Latest approved information loaded.':'تم تحميل أحدث المعلومات المعتمدة.',{exact:true}).waitFor();assert.equal(await page.locator('[data-park-fact="3"]').innerText(),facts.hoursLabel(evidence,en));
  assert.deepEqual(errors,[]);await local.close();
 }
 console.log('Hours: catalogue inventory, 12+ evidence/contradiction cases, owner/visitor moderation, outings, bilingual list/filter/map/static and live overlay details passed.');
}finally{await browser.close();await demo.close();}
