// Loopback-only demo with synthetic auth/challenge and disposable D1. Never deploy this file.
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {build} from '../node_modules/esbuild/lib/main.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const paths=['app.js','base-ids.js'].map(name=>({type:'ESModule',path:`${root}worker/${name}`}));
const localEntry=`import {createApp} from './app.js';
const app=createApp({verifyAdmin:async r=>r.headers.get('X-Loopback-Role')==='owner'?{email:'owner@example.test'}:null,verifyVisitor:async token=>token==='local-synthetic-challenge'});
export default app;`;
const banner='<div role="note" style="padding:7px;text-align:center;background:#fff4cc;color:#443100">نسخة محلية تجريبية، استخدم بيانات اختبار فقط</div>';
const fixtureScript=`window.turnstile={render(node,o){node.textContent='تحقق محلي للاختبار فقط';o.callback('local-synthetic-challenge');return 0;},remove(){},reset(){}};`;
export async function startProject(port=0,{members=false,built=false}={}){
 const bundled=await build({stdin:{contents:localEntry,resolveDir:`${root}worker`},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
 const mf=new Miniflare({modules:[{type:'ESModule',path:`${root}worker/local-fixture.js`,contents:bundled.outputFiles[0].text}],modulesRoot:`${root}worker`,compatibilityDate:'2026-08-06',d1Databases:['DB'],bindings:{MEMBERS_ENABLED:members?'true':'false',COMMUNITY_MODE:'complete',SUBMISSIONS_ENABLED:'true',PRIVACY_NOTICE_URL:'https://local.example.invalid/privacy.html',RATE_KEY:'local-fixture-only-not-a-production-key'},assets:{directory:`${root}admin`,binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true},assetConfig:{html_handling:'none',not_found_handling:'none'}}});
 const db=await mf.getD1Database('DB');
 await db.batch(readFileSync(`${root}worker/schema.sql`,'utf8').replace(/--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(s=>db.prepare(s)));
 const site=readFileSync(`${root}site/index.html`,'utf8').replace('window.RP_SITE_KEY = ""; window.RP_PRIVACY_URL = "";', 'window.RP_SITE_KEY = "local-fixture"; window.RP_PRIVACY_URL = "/privacy.html";').replace('</head>','<script src="/local-challenge.js"></script></head>').replace(/<body\b[^>]*>/,tag=>tag+banner);
 if(!site.includes('RP_SITE_KEY = "local-fixture"')) throw Error('Build the bundled local visitor page first');
 const community=readFileSync(`${root}site/community.js`,'utf8');
 const fileMap=new Map([['/', ['text/html; charset=utf-8',site]],['/community.js',['text/javascript; charset=utf-8',community]],['/local-challenge.js',['text/javascript; charset=utf-8',fixtureScript]],['/privacy.html',['text/html; charset=utf-8','<html lang="ar" dir="rtl"><meta charset="utf-8"><title>اختبار محلي</title><p>نسخة اختبار محلية فقط. استخدم بيانات تجريبية.</p></html>']]]);
 for(const file of ['ui.js','ui.css','locale-en.js','maps.js']) fileMap.set('/'+file,[file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',readFileSync(`${root}admin/${file}`,'utf8')]);
 fileMap.set('/park-sort.js',['text/javascript; charset=utf-8',readFileSync(`${root}site/park-sort.cjs`,'utf8')]);
 fileMap.set('/park-facts.js',['text/javascript; charset=utf-8',readFileSync(`${root}site/park-facts.cjs`,'utf8')]);
 fileMap.set('/analytics.js',['text/javascript; charset=utf-8',readFileSync(`${root}site/analytics.js`,'utf8')]);
 const server=http.createServer(async (req,res)=>{try{
  const local=`http://${req.headers.host}`;
  if(![`127.0.0.1:${server.address().port}`,`localhost:${server.address().port}`].includes(req.headers.host)){res.writeHead(403).end();return;}
  const url=new URL(req.url,local);
  if(built&&!url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/local-')){try{let path=url.pathname==='/'?'index.html':url.pathname.slice(1);if(path.endsWith('/'))path+='index.html';if(path.includes('..'))throw Error();let bytes=readFileSync(`${root}dist/${path}`);if(path==='index.html')bytes=Buffer.from(bytes.toString().replace('</head>','<script src="/local-challenge.js"></script></head>'));res.writeHead(200,{'Cache-Control':path==='sw.js'?'no-cache':'public, max-age=14400','Content-Type':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':path.endsWith('.webmanifest')?'application/manifest+json':'text/html; charset=utf-8'}).end(bytes);return;}catch{}}
  const file=fileMap.get(url.pathname);
  if(file){res.writeHead(200,{'Content-Type':file[0]}).end(file[1]);return;}
  if(url.pathname==='/cdn-cgi/access/logout'){res.writeHead(302,{'Set-Cookie':'rp_local_owner=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict','Location':'/'}).end();return;}
  if(url.pathname==='/local-owner'){
    res.writeHead(302,{'Set-Cookie':'rp_local_owner=yes; Path=/; HttpOnly; SameSite=Strict','Location':'/admin'}).end();return;
  }
  const headers=new Headers(); for(const key of ['host','content-type','content-length','origin','cookie']) if(req.headers[key]) headers.set(key,req.headers[key]);
  headers.set('CF-Connecting-IP','192.0.2.1');
  if(req.headers.cookie?.split(/;\s*/).includes('rp_local_owner=yes')) headers.set('X-Loopback-Role','owner');
  const data=[];for await(const part of req)data.push(part);
  const out=await mf.dispatchFetch(url.href,{method:req.method,headers,...(data.length?{body:Buffer.concat(data)}:{})});
  if(url.pathname==='/admin'&&out.ok){const h=Object.fromEntries(out.headers);delete h['content-length'];res.writeHead(out.status,h).end((await out.text()).replace(/<body\b[^>]*>/,tag=>tag+banner.replace(/ style="[^"]*"/,' class="bg-amber-100 text-center p-2"')));return;}
  const responseHeaders=Object.fromEntries(out.headers);if(out.headers.getSetCookie().length)responseHeaders['set-cookie']=out.headers.getSetCookie();res.writeHead(out.status,responseHeaders);res.end(Buffer.from(await out.arrayBuffer()));
 }catch{res.writeHead(500).end('Local fixture error');}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {url:`http://127.0.0.1:${server.address().port}`,db,close:async()=>{await new Promise(r=>server.close(r)); await mf.dispose();}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const demo=await startProject(Number(process.env.PORT||8787));
 console.log(`Visitor: ${demo.url}/\nLocal demo owner: ${demo.url}/local-owner`);
 process.on('SIGINT',async()=>{await demo.close();process.exit(0);});
}
