/* Public app shell only. API, account, admin, challenges and third-party map tiles never enter Cache Storage. */
const CACHE='rp-public-__VERSION__',PRECACHE=__PRECACHE__;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PRECACHE.map(path=>new Request(path,{cache:'reload'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('rp-public-')&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
const publicPage=path=>path==='/'||path==='/offline.html'||path==='/privacy'||path==='/privacy.html'||/^\/(en\/)?parks\/(?:[a-z0-9-]+\/?)?$/.test(path);
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/admin'))return;
  if(request.mode==='navigate'&&publicPage(url.pathname)) {
    event.respondWith((async()=>{const cache=await caches.open(CACHE),key=url.origin+url.pathname;try{const response=await fetch(request);if(response.ok){await cache.put(key,response.clone());const pages=(await cache.keys()).filter(r=>publicPage(new URL(r.url).pathname)&&!PRECACHE.includes(new URL(r.url).pathname));while(pages.length>20)await cache.delete(pages.shift());}return response;}catch{return await cache.match(key)||await cache.match('/offline.html')||new Response('Offline',{status:503});}})());return;
  }
  if(PRECACHE.some(path=>url.pathname===path)||url.pathname.startsWith('/assets/'))event.respondWith((async()=>{const cache=await caches.open(CACHE),saved=await cache.match(request);if(saved)return saved;const response=await fetch(request);if(response.ok){await cache.put(request,response.clone());const assets=(await cache.keys()).filter(r=>new URL(r.url).pathname.startsWith('/assets/'));while(assets.length>60)await cache.delete(assets.shift());}return response;})());
});
