import { areTeamEditsOpen } from '../utils/edit-windows.ts';
import { Hono } from "hono";
import { z } from "zod/v4";
import { requireAuth } from "../middleware/auth.ts";
import { rateLimiter } from "../middleware/rate-limiter.ts";
import { DatabaseService } from "../services/supabase.ts";
import { AddParticipantFieldsSchema, validateParticipantAffiliation } from "../types/index.ts";

export const teamJoinRouter = new Hono<{ Bindings: Record<string, string> }>();
teamJoinRouter.use("*", requireAuth(["captain", "participant"]));
teamJoinRouter.use("*", rateLimiter({ limit: 20, windowSeconds: 60 }));
teamJoinRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  await next();
});
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-F0-9]{16}$/, "Enter the 16-character team code");
const solutionMedium = z.enum(["software", "hardware", "hybrid", "deeptech_other"]);
const teamName = z.string().trim().min(3).max(60);
const problemStatementTitle = z.string().trim().min(5).max(250);

const managementActions = new Set([
  "notifications",
  "changes",
  "edit_team",
  "edit_team_name",
  "edit_project_details",
  "remove_member",
  "handover",
  "transfer_member",
  "accept_change",
  "approve_transfer",
  "reject_change",
  "cancel_change",
]);
// Declining or withdrawing a pending request remains available while edits are locked.
const lockedActions = new Set([
  "edit_team", "edit_team_name", "edit_project_details", "remove_member", "handover",
  "transfer_member", "accept_change", "approve_transfer", "preview", "request", "rotate", "approve",
]);

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("notifications") }).strict(),
  z.object({ action: z.literal("changes") }).strict(),
  z
    .object({
      action: z.literal("edit_team"),
      teamId: z.string().uuid(),
      teamName,
      problemStatementTitle,
      solutionMedium,
    })
    .strict(),
  z.object({ action: z.literal("edit_team_name"), teamId: z.string().uuid(), teamName }).strict(),
  z.object({ action: z.literal("edit_project_details"), teamId: z.string().uuid(), problemStatementTitle, solutionMedium }).strict(),
  ...(["remove_member", "handover"] as const).map((action) =>
    z
      .object({
        action: z.literal(action),
        teamId: z.string().uuid(),
        participantId: z.string().uuid(),
      })
      .strict(),
  ),
  z
    .object({
      action: z.literal("transfer_member"),
      teamId: z.string().uuid(),
      participantId: z.string().uuid(),
      code,
    })
    .strict(),
  ...(
    [
      "accept_change",
      "approve_transfer",
      "reject_change",
      "cancel_change",
    ] as const
  ).map((action) =>
    z
      .object({ action: z.literal(action), requestId: z.string().uuid() })
      .strict(),
  ),
  z.object({ action: z.literal("mine") }).strict(),
  z.object({ action: z.literal("preview"), code }).strict(),
  z
    .object({
      action: z.literal("request"),
      code,
      details: AddParticipantFieldsSchema.omit({ email: true, isCaptain: true }).superRefine(validateParticipantAffiliation),
    })
    .strict(),
  ...(["overview", "code", "rotate", "disable"] as const).map((action) =>
    z.object({ action: z.literal(action), teamId: z.string().uuid() }).strict(),
  ),
  ...(["approve", "reject", "cancel"] as const).map((action) =>
    z
      .object({ action: z.literal(action), requestId: z.string().uuid() })
      .strict(),
  ),
]);
teamJoinRouter.post("/", async (c) => {
  const parsed = input.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || "Invalid join request",
      },
      400,
    );
  const { action, ...payload } = parsed.data;
  try {
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    if (lockedActions.has(action) && !areTeamEditsOpen(await db.getEventConfig(edition))) {
      return c.json({ success: false, error: "Team edits are closed." }, 403);
    }
    const result = await db.teamJoinCommand(
      c.get("user").id,
      edition,
      action,
      payload,
      managementActions.has(action),
    );
    return c.json({ success: true, ...result });
  } catch (err: any) {
    const message = err.message || "Unable to process team request";
    return c.json({ success: false, error: message }, 409);
  }
});
