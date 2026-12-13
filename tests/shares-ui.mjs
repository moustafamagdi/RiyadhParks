import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
import {digest} from '../worker/members.js';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true',RP_API_BASE:'https://local.example.invalid',RP_SITE_KEY:'local-fixture',RP_SUBMISSIONS_ENABLED:'true',RP_PRIVACY_URL:'https://local.example.invalid/privacy.html'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true}),origin=demo.url.replace('127.0.0.1','localhost');let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const owner=await browser.newContext({viewport:{width:390,height:844}});await owner.addInitScript(()=>{navigator.share=async data=>{window.sharedFixture=data;};navigator.clipboard.writeText=async text=>{window.copiedFixture=text;};});
 const now=Date.now(),token='S'.repeat(43);
 await demo.db.prepare('INSERT INTO members(id,alias,created_at) VALUES(?,?,?)').bind('local-sharer','Sharer',now).run();await demo.db.prepare('INSERT INTO member_sessions VALUES(?,?,?,?)').bind(await digest(token),'local-sharer',now,now+86400000).run();
 await owner.addCookies([{name:'__Host-rp_session',value:token,domain:'localhost',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const p=await owner.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());await p.goto(origin);await p.locator('#rpShare').click();const input=p.getByRole('dialog').getByRole('textbox');await p.getByRole('button',{name:'مشاركة عبر التطبيقات',exact:true}).waitFor();const link=await input.inputValue();assert.match(link,/\?r=[\w-]{12}$/);
 await p.getByRole('button',{name:'مشاركة عبر التطبيقات',exact:true}).click();assert.equal((await p.evaluate(()=>window.sharedFixture)).url,link);assert.equal((await demo.db.prepare('SELECT COUNT(*) n FROM member_share_visits').first()).n,0);
 await p.getByRole('button',{name:'نسخ الرابط',exact:true}).click();assert.ok((await p.evaluate(()=>window.copiedFixture)).endsWith('\n'+link));assert.ok((await p.evaluate(()=>window.copiedFixture)).includes('حدائق الرياض')); assert.equal((await demo.db.prepare('SELECT COUNT(*) n FROM member_share_visits').first()).n,0);
 const visitor=await browser.newContext(),v=await visitor.newPage();await v.route(/arcgisonline|overpass|openstreetmap|local\.example\.invalid/,r=>r.abort());const opened=v.waitForResponse(r=>r.url().endsWith('/api/member/share-open'));await v.goto(link);assert.equal((await opened).status(),200);assert.equal((await demo.db.prepare('SELECT SUM(points) n FROM member_share_visits').first()).n,2);
 const again=v.waitForResponse(r=>r.url().endsWith('/api/member/share-open'));await v.reload();await again;assert.equal((await demo.db.prepare('SELECT SUM(points) n FROM member_share_visits').first()).n,2);
 await v.locator('#rpShare').click();await v.getByRole('button',{name:'ادخل بجوجل للحصول على رابطك المميز',exact:true}).waitFor();
 await p.getByRole('button',{name:'إغلاق',exact:true}).click();await p.locator('#languageToggle').click();await p.locator('#rpShare').click();await p.getByRole('button',{name:'Share with apps',exact:true}).waitFor();assert.deepEqual(errors,[]);
 console.log('Share UI: signed-in referral link, native sheet, clipboard, no click rewards, real opening reward, reload deduplication, anonymous sharing and English passed.');
}finally{await browser?.close();await demo.close();}
