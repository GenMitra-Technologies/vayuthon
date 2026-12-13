import { Hono } from 'hono';
import { z } from 'zod';
import { accommodationRemarkMaxLength } from '../../../shared/accommodation.ts';
import type { AccommodationStatus } from '../services/database/accommodation.ts';
import { DatabaseService } from '../services/supabase.ts';

export const adminAccommodationRouter = new Hono<{ Bindings: Record<string, string> }>();
const remarkSchema = z.strictObject({
  remark: z.string().trim().min(1).max(accommodationRemarkMaxLength),
  expectedRevision: z.number().int().min(0).max(2147483646),
});

adminAccommodationRouter.get('/accommodation', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const db = new DatabaseService(c.env);
  try {
    const requests = await db.accommodation.list(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, requests });
  } catch (error) {
    console.error('[Accommodation] Admin list failed', error);
    return c.json({ success: false, error: 'Unable to load accommodation requests.' }, 500);
  }
});

adminAccommodationRouter.patch('/accommodation/:teamId', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const body = await c.req.json().catch(() => null);
  const { status, expectedStatus } = body ?? {};
  if ((status !== 'approved' && status !== 'on_hold') ||
    !['pending', 'approved', 'on_hold'].includes(expectedStatus) || status === expectedStatus) {
    return c.json({ success: false, error: 'Choose Approve or Put on hold.' }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    const request = await db.accommodation.review(
      c.env.EDITION_SLUG || '2026', c.req.param('teamId'), status, expectedStatus, c.get('user').id,
    );
    if (!request) {
      return c.json({ success: false, error: 'This request changed or is unavailable. Refresh the list.' }, 409);
    }
    return c.json({ success: true, request });
  } catch (error) {
    console.error('[Accommodation] Admin review failed', error);
    return c.json({ success: false, error: 'Unable to save the accommodation decision.' }, 500);
  }
});

const decisionReason = z.string().trim().min(1).max(500);
const revision = z.number().int().min(0).max(2147483646);
const updateSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('edit'), revision, origin: z.string().trim().min(1).max(120),
    college: z.string().trim().min(1).max(160), arrivalWindow: z.literal('after_18').nullable(),
    needs: z.string().trim().max(500), boys: z.number().int().nonnegative(), girls: z.number().int().nonnegative() }),
  z.strictObject({ action: z.literal('approve'), revision }),
  z.strictObject({ action: z.literal('hold'), revision }),
  z.strictObject({ action: z.literal('reject'), revision, reason: decisionReason }),
  z.strictObject({ action: z.literal('cancel'), revision, reason: decisionReason }),
  z.strictObject({ action: z.literal('reopen'), revision }),
  z.strictObject({ action: z.literal('accept_guests'), revision, roomAvailabilityConfirmed: z.literal(true) }),
  z.strictObject({ action: z.literal('decline_guests'), revision, reason: decisionReason }),
]);

adminAccommodationRouter.patch('/accommodation/:teamId/manage', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const teamId = z.uuid().safeParse(c.req.param('teamId'));
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
  if (!teamId.success || !parsed.success) {
    return c.json({ success: false, error: 'Check the request details before saving.' }, 400);
  }
  const data = parsed.data;
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  const reviewer = c.get('user').id;
  const stale = () => c.json({ success: false, error: 'This request changed. Refresh the list before trying again.' }, 409);
  try {
    const request = await db.accommodation.getForReview(edition, teamId.data);
    if (!request || request.request_revision !== data.revision) return stale();
    const terminal = request.status === 'rejected' || request.status === 'cancelled';
    const now = new Date().toISOString();
    const review = { reviewed_at: now, reviewed_by: reviewer };
    let patch: Record<string, unknown>;
    switch (data.action) {
      case 'edit': {
        if (terminal || !request.details || data.boys + data.girls !== request.places) {
          return c.json({ success: false, error: 'Room counts must match the current guest list. Reopen a closed request before editing.' }, 400);
        }
        const old = request.details;
        const roomingChanged = old?.boys !== data.boys || old?.girls !== data.girls || (old?.needs ?? '') !== data.needs;
        patch = { origin: data.origin, details: { ...old, college: data.college,
          arrivalWindow: data.arrivalWindow, needs: data.needs || null, boys: data.boys, girls: data.girls },
          ...(roomingChanged && request.status === 'approved' ? { ...review, status: 'on_hold', silent_review_revision: data.revision + 1 } : {}) };
        break;
      }
      case 'reject':
      case 'cancel':
        if (terminal) return stale();
        patch = { ...review, status: data.action === 'reject' ? 'rejected' : 'cancelled', decision_reason: data.reason,
          pending_guest_change: null, ...(request.pending_guest_change ? { guest_change_outcome: {
            status: 'declined', reason: data.reason, decidedAt: now } } : {}) };
        break;
      case 'approve':
      case 'hold':
      case 'reopen': {
        if (terminal !== (data.action === 'reopen')) return stale();
        const status: AccommodationStatus = data.action === 'approve' ? 'approved' : data.action === 'hold' ? 'on_hold' : 'pending';
        if (request.status === status) return stale();
        patch = { ...review, status, decision_reason: null,
          ...(data.action === 'reopen' ? { silent_review_revision: data.revision + 1 } : {}) };
        break;
      }
      case 'decline_guests':
        if (terminal || !request.pending_guest_change) return stale();
        patch = { ...review, pending_guest_change: null, guest_change_outcome: {
          status: 'declined', reason: data.reason, decidedAt: now } };
        break;
      case 'accept_guests': {
        if (terminal || !request.pending_guest_change) return stale();
        const result = await db.accommodation.acceptGuestChange(edition, teamId.data, data.revision, reviewer);
        return result ? c.json({ success: true, request: result }) : stale();
      }
    }
    const result = await db.accommodation.updateRequest(edition, teamId.data, data.revision, patch);
    return result ? c.json({ success: true, request: result }) : stale();
  } catch (error) {
    if ((error as { code?: string }).code === '22023') {
      return c.json({ success: false, error: 'The squad or roster changed. Refresh and ask the captain for an updated guest list.' }, 409);
    }
    return c.json({ success: false, error: 'Unable to save the accommodation update.' }, 500);
  }
});

adminAccommodationRouter.patch('/accommodation/:teamId/remark', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const teamId = z.uuid().safeParse(c.req.param('teamId'));
  if (!teamId.success) return c.json({ success: false, error: 'Accommodation request not found.' }, 404);
  const parsed = remarkSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ success: false, error: `Enter a remark of 1 to ${accommodationRemarkMaxLength} characters.` }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    const { remark, expectedRevision } = parsed.data;
    const request = await db.accommodation.saveCaptainRemark(c.env.EDITION_SLUG || '2026', teamId.data, remark, expectedRevision);
    if (!request) {
      return c.json({ success: false, error: 'This remark changed or the request is unavailable. Refresh the request before saving.' }, 409);
    }
    return c.json({ success: true, request });
  } catch {
    return c.json({ success: false, error: 'Unable to save the accommodation remark. Your draft is still here.' }, 500);
  }
});
