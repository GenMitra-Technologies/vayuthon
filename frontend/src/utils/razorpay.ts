const RAZORPAY_CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: { description?: string; reason?: string };
}

interface RazorpayInstance {
  open: () => void;
  close: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let sdkPromise: Promise<RazorpayConstructor> | null = null;

export function loadRazorpayCheckout(): Promise<RazorpayConstructor> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Razorpay Checkout requires a browser.'));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_CHECKOUT_SRC}"]`);
    const script = existing || document.createElement('script');
    const handleLoad = () => window.Razorpay
      ? resolve(window.Razorpay)
      : reject(new Error('Razorpay Checkout loaded without initializing.'));
    const handleError = () => {
      sdkPromise = null;
      reject(new Error('Unable to load Razorpay secure checkout. Check your connection and try again.'));
    };
    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });
    if (!existing) {
      script.src = RAZORPAY_CHECKOUT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return sdkPromise;
}

export async function openRazorpayCheckout(options: {
  keyId: string;
  orderId: string;
  amountSubunits: number;
  currency: string;
  customer?: { name?: string; email?: string; phone?: string };
}): Promise<RazorpaySuccessResponse | null> {
  const Razorpay = await loadRazorpayCheckout();
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (value: RazorpaySuccessResponse | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const checkout = new Razorpay({
      key: options.keyId,
      order_id: options.orderId,
      amount: options.amountSubunits,
      currency: options.currency,
      name: 'VAYUTHON 2026',
      description: 'Squad registration fee',
      prefill: {
        name: options.customer?.name || '',
        email: options.customer?.email || '',
        contact: options.customer?.phone || '',
      },
      theme: { color: '#ff5500' },
      handler: (response: RazorpaySuccessResponse) => settle(response),
      modal: { ondismiss: () => settle(null) },
    });
    checkout.on('payment.failed', (response) => {
      if (settled) return;
      settled = true;
      checkout.close();
      reject(new Error(response.error?.description || response.error?.reason || 'Razorpay payment failed. Please try again.'));
    });
    checkout.open();
  });
}
