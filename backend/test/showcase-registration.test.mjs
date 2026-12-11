import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import worker from '../src/index.ts';
import { mockStorage } from '../src/services/supabase.ts';
import { createShowcaseRouters } from '../src/routes/showcase-registration.ts';
import { makeShowcaseRepository } from '../src/services/showcase-registration.ts';
import { REGISTRATION_PLANS } from '../../shared/registration-plans.ts';

const env = {
  ENVIRONMENT: 'test', EDITION_SLUG: 'showcase-fixture', USE_MOCK_STORAGE: 'true',
  ADMIN_API_TOKEN: 'static-workflow-token-not-valid-in-showcase-12345',
};
const management = '/api/admin/showcase';
const presentation = '/api/showcase/presentation';
const registrationDate = '2026-12-01';
const actorIds = Object.fromEntries(['super_admin', 'admin', 'helpdesk', 'captain', 'participant', 'reviewer'].map(role =>
  [role, crypto.randomUUID()]));
const config = { registration_plans: Object.values(REGISTRATION_PLANS), spot_registration_surcharge: 137, min_team_size: 2, max_team_size: 5 };

function setProfiles(t) {
  const generated = Object.entries(actorIds).map(([role,id]) => ({ id, role, email: role + '@fixture.invalid' }));
  mockStorage.profiles.push(...generated);
  t.after(() => {
    for (const profile of generated) mockStorage.profiles.splice(mockStorage.profiles.indexOf(profile), 1);
  });
}
function record(id, overrides = {}) {
  return {
    squadId: 'SHOWCASE-' + id, teamName: 'Synthetic Squad ' + id, registeredAt: registrationDate,
    status: 'confirmed', institution: 'Fictional University', track: 'software', category: 'Open Innovation',
    problemStatement: 'Synthetic presentation registration', projectTitle: 'Example Project',
    projectDescription: 'A demonstration only.', planId: 'team_pass_meals', registrationKind: 'spot',
    paymentStatus: 'paid', paymentDate: '2026-12-02',
    members: [{ name:'Demo Captain', role:'captain', completed:true }, {name:'Demo Member', role:'member', completed:true}],
    ...overrides,
  };
}
function fixture(t) {
  setProfiles(t);
  let settings = { enabled: false, mode: 'live', audience: 'super_admin', revision: 0 };
  const entries = [];
  const audit = [];
  const calls = [];
  const live = Object.freeze([Object.freeze({
    id:'VAYU26-SQ-0001', squadId:'VAYU26-SQ-0001', teamName:'Genuine fixture', registeredAt:'2026-12-01T00:00:00.000Z',
    status:'confirmed', institution:'Genuine University', track:'hardware', problemStatement:'Existing project headline', teamSize:4,
  })]);
  let beforeLive = null;
  const store = {
    snapshot: async () => structuredClone({ settings, records: entries, audit }),
    viewer: async (role, metadataOnly = false) => {
      if (role === 'admin' && (!settings.enabled || settings.audience !== 'admin_staff')) throw { code: '42501' };
      return structuredClone({ settings, records: settings.enabled && !metadataOnly ? entries : [] });
    },
    command: async (action, payload) => {
      calls.push([action,payload]);
      if (action === 'settings') {
        if (payload.expectedRevision !== settings.revision) throw { code: '40001' };
        const { enabled, mode, audience } = payload;
        settings = {enabled, mode, audience, revision:settings.revision + 1};
      }
      if (action === 'disable') settings = { ...settings, enabled:false, mode:'live', revision:settings.revision + 1 };
      const entry = payload.id ? entries.find(e => e.id === payload.id) : null;
      if (payload.id && !entry) throw { code: 'P0002' };
      if (entry && entry.revision !== payload.expectedRevision) throw { code: '40001' };
      if (action === 'save' && entry) Object.assign(entry, { record:payload.record, revision:entry.revision + 1 });
      if (action === 'save' && !entry) entries.push({ id:crypto.randomUUID(), record:payload.record, revision:1 });
      if (action === 'delete') entries.splice(entries.indexOf(entry), 1);
      if (action === 'import') entries.push(...payload.records.map(record => ({ id:crypto.randomUUID(), record, revision:1 })));
      if (['save','delete','import'].includes(action)) settings = { ...settings, revision:settings.revision + 1 };
      audit.push({action, actor:actorIds.super_admin});
    },
    config: async () => config,
    live: async () => { if (beforeLive) await beforeLive(); return [...live]; },
    liveDetail: async id => live.find(item => item.id === id) || null,
    liveAccounts: async () => {
      if (beforeLive) await beforeLive();
      return [
        { displayName:'Registration account', role:'captain', createdAt:'2026-12-01' },
        { displayName:'Registration account', role:'participant', createdAt:'2026-12-02' },
      ];
    },
    livePayments: async () => {
      if (beforeLive) await beforeLive();
      return [
        { id:'registration-VAYU26-SQ-0001', squadId:'VAYU26-SQ-0001', teamName:'Genuine fixture', status:'paid',
          amount:499.45, currency:'INR', paymentDate:'2026-12-02' },
        { id:'registration-VAYU26-SQ-0002', squadId:'VAYU26-SQ-0002', teamName:'Genuine pending fixture', status:'failed',
          amount:1199, currency:'INR', paymentDate:'2026-12-03' },
      ];
    },
  };
  const routers = createShowcaseRouters(() => store);
  const app = new Hono();
  app.route(management, routers.showcaseManagementRouter);
  app.route(presentation, routers.showcasePresentationRouter);
  const req = (path, role, body) => app.request(path, {
    ...(body ? {method:'POST',body:JSON.stringify(body)} : {}),
    headers: { 'Content-Type':'application/json', ...(role ? {Authorization:'Bearer mock-jwt-' + actorIds[role]} : {}) },
  }, env);
  return { req, calls, entries, live, setBeforeLive: fn => {beforeLive=fn;} };
}

