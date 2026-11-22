export type OrderVerificationState =
  | 'checking'
  | 'confirmed'
  | 'pending'
  | 'refunded'
  | 'failed'
  | 'not_found'
  | 'invalid'
  | 'error';

export interface OrderVerificationResult {
  state: OrderVerificationState;
  orderId?: string;
  message: string;
}

const ORDER_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

/**
 * Verifies a payment order reference strictly on the backend before
 * presenting registration confirmation to the user.
 */
export async function verifyOrderStatusOnServer(
  rawOrderId: string,
  apiBase: string,
  fetchImpl: typeof fetch = fetch
): Promise<OrderVerificationResult> {
  const orderId = (rawOrderId || '').trim();
  if (!orderId || !ORDER_ID_PATTERN.test(orderId)) {
    return {
      state: 'invalid',
      message: 'No valid payment order reference was found in this return URL.',
    };
  }

  const base = apiBase.replace(/\/+$/, '');
  const statusRes = await fetchImpl(`${base}/api/payments/status/${encodeURIComponent(orderId)}`, {
    cache: 'no-store',
  });
  const statusData = (await statusRes.json().catch(() => null)) as {
    success?: boolean;
    orderId?: string;
    status?: string;
    provider?: string;
    verified?: boolean;
    error?: string;
  } | null;

  if (statusRes.status === 404) {
    return {
      state: 'not_found',
      orderId,
      message: 'We could not find a registration payment order matching this reference.',
    };
  }

  if (!statusRes.ok || !statusData) {
    return {
      state: 'error',
      orderId,
      message: statusData?.error || 'Unable to reach the verification server right now.',
    };
  }

  if (statusData.verified === true || statusData.status === 'success') {
    return {
      state: 'confirmed',
      orderId: statusData.orderId || orderId,
      message: 'Your payment has been verified and your VAYUTHON 2026 squad registration is confirmed.',
    };
  }

  if (statusData.status === 'refunded') {
    return {
      state: 'refunded',
      orderId: statusData.orderId || orderId,
      message: 'This payment order was refunded, so the squad registration is not active.',
    };
  }

  if (statusData.status === 'failed' || statusData.status === 'cancelled') {
    return {
      state: 'failed',
      orderId,
      message: 'This payment did not complete. Open your dashboard to review the existing registration.',
    };
  }

  if (statusData.provider && statusData.provider !== 'cashfree') {
    return {
      state: 'pending',
      orderId,
      message: 'Payment confirmation is still pending. Check again in a moment or open your dashboard to review the registration.',
    };
  }

  // Payment is not yet finalized in our DB (e.g. webhook still in flight):
  // ask the backend to verify the order live with Cashfree PG API.
  const verifyRes = await fetchImpl(`${base}/api/payments/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ provider: 'cashfree', orderId }),
  });
  const verifyData = (await verifyRes.json().catch(() => null)) as {
    success?: boolean;
    status?: string;
    message?: string;
    error?: string;
  } | null;

  if (verifyRes.ok && verifyData?.success && verifyData.status === 'confirmed') {
    return {
      state: 'confirmed',
      orderId,
      message:
        verifyData.message ||
        'Your payment has been verified with Cashfree and your VAYUTHON 2026 squad registration is confirmed.',
    };
  }

  return {
    state: 'pending',
    orderId,
    message:
      verifyData?.error ||
      'Your payment has not been confirmed yet. If you just completed UPI checkout, wait a few seconds and re-check status.',
  };
}

