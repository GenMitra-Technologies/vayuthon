import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { adminRouter } from '../src/routes/admin.ts';
import { configRouter } from '../src/routes/config.ts';
import { registrationsRouter } from '../src/routes/registrations.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
const env = { EDITION_SLUG:'2026',ENVIRONMENT:'test',USE_MOCK_STORAGE:'true',ALLOW_MOCK_FOR_TESTS:'true',CONSENT_HASH_SALT:consentTestSalt,ADMIN_API_TOKEN:'capacity-test-administrator-token-long-enough' };
const app = new Hono();app.route('/api/admin',adminRouter);app.route('/api/config',configRouter);app.route('/api/registrations',registrationsRouter);
const patch=(limit,token=env.ADMIN_API_TOKEN)=>app.request('/api/admin/config',{method:'PATCH',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({squad_registration_limit:limit})},env);
const parameters=(name,fee=999)=>({editionSlug:'2026',teamName:name,problemStatement:'A useful open innovation project',solutionMedium:'software',captainName:'Captain',captainEmail:`${name}@example.test`,captainPhone:'9876543210',captainConsent:true,participants:[{name:'Captain',email:`${name}@example.test`,phone:'9876543210',participant_status:'independent',college:'',degree:'',is_captain:true}],fee,orderId:fee?`order-${name}`:null,provider:fee?'razorpay':'free_exemption'});

test('confirmed-only capacity, admin validation, full registration rejection, disable and in-flight payment completion',async()=>{
 const db=new DatabaseService(env);const old={...await db.getEventConfig('2026')};
 try {
  assert.equal((await patch(2,'')).status,401);
  for(const value of [0,-1,1.5,'150',2147483648])assert.equal((await patch(value)).status,400);
  assert.equal((await patch(1)).status,200);
  const a=await db.createTeamAtomic(parameters('capacity-a'));await db.createTeamAtomic(parameters('capacity-b'));
  assert.equal((await db.getRegistrationCapacity('2026')).confirmed,0);
  await db.markPaymentSuccess({orderId:'order-capacity-a'});
  const full=(await (await app.request('/api/config',{},env)).json()).config.registrationCapacity;
  assert.deepEqual(full,{limit:1,confirmed:1,remaining:0,full:true});
  await assert.rejects(db.createTeamAtomic(parameters('capacity-c')),/registration is full/);
  const res=await app.request('/api/registrations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({editionSlug:'2026',teamName:'Blocked Squad',plan:'team_pass',problemStatementTitle:'A useful project',captainConsent:true,consents:requiredConsents,participants:[{name:'Captain',email:'blocked@example.test',phone:'9876543210',participantStatus:'independent',isCaptain:true}]})},env);
  assert.equal(res.status,409);
  // A payment already in progress is still recorded and confirmed normally.
  await db.markPaymentSuccess({orderId:'order-capacity-b'});
  assert.equal((await db.getRegistrationCapacity('2026')).confirmed,2);
  assert.equal((await patch(null)).status,200);
  await db.createTeamAtomic(parameters('capacity-c'));
  assert.equal((await db.getRegistrationCapacity('2026')).full,false);
  assert.ok(a.team_id);
 }finally{await db.updateConfig('2026',old);}
});
