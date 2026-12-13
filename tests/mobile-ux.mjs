import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {tool} from './ux-helpers.mjs';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [360,390])for(const lang of ['ar','en']){
  const context=await browser.newContext({viewport:{width,height:844}}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());
  await p.goto(origin+'/?lang='+lang);await p.locator('.rp-primary-nav').waitFor();await p.locator('#parksList article').first().waitFor();
  assert.equal(await p.locator('.rp-primary-nav > *').count(),4);
  assert.ok(await p.locator('header').evaluate(e=>e.getBoundingClientRect().height)<220);
  assert.ok(await p.locator('#parksList article').first().evaluate(e=>e.getBoundingClientRect().bottom)<844);
  assert.equal(await p.locator('#parksList [data-rp-visit]').count(),0,'Visit questions belong in details, not every result');
  await p.locator('[data-mobile-view=map]').click();assert.equal(await p.locator('#searchInput').isVisible(),true);
  await p.locator('#searchInput').fill('المعيزلية');await p.locator('[data-quick-feature=kids]').click();assert.equal(await p.locator('[data-quick-feature=kids]').getAttribute('aria-pressed'),'true');
  await p.locator('#toggleFiltersBtn').click();await p.locator('#resetFiltersBtn').click();assert.equal(await p.locator('[data-quick-feature=kids]').getAttribute('aria-pressed'),'false');await p.locator('#toggleFiltersBtn').click();
  await p.locator('[data-mobile-view=list]').click();await p.locator('#searchInput').fill('المعيزلية');await p.locator('#parksList article').first().waitFor();
  await p.locator('#toggleFiltersBtn').click();await p.locator('[data-entry=free]').click();await p.locator('#hours24Btn').click();await p.locator('#sortSelect').selectOption('area');await p.locator('#toggleFiltersBtn').click();
  const parkLink=p.locator('#parksList .park-detail-link').first();await parkLink.click();await p.locator('main h1').waitFor();assert.ok(await p.locator('header').evaluate(e=>e.getBoundingClientRect().height)<110);await p.goBack();await p.locator('#parksList article').first().waitFor();assert.equal(await p.locator('#searchInput').inputValue(),'المعيزلية');assert.equal(await p.locator('[data-entry=free]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#hours24Btn').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#sortSelect').inputValue(),'area');
  await p.locator('#rpFavorites').click();await p.getByRole('dialog').waitFor();assert.equal(await p.locator('.rp-app-dialog[open] #rpAccount').isVisible(),true);await p.locator('#rpAccount').click();await p.locator('.rp-app-dialog[open] #rpFavorites').click();await p.goBack();assert.equal(await p.locator('.rp-app-dialog:not(.rp-settings)[open]').count(),0,'Browser Back closes the current app screen');
  await tool(p,'themeToggle');assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  const navColor=await p.locator('#rpAccount').evaluate(e=>getComputedStyle(e).color);assert.equal(navColor,'rgb(199, 215, 231)');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  await context.close();
 }
 const p=await browser.newPage({viewport:{width:390,height:844}});await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());await p.goto(origin);
 await tool(p,'communityBtn');const dialog=p.getByRole('dialog');
 await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).fill('حديقة اختبار المراحل');await dialog.getByRole('textbox',{name:'الحي',exact:true}).fill('العوالي');
 await dialog.getByRole('button',{name:'تقييم حديقة',exact:true}).click();assert.equal(await dialog.getByRole('combobox',{name:'الحديقة',exact:true}).inputValue(),'');
 await dialog.getByRole('searchbox',{name:'ابحث لاختيار الحديقة',exact:true}).fill('الفيروز');
 const options=await dialog.getByRole('combobox',{name:'الحديقة',exact:true}).locator('option').evaluateAll(es=>es.filter(e=>!e.hidden&&e.value).map(e=>e.value));assert.ok(options.includes('al-fairouz-awali'));
 await dialog.getByRole('button',{name:'إضافة حديقة',exact:true}).click();assert.equal(await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).inputValue(),'حديقة اختبار المراحل');
 await dialog.getByRole('button',{name:'التالي',exact:true}).click();await dialog.getByRole('button',{name:'التالي',exact:true}).click();await dialog.getByText('اختر مكان الحديقة على الخريطة قبل الإرسال.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'وضع الدبوس في منتصف الخريطة',exact:true}).click();await dialog.getByRole('button',{name:'التالي',exact:true}).click();
 await dialog.getByRole('button',{name:'رجوع',exact:true}).click();assert.equal(await dialog.locator('.leaflet-marker-icon').count(),1);await dialog.getByRole('button',{name:'التالي',exact:true}).click();
 await dialog.getByRole('button',{name:'إرسال الحديقة للمراجعة',exact:true}).waitFor();assert.equal((await demo.db.prepare('SELECT COUNT(*) AS n FROM submissions').first()).n,0,'Review navigation must not submit a contribution');
 await dialog.getByRole('button',{name:'إرسال الحديقة للمراجعة',exact:true}).click();await dialog.getByText('وصلت مشاركتك للمراجعة.',{exact:true}).waitFor();await dialog.getByRole('button',{name:'تقييم حديقة',exact:true}).click();await dialog.getByRole('button',{name:'إضافة حديقة',exact:true}).click();assert.equal(await dialog.getByRole('textbox',{name:'اسم الحديقة',exact:true}).inputValue(),'','A completed form must not replace the next proposal with a hidden draft');
 console.log('Mobile UX: Arabic/English 360/390 layouts, compact header, map search and quick-filter sync, saved browsing state, browser Back, dark navigation contrast, explicit searchable park selection and three-step proposal draft/pin preservation passed.');
}finally{await browser.close();await demo.close();}
