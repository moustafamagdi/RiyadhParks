import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {canonicalDistrict} from './districts.mjs';
import parkFacts from '../site/park-facts.cjs';

export const ORIGIN='https://riyadhparks.com';
export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const featureNames={walking:['مسارات مشي','Walking paths'],kids:['ألعاب أطفال','Playground'],cycling:['مسار دراجات','Cycling path'],sports:['ملاعب رياضية','Sports courts'],water:['بحيرة أو نوافير','Lake or fountains'],restrooms:['دورات مياه','Restrooms'],parking:['مواقف سيارات','Parking'],food:['مقاهٍ أو أكشاك','Cafés or kiosks'],accessible:['مهيأة لذوي الإعاقة','Accessible'],...parkFacts.labels};

export function mergeCatalog(base,overlay={}) {
  const byId=new Map(base.map(p=>[p.id,{...p}]));
  for(const p of overlay.addedParks||[])if(/^[a-z0-9-]+$/.test(p.id))byId.set(p.id,{...p});
  for(const [id,fields] of Object.entries(overlay.overrides||{}))if(byId.has(id))Object.assign(byId.get(id),fields,{id});
  return [...byId.values()].filter(p=>/^[a-z0-9-]+$/.test(p.id)&&p.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)).map(canonicalDistrict);
}

async function translator(root) {
  const phrases=JSON.parse(await readFile(resolve(root,'locales/catalog-en.json'),'utf8'));
  for(const line of (await readFile(resolve(root,'locales/en.txt'),'utf8')).split(/\r?\n/)) {
    const i=line.indexOf('|');if(i>0)phrases[line.slice(0,i)]=line.slice(i+1).replaceAll('\\u0020',' ');
  }
  const fragments=Object.entries(phrases).filter(([a])=>a.length>1&&/[\u0600-\u06ff]/.test(a)).sort((a,b)=>b[0].length-a[0].length).map(([a,b])=>[new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'u'),b]);
  return value=>{
    const s=String(value??'');if(phrases[s])return phrases[s];
    const municipal=s.match(/^حديقة عامة مسجلة في أمانة منطقة الرياض بمساحة ([\d,]+) م²\.$/);
    if(municipal)return `Public park listed by Riyadh Municipality, covering ${municipal[1]} m².`;
    let rest=s,out='';
    while(rest){let at=-1,match;for(const [rx,en] of fragments){const m=rx.exec(rest);if(m&&(at<0||m.index<at)){at=m.index;match=[m[0],en];if(at===0)break;}}
      if(at<0){out+=rest;break;}out+=rest.slice(0,at)+match[1];rest=rest.slice(at+match[0].length);
    }
    return out.replace(/([\d,.]+)\s*م²/g,'$1 m²').replace(/([\d.]+)\s*ريال/g,'SAR $1').replace(/السبت:/g,'Saturday:').replace(/(\d)\s*ص(?=\s|$|[)–—])/g,'$1 AM').replace(/(\d)\s*م(?=\s|$|[)–—])/g,'$1 PM');
  };
}

export function seoHead({title,description,path,alternate}) {
  return `<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><link rel="canonical" href="${ORIGIN}${path}"><link rel="alternate" hreflang="ar" href="${ORIGIN}${alternate.ar}"><link rel="alternate" hreflang="en" href="${ORIGIN}${alternate.en}"><link rel="alternate" hreflang="x-default" href="${ORIGIN}${alternate.ar}"><meta property="og:type" content="website"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${ORIGIN}${path}"><meta name="twitter:card" content="summary">`;
}

