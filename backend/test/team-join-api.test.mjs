import test from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { teamJoinRouter } from "../src/routes/team-join.ts";
import { DatabaseService } from "../src/services/supabase.ts";

test("join API validates payloads and uses the authenticated actor, never client identity", async () => {
  const originalAuth = DatabaseService.prototype.getUserByToken,
    originalCommand = DatabaseService.prototype.teamJoinCommand,
    originalConfig = DatabaseService.prototype.getEventConfig;
  let teamEditsEnabled = true;
  DatabaseService.prototype.getEventConfig = async () => ({ team_edits_enabled: teamEditsEnabled });
  const actor = crypto.randomUUID(),
    teamId = crypto.randomUUID();
  let calls = [];
  DatabaseService.prototype.getUserByToken = async (token) =>
    token === "valid"
      ? {
          id: actor,
          email: "member@example.test",
          fullName: "Member",
          role: "participant",
        }
      : null;
  DatabaseService.prototype.teamJoinCommand = async (...args) => {
    calls.push(args);
    return { teamName: "Example Squad", captainName: "Captain" };
  };
  try {
    const app = new Hono();
    app.route("/api/team-join", teamJoinRouter);
    const send = (data, token = "valid") =>
      app.request(
        "/api/team-join",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: typeof data === "string" ? data : JSON.stringify(data),
        },
        { ENVIRONMENT: "test", EDITION_SLUG: "2026" },
      );
    assert.equal((await send({ action: "mine" }, null)).status, 401);
    assert.equal((await send({ action: "mine" }, "bad")).status, 401);
    assert.equal((await send("{")).status, 400);
    assert.equal((await send({ action: "preview", code: "123" })).status, 400);
    assert.equal(
      (await send({ action: "overview", teamId: "bad" })).status,
      400,
    );
    assert.equal(
      (await send({ action: "mine", actor: crypto.randomUUID() })).status,
      400,
    );
    assert.equal(
      (
        await send({
          action: "request",
          code: "ABCDEF0123456789",
          details: { name: "Member" },
        })
      ).status,
      400,
    );
    const res = await send({ action: "preview", code: "abcdef0123456789" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(calls, [
      [actor, "2026", "preview", { code: "ABCDEF0123456789" }, false],
    ]);
    assert.equal((await send({ action: "notifications" })).status, 200);
    assert.deepEqual(calls.at(-1), [actor, "2026", "notifications", {}, true]);
    assert.equal((await send({ action: "overview", teamId })).status, 200);
    assert.equal(
      (
        await send({
          action: "edit_team",
          teamId,
          teamName: "New Team",
          problemStatementTitle: "A useful challenge",
          solutionMedium: "software",
        })
      ).status,
      200,
    );
    assert.equal(calls.at(-1)[4], true);
    assert.equal(
      (
        await send({
          action: "transfer_member",
          teamId,
          participantId: "invalid",
          code: "ABCDEF0123456789",
        })
      ).status,
      400,
    );
    teamEditsEnabled = false;
    const callCount = calls.length;
    const rename = await send({ action: "edit_team_name", teamId, teamName: "Locked Team" });
    assert.equal(rename.status, 403);
    assert.equal((await rename.json()).error, "Team edits are closed.");
    assert.equal((await send({ action: "approve", requestId: crypto.randomUUID() })).status, 403);
    assert.equal(calls.length, callCount);
    assert.equal((await send({ action: "overview", teamId })).status, 200);
    teamEditsEnabled = true;

    DatabaseService.prototype.teamJoinCommand = async () => {
      throw Error("Only the designated captain can manage join requests");
    };
    assert.equal((await send({ action: "rotate", teamId })).status, 409);
  } finally {
    DatabaseService.prototype.getUserByToken = originalAuth;
    DatabaseService.prototype.teamJoinCommand = originalCommand;
    DatabaseService.prototype.getEventConfig = originalConfig;
  }
});
