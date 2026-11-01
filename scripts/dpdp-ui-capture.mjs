import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const phase=process.argv[2]||'before';
const widths=phase==='before'?[390,1280]:[390,768,1280];
const browser=await chromium.launch({channel:'chrome',headless:true});
const out='docs/dpdp/ui-screens';await mkdir(out,{recursive:true});
const user={id:'visual-user',fullName:'Demo Builder',email:'builder@example.test',phone:'9876543210',organization:'Demo College',role:'participant'};
const config={registrationStatus:'REGISTRATION_OPEN',registrationOpen:true,registrationDeadline:'2026-12-01T00:00:00Z',fee:999,eventStatus:'UPCOMING',enabledPaymentGateways:['razorpay'],eventDate:'2026-12-10',timeStatus:'tba'};
const logs=[];
for(const width of widths){
let hasTeam=false;
const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
await context.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.pathname.includes('html5-qrcode')&&url.pathname.endsWith('.js'))return route.fulfill({contentType:'text/javascript',body:`export class Html5Qrcode { async start(a,b,success){setTimeout(()=>success('visual-pass'),100)} async stop(){} clear(){} }`});
 if(url.pathname.startsWith('/api/')){
 let data={success:true,items:[],announcements:[]};
 if(url.pathname==='/api/config')data={success:true,config};
 if(url.pathname==='/api/auth/me')data={user};
 if(url.pathname.startsWith('/api/squad/')&&!hasTeam)return route.fulfill({status:404,json:{error:'No squad'}});
 if(url.pathname.startsWith('/api/squad/'))data={team:hasTeam?{id:'visual-team',teamName:'Demo Builders',participants:[],paymentStatus:'confirmed',payment:{status:'confirmed'},submission:null}:null};
 if(url.pathname==='/api/privacy/consent')data={participant:{confirmationStatus:'confirmed'},consents:{event_processing:{granted:true,changedAt:'2026-11-01T12:00:00Z'}}};
 if(url.pathname.startsWith('/api/consent/confirm/'))data={firstName:'Demo',college:'Demo College',success:true};
 if(url.pathname==='/api/colleges')data={success:true,colleges:[{id:'demo-college',name:'Demo College',city:'Guntur',state:'Andhra Pradesh'}]};
 if(url.pathname==='/api/volunteer/checkin-token')data={success:true,participant:{name:'Demo Builder',confirmation_status:'pending'},confirmationStatus:'pending'};
 return route.fulfill({json:data});
 }
 if(!['127.0.0.1','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.abort();
 return route.continue();
});
const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>logs.push({width,error:e.message}));
async function goto(path){await page.goto('http://127.0.0.1:4321'+path);await page.waitForTimeout(900);await page.evaluate(()=>document.fonts.ready);}
async function snap(name){if(name.includes('modal'))await page.getByRole('dialog').waitFor();await page.waitForTimeout(150);await page.screenshot({path:`${out}/${phase}-${name}-${width}.png`});if(phase==='after'&&['my-privacy','parent-form','profile'].includes(name))await page.screenshot({path:`${out}/${phase}-${name}-full-${width}.png`,fullPage:true});console.log(`${phase}-${name}-${width}`);}
await goto('/');await snap('home');
await page.evaluate(u=>{localStorage.setItem('vayuthon_user',JSON.stringify(u));localStorage.setItem('vayuthon_token','visual-mock-only');},user);
await goto('/register');await page.getByPlaceholder('e.g. AeroBuilders Alpha').waitFor();await snap('register-step1');
await page.getByPlaceholder('e.g. AeroBuilders Alpha').fill('Demo Builders');
await page.getByPlaceholder('e.g. Autonomous high-voltage line inspection drone with edge vision').fill('An accessible campus navigation application');
await page.getByRole('button',{name:'Continue to Squad Roster'}).click();
await page.getByPlaceholder('e.g. Vikram Rao').fill('Demo Builder');await page.getByPlaceholder('e.g. vikram123@college.edu').fill('builder@example.test');await page.getByPlaceholder('10-digit mobile (e.g. 9876543210)').fill('9876543210');
await page.getByPlaceholder('e.g. Chalapathi, IIT, VIT...').fill('Demo');await page.getByText('Demo College',{exact:true}).click();
await page.getByRole('button',{name:'Continue to Review'}).click();await page.getByRole('button',{name:'Confirm & Register Squad'}).click();await snap('register-modal');
await page.evaluate(()=>localStorage.clear());await goto('/login');await snap('login');

await page.getByRole('button',{name:'Create Account'}).first().click();
await page.getByPlaceholder('Ravi Teja').fill('Demo Builder');await page.getByPlaceholder('ravi@university.edu').fill('builder@example.test');await page.getByPlaceholder('Create a secure password').fill('DemoOnlyPassword123!');
await page.getByRole('button',{name:'Complete Registration'}).click();await snap('signup-modal');
await goto('/confirm/member/');await page.getByRole('dialog').waitFor();await snap('member-modal');
await page.evaluate(u=>{localStorage.setItem('vayuthon_user',JSON.stringify(u));localStorage.setItem('vayuthon_token','visual-mock-only');},user);
hasTeam=true;await goto('/dashboard#overview');await snap('dashboard');
await goto('/dashboard#profile');await page.getByRole('heading',{name:'My Profile',exact:true}).waitFor();if(phase==='after')await snap('profile');await page.getByRole('link',{name:'Manage privacy choices'}).click();await page.getByRole('heading',{name:'My Privacy',exact:true}).waitFor();await snap('my-privacy');
await page.evaluate(u=>localStorage.setItem('vayuthon_user',JSON.stringify({...u,role:'volunteer'})),user);
user.role='volunteer';await goto('/dashboard?visual=volunteer#volunteerScan');await page.getByRole('button',{name:/Open QR scanner/i}).click();await page.getByRole('button',{name:'18 or older',exact:true}).click();await page.getByText(/Consent confirmation is still pending/).waitFor();await snap('scanner');user.role='participant';
await goto('/parent-form');await snap('parent-form');
await context.close();
}
await writeFile(`${out}/${phase}-browser-log.json`,JSON.stringify(logs,null,2));await browser.close();