export async function buildSeo({root,out,api,overlay={},pwa={head:"",toolbar:""}}) {
  const t=await translator(root),base=JSON.parse(await readFile(resolve(root,'admin/parks-base.json'),'utf8'));
  const parks=mergeCatalog(base,overlay),urls=[];
  const urlFor=(p,en)=>`${en?'/en':''}/parks/${p.id}/`;
  const display=(p,en,key)=>String(en?(p[key+'En']||t(p[key])):p[key]??'');
  const shell=({en,path,alternate,title,description,body,structured,parkId})=>{
    const brand=en?'Riyadh Parks Guide':'دليل حدائق الرياض';
    return `<!doctype html><html lang="${en?'en':'ar'}" dir="${en?'ltr':'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${seoHead({title,description,path,alternate})}${pwa.head}<link rel="stylesheet" href="/seo.css"><script src="/park-facts.js" defer></script><script src="/seo.js" defer></script>${structured?`<script type="application/ld+json">${json(structured)}</script>`:''}</head><body${parkId?` data-park-id="${escapeHtml(parkId)}"`:''}><header><a class="brand" href="/${en?'?lang=en':''}">${brand}</a><nav aria-label="${en?'Main navigation':'التنقل الرئيسي'}"><a href="/${en?'?lang=en':''}">${en?'Interactive map':'الخريطة التفاعلية'}</a><a href="${en?'/en':''}/parks/">${en?'All parks':'كل الحدائق'}</a><a lang="${en?'ar':'en'}" hreflang="${en?'ar':'en'}" href="${en?alternate.ar:alternate.en}">${en?'العربية':'English'}</a><button id="seoTheme" type="button">${en?'Change theme':'تغيير المظهر'}</button></nav>${pwa.toolbar}</header><main>${body}</main><footer><a href="/privacy${en?'?lang=en':''}">${en?'Privacy and contact':'الخصوصية والتواصل'}</a><p>${en?'An independent guide. Check current opening hours, admission and facilities before visiting.':'دليل مستقل. تأكد من المواعيد والرسوم وحالة المرافق قبل الزيارة.'}</p></footer><script>window.RP_API_BASE=${json(api)};window.RP_PAGE_PARK=${json(parkId?(()=>{const p=parks.find(p=>p.id===parkId);return {...p,...Object.fromEntries(['name','district','region','description','hoursText','feeText'].map(k=>[k+'En',display(p,true,k)]))};})():null)};</script><script src="/analytics.js"></script>${parkId?`<script>window.RPAnalytics?.track('park_open',${json(parkId)});</script>`:''}</body></html>`;
  };
  for(const en of [false,true]) {
    const indexPath=`${en?'/en':''}/parks/`,alternate={ar:'/parks/',en:'/en/parks/'};
    const groups=new Map();for(const p of parks){const d=display(p,en,'district');if(!groups.has(d))groups.set(d,[]);groups.get(d).push(p);}
    const title=en?'Parks in Riyadh by district | Riyadh Parks Guide':'حدائق الرياض حسب الحي | دليل حدائق الرياض';
    const description=en?'Browse Riyadh parks by district. Find park facilities, admission information and directions, or explore the interactive map.':'تصفح حدائق الرياض حسب الحي، وتعرف على المرافق ومعلومات الدخول والاتجاهات، أو استكشف الحدائق على الخريطة التفاعلية.';
    const body=`<h1>${en?'Parks in Riyadh':'حدائق الرياض'}</h1><p class="intro">${description}</p><p>${parks.length} ${en?'parks in the directory':'حديقة في الدليل'}</p><div class="districts">${[...groups].sort(([a],[b])=>a.localeCompare(b,en?'en':'ar')).map(([district,list])=>`<section><h2>${escapeHtml(district)}</h2><ul>${list.sort((a,b)=>display(a,en,'name').localeCompare(display(b,en,'name'),en?'en':'ar')).map(p=>`<li><a href="${urlFor(p,en)}">${escapeHtml(display(p,en,'name'))}</a></li>`).join('')}</ul></section>`).join('')}</div>`;
    await mkdir(resolve(out,indexPath.slice(1)),{recursive:true});await writeFile(resolve(out,indexPath.slice(1),'index.html'),shell({en,path:indexPath,alternate,title,description,body}));urls.push(indexPath);
    for(const p of parks) {
      const name=display(p,en,'name'),district=display(p,en,'district'),region=display(p,en,'region');
      const description=display(p,en,'description'),path=urlFor(p,en),alternate={ar:urlFor(p,false),en:urlFor(p,true)};
      const title=en?`${name} — ${district}, Riyadh | Riyadh Parks Guide`:`${name} — ${district} | دليل حدائق الرياض`;
      const meta=(en?`${name} in ${district}, Riyadh. ${description}`:`${name} في ${district} بالرياض. ${description}`).slice(0,165);
      const {amenities,fence,surface,shade}=parkFacts.read(p);
      const features=[...amenities,fence,surface,shade].filter(k=>Object.hasOwn(featureNames,k));
      const facts=[[en?'District':'الحي',district],[en?'Area':'المنطقة',region],[en?'Admission':'الدخول',display(p,en,'feeText')||(p.isFree?(en?'Free entry':'دخول مجاني'):(en?'Check admission fees':'تحقق من رسوم الدخول'))],[en?'Opening information':'معلومات المواعيد',p.hours24?(en?'Listed as open 24 hours; confirm before visiting':'مسجلة كمفتوحة 24 ساعة؛ تحقق قبل الزيارة'):display(p,en,'hoursText')]];
      const map=`https://www.google.com/maps/dir/?api=1&destination=${Number(p.lat)},${Number(p.lng)}`;
      const nearby=parks.filter(n=>n.id!==p.id&&n.district===p.district).slice(0,6);
      const body=`<nav class="breadcrumb" aria-label="${en?'Breadcrumb':'مسار الصفحة'}"><a href="${indexPath}">${en?'All parks':'كل الحدائق'}</a> / ${escapeHtml(name)}</nav><article><p class="eyebrow">${escapeHtml(district)} · ${escapeHtml(region)}</p><div class="rp-detail-heading"><h1 data-park-field="name">${escapeHtml(name)}</h1><button type="button" class="rp-favorite-button" data-rp-favorite="${escapeHtml(p.id)}" aria-pressed="false" aria-label="${en?'Save park':'حفظ الحديقة'}">♡</button></div><p class="intro" data-park-field="description">${escapeHtml(description)}</p><div class="actions rp-detail-actions"><a class="primary" data-analytics-park="${escapeHtml(p.id)}" href="${escapeHtml(map)}" target="_blank" rel="noopener noreferrer">${en?'Get directions':'الاتجاهات إلى الحديقة'}</a><a href="/?park=${encodeURIComponent(p.id)}&lang=${en?'en':'ar'}">${en?'Show on interactive map':'عرض على الخريطة التفاعلية'}</a><a href="/?action=review&park=${encodeURIComponent(p.id)}&lang=${en?'en':'ar'}">${en?'Rate this park':'قيّم الحديقة'}</a></div><button type="button" class="rp-visit-link" data-original-content data-rp-visit="${escapeHtml(p.id)}">${en?'Visited? Share what you saw':'زرت الحديقة؟ شارك معلوماتك'}</button><section><h2>${en?'Plan your visit':'معلومات الزيارة'}</h2><dl>${facts.filter(([,v])=>v).map(([label,v])=>`<div><dt>${label}</dt><dd data-park-fact="${facts.findIndex(f=>f[0]===label)}">${escapeHtml(v)}</dd></div>`).join('')}</dl></section><section><h2>${en?'Listed facilities':'المرافق المسجلة'}</h2><ul class="features" id="rpDetailFeatures">${features.map(k=>`<li>${featureNames[k][en?1:0]}</li>`).join('')}</ul></section><p id="rpDetailFreshness" role="status"></p><p class="note">${en?'Opening hours, fees and facilities may change. Confirm before visiting.':'المواعيد والرسوم والمرافق قد تتغير. تحقق قبل الزيارة.'}</p><p><a href="/?action=correction&park=${encodeURIComponent(p.id)}&lang=${en?'en':'ar'}">${en?'Suggest a correction':'اقتراح تصحيح'}</a></p></article>${nearby.length?`<section><h2>${en?'More parks in this district':'حدائق أخرى في نفس الحي'}</h2><ul>${nearby.map(n=>`<li><a href="${urlFor(n,en)}">${escapeHtml(display(n,en,'name'))}</a></li>`).join('')}</ul></section>`:''}`;
      const structured={'@context':'https://schema.org','@type':'Park','@id':ORIGIN+path,name,...(p.searchAliases?.length?{alternateName:p.searchAliases}:{}),description,url:ORIGIN+path,geo:{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng},address:{'@type':'PostalAddress',addressLocality:'Riyadh',addressCountry:'SA',streetAddress:district}};
      await mkdir(resolve(out,path.slice(1)),{recursive:true});await writeFile(resolve(out,path.slice(1),'index.html'),shell({en,path,alternate,title,description:meta,body,structured,parkId:p.id}));urls.push(path);
    }
  }
  const sitemap=['/',...urls].map(path=>`<url><loc>${ORIGIN}${escapeHtml(path)}</loc></url>`).join('');
  await writeFile(resolve(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemap}</urlset>`);
  // Legacy English entry points lead to the indexed directory, not a duplicate page.
  await writeFile(resolve(out,'_redirects'),'/en /en/parks/ 301\n/en/ /en/parks/ 301\n');
  await writeFile(resolve(out,'robots.txt'),`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  await writeFile(resolve(out,'404.html'),`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الصفحة غير موجودة | دليل حدائق الرياض</title><link rel="stylesheet" href="/seo.css"></head><body><main><h1>الصفحة غير موجودة / Page not found</h1><p><a href="/parks/">دليل الحدائق / Park directory</a></p><a href="/">الخريطة / Map</a></main></body></html>`);
  console.log(`SEO: ${parks.length} parks, ${urls.length} Arabic/English directory and detail pages; overlay revision ${overlay.version??'base'}.`);
  const labels=parks.map(p=>[p.id,{
    name:display(p,false,'name'),nameEn:display(p,true,'name'),
    district:display(p,false,'district'),districtEn:display(p,true,'district')
  }]);
  return {parks,urls,labels};
}
