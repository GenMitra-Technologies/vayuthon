import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fixture } from "./helpers/conduct-fixture.mjs";
test("conduct SQL: client denial, transactional corrections, immutable audit and retention", (t) => {
  const database = `conduct_test_${process.pid}`,
    port = process.env.CONDUCT_TEST_PGPORT || "5432";
  const args = ["-h", "/tmp", "-p", port];
  const run = (sql) =>
    execFileSync(
      "psql",
      [...args, "-d", database, "-v", "ON_ERROR_STOP=1", "-At"],
      { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  try {
    execFileSync("createdb", [...args, database], { stdio: "pipe" });
  } catch {
    t.skip("Local PostgreSQL unavailable");
    return;
  }
  try {
    if (
      run(
        "select count(*) from pg_roles where rolname in ('anon','authenticated','service_role')",
      ).trim() !== "3"
    ) {
      t.skip("Local test roles unavailable");
      return;
    }
    run(
      `create table event_config(edition_slug text primary key);create table teams(id uuid primary key,edition_slug text);create table participants(id uuid primary key,team_id uuid,age_category text,under13_flagged_at timestamptz,minor_data_delete_after date);create table profiles(id uuid primary key,role text);insert into event_config values('2026');insert into teams values('11111111-1111-4111-8111-111111111111','2026');insert into participants values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','minor',null,current_date-1);insert into profiles values('44444444-4444-4444-8444-444444444444','admin');grant usage on schema public to service_role;grant select on teams,participants,event_config,profiles to service_role;`,
    );
    for (const file of [
      "20261102154953_confidential_conduct.sql",
      "20261102155627_conduct_audit_retention_hardening.sql",
      "20261102160145_conduct_automatic_retry_guards.sql",
      "20261102161140_conduct_controlled_unlock.sql",
      "20261102163600_conduct_item_rounds_and_incidents.sql",
    ])
      run(
        readFileSync(
          new URL(`../../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        ),
      );
    const call = (action, payload, revision) =>
      `set role service_role;select write_conduct('2026','admin','${action}','${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb,${revision});reset role;`;
    run(call("configure", fixture(), 0));
    run(call("lock", {}, 1));
    assert.throws(() =>
      run(
        call(
          "mark",
          {
            id: crypto.randomUUID(),
            team_id: "11111111-1111-4111-8111-111111111111",
            item_id: "detailed-1",
            round_id: "midpoint",
            points: 15,
            note: "Wrong criterion round",
            source: "manual",
          },
          2,
        ),
      ),
    );
    const m = {
      id: crypto.randomUUID(),
      team_id: "11111111-1111-4111-8111-111111111111",
      item_id: "detailed-0",
      round_id: "opening",
      points: 2,
      reason_code: "observed",
      note: "Observed lateness",
      source: "manual",
    };
    run(call("mark", m, 2));
    run(call("mark", m, 2));
    assert.equal(run("select count(*) from conduct_marks").trim(), "1");
    for (const role of ["anon", "authenticated"]) {
      assert.throws(() => run(`set role ${role};select * from conduct_marks;`));
      assert.throws(() =>
        run(`set role ${role};select write_conduct('2026','x','lock','{}',2);`),
      );
    }
    assert.throws(() => run(call("configure", fixture(), 2)));
    assert.throws(() => run(`update conduct_marks set points=3;`));
    assert.throws(() => run("delete from conduct_marks;"));
    assert.throws(() => run("delete from conduct_audit;"));
    assert.throws(() =>
      run(call("mark", { ...m, id: crypto.randomUUID(), replaces: m.id }, 2)),
    );
    assert.equal(
      run("select count(*) from conduct_marks where voided_at is null").trim(),
      "1",
    );
    run(
      call(
        "mark",
        {
          ...m,
          id: crypto.randomUUID(),
          points: 0,
          replaces: m.id,
          correction_reason: "Incorrect original observation",
        },
        2,
      ),
    );
    assert.equal(run("select count(*) from conduct_marks").trim(), "2");
    assert.equal(
      run("select count(*) from conduct_marks where voided_at is null").trim(),
      "1",
    );
    assert.equal(run("select count(*) from conduct_audit").trim(), "4");
    const incident = {
      ...m,
      id: crypto.randomUUID(),
      item_id: "simple-2",
      points: 2,
      incident_key: "incident-db-1",
      note: "Observed conduct incident",
    };
    run(call("mark", incident, 2));
    assert.throws(() =>
      run(call("mark", { ...incident, id: crypto.randomUUID() }, 2)),
    );
    assert.throws(() =>
      run(
        "set role service_role;select unlock_conduct('2026','44444444-4444-4444-8444-444444444444','short',2);reset role;",
      ),
    );
    run(
      "set role service_role;select unlock_conduct('2026','44444444-4444-4444-8444-444444444444','Correct a reviewed allocation',2);reset role;",
    );
    assert.equal(
      run(
        "select locked::text from conduct_settings where edition_slug='2026'",
      ).trim(),
      "false",
    );
    assert.equal(
      run(
        "select details->>'reason' from conduct_audit where action='unlock'",
      ).trim(),
      "Correct a reviewed allocation",
    );
    const changed = fixture();
    changed.items[0].max++;
    changed.items[1].max--;
    assert.throws(() => run(call("configure", changed, 3)));
    run(
      readFileSync(
        new URL("../../docs/dpdp/purge-conduct-data.sql", import.meta.url),
        "utf8",
      ),
    );
    assert.equal(
      run(
        "select count(*) from conduct_marks where team_id is not null or participant_id is not null or note<>''",
      ).trim(),
      "0",
    );
    assert.equal(
      run(
        "select count(*) from conduct_audit where action='mark' and details->>'redacted' is distinct from 'true'",
      ).trim(),
      "0",
    );
  } finally {
    execFileSync("dropdb", [...args, "--if-exists", database], {
      stdio: "pipe",
    });
  }
});
test("notice v2 survives complete migration replay and records current consent", async (t) => {
  const { readdirSync } = await import("node:fs");
  const database = `conduct_notice_test_${process.pid}`;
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
    run(
      `create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}',created_at timestamptz default now());create function auth.uid() returns uuid language sql as $$select null::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;create function auth.role() returns text language sql as $$select 'service_role'::text$$;`,
    );
    for (const file of readdirSync(
      new URL("../../supabase/migrations", import.meta.url),
    )
      .filter((f) => f.endsWith(".sql"))
      .sort())
      run(
        readFileSync(
          new URL(`../../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        ),
      );
    const event = {
      subject_email: "notice-check@example.test",
      edition_slug: "2026",
      purpose: "event_processing",
      granted: true,
      notice_version: "v2-2026-11-conduct",
      method: "self_web",
    };
    const call = (e) =>
      `set role service_role;select record_consent_events('${JSON.stringify([e])}'::jsonb);reset role;`;
    run(call(event));
    assert.equal(
      run(
        "select notice_version from current_consent where subject_email='notice-check@example.test'",
      ).trim(),
      "v2-2026-11-conduct",
    );
    assert.throws(() => run(call({ ...event, notice_version: "v1-2026-11" })));
  } finally {
    execFileSync("dropdb", ["-h", "/tmp", "--if-exists", database], {
      stdio: "pipe",
    });
  }
});
