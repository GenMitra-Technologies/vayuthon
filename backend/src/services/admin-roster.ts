import type { SupabaseClient } from '@supabase/supabase-js';
import { readAllPages } from './paged-query.ts';

export type AdminRegistrationView = 'full' | 'overview' | 'export';

export function listAdminRegistrations(client: SupabaseClient, editionSlug: string, view: AdminRegistrationView) {
  const fullColumns = `
      id, public_id, team_name, problem_statement_title, solution_medium, table_number,
      captain_name, captain_email, captain_phone, captain_user_id, status, created_at,
      registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid,
      utm_source, utm_medium, utm_campaign, utm_term, utm_content,
      initial_referrer, landing_path, referred_by_code, referrer_type,
      participants(name, email, phone, college, degree, graduation_year, is_captain, user_id, checked_in_at),
      payments(order_id, provider, amount, status, registration_plan, upgrade_for_plan),
      team_staff_assignments(
        id, staff_id, assignment_type, created_at,
        staff:profiles!team_staff_assignments_staff_id_fkey(id, full_name, email, role)
      ),
      evaluations(
        id, judge_id, round_id, total_score, status, updated_at,
        round:jury_rounds(kind),
        judge:profiles!evaluations_judge_id_fkey(id, full_name, email)
      )
    `;
  const columns = view === 'overview'
    ? 'id, team_name, captain_name, solution_medium, status, created_at, participants(count), payments(status)'
    : view === 'export'
      ? 'id, team_name, solution_medium, status, utm_source, utm_medium, utm_campaign, initial_referrer, referred_by_code, participants(name,email,phone,college,degree,graduation_year,is_captain)'
      : fullColumns;
  // The conditional PostgREST select lists include deeply nested relations;
  // keep this query's result shape explicit at the readAllPages boundary.
  return readAllPages<any>(async (from, to) => (client as any)
    .from('teams')
    .select(columns, from === 0 ? { count: 'exact' } : undefined)
    .eq('edition_slug', editionSlug)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to), 'registrations');
}
