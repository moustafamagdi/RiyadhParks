import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {digest} from '../worker/members.js';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SUBMISSIONS_ENABLED:'true',RP_SITE_KEY:'local-fixture',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');
const parks=JSON.parse(await readFile(new URL('../admin/parks-base.json',import.meta.url),'utf8')),park=parks.find(p=>p.id==='al-fairouz-awali');
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox']});
try{
 const anonymous=await browser.newContext({permissions:['geolocation'],geolocation:{latitude:park.lat,longitude:park.lng,accuracy:20}}),anon=await anonymous.newPage();anon.setDefaultTimeout(20000);
 await anon.route(/arcgisonline\.com|overpass|openstreetmap\.org|local\.example\.invalid/,r=>r.abort());
 await anon.goto(origin);await anon.locator('#searchInput').fill('الفيروز');await anon.locator('#locateBtn').click();await anon.locator('#rpVisitHint').waitFor();
 await anon.locator('#rpVisitHint button').click();await anon.getByRole('button',{name:'ادخل بـGoogle للإجابة',exact:true}).waitFor();assert.equal(await anon.locator('.rp-app-dialog:not(.rp-settings) select').count(),0);await anon.keyboard.press('Escape');
 await anon.locator('#presetLocationSelect').selectOption({index:1});assert.equal(await anon.locator('#rpVisitHint').count(),0,'A chosen district must not claim a nearby visit');
 await anonymous.setGeolocation({latitude:park.lat,longitude:park.lng,accuracy:1000});await anon.locator('#locateBtn').click();await anon.waitForFunction(()=>document.querySelector('#locationStatusText').textContent.includes('GPS'));assert.equal(await anon.locator('#rpVisitHint').count(),0);
 const token='v'.repeat(43),now=Date.now();await demo.db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').bind('visit-ui','Local Explorer',now).run();await demo.db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').bind(await digest(token),'visit-ui',now,now+86400000).run();
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addCookies([{name:'__Host-rp_session',value:token,domain:'localhost',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(/arcgisonline\.com|overpass|openstreetmap\.org|local\.example\.invalid/,r=>r.abort());await page.goto(origin);await page.locator('#searchInput').fill('الفيروز');await page.locator('[data-mobile-view=list]').click();await page.locator('.park-map-btn').first().click();await page.locator('.leaflet-popup-content [data-rp-visit]').last().click();await page.locator('.rp-app-dialog:not(.rp-settings) select[name=surface]').waitFor();assert.equal(await page.locator('.rp-app-dialog:not(.rp-settings) select').count(),7);assert.match(await page.locator('.rp-app-dialog:not(.rp-settings)').innerText(),/مرة في اليوم بتوقيت الرياض/);
 assert.equal(await page.locator('[name=shade] option[value=none]').textContent(),'ألعاب بلا مظلة');
 await page.locator('[name=shade]').selectOption('present');await page.locator('[name=surface]').selectOption('rubber');await page.locator('[name=restrooms]').selectOption('yes');await page.locator('[name=parking]').selectOption('yes');await page.getByRole('button',{name:'إرسال الإجابات للمراجعة',exact:true}).click();await page.getByRole('status').filter({hasText:'إجاباتك وصلت للمراجعة'}).waitFor();
 assert.equal((await demo.db.prepare('SELECT COUNT(*) AS n FROM overrides').first()).n,0);
 const owner=await browser.newPage();owner.on('dialog',d=>d.accept());await owner.goto(origin+'/local-owner');await owner.locator('#queueList article').first().waitFor();assert.equal(await owner.locator('#queueList article').count(),4);await owner.getByRole('heading',{name:'إجابات زيارات الحدائق',exact:true}).waitFor();
 for(let left=4;left>0;left--){const done=owner.waitForResponse(r=>r.url().includes('/decision')&&r.request().method()==='POST');await owner.locator('#queueList article').first().getByRole('button',{name:'موافقة ونشر',exact:true}).click();assert.equal((await done).status(),200);await owner.waitForFunction(n=>document.querySelectorAll('#queueList article').length===n,left-1);}
 assert.equal((await page.evaluate(()=>fetch('/api/member/me').then(r=>r.json()))).stats.points,20);
 await page.keyboard.press('Escape');await tool(page,'languageToggle');await page.locator('[data-mobile-view=list]').click();await page.locator('.park-map-btn').first().click();await page.locator('.leaflet-popup-content [data-rp-visit]').last().click();await page.locator('.rp-app-dialog:not(.rp-settings) select[name=fenced]').waitFor();assert.equal(await page.locator('.rp-app-dialog:not(.rp-settings) select').count(),3);assert.match(await page.locator('.rp-app-dialog:not(.rp-settings)').innerText(),/Is the park fenced/);assert.match(await page.locator('.rp-app-dialog:not(.rp-settings)').innerText(),/walking path/);assert.match(await page.locator('.rp-app-dialog:not(.rp-settings)').innerText(),/once per day \(Riyadh time\)/);
 assert.equal(await page.locator('[name=parking]').count(),0,'Answered extra questions are hidden for the rest of the Riyadh day');
 await tool(owner,'languageToggle');await owner.getByRole('heading',{name:'Park visit answers',exact:true}).waitFor();
 await mkdir(new URL('artifacts/',import.meta.url),{recursive:true});await page.screenshot({path:fileURLToPath(new URL('artifacts/visit-questions.png',import.meta.url))});assert.deepEqual(errors,[]);
 console.log('Visit UI: GPS-only nearby hint, district exclusion, sign-in gate, 7 optional questions, real D1 pending answers, owner review, approval points, daily completion and English visitor/admin panels passed.');
}finally{await browser.close();await demo.close();}
