import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

// Replays every migration into an isolated local database; never uses linked credentials.
for (const freshUpgrade of [false, true])
  test(`Independent jury rounds: ${freshUpgrade ? "standalone upgrade installer" : "earlier installation upgrade"}, transactional guards and data preservation`, async (t) => {
    const database = `vayuthon_jury_test_${process.pid}_${freshUpgrade ? "fresh" : "existing"}`;
    const args = ["-h", "/tmp", "-d", database, "-v", "ON_ERROR_STOP=1", "-At"];
    const run = (sql) =>
      execFileSync("psql", args, {
        input: sql,
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      });
    try {
      execFileSync("createdb", ["-h", "/tmp", database], { stdio: "pipe" });
    } catch {
      t.skip("Local PostgreSQL unavailable");
      return;
    }
    try {
      run(
        `CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;`,
      );
      const migrations = readdirSync(
        new URL("../../supabase/migrations", import.meta.url),
      ).sort();
      for (const file of migrations.filter(
        (f) =>
          !f.includes("independent_jury_rounds") &&
          !f.includes("upgrade_existing_jury_rounds"),
      ))
        run(
          readFileSync(
            new URL(`../../supabase/migrations/${file}`, import.meta.url),
            "utf8",
          ),
        );
      const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
      const [j1, j2, j3, ...teams] = ids;
      for (const [i, id] of [j1, j2, j3].entries())
        run(
          `INSERT INTO auth.users(id,email) VALUES('${id}','judge${i}@test.example'); UPDATE profiles SET role='judge',expertise_domains=ARRAY['software'] WHERE id='${id}';`,
        );
      for (const [i, id] of teams.entries())
        run(
          `INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,status,domain_tags,registration_plan) VALUES('${id}','2026','Team ${i}','Build a useful project','software','Captain','captain${i}@test.example','9876543210','confirmed',ARRAY['software'],'team_pass'); INSERT INTO team_staff_assignments(team_id,staff_id,assignment_type) VALUES('${id}','${j1}','jury'),('${id}','${j2}','jury');`,
        );
      // An old score must survive migration without being guessed into either new round.
      run(
        `INSERT INTO evaluations(edition_slug,team_id,judge_id,score_innovation,score_feasibility,score_presentation,score_impact,status) VALUES('2026','${teams[0]}','${j1}',25,25,25,25,'submitted');`,
      );
      run(
        readFileSync(
          new URL(
            freshUpgrade
              ? "../../supabase/migrations/20261031163301_upgrade_existing_jury_rounds.sql"
              : "../../supabase/migrations/20261031103204_independent_jury_rounds.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      const upgrade = readFileSync(
        new URL(
          "../../supabase/migrations/20261031163301_upgrade_existing_jury_rounds.sql",
          import.meta.url,
        ),
        "utf8",
      );
      if (!freshUpgrade) {
        // The original migration already represents the pre-revision schema.
        assert.equal(run("SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='jury_rounds' AND column_name='revision';").trim(), "0");
      }
      // The standalone path also exercises a repeat application.
      run(upgrade);
      assert.equal(
        run(
          "SELECT revision FROM jury_rounds WHERE edition_slug='2026' AND kind='final';",
        ).trim(),
        "0",
      );
      const floor = run(
        "SELECT id FROM jury_rounds WHERE kind='floor' AND edition_slug='2026';",
      ).trim();
      const final = run(
        "SELECT id FROM jury_rounds WHERE kind='final' AND edition_slug='2026';",
      ).trim();
      assert.equal(
        run(
          "SELECT r.kind FROM evaluations e JOIN jury_rounds r ON r.id=e.round_id;",
        ).trim(),
        "legacy",
      );
      const action = (name, payload = {}) =>
        run(
          `SET ROLE service_role; SELECT jury_round_action('2026','system_admin','${name}','${JSON.stringify(
            {
              reason: "Documented test decision",
              ...(name === "lock"
                ? {
                    expectedRoundRevision: Number(
                      run(
                        "SELECT revision FROM jury_rounds WHERE kind='final' AND edition_slug='2026';",
                      ).trim(),
                    ),
                  }
                : {}),
              ...payload,
            },
          ).replaceAll("'", "''")}'::jsonb);`,
        );
      const score = (round, team, judge, value = 20, reason = "") =>
        run(
          `SET ROLE service_role; INSERT INTO evaluations(edition_slug,round_id,team_id,judge_id,score_innovation,score_feasibility,score_presentation,score_impact,status,feedback_strengths,feedback_improvements,feedback_next_steps,correction_reason) VALUES('2026','${round}','${team}','${judge}',${value},${value},${value},${value},'submitted','Great working demo','Add automated testing','Run a user pilot','${reason}') ON CONFLICT(team_id,judge_id,round_id) DO UPDATE SET score_innovation=excluded.score_innovation,score_feasibility=excluded.score_feasibility,score_presentation=excluded.score_presentation,score_impact=excluded.score_impact,correction_reason=excluded.correction_reason,status=excluded.status,feedback_strengths=excluded.feedback_strengths,feedback_improvements=excluded.feedback_improvements,feedback_next_steps=excluded.feedback_next_steps;`,
        );
      assert.throws(() => score(floor, teams[0], j1), /closed/);
      action("open", { kind: "floor" });
      run(
        `SET ROLE service_role; INSERT INTO evaluations(edition_slug,round_id,team_id,judge_id,score_innovation,status) VALUES('2026','${floor}','${teams[0]}','${j1}',18,'draft');`,
      );
      assert.equal(
        run(
          `SELECT score_feasibility IS NULL AND total_score IS NULL FROM evaluations WHERE round_id='${floor}' AND team_id='${teams[0]}';`,
        ).trim(),
        "t",
      );
      assert.equal(
        run(
          `SELECT count(*) FROM evaluations WHERE round_id='${floor}' AND status='submitted';`,
        ).trim(),
        "0",
      );
      assert.throws(
        () => action("finalists", { teamIds: teams.slice(0, 3) }),
        /Close|after floor closes/,
      );
      score(floor, teams[0], j1, 24);
      run(
        `SET ROLE service_role; INSERT INTO evaluations(edition_slug,round_id,team_id,judge_id,score_innovation,status) VALUES('2026','${floor}','${teams[0]}','${j2}',18,'draft');`,
      );
      for (const team of teams.slice(1))
        for (const judge of [j1, j2]) score(floor, team, judge, 24);
      action("close", { kind: "floor" });
      assert.throws(
        () => action("finalists", { teamIds: teams.slice(0, 3) }),
        /required submitted floor reviews/,
      );
      action("reopen", { kind: "floor" });
      score(floor, teams[0], j2, 24);
      assert.throws(() => score(floor, teams[0], j1, 23), /correction reason/);
      score(floor, teams[0], j1, 23, "Rechecked the demonstration");
      assert.equal(
        run("SELECT count(*) FROM evaluation_corrections;").trim(),
        "1",
      );
      assert.equal(
        Number(
          run(
            "SELECT new_values->>'total_score' FROM evaluation_corrections LIMIT 1;",
          ).trim(),
        ),
        92,
      );
      // Failed audit insertion must roll back the score modification too.
      run("REVOKE INSERT ON evaluation_corrections FROM service_role;");
      assert.throws(
        () => score(floor, teams[0], j1, 22, "Another verified correction"),
        /permission denied/,
      );
      assert.equal(
        run(
          `SELECT score_innovation FROM evaluations WHERE team_id='${teams[0]}' AND round_id='${floor}' AND judge_id='${j1}';`,
        ).trim(),
        "23.00",
      );
      run("GRANT INSERT ON evaluation_corrections TO service_role;");
      // A score write already holding the event lock must finish before closing
      // the round. Once close returns, later writes must be rejected.
      const writer = spawn("psql", args, { stdio: ["pipe", "pipe", "pipe"] });
      let writerError = "";
      writer.stderr.on("data", (chunk) => (writerError += chunk));
      const finished = new Promise((resolve, reject) => {
        writer.on("error", reject);
        writer.on("exit", (code) =>
          code === 0 ? resolve() : reject(new Error(writerError)),
        );
      });
      const acquired = new Promise((resolve) =>
        writer.stdout.on("data", (chunk) => {
          if (String(chunk).includes("LOCK_ACQUIRED")) resolve();
        }),
      );
      writer.stdin.end(
        `BEGIN; SET ROLE service_role; SELECT status FROM event_config WHERE edition_slug='2026' FOR UPDATE; SELECT 'LOCK_ACQUIRED'; SELECT pg_sleep(0.2); UPDATE evaluations SET score_innovation=22,correction_reason='Concurrent verified correction' WHERE round_id='${floor}' AND team_id='${teams[0]}' AND judge_id='${j1}'; COMMIT;`,
      );
      await acquired;
      action("close", { kind: "floor" });
      await finished;
      assert.throws(
        () => score(floor, teams[1], j1, 20, "Late correction"),
        /closed/,
      );
      action("finalists", { teamIds: teams.slice(0, 3) });
      action("reopen", { kind: "floor" });
      assert.equal(run("SELECT count(*) FROM jury_finalists;").trim(), "0");
      action("close", { kind: "floor" });
      action("finalists", { teamIds: teams.slice(0, 3) });
      assert.throws(
        () => action("open", { kind: "final", judgeIds: [j1] }),
        /enough/,
      );
      action("open", {
        kind: "final",
        judgeIds: [j1, j2],
        allowGeneralists: true,
      });
      assert.throws(() => score(final, teams[3], j1), /not assigned/);
      assert.throws(() => score(final, teams[0], j3), /not assigned/);
      action("close", { kind: "final" });
      assert.throws(
        () => action("deliberation", { teamIds: teams.slice(0, 3) }),
        /reviews|review/,
      );
      assert.equal(run("SELECT count(*) FROM jury_deliberations;").trim(), "0");
      action("reopen", { kind: "final" });
      for (const [i, team] of teams.slice(0, 3).entries())
        for (const judge of [j1, j2]) score(final, team, judge, 20 - i);
      assert.equal(
        run(
          `SELECT count(DISTINCT round_id) FROM evaluations WHERE team_id='${teams[0]}' AND judge_id='${j1}';`,
        ).trim(),
        "3",
      );
      assert.throws(() => action("reopen", { kind: "floor" }), /cannot reopen/);
      const prizes = run(
        "SELECT id FROM prizes WHERE edition_slug='2026' AND category='podium' ORDER BY display_order LIMIT 3;",
      )
        .trim()
        .split("\n");
      const winners = teams
        .slice(0, 3)
        .map((teamId, i) => ({ teamId, rank: i + 1, prizeId: prizes[i] }));
      assert.throws(() => action("lock", { winners }), /Close final/);
      action("close", { kind: "final" });
      const oldRevision = Number(
        run(
          "SELECT revision FROM jury_rounds WHERE kind='final' AND edition_slug='2026';",
        ).trim(),
      );
      action("reopen", { kind: "final" });
      action("close", { kind: "final" });
      assert.throws(
        () => action("lock", { winners, expectedRoundRevision: oldRevision }),
        /Final round changed/,
      );
      const begin = JSON.parse(
        action("deliberation", { teamIds: teams.slice(0, 3) })
          .split("\n")
          .find((x) => x.startsWith("{")),
      );
      const session = begin.session.id;
      const vote = (judge, team) =>
        run(
          `SET ROLE service_role; INSERT INTO jury_deliberation_votes(deliberation_id,judge_id,selected_squad_id,rationale) VALUES('${session}','${judge}','${team}','Strong working demonstration');`,
        );
      assert.throws(() => vote(j3, teams[0]), /unauthorized/);
      assert.throws(() => vote(j1, teams[3]), /invalid/);
      vote(j1, teams[0]);
      assert.throws(() => action("reopen", { kind: "final" }), /Deliberation/);
      assert.throws(
        () =>
          action("lock", {
            winners: winners.map((w) => ({ ...w, rank: 1 })),
            deliberationId: session,
          }),
        /distinct/,
      );
      assert.throws(
        () => action("lock", { winners, deliberationId: crypto.randomUUID() }),
        /not found/,
      );
      assert.equal(
        run("SELECT count(*) FROM podium_locks;").trim(),
        "0",
        "failed certification must roll back lock",
      );
      action("lock", { winners, deliberationId: session, ranking: [] });
      assert.equal(
        run(
          `SELECT status FROM jury_deliberations WHERE id='${session}';`,
        ).trim(),
        "certified",
      );
      assert.equal(run("SELECT is_published FROM podium_locks;").trim(), "f");
      assert.throws(() => vote(j2, teams[1]), /closed/);
      assert.throws(
        () => score(final, teams[1], j1, 24, "Late change"),
        /closed|locked/,
      );
      action("publish");
      assert.equal(
        run(
          "SELECT status FROM event_config WHERE edition_slug='2026';",
        ).trim(),
        "RESULTS_PUBLISHED",
      );
      assert.equal(
        run(
          "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('jury_round_action','guard_round_evaluation','guard_final_jury_vote','seed_jury_rounds') AND (p.prosecdef OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE'));",
        ).trim(),
        "0",
      );
      run(
        "INSERT INTO event_config(edition_slug,year,title) VALUES('2027',2027,'Next event');",
      );
      assert.equal(
        run(
          "SELECT count(*) FROM jury_rounds WHERE edition_slug='2027';",
        ).trim(),
        "3",
      );
      // Reapplying the upgrade after real judging must not relabel scorecards,
      // reopen rounds, replace locks, or append fabricated audit history.
      const snapshotSql =
        "SELECT jsonb_build_object('scores',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM evaluations e),'rounds',(SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM jury_rounds r),'locks',(SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM podium_locks l),'events',(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM jury_round_events a),'corrections',(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM evaluation_corrections c));";
      const snapshot = run(snapshotSql);
      run(upgrade);
      assert.equal(
        run(snapshotSql),
        snapshot,
        "Upgrade reruns must preserve scores, states, locks, and audit records exactly",
      );
      for (const role of ["anon", "authenticated"]) {
        assert.throws(
          () => run(`SET ROLE ${role}; SELECT * FROM jury_rounds;`),
          /permission denied/,
        );
        assert.throws(
          () =>
            run(
              `SET ROLE ${role}; SELECT jury_round_action('2026','system_admin','open','{}');`,
            ),
          /permission denied/,
        );
      }
    } finally {
      execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
    }
  });
