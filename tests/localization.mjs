import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {mkdir} from 'node:fs/promises';
const demo=await startProject();
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--ignore-certificate-errors']});
try {
  const visitor=await browser.newPage({viewport:{width:390,height:900},isMobile:true,hasTouch:true});
  visitor.setDefaultTimeout(12000);
  await visitor.route(/arcgisonline\.com|overpass|openstreetmap\.org/,route=>route.abort());
  await visitor.goto(demo.url);
  await visitor.getByRole('heading',{name:'دليل حدائق الرياض',exact:true}).waitFor();
  await visitor.locator('#searchInput').fill('Fairouz');
  await visitor.getByRole('heading',{name:'حديقة الفيروز',exact:true}).waitFor();
  await tool(visitor,'languageToggle');
  await visitor.getByRole('heading',{name:'Riyadh Parks Guide',exact:true}).waitFor();
  await visitor.getByRole('heading',{name:'Al Fairouz Park',exact:true}).waitFor();
  assert.equal(await visitor.locator('html').getAttribute('dir'),'ltr');
  assert.equal(await visitor.locator('#searchInput').inputValue(),'Fairouz');
  const missing=await visitor.evaluate(()=>state.parks.flatMap(p=>['name','district','description','hoursText','feeText'].filter(k=>/[\u0600-\u06ff]/.test(window.RPUI.english(p[k]))).map(k=>({id:p.id,key:k,value:window.RPUI.english(p[k])}))));
  assert.deepEqual(missing,[],'Every base park must have English presentation content');
  assert.deepEqual(await visitor.evaluate(()=>[
    RPUI.parkValue({description:'وصف متكرر',descriptionEn:'First translation'},'description'),
    RPUI.parkValue({description:'وصف متكرر',descriptionEn:'Second translation'},'description'),
  ]),['First translation','Second translation'],'Per-park translations must not affect another park sharing the same original text');
  await tool(visitor,'themeToggle');
  await visitor.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await visitor.reload();await visitor.getByRole('heading',{name:'Riyadh Parks Guide',exact:true}).waitFor();
  assert.equal(await visitor.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await visitor.locator('#map').getAttribute('data-map-palette'),'dark');
  await visitor.getByRole('button',{name:'Map',exact:true}).first().waitFor({state:'attached'});
  await tool(visitor,'communityBtn');await visitor.getByRole('textbox',{name:'Park name',exact:true}).fill('Test Park');await visitor.getByRole('textbox',{name:'District',exact:true}).fill('Test District');await visitor.getByRole('button',{name:'Next',exact:true}).click();
  await visitor.getByRole('heading',{name:'Contribute to Riyadh Parks Guide'}).waitFor();
  await visitor.getByRole('button',{name:'Use my current location',exact:true}).waitFor();
  const picker=visitor.getByRole('region',{name:'Choose the park location',exact:true});
  await picker.getByRole('button',{name:'Satellite',exact:true}).click();
  assert.equal(await picker.getAttribute('data-basemap'),'satellite');
  assert.equal(await picker.getAttribute('data-map-palette'),'natural');
  assert.ok(await picker.locator('img[src*="World_Imagery"]').count());
  assert.equal(await picker.locator('.leaflet-tile').first().evaluate(e=>getComputedStyle(e).filter),'none','Satellite imagery must never be inverted in dark mode');
  await picker.getByRole('button',{name:'Map',exact:true}).click();
  assert.equal(await picker.getAttribute('data-map-palette'),'dark');
  assert.equal(await visitor.getByRole('dialog').getByRole('combobox',{name:'Region',exact:true,includeHidden:true}).inputValue(),'وسط الرياض','Translated options must retain canonical Arabic values');
  const untranslated=await visitor.evaluate(()=>{
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const left=[];let node;
    while((node=walker.nextNode())){const p=node.parentElement;if(!p||p.closest('script,style,textarea,[data-original-content],.rp-preferences,[role=note]')||!p.getClientRects().length)continue;if(/[\u0600-\u06ff]/.test(node.textContent)&&node.textContent.trim()!=='تحقق محلي للاختبار فقط')left.push(node.textContent.trim());}return [...new Set(left)];
  });
  assert.deepEqual(untranslated,[],'English contribution form must not leave Arabic interface labels');
  const owner=await browser.newPage({viewport:{width:1100,height:900}});owner.setDefaultTimeout(12000);owner.on('dialog',d=>d.accept());
  await owner.goto(demo.url+'/local-owner');await tool(owner,'languageToggle');
  await owner.getByRole('heading',{name:'Riyadh Parks Admin',exact:true}).waitFor();
  await owner.locator('.tab-btn[data-tab=editor]').click();await owner.locator('#parkSearch').fill('Fairouz');
  await owner.locator('#parkResults button').filter({hasText:'Al Fairouz Park'}).click();
  await owner.getByLabel('English name',{exact:true}).fill('Fairouz Garden English Demo');
  await owner.getByLabel('Description in English',{exact:true}).fill('A neighborhood park with walking paths and playgrounds.');
  await owner.getByRole('button',{name:'Edit park location on map',exact:true}).click();
  const ownerMap=owner.getByRole('region',{name:'Edit the park location',exact:true});
  await ownerMap.getByRole('button',{name:'Satellite',exact:true}).click();assert.equal(await ownerMap.getAttribute('data-basemap'),'satellite');
  const saved=owner.waitForResponse(r=>r.url().endsWith('/parks/al-fairouz-awali')&&r.request().method()==='PUT');
  await owner.getByRole('button',{name:'Save changes',exact:true}).click();assert.ok((await (await saved).json()).ok);
  const overlay=await (await owner.request.get(demo.url+'/api/public/overlay')).json();
  assert.equal(overlay.overrides['al-fairouz-awali'].nameEn,'Fairouz Garden English Demo');assert.equal(overlay.overrides['al-fairouz-awali'].name,undefined);
  await tool(owner,'themeToggle');
  if(process.env.PREVIEW_DIR){await mkdir(process.env.PREVIEW_DIR,{recursive:true});await owner.screenshot({path:process.env.PREVIEW_DIR+'/admin-english-dark.png',animations:'disabled'});await visitor.screenshot({path:process.env.PREVIEW_DIR+'/visitor-english-dark.png',animations:'disabled'});}
  await visitor.reload();await visitor.locator('#searchInput').fill('Fairouz');
  await visitor.getByRole('heading',{name:'Fairouz Garden English Demo',exact:true}).waitFor();
  await tool(visitor,'languageToggle');await visitor.getByRole('heading',{name:'حديقة الفيروز',exact:true}).waitFor();
  assert.equal(await visitor.locator('html').getAttribute('dir'),'rtl');
  console.log('Localization: English catalogue coverage, bilingual search/editor, canonical values, RTL/LTR, theme and saved preferences passed.');
} finally {await browser.close();await demo.close();}
