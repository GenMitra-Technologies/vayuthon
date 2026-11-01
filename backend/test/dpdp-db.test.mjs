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
  } finally {
    execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
  }
});
