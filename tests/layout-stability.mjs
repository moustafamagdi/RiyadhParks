import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startProject} from './local-project.mjs';
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:new URL('../',import.meta.url),env:{...process.env,RP_MEMBERS_ENABLED:'true'},stdio:'pipe'});
const demo=await startProject(0,{members:true,built:true});
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 for(const width of [1365,390]) {
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.addInitScript(()=>{window.shifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.shifts.push({value:e.value,nodes:e.sources.map(s=>({node:s.node?.tagName,previous:s.previousRect,current:s.currentRect}))});}).observe({type:'layout-shift',buffered:true});});
  await page.route(/arcgisonline|overpass|openstreetmap/,r=>r.abort());
  // Slow app startup exposes the first paint before deferred controls are moved.
  await page.route(/\/app.js\?/,async r=>{await new Promise(resolve=>setTimeout(resolve,700));await r.continue();});
  const updates=[];page.on('request',r=>{if(r.url().includes('/social/updates'))updates.push(r.url());});
  await page.goto(demo.url);await page.locator('.rp-primary-nav').waitFor();await page.waitForTimeout(1200);
  const shifts=await page.evaluate(()=>window.shifts);console.log(JSON.stringify({width,cls:shifts.reduce((sum,e)=>sum+e.value,0),anonymousSocialRequests:updates.length}));
  assert.ok(shifts.reduce((sum,e)=>sum+e.value,0)<0.1,'Initial layout should remain stable');
  assert.equal(updates.length,0,'Anonymous visitors should not poll private social updates');
  await page.close();
 }
} finally {await browser.close();await demo.close();}
