import type { CreateOrderParams, ProviderOrderResult } from '../../types/index.ts';
import { generateHmacSha256Hex, timingSafeEqual } from '../../utils/crypto.ts';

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
        rawResponse: { simulated: true },
      };
    }

    const payload = {
      amount: params.amountSubunits,
      currency: params.currency || 'INR',
      receipt: `RCPT-${params.teamId.substring(0, 8)}`,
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
      rawResponse: data,
    };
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