test('only a primary Super Admin can manage; actual mounted URLs reject anonymous and system tokens', async t => {
  const { req, calls } = fixture(t);
  assert.equal((await req(management)).status,401);
  for (const role of ['admin','helpdesk','captain','participant','reviewer']) {
    assert.equal((await req(management,role)).status,403);
    assert.equal((await req(management,role,{action:'disable',payload:{}})).status,403);
  }
  const r = await req(management,'super_admin');
  assert.equal(r.status,200);
  assert.match(r.headers.get('Cache-Control'), /private.*no-store/);
  const {settings,counts,teamLimits} = await r.json();
  assert.deepEqual(settings,{enabled:false,mode:'live',audience:'super_admin',revision:0});
  assert.deepEqual(counts,{live:1,showcase:0,liveConfirmed:1,showcaseConfirmed:0});
  assert.deepEqual(teamLimits,{min:2,max:5});
  for (const path of [management,presentation,presentation+'/status']) {
    const request = new Request('https://vayuthon.test'+path,{headers:{Authorization:'Bearer '+env.ADMIN_API_TOKEN}});
    assert.equal((await worker.fetch(request,env)).status,401);
  }
  for (const path of [presentation,presentation+'/status',presentation+'/SHOWCASE-01']) {
    assert.equal((await req(path,'reviewer')).status,403);
    assert.equal((await req(path,'admin')).status,403);
  }
  assert.equal(calls.length,0);
});

