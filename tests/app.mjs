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
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);await page.locator('#parksList article').first().waitFor();
 await page.locator('[data-rp-favorite]').first().click();assert.equal(await page.locator('[data-rp-favorite]').first().getAttribute('aria-pressed'),'true');
 await page.reload();await page.locator('[data-rp-favorite][aria-pressed=true]').first().waitFor();
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');
 const options={protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true};
 let {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options});
 // Keep cryptographic coverage for existing passkey accounts without offering new registration in the UI.
 const result=await page.evaluate(async()=>{
  await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=window.RP_PASSKEY_URL;s.onload=resolve;s.onerror=reject;document.head.append(s);});
  const send=(p,b)=>fetch('/api/member/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());const a=await send('register/options',{alias:'Local Explorer',challenge:'local-synthetic-challenge'});return send('register/verify',{response:await RPPasskeys.startRegistration({optionsJSON:a.options})});
 });assert.equal(result.ok,true);assert.match(result.recoveryCode,/^RP-/);
 assert.equal((await page.evaluate(()=>fetch('/api/member/me').then(r=>r.json()))).member.alias,'Local Explorer');
 await page.locator('#rpAccount').click();await page.getByText('Local Explorer',{exact:true}).waitFor();assert.match(await page.locator('.rp-app-dialog').innerText(),/Local Explorer/);await page.keyboard.press('Escape');
 await page.evaluate(()=>fetch('/api/member/logout',{method:'POST'}));
 assert.equal((await page.evaluate(()=>fetch('/api/member/me').then(r=>r.json()))).member,null);
 const login=await page.evaluate(async()=>{const send=async(p,b)=>fetch('/api/member/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());const a=await send('login/options',{});return send('login/verify',{response:await RPPasskeys.startAuthentication({optionsJSON:a.options})});});assert.equal(login.ok,true,JSON.stringify(login));
 await page.evaluate(()=>fetch('/api/member/logout',{method:'POST'}));await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId});({authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options}));
 const recovered=await page.evaluate(async code=>{const send=async(p,b)=>fetch('/api/member/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());const a=await send('recover/options',{recoveryCode:code});return send('recover/verify',{response:await RPPasskeys.startRegistration({optionsJSON:a.options})});},result.recoveryCode);assert.equal(recovered.ok,true,JSON.stringify(recovered));assert.notEqual(recovered.recoveryCode,result.recoveryCode);
 try{await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:20000});}
 catch(error){
  const diagnostic=await page.evaluate(async()=>({readyState:document.readyState,secure:isSecureContext,registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,installing:r.installing?.state,waiting:r.waiting?.state,active:r.active?.state})),caches:await caches.keys()}));
  throw new Error('Service worker did not control the page: '+JSON.stringify(diagnostic),{cause:error});
 }

 assert.notEqual(await page.locator('#rpInstall').innerText(),'تحديث متاح');
 const swPath=new URL('../dist/sw.js',import.meta.url),originalSW=await readFile(swPath,'utf8');
 await page.evaluate(()=>window.testDraftMarker='preserved');
 try{
   await writeFile(swPath,originalSW.replace('rp-public-','rp-public-update-test-'));
   await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
   await page.getByRole('button',{name:'تحديث متاح',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.testDraftMarker),'preserved');
   page.once('dialog',d=>d.accept());await Promise.all([page.waitForNavigation(),page.locator('#rpInstall').click()]);assert.equal(await page.evaluate(()=>window.testDraftMarker),undefined);
 }finally{await writeFile(swPath,originalSW);}
 const cached=await page.evaluate(async()=>{const list=[];for(const name of await caches.keys())for(const r of await(await caches.open(name)).keys())list.push(r.url);return list;});assert.ok(cached.some(s=>s===origin+'/'));assert.ok(cached.every(s=>!s.includes('/api/')&&!s.includes('passkeys.')));
 // Google UI uses the official SDK only after an explicit click; API crypto is tested separately.
 await page.evaluate(()=>fetch('/api/member/logout',{method:'POST'}));
 let googleSignedIn=false;
 await page.route('**/api/member/me',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(googleSignedIn?{ok:true,member:{id:'fixture-google',alias:'Google Explorer'},stats:{points:0},badges:[],level:'explorer',next:50,submissions:[],google:{enabled:true,linked:true,clientId:'fixture.apps.googleusercontent.com'}}:{ok:true,member:null,google:{enabled:true,clientId:'fixture.apps.googleusercontent.com'}})}));
 await page.route('**/api/member/google/options',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,nonce:'fixture-nonce'})}));
 await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:"window.google={accounts:{id:{initialize(c){window.googleTestConfig=c},renderButton(n){const b=document.createElement('button');b.textContent='Official Google fixture';b.onclick=()=>window.googleTestConfig.callback({credential:'fixture-token'});n.append(b)},disableAutoSelect(){}}}}"}));
 await page.route('**/api/member/google/verify',r=>{googleSignedIn=true;return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true})});});
 await page.locator('#rpAccount').click();assert.equal(await page.locator('input[name=alias]').count(),0);assert.equal(await page.getByRole('button',{name:'إنشاء حساب بمفتاح مرور',exact:true}).count(),0);await page.getByRole('button',{name:'Official Google fixture',exact:true}).click();await page.getByText('Google Explorer',{exact:true}).waitFor();assert.equal(await page.locator('.rp-recovery-code').count(),0);await page.keyboard.press('Escape');
 await context.setOffline(true);await page.reload();await page.locator('#parksList article').first().waitFor();await page.locator('#rpFavorites').click();await page.locator('.rp-app-favorite').waitFor();assert.match(await page.locator('.rp-app-dialog').innerText(),/Local|حديقة|Park/);
 assert.deepEqual(errors,[]);console.log('App: real WebAuthn signatures verified in workerd, login, recovery rotation, private profile UI, persisted favorites, public-only SW cache and offline catalogue passed.');
}finally{await browser.close();await demo.close();}
