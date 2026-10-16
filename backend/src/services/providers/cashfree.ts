import type { CreateOrderParams, ProviderOrderResult } from '../../types/index.ts';
import { timingSafeEqual } from '../../utils/crypto.ts';

export class CashfreeProvider {
  readonly name = 'cashfree' as const;
  private appId: string;
  private secretKey: string;
  private apiVersion: string;
  private baseUrl: string;

  private environment: string;
  private isStagingOrProd: boolean;
  private isSimulatedMode: boolean;

  constructor(env: {
    CASHFREE_APP_ID?: string;
    CASHFREE_SECRET_KEY?: string;
    CASHFREE_API_VERSION?: string;
    ENVIRONMENT?: string;
    ALLOW_SIMULATED_PAYMENTS?: string;
  }) {
    this.appId = env.CASHFREE_APP_ID || '';
    this.secretKey = env.CASHFREE_SECRET_KEY || '';
    this.apiVersion = env.CASHFREE_API_VERSION || '2023-08-01';
    this.environment = (env.ENVIRONMENT || 'development').toLowerCase();
    this.isStagingOrProd = this.environment === 'production' || this.environment === 'staging';

    // Simulation is strictly prohibited in staging and production under ALL circumstances
    if (this.isStagingOrProd) {
      this.isSimulatedMode = false;
    } else {
      this.isSimulatedMode =
        this.environment === 'test' ||
        env.ALLOW_SIMULATED_PAYMENTS === 'true' ||
        this.appId.startsWith('TEST_');
    }

    const isProd = this.environment === 'production';
    this.baseUrl = isProd ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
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
      const mockOrderId = `cf_sim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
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
      customer_details: {
        customer_id: `CUST_${params.teamId.replace(/-/g, '').substring(0, 16)}`,
        customer_name: params.customer.name,
        customer_email: params.customer.email,
        customer_phone: params.customer.phone,
      },
      order_meta: {
        return_url: `https://vayuthon.genmitra.com/registration/status?order_id={order_id}`,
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

  async getOrder(orderId: string): Promise<{
    orderId: string;
    status: string;
    amount: number;
    currency: string;
    cfOrderId?: string;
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
      if (orderId.includes('sim') || orderId.startsWith('order_cf_') || orderId.startsWith('cf_')) {
        return {
          orderId,
          status: 'PAID',
          amount: 0,
          currency: 'INR',
          cfOrderId: `sim_cf_${orderId}`,
        };
      }
      return null;
    }

    const res = await fetch(`${this.baseUrl}/orders/${orderId}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });

    if (!res.ok) {
      if (res.status === 404) return null;
      const errText = await res.text();
      throw new Error(`Cashfree order fetch failed (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      order_id: string;
      order_status: string;
      order_amount: number;
      order_currency: string;
      cf_order_id?: string;
    };

    return {
      orderId: data.order_id,
      status: data.order_status,
      amount: data.order_amount,
      currency: data.order_currency,
      cfOrderId: data.cf_order_id,
    };
  }

  async verifyWebhook(timestamp: string, rawBody: string, signature: string): Promise<boolean> {
    if (!this.secretKey || !signature || !timestamp) return false;

    // Strict timestamp check: reject missing, non-numeric, zero, negative or skewed timestamps
    const tsNum = parseInt(timestamp, 10);
    if (isNaN(tsNum) || tsNum <= 0) {
      return false;
    }

    // Strict clock skew: permit at most 300 seconds (5 minutes) in either direction (past or future)
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - tsNum) > 300) {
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
