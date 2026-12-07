import type { CreateOrderParams, ProviderOrderResult } from '../../types/index.ts';
import { generateHmacSha256Hex, timingSafeEqual } from '../../utils/crypto.ts';

interface RazorpayPaymentDetails {
  id?: string;
  status?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  method?: string;
  card?: { type?: string };
}

const paymentMethodLabels: ReadonlyMap<string, string> = new Map([
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['netbanking', 'Net banking'],
  ['wallet', 'Wallet'],
  ['emi', 'EMI'],
  ['paylater', 'Pay later'],
  ['bank_transfer', 'Bank transfer'],
  ['cardless_emi', 'Cardless EMI'],
]);

export class RazorpayProvider {
  readonly name = 'razorpay' as const;
  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;
  private baseUrl = 'https://api.razorpay.com/v1';

  private environment: string;
  private isStagingOrProd: boolean;
  private isSimulatedMode: boolean;

  constructor(env: {
    RAZORPAY_KEY_ID?: string;
    RAZORPAY_KEY_SECRET?: string;
    RAZORPAY_WEBHOOK_SECRET?: string;
    ENVIRONMENT?: string;
    ALLOW_SIMULATED_PAYMENTS?: string;
  }) {
    this.keyId = env.RAZORPAY_KEY_ID || '';
    this.keySecret = env.RAZORPAY_KEY_SECRET || '';
    this.webhookSecret = env.RAZORPAY_WEBHOOK_SECRET || '';
    this.environment = (env.ENVIRONMENT || 'development').toLowerCase();
    this.isStagingOrProd = this.environment === 'production' || this.environment === 'staging';

    // Simulation is strictly prohibited in staging and production under ALL circumstances
    if (this.isStagingOrProd) {
      this.isSimulatedMode = false;
    } else {
      this.isSimulatedMode =
        this.environment === 'test' ||
        env.ALLOW_SIMULATED_PAYMENTS === 'true' ||
        this.keyId.startsWith('rzp_test_');
    }
  }

  isConfigured(): boolean {
    if (this.isStagingOrProd) {
      return Boolean(this.keyId && this.keySecret);
    }
    return Boolean(this.keyId && this.keySecret && !this.isSimulatedMode);
  }

  private getAuthHeader(): string {
    return `Basic ${btoa(`${this.keyId}:${this.keySecret}`)}`;
  }

  async createOrder(params: CreateOrderParams): Promise<ProviderOrderResult> {
    if (this.isStagingOrProd) {
      if (!this.keyId || !this.keySecret) {
        throw new Error(`Razorpay gateway unconfigured in ${this.environment} environment. Simulation mode is strictly prohibited.`);
      }
    }

    if (!this.isConfigured()) {
      if (this.isStagingOrProd) {
        throw new Error(`Simulated payment orders are strictly prohibited in ${this.environment} environment.`);
      }
      // Mock order for local dev testing
      const mockOrderId = `order_sim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      return {
        provider: this.name,
        orderId: mockOrderId,
        amountSubunits: params.amountSubunits,
        currency: params.currency,
        checkoutKeyId: this.keyId || 'rzp_test_local',
        rawResponse: { simulated: true },
      };
    }

    const payload = {
      amount: params.amountSubunits,
      currency: params.currency || 'INR',
      // A captain may intentionally change gateways and later return to
      // Razorpay. Each provider order needs its own unique receipt.
      receipt: `RCPT-${params.teamId.substring(0, 8)}-${Date.now().toString(36)}`,
      notes: {
        team_id: params.teamId,
        team_name: params.teamName,
        edition_slug: params.editionSlug,
        customer_email: params.customer.email,
      },
    };

    const res = await fetch(`${this.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Razorpay order creation failed (${res.status}): ${errText}`);
    }

    const data = await res.json() as { id: string; amount: number; currency: string };
    return {
      provider: this.name,
      orderId: data.id,
      amountSubunits: data.amount,
      currency: data.currency,
      checkoutKeyId: this.keyId,
      rawResponse: data,
    };
  }

  getCheckoutKeyId(): string {
    return this.keyId;
  }

  async getOrder(orderId: string): Promise<{
    orderId?: string;
    reportedCurrency?: string;
    status: 'created' | 'attempted' | 'paid' | string;
    amountSubunits: number;
    amountPaidSubunits: number;
    currency: string;
  }> {
    if (!this.isConfigured()) {
      if (this.isStagingOrProd) throw new Error(`Razorpay gateway unconfigured in ${this.environment} environment.`);
      return { status: 'created', amountSubunits: 0, amountPaidSubunits: 0, currency: 'INR' };
    }

    const res = await fetch(`${this.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: this.getAuthHeader() },
    });
    if (!res.ok) throw new Error(`Razorpay order lookup failed (${res.status})`);
    const data = await res.json() as { id?: string; status?: string; amount?: number; amount_paid?: number; currency?: string };
    return {
      orderId: data.id,
      reportedCurrency: data.currency,
      status: data.status || 'unknown',
      amountSubunits: Number(data.amount || 0),
      amountPaidSubunits: Number(data.amount_paid || 0),
      currency: data.currency || 'INR',
    };
  }

