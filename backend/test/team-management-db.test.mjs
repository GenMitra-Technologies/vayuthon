import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
test("captain management: ownership, handover acceptance, transfers, history, payments and removal", (t) => {
  const database = `vayuthon_manage_${process.pid}`;
  try {
    execFileSync("createdb", ["-h", "/tmp", database], { stdio: "pipe" });
  } catch {
    t.skip("Local PostgreSQL unavailable");
    return;
  }
  const run = (sql) =>
    execFileSync(
      "psql",
      ["-h", "/tmp", "-d", database, "-v", "ON_ERROR_STOP=1", "-qAt"],
      { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
  try {
    run(
      `CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`,
    );
    for (const f of readdirSync(
      new URL("../../supabase/migrations/", import.meta.url),
    ).sort())
      run(
        readFileSync(
          new URL(`../../supabase/migrations/${f}`, import.meta.url),
          "utf8",
        ),
      );
    run(
      `GRANT USAGE ON SCHEMA public TO service_role;GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;GRANT INSERT,UPDATE,DELETE ON profiles,teams,participants TO service_role;UPDATE event_config SET status='REGISTRATION_OPEN',registration_open_at=now()-interval '1 day',registration_close_at=now()+interval '1 day',min_team_size=1,max_team_size=4,fee_unit='per_team' WHERE edition_slug='2026';`,
    );
    const [c1, c2, m1, m2] = Array.from({ length: 4 }, () =>
        crypto.randomUUID(),
      ),
      [source, dest] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const [i, id] of [c1, c2, m1, m2].entries())
      run(
        `INSERT INTO auth.users(id,email)VALUES('${id}','manage${i}@example.test'); UPDATE profiles SET role='${i < 2 ? "captain" : "participant"}' WHERE id='${id}';`,
      );
    for (const [id, captain, n] of [
      [source, c1, 0],
      [dest, c2, 1],
    ])
      run(
        `INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,captain_user_id,status,registration_plan)VALUES('${id}','2026','Management ${n}','Original project','software','Captain ${n}','manage${n}@example.test','9876543210','${captain}','confirmed','team_pass');INSERT INTO payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,receipt,status)VALUES('${id}','2026','razorpay','manage-order-${n}',999,99900,'INR','receipt-${n}','success');`,
      );
    const ids = {};
    for (const [i, user] of [c1, c2, m1, m2].entries()) {
      const id = crypto.randomUUID();
      ids[user] = id;
      run(
        `INSERT INTO participants(id,team_id,edition_slug,user_id,name,email,phone,college,degree,graduation_year,is_captain,confirmation_status)VALUES('${id}','${i === 1 ? dest : source}','2026','${user}','Person ${i}','manage${i}@example.test','9876543210','College','BTech',2026,${i < 2},'confirmed');INSERT INTO consent_events(subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,method)VALUES('manage${i}@example.test','${id}','${user}','2026','event_processing',true,'test','self_web');`,
      );
    }
    const call = (actor, action, payload = {}) =>
      JSON.parse(
        run(
          `SET ROLE service_role;SELECT team_manage_command('${actor}','2026','${action}','${JSON.stringify(payload).replaceAll("'", "''")}')`,
        ),
      );
    run(
      `INSERT INTO consent_events(subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,method)VALUES('manage2@example.test','${ids[m1]}','${m1}','2026','age_18_declaration',true,'test','self_web');`,
    );
    for (const role of ["anon", "authenticated"])
      assert.equal(
        run(
          `SELECT has_function_privilege('${role}','team_manage_command(uuid,text,text,jsonb)','EXECUTE')`,
        ),
        "f",
      );
    assert.equal(
      run(
        `SELECT has_table_privilege('service_role','team_change_audit','DELETE')`,
      ),
      "f",
    );
    const edit = {
      teamId: source,
      teamName: "Renamed Team",
      problemStatementTitle: "Updated project challenge",
      solutionMedium: "hybrid",
    };
    assert.throws(() => call(m1, "edit_team", edit));
    call(c1, "edit_team", edit);
    assert.equal(
      run(`SELECT team_name FROM teams WHERE id='${source}'`),
      "Renamed Team",
    );
    const splitEdit = (actor, action, details) => run(
      `SET ROLE service_role; SELECT team_edit_details('${actor}', '2026', '${action}', '${JSON.stringify({ teamId: source, ...details })}');`,
    );
    assert.throws(() => splitEdit(m1, "edit_team_name", { teamName: "Unauthorized name" }));
    splitEdit(c1, "edit_team_name", { teamName: "Name Only" });
    splitEdit(c1, "edit_project_details", { problemStatementTitle: "Revised project challenge", solutionMedium: "hardware" });
    assert.equal(
      run(`SELECT team_name, problem_statement_title, solution_medium FROM teams WHERE id='${source}'`),
      "Name Only|Revised project challenge|hardware",
    );
    const code = JSON.parse(
      run(
        `SET ROLE service_role;SELECT team_join_command('${c2}','2026','rotate','{"teamId":"${dest}"}')`,
      ),
    ).code;
    const token = run(
      `SELECT checkin_token FROM participants WHERE id='${ids[m2]}'`,
    );
    const req = call(c1, "transfer_member", {
      teamId: source,
      participantId: ids[m2],
      code,
    }).requestId;
    const memberNotifications = JSON.parse(
      run(
        `SET ROLE service_role;SELECT team_pending_notifications('${m2}','2026')`,
      ),
    ).notifications;
    assert.equal(memberNotifications[0].kind, "transfer_request");
    assert.match(memberNotifications[0].message, /wants to move you/);
    assert.throws(() => call(c2, "approve_transfer", { requestId: req }));
    assert.throws(() => call(m1, "accept_change", { requestId: req }));
    assert.equal(
      run(`SELECT team_id FROM participants WHERE id='${ids[m2]}'`),
      source,
    );
    call(m2, "accept_change", { requestId: req });
    assert.equal(call(c2, "changes").requests[0].canApprove, true);
    const destinationNotifications = JSON.parse(
      run(
        `SET ROLE service_role;SELECT team_pending_notifications('${c2}','2026')`,
      ),
    ).notifications;
    assert.equal(destinationNotifications[0].kind, "transfer_approval");
    call(c2, "approve_transfer", { requestId: req });
    assert.equal(run(`SELECT string_agg(event_type || ':' || recipient, ',' ORDER BY event_type, recipient)
      FROM workflow_email_queue WHERE event_type LIKE 'team_transfer_%';`),
    'team_transfer_approved:manage0@example.test,team_transfer_approved:manage1@example.test,team_transfer_approved:manage3@example.test,team_transfer_awaiting_captain:manage1@example.test,team_transfer_awaiting_member:manage3@example.test');
    assert.equal(
      run(`SELECT team_id FROM participants WHERE id='${ids[m2]}'`),
      dest,
    );
    assert.notEqual(
      run(`SELECT checkin_token FROM participants WHERE id='${ids[m2]}'`),
      token,
    );
    assert.equal(
      run(`SELECT confirmation_status FROM participants WHERE id='${ids[m2]}'`),
      "confirmed",
    );
    assert.equal(
      run(`SELECT participant_id FROM consent_events WHERE user_id='${m2}'`),
      ids[m2],
    );
    assert.throws(() => call(c2, "approve_transfer", { requestId: req }));
    const sourceCode = JSON.parse(
      run(
        `SET ROLE service_role;SELECT team_join_command('${c1}','2026','rotate','{"teamId":"${source}"}')`,
      ),
    ).code;
    run(`UPDATE participants SET age_category='minor' WHERE id='${ids[m1]}'`);
    assert.throws(() =>
      call(c1, "handover", { teamId: source, participantId: ids[m1] }),
    );
    run(`UPDATE participants SET age_category='adult' WHERE id='${ids[m1]}'`);
    const handover = call(c1, "handover", {
      teamId: source,
      participantId: ids[m1],
    }).requestId;
    assert.equal(
      JSON.parse(
        run(
          `SET ROLE service_role;SELECT team_pending_notifications('${m1}','2026')`,
        ),
      ).notifications[0].kind,
      "captaincy_handover",
    );
    assert.equal(
      run(`SELECT captain_user_id FROM teams WHERE id='${source}'`),
      c1,
    );
    call(m1, "accept_change", { requestId: handover });
    assert.equal(
      run(`SELECT captain_user_id FROM teams WHERE id='${source}'`),
      m1,
    );
    assert.equal(
      JSON.parse(
        run(
          `SET ROLE service_role;SELECT team_join_command('${m1}','2026','overview','{"teamId":"${source}"}')`,
        ),
      ).code,
      null,
    );
    assert.equal(
      run(
        `SELECT count(*) FROM participants WHERE team_id='${source}' AND is_captain`,
      ),
      "1",
    );
    assert.equal(
      run(`SELECT role FROM profiles WHERE id='${c1}'`),
      "participant",
    );
    assert.equal(run(`SELECT role FROM profiles WHERE id='${m1}'`), "captain");
    assert.throws(() => call(c1, "edit_team", edit));
    call(m1, "remove_member", { teamId: source, participantId: ids[c1] });
    assert.equal(run(`SELECT count(*) FROM profiles WHERE id='${c1}'`), "1");
    assert.equal(
      run(
        `SELECT count(*) FROM consent_events WHERE user_id='${c1}' AND participant_id IS NULL`,
      ),
      "1",
    );
    assert.throws(() =>
      call(m1, "remove_member", { teamId: source, participantId: ids[m1] }),
    );
    assert.equal(
      run(
        `SELECT count(*) FROM payments WHERE status='success' AND amount=999`,
      ),
      "2",
    );
    assert.equal(run(`SELECT count(*) FROM team_change_audit`), "10");
    run(`UPDATE event_config SET min_team_size=2 WHERE edition_slug='2026'`);
    assert.throws(() =>
      call(c2, "remove_member", { teamId: dest, participantId: ids[m2] }),
    );
    run(`UPDATE event_config SET min_team_size=1 WHERE edition_slug='2026'`);
    run(
      `UPDATE event_config SET fee_unit='per_participant' WHERE edition_slug='2026'`,
    );
    assert.throws(() =>
      call(c2, "remove_member", { teamId: dest, participantId: ids[m2] }),
    );
    run(
      `UPDATE event_config SET fee_unit='per_team' WHERE edition_slug='2026';UPDATE participants SET checked_in_at=now() WHERE id='${ids[m2]}'`,
    );
    assert.throws(() =>
      call(c2, "remove_member", { teamId: dest, participantId: ids[m2] }),
    );
    run(
      `UPDATE event_config SET registration_close_at=now()-interval '1 hour' WHERE edition_slug='2026'`,
    );
    assert.doesNotThrow(() => call(m1, "edit_team", edit));
    run(`UPDATE event_config SET team_edits_enabled=false WHERE edition_slug='2026'`);
    assert.throws(() => call(m1, "edit_team", edit), /Team edits are closed/);
    run(`UPDATE event_config SET team_edits_enabled=true,team_edits_close_at=now()+interval '1 hour' WHERE edition_slug='2026'`);
    assert.doesNotThrow(() => call(m1, "edit_team", edit));
    run(`UPDATE event_config SET team_edits_close_at=now() WHERE edition_slug='2026'`);
    assert.throws(() => call(m1, "edit_team", edit), /Team edits are closed/);
    run(`UPDATE event_config SET team_edits_close_at=NULL WHERE edition_slug='2026'`);
    assert.doesNotThrow(() => call(m1, "edit_team", edit));
  } finally {
    try {
      execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
    } catch {}
  }
});
