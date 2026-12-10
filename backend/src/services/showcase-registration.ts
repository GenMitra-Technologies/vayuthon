import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { currentRegistrationPayments } from './pending-registration-plan.ts';
import { getRegistrationPlan, getSpotRegistrationPlans, REGISTRATION_PLANS, SPOT_REGISTRATION_SURCHARGE_LABEL } from '../../../shared/registration-plans.ts';
import { affiliationError, PARTICIPANT_STATUSES } from '../../../shared/participant-affiliation.ts';
import {
  SHOWCASE_ACCOMMODATION_STATUSES, SHOWCASE_AUDIENCES, SHOWCASE_ID_PATTERN, SHOWCASE_IMPORT_LIMIT,
  SHOWCASE_MODES, SHOWCASE_PAYMENT_STATUSES, SHOWCASE_STATUSES, SHOWCASE_TRACKS, SHOWCASE_TEAM_SIZE_LIMIT,
  type DirectorySquad, type PresentationAccount, type PresentationPayment, type ShowcaseAuditEntry, type ShowcaseEntry, type ShowcasePlan,
  type ShowcaseRecord, type ShowcaseRecordInput, type ShowcaseSettings,
} from '../../../shared/showcase-registration.ts';

const short = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max).optional();
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const iso = (value: string) => new Date(value.length === 10 ? value + 'T00:00:00.000Z' : value).toISOString();
const revision = z.number().int().min(0).max(2147483646);
const syntheticEmail = z.string().trim().toLowerCase()
  .max(160).refine(value => value === '' || (z.email().safeParse(value).success && /\.invalid$/.test(value)), 'Use a non-deliverable .invalid email.');
const syntheticMobile = z.string().trim()
  .refine(value => value === '' || /^00000[0-9]{5}$/.test(value), 'Use an undialable sample phone of the form 00000xxxxx.');

const recordSchema = z.strictObject({
  squadId: z.string().trim().toUpperCase().regex(SHOWCASE_ID_PATTERN, 'Use a SHOWCASE- ID with 2 to 36 letters, numbers or hyphens.'),
  teamName: short(100), registeredAt: date, status: z.enum(SHOWCASE_STATUSES),
  institution: short(200), track: z.enum(SHOWCASE_TRACKS), category: optional(100),
  problemStatement: short(1200), projectTitle: optional(150), projectDescription: optional(2000), hardwareDetails: optional(600),
  members: z.array(z.strictObject({
    name: short(100), email: syntheticEmail.optional(), mobile: syntheticMobile.optional(),
    college: optional(200), department: optional(100), academicYear: optional(60), degree: optional(100),
    graduationYear: z.number().int().min(1950).max(2032).optional(), participantStatus: z.enum(PARTICIPANT_STATUSES).optional(),
    organization: optional(200), jobRole: optional(100), role: z.enum(['captain', 'member']), completed: z.boolean(),
  })).min(1).max(SHOWCASE_TEAM_SIZE_LIMIT),
  planId: z.enum(['team_pass', 'team_pass_meals']), registrationKind: z.enum(['regular', 'spot']),
  paymentStatus: z.enum(SHOWCASE_PAYMENT_STATUSES), paymentDate: date.optional(),
  accommodation: z.strictObject({
    status: z.enum(SHOWCASE_ACCOMMODATION_STATUSES),
    places: z.number().int().min(1).max(SHOWCASE_TEAM_SIZE_LIMIT).optional(), origin: optional(200), arrival: optional(80), remarks: optional(1000),
  }).optional(),
});

export const showcaseCommandSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), payload: z.strictObject({ id: z.uuid().optional(), expectedRevision: revision.optional(), record: recordSchema })
    .refine(input => (input.id === undefined) === (input.expectedRevision === undefined), 'An edit requires the existing record and version.') }),
  z.strictObject({ action: z.literal('import'), payload: z.strictObject({ records: z.array(recordSchema).min(1).max(SHOWCASE_IMPORT_LIMIT) }) }),
  z.strictObject({ action: z.literal('delete'), payload: z.strictObject({ id: z.uuid(), expectedRevision: revision }) }),
  z.strictObject({ action: z.literal('settings'), payload: z.strictObject({ enabled: z.boolean(), mode: z.enum(SHOWCASE_MODES), audience: z.enum(SHOWCASE_AUDIENCES), expectedRevision: revision }) }),
  z.strictObject({ action: z.literal('disable'), payload: z.strictObject({}) }),
]);

export class ShowcaseValidationError extends Error {}

