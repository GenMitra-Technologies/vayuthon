import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const leadId = '4fc66102-4e8b-429b-a38c-47a60dd180d2';
const collegeId = '4fc66102-4e8b-429b-a38c-47a60dd180d3';
const user = { id: 'fixture-helpdesk', email: 'staff@example.test', fullName: 'Fixture Helpdesk', role: 'helpdesk', isSystemToken: true };
const ok = (route, data = {}, status = 200) => route.fulfill({ status, json: { success: status < 400, ...data } });

test('staff can add and follow up a manual lead at phone width without filling optional fields', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token','test-session');
    localStorage.setItem('vayuthon_user',JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test','pending');
  },user);
  const submitted = [];
  const followUps = [];
  let lead = null;
  await page.route('**/*',async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route,{user});
    if (url.pathname === '/api/colleges/search') return ok(route,{colleges:[{id:collegeId,name:'Fixture Campus',city:'Guntur'}]});
    if (url.pathname === '/api/helpdesk/leads/manual' && route.request().method() === 'POST') {
      const input = route.request().postDataJSON();
      submitted.push(input);
      if (submitted.length === 1) return ok(route,{error:'Temporary fixture failure.'},503);
      lead = { id:'manual:'+leadId,account_id:leadId,account_type:'manual',captain_name:input.name,
        captain_email:input.email,captain_phone:input.mobile,organization:input.organization,registration_stage:'not_registered',
        lead:{stage:'new',updated_at:'2026-12-09T12:00:00Z'},notes:[] };
      return ok(route,{lead:{id:leadId}},201);
    }
    if (url.pathname === '/api/helpdesk/leads') return ok(route,{
      leads:url.searchParams.get('source') === 'manual' && lead ? [lead] : [], page:1,total:url.searchParams.get('source') === 'manual' && lead ? 1 : 0,
    });
    if (decodeURIComponent(url.pathname) === '/api/helpdesk/leads/manual:'+leadId) {
      followUps.push(route.request().postDataJSON());
      lead.lead = {stage:'contacted',updated_at:'2026-12-09T12:01:00Z'};
      lead.notes = [{id:'n',kind:'contact',channel:'call',stage:'contacted',note:'Fixture called',created_at:'2026-12-09T12:01:00Z'}];
      lead.registration_stage = 'confirmed';
      return ok(route,{lead:{...lead.lead,notes:lead.notes}});
    }
    if (url.pathname === '/api/helpdesk/leads/owners') return ok(route,{owners:[],viewerId:user.id});
    if (url.pathname.startsWith('/api/')) return ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin+'/dashboard/#helpdeskLeads');
  const add = page.getByRole('button',{name:'Add manual lead',exact:true});
  await add.click();
  const modal = page.getByRole('dialog',{name:'Add manual lead'});
  await modal.getByRole('textbox',{name:'Name',exact:true}).fill('Fixture Prospect');
  await modal.getByRole('textbox',{name:'Mobile number'}).fill('+91 98765-43201');
  const college = modal.getByRole('textbox',{name:'College or organisation (optional)'});
  await college.fill('Fixture');
  await modal.getByRole('button',{name:'Fixture Campus · Guntur'}).click();
  await expect(college).toHaveValue('Fixture Campus');
  await expect(modal.getByText('Selected: Fixture Campus')).toBeVisible();
  await college.fill('');
  const save = modal.getByRole('button',{name:'Save manual lead'});
  await save.click();
  await expect(modal.getByRole('alert')).toHaveText('Temporary fixture failure.');
  await expect(modal.getByRole('textbox',{name:'Name',exact:true})).toHaveValue('Fixture Prospect');
  await save.click();
  await expect(modal).toHaveCount(0);
  expect(submitted[1]).toEqual({name:'Fixture Prospect',mobile:'9876543201',email:null,organization:null,collegeId:null});
  await expect(page.getByRole('button',{name:'Manual leads',exact:true})).toHaveAttribute('aria-pressed','true');
  const row = page.getByRole('row',{name:/Fixture Prospect/});
  await expect(row).toContainText('No registration match yet');
  await row.click();
  const details = page.getByRole('dialog',{name:'Lead account details'});
  await details.getByRole('combobox',{name:'Follow-up status'}).selectOption('contacted');
  await details.getByRole('combobox',{name:'Log completed contact'}).selectOption('call');
  await details.getByRole('textbox',{name:'Internal note'}).fill('Fixture called');
  await details.getByRole('button',{name:'Save follow-up'}).click();
  await expect(details.getByText('Lead details saved.')).toBeVisible();
  await expect(details.getByText('Fixture called',{exact:true})).toBeVisible();
  expect(followUps[0]).toMatchObject({stage:'contacted',channel:'call',note:'Fixture called'});
  await details.getByRole('button',{name:'Close lead details'}).click();
  await expect(row).toContainText('Registration confirmed');
});

test('Admin CRM makes the empty college search actionable and keeps footer actions visible', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 510 });
  await page.addInitScript(u => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(u));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, { ...user, role: 'super_admin' });
  const saves = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user: { ...user, role: 'super_admin' } });
    if (url.pathname === '/api/colleges/search') return ok(route, { colleges: [] });
    if (url.pathname === '/api/helpdesk/leads/manual') {
      saves.push(route.request().postDataJSON());
      return ok(route, { lead: { id: leadId } }, 201);
    }
    if (url.pathname === '/api/helpdesk/leads') return ok(route, { leads: [], page: 1, total: 0 });
    if (url.pathname === '/api/helpdesk/leads/owners') return ok(route, { owners: [] });
    if (url.pathname.startsWith('/api/')) return ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/leads');
  await page.getByRole('button', { name: 'Add manual lead', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Add manual lead' });
  const name = modal.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toBeFocused();
  await name.fill('Fixture Prospect');
  await modal.getByRole('textbox', { name: 'Mobile number' }).fill('9876543201');
  await modal.getByRole('textbox', { name: 'College or organisation (optional)' }).fill('Fixture Robotics Club');
  await expect(modal.getByRole('status')).toHaveText('No colleges match. You can use the name you typed.');
  await modal.getByRole('button', { name: 'Use “Fixture Robotics Club” as organisation' }).click();
  const submit = modal.getByRole('button', { name: 'Save manual lead' });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await expect(modal.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport({ ratio: 1 });
  expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await submit.click();
  expect(saves[0]).toMatchObject({ name: 'Fixture Prospect', mobile: '9876543201', organization: 'Fixture Robotics Club', collegeId: null });
  await expect(page.getByRole('button', { name: 'Manual leads', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Manual lead saved.' })).toBeVisible();
});
