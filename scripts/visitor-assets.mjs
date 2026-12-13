import {readFile,writeFile,mkdir,cp,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build,transform} from 'esbuild';
import {canonicalDistrict} from './districts.mjs';

// Keep the existing globals: community.js shares the map's lexical state.
export async function optimizeVisitor({html,root,out}) {
  // Legacy Google review bodies are never rendered: current visitor reviews come from the API.
  // Keep the source archive, rating and review counts; omit unused bodies from the shipped bundle.
  let catalogMatches=0;
  html=html.replace(/^(\s*const INITIAL_PARKS\s*=\s*)(\[.*\]);\r?$/m,(_,declaration,raw)=>{
    catalogMatches++;const parks=JSON.parse(raw).map(({liveReviews,...park})=>canonicalDistrict(park));
    return declaration+JSON.stringify(parks).replaceAll('<','\\u003c')+';';
  });
  if(catalogMatches!==1)throw Error('Expected one embedded visitor catalogue.');
  html=html.replace('</header>','<nav class="rp-preferences" aria-label="اللغة والمظهر"><button type="button" id="languageToggle">English</button><button type="button" id="themeToggle" aria-pressed="false">☾ الوضع الداكن</button></nav></header>');
  const assets=resolve(out,'assets');await mkdir(assets,{recursive:true});
  const emit=async(name,extension,contents)=>{
    const hash=createHash('sha256').update(contents).digest('hex').slice(0,12),path=`/assets/${name}.${hash}.${extension}`;
    await writeFile(resolve(out,path.slice(1)),contents);return path;
  };
  const cssPath=resolve(assets,'visitor.css');
  execFileSync(process.execPath,[resolve(root,'node_modules/tailwindcss/lib/cli.js'),'-i',resolve(root,'site/tailwind.css'),'-o',cssPath,'--config',resolve(root,'tailwind.config.cjs'),'--minify'],{cwd:root,stdio:'pipe'});
  const css=await readFile(cssPath,'utf8'),styleUrl=await emit('visitor','css',css);
  await unlink(cssPath);
  html=html.replace('<script src="https://cdn.tailwindcss.com/3.4.17"></script>',`<link rel="stylesheet" href="${styleUrl}">`);
  const community=await readFile(resolve(root,'site/community.js'),'utf8');
  const iconNames=[...new Set([...((html+community).matchAll(/data-lucide="([a-z-]+)"/g)),...html.matchAll(/icon:\s*'([a-z-]+)'/g)].map(m=>m[1]))].sort();
  const pascal=s=>s.split('-').map(p=>p[0].toUpperCase()+p.slice(1)).join('');
  const names=iconNames.map(pascal);
  const entry=`import {createElement,${names.join(',')}} from 'lucide';
const icons={${names.join(',')}};
window.lucide={createIcons(){for(const el of document.querySelectorAll('i[data-lucide]')){
const name=el.getAttribute('data-lucide'),key=name.split('-').map(p=>p[0].toUpperCase()+p.slice(1)).join(''),node=icons[key];
if(!node){console.warn('Unknown icon: '+name);continue;}
const [tag,attrs,children]=node,own=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));
el.replaceWith(createElement([tag,{...attrs,...own,class:'lucide lucide-'+name+' '+(own.class||''),'aria-hidden':'true'},children]));
}}};`;
  const bundle=await build({stdin:{contents:entry,resolveDir:root,sourcefile:'visitor-icons.js'},bundle:true,write:false,minify:true,charset:'utf8',format:'iife',target:'es2022',banner:{js:'/*! Lucide 0.460.0 — ISC License; see /vendor/lucide-LICENSE */'}});
  const iconsUrl=await emit('icons','js',bundle.outputFiles[0].text);
  html=html.replace('https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',iconsUrl);
  await mkdir(resolve(out,'vendor'),{recursive:true});
  await cp(resolve(root,'admin/vendor/leaflet'),resolve(out,'vendor/leaflet'),{recursive:true});
  await cp(resolve(root,'node_modules/lucide/LICENSE'),resolve(out,'vendor/lucide-LICENSE'));
  html=html.replaceAll('https://unpkg.com/leaflet@1.9.4/dist/','/vendor/leaflet/');
  let main='';
  html=html.replace(/<script>([\s\S]*?)<\/script>/g,(tag,code)=>{
    if(code.includes('window.RP_API_BASE = '))return tag;
    main+=code+'\n';return '';
  });
  const minified=await transform(main,{minifyWhitespace:true,minifySyntax:true,minifyIdentifiers:false,charset:'utf8',target:'es2022'});
  const mainUrl=await emit('map','js',minified.code);
  html=html.replace('<script src="analytics.js"></script>',`<script src="${mainUrl}"></script><script src="/analytics.js"></script>`);
  html=html.replace('src="community.js"','src="/community.js"');
  html=html.replace(/<script src="([^"]+)"><\/script>/g,'<script defer src="$1"></script>');
  console.log(`Visitor assets: compiled CSS ${css.length} bytes; ${iconNames.length} icons in ${bundle.outputFiles[0].contents.length} bytes; local Leaflet; deferred map script.`);
  return html;
}