export function configuredShowcasePlans(config: Record<string, unknown>): ShowcasePlan[] {
  const spot = getSpotRegistrationPlans(config);
  return Object.values(REGISTRATION_PLANS).flatMap(base => {
    const plan = getRegistrationPlan(base.id, config.registration_plans);
    if (!plan) return [];
    const surcharge = spot.find(p => p.id === plan.id)?.surcharge;
    if (surcharge === undefined || !Number.isSafeInteger(surcharge) || surcharge < 0) {
      throw new Error('Showcase pricing configuration is unavailable.');
    }
    return [{ ...plan, spotSurcharge: surcharge }];
  });
}

export function configuredShowcaseTeamLimits(config: Record<string, unknown>) {
  const min = Number(config.min_team_size);
  const max = Math.min(Number(config.max_team_size), SHOWCASE_TEAM_SIZE_LIMIT);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
    throw new Error('Showcase team-size configuration is unavailable.');
  }
  return { min, max };
}

function showcaseNumber(id: string, index: number) {
  const seed = Array.from(id).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 99_970, 0);
  return '00000' + String(seed + index).padStart(5, '0');
}

export function normalizeShowcaseRecord(
  input: ShowcaseRecordInput, config: Record<string, unknown>,
): ShowcaseRecord {
  const fail = (message: string): never => { throw new ShowcaseValidationError(message); };
  const plan = configuredShowcasePlans(config).find(p => p.id === input.planId);
  if (!plan) return fail('Choose a registration package currently in the event configuration.');
  if (input.members.filter(member => member.role === 'captain').length !== 1) return fail('A showcase squad must have exactly one captain.');
  const { min, max } = configuredShowcaseTeamLimits(config);
  if (input.members.length < (input.status === 'draft' ? 1 : min) || input.members.length > max) {
    return fail(`Use the configured number of squad members (${min} to ${max}; drafts may be incomplete).`);
  }
  const confirmed = ['confirmed', 'checked_in'].includes(input.status);
  const paid = input.paymentStatus === 'paid';
  const refunded = input.paymentStatus === 'refunded';
  if (confirmed && !paid) return fail('Confirmed and checked-in simulations require a simulated paid status.');
  if ((paid && !confirmed && input.status !== 'cancelled') || (refunded && input.status !== 'cancelled')) {
    return fail('A simulated payment or refund is inconsistent with the selected squad status.');
  }
  if ((paid || refunded) && !input.paymentDate) return fail('Enter a simulated payment date.');
  if (!paid && !refunded && input.paymentDate) return fail('Clear the simulated payment date unless the payment is paid or refunded.');
  const registeredAt = iso(input.registeredAt);
  const paymentDate = input.paymentDate ? iso(input.paymentDate) : undefined;
  if (paymentDate && paymentDate < registeredAt) return fail('Simulated payment cannot be dated before registration.');

  const members = input.members.map((member, index) => {
    const college = member.college || input.institution;
    if (member.participantStatus && member.completed) {
      const error = affiliationError({ ...member, college });
      if (error) return fail(`Member ${index + 1}: ${error}`);
    }
    const alias = input.squadId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return {
      ...member,
      email: member.email || `${alias}.${index + 1}@showcase.invalid`,
      mobile: member.mobile || showcaseNumber(input.squadId, index + 1),
      college,
    };
  });
  if (new Set(members.map(m => m.email)).size !== members.length || new Set(members.map(m => m.mobile)).size !== members.length) {
    return fail('Each simulated teammate must have a different sample email and phone within the squad.');
  }

  const accommodation = input.accommodation?.status === 'not_applied' || !input.accommodation
    ? { status: 'not_applied' as const } : input.accommodation;
  if (accommodation.status !== 'not_applied') {
    if (!accommodation.places || accommodation.places > members.length || !accommodation.origin) {
      return fail('Enter an accommodation origin and a place count no larger than the squad.');
    }
    if (['pending', 'approved'].includes(accommodation.status) && (!confirmed || !paid)) {
      return fail('A pending or approved accommodation request requires a confirmed, paid simulation.');
    }
  }

  const surcharge = input.registrationKind === 'spot' ? plan.spotSurcharge : 0;
  const total = plan.price + surcharge;
  // Deterministically synthetic IDs cannot be confused with gateway references or official invoices.
  const reference = input.paymentStatus === 'not_started' ? null : 'SIM-PAY-' + input.squadId;
  const timeline = [{ label: 'Registration created', at: registeredAt }];
  if (input.paymentStatus !== 'not_started') timeline.push({ label: 'Simulated checkout started', at: registeredAt });
  if (paid && paymentDate) timeline.push({ label: 'Simulated payment recorded', at: paymentDate });
  if (refunded && paymentDate) timeline.push({ label: 'Simulated payment recorded (later refunded)', at: paymentDate });
  if (confirmed && paymentDate) timeline.push({ label: 'Registration confirmed in simulation', at: paymentDate });
  return {
    ...input, registeredAt, paymentDate, members, accommodation,
    payment: {
      planName: plan.name, baseFee: plan.price, surcharge, total, currency: 'INR', status: input.paymentStatus,
      reference, date: paymentDate ?? null, mealsEligible: confirmed && paid && plan.mealsIncluded,
    },
    sampleInvoice: paid && paymentDate ? {
      label: 'Sample invoice — simulation only', reference: 'SIM-INVOICE-' + input.squadId, date: paymentDate,
      lines: [{ label: plan.name, amount: plan.price }, ...(surcharge ? [{ label: SPOT_REGISTRATION_SURCHARGE_LABEL, amount: surcharge }] : [])],
      total, currency: 'INR',
    } : null,
    timeline,
  };
}

