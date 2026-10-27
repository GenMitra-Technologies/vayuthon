import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const prizesBannerPath = path.resolve(__dirname, '../public/banners/banner_on_spot_prizes.svg');
const registrationBannerPath = path.resolve(__dirname, '../public/banners/banner_registrations_soon.svg');

// 1. BANNER: Prize Awards Distributed On-Spot When Winners Announced
const prizesSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1376 768" width="1376" height="768">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080C14"/>
      <stop offset="50%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#050811"/>
    </linearGradient>
    <pattern id="techGrid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#1E293B" stroke-width="1" stroke-opacity="0.5"/>
    </pattern>
    <filter id="neoShadowGold" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="8" dy="8" stdDeviation="0" flood-color="#F59E0B"/>
    </filter>
    <filter id="pillShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="4" dy="4" stdDeviation="0" flood-color="#0B0F19"/>
    </filter>
  </defs>

  <!-- Deep Background -->
  <rect width="1376" height="768" fill="url(#bgGrad)"/>
  <rect width="1376" height="768" fill="url(#techGrid)"/>

  <!-- Ambient Glows -->
  <circle cx="1200" cy="140" r="320" fill="#F59E0B" opacity="0.14"/>
  <circle cx="200" cy="620" r="360" fill="#10B981" opacity="0.12"/>

  <!-- Outer Framing -->
  <rect x="24" y="24" width="1328" height="720" rx="20" fill="none" stroke="#334155" stroke-width="2"/>
  <rect x="28" y="28" width="1320" height="712" rx="16" fill="none" stroke="#F59E0B" stroke-width="1" stroke-opacity="0.3"/>

  <!-- Top Header Ribbon -->
  <g transform="translate(64, 56)">
    <!-- Pill 1: Status -->
    <rect x="0" y="0" width="360" height="44" rx="8" fill="#FFFDF9" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <circle cx="22" cy="22" r="6" fill="#10B981"/>
    <text x="38" y="27" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13" fill="#0B0F19" letter-spacing="1">100% INSTANT PRIZE DISBURSEMENT</text>

    <!-- Pill 2: Ceremony -->
    <rect x="378" y="0" width="280" height="44" rx="8" fill="#1E293B" stroke="#475569" stroke-width="2"/>
    <text x="398" y="27" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="12" fill="#E2E8F0" letter-spacing="0.5">GRAND FINALE VALEDICTORY</text>

    <!-- Pill 3: Date -->
    <rect x="1000" y="0" width="248" height="44" rx="8" fill="#F59E0B" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <text x="1022" y="28" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13" fill="#0B0F19" letter-spacing="0.5">ON-STAGE • 20 DEC 2026</text>
  </g>

  <!-- Main Showcase Card -->
  <g transform="translate(64, 128)">
    <rect x="0" y="0" width="1248" height="456" rx="24" fill="#FFFFFF" stroke="#0B0F19" stroke-width="3.5" filter="url(#neoShadowGold)"/>

    <!-- Left Column: Spotlight Trophy Box -->
    <g transform="translate(48, 48)">
      <rect x="0" y="0" width="400" height="360" rx="16" fill="#FEF3C7" stroke="#0B0F19" stroke-width="2.5"/>
      <rect x="16" y="16" width="368" height="328" rx="12" fill="#FFFFFF" stroke="#FDE68A" stroke-width="1.5"/>
      
      <!-- Vector Trophy Emblem -->
      <g transform="translate(140, 50)">
        <rect x="0" y="0" width="120" height="120" rx="18" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2"/>
        <g transform="translate(20, 16)">
          <path d="M12 12 L68 12 C68 44 54 54 40 56 C26 54 12 44 12 12 Z" fill="#F59E0B" stroke="#0B0F19" stroke-width="2.5"/>
          <path d="M12 18 C2 18 2 34 12 34" fill="none" stroke="#0B0F19" stroke-width="2.5"/>
          <path d="M68 18 C78 18 78 34 68 34" fill="none" stroke="#0B0F19" stroke-width="2.5"/>
          <rect x="36" y="56" width="8" height="16" fill="#0B0F19"/>
          <rect x="20" y="72" width="40" height="14" rx="3" fill="#D97706" stroke="#0B0F19" stroke-width="2"/>
        </g>
      </g>

      <!-- Badge Strip -->
      <g transform="translate(32, 215)">
        <rect x="0" y="0" width="336" height="46" rx="8" fill="#10B981" stroke="#0B0F19" stroke-width="2"/>
        <text x="168" y="29" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="13" fill="#FFFFFF" text-anchor="middle" letter-spacing="0.5">ON-SPOT CASH &amp; CHEQUES</text>
      </g>
      <text x="200" y="298" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="11.5" fill="#4B5563" text-anchor="middle">ZERO PROCESSING DELAYS</text>
      <text x="200" y="322" font-family="'Inter', sans-serif" font-weight="600" font-size="11" fill="#9CA3AF" text-anchor="middle">Awarded Live at Valedictory</text>
    </g>

    <!-- Right Column: Prize Announcement & Commitment -->
    <g transform="translate(488, 56)">
      <!-- Eyebrow -->
      <text x="0" y="28" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="12" fill="#D97706" letter-spacing="2">// DIRECT STAGE DISBURSEMENT</text>

      <!-- Main Headline -->
      <text x="0" y="80" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="900" font-size="42" fill="#0B0F19" letter-spacing="-1">
        Prize Awards Distributed On-Spot
      </text>

      <!-- Subtitle -->
      <text x="0" y="118" font-family="'Inter', sans-serif" font-weight="600" font-size="18" fill="#475569">
        Handed Over Directly When Winners Are Announced On Stage
      </text>

      <!-- Commitment Highlight Box (Clean fitting text with safe margins) -->
      <g transform="translate(0, 150)">
        <rect x="0" y="0" width="700" height="154" rx="14" fill="#F8FAFC" stroke="#0B0F19" stroke-width="2"/>
        
        <!-- Row 1 -->
        <g transform="translate(24, 34)">
          <circle cx="8" cy="8" r="6" fill="#10B981"/>
          <text x="26" y="13" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="15" fill="#0B0F19">Immediate Handover to Winning Squads</text>
          <text x="26" y="36" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#475569">
            Cash awards, cheques &amp; trophies disbursed live on the podium.
          </text>
        </g>

        <!-- Row 2 -->
        <g transform="translate(24, 96)">
          <circle cx="8" cy="8" r="6" fill="#F59E0B"/>
          <text x="26" y="13" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="15" fill="#0B0F19">Transparent Evaluation &amp; Institutional Trophies</text>
          <text x="26" y="36" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#475569">
            Winning squads and partner colleges honoured right at valedictory.
          </text>
        </g>
      </g>
    </g>
  </g>

  <!-- Bottom Strip -->
  <g transform="translate(64, 612)">
    <rect x="0" y="0" width="820" height="52" rx="12" fill="#111827" stroke="#374151" stroke-width="1.5"/>
    <text x="24" y="32" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#94A3B8">
      Host Venue: <tspan font-weight="700" fill="#FFFFFF">Chalapathi University Main Auditorium</tspan> • Grand Finale Valedictory: <tspan font-weight="700" fill="#F59E0B">Sunday, 20 Dec 2026</tspan>
    </text>

    <!-- Action Badge -->
    <rect x="836" y="0" width="412" height="52" rx="12" fill="#F59E0B" stroke="#0B0F19" stroke-width="2" filter="url(#pillShadow)"/>
    <text x="1042" y="32" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="14" fill="#0B0F19" text-anchor="middle" letter-spacing="0.5">
      EXPLORE PRIZES &amp; BOUNTIES →
    </text>
  </g>
