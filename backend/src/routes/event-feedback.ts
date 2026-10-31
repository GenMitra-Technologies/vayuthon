import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { DatabaseService } from "../services/supabase.ts";
import { rateLimiter } from "../middleware/rate-limiter.ts";
import {
  EventFeedbackSchema,
  FeedbackFiltersSchema,
  FeedbackReviewSchema,
} from "../types/event-feedback.ts";

export const eventFeedbackRouter = new Hono<{
  Bindings: Record<string, string>;
}>();
export const adminFeedbackRouter = new Hono<{
  Bindings: Record<string, string>;
}>();

// Admin responses contain contact information and private review notes.
// Mounted under adminRouter, which enforces administrator authentication.
adminFeedbackRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
eventFeedbackRouter.get("/config", async (c) => {
  const config = await new DatabaseService(c.env).getEventConfig(
    c.env.EDITION_SLUG || "2026",
  );
  c.header("Cache-Control", "no-store");
  return c.json({
    success: true,
    enabled: Boolean(config.event_feedback_enabled),
  });
});
eventFeedbackRouter.post(
  "/",
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (c) =>
      c.json({ success: false, error: "Feedback request is too large." }, 413),
  }),
  rateLimiter({ limit: 5, windowSeconds: 60 }),
  async (c) => {
    const parsed = EventFeedbackSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error:
            "Choose a 1–5 star rating for every category and enter feedback of 10–3000 characters. Check optional contact details.",
        },
        400,
      );
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    const config = await db.getEventConfig(edition);
    if (!config.event_feedback_enabled)
      return c.json(
        { success: false, error: "Feedback collection is currently closed." },
        403,
      );
    const input = parsed.data;
    let userId: string | null = null;
    let name = input.name || null;
    let email = input.email || null;
    if (input.shareIdentity) {
      const authorization = c.req.header("Authorization");
      const user = authorization?.startsWith("Bearer ")
        ? await db.getUserByToken(authorization.slice(7).trim())
        : null;
      if (!user)
        return c.json(
          {
            success: false,
            error:
              "Sign in again to share your profile, or submit without linking your account.",
          },
          401,
        );
      userId = user.id;
      name = user.fullName;
      email = user.email;
    }
    const categoryRatings = input.categoryRatings || {
      [input.category!]: input.rating!,
    };
    const ratingValues = Object.values(categoryRatings);
    const payload = {
      category: input.categoryRatings ? "all_categories" as const : input.category!,
      rating: input.categoryRatings
        ? Math.round(ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length)
        : input.rating!,
      category_ratings: categoryRatings,
      message: input.message,
      name,
      email,
      user_id: userId,
    };
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(payload)),
    );
    const hash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const result = await db.recordEventFeedback({
      ...payload,
      edition_slug: edition,
      submission_id: input.submissionId,
      payload_hash: hash,
    });
    if (result.conflict)
      return c.json(
        {
          success: false,
          error:
            "This submission was already used for different feedback. Start a new response.",
        },
        409,
      );
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        success: true,
        message:
          "Thank you! Your feedback has been shared with the organizing team.",
      },
      result.created ? 201 : 200,
    );
  },
);

adminFeedbackRouter.get("/", async (c) => {
  const filters = FeedbackFiltersSchema.safeParse(c.req.query());
  if (!filters.success)
    return c.json({ success: false, error: "Invalid feedback filters." }, 400);
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || "2026";
  const [result, stats, config] = await Promise.all([
    db.listEventFeedback(edition, filters.data),
    db.getEventFeedbackStats(edition),
    db.getEventConfig(edition),
  ]);
  return c.json({
    success: true,
    ...result,
    stats,
    enabled: Boolean(config.event_feedback_enabled),
    page: filters.data.page,
    pageSize: 50,
  });
});
adminFeedbackRouter.patch("/config", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body.enabled !== "boolean" ||
    Object.keys(body).some((k) => k !== "enabled")
  )
    return c.json(
      { success: false, error: "Provide an enabled boolean." },
      400,
    );
  await new DatabaseService(c.env).updateConfig(c.env.EDITION_SLUG || "2026", {
    event_feedback_enabled: body.enabled,
  });
  return c.json({ success: true, enabled: body.enabled });
});
adminFeedbackRouter.patch("/:id", async (c) => {
  const id = c.req.param("id");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return c.json(
      { success: false, error: "Invalid feedback identifier." },
      400,
    );
  const body = FeedbackReviewSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!body.success)
    return c.json(
      {
        success: false,
        error:
          "Provide a valid review status and notes of at most 3000 characters.",
      },
      400,
    );
  const entry = await new DatabaseService(c.env).reviewEventFeedback(
    c.env.EDITION_SLUG || "2026",
    id,
    body.data,
  );
  if (!entry)
    return c.json({ success: false, error: "Feedback not found." }, 404);
  return c.json({ success: true, entry });
});