export type ShowcaseSnapshot = { settings: ShowcaseSettings; records: ShowcaseEntry[]; audit: ShowcaseAuditEntry[] };
export type ShowcaseViewer = Pick<ShowcaseSnapshot, 'settings' | 'records'>;

export interface ShowcaseRepository {
  snapshot: () => Promise<ShowcaseSnapshot>;
  viewer: (role: 'admin' | 'super_admin', metadataOnly?: boolean) => Promise<ShowcaseViewer>;
  command: (action: string, payload: unknown) => Promise<unknown>;
  config: () => Promise<Record<string, unknown>>;
  live: () => Promise<DirectorySquad[]>;
  liveDetail: (id: string) => Promise<DirectorySquad | null>;
  liveAccounts: () => Promise<Omit<PresentationAccount, 'id'>[]>;
  livePayments: () => Promise<PresentationPayment[]>;
}

function mapLive(value: any): DirectorySquad {
  return {
    id: value.public_id, squadId: value.public_id, teamName: value.team_name, registeredAt: value.created_at,
    status: value.status, institution: value.participants?.find((member: any) => member.is_captain === true)?.college || '',
    track: value.solution_medium, category: value.theme || undefined,
    problemStatement: value.problem_statement_title, teamSize: value.participants?.length || 0,
  };
}

export function mapShowcase(value: ShowcaseEntry): DirectorySquad {
  const r = value.record;
  return {
    id: r.squadId, squadId: r.squadId, teamName: r.teamName, registeredAt: r.registeredAt, status: r.status,
    institution: r.institution, track: r.track, category: r.category, problemStatement: r.problemStatement,
    teamSize: r.members.length, projectTitle: r.projectTitle, projectDescription: r.projectDescription,
  };
}

// Keep account and payment projections deliberately separate from official
// member directories, payment search, financial reconciliation and reports.
export function presentationDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  // The event uses IST (UTC+05:30, no daylight-saving offsets).
  return Number.isFinite(time) ? new Date(time + 330 * 60_000).toISOString().slice(0, 10) : null;
}

export function mapShowcaseAccounts(entries: ShowcaseEntry[]): Omit<PresentationAccount, 'id'>[] {
  return entries.flatMap(({ record }) => record.members.map(member => ({
    displayName: member.name,
    role: member.role === 'captain' ? 'captain' : 'participant',
    createdAt: presentationDate(record.registeredAt) || record.registeredAt,
  })));
}

export function mapShowcasePayments(entries: ShowcaseEntry[]): PresentationPayment[] {
  return entries.flatMap(({ record }) => {
    const { squadId, teamName } = record;
    const { status, total, date, currency } = record.payment;
    if (status === 'not_started') return [];
    return [{
      id: 'registration-' + squadId, squadId, teamName, status, amount: total, currency,
      paymentDate: presentationDate(date),
    }];
  });
}

const livePaymentStatus = { success: 'paid', refunded: 'refunded', processing: 'pending', created: 'pending', failed: 'failed' } as const;
type LivePaymentStatus = keyof typeof livePaymentStatus;
export function mapLiveRegistrationPayment(value: any): PresentationPayment | null {
  const attempts = currentRegistrationPayments(value.payments)
    .filter(row => !row.upgrade_for_plan && row.currency === 'INR' && Object.hasOwn(livePaymentStatus, row.status));
  // A settled capture outranks terminal/current retries. Within each priority
  // use the latest record. Count at most one representative registration per team.
  const settledCapture = (row: any) => row.status === 'success'
    && (Number(row.amount_subunits) === 0 || Number(row.refunded_subunits ?? 0) < Number(row.amount_subunits));
  const latest = attempts.sort((a, b) =>
    Number(settledCapture(b)) - Number(settledCapture(a))
    || (Date.parse(b.verified_at || b.created_at) || 0) - (Date.parse(a.verified_at || a.created_at) || 0),
  )[0];
  if (!latest) return null;
  const gross = Number(latest.amount_subunits);
  const refunded = Number(latest.refunded_subunits ?? 0);
  if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(refunded) || gross < 0 || refunded < 0 || refunded > gross) {
    throw new Error('Invalid registration amount in presentation projection.');
  }
  const status = latest.status === 'success' && gross > 0 && refunded === gross
    ? 'refunded' : livePaymentStatus[latest.status as LivePaymentStatus];
  return {
    id:'registration-' + value.public_id, squadId: value.public_id, teamName: value.team_name,
    status, amount: (status === 'paid' ? gross - refunded : gross) / 100, currency: 'INR',
    paymentDate: presentationDate(latest.verified_at || latest.created_at),
  };
}

