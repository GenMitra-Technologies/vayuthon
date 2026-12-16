import assert from 'node:assert/strict';
import test from 'node:test';
import { createCertificateSvg, defaultCertificateTemplate } from '../src/utils/certificate-svg.ts';

const id = 'VAY-P-00112233445566778899';
const credential = { id, certificate_type: 'participant' };
const url = `https://vayuthon.genmitra.com/verify?id=${id}`;

test('legacy designs without a configured QR or ID still print both inside the artwork', () => {
  const template = {
    ...defaultCertificateTemplate,
    elements: defaultCertificateTemplate.elements.filter(layer => layer.key !== 'id'),
    qrCode: undefined,
  };
  const svg = createCertificateSvg(credential, url, template, { printOverlay: true });
  assert.match(svg, /viewBox="0 0 1200 850"/);
  assert.match(svg, /<rect x="1036" y="654" width="76" height="76"/);
  assert.ok(svg.includes(id));
  assert.doesNotMatch(svg, /VAYUTHON Builder|Certificate of Participation|<image/);
});

test('preprinted artwork omits per-sheet fields without changing digital certificate rendering', () => {
  const template = {
    ...defaultCertificateTemplate,
    elements: [...defaultCertificateTemplate.elements, {
      key: 'custom-print-id', text: 'Print ID · {{id}}', align: 'middle',
      x: 500, y: 731, size: 22, width: 250, height: 32,
    }],
    qrCode: { enabled: true, x: 200, y: 600, size: 100, color: '#101d30', background: '#ffffff', caption: false },
  };
  const digital = createCertificateSvg({ ...credential, recipient_name: 'Mira Rao' }, url, template);
  const base = createCertificateSvg(credential, url, template, { blankPrint: true });
  const overlay = createCertificateSvg(credential, url, template, { printOverlay: true });
  assert.match(digital, /Mira Rao/);
  assert.doesNotMatch(base, /Mira Rao|VAYUTHON Builder|Print ID|QR code for certificate verification|VAY-P-/);
  assert.match(base, /Certificate of Participation/);
  assert.match(overlay, /<rect x="200" y="600" width="100" height="100"/);
  assert.ok(overlay.includes(`Print ID · ${id}`));
});
