// Follow the same progressive-disclosure controls a visitor uses.
export async function tool(page,id){
 const target=page.locator('#'+id);
 if(!await target.isVisible()&&await page.locator('.rp-more').count())await page.locator('.rp-more').click();
 await target.click();
 if(await page.locator('.rp-settings[open]').count())await page.locator('.rp-settings .rp-app-close').click();
}
export async function friends(page){
 const section=page.locator('.rp-friends-settings');await section.waitFor({state:'attached'});
 if(await section.count()&&(await section.getAttribute('open'))===null)await section.locator(':scope > summary').click();
}
export async function nextPreferences(page){await page.getByRole('button',{name:/^(التالي: المتطلبات|Next: preferences)$/}).click();}
