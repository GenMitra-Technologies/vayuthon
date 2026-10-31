import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// A unique local database avoids touching linked Supabase projects or developer data.
test("Event feedback migration enforces constraints and database permissions", (t) => {
  const database = `vayuthon_feedback_test_${process.pid}`;
  const run = (sql) =>
    execFileSync(
      "psql",
      ["-h", "/tmp", "-d", database, "-v", "ON_ERROR_STOP=1", "-At"],
      { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  try {
    execFileSync("createdb", ["-h", "/tmp", database], { stdio: "pipe" });
  } catch {
    t.skip("Local PostgreSQL is unavailable.");
    return;
  }
  try {
    const roles = run(
      "SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role');",
    );
    if (roles.trim() !== "3") {
      t.skip("Local Supabase test roles are unavailable.");
      return;
    }
    run(`CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE TABLE public.event_config (edition_slug text UNIQUE NOT NULL);
      INSERT INTO public.event_config VALUES ('2026'), ('2027');`);
    run(
      readFileSync(
        new URL(
          "../../supabase/migrations/20261031095515_event_feedback.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    run(
      readFileSync(
        new URL(
          "../../supabase/migrations/20261031182651_event_feedback_multi_category_ratings.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.equal(
      run(
        "SELECT event_feedback_enabled FROM event_config WHERE edition_slug='2026';",
      ).trim(),
      "f",
    );
    const insert = `INSERT INTO public.event_feedback (edition_slug, submission_id, payload_hash, category, rating, message) VALUES ('2026', '11111111-1111-4111-8111-111111111111', repeat('a', 64), 'other', 5, 'Useful event experience.');`;
    run(`SET ROLE service_role; ${insert}`);
    const stats = JSON.parse(
      run("SET ROLE service_role; SELECT public.event_feedback_stats('2026');")
        .split("\n")
        .find((line) => line.startsWith("{")),
    );
    assert.equal(stats.total, 1);
    assert.equal(stats.average, 5);
    assert.equal(stats.ratings["5"], 1);
    const multiRatingInsert = `INSERT INTO public.event_feedback (edition_slug, submission_id, payload_hash, category, rating, category_ratings, message) VALUES ('2026', '33333333-3333-4333-8333-333333333333', repeat('b', 64), 'all_categories', 3, '{"event_experience":1,"registration":2,"website_issue":3,"suggestion":4,"other":5}', 'Rated every feedback category.');`;
    run(`SET ROLE service_role; ${multiRatingInsert}`);
    const multiStats = JSON.parse(
      run("SET ROLE service_role; SELECT public.event_feedback_stats('2026');")
        .split("\n")
        .find((line) => line.startsWith("{")),
    );
    assert.equal(multiStats.total, 2);
    assert.equal(multiStats.totalRatings, 6);
    assert.equal(multiStats.categoryAverages.registration.average, 2);
    assert.equal(multiStats.categoryAverages.other.count, 2);
    assert.throws(
      () => run(`SET ROLE service_role; ${multiRatingInsert.replace('"other":5', '"other":6').replace('33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444')}`),
      /check constraint/,
    );
    assert.match(
      run("SET ROLE service_role; SELECT public.event_feedback_stats('2027');"),
      /"total": 0/,
    );
    assert.throws(() => run(insert), /duplicate key/);
    assert.throws(
      () =>
        run(
          insert
            .replace(
              "11111111-1111-4111-8111-111111111111",
              "22222222-2222-4222-8222-222222222222",
            )
            .replace("'other', 5", "'other', 6"),
        ),
      /check constraint/,
    );
    assert.throws(
      () =>
        run(
          insert
            .replace(
              "11111111-1111-4111-8111-111111111111",
              "22222222-2222-4222-8222-222222222222",
            )
            .replace("Useful event experience.", "     "),
        ),
      /check constraint/,
    );
    assert.equal(
      run(
        "SELECT relrowsecurity FROM pg_class WHERE oid='public.event_feedback'::regclass;",
      ).trim(),
      "t",
    );
    for (const role of ["anon", "authenticated"]) {
      for (const operation of [
        "SELECT * FROM public.event_feedback;",
        insert,
        "UPDATE public.event_feedback SET status='resolved';",
        "DELETE FROM public.event_feedback;",
        "SELECT public.event_feedback_stats('2026');",
      ]) {
        assert.throws(
          () => run(`SET ROLE ${role}; ${operation}`),
          /permission denied/,
          `${role} should not execute ${operation}`,
        );
      }
    }
    run(
      "SET ROLE service_role; UPDATE public.event_feedback SET status='resolved', internal_notes='Reviewed' WHERE submission_id='11111111-1111-4111-8111-111111111111';",
    );
    assert.equal(
      run("SELECT status FROM public.event_feedback WHERE submission_id='11111111-1111-4111-8111-111111111111';").trim(),
      "resolved",
    );
    assert.throws(
      () => run("SET ROLE service_role; DELETE FROM public.event_feedback;"),
      /permission denied/,
    );
  } finally {
    execFileSync("dropdb", ["-h", "/tmp", database], { stdio: "pipe" });
  }
});
