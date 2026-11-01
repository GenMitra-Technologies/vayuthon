import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
const out='docs/dpdp/ui-screens';
const report={checks:[],accessibility:[],limitations:['Browser-only mock APIs; no persisted data or live authentication tested.','Member cancellation dismisses locally without a confirmation write.','No component-render test framework exists: frontend tests use node:test source assertions. Real DOM render checks are provided by this Playwright script.']};
for(const width of [390,768,1280]){
const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
let memberState='ready',privacyState='ready',role='participant',privacyRequests=0;
const user={id:'visual-user',fullName:'Demo Builder',email:'builder@example.test',phone:'9876543210',organization:'Demo College',role};
await context.route('**/*',async route=>{
const url=new URL(route.request().url());
if(url.pathname.startsWith('/api/')){
 let data={success:true,announcements:[],items:[]};
 if(url.pathname==='/api/auth/me')data={user:{...user,role}};
 if(url.pathname.startsWith('/api/squad/'))return route.fulfill({status:404,json:{error:'No squad'}});
 if(url.pathname==='/api/config')data={config:{status:'REGISTRATION_OPEN'}};
 if(url.pathname.startsWith('/api/consent/confirm/')){
  if(memberState==='loading')await new Promise(r=>setTimeout(r,2000));
  if(memberState==='error')return route.fulfill({status:410,json:{error:'This link has expired. Ask your captain for a new link.'}});
  data={firstName:'Demo',college:'Demo College',success:true};
 }
 if(url.pathname==='/api/privacy/consent'){
  privacyRequests++;
  if(privacyState==='loading')await new Promise(r=>setTimeout(r,2000));
  if(privacyState==='error')return route.fulfill({status:503,json:{error:'Unable to load privacy choices. Please try again later.'}});
  data={participant:{confirmationStatus:'pending'},consents:{event_processing:{granted:true,changedAt:'2026-11-01T12:00:00Z'}}};
 }
 return route.fulfill({json:data});
}
if(!['127.0.0.1','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.abort();
return route.continue();
});
const page=await context.newPage();page.setDefaultTimeout(15000);
async function go(path){await page.goto('http://127.0.0.1:4321'+path,{waitUntil:'domcontentloaded'});}
async function shot(name){await page.screenshot({path:`${out}/after-${name}-${width}.png`});}
async function axe(selector,name){const result=await new AxeBuilder({page}).include(selector).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();report.accessibility.push({width,name,violations:result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),incomplete:result.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});expect(result.violations,`${name} axe violations`).toEqual([]);}
await go('/login');await page.getByRole('button',{name:'Create Account',exact:true}).click();await page.getByPlaceholder('Ravi Teja').fill('Demo Builder');await page.getByPlaceholder('ravi@university.edu').fill('builder@example.test');await page.getByPlaceholder('Create a secure password').fill('DemoOnlyPassword123!');const trigger=page.getByRole('button',{name:'Complete Registration'});await trigger.click();
const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();await expect(dialog).toHaveAttribute('lang','en');expect(await dialog.getByRole('button').count()).toBe(2);expect(await dialog.innerText()).not.toMatch(/[\u0c00-\u0c7f]/);await expect(dialog.getByRole('checkbox')).not.toBeChecked();await expect(dialog.getByRole('button',{name:'I agree & continue'})).toBeDisabled();
for(let i=0;i<14;i++){await page.keyboard.press('Tab');expect(await page.evaluate(()=>document.querySelector('dialog').contains(document.activeElement))).toBe(true);}
for(let i=0;i<14;i++){await page.keyboard.press('Shift+Tab');expect(await page.evaluate(()=>document.querySelector('dialog').contains(document.activeElement))).toBe(true);}
const motion=await page.locator('.privacy-modal button').first().evaluate(el=>({transition:getComputedStyle(el).transitionDuration,animation:getComputedStyle(el).animationName}));expect(motion.transition).toBe('0s');expect(motion.animation).toBe('none');
const focus=await page.evaluate(()=>{const s=getComputedStyle(document.activeElement);return {outlineStyle:s.outlineStyle,outlineWidth:s.outlineWidth}});expect(focus.outlineStyle).not.toBe('none');
const contrast = await dialog.evaluate(root => {
  const rgb = value => value.match(/[\d.]+/g)?.map(Number) || [];
  const luminance = color => { const c=rgb(color).slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return c[0]*.2126+c[1]*.7152+c[2]*.0722; };
  const checks=[];
  for(const el of root.querySelectorAll('*')) {
    if(!Array.from(el.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim()) || el.closest('button:disabled'))continue;
    let parent=el,background='rgb(255, 255, 255)';
    while(parent){const value=getComputedStyle(parent).backgroundColor;const parts=rgb(value);if(parts.length===3||parts[3]===1){background=value;break;}parent=parent.parentElement;}
    const foreground=getComputedStyle(el).color;
    const a=luminance(foreground),b=luminance(background),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    checks.push({tag:el.tagName,className:el.className,foreground,background,ratio:Number(ratio.toFixed(2))});
  }
  return checks;
});
expect(contrast.every(c=>c.ratio>=4.5)).toBe(true);
report.checks.push({width,contrast});
await axe('dialog','English modal');
expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
await shot('modal-unread');
await page.locator('.privacy-modal__scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll',{bubbles:true}));});
await expect(page.locator('.privacy-modal__cue')).toHaveCount(0);await expect(dialog.getByRole('button').last()).toBeEnabled();
await dialog.getByRole('checkbox').check();await shot('modal-read');await axe('dialog','English enabled modal');
await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
report.checks.push({width,focusContained:true,focusRestored:true,escapeClosesSignup:true,defaultOff:true,readGate:true,cueDisappears:true,englishOnly:true,motion});
for(const state of ['loading','error','ready']){
 memberState=state;await go('/confirm/member/');
 if(state==='loading'){await page.getByText('Loading…',{exact:true}).waitFor();await shot('member-loading');}
 if(state==='error'){await page.getByRole('alert').waitFor();await shot('member-error');}
 if(state==='ready'){
  await dialog.waitFor();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await page.getByText('No problem. You can still take part. Open your link again any time to confirm.',{exact:true}).waitFor();await shot('member-dismissed');await go('/confirm/member/');await dialog.waitFor();
  await page.locator('.privacy-modal__scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll',{bubbles:true}));});
  await dialog.getByRole('button',{name:'I agree & continue'}).click();await page.getByText(/Your registration and privacy choices are confirmed/).waitFor();await shot('member-success');
 }
}
await page.evaluate(u=>{localStorage.setItem('vayuthon_user',JSON.stringify(u));localStorage.setItem('vayuthon_token','visual-mock-only');},user);
for(const state of ['loading','error','ready']){
 privacyState=state;privacyRequests=0;await go('/dashboard?visual='+state+'#profile');await page.getByRole('heading',{name:'My Profile',exact:true}).waitFor();await expect(page.locator('.privacy-workspace')).toHaveCount(0);expect(privacyRequests).toBe(0);await page.getByRole('link',{name:'Manage privacy choices'}).click();await expect(page).toHaveURL(/#privacy$/);
 if(state==='loading'){await page.getByText('Loading privacy choices…').waitFor();await shot('privacy-loading');}
 if(state==='error'){await page.locator('.privacy-workspace [role="alert"]').waitFor();await shot('privacy-error');}
 if(state==='ready'){
  await page.getByRole('button',{name:'Save privacy choices'}).waitFor();await expect(page.getByRole('button',{name:'Confirm my own membership'})).toBeDisabled();
  await axe('.privacy-workspace','My Privacy');await expect(page.getByRole('link',{name:'Back to profile'})).toBeVisible();expect(await page.locator('.dashboard-nav-btn').filter({hasText:'My Privacy'}).count()).toBe(0);report.checks.push({width,privacyOnlyAfterProfileLink:true,noConsentFetchOnProfile:true,noPrivacyNavItem:true});
  await page.getByRole('button',{name:'Save privacy choices'}).click();await page.getByText('Your privacy choices have been saved.').waitFor();await shot('privacy-success');
 }
}
await go('/parent-form');await page.locator('.parent-form').waitFor();expect(await page.locator('.parent-form').innerText()).not.toMatch(/[\u0c00-\u0c7f]/);await page.evaluate(()=>document.fonts.ready);await shot('parent-form');await page.screenshot({path:`${out}/after-parent-form-full-${width}.png`,fullPage:true});await axe('.parent-form','Parent form');await page.emulateMedia({media:'print'});await shot('parent-form-print');
const print=await page.evaluate(()=>({navHidden:getComputedStyle(document.querySelector('body > header')).display==='none',footerHidden:getComputedStyle(document.querySelector('body > footer')).display==='none',buttonHidden:getComputedStyle(document.querySelector('.parent-form > button')).display==='none',bodyBackground:getComputedStyle(document.body).backgroundColor,cardShadow:getComputedStyle(document.querySelector('.parent-form')).boxShadow}));expect(print.navHidden&&print.footerHidden&&print.buttonHidden).toBe(true);expect(print.cardShadow).toBe('none');report.checks.push({width,print});
if(width===1280)await page.pdf({path:`${out}/after-parent-form-a4.pdf`,preferCSSPageSize:true,printBackground:true});
await context.close();
}
await writeFile(`${out}/verification.json`,JSON.stringify(report,null,2));await browser.close();console.log(JSON.stringify(report,null,2));
