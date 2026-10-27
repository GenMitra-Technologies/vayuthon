import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logoPath = path.resolve(__dirname, '../public/chalapathi-university-logo.png');
const outputPath = path.resolve(__dirname, '../public/banners/banner_venue_partner.svg');

const logoBase64 = fs.readFileSync(logoPath).toString('base64');
const logoDataUri = `data:image/png;base64,${logoBase64}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1376 768" width="1376" height="768">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080C14"/>
      <stop offset="50%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#050811"/>
    </linearGradient>
    <pattern id="techGrid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#1E293B" stroke-width="1" stroke-opacity="0.5"/>
    </pattern>
    <filter id="neoShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="8" dy="8" stdDeviation="0" flood-color="#FF5500"/>
    </filter>
    <filter id="pillShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="4" dy="4" stdDeviation="0" flood-color="#0B0F19"/>
    </filter>
  </defs>

  <!-- Deep Background -->
  <rect width="1376" height="768" fill="url(#bgGrad)"/>
  <rect width="1376" height="768" fill="url(#techGrid)"/>

  <!-- Ambient Glows -->
  <circle cx="1200" cy="120" r="320" fill="#FF5500" opacity="0.12"/>
  <circle cx="160" cy="640" r="380" fill="#4F46E5" opacity="0.14"/>

  <!-- Outer Framing -->
  <rect x="24" y="24" width="1328" height="720" rx="20" fill="none" stroke="#334155" stroke-width="2"/>
  <rect x="28" y="28" width="1320" height="712" rx="16" fill="none" stroke="#FF5500" stroke-width="1" stroke-opacity="0.3"/>

  <!-- Top Header Ribbon -->
  <g transform="translate(64, 56)">
    <!-- Venue Partner Eyebrow Pill -->
    <rect x="0" y="0" width="310" height="44" rx="8" fill="#FFFDF9" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <circle cx="22" cy="22" r="6" fill="#FF5500"/>
    <text x="38" y="27" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13.5" fill="#0B0F19" letter-spacing="1">OFFICIAL VENUE PARTNER</text>

    <!-- Event Tag Pill -->
    <rect x="328" y="0" width="280" height="44" rx="8" fill="#1E293B" stroke="#475569" stroke-width="2"/>
    <text x="348" y="27" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="12" fill="#E2E8F0" letter-spacing="0.5">VAYUTHON 2026 HACKATHON</text>

    <!-- Date Badge -->
    <rect x="1000" y="0" width="248" height="44" rx="8" fill="#FF5500" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <text x="1022" y="28" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13" fill="#FFFFFF" letter-spacing="0.5">19–20 DECEMBER 2026</text>
  </g>

  <!-- Main Showcase Card -->
  <g transform="translate(64, 128)">
    <!-- Card Backdrop Shadow -->
    <rect x="0" y="0" width="1248" height="456" rx="24" fill="#FFFFFF" stroke="#0B0F19" stroke-width="3.5" filter="url(#neoShadow)"/>

    <!-- Left Column: Official Logo Box -->
    <g transform="translate(48, 48)">
      <rect x="0" y="0" width="400" height="360" rx="16" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
      <rect x="16" y="16" width="368" height="328" rx="12" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.5"/>
      <image href="${logoDataUri}" x="32" y="70" width="336" height="220" preserveAspectRatio="xMidYMid meet"/>
    </g>

    <!-- Right Column: Host Campus Information -->
    <g transform="translate(488, 56)">
      <!-- Eyebrow -->
      <text x="0" y="28" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="12" fill="#FF5500" letter-spacing="2">// HOST INSTITUTION</text>

      <!-- Main Headline -->
      <text x="0" y="80" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="900" font-size="46" fill="#0B0F19" letter-spacing="-1">Chalapathi University</text>

      <!-- Tagline / Purpose -->
      <text x="0" y="120" font-family="'Inter', sans-serif" font-weight="600" font-size="18" fill="#475569">
        Premier Destination for Innovation, Engineering &amp; Technology
      </text>

      <!-- Address Box (Clean, Centered, No Transit Box) -->
      <g transform="translate(0, 154)">
        <rect x="0" y="0" width="700" height="150" rx="14" fill="#F8FAFC" stroke="#0B0F19" stroke-width="2"/>
        <text x="24" y="38" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="15" fill="#0B0F19">📍 Campus Venue Address:</text>
        <text x="24" y="74" font-family="'Inter', sans-serif" font-weight="700" font-size="18" fill="#0F172A">
          Chalapathi University Campus, AR Nagar, Mothadaka
        </text>
        <text x="24" y="108" font-family="'Inter', sans-serif" font-weight="600" font-size="16" fill="#64748B">
          Guntur – 522016, Andhra Pradesh, India
        </text>
      </g>
    </g>
  </g>

  <!-- Bottom Strip: Partnership Credits & CTA Hint -->
  <g transform="translate(64, 612)">
    <!-- Collaboration Note -->
    <rect x="0" y="0" width="820" height="52" rx="12" fill="#111827" stroke="#374151" stroke-width="1.5"/>
    <text x="24" y="32" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#94A3B8">
      Organized by <tspan font-weight="700" fill="#FFFFFF">GenMitra Innovations LLP</tspan> in official venue partnership with <tspan font-weight="700" fill="#FF5500">Chalapathi University</tspan>.
    </text>

    <!-- Action Badge -->
    <rect x="836" y="0" width="412" height="52" rx="12" fill="#FF5500" stroke="#0B0F19" stroke-width="2" filter="url(#pillShadow)"/>
    <text x="1042" y="32" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="14" fill="#FFFFFF" text-anchor="middle" letter-spacing="0.5">
      EXPLORE VENUE &amp; CAMPUS GUIDE →
    </text>
  </g>
</svg>`;

fs.writeFileSync(outputPath, svg, 'utf-8');
console.log(`[BANNER] Regenerated banner without transit at: ${outputPath}`);
