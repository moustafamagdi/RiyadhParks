import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
import {chromium} from '../tests/node_modules/playwright-core/index.mjs';
import {startProject} from '../tests/local-project.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=new URL('../android/store-assets/',import.meta.url);
await mkdir(out,{recursive:true});
execFileSync(process.execPath,['scripts/build.mjs','--preview'],{cwd:root,env:{...process.env,RP_MEMBERS_ENABLED:'true'},stdio:'pipe'});
await sharp(fileURLToPath(new URL('../android/store_icon.png',import.meta.url))).resize(512,512).removeAlpha().png().toFile(fileURLToPath(new URL('icon-512.png',out)));
const graphic=`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500"><rect width="1024" height="500" fill="#087449"/><circle cx="875" cy="85" r="200" fill="#16865d"/><circle cx="100" cy="540" r="220" fill="#09623f"/><g transform="translate(675 35) scale(.8)"><path d="M256 94L130 280h66l-49 68h86v70h46v-70h86l-49-68h66Z" fill="#fff"/></g><text x="64" y="207" fill="#fff" font-family="Segoe UI,Arial,sans-serif" font-weight="700" font-size="55">Riyadh Parks Guide</text><text x="67" y="267" fill="#d1fae5" font-family="Segoe UI,Arial,sans-serif" font-size="29">Find a park. Plan an outing.</text><text x="67" y="386" fill="#d1fae5" font-family="Segoe UI,Arial,sans-serif" font-size="22">riyadhparks.com</text></svg>`;
await sharp(Buffer.from(graphic)).removeAlpha().png().toFile(fileURLToPath(new URL('feature-1024x500.png',out)));
const demo=await startProject(0,{members:true,built:true});
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const [name,lang,theme]of [['ar-home','ar','light'],['ar-dark','ar','dark'],['en-home','en','light']]){
  const context=await browser.newContext({viewport:{width:432,height:768},deviceScaleFactor:2.5,isMobile:true,hasTouch:true});
  await context.addInitScript(({theme})=>localStorage.setItem('rp-theme',theme),{theme});
  const p=await context.newPage();await p.goto(demo.url+'/?lang='+lang);await p.locator('#parksList article').first().waitFor();await p.locator('.rp-primary-nav #rpAccount').waitFor();
  await p.screenshot({path:fileURLToPath(new URL(name+'.png',out))});
  if(name==='ar-home'){await p.locator('#parksList .park-detail-link').first().click();await p.locator('main h1').waitFor();await p.screenshot({path:fileURLToPath(new URL('ar-park.png',out))});}
  await context.close();
 }
}finally{await browser.close();await demo.close();}
await writeFile(new URL('README.txt',out),'Store assets: 512x512 opaque icon; 1024x500 feature graphic; actual local release UI screenshots at 1080x1920. Screenshots use public park data and contain no private accounts or synthetic reviews. Confirm screenshots against the Play-installed app before production.\n');
console.log('Prepared store icon, feature graphic and Arabic/English screenshots.');