</svg>`;

// 2. BANNER: Registrations Start Soon (Clean Fitting Text, Safe Padding, Zero Overflow)
const registrationSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1376 768" width="1376" height="768">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080C14"/>
      <stop offset="50%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#050811"/>
    </linearGradient>
    <pattern id="techGrid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#1E293B" stroke-width="1" stroke-opacity="0.5"/>
    </pattern>
    <filter id="neoShadowOrange" x="-10%" y="-10%" width="130%" height="130%">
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
  <circle cx="1200" cy="120" r="320" fill="#FF5500" opacity="0.14"/>
  <circle cx="160" cy="640" r="380" fill="#4F46E5" opacity="0.12"/>

  <!-- Outer Framing -->
  <rect x="24" y="24" width="1328" height="720" rx="20" fill="none" stroke="#334155" stroke-width="2"/>
  <rect x="28" y="28" width="1320" height="712" rx="16" fill="none" stroke="#FF5500" stroke-width="1" stroke-opacity="0.3"/>

  <!-- Top Header Ribbon -->
  <g transform="translate(64, 56)">
    <!-- Pill 1: Alert -->
    <rect x="0" y="0" width="310" height="44" rx="8" fill="#FFFDF9" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <circle cx="22" cy="22" r="6" fill="#FF5500"/>
    <text x="38" y="27" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13.5" fill="#0B0F19" letter-spacing="1">ENROLLMENT OPENING</text>

    <!-- Pill 2: Squad Scope -->
    <rect x="328" y="0" width="330" height="44" rx="8" fill="#1E293B" stroke="#475569" stroke-width="2"/>
    <text x="348" y="27" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="12" fill="#E2E8F0" letter-spacing="0.5">SQUADS OF 1 TO 5 BUILDERS</text>

    <!-- Pill 3: Flat Fee -->
    <rect x="1000" y="0" width="248" height="44" rx="8" fill="#FF5500" stroke="#0B0F19" stroke-width="2.5" filter="url(#pillShadow)"/>
    <text x="1022" y="28" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="13" fill="#FFFFFF" letter-spacing="0.5">FLAT ₹999 PER SQUAD</text>
  </g>

  <!-- Main Showcase Card -->
  <g transform="translate(64, 128)">
    <rect x="0" y="0" width="1248" height="456" rx="24" fill="#FFFFFF" stroke="#0B0F19" stroke-width="3.5" filter="url(#neoShadowOrange)"/>

    <!-- Left Column: Builder Squad Spotlight Box -->
    <g transform="translate(48, 48)">
      <rect x="0" y="0" width="400" height="360" rx="16" fill="#FFF7ED" stroke="#0B0F19" stroke-width="2.5"/>
      <rect x="16" y="16" width="368" height="328" rx="12" fill="#FFFFFF" stroke="#FFEDD5" stroke-width="1.5"/>
      
      <!-- Vector Rocket / Squad Emblem -->
      <g transform="translate(140, 48)">
        <rect x="0" y="0" width="120" height="120" rx="18" fill="#FFF7ED" stroke="#FF5500" stroke-width="2"/>
        <g transform="translate(20, 14)">
          <!-- Vector Rocket Body -->
          <path d="M40 0 C54 22 58 48 50 64 L30 64 C22 48 26 22 40 0 Z" fill="#FF5500" stroke="#0B0F19" stroke-width="2.2"/>
          <!-- Wings -->
          <path d="M22 46 L8 60 L22 60 Z" fill="#0B0F19"/>
          <path d="M58 46 L72 60 L58 60 Z" fill="#0B0F19"/>
          <!-- Portal Window -->
          <circle cx="40" cy="28" r="8" fill="#FFFFFF" stroke="#0B0F19" stroke-width="2"/>
          <!-- Jet Propulsion Flame -->
          <path d="M34 66 L40 82 L46 66 Z" fill="#F59E0B"/>
        </g>
      </g>

      <!-- Badge Strip -->
      <g transform="translate(32, 215)">
        <rect x="0" y="0" width="336" height="46" rx="8" fill="#FF5500" stroke="#0B0F19" stroke-width="2"/>
        <text x="168" y="29" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="13" fill="#FFFFFF" text-anchor="middle" letter-spacing="0.5">FORM YOUR SQUAD NOW</text>
      </g>
      <text x="200" y="298" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="11.5" fill="#4B5563" text-anchor="middle">ALL COLLEGES &amp; MAJORS WELCOME</text>
      <text x="200" y="322" font-family="'Inter', sans-serif" font-weight="600" font-size="11" fill="#9CA3AF" text-anchor="middle">1 to 5 Builders Per Squad</text>
    </g>

    <!-- Right Column: Registration Announcement -->
    <g transform="translate(488, 56)">
      <!-- Eyebrow -->
      <text x="0" y="28" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="12" fill="#FF5500" letter-spacing="2">// 24-HOUR OPEN INNOVATION</text>

      <!-- Main Headline -->
      <text x="0" y="80" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="900" font-size="46" fill="#0B0F19" letter-spacing="-1">
        Registrations Start Soon
      </text>

      <!-- Subtitle -->
      <text x="0" y="120" font-family="'Inter', sans-serif" font-weight="600" font-size="18" fill="#475569">
        Assemble Your Team &amp; Prepare Your Architecture Brief
      </text>

      <!-- Instructions Box (Concise text with 150px+ safety padding to prevent overflow) -->
      <g transform="translate(0, 154)">
        <rect x="0" y="0" width="700" height="154" rx="14" fill="#F8FAFC" stroke="#0B0F19" stroke-width="2"/>
        
        <!-- Feature 1: Open Innovation -->
        <g transform="translate(24, 34)">
          <circle cx="8" cy="8" r="6" fill="#FF5500"/>
          <text x="26" y="13" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="15" fill="#0B0F19">Open Innovation — Build Any Solution</text>
          <text x="26" y="36" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#475569">
            Software, AI, hardware, IoT, robotics or hybrid prototypes.
          </text>
        </g>

        <!-- Feature 2: Squad Flat Fee & Arena Access -->
        <g transform="translate(24, 96)">
          <circle cx="8" cy="8" r="6" fill="#4F46E5"/>
          <text x="26" y="13" font-family="'Space Grotesk', sans-serif" font-weight="800" font-size="15" fill="#0B0F19">Flat ₹999 Squad Fee — Covers Full Team (1–5 Members)</text>
          <text x="26" y="36" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#475569">
            Covers 24-hour sprint access, high-speed Wi-Fi &amp; mentorship.
          </text>
        </g>
      </g>
    </g>
  </g>

  <!-- Bottom Strip -->
  <g transform="translate(64, 612)">
    <rect x="0" y="0" width="820" height="52" rx="12" fill="#111827" stroke="#374151" stroke-width="1.5"/>
    <text x="24" y="32" font-family="'Inter', sans-serif" font-weight="500" font-size="13.5" fill="#94A3B8">
      Opening soon on the official portal. Review tracks and form squads in advance.
    </text>

    <!-- Action Badge -->
    <rect x="836" y="0" width="412" height="52" rx="12" fill="#FF5500" stroke="#0B0F19" stroke-width="2" filter="url(#pillShadow)"/>
    <text x="1042" y="32" font-family="'Space Grotesk', -apple-system, sans-serif" font-weight="800" font-size="14" fill="#FFFFFF" text-anchor="middle" letter-spacing="0.5">
      REVIEW GUIDELINES &amp; TRACKS →
    </text>
  </g>
</svg>`;

fs.writeFileSync(prizesBannerPath, prizesSvg, 'utf-8');
console.log(`[BANNER] Created on-spot prizes banner at: ${prizesBannerPath}`);

fs.writeFileSync(registrationBannerPath, registrationSvg, 'utf-8');
console.log(`[BANNER] Created registrations soon banner at: ${registrationBannerPath}`);
