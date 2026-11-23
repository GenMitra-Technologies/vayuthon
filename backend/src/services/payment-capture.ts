import type { SupabaseClient } from '@supabase/supabase-js';

export interface PaymentCapture {
  orderId: string;
  paymentId?: string;
  signature?: string;
  capturedAmountSubunits?: number;
  capturedCurrency?: string;
}

export interface PaymentConfirmation {
  success: boolean;
  duplicate: boolean;
  teamId: string;
  plan?: 'team_pass_meals';
}

export class PaymentCaptureRejected extends Error {}

export async function confirmGatewayPayment(client: SupabaseClient, capture: PaymentCapture) {
  if (capture.capturedAmountSubunits !== undefined &&
      (!Number.isSafeInteger(capture.capturedAmountSubunits) || capture.capturedAmountSubunits < 0)) {
    throw new PaymentCaptureRejected('Invalid captured amount.');
  }
  if (capture.capturedCurrency !== undefined && typeof capture.capturedCurrency !== 'string') {
    throw new PaymentCaptureRejected('Invalid captured currency.');
  }
  const { data, error } = await client.rpc('confirm_gateway_payment', {
    p_order_id: capture.orderId,
    p_payment_id: capture.paymentId ?? null,
    p_signature: capture.signature ?? null,
    p_amount_subunits: capture.capturedAmountSubunits ?? null,
    p_currency: capture.capturedCurrency ?? null,
  });
  if (error?.code === 'P2201') throw new PaymentCaptureRejected(error.message);
  if (error) throw new Error(error.message);
  return data as PaymentConfirmation;
}

export async function confirmOnSitePayment(
  client: SupabaseClient,
  orderId: string,
  confirmedBy: string,
  method: 'cash' | 'upi',
  reference?: string,
) {
  const { data, error } = await client.rpc('confirm_on_site_payment', {
    p_order_id: orderId,
    p_confirmed_by: confirmedBy,
    p_method: method,
    p_reference: reference ?? null,
  });
  if (error) throw new Error(error.message);
  return data as PaymentConfirmation;
}
