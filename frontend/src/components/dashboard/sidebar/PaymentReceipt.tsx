import { createPortal } from 'react-dom';
import { getRegistrationPlan, SPOT_REGISTRATION_SURCHARGE_LABEL } from '../../../../../shared/registration-plans';
import { formatEventTime } from '../submission-window';
import './payment-receipt.css';

export interface PaymentReceiptData {
  receiptNumber: string;
  invoiceNumber?: string;
  issuedAt: string;
  publicId?: string;
  teamName: string;
  captainName?: string;
  captainEmail?: string;
  payment: {
    amount: number;
    currency: string;
    provider?: string;
    method?: string;
    collectionMethod?: 'cash' | 'upi';
    plan?: string;
    upgrade?: boolean;
    spotRegistrationSurcharge?: number;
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

export function getInvoiceNumber(receipt: PaymentReceiptData) {
  return receipt.invoiceNumber || receipt.receiptNumber.replace(/^REC-/, 'INV-');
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
  const surcharge = payment.upgrade ? 0 : payment.spotRegistrationSurcharge ?? 0;
  const subtotal = showDiscount ? original : payment.amount;
  const charge = formatAmount.format(subtotal - surcharge);
  const collectionMethod = payment.collectionMethod === 'upi' ? 'On-site UPI'
    : payment.collectionMethod === 'cash' ? 'Cash'
    : payment.provider === 'cash_on_site' ? 'On-site collection' : null;
  const method = payment.method || collectionMethod || (payment.provider === 'razorpay' ? 'Unavailable' : null);

  return (
    <article className="receipt-document" aria-label="Paid invoice">
      <header className="receipt-header">
        <div className="receipt-brand">
          <img className="receipt-logo" src="/genmitra-logo.png" alt="" width="399" height="161" />
          <div>
            <p className="receipt-issuer">{issuer.organization}</p>
            {issuer.llpin && <p>LLPIN {issuer.llpin}</p>}
          </div>
        </div>
        <div className="receipt-heading">
          <h3>Paid invoice</h3>
          {issuer.event && <p>{issuer.event}</p>}
        </div>
      </header>

      <div className="receipt-body">
        <div className="receipt-parties">
          <div>
            <h4 className="receipt-section-title">Billed to</h4>
            <p className="receipt-billed-name">{receipt.teamName}</p>
            {receipt.publicId && <small>Squad ID {receipt.publicId}</small>}
            {receipt.captainName && <small>{receipt.captainName}, squad captain</small>}
            {receipt.captainEmail && <small>{receipt.captainEmail}</small>}
          </div>
          <div>
            <h4 className="receipt-section-title">Invoice details</h4>
            <dl className="receipt-pairs">
              <div><dt>Invoice number</dt><dd>{getInvoiceNumber(receipt)}</dd></div>
              <div><dt>Invoice date</dt><dd>{formatEventTime(receipt.issuedAt)}</dd></div>
            </dl>
          </div>
        </div>

        <h4 className="receipt-section-title">Itemized charges</h4>
        <table className="receipt-items">
          <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Amount ({payment.currency})</th></tr></thead>
          <tbody>
            <tr>
              <th scope="row">{description}<small>{payment.upgrade ? 'Upgrade fee per squad' : 'Registration fee per squad'}</small></th>
              <td>1</td>
              <td>{charge}</td>
            </tr>
            {surcharge > 0 && <tr>
              <th scope="row">{SPOT_REGISTRATION_SURCHARGE_LABEL}</th>
              <td>1</td>
              <td>{formatAmount.format(surcharge)}</td>
            </tr>}
          </tbody>
        </table>

        <dl className="receipt-pairs receipt-summary" aria-label="Invoice totals">
          <div><dt>Subtotal</dt><dd>{formatAmount.format(subtotal)}</dd></div>
          {showDiscount && <div><dt>Discount</dt><dd>{formatAmount.format(-discount)}</dd></div>}
          <div><dt>Invoice total</dt><dd>{total}</dd></div>
          <div className="receipt-paid-amount"><dt>Amount paid</dt><dd>{total}</dd></div>
          <div className="receipt-total"><dt>Balance due</dt><dd>{formatAmount.format(0)}</dd></div>
        </dl>

        {(payment.paidAt || method) && (
          <>
            <h4 className="receipt-section-title">Payment details</h4>
            <dl className="receipt-details receipt-transaction">
              {payment.paidAt && <div><dt>Payment confirmed</dt><dd>{formatEventTime(payment.paidAt)}</dd></div>}
              {method && <div><dt>Payment method</dt><dd>{method}</dd></div>}
            </dl>
          </>
        )}

        <footer className="receipt-footer">
          <p>This invoice was issued electronically. No signature is required.</p>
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
    <section className="receipt-preview" aria-label="Invoice preview">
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
