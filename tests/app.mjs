import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';
import {startProject} from './local-project.mjs';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox']});
try{
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(20000);
 await page.route(/arcgisonline\.com|overpass|openstreetmap\.org|local\.example\.invalid/,r=>r.abort());
 await page.addInitScript(()=>window.addEventListener('beforeinstallprompt',e=>{if(!e.rpFixture){e.preventDefault();e.stopImmediatePropagation();}},true));
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);await page.locator('#parksList article').first().waitFor();
 await page.locator('[data-rp-favorite]').first().click();assert.equal(await page.locator('[data-rp-favorite]').first().getAttribute('aria-pressed'),'true');
 // Finish the first installation before navigating: a navigation during clients.claim()
 // is not guaranteed to be controlled by that initial activation in every Chromium build.
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;const active=r.active;if(active.state!=='activated')await new Promise(resolve=>active.addEventListener('statechange',()=>{if(active.state==='activated')resolve();}));});
 await page.reload();await page.locator('[data-rp-favorite][aria-pressed=true]').first().waitFor();
 try{await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:20000});}
 catch(error){
  const diagnostic=await page.evaluate(async()=>({readyState:document.readyState,secure:isSecureContext,registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,installing:r.installing?.state,waiting:r.waiting?.state,active:r.active?.state})),caches:await caches.keys()}));
  throw new Error('Service worker did not control the page: '+JSON.stringify(diagnostic),{cause:error});
 }

 // The home-page button only appears for an actionable native install offer.
 assert.equal(await page.locator('#rpInstall').isVisible(),false);
 await page.locator('#rpInstall').evaluate(b=>b.click());assert.equal(await page.locator('.rp-app-dialog:not(.rp-settings)[open]').count(),0,'No manual-install instruction dialog');
 const offer=()=>page.evaluate(()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.rpFixture=true;e.prompt=async()=>{window.installPromptCalls=(window.installPromptCalls||0)+1;};e.userChoice=Promise.resolve({outcome:'dismissed'});window.dispatchEvent(e);return e.defaultPrevented;});
 for(const width of [360,390,320]){
   if(width===390){await tool(page,'languageToggle');await tool(page,'themeToggle');}
   await page.setViewportSize({width,height:844});assert.equal(await offer(),true);await page.locator('.rp-header-actions > #rpInstall').waitFor();
   await page.waitForFunction(()=>{const a=document.getElementById('locateBtn').getBoundingClientRect(),b=document.getElementById('rpInstall').getBoundingClientRect();return Math.abs(a.top-b.top)<2&&a.height>=44&&b.height>=44;});
   const boxes=await page.locator('#locateBtn,#rpInstall').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));assert.ok(Math.abs(boxes[0].top-boxes[1].top)<2,'Install and Nearby share a compact row');assert.ok(boxes.every(b=>b.height>=44));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.locator('.rp-settings #rpInstall').count(),0);
   await page.screenshot({path:new URL('artifacts/install-home-'+width+'.png',import.meta.url).pathname.replace(/^\/([A-Z]:)/,'$1')});
   await page.locator('#rpInstall').click();assert.equal(await page.locator('#rpInstall').isVisible(),false);assert.equal(await page.locator('.rp-app-dialog:not(.rp-settings)[open]').count(),0);
 }
 assert.equal(await page.evaluate(()=>window.installPromptCalls),3);await tool(page,'languageToggle');await tool(page,'themeToggle');await page.setViewportSize({width:1280,height:720});
 assert.notEqual(await page.locator('#rpInstall').innerText(),'تحديث متاح');await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));assert.equal(await page.locator('#rpInstall').isVisible(),false);await offer();assert.equal(await page.locator('#rpInstall').isVisible(),false);
 const swPath=new URL('../dist/sw.js',import.meta.url),originalSW=await readFile(swPath,'utf8'),appPath=new URL('../dist/app.js',import.meta.url),originalApp=await readFile(appPath,'utf8');
 await page.evaluate(()=>window.testDraftMarker='preserved');
 try{
   await writeFile(appPath,originalApp+'\nwindow.rpUpdatedVersion="test-new-version";');
   await writeFile(swPath,originalSW.replace('rp-public-','rp-public-update-test-'));
   await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
   await page.getByRole('button',{name:'تحديث متاح',exact:true}).waitFor();assert.match(await page.locator('#rpInstall').getAttribute('class'),/rp-update-available/);assert.equal(await page.locator('#rpInstall').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(251, 191, 36)');assert.equal(await page.evaluate(()=>window.testDraftMarker),'preserved');
   page.once('dialog',d=>d.accept());await Promise.all([page.waitForNavigation(),page.locator('#rpInstall').click()]);assert.equal(await page.evaluate(()=>window.testDraftMarker),undefined);assert.equal(await page.evaluate(()=>window.rpUpdatedVersion),'test-new-version','Updates must bypass old HTTP-cached app code');
 }finally{await writeFile(swPath,originalSW);await writeFile(appPath,originalApp);}
 const cached=await page.evaluate(async()=>{const list=[];for(const name of await caches.keys())for(const r of await(await caches.open(name)).keys())list.push(r.url);return list;});assert.ok(cached.some(s=>s===origin+'/'));assert.ok(cached.every(s=>!s.includes('/api/')&&!s.includes('passkeys.')));
 // Google UI uses the official SDK only after an explicit click; API crypto is tested separately.
 await page.evaluate(()=>fetch('/api/member/logout',{method:'POST'}));
 let googleSignedIn=false,boardVisible=false,publicAlias='Google Explorer';
 await page.route('**/api/member/me',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(googleSignedIn?{ok:true,member:{id:'fixture-google',alias:publicAlias,leaderboardVisible:boardVisible},stats:{points:0},badges:[],level:'explorer',next:50,submissions:[],google:{enabled:true,linked:true,clientId:'fixture.apps.googleusercontent.com'}}:{ok:true,member:null,google:{enabled:true,clientId:'fixture.apps.googleusercontent.com'}})}));
 await page.route('**/api/member/google/options',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,nonce:'fixture-nonce'})}));
 await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:"window.google={accounts:{id:{initialize(c){window.googleTestConfig=c},renderButton(n){const b=document.createElement('button');b.textContent='Official Google fixture';b.onclick=()=>window.googleTestConfig.callback({credential:'fixture-token'});n.append(b)},disableAutoSelect(){}}}}"}));
 await page.route('**/api/member/google/verify',r=>{googleSignedIn=true;return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true})});});
 await page.locator('#rpAccount').click();assert.equal(await page.locator('input[name=alias]').count(),0);assert.equal(await page.getByRole('button',{name:'إنشاء حساب بمفتاح مرور',exact:true}).count(),0);await page.getByRole('button',{name:'Official Google fixture',exact:true}).click();await page.getByText('Google Explorer',{exact:true}).waitFor();assert.equal(await page.locator('.rp-recovery-code').count(),0);await page.keyboard.press('Escape');
 await page.route('**/api/member/leaderboard*',r=>{if(r.request().method()==='PATCH'){const data=r.request().postDataJSON();if(data.alias==='Used Alias')return r.fulfill({status:409,contentType:'application/json',body:JSON.stringify({ok:false,error:'alias_taken'})});boardVisible=data.visible;if(boardVisible)publicAlias=data.alias;return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true})});}const period=new URL(r.request().url()).searchParams.get('period')||'month';return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,period,from:period==='month'?'2026-12-01':null,through:'2026-12-12',participants:boardVisible?1:0,entries:boardVisible?[{rank:1,alias:publicAlias,points:period==='month'?30:60,contributions:2}]:[]})});});
 await page.locator('#rpAccount').click();await page.getByText('الظهور في لوحة المتصدرين',{exact:true}).click();assert.equal(await page.locator('[name=leaderboardVisible]').isChecked(),false);await page.locator('[name=publicAlias]').fill('Used Alias');await page.locator('[name=leaderboardVisible]').check();await page.getByRole('button',{name:'حفظ إعداد المتصدرين',exact:true}).click();await page.getByRole('alert').waitFor();await page.locator('[name=publicAlias]').fill('Park Scout');await page.getByRole('button',{name:'حفظ إعداد المتصدرين',exact:true}).click();await page.getByRole('heading',{name:'Park Scout',exact:true}).waitFor();await page.keyboard.press('Escape');
 await tool(page,'rpLeaderboard');await page.getByRole('cell',{name:'Park Scout',exact:true}).waitFor();await page.getByRole('button',{name:'كل الوقت',exact:true}).click();await page.getByRole('cell',{name:'60',exact:true}).waitFor();await page.keyboard.press('Escape');
 await tool(page,'languageToggle');await page.locator('#rpAccount').click();await page.getByText('Appear on the leaderboard',{exact:true}).click();await page.locator('[name=leaderboardVisible]').uncheck();await page.getByRole('button',{name:'Save leaderboard preference',exact:true}).click();await page.locator('details:has([name=leaderboardVisible]):not([open])').waitFor({state:'attached'});await page.keyboard.press('Escape');await tool(page,'rpLeaderboard');await page.getByText('No contributors are visible for this period. Already have points? Sign in and enable leaderboard visibility with a nickname in Account.',{exact:true}).waitFor();await page.keyboard.press('Escape');
 // Closing a screen traverses same-document history asynchronously. Wait before starting a competing reload.
 await page.waitForFunction(()=>!history.state?.rpAppDialog&&!document.querySelector('.rp-app-dialog:not(.rp-settings)[open]'));
 await context.setOffline(true);await page.reload();await page.locator('#parksList article').first().waitFor();await page.locator('#rpFavorites').click();await page.locator('.rp-app-favorite').waitFor();assert.match(await page.locator('.rp-app-dialog:not(.rp-settings)').innerText(),/Local|حديقة|Park/);
 assert.deepEqual(errors,[]);console.log('App: Google-only sign-in, direct achievements without recovery prompts, persisted favorites, public-only SW cache, explicit updates and offline catalogue passed.');
}finally{await browser.close();await demo.close();}
