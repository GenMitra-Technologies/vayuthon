import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const quote = value => `'${String(value).replaceAll("'", "''")}'`;

test('showcase storage and RPC isolate all presentation records and mutations from operations', t => {
  const database = `showcase_registration_${process.pid}`;
  const commandOptions = { input: '', encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] };
  const run = sql => execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'],
    { ...commandOptions, input: sql }).trim();
  try {
    execFileSync('createdb', ['-h', '/tmp', database], commandOptions);
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }

  try {
    // Operational stand-ins deliberately have no grants to service_role;
    // the showcase RPC must succeed without ever referencing these tables.
    run(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id integer PRIMARY KEY, email text NOT NULL);
      CREATE TABLE public.teams (id integer PRIMARY KEY, edition_slug text NOT NULL, status text NOT NULL);
      CREATE TABLE public.participants (id integer PRIMARY KEY, team_id integer NOT NULL);
      CREATE TABLE public.payment_orders (id integer PRIMARY KEY, team_id integer NOT NULL, amount integer NOT NULL);
      CREATE TABLE public.accommodation_requests (id integer PRIMARY KEY, status text NOT NULL);
      INSERT INTO auth.users VALUES (1, 'real-registration@example.test');
      INSERT INTO public.teams VALUES (1, '2424', 'confirmed');
      INSERT INTO public.participants VALUES (1, 1);
      INSERT INTO public.payment_orders VALUES (1, 1, 499);
      INSERT INTO public.accommodation_requests VALUES (1, 'pending');
      GRANT USAGE ON SCHEMA public TO service_role;
    `);
    const readOperations = () => run(`
      SELECT jsonb_build_object(
        'accounts', (SELECT jsonb_agg(u) FROM auth.users u),
        'squads', (SELECT jsonb_agg(t) FROM public.teams t),
        'participants', (SELECT jsonb_agg(p) FROM public.participants p),
        'payments', (SELECT jsonb_agg(p) FROM public.payment_orders p),
        'accommodation', (SELECT jsonb_agg(a) FROM public.accommodation_requests a)
      );
    `);
    const before = readOperations();
    run(readFileSync(new URL('../../supabase/migrations/20261210033144_isolated_showcase_registration.sql', import.meta.url), 'utf8'));

    const invoke = (action, payload = {}, edition = '2424', dbRole = 'service_role') => JSON.parse(run(
      `SET ROLE ${dbRole}; SELECT public.showcase_registration(${quote(edition)}, 'fixture-admin', ${quote(action)}, ${quote(JSON.stringify(payload))});`
    ));
    const denied = message => err => err.stderr?.includes(message);
    const fixture = squadId => ({
      squadId, name: `Presentation ${squadId}`, members: [{ name: 'Synthetic Captain', email: 'captain@example.invalid' }],
      payment: { simulatedReference: `SHOWCASE-REF-${squadId}`, simulatedAmount: 499 },
    });

    assert.deepEqual(invoke('snapshot'), {
      settings: { enabled: false, mode: 'live', audience: 'super_admin', revision: 0 },
      records: [], audit: [],
    });
    for (const role of ['anon', 'authenticated']) {
      assert.throws(() => invoke('snapshot', {}, '2424', role), denied('permission denied for function'));
      assert.equal(run(`SELECT has_schema_privilege('${role}', 'showcase', 'USAGE');`), 'f');
      for (const table of ['settings', 'squads', 'audit_logs']) {
        assert.equal(run(`SELECT has_table_privilege('${role}', 'showcase.${table}', 'SELECT,INSERT,UPDATE,DELETE');`), 'f');
      }
    }
    assert.equal(run(`SELECT count(*) FROM pg_class WHERE relnamespace = 'showcase'::regnamespace AND relkind = 'r' AND relrowsecurity;`), '3');
    assert.equal(run(`SELECT has_table_privilege('service_role', 'showcase.audit_logs', 'UPDATE,DELETE');`), 'f');
    assert.equal(run(`SELECT prosecdef FROM pg_proc WHERE oid = 'public.showcase_registration(text,text,text,jsonb)'::regprocedure;`), 'f');
    assert.throws(() => invoke('viewer', { role: 'admin' }), denied('Presentation access required'));

    const saved = invoke('save', { record: fixture('SHOWCASE-ALPHA') }).item;
    assert.equal(saved.revision, 1);
    assert.equal(saved.record.squadId, 'SHOWCASE-ALPHA');
    assert.deepEqual(invoke('viewer', { role: 'super_admin', metadataOnly: true }).settings,
      { enabled: false, mode: 'live', audience: 'super_admin', revision: 1 });
    assert.throws(() => invoke('save', { record: fixture('VAYU26-SQ-0035') }), denied('Invalid showcase record'));
    assert.throws(() => invoke('save', { id: saved.id, expectedRevision: 0, record: fixture('SHOWCASE-ALPHA') }), denied('Showcase squad changed'));
    assert.throws(() => invoke('delete', { id: saved.id, expectedRevision: 1 }, '9999'), denied('Showcase squad not found'));
    assert.equal(invoke('save', { id: saved.id, expectedRevision: 1, record: fixture('SHOWCASE-ALPHA-EDITED') }).item.revision, 2);
    assert.equal(invoke('viewer', { role: 'super_admin' }).records.length, 0);

    assert.throws(() => invoke('import', { records: [fixture('SHOWCASE-BETA'), fixture('SHOWCASE-ALPHA-EDITED')] }), denied('duplicate key'));
    assert.equal(invoke('snapshot').records.length, 1, 'a duplicate rolls back the entire batch');
    assert.equal(invoke('snapshot').settings.revision, 2, 'a rolled-back import does not advance the view revision');
    assert.throws(() => invoke('import', { records: [fixture('SHOWCASE-BETA'), fixture('LIVE-BETA')] }), denied('Invalid showcase import'));
    assert.equal(invoke('snapshot').records.length, 1);
    assert.deepEqual(invoke('import', { records: [fixture('SHOWCASE-BETA'), fixture('SHOWCASE-GAMMA')] }), { count: 2 });
    assert.equal(invoke('snapshot', {}, '9999').records.length, 0);

    const audience = 'admin_staff';
    assert.equal(invoke('settings', { enabled: true, mode: 'combined', audience, expectedRevision: 3 }).settings.revision, 4);
    const combined = invoke('viewer', { role: 'admin' });
    assert.equal(combined.settings.mode, 'combined');
    assert.equal(combined.records.length, 3);
    assert.equal(Object.hasOwn(combined, 'audit'), false);
    assert.deepEqual(invoke('viewer', { role: 'admin', metadataOnly: true }), { settings: combined.settings, records: [] });
    assert.throws(() => invoke('viewer', { role: 'helpdesk' }), denied('Presentation access required'));
    assert.throws(() => invoke('viewer', {}), denied('Presentation access required'));
    assert.equal(invoke('settings', { enabled: true, mode: 'showcase', audience, expectedRevision: 4 }).settings.mode, 'showcase');
    assert.equal(invoke('viewer', { role: 'admin' }).records.length, 3);
    assert.equal(invoke('disable').settings.mode, 'live');
    assert.equal(invoke('viewer', { role: 'super_admin' }).records.length, 0);
    assert.throws(() => invoke('viewer', { role: 'admin' }), denied('Presentation access required'));
    assert.throws(() => invoke('settings', { enabled: true, mode: 'combined', audience, expectedRevision: 5 }), denied('Showcase settings changed'));
    assert.equal(invoke('snapshot').records.length, 3, 'disabling does not delete management records');
    assert.deepEqual(invoke('delete', { id: saved.id, expectedRevision: 2 }), { id: saved.id });

    const snapshot = invoke('snapshot');
    assert.equal(snapshot.records.length, 2);
    assert.equal(snapshot.settings.revision, 7, 'deletion advances the view revision');
    const actions = snapshot.audit.map(row => row.action);
    assert.deepEqual(actions, ['delete', 'disable', 'settings', 'settings', 'import', 'edit', 'create']);
    assert.equal(snapshot.audit[0].actor, 'fixture-admin');
    assert.equal(snapshot.audit[0].squadId, 'SHOWCASE-ALPHA-EDITED');
    assert.deepEqual(snapshot.audit.find(row => row.action === 'import').details, { count: 2 });
    assert.equal(readOperations(), before, 'no genuine registration, finances, accounts or accommodation changes');
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', '--if-exists', database], commandOptions);
  }
});
