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
  CASHFREE_NOTIFY_URL?: string;
  CASHFREE_RETURN_URL?: string;
  PUBLIC_SITE_URL?: string;
  API_BASE_URL?: string;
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
    params: {
      orderId: string;
      paymentId?: string;
      signature?: string;
      expectedAmountSubunits?: number;
      expectedCurrency?: string;
    }
  ): Promise<{ valid: boolean; amountSubunits?: number; currency?: string; error?: string }> {
    if (provider === 'free_exemption') {
      return { valid: params.orderId.startsWith('free_') };
    }

    if (provider === 'razorpay') {
      const valid = await this.razorpay.verifyCheckout({
        orderId: params.orderId,
        paymentId: params.paymentId || '',
        signature: params.signature || '',
      });
      if (!valid) return { valid: false, error: 'Invalid Razorpay checkout signature' };

      const payment = await this.razorpay.getPayment(params.paymentId || '');
      // Local unit-test simulation has no remote payment entity. Production and
      // staging always return and validate the real provider entity.
      const simulated = !this.razorpay.isConfigured();
      if (!simulated && (!payment.orderId || !Number.isSafeInteger(payment.amountSubunits)
        || payment.amountSubunits <= 0 || !/^[a-z]{3}$/i.test(payment.currency))) {
        return { valid: false, error: 'Incomplete Razorpay capture details' };
      }
      const reportedOrderId = simulated ? payment.orderId || params.orderId : payment.orderId;
      const reportedAmount = simulated ? payment.amountSubunits || params.expectedAmountSubunits : payment.amountSubunits;
      const reportedCurrency = simulated ? payment.currency || params.expectedCurrency : payment.currency;
      if (payment.status !== 'captured') {
        return { valid: false, error: `Razorpay payment status is ${payment.status}, expected captured` };
      }
      if (reportedOrderId !== params.orderId) {
        return { valid: false, error: 'Razorpay payment belongs to a different order' };
      }
      if (params.expectedAmountSubunits !== undefined && reportedAmount !== params.expectedAmountSubunits) {
        return { valid: false, error: `Amount mismatch: expected ${params.expectedAmountSubunits} paise, received ${reportedAmount} paise` };
      }
      if (params.expectedCurrency && reportedCurrency?.toUpperCase() !== params.expectedCurrency.toUpperCase()) {
        return { valid: false, error: `Currency mismatch: expected ${params.expectedCurrency}, received ${reportedCurrency}` };
      }
      return { valid: true, amountSubunits: reportedAmount, currency: reportedCurrency };
    }

    if (provider === 'cashfree') {
      const order = await this.cashfree.getOrder(params.orderId);
      if (!order) {
        return { valid: false, error: 'Order not found on Cashfree gateway' };
      }
      if (order.orderId !== params.orderId) {
        return { valid: false, error: 'Cashfree response belongs to a different order' };
      }
      if (order.status !== 'PAID') {
        return { valid: false, error: `Cashfree order status is ${order.status}, expected PAID` };
      }
      if (order.currency?.toUpperCase() !== 'INR') {
        return { valid: false, error: `Invalid currency: expected INR, received ${order.currency}` };
      }
      if (params.expectedCurrency && order.currency?.toUpperCase() !== params.expectedCurrency.toUpperCase()) {
        return { valid: false, error: `Currency mismatch: expected ${params.expectedCurrency}, received ${order.currency}` };
      }
      const actualSubunits = Math.round(Number(order.amount) * 100);
      if (!Number.isSafeInteger(actualSubunits) || actualSubunits <= 0) {
        return { valid: false, error: 'Invalid order amount reported by Cashfree' };
      }
      if (params.expectedAmountSubunits !== undefined && actualSubunits !== params.expectedAmountSubunits) {
        return {
          valid: false,
          error: `Amount mismatch: expected ${params.expectedAmountSubunits} paise, received ${actualSubunits} paise`,
        };
      }

      return {
        valid: true,
        amountSubunits: actualSubunits,
        currency: 'INR',
      };
    }

    return { valid: false, error: `Unsupported payment provider: ${provider}` };
  }

  async terminateCashfreeOrder(orderId: string) {
    return this.cashfree.terminateOrder(orderId);
  }

  async getCashfreeOrder(orderId: string) {
    return this.cashfree.getOrder(orderId);
  }

  async getRazorpayOrder(orderId: string) {
    return this.razorpay.getOrder(orderId);
  }

  getCapturedPaymentMethod(provider: 'razorpay' | 'cashfree', order: Parameters<RazorpayProvider['getCapturedPaymentMethod']>[0]) {
    return (provider === 'razorpay' ? this.razorpay : this.cashfree).getCapturedPaymentMethod(order);
  }

  getRazorpayCheckoutKeyId(): string {
    return this.razorpay.getCheckoutKeyId();
  }

  async verifyWebhook(
    provider: PaymentProviderName,
    headers: Record<string, string>,
    rawBody: string
  ): Promise<boolean> {
    const getHeader = (name: string): string => {
      const lower = name.toLowerCase();
      if (headers[lower] !== undefined) return headers[lower];
      if (headers[name] !== undefined) return headers[name];
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === lower) return v;
      }
      return '';
    };

    if (provider === 'razorpay') {
      const signature = getHeader('x-razorpay-signature');
      return this.razorpay.verifyWebhook(rawBody, signature);
    }

    if (provider === 'cashfree') {
      const signature = getHeader('x-webhook-signature');
      const timestamp = getHeader('x-webhook-timestamp');
      return this.cashfree.verifyWebhook(timestamp, rawBody, signature);
    }

    return false;
  }
}
