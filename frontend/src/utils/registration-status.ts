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

  const verificationUnavailable: OrderVerificationResult = {
    state: 'error',
    orderId,
    message: 'Payment verification is temporarily unavailable. Please re-check before making another payment.',
  };
  const request = async (url: string, init: RequestInit = {}) => {
    try {
      return await fetchImpl(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    } catch {
      return null;
    }
  };
  const base = apiBase.replace(/\/+$/, '');
  const statusRes = await request(`${base}/api/payments/status/${encodeURIComponent(orderId)}`);
  if (!statusRes || statusRes.status >= 500 || statusRes.status === 429) return verificationUnavailable;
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

  if (!statusRes.ok || statusData?.success !== true) {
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
      message: 'This payment order was refunded. Open your dashboard to see your current squad registration status.',
    };
  }

  if (statusData.status === 'failed' || statusData.status === 'cancelled') {
    return {
      state: 'failed',
      orderId,
      message: 'This payment did not complete. Open your dashboard to review the existing registration.',
    };
  }

  if (!statusData.provider) return verificationUnavailable;
  if (statusData.provider !== 'cashfree') {
    return {
      state: 'pending',
      orderId,
      message: 'Payment confirmation is still pending. Check again in a moment or open your dashboard to review the registration.',
    };
  }

  // Payment is not yet finalized in our DB (e.g. webhook still in flight):
  // ask the backend to verify the order live with Cashfree PG API.
  const verifyRes = await request(`${base}/api/payments/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'cashfree', orderId }),
  });
  if (!verifyRes || verifyRes.status >= 500 || verifyRes.status === 429) return verificationUnavailable;
  const verifyData = (await verifyRes.json().catch(() => null)) as {
    success?: boolean;
    status?: string;
    message?: string;
    error?: string;
  } | null;

  if (!verifyData) return verificationUnavailable;
  if (verifyRes.ok && verifyData.success && verifyData.status === 'confirmed') {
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

