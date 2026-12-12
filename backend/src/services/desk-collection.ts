import { cashfreeOrdersForPlanChange, currentRegistrationPayments } from './pending-registration-plan.ts';
import { getRegistrationPlan } from '../../../shared/registration-plans.ts';
import { registrationCutoffReached } from '../utils/registration-cutoff.ts';

export class DeskCollectionBlocked extends Error {}

export function deskCollectionQuote(team: any, config: any) {
  const plan = team.registration_plan || team.registration_plan_id;
  const price = Number(team.original_price);
  const amountSubunits = Math.round(price * 100);
  const currency = String(config.currency || 'INR').toUpperCase();
  if (team.status !== 'pending_payment' || Number(team.amount_paid ?? 0) !== 0 ||
    Number(team.coupon_discount ?? 0) !== 0 || team.deferred_coupon_reservation_id ||
    team.spot_registration_surcharge != null || team.spot_team_pass_price != null || team.spot_team_pass_meals_price != null ||
    registrationCutoffReached(config.registration_close_at) || !getRegistrationPlan(plan, config.registration_plans) ||
    !Array.isArray(team.payments) || !Number.isSafeInteger(amountSubunits) || amountSubunits <= 0 ||
    amountSubunits > 2147483647 || price !== amountSubunits / 100) return null;
  const payments = currentRegistrationPayments(team.payments);
  const orders = cashfreeOrdersForPlanChange(team);
  if (payments.length !== orders.length || (!orders.length && team.checkout_started_at) ||
    orders.some(row => Number(row.amount_subunits) !== amountSubunits || String(row.currency).toUpperCase() !== currency)) return null;
  return { plan, amountSubunits, currency, orders };
}

type Checkout = { orderId: string; status: string; amount: number; currency: string };
type CashfreeCheckout = {
  getOrder(id: string): Promise<Checkout | null>;
  hasOnlyClosedAttempts(id: string): Promise<boolean>;
  terminateOrder(id: string): Promise<string>;
};

export async function closeCashfreeOrdersForDesk(
  orders: { order_id: string; amount_subunits: number; currency: string }[],
  gateway: CashfreeCheckout,
) {
  const verify = async (row: typeof orders[number], afterTermination = false) => {
    const order = await gateway.getOrder(row.order_id);
    if (!order || order.orderId !== row.order_id || order.currency !== String(row.currency).toUpperCase() ||
      Math.round(order.amount * 100) !== Number(row.amount_subunits)) {
      throw new DeskCollectionBlocked('Could not verify the Cashfree order. Do not collect yet.');
    }
    if (order.status === 'PAID') throw new DeskCollectionBlocked('Cashfree shows a completed payment. Do not collect again.');
    if (!(afterTermination ? ['TERMINATED', 'EXPIRED'] : ['ACTIVE', 'TERMINATED', 'EXPIRED']).includes(order.status) ||
      !await gateway.hasOnlyClosedAttempts(row.order_id)) {
      throw new DeskCollectionBlocked('Cashfree has not confirmed the checkout is safe to close. Do not collect yet.');
    }
    return order;
  };
  // Check *all* orders for pending/successful attempts before changing any of them.
  const checked = await Promise.all(orders.map(row => verify(row)));
  const results = await Promise.all(checked.map(order => order.status === 'ACTIVE' ? gateway.terminateOrder(order.orderId) : order.status));
  if (results.some(status => status === 'PAID')) throw new DeskCollectionBlocked('Cashfree shows a completed payment. Do not collect again.');
  if (results.some(status => !['TERMINATED', 'EXPIRED'].includes(status))) {
    throw new DeskCollectionBlocked('Cashfree cancellation is not confirmed yet. Do not collect yet; look up the squad again.');
  }
  await Promise.all(orders.map(row => verify(row, true)));
  return orders.map(row => row.order_id);
}
