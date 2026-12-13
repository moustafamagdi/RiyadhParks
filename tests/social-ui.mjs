import {friends,nextPreferences} from './ux-helpers.mjs';
import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {digest} from '../worker/members.js';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const errors=[],pages=[];
 for(const [i,name]of ['Organizer','Friend B','Friend C'].entries()){
  const context=await browser.newContext({viewport:{width:390,height:844}}),token=String(i+4).repeat(43),now=Date.now();
  await demo.db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').bind('social-'+i,name,now).run();await demo.db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').bind(await digest(token),'social-'+i,now,now+86400000).run();
  await context.addCookies([{name:'__Host-rp_session',value:token,domain:'localhost',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
  const p=await context.newPage();p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());await p.goto(origin);pages.push(p);
 }
 const [a,b,c]=pages;
 await a.locator('#rpTrips').click();await friends(a);await a.getByRole('button',{name:'رابط إضافة صديق',exact:true}).waitFor();
 async function inviteFriend(friend){await a.getByRole('button',{name:'رابط إضافة صديق',exact:true}).click();await a.getByRole('heading',{name:'رابط إضافة صديق',exact:true}).waitFor();const input=a.getByRole('textbox',{name:'نسخ الرابط',exact:true});await input.waitFor();const url=await input.inputValue();assert.match(url,/#friend=[a-f0-9]{24}$/);await friend.goto(url);await friend.getByRole('button',{name:'موافقة',exact:true}).click();await friends(friend);await friend.getByRole('heading',{name:'أصدقائي',exact:true}).waitFor();await a.getByRole('button',{name:'رجوع',exact:true}).click();await friends(a);await a.getByRole('button',{name:'رابط إضافة صديق',exact:true}).waitFor();}
 await inviteFriend(b);await inviteFriend(c);
 await a.getByRole('button',{name:'إنشاء طلعة',exact:true}).click();await a.getByLabel('دعوة صديق للطلعة',{exact:true}).waitFor();
 await a.getByLabel('دعوة صديق للطلعة',{exact:true}).selectOption({label:'Friend B'});await a.getByRole('button',{name:'إرسال الدعوة',exact:true}).click();await a.waitForFunction(()=>document.querySelectorAll('.rp-social-people li').length===2);await a.getByLabel('دعوة صديق للطلعة',{exact:true}).selectOption({label:'Friend C'});await a.getByRole('button',{name:'إرسال الدعوة',exact:true}).click();await a.waitForFunction(()=>document.querySelectorAll('.rp-social-people li').length===3);
 async function savePrefs(p,index){await p.getByLabel('البدء من حي',{exact:true}).selectOption({index});await nextPreferences(p);await p.getByLabel('ألعاب أطفال',{exact:true}).selectOption('must');await p.getByRole('button',{name:'حفظ نقطتي ومتطلباتي',exact:true}).click();await p.locator('.rp-social-preferences[open]').waitFor({state:'hidden'});}
 await savePrefs(a,1);
 for(const [i,p]of [b,c].entries()){await p.getByRole('button',{name:'إغلاق',exact:true}).click();await p.locator('#rpTrips').click();await p.getByRole('button',{name:'فتح الطلعة',exact:true}).click();await p.getByRole('button',{name:'موافقة',exact:true}).click();await savePrefs(p,i+2);}
 await a.getByRole('button',{name:'تحديث الردود',exact:true}).click();await a.getByRole('button',{name:'أصوّت للحديقة دي',exact:true}).first().waitFor();
 await a.getByRole('button',{name:'أصوّت للحديقة دي',exact:true}).first().click();await a.locator('.rp-social-actions button[aria-pressed=true]').waitFor();await a.getByRole('button',{name:'تثبيت الاختيار النهائي',exact:true}).first().click();await a.getByText('الاختيار النهائي',{exact:true}).waitFor();
 assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await mkdir(new URL('artifacts/',import.meta.url),{recursive:true});await a.screenshot({path:new URL('artifacts/social-mobile.png',import.meta.url).pathname.replace(/^\/([A-Z]:)/,'$1')});
 await a.getByRole('button',{name:'إغلاق',exact:true}).click();await tool(a,'languageToggle');await a.locator('#rpTrips').click();await a.getByRole('heading',{name:'Choose a park together',exact:true}).waitFor();await a.getByRole('button',{name:'Open outing',exact:true}).click();await a.getByText('Final choice',{exact:true}).waitFor();
 await a.getByRole('button',{name:'Close',exact:true}).click();await tool(a,'themeToggle');await tool(a,'rpShare');await a.getByRole('button',{name:'Copy link',exact:true}).waitFor();const boxes=await a.locator('.rp-share-actions>*').evaluateAll(nodes=>nodes.map(n=>({width:n.getBoundingClientRect().width,top:n.getBoundingClientRect().top})));const secondary=boxes.slice(-2);assert.ok(Math.abs(secondary[0].width-secondary[1].width)<1);assert.ok(Math.abs(secondary[0].top-secondary[1].top)<1);
 await a.screenshot({path:new URL('artifacts/share-mobile-dark.png',import.meta.url).pathname.replace(/^\/([A-Z]:)/,'$1')});await a.getByRole('button',{name:'Close',exact:true}).click();
 // Real PWA install event hides the redundant install affordance and persists on reload.
 await a.waitForFunction(()=>!history.state?.rpAppDialog);await a.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));assert.equal(await a.locator('#rpInstall').isVisible(),false);await a.reload();assert.equal(await a.locator('#rpInstall').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('Social UI: three Google-session fixtures, friendship consent, separate outing acceptance, private district selection, required features, recommendations, votes/final choice, English, share button layout and persistent install hiding passed.');
}catch(error){for(const context of browser?.contexts()||[])for(const p of context.pages())console.log((await p.locator('.rp-app-dialog:not(.rp-settings)').innerText().catch(()=>'' )).slice(0,2400));throw error;}finally{await browser?.close();await demo.close();}