type LivePage = { data: any[] | null; error: unknown };
async function collectPresentationPages<T>(
  read: (from: number, to: number) => PromiseLike<LivePage>, map: (row: any) => T | null,
): Promise<T[]> {
  const rows: T[] = [];
  const batchSize = 250;
  for (let cursor = 0; cursor < 10_000; cursor += batchSize) {
    const { data, error } = await read(cursor, cursor + batchSize - 1);
    if (error) throw error;
    for (const item of data ?? []) {
      const mapped = map(item);
      if (mapped !== null) rows.push(mapped);
    }
    if (!data || data.length < batchSize) return rows;
  }
  throw new Error('Too many live rows for the presentation directory.');
}

export function makeShowcaseRepository(env: Record<string, string>, edition: string, actor: string): ShowcaseRepository {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Showcase database unavailable.');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async <T>(action: string, payload: unknown = {}): Promise<T> => {
    const { data, error } = await db.rpc('showcase_registration', { p_edition: edition, p_actor: actor, p_action: action, p_payload: payload });
    if (error) throw error;
    return data as T;
  };
  // This projection deliberately does not query authentication, contact information,
  // check-in, financial records, submitted/graded work, or operational edit metadata.
  const liveFields = 'public_id,team_name,created_at,status,solution_medium,theme,problem_statement_title,participants(is_captain,college)';
  return {
    snapshot: () => rpc<ShowcaseSnapshot>('snapshot'),
    viewer: (role, metadataOnly = false) => rpc<ShowcaseViewer>('viewer', { role, metadataOnly }),
    command: (action, payload) => rpc(action, payload),
    config: async () => {
      const keys = 'registration_plans,spot_registration_surcharge_mode,spot_registration_surcharge,spot_team_pass_surcharge,spot_team_pass_meals_surcharge,min_team_size,max_team_size';
      const { data, error } = await db.from('event_config').select(keys).eq('edition_slug', edition).single();
      if (error || !data) throw error ?? new Error('Missing showcase price configuration.');
      return data;
    },
    live: () => collectPresentationPages((from, to) =>
      db.from('teams').select(liveFields).eq('edition_slug', edition).order('public_id').range(from, to), mapLive),
    liveAccounts: async () => {
      // Profiles are platform-wide and have no edition column. Attribute builder
      // signups by the active registration window; never list historic accounts
      // indiscriminately, nor any staff, OAuth/email/phone or auth records.
      const { data: window, error } = await db.from('event_config')
        .select('registration_open_at,registration_close_at,end_at').eq('edition_slug', edition).single();
      if (error || !window) throw error ?? new Error('Missing presentation registration window.');
      if (!window.registration_open_at) return [];
      const close = window.end_at || window.registration_close_at;
      return collectPresentationPages<Omit<PresentationAccount, 'id'>>((from, to) => {
        let profiles = db.from('profiles').select('role,created_at').in('role', ['captain', 'participant'])
          .gte('created_at', window.registration_open_at);
        if (close) profiles = profiles.lte('created_at', close);
        // Stable paging without returning real account IDs or timestamps.
        return profiles.order('created_at', { ascending: false }).order('id').range(from, to);
      }, row => {
        const createdAt = presentationDate(row.created_at);
        if (!createdAt || (row.role !== 'captain' && row.role !== 'participant')) throw new Error('Invalid redacted account data.');
        return { displayName: 'Registration account', role: row.role, createdAt };
      });
    },
    livePayments: () => collectPresentationPages((from, to) =>
      db.from('teams')
        .select('public_id,team_name,payments(status,amount_subunits,refunded_subunits,currency,verified_at,created_at,upgrade_for_plan,plan_change_retired_at)')
        .eq('edition_slug', edition).eq('payments.edition_slug', edition).order('public_id').range(from, to), mapLiveRegistrationPayment),
    liveDetail: async id => {
      const { data, error } = await db.from('teams').select(liveFields)
        .eq('edition_slug', edition).eq('public_id', id).maybeSingle();
      if (error) throw error;
      return data ? mapLive(data) : null;
    },
  };
}
