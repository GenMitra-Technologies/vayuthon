import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
test("DPDP ledger SQL: permissions, latest state and transactional rollback", (t) => {
  const database = `vayuthon_dpdp_test_${process.pid}`;
  const run = (sql) =>
    execFileSync(
      "psql",
      ["-h", "/tmp", "-d", database, "-v", "ON_ERROR_STOP=1", "-At"],
      { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  try {
    execFileSync("createdb", ["-h", "/tmp", database], { stdio: "pipe" });
  } catch {
    t.skip("Local PostgreSQL unavailable");
    return;
  }
  try {
    if (
      run(
        "SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')",
      ).trim() !== "3"
    ) {
      t.skip("Local test roles unavailable");
      return;
    }
    run(`CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,share_with_sponsors boolean DEFAULT false);
   CREATE TABLE public.participants(id uuid PRIMARY KEY,email text,user_id uuid,edition_slug text,share_with_sponsors boolean DEFAULT false);
   CREATE TABLE public.event_config(edition_slug text);
   INSERT INTO profiles VALUES('11111111-1111-4111-8111-111111111111','member@example.test',true);
   INSERT INTO participants VALUES('22222222-2222-4222-8222-222222222222','member@example.test',NULL,'2026',true);
   INSERT INTO event_config VALUES('2026');
   GRANT ALL ON public.profiles,public.participants TO service_role;`);
    run(
      readFileSync(
        new URL(
          "../../supabase/migrations/20261101150503_dpdp_consent_events.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.equal(
      run("SELECT method || ':' || notice_version FROM current_consent").trim(),
      "legacy_import:legacy",
    );
    assert.equal(run("SELECT share_with_sponsors FROM profiles").trim(), "f");
    assert.equal(
      run(
        "SELECT has_table_privilege('anon','public.consent_events','SELECT')",
      ).trim(),
      "f",
    );
    assert.equal(
      run(
        "SELECT has_table_privilege('service_role','public.consent_events','UPDATE')",
      ).trim(),
      "f",
    );
    const event = (granted) => ({
      subject_email: "member@example.test",
      edition_slug: "2026",
      purpose: "career_opportunities",
      granted,
      notice_version: "v1-2026-11",
      method: "self_web",
    });
    const call = (events) =>
      `SET ROLE service_role; SELECT public.record_consent_events('${JSON.stringify(events)}'::jsonb); RESET ROLE;`;
    run(call([event(true)]));
    assert.equal(
      run("SELECT share_with_sponsors FROM participants").trim(),
      "t",
    );
    const before = run("SELECT count(*) FROM consent_events").trim();
    assert.throws(() =>
      run(call([event(false), { ...event(false), purpose: "bad-purpose" }])),
    );
    assert.equal(run("SELECT count(*) FROM consent_events").trim(), before);
    assert.equal(run("SELECT share_with_sponsors FROM profiles").trim(), "t");
    run(call([event(false)]));
    assert.equal(
      run(
        "SELECT granted FROM current_consent WHERE purpose='career_opportunities'",
      ).trim(),
      "f",
    );
    assert.equal(
      run("SELECT share_with_sponsors FROM participants").trim(),
      "f",
    );

    // Part 1 public-table access and reviewed contact updates, also on the disposable DB.
    run(`CREATE TABLE public.colleges(id uuid PRIMARY KEY,principal_name text,principal_designation text,coordinator_name text,coordinator_email text,coordinator_phone text,logo_url text,logo_consent boolean,logo_consent_at timestamptz,partner_status text,updated_at timestamptz);
      CREATE TABLE public.leaderboard_config(id uuid); CREATE TABLE public.leaderboard_snapshots(id uuid);
      CREATE TABLE public.leaderboard_audit_log(id uuid); CREATE TABLE public.award_categories(id text); CREATE TABLE public.awards(id text); CREATE TABLE public.event_credibility_content(key text);
      CREATE TABLE public.verifiable_credentials(id text,recipient_email text);
      ALTER TABLE public.verifiable_credentials ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "Public read verifiable credentials" ON public.verifiable_credentials FOR SELECT USING(true);
      GRANT SELECT ON public.verifiable_credentials TO anon,authenticated;
      INSERT INTO public.colleges(id,coordinator_email,partner_status) VALUES('44444444-4444-4444-8444-444444444444','old@example.test','partner');`);
    run(
      readFileSync(
        new URL(
          "../../supabase/migrations/20261101150206_dpdp_privacy_leaks.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    for (const table of [
      "colleges",
      "leaderboard_config",
      "leaderboard_snapshots",
      "leaderboard_audit_log",
      "award_categories",
      "awards",
      "event_credibility_content",
    ]) {
      assert.equal(
        run(
          `SELECT rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename='${table}'`,
        ).trim(),
        "t",
      );
      assert.equal(
        run(
          `SELECT has_table_privilege('anon','public.${table}','SELECT')`,
        ).trim(),
        "f",
      );
    }
    assert.equal(
      run(
        "SELECT has_table_privilege('anon','public.verifiable_credentials','SELECT')",
      ).trim(),
      "f",
    );
    run(
      `INSERT INTO public.college_contact_change_requests(id,college_id,proposed_fields) VALUES('55555555-5555-4555-8555-555555555555','44444444-4444-4444-8444-444444444444','{"coordinatorEmail":"new@example.test","principalName":"Principal","principalDesignation":"Director","coordinatorName":"Faculty","coordinatorPhone":"9876543210","logoConsent":true}'::jsonb);`,
    );
    assert.equal(
      run("SELECT coordinator_email FROM colleges").trim(),
      "old@example.test",
    );
    run(
      "SET ROLE service_role; SELECT public.review_college_contact_request('55555555-5555-4555-8555-555555555555','approved',NULL)",
    );
    assert.equal(
      run("SELECT coordinator_email FROM colleges").trim(),
      "new@example.test",
    );
    assert.equal(run("SELECT partner_status FROM colleges").trim(), "partner");
    assert.throws(() =>
      run(
        "SET ROLE service_role; SELECT public.review_college_contact_request('55555555-5555-4555-8555-555555555555','approved',NULL)",
      ),
    );
    // Part 3 confirmation RPC: same subject lock order, phone lockout and single-use consumption.
    run(`CREATE TABLE public.teams(id uuid PRIMARY KEY,captain_email text);
      ALTER TABLE public.participants ADD COLUMN team_id uuid, ADD COLUMN phone text, ADD COLUMN is_captain boolean DEFAULT false;
      INSERT INTO public.teams VALUES('33333333-3333-4333-8333-333333333333','captain@example.test');
      UPDATE public.participants SET team_id='33333333-3333-4333-8333-333333333333',phone='9876541234';
      GRANT SELECT,UPDATE ON public.teams TO service_role;`);
    run(
      readFileSync(
        new URL(
          "../../supabase/migrations/20261101150928_dpdp_member_confirmation.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    run(`UPDATE public.teams SET captain_registration_ip_hash='ip',captain_registration_user_agent_hash='ua';
      UPDATE public.participants SET confirmation_token_hash='hash-one',confirmation_expires_at=now()+interval '1 day';`);
    const confirm = (hash, digits, agent = "ua") =>
      `SET ROLE service_role; SELECT public.confirm_participant_consent(NULL,'${hash}','${digits}','{"event_processing":true,"age_18_declaration":true,"career_opportunities":true}'::jsonb,'member_link',NULL,NULL,'ip','${agent}'); RESET ROLE;`;
    for (let i = 0; i < 5; i++)
      assert.match(run(confirm("hash-one", "0000")), /false/);
    assert.equal(
      run("SELECT confirmation_attempts FROM participants").trim(),
      "5",
    );
    assert.match(run(confirm("hash-one", "1234")), /false/);
    run(
      "UPDATE participants SET confirmation_token_hash='hash-two',confirmation_attempts=0",
    );
    assert.match(run(confirm("hash-one", "1234")), /false/);
    run(
      "UPDATE participants SET confirmation_expires_at=now()-interval '1 second'",
    );
    assert.match(run(confirm("hash-two", "1234")), /false/);
    run(
      "UPDATE participants SET confirmation_expires_at=now()+interval '1 day'",
    );
    assert.match(run(confirm("hash-two", "1234")), /true/);
    assert.equal(
      run(
        "SELECT confirmation_status || ':' || same_device_as_captain::text || ':' || (confirmation_token_hash IS NULL)::text FROM participants",
      ).trim(),
      "confirmed:true:true",
    );
    assert.match(run(confirm("hash-two", "1234")), /false/);
    assert.equal(
      run(
        "SELECT count(*) FROM consent_events WHERE method='member_link' AND purpose='event_processing'",
      ).trim(),
      "1",
    );
    assert.equal(
      run(
        "SELECT has_function_privilege('anon','public.confirm_participant_consent(uuid,text,text,jsonb,text,uuid,uuid,text,text)','EXECUTE')",
      ).trim(),
      "f",
    );
  } finally {
    execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
  }
});