  async getPayment(paymentId: string): Promise<{
    status: string;
    orderId: string;
    amountSubunits: number;
    currency: string;
  }> {
    if (!this.isConfigured()) {
      if (this.isStagingOrProd) throw new Error(`Razorpay gateway unconfigured in ${this.environment} environment.`);
      return { status: 'captured', orderId: '', amountSubunits: 0, currency: 'INR' };
    }

    const res = await fetch(`${this.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: this.getAuthHeader() },
    });
    if (!res.ok) throw new Error(`Razorpay payment lookup failed (${res.status})`);
    const data = await res.json() as { status?: string; order_id?: string; amount?: number; currency?: string };
    return {
      status: data.status || 'unknown',
      orderId: data.order_id || '',
      amountSubunits: Number(data.amount || 0),
      currency: data.currency || '',
    };
  }

  async getCapturedPaymentMethod(order: {
    orderId: string;
    paymentId?: string | null;
    amountSubunits: number;
    currency: string;
  }): Promise<string | undefined> {
    if (!this.isConfigured() || !/^order_[a-zA-Z0-9]+$/.test(order.orderId)) return;

    const request = {
      headers: { Authorization: this.getAuthHeader() },
      signal: AbortSignal.timeout(3500),
    };
    const matchesOrder = (payment: RazorpayPaymentDetails) =>
      payment.status === 'captured' && payment.order_id === order.orderId
      && payment.amount === order.amountSubunits && payment.currency === order.currency.toUpperCase();

    let paymentId = order.paymentId;
    if (!paymentId || !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) {
      const response = await fetch(`${this.baseUrl}/orders/${order.orderId}/payments`, request);
      if (!response.ok) return;
      const orderPayments = await response.json() as { items?: RazorpayPaymentDetails[] };
      const captured = orderPayments.items?.filter(matchesOrder);
      if (captured?.length !== 1) return;
      if (captured[0].method !== 'card' && captured[0].method) {
        return paymentMethodLabels.get(captured[0].method);
      }
      paymentId = captured[0].id;
      if (!paymentId || !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) return;
    }

    const response = await fetch(`${this.baseUrl}/payments/${paymentId}?expand%5B%5D=card`, request);
    if (!response.ok) return;
    const payment = await response.json() as RazorpayPaymentDetails;
    if (payment.id !== paymentId || !matchesOrder(payment) || !payment.method) return;
    if (payment.method === 'card') {
      if (payment.card?.type === 'debit') return 'Debit card';
      if (payment.card?.type === 'credit') return 'Credit card';
      if (payment.card?.type === 'prepaid') return 'Prepaid card';
    }
    return paymentMethodLabels.get(payment.method);
  }

  async verifyCheckout(params: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): Promise<boolean> {
    if (this.isStagingOrProd) {
      if (params.orderId.includes('sim') || params.orderId.startsWith('order_sim_')) {
        return false;
      }
      if (!this.keySecret) {
        return false;
      }
    }

    if (!this.keySecret) {
      return params.orderId.startsWith('order_sim_');
    }

    const payload = `${params.orderId}|${params.paymentId}`;
    const expectedSignature = await generateHmacSha256Hex(this.keySecret, payload);
    return timingSafeEqual(expectedSignature.toLowerCase(), params.signature.toLowerCase());
  }

  async verifyWebhook(rawBody: string, signature: string): Promise<boolean> {
    if (!this.webhookSecret) return false;
    const expectedSignature = await generateHmacSha256Hex(this.webhookSecret, rawBody);
    return timingSafeEqual(expectedSignature.toLowerCase(), signature.toLowerCase());
  }
}
