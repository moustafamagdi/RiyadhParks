import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export async function preparePwa({root,out,key,members}) {
  for(const file of ['app.js','app.css','social.js','navigation.js'])await writeFile(resolve(out,file),await readFile(resolve(root,'site',file)));
  await mkdir(resolve(out,'icons'),{recursive:true});
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="100" fill="#087449"/><path d="M256 94L130 280h66l-49 68h86v70h46v-70h86l-49-68h66Z" fill="#fff"/></svg>');
  for(const size of [180,192,512])await sharp(svg).resize(size,size).png().toFile(resolve(out,`icons/park-${size}.png`));
  const manifest={id:'/',name:'دليل حدائق الرياض | Riyadh Parks Guide',short_name:'Riyadh Parks',description:'اكتشف حدائق الرياض واحفظ حدائقك المفضلة. Explore Riyadh parks and save your favorites.',lang:'ar',dir:'rtl',start_url:'/?source=pwa',scope:'/',display:'standalone',background_color:'#f5faf7',theme_color:'#087449',categories:['travel','lifestyle'],icons:[192,512].map(size=>({src:`/icons/park-${size}.png`,sizes:`${size}x${size}`,type:'image/png',purpose:'any maskable'}))};
  await writeFile(resolve(out,'manifest.webmanifest'),JSON.stringify(manifest));
  const config=`<script>window.RP_MEMBERS_ENABLED=${members};window.RP_SITE_KEY=${JSON.stringify(key)};</script>`;
  const head='<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/park-180.png"><meta name="theme-color" content="#087449"><link rel="stylesheet" href="/app.css">'+config+'<script src="/park-page-ids.js" defer></script><script src="/app.js" defer></script><script src="/social.js" defer></script><script src="/navigation.js" defer></script>';
  const toolbar='<nav class="rp-app-tools" aria-label="Favorites, achievements, leaderboard and installation" data-original-content><button id="rpFavorites" type="button">المفضلة</button><button id="rpAccount" type="button">إنجازاتي</button><button id="rpLeaderboard" type="button">المتصدرون</button><button id="rpNotifications" type="button">الإشعارات</button><button id="rpTrips" type="button">طلعة مع الأصدقاء</button><button id="rpShare" type="button">مشاركة</button><button id="rpInstall" type="button" hidden>تثبيت التطبيق</button></nav>';
  return {head,toolbar};
}

export const PUBLIC_ASSETS=['/app.js','/app.css','/social.js','/navigation.js','/ui.js','/ui.css','/locale-en.js','/maps.js','/community.js','/analytics.js','/seo.js','/seo.css','/park-facts.js','/park-sort.js','/park-page-ids.js'];
// A new HTML document must never combine old HTTP-cached code with new markup.
// Content revisions also work while an older service worker awaits activation.
export async function revisionPublicAssets(out){
  const versions=new Map();
  for(const path of PUBLIC_ASSETS)versions.set(path,createHash('sha256').update(await readFile(resolve(out,path.slice(1)))).digest('hex').slice(0,16));
  for(const file of (await readdir(out,{recursive:true})).filter(f=>f.endsWith('.html'))){
    const path=resolve(out,file),html=await readFile(path,'utf8');
    const updated=html.replace(/\b(src|href)="(\/[^"?]+)(?:\?v=[a-f0-9]+)?"/g,(match,attribute,url)=>versions.has(url)?`${attribute}="${url}?v=${versions.get(url)}"`:match);
    if(updated!==html)await writeFile(path,updated);
  }
  return [...versions].map(([path,version])=>path+'?v='+version);
}

export async function finishPwa({root,out}) {
  // Reserve the final navigation geometry in HTML, before deferred app startup.
  for(const file of (await readdir(out,{recursive:true})).filter(f=>f.endsWith('.html'))){
    const path=resolve(out,file);let html=await readFile(path,'utf8');
    if(!html.includes('class="rp-app-tools"')||!html.includes('</header>'))continue;
    let notifications='';
    html=html.replace(/<button id="rpNotifications"[^>]*>[\s\S]*?<\/button>/,tag=>{notifications=tag;return '';});
    html=html.replace('</header>',`<div class="rp-header-dock">${notifications}<button type="button" class="rp-more">${html.includes('<html lang="en"')?'More':'المزيد'}</button></div></header>`);
    html=html.replace('</body>','<nav class="rp-primary-nav" data-original-content></nav></body>');
    await writeFile(path,html);
  }
  const revisioned=await revisionPublicAssets(out);
  const files=await readdir(resolve(out,'assets'));
  const precache=['/','/offline.html',...PUBLIC_ASSETS,...revisioned,'/vendor/leaflet/leaflet.js','/vendor/leaflet/leaflet.css',...files.map(f=>'/assets/'+f)];
  const source=await readFile(resolve(root,'site/sw.js'),'utf8'),hasher=createHash('sha256').update(source);
  for(const path of precache)hasher.update(await readFile(resolve(out,path==='/'?'index.html':path.slice(1).split('?')[0])));
  await writeFile(resolve(out,'sw.js'),source.replace('__VERSION__',hasher.digest('hex').slice(0,16)).replace('__PRECACHE__',JSON.stringify(precache)));
  await writeFile(resolve(out,'_routes.json'),JSON.stringify({version:1,include:['/api/member/*'],exclude:[]}));
}
