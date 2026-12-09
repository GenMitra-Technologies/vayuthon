import type { RegistrationFollowUpStage } from '../../../shared/registration-follow-up.ts';
import { currentRegistrationPayments } from './pending-registration-plan.ts';

export function squadFollowUpStage(team: {
  status: string;
  payments?: { status?: string; upgrade_for_plan?: string | null; plan_change_retired_at?: string | null }[];
}): RegistrationFollowUpStage {
  if (team.status === 'waitlisted') return 'waitlisted';
  if (team.status === 'draft') return 'squad_incomplete';

  // A checkout reservation or a deferred coupon hold isn't a payment attempt.
  // Retired checkouts from a previous plan and upgrade orders don't count.
  const checkoutStarted = currentRegistrationPayments(team.payments).some(payment => !payment.upgrade_for_plan);
  return checkoutStarted ? 'payment_pending' : 'squad_created';
}
