import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type {} from '../middleware/auth.ts';
import { readSessionBearer } from '../services/browser-session.ts';
import { DatabaseService } from '../services/supabase.ts';
import {
  PRESENTATION_ACCOUNT_ROLES, PRESENTATION_PAYMENT_STATUSES, SHOWCASE_DISCLOSURE, SHOWCASE_ID_PATTERN, SHOWCASE_PAGE_SIZE, SHOWCASE_STATUSES, SHOWCASE_TRACKS,
  type DirectorySquad, type PresentationAccount, type PresentationOverview, type PresentationPage, type ShowcaseMode, type ShowcaseSettings, type ShowcaseDashboardSnapshot,
} from '../../../shared/showcase-registration.ts';
import {
  configuredShowcasePlans, configuredShowcaseTeamLimits, makeShowcaseRepository, mapShowcase, mapShowcaseAccounts,
  mapShowcasePayments, normalizeShowcaseRecord,
  showcaseCommandSchema, ShowcaseValidationError, type ShowcaseRepository, type ShowcaseViewer,
} from '../services/showcase-registration.ts';

type Env = { Bindings: Record<string, string> };
type RepositoryFactory = (env: Record<string, string>, edition: string, actor: string) => ShowcaseRepository;
const query = z.object({
  page: z.coerce.number().int().min(1).max(400).default(1),
  q: z.string().trim().max(120).default(''),
  status: z.enum(SHOWCASE_STATUSES).optional(),
  track: z.enum(SHOWCASE_TRACKS).optional(),
});
const pageQuery = query.pick({ q: true, page: true });
const accountQuery = pageQuery.extend({ role: z.enum(PRESENTATION_ACCOUNT_ROLES).optional() });
const paymentQuery = pageQuery.extend({ status: z.enum(PRESENTATION_PAYMENT_STATUSES).optional() });
const validLiveId = /^[A-Z0-9][A-Z0-9-]{3,45}$/;
const genuineRegistration = (status: string) => ['confirmed', 'checked_in'].includes(status);
const modeOf = (settings: ShowcaseSettings): ShowcaseMode => settings.enabled ? settings.mode : 'live';
const session = (settings: ShowcaseSettings) => ({
  mode: modeOf(settings),
  disclosure: modeOf(settings) !== 'live' ? SHOWCASE_DISCLOSURE : null,
  revision: settings.revision,
});

// The last authorization check happens after genuine reads. A presentation
// disabled or switched to another audience while a read is in flight fails
// closed, and switching to Live Only never returns a previous synthetic set.
async function presentationData<T>(
  db: ShowcaseRepository, role: 'admin' | 'super_admin', readLive: () => Promise<T>,
): Promise<{ view: ShowcaseViewer; live: T | null }> {
  const before = await db.viewer(role, true);
  let live = modeOf(before.settings) === 'showcase' ? null : await readLive();
  let view = await db.viewer(role);
  if (live === null && modeOf(view.settings) !== 'showcase') {
    live = await readLive();
    view = await db.viewer(role);
  }
  return { view, live: modeOf(view.settings) === 'showcase' ? null : live };
}

function rows<T>(settings: ShowcaseSettings, data: T[], filtered: T[], page: number): PresentationPage<T> {
  return { ...session(settings), total: data.length, matched: filtered.length, page, pageSize: SHOWCASE_PAGE_SIZE,
    records: filtered.slice((page - 1) * SHOWCASE_PAGE_SIZE, page * SHOWCASE_PAGE_SIZE) };
}

function failure(c: Context<Env>, error: unknown) {
  if (error instanceof ShowcaseValidationError) return c.json({ success: false, error: error.message }, 400);
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (code === '42501') return c.json({ success: false, error: 'This presentation is unavailable to your account.' }, 403);
  if (code === 'P0002') return c.json({ success: false, error: 'Showcase squad not found.' }, 404);
  if (code === '40001') return c.json({ success: false, error: 'Showcase data changed. Refresh and try again.' }, 409);
  if (code === '23505') return c.json({ success: false, error: 'A showcase squad with that ID already exists.' }, 409);
  if (code === '22023' || code === '23514') return c.json({ success: false, error: 'The showcase record did not pass validation or the workspace limit was reached.' }, 400);
  // Do not serialize database error details, contact values or HTTP parameters.
  return c.json({ success: false, error: 'The showcase workspace is unavailable. Try again.' }, 503);
}

