import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const outDir = path.resolve('frontend/public/brand');
fs.mkdirSync(outDir, { recursive: true });

const pages = [
  {
    filename: 'og-home.png',
    badge: '19–20 DEC 2026 · GUNTUR, AP',
    badgeColor: '#00FF88',
    title: 'VAYUTHON 2026',
    subtitle: '24-Hour Open Innovation Hackathon',
    desc: 'Chalapathi University, Mothadaka · ₹999 per squad (1–5 builders) · Hardware, Software & Hybrid',
    tagline: 'BUILD WITHOUT BOUNDARIES',
    iconColor: '#00FF88',
  },
  {
    filename: 'og-prizes.png',
    badge: 'AWARDS & RECOGNITION',
    badgeColor: '#FF6B00',
    title: 'Prizes & Recognition',
    subtitle: 'Champion Trophies, Bounties & Certificates',
    desc: 'Every registered builder who attends and submits receives an official Certificate of Participation.',
    tagline: 'HONORING STUDENT INNOVATORS',
    iconColor: '#FF6B00',
  },
  {
    filename: 'og-schedule.png',
    badge: '24-HOUR SPRINT TIMELINE',
    badgeColor: '#00C2FF',
    title: 'Hackathon Schedule',
    subtitle: 'Saturday 19 Dec to Sunday 20 Dec 2026',
    desc: 'Reporting & Check-in · 24-Hour Non-stop Sprint · Mentor Checkpoints · Demos & Grand Finale',
    tagline: 'FROM BRIEF TO PROTOTYPE IN 24 HOURS',
    iconColor: '#00C2FF',
  },
  {
    filename: 'og-venue.png',
    badge: 'LOCATION & LOGISTICS',
    badgeColor: '#00FF88',
    title: 'Venue & Travel Guide',
    subtitle: 'Chalapathi University, Mothadaka, Guntur',
    desc: 'Campus Wi-Fi only · Power outlets at tables (bring extension strip) · Transit routes & map',
    tagline: 'HOW TO GET TO VAYUTHON 2026',
    iconColor: '#00FF88',
  },
  {
    filename: 'og-faq.png',
    badge: 'BUILDER ESSENTIALS & FAQ',
    badgeColor: '#FF6B00',
    title: 'Frequently Asked Questions',
    subtitle: 'Squads, Eligibility, Rules & Hardware',
    desc: 'All your questions answered: registration fee ₹999/squad, eligibility, food, Wi-Fi & submissions.',
    tagline: 'EVERYTHING YOU NEED TO KNOW',
    iconColor: '#FF6B00',
  },
  {
    filename: 'og-sparks.png',
    badge: 'OPEN INNOVATION PROMPTS',
    badgeColor: '#00C2FF',
    title: '10 Inspiration Sparks',
    subtitle: 'Autonomous Systems, AgriTech, AI & More',
    desc: 'Need ideas? Explore 10 high-impact problem domains with suggested tech stacks and project ideas.',
    tagline: 'CHOOSE A SPARK OR BRING YOUR OWN',
    iconColor: '#00C2FF',
  },
];

function escapeXml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function generateSvg({ badge, badgeColor, title, subtitle, desc, tagline, iconColor }) {
  const safeBadge = escapeXml(badge);
  const safeTitle = escapeXml(title);
  const safeSubtitle = escapeXml(subtitle);
  const safeDesc = escapeXml(desc);
  const safeTagline = escapeXml(tagline);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#070A10" />
      <stop offset="50%" stop-color="#0B0F19" />
      <stop offset="100%" stop-color="#0F172A" />
    </linearGradient>
    <radialGradient id="glow" cx="950" cy="180" r="450" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${iconColor}" stop-opacity="0.18" />
      <stop offset="100%" stop-color="${iconColor}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glow2" cx="150" cy="500" r="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FF6B00" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#FF6B00" stop-opacity="0" />
    </radialGradient>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect width="1200" height="630" fill="url(#glow)" />
  <rect width="1200" height="630" fill="url(#glow2)" />

  <!-- Outer Border Frame -->
  <rect x="24" y="24" width="1152" height="582" rx="20" fill="none" stroke="#1E293B" stroke-width="2" />
  
  <!-- Subtle Grid Lines -->
  <line x1="24" y1="120" x2="1176" y2="120" stroke="#1E293B" stroke-width="1" stroke-dasharray="4 4" />
  <line x1="24" y1="510" x2="1176" y2="510" stroke="#1E293B" stroke-width="1" stroke-dasharray="4 4" />

  <!-- Header: VAYUTHON Brand + Top Tagline -->
  <g transform="translate(64, 56)">
    <!-- Brand Name -->
    <text x="0" y="32" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="28" fill="#FFFFFF" letter-spacing="1">VAYUTHON<tspan fill="#FF6B00">·</tspan>2026</text>
    <!-- Organizer -->
    <text x="250" y="30" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="600" font-size="14" fill="#64748B" letter-spacing="0.5">by GenMitra Innovations LLP</text>
    <!-- Tagline on the right -->
    <text x="1072" y="30" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="13" fill="${badgeColor}" letter-spacing="1.5">${safeTagline}</text>
  </g>

  <!-- Main Card Body -->
  <g transform="translate(64, 170)">
    <!-- Badge Pill -->
    <rect x="0" y="0" width="340" height="34" rx="17" fill="#131D2E" stroke="${badgeColor}" stroke-width="1.5" />
    <circle cx="18" cy="17" r="5" fill="${badgeColor}" />
    <text x="32" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="800" font-size="12" fill="${badgeColor}" letter-spacing="1.2">${safeBadge}</text>

    <!-- Main Title -->
    <text x="0" y="95" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="54" fill="#FFFFFF" letter-spacing="-1">${safeTitle}</text>

    <!-- Subtitle -->
    <text x="0" y="152" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="28" fill="#E2E8F0">${safeSubtitle}</text>

    <!-- Description -->
    <text x="0" y="210" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="500" font-size="20" fill="#94A3B8">${safeDesc}</text>
  </g>

  <!-- Footer Information Strip -->
  <g transform="translate(64, 545)">
    <!-- Key Fact 1 -->
    <text x="0" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="15" fill="#E2E8F0">Saturday 19 – Sunday 20 Dec 2026</text>
    <text x="310" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="500" font-size="15" fill="#475569">|</text>
    <!-- Key Fact 2 -->
    <text x="330" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="15" fill="#E2E8F0">Chalapathi University, Mothadaka, Guntur</text>
    <text x="735" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="500" font-size="15" fill="#475569">|</text>
    <!-- Key Fact 3 -->
    <text x="755" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="15" fill="#00FF88">vayuthon.genmitra.com</text>
  </g>
</svg>`;
}

for (const p of pages) {
  const svg = generateSvg(p);
  const tempSvgPath = `/tmp/${p.filename}.svg`;
  const outPngPath = path.join(outDir, p.filename);

  fs.writeFileSync(tempSvgPath, svg, 'utf8');
  execSync(`sips -s format png -z 630 1200 "${tempSvgPath}" --out "${outPngPath}"`);
  fs.unlinkSync(tempSvgPath);
  console.log(`Generated: ${outPngPath}`);
}
