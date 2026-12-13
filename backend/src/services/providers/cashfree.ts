import type { CreateOrderParams, ProviderOrderResult } from '../../types/index.ts';
import { timingSafeEqual } from '../../utils/crypto.ts';

export interface CashfreeProviderEnv {
  CASHFREE_APP_ID?: string;
  CASHFREE_SECRET_KEY?: string;
  CASHFREE_API_VERSION?: string;
  CASHFREE_NOTIFY_URL?: string;
  CASHFREE_RETURN_URL?: string;
  PUBLIC_SITE_URL?: string;
  API_BASE_URL?: string;
  ENVIRONMENT?: string;
  ALLOW_SIMULATED_PAYMENTS?: string;
}

const paymentMethodLabels: ReadonlyMap<string, string> = new Map([
  ['upi', 'UPI'],
  ['credit_card', 'Credit card'],
  ['debit_card', 'Debit card'],
  ['prepaid_card', 'Prepaid card'],
  ['card', 'Card'],
  ['net_banking', 'Net banking'],
  ['netbanking', 'Net banking'],
  ['wallet', 'Wallet'],
  ['emi', 'EMI'],
  ['pay_later', 'Pay later'],
  ['bank_transfer', 'Bank transfer'],
]);

export class CashfreeProvider {
  readonly name = 'cashfree' as const;
  private appId: string;
  private secretKey: string;
  private apiVersion: string;
  private baseUrl: string;
  private notifyUrl: string;
  private returnUrl: string;

  private environment: string;
  private isStagingOrProd: boolean;
  private isSimulatedMode: boolean;

  constructor(env: CashfreeProviderEnv) {
    this.appId = env.CASHFREE_APP_ID || '';
    this.secretKey = env.CASHFREE_SECRET_KEY || '';
    this.apiVersion = env.CASHFREE_API_VERSION || '2023-08-01';
    this.environment = (env.ENVIRONMENT || 'development').toLowerCase();
    this.isStagingOrProd = this.environment === 'production' || this.environment === 'staging';

    if (env.CASHFREE_NOTIFY_URL) {
      this.notifyUrl = env.CASHFREE_NOTIFY_URL;
    } else if (env.API_BASE_URL) {
      this.notifyUrl = `${env.API_BASE_URL.replace(/\/+$/, '')}/api/payments/webhook/cashfree`;
    } else {
      this.notifyUrl = '';
    }

    if (env.CASHFREE_RETURN_URL) {
      this.returnUrl = env.CASHFREE_RETURN_URL;
    } else if (env.PUBLIC_SITE_URL) {
      const siteUrl = env.PUBLIC_SITE_URL.replace(/\/+$/, '');
      this.returnUrl = `${siteUrl}/registration/status?order_id={order_id}`;
    } else {
      this.returnUrl = '';
    }

    // Simulation is strictly prohibited in staging and production under ALL circumstances
    if (this.isStagingOrProd) {
      this.isSimulatedMode = false;
    } else {
      this.isSimulatedMode =
        this.environment === 'test' ||
        env.ALLOW_SIMULATED_PAYMENTS === 'true';
    }

    const isProd = this.environment === 'production';
    this.baseUrl = isProd ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
  }

  getNotifyUrl(): string {
    return this.notifyUrl;
  }

  getReturnUrl(): string {
    return this.returnUrl;
  }

  isConfigured(): boolean {
    if (this.isStagingOrProd) {
      return Boolean(this.appId && this.secretKey);
    }
    return Boolean(this.appId && this.secretKey && !this.isSimulatedMode);
  }

  private getHeaders(): Record<string, string> {
    return {
      'x-client-id': this.appId,
      'x-client-secret': this.secretKey,
      'x-api-version': this.apiVersion,
      'Content-Type': 'application/json',
    };
  }

