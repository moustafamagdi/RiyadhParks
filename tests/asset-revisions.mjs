import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';
import {PUBLIC_ASSETS,revisionPublicAssets} from '../scripts/pwa.mjs';
const out=await mkdtemp(resolve(tmpdir(),'rp-asset-revisions-'));
let server,browser;
try{
 for(const path of PUBLIC_ASSETS)await writeFile(resolve(out,path.slice(1)),path.endsWith('.css')?'/* fixture */':'/* fixture */');
 await mkdir(resolve(out,'parks/demo'),{recursive:true});
 const html='<html><head><link rel="stylesheet" href="/app.css"><script src="/locale-en.js" defer></script><script src="/app.js" defer></script></head><body>Cache consistency fixture</body></html>';
 await writeFile(resolve(out,'index.html'),html);await writeFile(resolve(out,'parks/demo/index.html'),html);
 const release=async n=>{await writeFile(resolve(out,'app.js'),`window.assetVersion=${n}`);await writeFile(resolve(out,'locale-en.js'),`window.localeVersion=${n}`);await writeFile(resolve(out,'app.css'),`body{color:${n===1?'rgb(170, 0, 0)':'rgb(0, 0, 170)'}}`);return revisionPublicAssets(out);};
 const first=await release(1);let codeRequests=0;
 server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;const bytes=await readFile(resolve(out,path==='/'?'index.html':path.slice(1)));if(path.endsWith('.js'))codeRequests++;res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html','Cache-Control':path.endsWith('.html')||path==='/'?'no-cache':'public, max-age=31536000'}).end(bytes);}catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage();await page.goto(origin);assert.equal(await page.evaluate(()=>assetVersion),1);assert.equal(codeRequests,2);
 const second=await release(2);assert.notDeepEqual(first,second);assert.match(await readFile(resolve(out,'parks/demo/index.html'),'utf8'),/app\.js\?v=[a-f0-9]{16}/);
 // Real browser HTTP cache, no routing or manual cache clearing and no worker activation.
 await page.reload();assert.equal(await page.evaluate(()=>assetVersion),2);assert.equal(await page.evaluate(()=>localeVersion),2);assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).color),'rgb(0, 0, 170)');assert.equal(codeRequests,4);
 await page.goto(origin+'/parks/demo/index.html');assert.equal(await page.evaluate(()=>assetVersion),2);assert.equal(codeRequests,4,'Unchanged content revisions retain HTTP-cache reuse');
 console.log('Asset revisions: main and detail HTML load matching current JS, translations and CSS despite year-long browser cache, without clearing cache or activating a worker; unchanged revisions stay cached.');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));if(!out.startsWith(resolve(tmpdir(),'rp-asset-revisions-')))throw Error('Unexpected fixture cleanup path');await rm(out,{recursive:true,force:true});}
