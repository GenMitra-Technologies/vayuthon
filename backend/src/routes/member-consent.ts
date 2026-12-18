import { invalidateLeaderboardCache } from "./leaderboard.ts";
import { Hono } from "hono";
import { DatabaseService } from "../services/supabase.ts";
import { requireAuth } from "../middleware/auth.ts";
import { rateLimiter } from "../middleware/rate-limiter.ts";
import {
  MemberConfirmationSchema,
  RequiredConsentSchema,
} from "../types/index.ts";
import { consentEvidence } from "../services/consent.ts";
import { consentEvents } from "../services/consent.ts";
import { INVALID_LINK } from "../services/confirmation.ts";
import { CONSENT_NOTICE, CONSENT_LABELS } from "../../../shared/consent.ts";
export const memberConsentRouter = new Hono<{
  Bindings: Record<string, string>;
}>();
memberConsentRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
memberConsentRouter.use(
  "/confirm/*",
  rateLimiter({ limit: 20, windowSeconds: 60 }),
);
memberConsentRouter.get("/confirm/:token", async (c) => {
  const member = await new DatabaseService(c.env)
    .confirmations()
    .lookup(c.req.param("token"));
  if (!member) return c.json({ success: false, error: INVALID_LINK }, 404);
  return c.json({ ...member, notice: CONSENT_NOTICE, labels: CONSENT_LABELS });
});
memberConsentRouter.post("/confirm/:token", async (c) => {
  const parsed = MemberConfirmationSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: "Required consent choices are missing.",
      },
      400,
    );
  if (!/^[a-f0-9]{64}$/.test(c.req.param("token")))
    return c.json({ success: false, error: INVALID_LINK }, 400);
  try {
    const result = await new DatabaseService(c.env).confirmations().confirm({
      token: c.req.param("token"),
      choices: parsed.data.consents,
      method: "member_link",
      evidence: await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT),
    });
    if (result.success) invalidateLeaderboardCache();
    return c.json(result, result.success ? 200 : 400);
  } catch (err: any) {
    const message = String(err?.message || "");
    if (message.includes("Optional sharing is not available for players under 18")) {
      return c.json({ success: false, error: "Optional sponsor sharing is not available for participants under 18. Leave that choice off and submit again." }, 400);
    }
    console.error("[MemberConsentRoute] Confirmation failed", {
      code: err?.code || "unknown",
    });
    return c.json({
      success: false,
      error: "We could not save your consent just now. Please try again, or ask your squad captain for a fresh link.",
    }, 503);
  }
});
memberConsentRouter.get("/team/:teamId", requireAuth(), async (c) => {
  const db = new DatabaseService(c.env),
    user = c.get("user");
  const team = await db.getTeamForUser(
    user.id,
    user.email,
    "id,captain_email,captain_user_id",
  );
  if (!team || team.id !== c.req.param("teamId"))
    return c.json({ error: "Squad access denied" }, 403);
  const captain =
    team.captain_email?.toLowerCase() === user.email.toLowerCase() ||
    team.captain_user_id === user.id;
  const members = await db.confirmations().list(team.id);
  return c.json({
    success: true,
    members: captain
      ? members
      : members.filter(
          (m) => m.email.toLowerCase() === user.email.toLowerCase(),
        ),
  });
});
memberConsentRouter.post("/members/:id/link", requireAuth(), async (c) => {
  const db = new DatabaseService(c.env),
    user = c.get("user");
  const member = await db.confirmations().participant(c.req.param("id")!);
  const team = await db.getTeamForUser(
    user.id,
    user.email,
    "id,captain_email,captain_user_id",
  );
  if (
    !member ||
    !team ||
    member.team_id !== team.id ||
    (team.captain_email?.toLowerCase() !== user.email.toLowerCase() &&
      team.captain_user_id !== user.id)
  )
    return c.json({ error: "Only the squad captain can generate links" }, 403);
  return c.json({
    success: true,
    link: await db.confirmations().createLink(member.id),
  });
});
memberConsentRouter.post("/self", requireAuth(), async (c) => {
  const parsed = RequiredConsentSchema.safeParse(
    (await c.req.json().catch(() => null))?.consents,
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const errorMsg = (issue && issue.message && issue.message !== "Required")
      ? issue.message
      : "Required consent choices missing";
    return c.json({ error: errorMsg }, 400);
  }
  const db = new DatabaseService(c.env),
    user = c.get("user");
  const member = await db
    .confirmations()
    .forEmail(user.email, c.env.EDITION_SLUG || "2026");
  if (!member) return c.json({ error: "No participant record found" }, 404);
  if ((member as any).age_category === "minor") return c.json({ error: "Minors cannot self-confirm online; present the signed parent form at the Onboarder desk." }, 403);
  const result = await db.confirmations().confirm({
    participantId: member.id,
    choices: parsed.data,
    method: "self_web",
    userId: user.id,
    evidence: await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT),
  });
  if (result.success) invalidateLeaderboardCache();
  return c.json(result, result.success ? 200 : 400);
});
memberConsentRouter.get(
  "/desk/members",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const members = (
      await new DatabaseService(c.env)
        .confirmations()
        .list(c.req.query("teamId") || undefined, { deskArrival: true })
    ).filter((m) => m.edition === (c.env.EDITION_SLUG || "2026"));
    const minorCounts = {
      minorWaiting: members.filter(m => m.ageCategory === 'minor' && !m.under13FlaggedAt && m.guardianApproval?.outcome !== 'agreed').length,
      approvedCall: members.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'call').length,
      approvedPaper: members.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'paper').length,
      refusedNoAnswer: members.filter(m => m.ageCategory === 'minor' && (m.guardianApproval?.outcome === 'refused' || m.guardianApproval?.outcome === 'no_answer')).length,
      under13Flagged: members.filter(m => Boolean(m.under13FlaggedAt) || m.ageCategory === 'under_13').length,
    };
    return c.json({ success: true, members, minorCounts });
  },
);
memberConsentRouter.post(
  "/desk/:id/check-in",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    if (c.get("user").impersonation) return c.json({ success: false, error: "Sign in directly to record arrivals." }, 403);
    const id = c.req.param("id") || "";
    const body = await c.req.json().catch(() => null);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      || body?.photoIdChecked !== true || !["adult", "minor"].includes(body?.verifiedAge)) {
      return c.json({ success: false, error: "Match the participant’s photo ID and verify their age before check-in." }, 400);
    }
    try {
      const result = await new DatabaseService(c.env)
        .checkInAtDesk(id, c.env.EDITION_SLUG || "2026", body.verifiedAge);
      if (!result) return c.json({ success: false, error: "Active participant not found for this edition." }, 404);
      if (!result.eligible) return c.json({
        success: false,
        error: result.error || "Squad is not confirmed. Direct the participant to the onboarding payment desk.",
      }, 409);
      return c.json({
        success: true,
        checkedInAt: result.participant.checked_in_at,
        confirmationStatus: result.participant.confirmation_status || "pending",
      });
    } catch {
      return c.json({ success: false, error: "Unable to confirm check-in. Retry before admitting." }, 500);
    }
  },
);
memberConsentRouter.post(
  "/desk/:id",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const parsed = RequiredConsentSchema.safeParse(
      (await c.req.json().catch(() => null))?.consents,
    );
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const errorMsg = (issue && issue.message && issue.message !== "Required")
        ? issue.message
        : "Required consent choices missing";
      return c.json({ error: errorMsg }, 400);
    }
    const db = new DatabaseService(c.env),
      member = await db.confirmations().participant(c.req.param("id")!);
    if (!member || member.edition_slug !== (c.env.EDITION_SLUG || "2026"))
      return c.json({ error: "Member not found in this edition" }, 404);
    const result = await db.confirmations().confirm({
      participantId: member.id,
      choices: parsed.data,
      method: "onboarder_desk",
      recordedBy: c.get("user").id,
      evidence: await consentEvidence(
        c.req.raw.headers,
        c.env.CONSENT_HASH_SALT,
      ),
    });
    if (result.success) invalidateLeaderboardCache();
    return c.json(result, result.success ? 200 : 400);
  },
);
memberConsentRouter.post(
  "/desk/:id/parent-approval",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const body: any = await c.req.json().catch(() => null);
    if (!body) return c.json({ success: false, error: "Invalid payload" }, 400);
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    const user = c.get("user");
    const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
    try {
      const result = await db.recordMinorGuardianCall(
        c.req.param("id")!,
        edition,
        body,
        user.id,
        evidence.ip_hash,
        evidence.user_agent_hash
      );
      return c.json({ success: true, result });
    } catch (err: any) {
      return c.json({ success: false, error: err.message }, 400);
    }
  }
);

