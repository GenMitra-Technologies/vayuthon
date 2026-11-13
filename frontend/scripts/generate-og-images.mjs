import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { eventData } from '../src/data/event.ts';

// Render the supplied brand artwork exactly. No AI-redrawn or typeset logo substitutes.
const publicDir = new URL('../public/', import.meta.url);
const sourceDir = new URL('../../assets/brand/og/', import.meta.url);
await mkdir(sourceDir, { recursive: true });
const logo = async (path) => `data:image/png;base64,${(await readFile(new URL(path, publicDir))).toString('base64')}`;
const vayuthon = await logo('brand/vayuthon-logo.png');
const genmitra = await logo('genmitra-logo.png');
const university = await logo('chalapathi-university-logo.png');
const site = 'vayuthon.genmitra.com';
const pages = [
  { key: 'home', badge: '19–20 DECEMBER 2026 · GUNTUR', title: ['24-hour', 'open innovation.'], subtitle: 'Software. Hardware. Your ideas.', detail: `${eventData.squad.feeDisplay} per squad · ${eventData.squad.minSize}–${eventData.squad.maxSize} builders`, accent: '#ff8a4c', motif: 'BUILD' },
  { key: 'prizes', badge: 'PRIZES & RECOGNITION', title: ['Build it.', 'Make it count.'], subtitle: 'Spot cheques for 1st, 2nd & 3rd place.', detail: 'Paid internship for 1st place · Participation certificates for eligible builders', accent: '#ffb660', motif: 'WIN' },
  { key: 'schedule', badge: 'THE 24-HOUR BUILD WINDOW', title: ['One sprint.', 'Endless ideas.'], subtitle: '19 Dec, 9 AM → 20 Dec, 9 AM IST', detail: 'Build · Mentor checkpoints · Project submissions', accent: '#9dacf9', motif: '24H' },
  { key: 'venue', badge: 'VENUE & TRAVEL', title: ['Your next build', 'starts here.'], subtitle: eventData.venue.name, detail: `${eventData.venue.campus}, ${eventData.venue.city} · Andhra Pradesh`, accent: '#87d6b5', motif: 'GO' },
  { key: 'faq', badge: 'BUILDER ESSENTIALS', title: ['Questions?', 'Start here.'], subtitle: 'Registration. Eligibility. Meals. What to bring.', detail: `${eventData.squad.feeDisplay} per squad · ${eventData.squad.minSize}–${eventData.squad.maxSize} builders · Open innovation`, accent: '#d4b7ff', motif: 'FAQ' },
  { key: 'campus', badge: 'COLLEGES & COMMUNITY', title: ['Connect your', 'campus builders.'], subtitle: 'Partner college programme & campus recognition.', detail: `${eventData.venue.name} · ${eventData.venue.city}`, accent: '#a9c4ff', motif: 'JOIN' },
];
const escape = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
function svg(page) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="background" x2="1" y2="1"><stop stop-color="#0c101b"/><stop offset="1" stop-color="#19223a"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="${page.accent}" stop-opacity=".17"/><stop offset="1" stop-color="${page.accent}" stop-opacity="0"/></radialGradient>
    <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#fff" opacity=".06"/></pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#background)"/>
  <rect width="1200" height="630" fill="url(#dots)"/>
  <ellipse cx="1030" cy="380" rx="380" ry="330" fill="url(#glow)"/>
  <path d="M0 0H1200" stroke="${page.accent}" stroke-width="12"/>
  <rect x="36" y="30" width="1128" height="570" rx="22" fill="none" stroke="#ffffff" stroke-opacity=".13"/>
  <!-- Actual logos on white, keeping original colors and proportions. -->
  <rect x="64" y="54" width="310" height="104" rx="12" fill="#fff"/>
  <image href="${vayuthon}" x="84" y="65" width="270" height="82" preserveAspectRatio="xMidYMid meet"/>
  <text x="436" y="46" fill="#b5c1d6" font-family="Arial,sans-serif" font-size="10" font-weight="700" letter-spacing="2">EVENT VENUE</text>
  <rect x="430" y="54" width="370" height="104" rx="12" fill="#fff"/>
  <svg x="446" y="62" width="338" height="88" viewBox="80 24 680 280" preserveAspectRatio="xMidYMid meet">
    <image href="${university}" width="800" height="359" preserveAspectRatio="xMidYMid meet"/>
  </svg>
  <text x="870" y="67" fill="#b5c1d6" font-family="Arial,sans-serif" font-size="11" font-weight="700" letter-spacing="2">ORGANIZED BY</text>
  <rect x="868" y="80" width="268" height="78" rx="10" fill="#fff"/>
  <image href="${genmitra}" x="888" y="87" width="228" height="64" preserveAspectRatio="xMidYMid meet"/>
  <g font-family="Arial,sans-serif">
    <text x="66" y="215" fill="${page.accent}" font-weight="700" font-size="15" letter-spacing="2">${escape(page.badge)}</text>
    <text x="62" y="298" fill="#fff" font-weight="800" font-size="67" letter-spacing="-2">${escape(page.title[0])}</text>
    <text x="62" y="374" fill="#fff" font-weight="800" font-size="67" letter-spacing="-2">${escape(page.title[1])}</text>
    <text x="66" y="428" fill="#e4eaf5" font-size="25" font-weight="600">${escape(page.subtitle)}</text>
    <text x="66" y="468" fill="#b5c1d6" font-size="19">${escape(page.detail)}</text>
    <circle cx="1012" cy="322" r="99" fill="none" stroke="${page.accent}" stroke-opacity=".2"/>
    <circle cx="1012" cy="322" r="78" fill="none" stroke="${page.accent}" stroke-opacity=".4"/>
    <text x="1012" y="339" text-anchor="middle" fill="${page.accent}" font-size="38" font-weight="800" letter-spacing="-1">${escape(page.motif)}</text>
    <path d="M64 510H1136" stroke="#fff" stroke-opacity=".14"/>
    <text x="66" y="557" fill="#e4eaf5" font-size="16" font-weight="700">19–20 DEC 2026 · ${escape(eventData.venue.city.toUpperCase())}, INDIA</text>
    <text x="1134" y="557" text-anchor="end" fill="${page.accent}" font-size="18" font-weight="700">${site}</text>
  </g>
</svg>`;
}
const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
try {
  const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const page of pages) {
    const source = svg(page);
    await writeFile(new URL(`og-${page.key}-v2.svg`, sourceDir), source);
    await tab.setContent(`<html><body style="margin:0">${source}</body></html>`);
    await tab.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('image')].map((element) => new Promise((resolve, reject) => {
        const img = new Image(); img.onload = resolve; img.onerror = reject; img.src = element.getAttribute('href');
      })));
    });
    const path = new URL(`brand/og-${page.key}-v2.png`, publicDir);
    await tab.screenshot({ path: path.pathname, type: 'png' });
    console.log(`Generated ${path.pathname} (1200 × 630)`);
  }
} finally { await browser.close(); }
