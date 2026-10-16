import type { CreateOrderParams, PaymentProviderName, ProviderOrderResult } from '../types/index.ts';
import { RazorpayProvider } from './providers/razorpay.ts';
import { CashfreeProvider } from './providers/cashfree.ts';

export interface PaymentServiceEnv {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  CASHFREE_APP_ID?: string;
  CASHFREE_SECRET_KEY?: string;
  CASHFREE_API_VERSION?: string;
  ENVIRONMENT?: string;
  ALLOW_SIMULATED_PAYMENTS?: string;
}

export class PaymentService {
  private razorpay: RazorpayProvider;
  private cashfree: CashfreeProvider;

  constructor(env: PaymentServiceEnv) {
    this.razorpay = new RazorpayProvider(env);
    this.cashfree = new CashfreeProvider(env);
  }

  async createOrder(
    provider: PaymentProviderName,
    params: CreateOrderParams
  ): Promise<ProviderOrderResult> {
    if (params.amount <= 0) {
      return {
        provider: 'free_exemption',
        orderId: `free_${params.teamId.substring(0, 8)}_${Date.now()}`,
        amountSubunits: 0,
        currency: params.currency || 'INR',
        rawResponse: { exempted: true },
      };
    }

    if (provider === 'free_exemption') {
      throw new Error('Free exemption is only permitted when registration fee is zero.');
    }

    if (provider === 'razorpay') {
      return this.razorpay.createOrder(params);
    }

    if (provider === 'cashfree') {
      return this.cashfree.createOrder(params);
    }

    throw new Error(`Unsupported payment provider: ${provider}`);
  }

  async verifyCheckout(
    provider: PaymentProviderName,
    params: { orderId: string; paymentId?: string; signature?: string }
  ): Promise<{ valid: boolean; amountSubunits?: number; currency?: string }> {
    if (provider === 'free_exemption') {
      return { valid: params.orderId.startsWith('free_') };
    }

    if (provider === 'razorpay') {
      const valid = await this.razorpay.verifyCheckout({
        orderId: params.orderId,
        paymentId: params.paymentId || '',
        signature: params.signature || '',
      });
      return { valid };
    }

    if (provider === 'cashfree') {
      const order = await this.cashfree.getOrder(params.orderId);
      if (order && order.status === 'PAID') {
        return {
          valid: true,
          amountSubunits: order.amount > 0 ? Math.round(order.amount * 100) : undefined,
          currency: order.currency,
        };
      }
      return { valid: false };
    }

    return { valid: false };
  }

  async verifyWebhook(
    provider: PaymentProviderName,
    headers: Record<string, string>,
    rawBody: string
  ): Promise<boolean> {
    if (provider === 'razorpay') {
      const signature = headers['x-razorpay-signature'] || '';
      return this.razorpay.verifyWebhook(rawBody, signature);
    }

    if (provider === 'cashfree') {
      const signature = headers['x-webhook-signature'] || '';
      const timestamp = headers['x-webhook-timestamp'] || '';
      return this.cashfree.verifyWebhook(timestamp, rawBody, signature);
    }

    return false;
  }
}
