import { NOTICE_VERSION } from '../../../shared/consent.ts';
import { invalidateLeaderboardCache } from './leaderboard.ts';
import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.ts";
import { DatabaseService } from "../services/supabase.ts";
import { consentEvidence, consentEvents } from "../services/consent.ts";
import { PrivacyConsentInputSchema } from "../types/index.ts";
export const privacyRouter = new Hono<{ Bindings: Record<string, string> }>();
privacyRouter.use("*", requireAuth());
privacyRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
privacyRouter.get("/consent", async (c) => {
  const user = c.get("user");
  const rows = await new DatabaseService(c.env).getCurrentConsent(
    user.email,
    c.env.EDITION_SLUG || "2026",
  );
  const participant = await new DatabaseService(c.env).confirmations().forEmail(user.email, c.env.EDITION_SLUG || '2026');
  return c.json({
    participant: participant ? { confirmationStatus: participant.confirmation_status || 'pending', confirmedAt: participant.confirmed_at || null, ageCategory: participant.age_category || 'adult' } : null,
    success: true,
    consents: Object.fromEntries(
      Object.entries(rows).map(([purpose, row]) => [
        purpose,
        {
          granted:
            row?.notice_version === NOTICE_VERSION &&
            row.method !== "legacy_import" &&
            row.granted === true,
          changedAt: row?.created_at,
        },
      ]),
    ),
  });
});
privacyRouter.post("/consent", async (c) => {
  const parsed = PrivacyConsentInputSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!parsed.success)
    return c.json({ success: false, error: "Invalid purposes map" }, 400);
  const { guardian_consent_participation: guardianChoice, ...choices } = parsed.data.purposes;
  // Older dashboards send a seventh, hidden field as false. Ignore that
  // placeholder; participant settings must never write a guardian decision.
  if (guardianChoice === true || Object.keys(choices).length === 0)
    return c.json({ success: false, error: "Guardian participation must be handled through the guardian consent workflow." }, 400);
  const user = c.get("user"),
    db = new DatabaseService(c.env);
  const participant = await db.confirmations().forEmail(user.email, c.env.EDITION_SLUG || "2026");
  if ((participant as any)?.age_category === "minor" && (choices.career_opportunities || choices.study_abroad_partners || choices.college_sharing)) return c.json({ success: false, error: "Optional sharing is not available for players under 18." }, 403);
  await db.recordConsentEvents(
    consentEvents(
      user.email,
      c.env.EDITION_SLUG || "2026",
      choices,
      "withdrawal_page",
      await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT),
      user.id,
    ),
  );
  invalidateLeaderboardCache();
  return c.json({ success: true });
});