memberConsentRouter.post(
  "/desk/:id/guardian-verify",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const body: any = await c.req.json().catch(() => null);
    if (!body || !["aadhaar-card", "passport", "driving-licence", "voter-id", "signed-form"].includes(body.idType)) {
      return c.json({ success: false, error: "Choose an ID type; never enter its number." }, 400);
    }
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    const user = c.get("user");
    const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
    try {
      const result = await db.recordMinorGuardianCall(
        c.req.param("id")!,
        edition,
        {
          method: "paper",
          outcome: "agreed",
          idType: body.idType,
          noPhotoSticker: body.noPhotoSticker === true,
          parentName: body.parentName || "Parent/Guardian",
          relationship: body.relationship || "Guardian",
          notes: body.notes,
        },
        user.id,
        evidence.ip_hash,
        evidence.user_agent_hash
      );
      return c.json({ success: true, result });
    } catch (err: any) {
      return c.json({ success: false, error: err.message }, 400);
    }
  }
);

memberConsentRouter.post(
  "/desk/:id/no-photo",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    const user = c.get("user");
    const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
    try {
      await db.setMinorNoPhoto(
        c.req.param("id")!,
        edition,
        user.id,
        evidence.ip_hash,
        evidence.user_agent_hash
      );
      return c.json({ success: true, message: "No-photo sticker recorded." });
    } catch (err: any) {
      return c.json({ success: false, error: err.message }, 400);
    }
  }
);

memberConsentRouter.post(
  "/desk/:id/reveal-phone",
  requireAuth(["onboarder", "coordinator", "admin", "super_admin"], { allowStaffGrants: true }),
  async (c) => {
    const body: any = await c.req.json().catch(() => null);
    if (!body?.callId) return c.json({ success: false, error: "callId is required" }, 400);
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || "2026";
    const user = c.get("user");
    try {
      const phone = await db.revealGuardianPhone(body.callId, c.req.param("id")!, edition, user.id);
      return c.json({ success: true, phone });
    } catch (err: any) {
      return c.json({ success: false, error: err.message }, 400);
    }
  }
);
