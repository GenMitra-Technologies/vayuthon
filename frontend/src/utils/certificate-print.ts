import QRCode from 'qrcode';
import { createCertificateSvg, type CertificateTemplate } from './certificate-svg';

export type CertificatePrintKind = 'participant' | 'winner' | 'special_award';

export const printedCertificateCode = /^VAY-P-[0-9A-F]{20}$/;
export const certificatePrintKinds: Record<CertificatePrintKind, string> = {
  participant: 'Participation', winner: 'Winner', special_award: 'Special Award',
};

export const printedCertificateVerifyUrl = (code: string, origin: string) =>
  new URL(`/verify?id=${encodeURIComponent(code)}`, origin).toString();

export async function printCertificateSheets(batch: {
  kind: CertificatePrintKind;
  template: CertificateTemplate | null;
  template_is_variant?: boolean;
  edition_slug?: string;
}, codes: string[]) {
  if (!codes.length || codes.length > 100 || new Set(codes).size !== codes.length ||
      codes.some(code => !printedCertificateCode.test(code))) throw new Error('No valid blank certificates to print.');

  const { template } = batch;
  const design = template && batch.template_is_variant ? {
    participant: template, winner: template, special_award: template,
  } : template ?? undefined;
  const svg = createCertificateSvg({ id: '', role: batch.kind, certificate_type: batch.kind, edition_slug: batch.edition_slug },
    '/verify', design, { blankPrint: true });
  // Keep one artwork blob, even for 100 sheets with a large background image.
  const artwork = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const frame = document.createElement('iframe');
  frame.title = 'Certificate print sheets';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', border: '0', width: '1120px', height: '790px' });
  document.body.append(frame);
  let timeout = 0;

  const cleanup = () => {
    window.clearTimeout(timeout);
    frame.remove();
    URL.revokeObjectURL(artwork);
  };
  try {
    const doc = frame.contentDocument;
    const printWindow = frame.contentWindow;
    if (!doc || !printWindow) throw new Error('The certificate print window was blocked.');

    doc.title = 'VAYUTHON blank certificates';
    const style = doc.createElement('style');
    style.textContent = `@page { size: A4 landscape; margin: 0; }
      * { box-sizing: border-box; } html, body { margin: 0; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .certificate-sheet { width: 296mm; height: 209mm; display: grid; place-content: center; justify-items: center; gap: 2mm; break-inside: avoid; page-break-inside: avoid; }
      .certificate-sheet:not(:last-child) { break-after: page; page-break-after: always; }
      .certificate-sheet__art { width: 255mm; height: 181mm; object-fit: contain; }
      .certificate-sheet__details { display: grid; grid-template-columns: 21mm 1fr; align-items: center; column-gap: 4mm; width: 255mm; color: #111; background: #fff; font: 11pt Arial, sans-serif; }
      .certificate-sheet__qr { width: 21mm; height: 21mm; }
      .certificate-sheet__line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 3mm; }
      .certificate-sheet__id { font-weight: 700; letter-spacing: .15mm; }
      `;
    doc.head.append(style);
    const sheetImages: HTMLImageElement[] = [];
    for (const code of codes) {
      const verifyUrl = printedCertificateVerifyUrl(code, window.location.origin);
      const sheet = doc.createElement('section');
      sheet.className = 'certificate-sheet';
      sheet.dataset.code = code;
      sheet.dataset.verifyUrl = verifyUrl;
      const art = doc.createElement('img');
      art.className = 'certificate-sheet__art';
      art.src = artwork;
      art.alt = '';
      sheetImages.push(art);
      const footer = doc.createElement('div');
      footer.className = 'certificate-sheet__details';
      const qr = doc.createElement('img');
      qr.className = 'certificate-sheet__qr';
      qr.alt = 'Scan to verify this certificate';
      qr.src = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'M', margin: 4, scale: 5 });
      sheetImages.push(qr);
      const line = doc.createElement('div');
      line.className = 'certificate-sheet__line';
      const label = doc.createElement('strong');
      label.className = 'certificate-sheet__id';
      label.textContent = code;
      const name = doc.createElement('span');
      name.textContent = 'Recipient: ____________________________________';
      line.append(label, name);
      footer.append(qr, line);
      sheet.append(art, footer);
      doc.body.append(sheet);
    }
    await Promise.all(sheetImages.map(img => img.decode()));
    printWindow.addEventListener('afterprint', cleanup, { once: true });
    // Some print dialogs do not dispatch afterprint. Keep artwork available while printing.
    timeout = window.setTimeout(cleanup, 600_000);
    printWindow.focus();
    printWindow.print();
  } catch (err) {
    cleanup();
    throw err;
  }
}
