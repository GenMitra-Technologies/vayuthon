import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readdirSync,readFileSync} from 'node:fs';
test('database capacity guard counts confirmed and checked-in, ignores pending, and preserves in-flight confirmations',async t=>{
 const database=`vayuthon_capacity_${process.pid}`;const args=['-h','/tmp','-d',database,'-v','ON_ERROR_STOP=1','-At','-q'];
 const run=sql=>execFileSync('psql',args,{input:sql,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
 try{execFileSync('createdb',['-h','/tmp',database],{stdio:'pipe'});}catch{t.skip('Local PostgreSQL unavailable');return;}
 try{
 run(`CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
 for(const file of readdirSync(new URL('../../supabase/migrations/',import.meta.url)).sort())run(readFileSync(new URL(`../../supabase/migrations/${file}`,import.meta.url),'utf8'));
 const insert=(name,status='pending_payment')=>`INSERT INTO public.teams(edition_slug,team_name,problem_statement_title,captain_name,captain_email,captain_phone,status)VALUES('2026','${name}','Useful project','Captain','${name}@example.test','9876543210','${status}');`;
 run(`UPDATE public.event_config SET squad_registration_limit=1 WHERE edition_slug='2026';`);
 run(insert('pending-a')+insert('pending-b'));
 run(`UPDATE teams SET status='confirmed' WHERE team_name='pending-a';`);
 assert.throws(()=>run(insert('blocked')),/confirmed-squad limit/);
 run(`UPDATE teams SET status='confirmed' WHERE team_name='pending-b';`);
 assert.equal(run(`SELECT count(*) FROM teams WHERE status='confirmed'`),'2');
 run(`UPDATE teams SET status='cancelled';`);run(insert('checked','checked_in'));
 assert.throws(()=>run(insert('blocked-again')),/confirmed-squad limit/);
 run(`UPDATE event_config SET squad_registration_limit=NULL;`);run(insert('unlimited'));
 assert.equal(run(`SELECT has_function_privilege('anon','guard_squad_registration_capacity()','EXECUTE')`),'f');
 assert.throws(()=>run(`UPDATE event_config SET squad_registration_limit=0`),/check constraint/);
 // Competing immediately confirmed registrations cannot both take the last place.
 run(`UPDATE teams SET status='cancelled';UPDATE event_config SET squad_registration_limit=1;`);
 const asyncExec = promisify(execFile);
 const results = await Promise.allSettled(['race-a','race-b'].map(name => asyncExec('psql', [...args, '-c', insert(name,'confirmed')])));
 assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
 assert.equal(run(`SELECT count(*) FROM teams WHERE status='confirmed'`), '1');

 }finally{execFileSync('dropdb',['-h','/tmp',database],{stdio:'pipe'});}
});
