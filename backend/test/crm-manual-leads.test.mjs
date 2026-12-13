import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { crmMobile } from '../../shared/crm-manual-leads.ts';
import { matchManualRegistration } from '../src/services/crm-manual-matching.ts';
import { PaymentsService } from '../src/services/database/payments.ts';
import { AccountsService } from '../src/services/database/accounts.ts';
import { mockStorage } from '../src/services/database/mock-storage.ts';
import { helpdeskRouter } from '../src/routes/helpdesk.ts';
import { DatabaseService } from '../src/services/supabase.ts';

const mobile = '9876543201';
const email = 'fixture-prospect@example.test';
const actor = '802e41ba-f372-4588-b5be-c7de6c33e1b9';

test('manual mobile normalization accepts Indian dialing formats, not unrelated values', () => {
  for (const value of [mobile, '+91 98765-43201', '09876543201', '919876543201']) assert.equal(crmMobile(value), mobile);
  for (const value of ['', '555', 'call 9876543201', '+44 9876543201', '1234567890', null]) assert.equal(crmMobile(value), null);
});

test('matching requires exact phone and does not pick an ambiguous candidate', () => {
  const one = { id: 'a', phone: mobile, email };
  const two = { id: 'b', phone: '+91' + mobile, email: 'different@example.test' };
  const team = { id: 't', public_id: 'VAYU26-SQ-0001', status: 'pending_payment', captain_user_id: 'a',
    captain_phone: '9876543202', payments: [{ status: 'created', plan_change_retired_at: null }] };
  assert.equal(matchManualRegistration({ mobile }, [one, two], [team], []).registration_stage, 'needs_review');
  assert.equal(matchManualRegistration({ mobile, email }, [two], [], []).registration_stage, 'needs_review');
  assert.equal(matchManualRegistration({ mobile, email }, [{ ...one, phone: '9876543209' }], [], []).registration_stage, 'not_registered');
  assert.equal(matchManualRegistration({ mobile, email }, [one, two], [team], []).registration_stage, 'payment_pending');
  assert.equal(matchManualRegistration({ mobile }, [], [{ ...team, captain_phone: mobile, status: 'checked_in' }], []).registration_stage, 'confirmed');
  assert.equal(matchManualRegistration({ mobile, email }, [one], [{ ...team, captain_user_id: 'another', status: 'confirmed' }],
    [{ team_id: team.id, phone: '9876543202', user_id: 'a' }]).registration_stage, 'confirmed');
});

test('existing manual prospect does not restrict signup, and its original note survives matches', async () => {
  const saved = { ...mockStorage };
  try {
    Object.assign(mockStorage, { users: [], profiles: [], teams: [], participants: [], payments: [], crmManualLeads: [] });
    const conn = { isLive: false, environment: 'development', assertCanExecute() {} };
    const crm = new PaymentsService(conn, {});
    const accounts = new AccountsService(conn, {});
    const entry = await crm.createManualCrmLead('2026', actor, { name: 'Manual Fixture', mobile, email, organization: null, collegeId: null });
    assert.equal((await crm.listManualCrmLeads('2026', '', 10, 1)).leads[0].registration_stage, 'not_registered');
    await assert.rejects(crm.createManualCrmLead('2026', actor, { name: 'Duplicate', mobile }), /already exists/);
    const before = (await crm.listManualCrmLeads('2026', '', 10, 1)).leads[0];
    await crm.updateManualCrmLead(entry.id, actor, { editionSlug: '2026', stage: 'contacted', nextFollowUpAt: '2026-12-10',
      followUpTime: '18:00', note: 'Private fixture note', channel: 'call', expectedUpdatedAt: before.lead.updated_at });
    await assert.rejects(crm.updateManualCrmLead(entry.id, actor, { editionSlug: '2026', stage: 'new',
      nextFollowUpAt: null, expectedUpdatedAt: before.lead.updated_at }), /lead changed/);
    const signup = await accounts.signUpUser({ fullName: 'Actual Fixture', phone: mobile, email, password: 'Fixture-only-password1' });
    assert.equal(signup.user.email, email);
    let current = (await crm.listManualCrmLeads('2026', '+91 ' + mobile, 10, 1)).leads[0];
    assert.equal(current.registration_stage, 'squad_pending');
    assert.equal(current.captain_name, 'Manual Fixture');
    assert.ok(current.notes.some(note => note.note === 'Private fixture note'));
    mockStorage.teams.push({ id: 'team', public_id: 'VAYU26-SQ-0001', edition_slug: '2026',
      captain_user_id: signup.user.id, captain_phone: mobile, captain_email: email, status: 'confirmed' });
    current = (await crm.listManualCrmLeads('2026', '', 10, 1)).leads[0];
    assert.equal(current.registration_stage, 'confirmed');
    assert.equal(current.lead.stage, 'contacted');
    assert.equal(current.matched_public_id, 'VAYU26-SQ-0001');
    assert.equal((await crm.listHelpdeskLeads('2026')).total, 0, 'confirmed squad does not enter the active registration queue');
    assert.equal((await crm.listManualCrmLeads('2027', '', 10, 1)).total, 0);
  } finally {
    delete mockStorage.crmManualLeads;
    Object.assign(mockStorage, saved);
  }
});

test('staff-only manual creation accepts optional fields blank and selects a canonical college', async () => {
  const p = DatabaseService.prototype;
  const methods = ['getUserByToken','getSquadImpersonationByToken','getRoleGrants','createManualCrmLead','getCollegeById'];
  const original = Object.fromEntries(methods.map(key => [key,p[key]]));
  const inputs = [];
  p.getUserByToken = async role => role === 'impersonation' ? null : ({ id: actor, role, email: 'staff@example.test', fullName: 'Fixture Staff' });
  p.getSquadImpersonationByToken = async token => token === 'impersonation' ? { mode: 'account', targetUserId: actor, targetRole: 'admin' } : null;
  p.getRoleGrants = async () => [];
  p.createManualCrmLead = async (...args) => { inputs.push(args); return { id: actor }; };
  p.getCollegeById = async () => ({ id: actor, name: 'Directory College', status: 'approved' });
  try {
    const app = new Hono().route('/api/helpdesk',helpdeskRouter);
    const req = (role, body) => app.request('/api/helpdesk/leads/manual', { method:'POST',
      headers: { 'Content-Type':'application/json', ...(role ? { Authorization:'Bearer '+role } : {}) },
      body: JSON.stringify(body) }, { ENVIRONMENT:'test', EDITION_SLUG:'2026' });
    const valid = { name:'Prospect',mobile:'+91 9876543201' };
    assert.equal((await req(null,valid)).status,401);
    assert.equal((await req('participant',valid)).status,403);
    assert.equal((await req('impersonation',valid)).status,403);
    assert.equal((await req('admin',{ ...valid, mobile:'' })).status,400);
    assert.equal((await req('admin',{ ...valid, email:'x%0A@example.test' })).status,400);
    assert.equal(inputs.length,0);
    const saved = await req('admin',valid);
    assert.equal(saved.status,201);
    assert.equal(saved.headers.get('cache-control'),'private, no-store');
    assert.deepEqual(inputs[0],['2026', actor, { name:'Prospect',mobile,email:null,organization:null,collegeId:null }]);
    assert.equal((await req('helpdesk',{ ...valid,collegeId:actor,organization:'Ignore tampered display name',email:'Lead@Example.Test' })).status,201);
    assert.equal(inputs[1][2].organization,'Directory College');
    assert.equal(inputs[1][2].email,'lead@example.test');
  } finally { Object.assign(p,original); }
});