  async createOrder(params: CreateOrderParams): Promise<ProviderOrderResult> {
    if (this.isStagingOrProd) {
      if (!this.appId || !this.secretKey) {
        throw new Error(`Cashfree gateway unconfigured in ${this.environment} environment. Simulation mode is strictly prohibited.`);
      }
    }

    if (!this.isConfigured()) {
      if (this.isStagingOrProd) {
        throw new Error(`Simulated payment orders are strictly prohibited in ${this.environment} environment.`);
      }
      const mockOrderId = `cf_sim_${params.amount}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      return {
        provider: this.name,
        orderId: mockOrderId,
        amountSubunits: params.amountSubunits,
        currency: params.currency,
        paymentSessionId: `session_sim_${mockOrderId}`,
        rawResponse: { simulated: true },
      };
    }

    const payload = {
      order_id: `CF_${params.teamId.replace(/-/g, '').substring(0, 16)}_${Date.now()}`,
      order_amount: params.amount,
      order_currency: params.currency || 'INR',
      ...(params.orderExpiresAt ? { order_expiry_time: new Date(params.orderExpiresAt).toISOString() } : {}),
      customer_details: {
        customer_id: `CUST_${params.teamId.replace(/-/g, '').substring(0, 16)}`,
        customer_name: params.customer.name,
        customer_email: params.customer.email,
        customer_phone: params.customer.phone,
      },
      order_meta: {
        ...(this.returnUrl ? { return_url: this.returnUrl } : {}),
        ...(this.notifyUrl ? { notify_url: this.notifyUrl } : {}),
        payment_methods: 'upi',
      },
      order_note: `VAYUTHON 2026 Registration for ${params.teamName}`,
    };

    const res = await fetch(`${this.baseUrl}/orders`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Cashfree order creation failed (${res.status}): ${errText}`);
    }

