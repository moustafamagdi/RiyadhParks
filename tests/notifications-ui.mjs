import {friends,nextPreferences} from './ux-helpers.mjs';
import {tool} from './ux-helpers.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {digest} from '../worker/members.js';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const pages=[],errors=[];for(const [i,alias]of ['Organizer','Friend B'].entries()){
  const context=await browser.newContext({viewport:{width:390,height:844}}),token=String(i+7).repeat(43),now=Date.now();await context.addInitScript(()=>{navigator.clipboard.writeText=async text=>window.copiedFixture=text;navigator.share=async data=>window.sharedFixture=data;});
  await demo.db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').bind('notice-'+i,alias,now).run();await demo.db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').bind(await digest(token),'notice-'+i,now,now+86400000).run();await context.addCookies([{name:'__Host-rp_session',value:token,domain:'localhost',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
  const p=await context.newPage();p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(e.message));await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());await p.goto(origin);pages.push(p);
 }
 const [a,b]=pages;
 await a.locator('#rpTrips').click();await friends(a);await a.getByRole('button',{name:'رابط إضافة صديق',exact:true}).click();await a.getByRole('heading',{name:'رابط إضافة صديق',exact:true}).waitFor();const link=await a.getByRole('textbox',{name:'نسخ الرابط',exact:true}).inputValue();await a.getByRole('button',{name:'نسخ الرابط',exact:true}).click();assert.ok((await a.evaluate(()=>window.copiedFixture)).endsWith('\n'+link));assert.ok((await a.evaluate(()=>window.copiedFixture)).includes('إضافتي كصديق'));await a.getByRole('button',{name:'مشاركة الرابط',exact:true}).click();assert.match((await a.evaluate(()=>window.sharedFixture)).text,/إضافتي كصديق/);
 await a.getByRole('button',{name:'إغلاق',exact:true}).click();
 await b.locator('#rpTrips').click();await friends(b);await b.getByText('إرسال طلب صداقة بكود الصديق',{exact:true}).click();await b.getByLabel('كود الصديق أو رابط دعوته',{exact:true}).fill(link);await b.getByRole('button',{name:'إرسال طلب الصداقة',exact:true}).click();
 await a.locator('#rpNotifications .rp-notification-count').waitFor();await a.locator('#rpNotifications').click();await a.getByText('بعت لك طلب صداقة',{exact:false}).waitFor();await a.getByRole('button',{name:'موافقة',exact:true}).click();
 await b.getByRole('button',{name:'إغلاق',exact:true}).click();await b.locator('#rpNotifications .rp-notification-count').waitFor();await b.locator('#rpNotifications').click();await b.getByText('وافق على إضافتك كصديق',{exact:false}).waitFor();
 await a.getByRole('button',{name:'إغلاق',exact:true}).click();await a.locator('#rpTrips').click();await a.getByRole('button',{name:'إنشاء طلعة',exact:true}).click();await a.getByLabel('دعوة صديق للطلعة',{exact:true}).selectOption({label:'Friend B'});await a.getByRole('button',{name:'إرسال الدعوة',exact:true}).click();await a.waitForFunction(()=>document.querySelectorAll('.rp-social-people li').length===2);
 async function prefs(p,index){await p.getByLabel('البدء من حي',{exact:true}).selectOption({index});await nextPreferences(p);await p.getByRole('button',{name:'حفظ نقطتي ومتطلباتي',exact:true}).click();await p.locator('.rp-social-preferences[open]').waitFor({state:'hidden'});}
 await prefs(a,1);
 // The already-open inbox receives a new invitation automatically.
 await b.getByText('دعاك لطلعة',{exact:false}).waitFor();await b.locator('.rp-notification').filter({hasText:'دعاك لطلعة'}).getByRole('button',{name:'فتح الطلعة',exact:true}).click();await b.getByRole('button',{name:'موافقة',exact:true}).click();await prefs(b,2);
 // No Refresh responses click: another participant's acceptance/preferences update recommendations.
 await a.getByRole('button',{name:'أصوّت للحديقة دي',exact:true}).first().waitFor();
 await a.getByText('نقطة انطلاقي ومتطلباتي',{exact:true}).click();await a.getByLabel('البدء من حي',{exact:true}).selectOption({index:3});await nextPreferences(a);await a.getByLabel('ألعاب أطفال',{exact:true}).selectOption('must');
 await b.getByRole('button',{name:'أصوّت للحديقة دي',exact:true}).first().click();await a.locator('.rp-social-results').getByText('1 أصوات · Friend B',{exact:true}).waitFor();assert.equal(await a.getByLabel('ألعاب أطفال',{exact:true}).inputValue(),'must');assert.equal(await a.getByLabel('البدء من حي',{exact:true}).evaluate(n=>n.selectedIndex),3);
 await a.getByRole('button',{name:'مشاركة رابط الطلعة',exact:true}).click();await a.getByRole('button',{name:'نسخ الرابط',exact:true}).click();assert.match(await a.evaluate(()=>window.copiedFixture),/دعوة لطلعة حديقة/);assert.match(await a.evaluate(()=>window.copiedFixture),/#trip=[a-f0-9]{24}/);
 await a.getByRole('button',{name:'إغلاق',exact:true}).click();await tool(a,'languageToggle');await a.locator('#rpNotifications').click();await a.getByText('voted in the outing',{exact:false}).waitFor();await a.getByRole('button',{name:'Mark displayed notifications as read',exact:true}).click();await a.locator('#rpNotifications .rp-notification-count').waitFor({state:'hidden'});
 // Hidden pages suspend polling, then visibility resumes it immediately.
 await a.getByRole('button',{name:'Close',exact:true}).click();let polls=0;a.on('request',r=>{if(r.url().includes('/social/updates'))polls++;});
 await a.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.fixtureHidden?'hidden':'visible'});window.fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
 const before=polls;await a.clock.install();await a.clock.fastForward(65000);assert.equal(polls,before);const resumed=a.waitForResponse(r=>r.url().includes('/social/updates'));await a.evaluate(()=>{window.fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));});await a.clock.runFor(1);await resumed;
 assert.deepEqual(errors,[]);console.log('Notification UI: automatic badges/inbox, direct friend acceptance, live outing replies/votes, preserved unsaved preferences/location, bilingual messages/read state, contextual share text and hidden-tab polling suspension passed.');
}finally{await browser?.close();await demo.close();}
