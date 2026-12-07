import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { pass, schema, validClaim } from './fixtures/volunteer-redemption-db.mjs';

const exec = promisify(execFile);
const migration = readFileSync(new URL('../../supabase/migrations/20261207161700_atomic_volunteer_redemption.sql', import.meta.url), 'utf8');

test('the live claim uses the check-in token, preserves entitlements and atomically enforces the limit', async (t) => {
  const database = `vayuthon_redeem_item_${process.pid}`;
  try { execFileSync('createdb', ['-h','/tmp',database], {stdio:'pipe'}); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  const args = ['-X','-h','/tmp','-d',database,'-v','ON_ERROR_STOP=1','-Atq'];
  const run = sql => execFileSync('psql', args, {input:sql, encoding:'utf8', stdio:['pipe','pipe','pipe']}).trim();
  try {
    run(schema);
    run(migration);
    run(migration);
    assert.equal(run("SELECT has_function_privilege('anon','public.redeem_volunteer_item(text,uuid,text,uuid,text)','EXECUTE'), has_function_privilege('authenticated','public.redeem_volunteer_item(text,uuid,text,uuid,text)','EXECUTE');"), 'f|f');
    assert.throws(() => run(`SET ROLE service_role; SELECT public.redeem_volunteer_item('fixture','${pass}','meal');`),
      /does not include meals/i);
    assert.throws(() => run(`SET ROLE service_role; SELECT public.redeem_volunteer_item('fixture','${pass}','disabled');`), /not active/i);
    assert.equal(run('SELECT count(*) FROM public.participant_redemptions;'), '0');

    const transaction = `BEGIN; SET ROLE service_role; ${validClaim} SELECT pg_sleep(0.25); COMMIT;`;
    const results = await Promise.allSettled([
      exec('psql', [...args, '-c', transaction]),
      exec('psql', [...args, '-c', transaction]),
    ]);
    const confirmed = results.filter(r => r.status === 'fulfilled');
    const refused = results.filter(r => r.status === 'rejected');
    assert.equal(confirmed.length, 1);
    assert.equal(refused.length, 1);
    assert.match(refused[0].reason.stderr, /maximum redemption limit/i);
    const receipt = JSON.parse(confirmed[0].value.stdout.trim().split('\n')[0]);
    assert.equal(receipt.squadName, 'Fixture Squad');
    assert.equal(receipt.remainingCount, 0);
    assert.equal(run('SELECT count(*) FROM public.participant_redemptions;'), '1');
  } finally {
    execFileSync('dropdb', ['-h','/tmp',database], {stdio:'pipe'});
  }
});
