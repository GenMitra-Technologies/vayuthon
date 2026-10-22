export type CashfreeCheckoutResult = {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: unknown;
};

type CashfreeCheckout = {
  checkout: (options: { paymentSessionId: string; redirectTarget: '_modal' }) => Promise<CashfreeCheckoutResult>;
};

type CashfreeFactory = (options: { mode: 'sandbox' | 'production' }) => CashfreeCheckout;

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

export function loadCashfreeCheckout(): Promise<CashfreeFactory> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Cashfree checkout is only available in a browser.'));

  const existing = (window as Window & { Cashfree?: CashfreeFactory }).Cashfree;
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const script = document.querySelector<HTMLScriptElement>('script[data-cashfree-checkout]') || document.createElement('script');
    const finish = () => {
      const factory = (window as Window & { Cashfree?: CashfreeFactory }).Cashfree;
      if (factory) resolve(factory);
      else reject(new Error('Cashfree checkout did not load. Please disable blocking extensions and try again.'));
    };

    if (script.dataset.cashfreeCheckout) {
      script.addEventListener('load', finish, { once: true });
      script.addEventListener('error', () => reject(new Error('Cashfree checkout could not be loaded.')), { once: true });
      return;
    }

    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.dataset.cashfreeCheckout = 'true';
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', () => reject(new Error('Cashfree checkout could not be loaded.')), { once: true });
    document.head.appendChild(script);
  });
}

export function getCashfreeMode(): 'sandbox' | 'production' {
  return import.meta.env.PUBLIC_CASHFREE_MODE === 'production' ? 'production' : 'sandbox';
}
