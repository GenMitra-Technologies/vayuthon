import { Hono } from "hono";
import { z } from "zod/v4";
import { DatabaseService } from "../services/supabase.ts";

// Mounted after the admin router's authorization middleware.
export const juryWorkflowRouter = new Hono<{
  Bindings: Record<string, string>;
}>();
const actionSchema = z
  .object({
    action: z.enum(["open", "close", "reopen", "finalists", "lock", "publish"]),
    kind: z.enum(["floor", "final"]).optional(),
    reason: z.string().trim().min(5).max(2000),
    minReviews: z.number().int().min(2).max(10).optional(),
    judgeIds: z.array(z.string().uuid()).max(100).optional(),
    teamIds: z.array(z.string().uuid()).max(1000).optional(),
    allowGeneralists: z.boolean().optional(),
    deliberationId: z.string().uuid().optional(),
    winners: z
      .array(
        z
          .object({
            teamId: z.string().uuid(),
            rank: z.number().int().min(1).max(3),
            prizeId: z.string().uuid(),
          })
          .strict(),
      )
      .length(3)
      .optional(),
  })
  .strict();
juryWorkflowRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
juryWorkflowRouter.get("/", async (c) =>
  c.json({
    success: true,
    ...(await new DatabaseService(c.env).getJuryWorkflow(
      c.env.EDITION_SLUG || "2026",
    )),
  }),
);
juryWorkflowRouter.post("/action", async (c) => {
  const parsed = actionSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error:
          "Choose an action, valid selections, and a reason of 5–2000 characters.",
      },
      400,
    );
  try {
    const { action, ...payload } = parsed.data;
    const result = await new DatabaseService(c.env).juryAction(
      c.env.EDITION_SLUG || "2026",
      c.get("user").id,
      action,
      payload,
    );
    return c.json(result);
  } catch (err) {
    return c.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not update jury workflow.",
      },
      409,
    );
  }
});
