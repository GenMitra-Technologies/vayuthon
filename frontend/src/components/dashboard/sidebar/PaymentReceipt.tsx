import { createPortal } from 'react-dom';
import { getRegistrationPlan } from '../../../../../shared/registration-plans';
import { formatEventTime } from '../submission-window';
import './payment-receipt.css';

export interface PaymentReceiptData {
  receiptNumber: string;
  issuedAt: string;
  publicId?: string;
  teamName: string;
  captainName?: string;
  captainEmail?: string;
  payment: {
    amount: number;
    currency: string;
    orderId?: string;
    transactionRef: string;
    provider?: string;
    collectionMethod?: 'cash' | 'upi';
    plan?: string;
    upgrade?: boolean;
    originalPrice?: number | string | null;
    couponDiscount?: number | string;
    paidAt?: string | null;
  };
  issuer: {
    organization: string;
    llpin?: string;
    event?: string;
    supportEmail?: string;
    supportPhone?: string;
  };
}

function ReceiptDocument({ receipt }: { receipt: PaymentReceiptData }) {
  const { payment, issuer } = receipt;
  const formatAmount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: payment.currency });
  const total = formatAmount.format(payment.amount);
  const original = Number(payment.originalPrice);
  const discount = Number(payment.couponDiscount);
  const showDiscount = discount > 0 && Math.round((original - discount) * 100) === Math.round(payment.amount * 100);
  const plan = getRegistrationPlan(payment.plan);
  const description = payment.upgrade ? 'Team Pass + Meals upgrade' : plan?.name || 'Squad registration';
  const charge = formatAmount.format(showDiscount ? original : payment.amount);
  const method = payment.provider === 'cashfree' ? 'Cashfree'
    : payment.provider === 'razorpay' ? 'Razorpay'
    : payment.collectionMethod === 'upi' ? 'On-site UPI'
    : payment.collectionMethod === 'cash' ? 'Cash'
    : payment.provider === 'cash_on_site' ? 'On-site collection' : null;

  return (
    <article className="receipt-document" aria-label="Payment receipt">
      <header className="receipt-header">
        <div className="receipt-brand">
          <img className="receipt-logo" src="/genmitra-logo.png" alt="" width="399" height="161" />
          <div>
            <p className="receipt-issuer">{issuer.organization}</p>
            {issuer.llpin && <p>LLPIN {issuer.llpin}</p>}
          </div>
        </div>
        <dl className="receipt-number"><dt>Receipt number</dt><dd>{receipt.receiptNumber}</dd></dl>
      </header>

      <div className="receipt-hero">
        <div>
          <h3>Payment receipt</h3>
          {issuer.event && <p>{issuer.event}</p>}
        </div>
        <dl className="receipt-hero-total"><dt>Amount paid</dt><dd>{total}</dd></dl>
      </div>

      <div className="receipt-body">
        <dl className="receipt-parties">
          <div>
            <dt>Received from</dt>
            <dd>{receipt.teamName}
              {receipt.publicId && <small>Squad ID {receipt.publicId}</small>}
              {receipt.captainName && <small>{receipt.captainName}, squad captain</small>}
              {receipt.captainEmail && <small>{receipt.captainEmail}</small>}
            </dd>
          </div>
          <div className="receipt-payment-date">
            <dt>{payment.paidAt ? 'Payment confirmed' : 'Payment recorded'}</dt>
            <dd>{formatEventTime(payment.paidAt || receipt.issuedAt)}</dd>
          </div>
        </dl>

        <table className="receipt-items">
          <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Amount ({payment.currency})</th></tr></thead>
          <tbody>
            <tr>
              <th scope="row">{description}<small>{payment.upgrade ? 'Upgrade fee per squad' : 'Registration fee per squad'}</small></th>
              <td>1</td>
              <td>{charge}</td>
            </tr>
          </tbody>
          <tfoot>
            {showDiscount && <>
              <tr><th scope="row" colSpan={2}>Subtotal</th><td>{charge}</td></tr>
              <tr><th scope="row" colSpan={2}>Registration discount</th><td>{formatAmount.format(-discount)}</td></tr>
            </>}
            <tr className="receipt-total"><th scope="row" colSpan={2}>Total paid</th><td>{total}</td></tr>
          </tfoot>
        </table>

        <h4 className="receipt-section-title">Transaction details</h4>
        <dl className="receipt-details receipt-transaction">
          {method && <div><dt>Payment method</dt><dd>{method}</dd></div>}
          {payment.orderId && <div><dt>Order reference</dt><dd>{payment.orderId}</dd></div>}
          {payment.transactionRef && payment.transactionRef !== payment.orderId && <div><dt>Transaction reference</dt><dd>{payment.transactionRef}</dd></div>}
        </dl>

        <footer className="receipt-footer">
          <p>This receipt was issued electronically. No signature is required.</p>
          {(issuer.supportEmail || issuer.supportPhone) && <div className="receipt-support">
            <strong>Payment enquiries</strong>
            {issuer.supportEmail && <a href={`mailto:${issuer.supportEmail}`}>{issuer.supportEmail}</a>}
            {issuer.supportPhone && <span>{issuer.supportPhone}</span>}
          </div>}
        </footer>
      </div>
    </article>
  );
}

export default function PaymentReceipt({ receipt }: { receipt: PaymentReceiptData }) {
  return (
    <section className="receipt-preview" aria-label="Receipt preview">
      <div className="receipt-actions">
        <button type="button" className="btn-builder-white" onClick={() => window.print()}>Print / Save as PDF</button>
      </div>
      <ReceiptDocument receipt={receipt} />
      {typeof document !== 'undefined' && createPortal(
        <div className="receipt-print-page"><ReceiptDocument receipt={receipt} /></div>,
        document.body,
      )}
    </section>
  );
}