    const data = await res.json() as { order_id: string; order_amount: number; order_currency: string; payment_session_id?: string };
    return {
      provider: this.name,
      orderId: data.order_id,
      amountSubunits: Math.round(data.order_amount * 100),
      currency: data.order_currency,
      paymentSessionId: data.payment_session_id,
      rawResponse: data,
    };
  }

  async getCapturedPaymentMethod(order: {
    orderId: string;
    paymentId?: string | null;
    amountSubunits: number;
    currency: string;
  }): Promise<string | undefined> {
    if (!this.isConfigured()) return;
    const response = await fetch(`${this.baseUrl}/orders/${encodeURIComponent(order.orderId)}/payments`, {
      headers: this.getHeaders(),
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return;
    const payments = await response.json() as Array<{
      cf_payment_id?: string | number;
      order_id?: string;
      payment_status?: string;
      is_captured?: boolean;
      order_amount?: number;
      order_currency?: string;
      payment_amount?: number;
      payment_currency?: string;
      payment_group?: string;
    }>;
    if (!Array.isArray(payments)) return;

    const paymentId = order.paymentId;
    const hasGatewayPaymentId = Boolean(paymentId && /^\d+$/.test(paymentId));
    const captured = payments.filter((payment) =>
      payment.order_id === order.orderId
      && payment.payment_status === 'SUCCESS' && payment.is_captured !== false
      && Math.round(Number(payment.order_amount ?? payment.payment_amount) * 100) === order.amountSubunits
      && (payment.order_currency ?? payment.payment_currency) === order.currency.toUpperCase()
      && (!hasGatewayPaymentId || String(payment.cf_payment_id) === paymentId),
    );
    if (captured.length !== 1 || !captured[0].payment_group) return;
    return paymentMethodLabels.get(captured[0].payment_group);
  }

  async getOrder(orderId: string): Promise<{
    orderId: string;
    status: string;
    amount: number;
    currency: string;
    cfOrderId?: string;
    paymentSessionId?: string;
    paymentMethods?: string | null;
  } | null> {
    if (this.isStagingOrProd) {
      if (orderId.includes('sim') || orderId.startsWith('cf_sim_') || orderId.startsWith('order_sim_')) {
        throw new Error(`Simulated order verification is strictly prohibited in ${this.environment} environment.`);
      }
      if (!this.appId || !this.secretKey) {
        throw new Error(`Cashfree credentials missing in ${this.environment} environment.`);
      }
    }

    if (!this.isConfigured()) {
      if (this.isStagingOrProd) {
        throw new Error(`Simulated order lookup is strictly prohibited in ${this.environment} environment.`);
      }
      // Offline / simulation test mode:
      if (orderId.includes('underpaid')) {
        return {
          orderId,
          status: 'PAID',
          amount: 500,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      if (orderId.includes('overpaid')) {
        return {
          orderId,
          status: 'PAID',
          amount: 1500,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      if (orderId.includes('wrong_currency')) {
        return {
          orderId,
          status: 'PAID',
          amount: 499,
          currency: 'USD',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      if (orderId.includes('unpaid')) {
        return {
          orderId,
          status: 'ACTIVE',
          amount: 499,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      // Orders generated by createOrder in local simulation must remain unpaid.
      // Only the explicit legacy order fixtures below simulate captured orders.
      if (/^cf_sim_\d+_/.test(orderId)) {
        const amountMatch = orderId.match(/^cf_sim_(\d+)_/);
        const amount = amountMatch ? Number(amountMatch[1]) : 0;
        return {
          orderId,
          status: 'ACTIVE',
          amount,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      if (orderId.includes('sim') || orderId.startsWith('order_cf_') || orderId.startsWith('cf_')) {
        const amountMatch = orderId.match(/cf_sim_(\d+)_/);
        const amount = amountMatch ? Number(amountMatch[1]) : 499;
        return {
          orderId,
          status: 'PAID',
          amount,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
          paymentSessionId: `session_sim_${orderId}`,
          paymentMethods: 'upi',
        };
      }
      return null;
    }

    const res = await fetch(`${this.baseUrl}/orders/${orderId}`, {
      method: 'GET',
      headers: this.getHeaders(),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      if (res.status === 404) return null;
      const errText = await res.text();
      throw new Error(`Cashfree order fetch failed (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      order_id?: string;
      order_status?: string;
      order_amount?: number;
      order_currency?: string;
      cf_order_id?: string;
      payment_session_id?: string;
      order_meta?: {
        payment_methods?: string | null;
      };
    };

    if (!data || !data.order_id) {
      return null;
    }

    return {
      orderId: String(data.order_id),
      status: String(data.order_status || '').toUpperCase(),
      amount: Number(data.order_amount) || 0,
      currency: String(data.order_currency || '').toUpperCase(),
      cfOrderId: data.cf_order_id ? String(data.cf_order_id) : undefined,
      paymentSessionId: data.payment_session_id ? String(data.payment_session_id) : undefined,
      paymentMethods: data.order_meta?.payment_methods ? String(data.order_meta.payment_methods).toLowerCase() : null,
    };
  }

  async hasOnlyClosedAttempts(orderId: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    const response = await fetch(`${this.baseUrl}/orders/${encodeURIComponent(orderId)}/payments`, {
      headers: this.getHeaders(), signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error('Cashfree attempts could not be checked.');
    const attempts = await response.json();
    if (!Array.isArray(attempts)) throw new Error('Cashfree returned an unexpected list of attempts.');
    return attempts.every(attempt => attempt?.order_id === orderId &&
      ['FAILED', 'USER_DROPPED', 'CANCELLED', 'VOID'].includes(attempt.payment_status));
  }

  async terminateOrder(orderId: string): Promise<string> {
    if (!this.isConfigured() || !/^[A-Za-z0-9_-]{8,64}$/.test(orderId) || orderId.startsWith('cf_sim_')) {
      throw new Error('Cashfree checkout termination is unavailable.');
    }
    // This endpoint uses the documented termination API version. Keep the
    // configured version unchanged for creating and reading existing orders.
    const response = await fetch(`${this.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: { ...this.getHeaders(), 'x-api-version': '2026-01-01' },
      body: JSON.stringify({ order_status: 'TERMINATED' }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Cashfree did not confirm the cancellation request.');
    const order = await response.json() as { order_id?: string; order_status?: string };
    if (order.order_id !== orderId || typeof order.order_status !== 'string') {
      throw new Error('Cashfree returned an unexpected order.');
    }
    return order.order_status.toUpperCase();
  }

  async verifyWebhook(timestamp: string, rawBody: string, signature: string): Promise<boolean> {
    if (!this.secretKey || !signature || !timestamp) return false;

    // Strict timestamp check: reject missing, non-numeric, zero, negative or skewed timestamps
    const tsNum = parseInt(timestamp, 10);
    if (isNaN(tsNum) || tsNum <= 0) {
      return false;
    }

    // Cashfree timestamps can be milliseconds (13 digits) or seconds (10 digits).
    // SECURITY FIX: Reduced from 300s (5 min) to 90s (1.5 min) to prevent replay attacks
    const tsSec = tsNum > 1e11 ? Math.floor(tsNum / 1000) : tsNum;
    const nowSec = Math.floor(Date.now() / 1000);
    const skewSeconds = Math.abs(nowSec - tsSec);

    if (skewSeconds > 90) {
      console.warn(`Cashfree webhook timestamp skew exceeded: ${skewSeconds}s (max 90s)`);
      return false;
    }

    // Cashfree computes HMAC-SHA256 over (timestamp + rawBody) with secretKey, Base64 encoded
    const enc = new TextEncoder();
    const dataToSign = `${timestamp}${rawBody}`;
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(this.secretKey),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const sigBuffer = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(dataToSign));
    const base64Sig = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
    return timingSafeEqual(base64Sig, signature);
  }
}
