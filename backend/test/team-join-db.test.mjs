import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

test("team codes: real migration replay, access control, approval, consent, payment and concurrent capacity", async (t) => {
  const database = `vayuthon_join_${process.pid}`;
  const args = [
    "-h",
    "/tmp",
    "-d",
    database,
    "-v",
    "ON_ERROR_STOP=1",
    "-At",
    "-q",
  ];
  const run = (sql) =>
    execFileSync("psql", args, {
      input: sql,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  try {
    execFileSync("createdb", ["-h", "/tmp", database], { stdio: "pipe" });
  } catch {
    t.skip("Local PostgreSQL unavailable");
    return;
  }
  try {
    run(
      `CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`,
    );
    for (const file of readdirSync(
      new URL("../../supabase/migrations/", import.meta.url),
    ).sort())
      run(
        readFileSync(
          new URL(`../../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        ),
      );
    run(
      `GRANT USAGE ON SCHEMA public TO service_role;GRANT SELECT,INSERT,UPDATE,DELETE ON public.profiles,public.teams,public.participants TO service_role;GRANT SELECT ON public.event_config TO service_role;UPDATE event_config SET status='REGISTRATION_OPEN',registration_open_at=now()-interval '1 day',registration_close_at=now()+interval '1 day',max_team_size=3,fee_unit='per_team' WHERE edition_slug='2026';`,
    );
    const [captain, other, a, b, c, d] = Array.from({ length: 6 }, () =>
        crypto.randomUUID(),
      ),
      team = crypto.randomUUID(),
      team2 = crypto.randomUUID();
    for (const [i, id] of [captain, other, a, b, c, d].entries())
      run(
        `INSERT INTO auth.users(id,email) VALUES('${id}','join${i}@example.test');`,
      );
    for (const [id, owner, n] of [
      [team, captain, 0],
      [team2, other, 1],
    ])
      run(
        `INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,captain_name,captain_email,captain_phone,captain_user_id,status,registration_plan) VALUES('${id}','2026','Join ${n}','Useful project','Captain','join${n}@example.test','9876543210','${owner}','confirmed','team_pass'); INSERT INTO participants(team_id,edition_slug,name,email,phone,college,degree,graduation_year,is_captain,user_id,confirmation_status) VALUES('${id}','2026','Captain','join${n}@example.test','9876543210','Test College','BTech',2026,true,'${owner}','confirmed');`,
      );
    // Legacy captain email ownership without a linked user id still fails closed for strangers.
    run(`UPDATE teams SET captain_user_id=NULL WHERE id='${team}';`);
    const sql = (actor, action, payload = {}) =>
      `SET ROLE service_role;SELECT team_join_command('${actor}','2026','${action}','${JSON.stringify(payload).replaceAll("'", "''")}');`;
    const call = (actor, action, payload) =>
      JSON.parse(run(sql(actor, action, payload)));
    const details = {
      name: "New Member",
      phone: "9876543210",
      college: "Test College",
      degree: "BTech",
      graduationYear: 2026,
    };
    for (const role of ["anon", "authenticated"]) {
      assert.equal(
        run(
          `SELECT has_function_privilege('${role}','team_join_command(uuid,text,text,jsonb)','EXECUTE')`,
        ),
        "f",
      );
      assert.equal(
        run(`SELECT has_table_privilege('${role}','team_join_codes','SELECT')`),
        "f",
      );
      assert.equal(
        run(
          `SELECT has_table_privilege('${role}','team_join_requests','SELECT')`,
        ),
        "f",
      );
      assert.equal(
        run(
          `SELECT has_function_privilege('${role}','team_pending_notifications(uuid,text)','EXECUTE')`,
        ),
        "f",
      );
    }
    assert.throws(() => call(a, "rotate", { teamId: team }));
    assert.throws(() => call(a, "code", { teamId: team }));
    const first = call(captain, "rotate", { teamId: team }).code;
    const code = call(captain, "rotate", { teamId: team }).code;
    assert.match(code, /^[A-F0-9]{16}$/);
    assert.notEqual(code, first);
    assert.throws(() => call(a, "preview", { code: first }));
    assert.throws(() => call(other, "preview", { code }));
    assert.equal(call(a, "preview", { code }).teamName, "Join 0");
    const request = call(a, "request", { code, details }).requestId;
    const notifications = JSON.parse(
      run(
        `SET ROLE service_role;SELECT team_pending_notifications('${captain}','2026')`,
      ),
    ).notifications;
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].kind, "join_request");
    assert.match(notifications[0].message, /New Member wants to join Join 0/);
    assert.deepEqual(
      JSON.parse(
        run(
          `SET ROLE service_role;SELECT team_pending_notifications('${a}','2026')`,
        ),
      ).notifications,
      [],
    );
    assert.throws(() => call(a, "request", { code, details }));
    assert.equal(call(a, "mine").request.status, "pending");
    assert.throws(() => call(other, "approve", { requestId: request }));
    assert.equal(
      run(`SELECT count(*) FROM participants WHERE user_id='${a}'`),
      "0",
    );
    call(captain, "approve", { requestId: request });
    assert.equal(
      run(
        `SELECT confirmation_status||':'||is_captain::text FROM participants WHERE user_id='${a}'`,
      ),
      "pending:false",
    );
    assert.equal(
      run(`SELECT count(*) FROM consent_events WHERE user_id='${a}'`),
      "0",
    );
    assert.equal(run(`SELECT count(*) FROM payments`), "0");
    assert.deepEqual(call(a, "code", { teamId: team }), { code });
    assert.throws(() => call(a, "overview", { teamId: team }));
    assert.throws(() => call(captain, "approve", { requestId: request }));
    assert.throws(() => call(a, "preview", { code }));
    const cancel = call(b, "request", { code, details }).requestId;
    call(b, "cancel", { requestId: cancel });
    assert.equal(call(b, "mine").request.status, "cancelled");
    const reject = call(b, "request", { code, details }).requestId;
    call(captain, "reject", { requestId: reject });
    assert.equal(call(b, "mine").request.status, "rejected");
    const r1 = call(b, "request", { code, details }).requestId,
      r2 = call(c, "request", { code, details }).requestId;
    const concurrent = (query) =>
      new Promise((resolve) => {
        const child = spawn("psql", args);
        child.stdout.resume();
        child.stderr.resume();
        child.on("close", (status) => resolve(status));
        child.stdin.end(query);
      });
    const statuses = await Promise.all([
      concurrent(sql(captain, "approve", { requestId: r1 })),
      concurrent(sql(captain, "approve", { requestId: r2 })),
    ]);
    assert.equal(statuses.filter((x) => x === 0).length, 1);
    assert.equal(
      run(`SELECT count(*) FROM participants WHERE team_id='${team}'`),
      "3",
    );
    assert.throws(() => call(d, "preview", { code }));
    // Trigger covers manual captain additions too.
    assert.throws(() =>
      run(
        `INSERT INTO participants(team_id,edition_slug,name,email,phone,college,degree,graduation_year) VALUES('${team}','2026','Extra','extra@example.test','9876543210','College','BTech',2026)`,
      ),
    );
    const code2 = call(other, "rotate", { teamId: team2 }).code;
    run(
      `UPDATE event_config SET fee_unit='per_participant' WHERE edition_slug='2026'`,
    );
    assert.throws(() => call(d, "request", { code: code2, details }));
    run(
      `UPDATE event_config SET fee_unit='per_team',registration_close_at=now()-interval '1 hour' WHERE edition_slug='2026'`,
    );
    assert.throws(() => call(d, "preview", { code: code2 }));
    run(
      `UPDATE event_config SET registration_close_at=now()+interval '1 day' WHERE edition_slug='2026'`,
    );
    call(other, "disable", { teamId: team2 });
    assert.throws(() => call(d, "preview", { code: code2 }));
  } finally {
    execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
  }
});
