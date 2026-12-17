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

  const credential = { role: batch.kind, certificate_type: batch.kind, edition_slug: batch.edition_slug };
  const { template } = batch;
  const design = template && batch.template_is_variant ? {
    participant: template, winner: template, special_award: template,
  } : template ?? undefined;
  const svg = createCertificateSvg({ ...credential, id: '' },
    '/verify', design, { blankPrint: true });
  // Keep one artwork blob, even for 100 sheets with a large background image.
  const artwork = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const overlays: string[] = [];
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
    overlays.forEach(url => URL.revokeObjectURL(url));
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
      .certificate-sheet { width: 296mm; height: 209mm; display: grid; place-items: center; break-inside: avoid; page-break-inside: avoid; }
      .certificate-sheet:not(:last-child) { break-after: page; page-break-after: always; }
      .certificate-sheet__canvas { position: relative; width: 280mm; aspect-ratio: 1200 / 850; }
      .certificate-sheet__art, .certificate-sheet__overlay { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }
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
      const canvas = doc.createElement('div');
      canvas.className = 'certificate-sheet__canvas';
      const overlay = doc.createElement('img');
      overlay.className = 'certificate-sheet__overlay';
      overlay.alt = `Certificate ${code}. Scan to verify.`;
      const overlaySvg = createCertificateSvg({ ...credential, id: code }, verifyUrl, design, { printOverlay: true });
      const overlayUrl = URL.createObjectURL(new Blob([overlaySvg], { type: 'image/svg+xml;charset=utf-8' }));
      overlays.push(overlayUrl);
      overlay.src = overlayUrl;
      sheetImages.push(overlay);
      canvas.append(art, overlay);
      sheet.append(canvas);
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
