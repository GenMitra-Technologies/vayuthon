import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const phase=process.argv[2]||'before',out='docs/dpdp/ui-screens';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),errors=[];
for(const width of [390,1280]){
 let role='onboarder';
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
 const user={id:'11111111-1111-4111-8111-111111111111',fullName:'Demo Onboarder',email:'desk@example.test',role};
 await context.addInitScript(u=>{if(!localStorage.getItem('vayuthon_token'))localStorage.setItem('vayuthon_user',JSON.stringify(u));localStorage.setItem('vayuthon_token','visual-mock-only')},user);
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.includes('html5-qrcode')&&url.pathname.endsWith('.js'))return route.fulfill({contentType:'text/javascript',body:`export class Html5Qrcode{async start(a,b,success){setTimeout(()=>success('22222222-2222-4222-8222-222222222222'),100)}async stop(){}clear(){}}`});
  if(url.pathname.startsWith('/api/')){
   let data={success:true,items:[],announcements:[],summary:{totalParticipants:1,checkedInCount:0}};
   if(url.pathname==='/api/auth/me')data={user:{...user,role}};
   if(url.pathname==='/api/onboarder/config')data={success:true,spotRegistration:{enabled:false}};
   if(url.pathname==='/api/consent/desk/members')data={success:true,members:[{id:'demo-minor',name:'Demo Participant',college:'Demo College',teamName:'Demo Builders',teamId:'demo-team',email:'participant@example.test',ageCategory:'minor',confirmationStatus:'pending',guardianApproval:{outcome:null,attemptCount:0}}]};
   if(url.pathname==='/api/volunteer/checkin-token')return route.fulfill({status:409,json:{success:false,error:phase==='before'?'Send to Onboarder desk for parent form verification.':'Do not admit - see Onboarder desk'}});
   return route.fulfill({json:data});
  }
  if(!['127.0.0.1','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.abort();return route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4321/dashboard#onboarder');await page.getByRole('heading',{name:'In-person member consent',exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:`${out}/${phase}-m1-parent-approval-${width}.png`,fullPage:true});
 if(phase==='after')await page.getByRole('button',{name:'Paper backup',exact:true}).click();
 await page.screenshot({path:`${out}/${phase}-m1-paper-${width}.png`,fullPage:true});
 role='volunteer';await page.evaluate(u=>localStorage.setItem('vayuthon_user',JSON.stringify({...u,role:'volunteer'})),user);
 // New document makes role verification run before staff scanner navigation.
 await page.goto('http://127.0.0.1:4321/dashboard?minor-visual=1#volunteerScan');
 await page.getByRole('button',{name:/Open QR scanner/}).click();await page.getByRole('button',{name:'Under 18 (13-17)',exact:true}).click();await page.getByText(phase==='before'?'Send to Onboarder desk for parent form verification.':'Do not admit - see Onboarder desk',{exact:false}).waitFor();
 await page.screenshot({path:`${out}/${phase}-m1-scanner-${width}.png`,fullPage:true});await context.close();
}
await writeFile(`${out}/${phase}-m1-browser-errors.json`,JSON.stringify(errors,null,2));await browser.close();if(errors.length)throw Error('Browser errors during capture');