/** Two separate routers: never mount presentation paths below an operational squad endpoint. */
export function createShowcaseRouters(makeRepository: RepositoryFactory = makeShowcaseRepository) {
  const management = new Hono<Env>();
  const presentation = new Hono<Env>();
  const repository = (c: Context<Env>) => makeRepository(c.env, c.env.EDITION_SLUG || '2026', c.get('user').id);

  for (const router of [management, presentation]) {
    router.use('*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store, max-age=0');
      c.header('Vary', 'Authorization, Cookie', { append: true });
      await next();
    });
    router.use('*', async (c, next) => {
      // Authenticate genuine provider sessions only. No account impersonation
      // fallback, role grants, break-glass token or auto-provisioning writes.
      const token = readSessionBearer(c);
      if (!token) return c.json({ success: false, error: 'Please sign in.' }, 401);
      try {
        const user = await new DatabaseService(c.env).getUserByToken(token, { restoreProfile: false });
        if (!user) return c.json({ success: false, error: 'Please sign in.' }, 401);
        c.set('user', user);
      } catch { return c.json({ success: false, error: 'Unable to verify this session. Try again.' }, 503); }
      await next();
    });
  }
  management.use('*', async (c, next) => {
    const user = c.get('user');
    if (user.role !== 'super_admin' || user.impersonation || user.id === 'system_admin') {
      return c.json({ success: false, error: 'Sign in to your Super Admin account to manage showcase registrations.' }, 403);
    }
    await next();
  });
  presentation.use('*', async (c, next) => {
    const user = c.get('user');
    if ((user.role !== 'super_admin' && user.role !== 'admin') || user.impersonation || user.id === 'system_admin') {
      return c.json({ success: false, error: 'This presentation is unavailable to your account.' }, 403);
    }
    await next();
  });

  management.get('/', async c => {
    try {
      const db = repository(c);
      const [snapshot, config, live] = await Promise.all([db.snapshot(), db.config(), db.live()]);
      return c.json({
        ...snapshot,
        plans: configuredShowcasePlans(config),
        teamLimits: configuredShowcaseTeamLimits(config),
        counts: {
          live: live.length,
          showcase: snapshot.records.length,
          liveConfirmed: live.filter(row => genuineRegistration(row.status)).length,
          showcaseConfirmed: snapshot.records.filter(entry => genuineRegistration(entry.record.status)).length,
        },
      });
    } catch (error) { return failure(c, error); }
  });

  management.post('/', async c => {
    const parsed = showcaseCommandSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return c.json({ success: false, error: issue?.path.length ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid showcase command.' }, 400);
    }
    try {
      const db = repository(c);
      const { action, payload } = parsed.data;
      if (action === 'save') {
        const config = await db.config();
        await db.command(action, { ...payload, record: normalizeShowcaseRecord(payload.record, config) });
      } else if (action === 'import') {
        const config = await db.config();
        const normalized = payload.records.map((record, index) => {
          try { return normalizeShowcaseRecord(record, config); }
          catch (error) {
            if (error instanceof ShowcaseValidationError) throw new ShowcaseValidationError(`Record ${index + 1}: ${error.message}`);
            throw error;
          }
        });
        if (new Set(normalized.map(record => record.squadId)).size !== normalized.length) {
          throw new ShowcaseValidationError('Import rows must have different showcase squad IDs.');
        }
        await db.command(action, { records: normalized });
      } else if (action === 'settings') {
        if ((!payload.enabled && payload.mode !== 'live') || (payload.enabled && payload.mode === 'live')) {
          throw new ShowcaseValidationError('Live Only is disabled presentation mode. Choose Combined or Showcase Only to enable presentation.');
        }
        await db.command(action, payload);
      } else {
        await db.command(action, payload);
      }
      return c.json({ success: true });
    } catch (error) { return failure(c, error); }
  });

  const role = (c: Context<Env>) => c.get('user').role as 'admin' | 'super_admin';
  presentation.get('/status', async c => {
    try { return c.json(session((await repository(c).viewer(role(c), true)).settings)); }
    catch (error) { return failure(c, error); }
  });

  // Only isolated rows for the native dashboard components. No genuine data,
  // gateway references, operational identifiers or member contacts are added here.
  presentation.get('/dashboard-squads', async c => {
    try {
      const view = await repository(c).viewer(role(c));
      const access = session(view.settings);
      const result: ShowcaseDashboardSnapshot = {
        ...access,
        records: access.mode === 'live' ? [] : view.records.map(entry => ({
          ...mapShowcase(entry),
          plan: entry.record.planId,
          paymentStatus: entry.record.payment.status,
          simulatedAmountPaid: entry.record.payment.status === 'paid' ? entry.record.payment.total : 0,
          members: entry.record.members.map(({ name, role, college, degree }) => ({ name, role, college, degree })),
        })),
      };
      return c.json(result);
    } catch (error) { return failure(c, error); }
  });

  presentation.get('/', async c => {
    const filter = query.safeParse(c.req.query());
    if (!filter.success) return c.json({ success: false, error: 'Choose a valid presentation filter.' }, 400);
    try {
      const db = repository(c);
      let view = await db.viewer(role(c), true);
      // Recheck after loading genuine records, so a concurrent kill switch
      // never uses a stale synthetic snapshot captured before a long read.
      let live: DirectorySquad[] | null = null;
      if (modeOf(view.settings) !== 'showcase') live = await db.live();
      view = await db.viewer(role(c));
      if (!live && modeOf(view.settings) !== 'showcase') {
        live = await db.live();
        view = await db.viewer(role(c));
      }

      const presentationSession = session(view.settings);
      const source = [
        ...(presentationSession.mode === 'showcase' ? [] : live ?? []),
        ...(presentationSession.mode === 'live' ? [] : view.records.map(mapShowcase)),
      ];
      const { q, status, track, page } = filter.data;
      const search = q.toLowerCase();
      const filtered = source.filter(row =>
        (!status || row.status === status) && (!track || row.track === track)
        && (!search || [row.squadId, row.teamName, row.institution, row.category, row.problemStatement, row.projectTitle]
          .some(value => value?.toLowerCase().includes(search))),
      ).sort((a, b) => b.registeredAt.localeCompare(a.registeredAt) || a.squadId.localeCompare(b.squadId));
      return c.json({
        ...presentationSession, total: source.length, matched: filtered.length, page, pageSize: SHOWCASE_PAGE_SIZE,
        records: filtered.slice((page - 1) * SHOWCASE_PAGE_SIZE, page * SHOWCASE_PAGE_SIZE),
      });
    } catch (error) { return failure(c, error); }
  });

  presentation.get('/overview', async c => {
    try {
      const db = repository(c);
      const { view, live } = await presentationData(db, role(c), () =>
        Promise.all([db.live(), db.liveAccounts(), db.livePayments()]));
      const synthetic = modeOf(view.settings) === 'live' ? [] : view.records;
      const squads = [...(live?.[0] ?? []), ...synthetic.map(mapShowcase)];
      const accounts = (live?.[1].length ?? 0) + mapShowcaseAccounts(synthetic).length;
      const payments = [...(live?.[2] ?? []), ...mapShowcasePayments(synthetic)];
      const paid = payments.filter(payment => payment.status === 'paid');
      const overview: PresentationOverview = { ...session(view.settings), counts: {
        squads: squads.length, confirmed: squads.filter(squad => genuineRegistration(squad.status)).length,
        accounts, payments: payments.length, paidPayments: paid.length,
        // Sum minor units, not floating-point rupees, to preserve cents.
        paidAmount: paid.reduce((sum, payment) => sum + Math.round(payment.amount * 100), 0) / 100,
        currency: 'INR',
      } };
      return c.json(overview);
    } catch (error) { return failure(c, error); }
  });

  presentation.get('/accounts', async c => {
    const filter = accountQuery.safeParse(c.req.query());
    if (!filter.success) return c.json({ success: false, error: 'Choose a valid account filter.' }, 400);
    try {
      const db = repository(c);
      const { view, live } = await presentationData(db, role(c), () => db.liveAccounts());
      const synthetic = modeOf(view.settings) === 'live' ? [] : view.records;
      const list: PresentationAccount[] = [...(live ?? []), ...mapShowcaseAccounts(synthetic)]
        .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.displayName.localeCompare(b.displayName))
        // Ephemeral row keys rather than identity IDs or deterministic hashes.
        .map((row, index) => ({ ...row, id: 'account-' + (index + 1) }));
      const { q, role: filterRole, page } = filter.data;
      const filtered = list.filter(row => (!filterRole || row.role === filterRole)
        && (!q || row.displayName.toLowerCase().includes(q.toLowerCase())));
      return c.json(rows(view.settings, list, filtered, page));
    } catch (error) { return failure(c, error); }
  });

  presentation.get('/payments', async c => {
    const filter = paymentQuery.safeParse(c.req.query());
    if (!filter.success) return c.json({ success: false, error: 'Choose a valid payment filter.' }, 400);
    try {
      const db = repository(c);
      const { view, live } = await presentationData(db, role(c), () => db.livePayments());
      const synthetic = modeOf(view.settings) === 'live' ? [] : view.records;
      const list = [...(live ?? []), ...mapShowcasePayments(synthetic)].sort((a,b) =>
        (b.paymentDate ?? '').localeCompare(a.paymentDate ?? '') || a.squadId.localeCompare(b.squadId));
      const { q, status, page } = filter.data;
      const search = q.toLowerCase();
      const filtered = list.filter(row => (!status || row.status === status)
        && (!search || [row.squadId, row.teamName].some(value => value.toLowerCase().includes(search))));
      return c.json(rows(view.settings, list, filtered, page));
    } catch (error) { return failure(c, error); }
  });

  presentation.get('/:id', async c => {
    const id = c.req.param('id');
    if (!validLiveId.test(id)) return c.json({ success: false, error: 'Squad not found in this presentation.' }, 404);
    try {
      const db = repository(c);
      if (SHOWCASE_ID_PATTERN.test(id)) {
        const view = await db.viewer(role(c));
        const entry = modeOf(view.settings) !== 'live' && view.records.find(row => row.record.squadId === id);
        if (entry) return c.json({ ...session(view.settings), record: mapShowcase(entry), details: entry.record });
      } else {
        const before = await db.viewer(role(c), true);
        if (modeOf(before.settings) !== 'showcase') {
          const record = await db.liveDetail(id);
          const after = await db.viewer(role(c), true);
          if (modeOf(after.settings) !== 'showcase' && record) return c.json({ ...session(after.settings), record });
        }
      }
      return c.json({ success: false, error: 'Squad not found in this presentation.' }, 404);
    } catch (error) { return failure(c, error); }
  });
  return { showcaseManagementRouter: management, showcasePresentationRouter: presentation };
}

export const { showcaseManagementRouter, showcasePresentationRouter } = createShowcaseRouters();
