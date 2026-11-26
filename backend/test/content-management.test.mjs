import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';

const adminHeaders = {
  'Authorization': 'Bearer e9e5115e1ee79111d8fd84a12743b63074edaf9ccb21342cb5a611cb3a3368cf',
  'Content-Type': 'application/json',
};

const mockEnv = {
  ENVIRONMENT: 'test',
  EDITION_SLUG: '2026',
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  ADMIN_API_TOKEN: 'e9e5115e1ee79111d8fd84a12743b63074edaf9ccb21342cb5a611cb3a3368cf',
};

test('Content Management Suite: Public Content Endpoints', async (t) => {
  await t.test('GET /api/content/config returns operational event configuration', async () => {
    const res = await app.request('/api/content/config', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.config);
    assert.equal(data.config.edition_slug, '2026');
  });

  await t.test('GET /api/content/schedule returns active milestones', async () => {
    const res = await app.request('/api/content/schedule', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.schedule));
    assert.ok(data.schedule.length >= 5);
  });

  await t.test('GET /api/content/prizes returns podium and special awards', async () => {
    const res = await app.request('/api/content/prizes', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.prizes));
    assert.ok(data.prizes.some((p) => p.rank_or_title.includes('1st Place')));
  });

  await t.test('GET /api/content/sponsors returns partner brands', async () => {
    const res = await app.request('/api/content/sponsors', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.sponsors));
    assert.equal(data.sponsors.length, 0);
    assert.equal(data.showPartnershipCategoriesWithSponsors, false);
  });

  await t.test('Sponsor inquiries persist and are available only to administrators', async () => {
    const submitRes = await app.request('/api/content/sponsor-inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Example Labs',
        contactName: 'Avery Patel',
        email: 'avery@example.com',
        phone: '+91 90000 00000',
        role: 'Partnerships Lead',
        packageTier: 'gold',
        addOns: ['Hack booth'],
        estimatedAmount: 75000,
        notes: 'Please send the agreement.',
      }),
    }, mockEnv);
    assert.equal(submitRes.status, 201);

    const unauthenticatedRes = await app.request('/api/admin/sponsor-inquiries', {}, mockEnv);
    assert.equal(unauthenticatedRes.status, 401);

    const adminRes = await app.request('/api/admin/sponsor-inquiries', { headers: adminHeaders }, mockEnv);
    assert.equal(adminRes.status, 200);
    const adminData = await adminRes.json();
    assert.equal(adminData.success, true);
    assert.equal(adminData.inquiries.length, 1);
    assert.equal(adminData.inquiries[0].organization, 'Example Labs');
    assert.equal(adminData.inquiries[0].sponsorship_tier, 'gold');
    assert.match(adminData.inquiries[0].message, /Hack booth/);
  });

  await t.test('GET /api/content/rules returns active rulebook sections', async () => {
    const res = await app.request('/api/content/rules', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.rules));
    assert.ok(data.rules.length >= 4);
  });

  await t.test('GET /api/content/announcements returns active broadcasts', async () => {
    const res = await app.request('/api/content/announcements', {}, mockEnv);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.announcements));
    assert.ok(data.announcements.length >= 1);
  });
});