test('create, edit, valid atomic import and CAS deletion stay on the isolated command path', async t => {
  const { req, entries, calls, live } = fixture(t);
  const act = (action,payload) => req(management,'super_admin',{action,payload});
  const liveBefore = JSON.stringify(live);
  const first = record('01');
  assert.equal((await act('save',{record:first})).status,200);
  assert.equal(entries.length,1);
  const { record:stored, id, revision } = entries[0];
  assert.deepEqual(stored.payment,{
    planName:'Team Pass + Meals', baseFee:REGISTRATION_PLANS.team_pass_meals.price, surcharge:137,
    total:REGISTRATION_PLANS.team_pass_meals.price + 137, currency:'INR', status:'paid',
    reference:'SIM-PAY-SHOWCASE-01', date:'2026-12-02T00:00:00.000Z', mealsEligible:true,
  });
  assert.equal(stored.sampleInvoice.label,'Sample invoice — simulation only');
  assert.equal(stored.sampleInvoice.lines[1].amount,137);
  assert.match(stored.members[0].email,/\.invalid$/);
  assert.match(stored.members[0].mobile,/^00000\d{5}$/);
  assert.equal(stored.timeline.at(-1).label,'Registration confirmed in simulation');
  assert.equal(stored.accommodation.status,'not_applied');
  assert.equal((await act('save',{id,expectedRevision:revision,record:{
    ...first, planId:'team_pass', registrationKind:'regular',
    accommodation:{status:'approved',places:2,origin:'Fictional Campus',arrival:'After 6 PM',remarks:'Sample note'},
  }})).status,200);
  assert.equal(entries[0].record.accommodation.remarks,'Sample note');
  assert.equal(entries[0].record.payment.mealsEligible,false);
  assert.equal(entries[0].record.payment.surcharge,0);
  const before = calls.length;
  assert.equal((await act('import',{records:[record('02'),record('02')]})).status,400);
  assert.equal((await act('import',{records:[record('03'),record('04',{paymentDate:undefined})]})).status,400);
  assert.equal((await act('save',{record:{...first,payment:{total:0}}})).status,400);
  assert.equal((await act('save',{record:{
    ...first,members:[{name:'Demo', email:'example@deliverable.test', role:'captain', completed:true}],
  }})).status,400);
  assert.equal((await act('save',{record:{
    ...first,members:[{name:'Demo', mobile:'9876543210', role:'captain', completed:true}],
  }})).status,400);
  assert.equal((await act('save',{record:{...first,paymentDate:'2026-11-30'}})).status,400);
  assert.equal((await act('save',{record:{...first,squadId:'VAYU26-SQ-0002'}})).status,400);
  assert.equal(calls.length,before);
  assert.equal((await act('import',{records:[record('02'),record('03')]})).status,200);
  assert.equal(entries.length,3);
  assert.equal((await act('delete',{id,expectedRevision:revision})).status,409);
  assert.equal((await act('delete',{id,expectedRevision:revision+1})).status,200);
  assert.equal(entries.length,2);
  assert.equal(JSON.stringify(live),liveBefore);
});

test('live, combined and showcase directory stay disclosed and disable wins over an in-flight live read', async t => {
  const { req, setBeforeLive } = fixture(t);
  const get = (suffix='',role='super_admin') => req(presentation+suffix,role);
  const act = (action,payload) => req(management,'super_admin',{action,payload});
  await act('save',{record:record('01')});
  let view = await (await get()).json();
  assert.equal(view.mode,'live');
  assert.equal(view.disclosure,null);
  assert.deepEqual(view.records.map(r=>r.squadId),['VAYU26-SQ-0001']);
  assert.equal((await get('/SHOWCASE-01')).status,404);
  assert.equal((await act('settings',{enabled:true,mode:'combined',audience:'admin_staff',expectedRevision:1})).status,200);
  view = await (await get('','admin')).json();
  assert.equal(view.mode,'combined');
  assert.match(view.disclosure,/synthetic squad registrations/);
  assert.equal(view.matched,2);
  const filtered = await (await get('?q=synthetic&track=software&status=confirmed')).json();
  assert.equal(filtered.matched,1);
  assert.equal(filtered.records[0].squadId,'SHOWCASE-01');
  assert.equal((await get('/SHOWCASE-01','admin')).status,200);
  const detail = await(await get('/VAYU26-SQ-0001','admin')).json();
  assert.equal(detail.details,undefined);
  assert.equal((await act('settings',{enabled:true,mode:'showcase',audience:'super_admin',expectedRevision:2})).status,200);
  view = await (await get()).json();
  assert.equal(view.mode,'showcase');
  assert.equal(view.records.length,1);
  assert.equal((await get('/VAYU26-SQ-0001')).status,404);
  assert.equal((await get('/status','admin')).status,403);
  assert.equal((await act('settings',{enabled:true,mode:'combined',audience:'admin_staff',expectedRevision:3})).status,200);
  let raced = false;
  setBeforeLive(async()=>{ if(!raced) {raced=true; await act('disable',{});} });
  assert.equal((await get('','admin')).status,403);
  view = await (await get()).json();
  assert.equal(view.mode,'live');
  assert.equal(view.disclosure,null);
  assert.equal(view.records.length,1);
  assert.equal((await get('/SHOWCASE-01')).status,404);
  const after = await (await req(management,'super_admin')).json();
  assert.equal(after.counts.liveConfirmed,1);
  assert.equal(after.counts.showcaseConfirmed,1);
  assert.equal(after.audit.at(-1).action,'disable');
});

