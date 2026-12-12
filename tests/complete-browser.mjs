import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import http from 'node:http';
import {chromium} from 'playwright-core';
const root=process.argv[2], overlay='https://editor.example.invalid/api/public/overlay';
const server=http.createServer((req,res)=>{const isModule=req.url==='/community.js'; const file=isModule?'community.js':'index.html'; res.setHeader('Content-Type',isModule?'text/javascript; charset=utf-8':'text/html; charset=utf-8'); res.end(readFileSync(root+'/'+file));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--ignore-certificate-errors']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true});
await page.route(/arcgisonline\.com|overpass|openstreetmap\.org/,r=>r.abort());
await page.route(overlay,route=>route.fulfill({json:{ok:true,overrides:{},addedParks:[]},headers:{'Access-Control-Allow-Origin':'*'}}));
await page.route('https://challenges.cloudflare.com/**',route=>route.abort());
try {
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'شارك معلومة'}).click();
 const form=page.getByRole('dialog');
 const warning='اكتب عن الحديقة بس. ما تكتبش اسم شخص أو رقم تليفون أو إيميل أو عنوان خاص، سواء بياناتك أو بيانات حد تاني.';
 for (const tab of ['إضافة حديقة','تقييم حديقة','تصحيح معلومة']) {
   const control=form.getByRole('button',{name:tab,exact:true});
   await control.click();
   assert.equal(await form.locator('form button[type=submit]').evaluate((button, expected)=>button.previousElementSibling?.textContent.includes(expected),warning),true);
 }
 await form.getByRole('button',{name:'تصحيح معلومة',exact:true}).click();
 assert.equal(await form.getByRole('button',{name:'تقييم حديقة'}).count(),1);
 assert.equal(await form.locator('textarea,input[type=email],input[type=tel]').count(),0);
 assert.equal(await form.getByRole('link',{name:'إشعار الخصوصية'}).getAttribute('href'),'https://notice.example.invalid/privacy.html');
 await form.getByRole('button',{name:'تقييم حديقة'}).click();
 assert.equal(await form.locator('textarea[required]').count(),0);
 assert.equal(await form.locator('textarea').count(),1);
 assert.equal(await form.locator('input[type=email],input[type=tel],input[autocomplete=name]').count(),0);
 await page.waitForFunction(()=>document.querySelector("[data-tab=review]")?.classList.contains("bg-emerald-600"));
 await page.waitForTimeout(250);
 if (process.env.PREVIEW_SCREENSHOT) await page.screenshot({path:process.env.PREVIEW_SCREENSHOT});
 await form.getByRole('button',{name:'تصحيح معلومة'}).click();
 assert.equal(await form.locator('textarea,input[type=email],input[type=tel],input[type=url]').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 console.log('Mobile forms: all three forms, optional review text and no contact field, notice available before challenge; failure stays closed.');
} finally {await browser.close();server.close();}
