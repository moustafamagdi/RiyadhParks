import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';
const template=await readFile(new URL('../site/sw.js',import.meta.url),'utf8');let version=1;
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Cache-Control',path==='/app.js'?'public, max-age=31536000':'no-cache');
 if(path==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end(template.replace('__VERSION__','fixture-'+version).replace('__PRECACHE__',JSON.stringify(['/','/offline.html','/app.js'])));}
 else if(path==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(`window.appVersion=${version};navigator.serviceWorker.register('/sw.js');`);}
 else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><title>Isolated app cache fixture</title><script src="/app.js" defer></script><body>Local cache test</body></html>');}
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox']});
try{
 // No Playwright request routing: it disables the HTTP cache this regression needs to exercise.
 const page=await browser.newPage(),origin='http://localhost:'+server.address().port;await page.goto(origin);
 await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return !!navigator.serviceWorker.controller&&r?.active?.state==='activated'&&!r.installing&&!r.waiting;});assert.equal(await page.evaluate(()=>window.appVersion),1);
 version=2;await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
 // Retain the exact waiting worker we observed; do not race another registration snapshot.
 const waiting=await page.waitForFunction(async()=>(await navigator.serviceWorker.getRegistration()).waiting);
 assert.equal(await page.evaluate(()=>window.appVersion),1,'New workers must wait for user activation');
 await waiting.evaluate(async worker=>{await new Promise(resolve=>{navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});worker.postMessage({type:'SKIP_WAITING'});});});await waiting.dispose();
 await page.reload();assert.equal(await page.evaluate(()=>window.appVersion),2,'Updated app must replace long-lived HTTP-cached code');
 console.log('Service worker update: replaced long-lived HTTP-cached app code after explicit activation without request interception.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