test('Content Management Suite: Admin RBAC & CRUD Controls', async (t) => {
  await t.test('Unauthorized access to admin content routes is rejected (401)', async () => {
    const res = await app.request('/api/admin/schedule', {}, mockEnv);
    assert.equal(res.status, 401);
    const sponsorEdit = await app.request('/api/admin/sponsors/not-a-sponsor', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_active: true }) }, mockEnv);
    assert.equal(sponsorEdit.status, 401);
  });

  await t.test('Admin Schedule CRUD: Create, Update, Delete', async () => {
    // 1. Create
    const createRes = await app.request('/api/admin/schedule', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        day_number: 1,
        day_label: 'DAY 01 // TEST',
        time_slot: '11:00 AM',
        title: 'Midday Robotics Demo',
        description: 'Live field test of autonomous rovers',
        badge_text: 'DEMO',
        badge_color: 'orange',
        display_order: 10,
      }),
    }, mockEnv);
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    const itemId = createData.item.id;
    assert.ok(itemId);
    assert.match(itemId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    // 2. Update
    const updateRes = await app.request(`/api/admin/schedule/${itemId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Updated Robotics Demo',
        is_active: false,
      }),
    }, mockEnv);
    assert.equal(updateRes.status, 200);
    const updateData = await updateRes.json();
    assert.equal(updateData.item.title, 'Updated Robotics Demo');
    assert.equal(updateData.item.is_active, false);

    // 3. Delete
    const deleteRes = await app.request(`/api/admin/schedule/${itemId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    }, mockEnv);
    assert.equal(deleteRes.status, 200);
    const deleteData = await deleteRes.json();
    assert.equal(deleteData.success, true);
  });

  await t.test('Admin Prizes CRUD: Create, Update, Delete', async () => {
    const createRes = await app.request('/api/admin/prizes', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        category: 'track_bounty',
        rank_or_title: 'Best Open Hardware Hack',
        cash_amount: '₹15,000 Spot Cheque',
        perks: ['Custom Hardware Devboard Kit', 'Mentorship Fast-Track'],
        icon_or_emoji: '⚡',
        display_order: 5,
      }),
    }, mockEnv);
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    const prizeId = createData.prize.id;
    assert.match(prizeId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const updateRes = await app.request(`/api/admin/prizes/${prizeId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ cash_amount: '₹20,000 Spot Cheque' }),
    }, mockEnv);
    assert.equal(updateRes.status, 200);
    const updateData = await updateRes.json();
    assert.equal(updateData.prize.cash_amount, '₹20,000 Spot Cheque');

    const deleteRes = await app.request(`/api/admin/prizes/${prizeId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    }, mockEnv);
    assert.equal(deleteRes.status, 200);
  });

  await t.test('Admin Sponsors CRUD: Create, Update, Delete', async () => {
    const createRes = await app.request('/api/admin/sponsors', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'GenMitra Technologies',
        tier: 'title',
        subtitle: 'Enterprise AI & Cloud Infrastructure',
        website_url: 'https://genmitra.com',
        display_order: 1,
        is_active: true,
        is_confirmed: true,
        is_approved: true,
        is_featured: true,
        featured_message: 'Approved sponsor message',
        offer_url: 'https://genmitra.com/resources',
        offer_label: 'Explore resources',
        offer_is_approved: true,
      }),
    }, mockEnv);
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    const sponsorId = createData.sponsor.id;
    assert.match(sponsorId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const updateRes = await app.request(`/api/admin/sponsors/${sponsorId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        subtitle: 'Updated Cloud Infrastructure',
        // An empty featured message must remain a safe empty string because
        // the database column is intentionally NOT NULL.
        featured_message: '',
      }),
    }, mockEnv);
    assert.equal(updateRes.status, 200);
    const updateData = await updateRes.json();
    assert.equal(updateData.sponsor.subtitle, 'Updated Cloud Infrastructure');
    assert.equal(updateData.sponsor.featured_message, '');

    const publicRes = await app.request('/api/content/sponsors', {}, mockEnv);
    const publicData = await publicRes.json();
    assert.equal(publicRes.status, 200);
    assert.equal(publicData.sponsors.length, 1);
    assert.equal(publicData.sponsors[0].name, 'GenMitra Technologies');
    assert.equal(publicData.sponsors[0].is_featured, true);

    const expiredRes = await app.request('/api/admin/sponsors', {
      method: 'POST', headers: adminHeaders,
      body: JSON.stringify({ name: 'Expired Partner', tier: 'partner', is_active: true, is_confirmed: true, is_approved: true, published_until: '2020-01-01T00:00:00Z' }),
    }, mockEnv);
    assert.equal(expiredRes.status, 201);
    const afterExpired = await (await app.request('/api/content/sponsors', {}, mockEnv)).json();
    assert.equal(afterExpired.sponsors.length, 1);

    const invalidUrlRes = await app.request('/api/admin/sponsors', {
      method: 'POST', headers: adminHeaders,
      body: JSON.stringify({ name: 'Unsafe Link', tier: 'partner', website_url: 'javascript:alert(1)' }),
    }, mockEnv);
    assert.equal(invalidUrlRes.status, 400);

    const deleteRes = await app.request(`/api/admin/sponsors/${sponsorId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    }, mockEnv);
    assert.equal(deleteRes.status, 200);
  });

  await t.test('Admin Rules CRUD: Create, Update, Delete', async () => {
    const createRes = await app.request('/api/admin/rules', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        section_number: '05',
        section_title: 'Hardware Lab Safety',
        category: 'conduct',
        accent_color: 'orange',
        bullet_points: ['Safety goggles mandatory in soldering pods.'],
        display_order: 5,
      }),
    }, mockEnv);
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    const ruleId = createData.rule.id;
    assert.match(ruleId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const updateRes = await app.request(`/api/admin/rules/${ruleId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ bullet_points: ['Safety goggles mandatory', 'Soldering irons must be turned off when unattended'] }),
    }, mockEnv);
    assert.equal(updateRes.status, 200);

    const deleteRes = await app.request(`/api/admin/rules/${ruleId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    }, mockEnv);
    assert.equal(deleteRes.status, 200);
  });

  await t.test('Admin Announcements CRUD: Create, Update, Delete', async () => {
    const createRes = await app.request('/api/admin/announcements', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        message: 'URGENT: Lunch served at Hall B',
        type: 'ticker',
        severity: 'urgent',
        target_audience: 'all',
      }),
    }, mockEnv);
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    const annId = createData.announcement.id;
    assert.match(annId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const updateRes = await app.request(`/api/admin/announcements/${annId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ severity: 'info' }),
    }, mockEnv);
    assert.equal(updateRes.status, 200);
    const updateData = await updateRes.json();
    assert.equal(updateData.announcement.severity, 'info');

    const deleteRes = await app.request(`/api/admin/announcements/${annId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    }, mockEnv);
    assert.equal(deleteRes.status, 200);
  });
});

