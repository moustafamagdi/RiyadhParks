import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
const twa=JSON.parse(await readFile(new URL('../android/twa-manifest.json',import.meta.url),'utf8'));
const links=JSON.parse(await readFile(new URL('../dist/.well-known/assetlinks.json',import.meta.url),'utf8'));
assert.equal(twa.packageId,'com.riyadhparks.app');assert.equal(twa.host,'riyadhparks.com');assert.equal(twa.enableNotifications,false);assert.deepEqual(twa.additionalTrustedOrigins,[]);
assert.equal(links.length,1);assert.equal(links[0].target.package_name,twa.packageId);assert.deepEqual(links[0].relation,['delegate_permission/common.handle_all_urls']);
assert.ok(links[0].target.sha256_cert_fingerprints.length>=2);assert.ok(links[0].target.sha256_cert_fingerprints.every(s=>/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(s)));
const demo=await startProject(0,{members:true,built:true});const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addInitScript(()=>Object.defineProperty(document,'referrer',{get:()=> 'android-app://com.riyadhparks.app/'}));
 const p=await context.newPage();await p.goto(demo.url);await p.locator('.rp-primary-nav #rpAccount').waitFor();
 await p.evaluate(()=>{const e=new Event('beforeinstallprompt');e.prompt=async()=>{};e.userChoice=Promise.resolve({outcome:'dismissed'});window.dispatchEvent(e);});
 assert.equal(await p.locator('#rpInstall').isVisible(),false,'The verified Android app must not offer another installation');
 assert.equal(await p.locator('#rpGooglePlay').isVisible(),false,'The Android app must not advertise its own download');
 const web=await browser.newContext({viewport:{width:360,height:800}}),home=await web.newPage();
 await home.goto(demo.url);await home.locator('#rpGooglePlay:visible').waitFor();
 assert.equal(await home.locator('#rpGooglePlay').getAttribute('href'),'https://play.google.com/store/apps/details?id=com.riyadhparks.app');
 assert.match(await home.locator('#rpGooglePlay').innerText(),/حمّل/);
 assert.equal(await home.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await home.goto(demo.url+'/?lang=en');await home.getByRole('link',{name:'Get it on Google Play',exact:true}).waitFor();await web.close();
 await p.goto(demo.url+'/account-deletion.html');await p.getByRole('heading',{name:'حذف حسابك وبياناته',exact:true}).waitFor();assert.ok(await p.getByRole('link',{name:'moustafa.magdi@gmail.com',exact:true}).count());
 console.log('Android web integration: matching package/domain and signing fingerprints, native install-button hiding, and public bilingual deletion instructions passed.');
}finally{await browser.close();await demo.close();}