test('database adapter only reads genuine display metadata and sends writes to the isolated RPC', async t => {
  const visited = [];
  t.mock.method(globalThis,'fetch',async (request,options) => {
    const url = new URL(request);
    assert.equal(url.hostname,'fixture.invalid');
    visited.push([url.pathname, options.method]);
    if (url.pathname === '/rest/v1/teams') {
      assert.equal(options.method,'GET');
      assert.equal(url.searchParams.get('edition_slug'),'eq.showcase-fixture');
      assert.equal(url.searchParams.get('select'),
        'public_id,team_name,created_at,status,solution_medium,theme,problem_statement_title,participants(is_captain,college)');
      return Response.json([{
        public_id:'VAYU26-SQ-0001',team_name:'Example',created_at:'2026-12-01',status:'confirmed',
        solution_medium:'software',theme:'Open Innovation',problem_statement_title:'A project',
        captain_phone:'private value',amount_paid:12345,
        participants:[{is_captain:true,college:'Example University',name:'Private name',email:'private email'}],
      }]);
    }
    assert.equal(url.pathname,'/rest/v1/rpc/showcase_registration');
    const body = JSON.parse(options.body);
    assert.equal(body.p_edition,'showcase-fixture');
    assert.equal(body.p_action,'disable');
    assert.equal(body.p_actor,actorIds.super_admin);
    return Response.json({success:true});
  });
  const repository = makeShowcaseRepository({
    SUPABASE_URL:'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY:'fixture-key-never-real',
  },env.EDITION_SLUG,actorIds.super_admin);
  const [row] = await repository.live();
  assert.deepEqual(Object.keys(row).sort(),[
    'category','id','institution','problemStatement','registeredAt','squadId','status','teamName','teamSize','track',
  ]);
  assert.equal(row.institution,'Example University');
  assert.equal(row.teamSize,1);
  await repository.command('disable',{});
  assert.deepEqual(visited,[['/rest/v1/teams','GET'],['/rest/v1/rpc/showcase_registration','POST']]);
});


