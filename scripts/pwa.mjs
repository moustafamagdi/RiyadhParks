import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import sharp from 'sharp';

export async function preparePwa({root,out,key,members}) {
  const bundle=await build({stdin:{contents:"import {startRegistration,startAuthentication} from '@simplewebauthn/browser';window.RPPasskeys={startRegistration,startAuthentication};",resolveDir:root},bundle:true,write:false,minify:true,format:'iife',target:'es2022'});
  const bytes=bundle.outputFiles[0].contents,hash=createHash('sha256').update(bytes).digest('hex').slice(0,12),passkeys=`/assets/passkeys.${hash}.js`;
  await writeFile(resolve(out,passkeys.slice(1)),bytes);
  for(const file of ['app.js','app.css'])await writeFile(resolve(out,file),await readFile(resolve(root,'site',file)));
  await mkdir(resolve(out,'icons'),{recursive:true});
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="100" fill="#087449"/><path d="M256 94L130 280h66l-49 68h86v70h46v-70h86l-49-68h66Z" fill="#fff"/></svg>');
  for(const size of [180,192,512])await sharp(svg).resize(size,size).png().toFile(resolve(out,`icons/park-${size}.png`));
  const manifest={id:'/',name:'دليل حدائق الرياض | Riyadh Parks Guide',short_name:'Riyadh Parks',description:'اكتشف حدائق الرياض واحفظ حدائقك المفضلة. Explore Riyadh parks and save your favorites.',lang:'ar',dir:'rtl',start_url:'/?source=pwa',scope:'/',display:'standalone',background_color:'#f5faf7',theme_color:'#087449',categories:['travel','lifestyle'],icons:[192,512].map(size=>({src:`/icons/park-${size}.png`,sizes:`${size}x${size}`,type:'image/png',purpose:'any maskable'}))};
  await writeFile(resolve(out,'manifest.webmanifest'),JSON.stringify(manifest));
  const config=`<script>window.RP_MEMBERS_ENABLED=${members};window.RP_SITE_KEY=${JSON.stringify(key)};window.RP_PASSKEY_URL=${JSON.stringify(passkeys)};</script>`;
  const head='<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/park-180.png"><meta name="theme-color" content="#087449"><link rel="stylesheet" href="/app.css">'+config+'<script src="/app.js" defer></script>';
  const toolbar='<nav class="rp-app-tools" aria-label="Favorites, achievements and installation" data-original-content><button id="rpFavorites" type="button">المفضلة</button><button id="rpAccount" type="button">إنجازاتي</button><button id="rpInstall" type="button">تثبيت التطبيق</button></nav>';
  return {head,toolbar};
}

export async function finishPwa({root,out}) {
  const files=await readdir(resolve(out,'assets'));
  const precache=['/','/offline.html','/app.js','/app.css','/ui.js','/ui.css','/locale-en.js','/maps.js','/community.js','/analytics.js','/seo.js','/seo.css','/vendor/leaflet/leaflet.js','/vendor/leaflet/leaflet.css',...files.filter(f=>!f.startsWith('passkeys.')).map(f=>'/assets/'+f)];
  const source=await readFile(resolve(root,'site/sw.js'),'utf8'),hasher=createHash('sha256').update(source);
  for(const path of precache)hasher.update(await readFile(resolve(out,path==='/'?'index.html':path.slice(1))));
  await writeFile(resolve(out,'sw.js'),source.replace('__VERSION__',hasher.digest('hex').slice(0,16)).replace('__PRECACHE__',JSON.stringify(precache)));
  await writeFile(resolve(out,'_routes.json'),JSON.stringify({version:1,include:['/api/member/*'],exclude:[]}));
}