test('Admin special award edits and publication control public API visibility', async () => {
  const listPublic = async () => {
    const response = await app.request('/api/content/prizes', {}, mockEnv);
    assert.equal(response.status, 200);
    return (await response.json()).prizes;
  };
  const original = await listPublic();
  const create = await app.request('/api/admin/prizes', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      category: 'special_award',
      rank_or_title: 'Best Sponsor Project',
      sponsor_partner: 'ElevenLabs',
      description: 'Best use of the API',
      reward_description: 'Original reward',
      eligibility_criteria: 'Include the project link',
      display_order: 7,
    }),
  }, mockEnv);
  assert.equal(create.status, 201);
  const { prize } = await create.json();
  assert.equal(prize.is_active, false);
  assert.equal(prize.winner_type, 'team');
  assert.equal(prize.description, 'Best use of the API');
  assert.equal(prize.eligibility_criteria, 'Include the project link');

  const path = `/api/admin/prizes/${prize.id}`;
  const edit = async (method, updates) => {
    const response = await app.request(path, {
      method, headers: adminHeaders, body: JSON.stringify(updates),
    }, mockEnv);
    assert.equal(response.status, 200);
    return (await response.json()).prize;
  };
  try {
    const admin = await app.request('/api/admin/prizes', { headers: adminHeaders }, mockEnv);
    assert.ok((await admin.json()).prizes.some(({ id }) => id === prize.id));
    assert.deepEqual(await listPublic(), original);
    const edited = await edit('PATCH', { reward_description: 'Updated reward' });
    assert.equal(edited.reward_description, 'Updated reward');
    assert.equal(edited.is_active, false);
    assert.deepEqual(await listPublic(), original);
    const published = await edit('PUT', { is_active: true });
    assert.deepEqual((await listPublic()).find(({ id }) => id === prize.id), published);
    assert.equal(published.sponsor_partner, 'ElevenLabs');
    await edit('PUT', { is_active: false });
    assert.deepEqual(await listPublic(), original);
  } finally {
    await app.request(path, { method: 'DELETE', headers: adminHeaders }, mockEnv);
  }
});