test('presentation authentication does not provision an account or query an impersonation session', async t => {
  const routers = createShowcaseRouters(() => { throw new Error('Unauthorized requests must never open a showcase repository.'); });
  const app = new Hono();
  app.route(presentation, routers.showcasePresentationRouter);
  const cloud = { SUPABASE_URL:'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY:'fixture-key-never-real' };
  const userId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const token = 'fixture.' + Buffer.from(JSON.stringify({ sub:userId, session_id:sessionId })).toString('base64url') + '.fixture';
  const visited = [];
  t.mock.method(globalThis,'fetch',async (request, options) => {
    const url = new URL(request);
    const method = options?.method ?? request?.method ?? 'GET';
    assert.equal(url.hostname,'fixture.invalid');
    visited.push([url.pathname,method]);
    if (url.pathname === '/auth/v1/user') {
      const provided = new Headers(options?.headers ?? request?.headers).get('Authorization');
      return provided === 'Bearer ' + token
        ? Response.json({ id:userId,email:'fixture@example.invalid',user_metadata:{full_name:'Fixture'} })
        : Response.json({ msg:'Invalid session' },{status:401});
    }
    if (url.pathname === '/rest/v1/rpc/is_auth_session_active') return Response.json(true);
    assert.equal(url.pathname,'/rest/v1/profiles');
    assert.equal(method,'GET');
    return Response.json(null);
  });
  const expired = await app.request(presentation,{headers:{Authorization:'Bearer mock-impersonation-fixture'}},cloud);
  assert.equal(expired.status,401);
  const absent = await app.request(presentation,{headers:{Authorization:'Bearer '+token}},cloud);
  assert.equal(absent.status,403);
  assert.deepEqual(visited,[
    ['/auth/v1/user','GET'],['/auth/v1/user','GET'],
    ['/rest/v1/rpc/is_auth_session_active','POST'],['/rest/v1/profiles','GET'],
  ]);
});


test('overview, accounts and payments respect all three modes and reflect only presentation totals', async t => {
  const { req } = fixture(t);
  const get = (suffix, role='super_admin') => req(presentation+suffix,role);
  const action = (action,payload) => req(management,'super_admin',{action,payload});
  assert.equal((await action('save',{record:record('PAID')})).status,200);
  assert.equal((await action('save',{record:record('DUE',{status:'pending_payment',paymentStatus:'pending',paymentDate:undefined,
    planId:'team_pass',registrationKind:'regular'})})).status,200);

  let view = await (await get('/overview')).json();
  assert.equal(view.mode,'live');
  assert.equal(view.disclosure,null);
  assert.deepEqual(view.counts,{squads:1,confirmed:1,accounts:2,payments:2,paidPayments:1,paidAmount:499.45,currency:'INR'});
  const denied = await get('/accounts','admin');
  assert.equal(denied.status,403);
  assert.match(denied.headers.get('Cache-Control'),/no-store/);
  assert.equal((await get('/payments','captain')).status,403);

  assert.equal((await action('settings',{enabled:true,mode:'combined',audience:'admin_staff',expectedRevision:2})).status,200);
  view = await (await get('/overview','admin')).json();
  assert.equal(view.mode,'combined');
  assert.match(view.disclosure,/synthetic squad registrations/);
  assert.deepEqual(view.counts,{squads:3,confirmed:2,accounts:6,payments:4,paidPayments:2,paidAmount:1835.45,currency:'INR'});
  let data = await (await get('/accounts?role=captain&q=demo')).json();
  assert.equal(data.total,6);
  assert.equal(data.matched,2);
  assert.deepEqual(data.records.map(row=>row.displayName),['Demo Captain','Demo Captain']);
  data = await (await get('/payments?status=paid&q=VAYU')).json();
  assert.equal(data.total,4);
  assert.equal(data.matched,1);
  assert.equal(data.records[0].squadId,'VAYU26-SQ-0001');

  assert.equal((await action('settings',{enabled:true,mode:'showcase',audience:'super_admin',expectedRevision:3})).status,200);
  view = await (await get('/overview')).json();
  assert.equal(view.mode,'showcase');
  assert.deepEqual(view.counts,{squads:2,confirmed:1,accounts:4,payments:2,paidPayments:1,paidAmount:1336,currency:'INR'});
  data = await (await get('/payments')).json();
  assert.ok(data.records.every(row=>row.squadId.startsWith('SHOWCASE-')));

  assert.equal((await action('disable',{})).status,200);
  assert.equal((await get('/overview','admin')).status,403);
  assert.equal((await (await get('/accounts')).json()).total,2);
  assert.equal((await (await get('/payments')).json()).total,2);
  const bad = await get('/payments?status=unknown');
  assert.equal(bad.status,400);
});

test('presentation overview and payment revisions fail closed if disabled during live data reads', async t => {
  const { req, setBeforeLive } = fixture(t);
  const act = (action,payload) => req(management,'super_admin',{action,payload});
  await act('save',{record:record('PAID')});
  await act('settings',{enabled:true,mode:'combined',audience:'admin_staff',expectedRevision:1});
  let raced;
  setBeforeLive(() => raced ??= act('disable',{}));
  const result = await req(presentation+'/overview','admin');
  assert.equal(result.status,403);
  assert.doesNotMatch(JSON.stringify(await result.json()),/synthetic squad registrations/);
  const superView = await(await req(presentation+'/payments','super_admin')).json();
  assert.equal(superView.mode,'live');
  assert.equal(superView.total,2);
  assert.ok(superView.records.every(row=>row.squadId.startsWith('VAYU')));
});

test('genuine account/payment projections do not select identifiers or duplicate attempts, and exclude upgrades/retired rows', async t => {
  const hits = [];
  const gate = new Date('2026-11-10T00:00:00Z').toISOString();
  const close = new Date('2026-12-20T00:00:00Z').toISOString();
  const attempt = (status,amount_subunits,verified_at,extra={}) => ({ status,amount_subunits,verified_at,
    created_at:verified_at,currency:'INR',...extra });
  t.mock.method(globalThis,'fetch',async (request, options) => {
    const url = new URL(request);
    const select = url.searchParams.get('select');
    assert.equal(url.hostname,'fixture.invalid');
    assert.equal(options.method,'GET');
    hits.push(url.pathname);
    if (url.pathname.endsWith('/event_config')) {
      assert.equal(select,'registration_open_at,registration_close_at,end_at');
      assert.equal(url.searchParams.get('edition_slug'),'eq.showcase-fixture');
      return Response.json({registration_open_at:gate,end_at:close});
    }
    if (url.pathname.endsWith('/profiles')) {
      assert.equal(select,'role,created_at');
      assert.match(url.searchParams.get('role'),/captain,participant/);
      assert.deepEqual(url.searchParams.getAll('created_at'),['gte.'+gate,'lte.'+close]);
      return Response.json([{role:'participant',created_at:'2026-12-01T20:22:28Z',
        id:'PRIVATE_INTERNAL_ACCOUNT_ID',full_name:'PRIVATE_ACCOUNT_NAME',phone:'PRIVATE_MOBILE'}]);
    }
    assert.equal(url.pathname,'/rest/v1/teams');
    assert.equal(url.searchParams.get('edition_slug'),'eq.showcase-fixture');
    assert.equal(url.searchParams.get('payments.edition_slug'),'eq.showcase-fixture');
    assert.equal(select,'public_id,team_name,payments(status,amount_subunits,refunded_subunits,currency,verified_at,created_at,upgrade_for_plan,plan_change_retired_at)');
    return Response.json([
      {public_id:'VAYU26-SQ-0001',team_name:'Public Team',payments:[
        attempt('success',70000,'2026-11-30T00:00:00Z',{refunds:'unused',payment_id:'PRIVATE_CAPTURE_ID'}),
        attempt('success',50000,'2026-12-01T20:00:00Z',{refunded_subunits:1000,payment_id:'PRIVATE_CAPTURE_ID'}),
        attempt('created',99900,'2026-12-03T00:00:00Z',{order_id:'PRIVATE_ORDER_ID'}),
        attempt('success',99999,'2026-12-02T00:00:00Z',{upgrade_for_plan:'upgrade'}),
      ]},
      {public_id:'VAYU26-SQ-0002',team_name:'Public Refund Team',payments:[
        attempt('refunded',49900,'2026-12-01T00:00:00Z',{refunded_subunits:49900}),
        attempt('created',99900,'2026-12-03T00:00:00Z',{plan_change_retired_at:'2026-12-04'}),
      ]},
      {public_id:'VAYU26-SQ-0003',team_name:'Public Pending Team',payments:[
        attempt('failed',49900,'2026-12-01T00:00:00Z'),
        attempt('processing',119900,'2026-12-03T00:00:00Z'),
      ]},
      {public_id:'VAYU26-SQ-0004',team_name:'Public Draft Team',payments:[]},
      {public_id:'VAYU26-SQ-0005',team_name:'Public Fully Refunded Team',payments:[
        attempt('success',49900,'2026-12-01T00:00:00Z',{refunded_subunits:49900}),
      ]},
    ]);
  });
  const repository = makeShowcaseRepository({
    SUPABASE_URL:'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY:'fixture-key-never-real',
  },env.EDITION_SLUG,actorIds.super_admin);
  const accounts = await repository.liveAccounts();
  assert.deepEqual(accounts,[{displayName:'Registration account',role:'participant',createdAt:'2026-12-02'}]);
  const payments = await repository.livePayments();
  assert.deepEqual(payments.map(row => [row.squadId,row.status,row.amount]),[
    ['VAYU26-SQ-0001','paid',490],['VAYU26-SQ-0002','refunded',499],['VAYU26-SQ-0003','pending',1199],['VAYU26-SQ-0005','refunded',499],
  ]);
  assert.equal(payments[0].paymentDate,'2026-12-02');
  assert.doesNotMatch(JSON.stringify({ accounts,payments }),/PRIVATE/);
  assert.deepEqual(hits,['/rest/v1/event_config','/rest/v1/profiles','/rest/v1/teams']);
});


test('original dashboard overlay reads only authorized synthetic projections', async t => {
  const { req, calls } = fixture(t);
  const path = presentation + '/dashboard-squads';
  assert.equal((await req(path)).status, 401);
  assert.equal((await req(path, 'admin')).status, 403);
  assert.equal((await req(path, 'helpdesk')).status, 403);
  assert.deepEqual((await (await req(path, 'super_admin')).json()).records, []);
  const act = (action, payload) => req(management, 'super_admin', {action, payload});
  assert.equal((await act('save', {record: record('NATIVE')})).status, 200);
  assert.equal((await act('settings', {enabled:true, mode:'combined', audience:'admin_staff', expectedRevision:1})).status, 200);
  const response = await req(path, 'admin');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control'), /private.*no-store/);
  const data = await response.json();
  assert.equal(data.mode, 'combined');
  assert.deepEqual(data.records.map(row => row.id), ['SHOWCASE-NATIVE']);
  assert.equal(data.records[0].members[0].name, 'Demo Captain');
  assert.equal(data.records[0].members[0].email, undefined);
  assert.equal(data.records[0].payment, undefined);
  assert.equal(data.records[0].sampleInvoice, undefined);
  assert.equal((await act('disable', {})).status, 200);
  assert.equal((await req(path, 'admin')).status, 403);
  assert.deepEqual((await (await req(path, 'super_admin')).json()).records, []);
  assert.deepEqual(calls.map(([action]) => action), ['save', 'settings', 'disable']);
});
