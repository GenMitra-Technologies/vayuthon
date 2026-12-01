import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('affiliations: real migrations persist public/spot registrations and approved join requests atomically', t => {
  const database = `vayuthon_affiliation_${process.pid}`;
  try { execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' }); } catch { t.skip('Local PostgreSQL unavailable'); return; }
  const run = sql => execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], { input: sql, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
  try {
    run(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
    for (const file of readdirSync(new URL('../../supabase/migrations/', import.meta.url)).sort()) run(readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    run(`GRANT USAGE ON SCHEMA public TO service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON public.profiles,public.teams,public.participants TO service_role; GRANT SELECT ON public.event_config TO service_role; UPDATE public.event_config SET status='REGISTRATION_OPEN',registration_open_at=now()-interval '1 day',registration_close_at=now()+interval '1 day',max_team_size=5,fee_unit='per_team',spot_registration_fee=0,spot_registration_enabled=true WHERE edition_slug='2026';`);
    const college = crypto.randomUUID(), captain = crypto.randomUUID(), applicant = crypto.randomUUID();
    run(`INSERT INTO colleges(id,name,normalized_name,status) VALUES('${college}','Former Institution','former institution','approved'); INSERT INTO auth.users(id,email) VALUES('${captain}','captain@example.test'),('${applicant}','applicant@example.test'); UPDATE profiles SET role='captain' WHERE id='${captain}';`);
    const participants = [{ name:'Captain Professional',email:'captain@example.test',phone:'9876543210',college:'',degree:'',graduation_year:null,is_captain:true,participant_status:'professional',organization:'Example Company',job_role:'Engineer' }, { name:'Alumni Member',email:'alumni@example.test',phone:'9876543211',college:'Former Institution',college_id:college,degree:'',graduation_year:2003,is_captain:false,participant_status:'alumni' }];
    const call = (name, members, title) => `SELECT public.${name}('2026','${title}','Useful application','software','Captain Professional','captain@example.test','9876543210',true,'${JSON.stringify(members)}'::jsonb,0,null,'free_exemption'${name === 'create_team_with_participants' ? ",'team_pass',0,0" : ''});`;
    const team = JSON.parse(run(call('create_team_with_participants', participants, 'Affiliation Squad'))).team_id;
    const rows = JSON.parse(run(`SELECT json_agg(json_build_object('status',participant_status,'collegeId',college_id,'year',graduation_year,'organization',organization,'role',job_role) ORDER BY is_captain DESC) FROM participants WHERE team_id='${team}';`));
    assert.deepEqual(rows[0], { status:'professional',collegeId:null,year:null,organization:'Example Company',role:'Engineer' });
    assert.equal(rows[1].status,'alumni'); assert.equal(rows[1].collegeId,college); assert.equal(rows[1].year,2003);
    run(call('create_spot_team_with_participants', [{name:'Independent Builder',email:'spot@example.test',phone:'9876543212',college:'',degree:'',graduation_year:null,is_captain:true,participant_status:'independent'}], 'Independent Spot Squad'));
    assert.equal(run("SELECT participant_status||':'||coalesce(graduation_year::text,'null') FROM participants WHERE email='spot@example.test';"), 'independent:null');
    assert.equal(run("SELECT registration_plan||':'||registration_plan_id FROM teams WHERE team_name='Independent Spot Squad';"), 'team_pass:team_pass');
    const code = JSON.parse(run(`SELECT public.team_join_command('${captain}','2026','rotate','{"teamId":"${team}"}');`)).code;
    const request = JSON.parse(run(`SELECT public.team_join_command('${applicant}','2026','request','${JSON.stringify({code,details:{name:'Applicant Professional',phone:'9876543213',participantStatus:'professional',college:'',degree:'',organization:'Other Company',jobRole:'Designer'}})}');`)).requestId;
    run(`SELECT public.team_join_command('${captain}','2026','approve','{"requestId":"${request}"}');`);
    assert.equal(run("SELECT participant_status||':'||job_role FROM participants WHERE email='applicant@example.test';"), 'professional:Designer');
    assert.equal(run("SELECT has_function_privilege('anon','public.normalize_participant_affiliation()','EXECUTE');"), 'f');

    const grant = (role, active) => run(`SET ROLE service_role;
      SELECT public.set_staff_role_grant('${applicant}', '${role}', ${active}, '${captain}');`);
    assert.equal(grant('volunteer', true), 't');
    assert.equal(grant('helpdesk', true), 't');
    assert.equal(grant('helpdesk', true), 't');
    assert.equal(grant('super_admin', true), 'f');
    assert.equal(grant('volunteer', false), 't');
    assert.equal(run(`SELECT role FROM public.staff_role_grants WHERE profile_id = '${applicant}';`), 'helpdesk');
    assert.equal(run(`SELECT role FROM public.profiles WHERE id = '${applicant}';`), 'participant');
    assert.equal(run(`SELECT count(*) FROM public.staff_role_grant_audit WHERE profile_id = '${applicant}' AND actor_id = '${captain}';`), '3');
    assert.equal(run("SELECT has_function_privilege('authenticated', 'public.set_staff_role_grant(uuid,public.app_role,boolean,text)', 'EXECUTE');"), 'f');
  } finally { execFileSync('dropdb', ['-h','/tmp',database], { stdio:'pipe' }); }
});
