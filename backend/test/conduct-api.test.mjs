import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import {mockStorage,DatabaseService} from '../src/services/supabase.ts';
const env={ENVIRONMENT:'test',USE_MOCK_STORAGE:'true',ADMIN_API_TOKEN:'conduct-test-only-admin-credential-more-than-32'};
const headers={Authorization:`Bearer ${env.ADMIN_API_TOKEN}`,'Content-Type':'application/json'};
for(const path of ['/api/admin/conduct','/api/admin/conduct/preview','/api/admin/conduct/export'])test(`confidential GET ${path} rejects public and ordinary roles`,async()=>{
 assert.equal((await app.request(path,{},env)).status,401);
 for(const role of ['participant','captain','judge','mentor','volunteer','coordinator','onboarder']){
  mockStorage.profiles.push({id:`conduct-${role}`,email:`${role}@example.test`,role});
  const response=await app.request(path,{headers:{Authorization:`Bearer mock-jwt-conduct-${role}`}},env);
  assert.equal(response.status,403);
 }
 const response=await app.request(path,{headers},env);assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control'),/no-store/);
});
test('all conduct writes reject ordinary roles',async()=>{for(const action of ['configure','lock','mark']){const res=await app.request('/api/admin/conduct',{method:'POST',headers:{...headers,Authorization:'Bearer mock-jwt-conduct-participant'},body:JSON.stringify({action,revision:0,payload:{}})},env);assert.equal(res.status,403);}});
test('public and external read APIs never include conduct tables or scores',async()=>{
 mockStorage.conduct={2026:{settings:{revision:0,locked:false,config:null},marks:[{note:'CONFIDENTIAL_CONDUCT_SENTINEL'}],audit:[]}};
 for(const path of ['/api/config','/api/leaderboard','/api/content/sponsors']){const response=await app.request(path,{},env);assert.doesNotMatch(await response.text(),/CONFIDENTIAL_CONDUCT_SENTINEL|conduct_marks|conduct_settings/);}
});
test('production never accepts mock session token',async()=>{const db=new DatabaseService(env);db.isLive=true;db.client={auth:{getUser:async()=>({data:{user:null},error:null})}};assert.equal(await db.getUserByToken('mock-jwt-conduct-participant'),null);});
