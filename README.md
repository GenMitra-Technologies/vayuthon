# VAYUTHON V2 — Open Innovation Platform

> **VAYUTHON V2** is an independent, lightweight, free-tier-optimized implementation of the VAYUTHON Open Innovation competition platform, built strictly according to the approved **Concept B ("Open Innovation / Builder Movement")** design specification.

---

## 1. Architectural Principles

- **Completely Isolated from V1**: V2 has its own frontend, backend, database schema, environment variables, dependencies, and documentation. V1 source files and production infrastructure remain completely untouched.
- **True Open Innovation**: Submissions are 100% unrestricted across software, hardware, robotics, drones, AI, cybersecurity, and hybrid systems. No assigned themes or compulsory problem statements.
- **Static-First Frontend**: Built with [Astro](https://astro.build/) for near-instant loading, zero client JS on public content, and static hosting on Cloudflare Pages. Interactive forms use isolated React islands.
- **Single Lightweight API**: Built with [Hono](https://hono.dev/) running on Cloudflare Workers (sub-millisecond cold starts, fitting comfortably within the 10ms CPU limit on Workers Free).
- **Atomic Captain-Only Registration**: One team captain submits team and member records in a single transactional step (`create_team_with_participants` PostgreSQL function), eliminating the cumbersome invitation/acceptance workflow.
- **Provider-Agnostic Payments**: A unified payment service abstracts Razorpay and Cashfree via pluggable adapters with cryptographic signature verification (HMAC-SHA256) and idempotent webhook handling.

---

## 2. Directory Structure

```text
v2/
├── frontend/                     # Astro 5 Static Site + React Islands
│   ├── src/
│   │   ├── layouts/Layout.astro  # Base HTML5 layout with Concept B fonts & metadata
│   │   ├── styles/global.css     # Concept B design tokens, dot grid, shadows
│   │   ├── components/
│   │   │   └── RegistrationForm.tsx # Interactive Captain-only multi-member island
│   │   └── pages/
│   │       ├── index.astro       # Landing page (Concept B recreation)
│   │       ├── register.astro    # Team registration page
│   │       └── admin.astro       # Minimal operations console
│   ├── public/                   # Static favicon and assets
│   ├── astro.config.mjs          # Astro configuration (React plugin)
│   ├── package.json              # Standalone dependencies
│   └── .env.example              # Frontend environment variables
│
├── backend/                      # Cloudflare Worker API (Hono + TypeScript)
│   ├── src/
│   │   ├── index.ts              # App entrypoint, middleware, and route mounting
│   │   ├── types.ts              # Zod validation schemas and TypeScript types
│   │   ├── crypto.ts             # Web Crypto HMAC-SHA256 signature verifier
│   │   ├── payments/
│   │   │   ├── types.ts          # Unified payment provider interface
│   │   │   ├── service.ts        # Payment gateway router & idempotency manager
│   │   │   ├── razorpay.ts       # Razorpay provider adapter
│   │   │   └── cashfree.ts       # Cashfree provider adapter
│   │   └── routes/
│   │       ├── config.ts         # Public event configuration & inspiration areas
│   │       ├── registrations.ts  # Captain registration, status check, webhooks
│   │       └── admin.ts          # Protected admin stats, list, config update, CSV export
│   ├── test/
│   │   └── backend.test.mjs      # Native Node test suite (100% offline mocks)
│   ├── package.json              # Standalone dependencies
│   ├── tsconfig.json             # Worker TypeScript configuration
│   ├── wrangler.jsonc            # Cloudflare Worker deployment manifest
│   └── .env.example              # Backend environment variables
│
├── supabase/                     # Dedicated Supabase CLI configuration and migrations
│   ├── config.toml               # Supabase CLI project configuration
│   └── migrations/
│       ├── 20261016000001_initial_schema.sql # Core schema, RLS policies, atomic functions
│       └── 20261016000002_seed_data.sql     # Edition 2026 configuration and 10 inspiration sparks
│
└── docs/                         # Specifications, audit, and verification reports
    ├── feature-matrix.md         # Full V1 vs V2 capability inventory & phase classification
    ├── architecture.md           # System topology, security, and data flow specifications
    ├── free-tier-limits.md       # Quotas, capacity analysis, and concurrency ceilings
    ├── BUG_ANALYSIS_SUMMARY.md   # Historical bug analysis and security fix reports
    └── screenshots/              # Real rendered screenshots from the V2 implementation
        ├── v2-desktop-1440.png    # Concept B Desktop (1440px viewport)
        ├── v2-mobile-390.png      # Concept B Mobile (390px viewport)
        └── v2-register-1440.png   # Captain Registration Page (1440px viewport)
```

---

## 3. Local Development & Setup

### Prerequisites

- **Node.js** 22.23.4 or newer
- **pnpm** 9.10.0

Run `pnpm install --frozen-lockfile` from the repository root. Run `pnpm check` for the Worker type check, production frontend build, SEO validation, Astro diagnostics, and Node test suites. Run `pnpm test:browser` with Chrome installed for the Playwright suite. It starts a local Astro server on port 4321 and mocks API responses in browser workflows. Run `pnpm test:db:isolated` with PostgreSQL installed to run the full SQL suite against a disposable local cluster with Supabase test roles. Use `VAYUTHON_TEST_PGPORT` if port 55432 is already in use.

Run `pnpm test:db` with a disposable PostgreSQL cluster listening on the `/tmp` socket. The local PostgreSQL role needs permission to create test databases and roles. This command checks that PostgreSQL is reachable before running the migration suites.

### 1. Backend Setup

```bash
cd backend

# Copy environment template
cp .env.example .env

# Run static type checking
pnpm run typecheck

# Execute automated tests
pnpm test

# Start local worker development server
pnpm run dev
# -> Worker API running at http://localhost:8787
```

### 2. Frontend Setup

```bash
cd frontend

# Copy environment template
cp .env.example .env

# Start local development server
pnpm run dev
# -> Astro preview running at http://localhost:4321

# Or create a production static build
pnpm run build
pnpm run preview
```

---

## 4. Verification & Testing

The V2 test suite validates all core registration logic, permission boundaries, duplicate submissions, signature verification, and admin authorization:

```bash
cd backend
node --test test/backend.test.mjs
```

### Test Results

```text
✔ V2 Worker Health Check returns healthy status (10.97ms)
✔ Event Config Route returns valid Concept B configuration (1.42ms)
✔ Registration Route rejects payload violating team size or missing captain (2.05ms)
✔ Registration Route rejects duplicate email in team members (1.45ms)
✔ Registration Route successfully creates team and participants atomically (2.03ms)
✔ Admin Route enforces Bearer token authentication (1.40ms)
ℹ tests 6
ℹ pass 6
ℹ fail 0
```

---

## 5. Environment Variables Reference

### Frontend (`v2/frontend/.env.example`)
| Variable | Description | Default / Example |
|---|---|---|
| `PUBLIC_API_URL` | Base URL for the V2 Cloudflare Worker API | `http://localhost:8787` |
| `PUBLIC_SITE_URL` | Canonical site URL | `http://localhost:4321` |

### Backend (`v2/backend/.env.example`)
| Variable | Description | Default / Example |
|---|---|---|
| `SUPABASE_URL` | Supabase Project URL | `https://your-project.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase Public Anonymous API Key | `sbp_anon_...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role Key (NEVER expose to client) | `sbp_service_...` |
| `ADMIN_SECRET_TOKEN` | Bearer token for accessing V2 operations API | `dev_secret_token_change_in_production` |
| `PAYMENT_GATEWAY_DEFAULT` | Active default payment provider (`razorpay` or `cashfree`) | `razorpay` |
| `RAZORPAY_KEY_ID` | Razorpay Sandbox/Live Key ID | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay Sandbox/Live Secret | `...` |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay Webhook HMAC secret | `...` |
| `CASHFREE_APP_ID` | Cashfree Sandbox/Live App ID | `TEST...` |
| `CASHFREE_SECRET_KEY` | Cashfree Sandbox/Live Secret Key | `cfsk_...` |
| `CASHFREE_WEBHOOK_SECRET` | Cashfree Webhook HMAC secret | `...` |
| `EMAIL_PROVIDER` | Application email provider (`zoho`, `zoho-cpaas`, `brevo`, `resend`, or `sendgrid`) | `zoho` |
| `ZOHO_SMTP_HOST`, `ZOHO_SMTP_USER` | Zoho Mail server and full mailbox address | `smtppro.zoho.in`, `vayuthonteam@genmitra.com` |
| `ZOHO_SMTP_PASS` | Cloudflare Worker secret containing the Zoho app password | Set using Wrangler |
| `BREVO_API_KEY`, `RESEND_API_KEY`, `SENDGRID_API_KEY` | Cloudflare Worker secret for the corresponding provider | Set the matching key |
| `FROM_EMAIL` | Verified sender for application emails | `vayuthon@genmitra.com` |

Razorpay checkout receives the publishable `RAZORPAY_KEY_ID` from the Worker when an order is created or resumed. Do not add the key secret or a separate Razorpay key to the frontend environment.

### Switch to Zoho Mail SMTP

1. In Zoho Mail, confirm the SMTP hostname under **Server Configuration Details** and generate an app password for the sending mailbox. Use the hostname Zoho lists for your account and data center. `smtppro.zoho.in` is the paid organization endpoint for India's data center. [Zoho SMTP settings](https://www.zoho.com/mail/help/zoho-smtp.html)
2. From `backend/`, run `npx wrangler secret put ZOHO_SMTP_PASS --env staging` and enter the app password at the prompt. In the matching environment in `backend/wrangler.jsonc`, set `EMAIL_PROVIDER` to `zoho`, add `ZOHO_SMTP_HOST` and `ZOHO_SMTP_USER`, and set `FROM_EMAIL` to the mailbox or one of its Zoho aliases. The Worker uses port 465 with implicit TLS. Run `npm run deploy:staging` and verify an application email. Repeat for `live` when ready.
3. In each matching Supabase project, enable **Authentication → Email → SMTP Settings**. Enter the Zoho host, port **587** for STARTTLS, the full mailbox username, an app password, and the authorized sender address. Save and verify delivery with a signup confirmation or password reset. [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

After applying the application email provider migration, use **Admin → Communications & Outreach → Email Delivery** to switch providers for an edition. Choose **Deployment default** to use the Worker's `EMAIL_PROVIDER` setting. When that setting is unset, the Worker checks for SendGrid, Resend, then Brevo API keys.

To enable **Zoho CPaaS API**, run `npx wrangler secret put ZOHO_SEND_MAIL_TOKEN --env staging` from `backend/` and enter the send-mail token. Repeat with `--env live` for production. The API uses `vayuthon@genmitra.com` by default. Set `ZOHO_CPAAS_FROM_EMAIL` in the Worker for a different authorized sender. Supabase Auth email transport is configured separately.

---

## 6. Database Deployment (When Authorized)

> [!WARNING]
> Database migrations must **only** be executed against the dedicated V2 Supabase project. Never run these scripts against the V1 database.

1. Ensure Supabase CLI is linked to your dedicated V2 Supabase project (`supabase link --project-ref <REF>`).
2. Deploy the canonical migrations from `supabase/migrations/`:
   - `supabase/migrations/20261016000001_initial_schema.sql` (Tables, indices, RLS policies, atomic registration procedure)
   - `supabase/migrations/20261016000002_seed_data.sql` (Edition 2026 configuration and 10 inspiration sparks)
   Via `supabase db push` or direct SQL Editor on the dedicated V2 instance.

---

## 7. Concept B Design Tokens

- **Paper White**: `#FAFAFC`
- **Deep Graphite**: `#0B0F19`
- **Builder Safety Orange**: `#FF5500`
- **Electric Indigo**: `#4F46E5`
- **Typography**:
  - Headlines: *Syne* (700 / 800)
  - Body & UI: *Plus Jakarta Sans* (400 / 500 / 600 / 700)
  - Monospace Data & Tags: *Fira Code* (400 / 500)
- **Grid**: Tactile 24px dot pattern with SVG radial gradient background.
- **Shadows**: 3px–4px solid offset shadows (`box-shadow: 4px 4px 0px #0B0F19`).

## Event & Website Feedback

The `/event-feedback` page supports anonymous feedback and optional contact sharing. Administrators can review responses, save internal notes, filter and export CSV, and open or close collection from **Feedback Inbox** in the dashboard. Apply the new feedback migration before deployment; collection starts closed. See [setup and verification](docs/event-feedback.md).

## Jury Rounds & Winners

Judging now uses separate floor and final rounds. Floor scores choose finalists; a shared final panel receives fresh scorecards, and only final scores determine the winner ranking. Administrators close rounds, confirm finalists, record decisions, lock winners, and publish results through **Jury Rounds & Winners**. Existing scorecards are preserved in a read-only legacy round. See the [organizer guide and migration notes](docs/jury-workflow.md).

### Joining a squad with a team code

- Captains open **Team Details → Team invitations** to generate, regenerate, or disable a code and approve/reject requests. Regeneration invalidates the old code; disabling stops new requests. Pending requests remain available for review.
- Existing teammates can copy the current code in Team Details, but cannot change it or review applicants.
- A signed-in builder without a team opens **Squad → Have a team code?**, previews the team, provides their participant details, and requests to join. They can refresh or cancel their request. Only one pending request is allowed per event.
- Approval adds the participant atomically, subject to the event registration window and roster limit. Personal consent remains pending; the member confirms through My Privacy or receives a consent link from the captain.
- Joining by code never moves an existing member, creates a payment, or adjusts a fee. Existing members use the captain-managed transfer flow described below. Paid per-participant fee adjustments require event staff. Existing per-team payment status remains in effect.

Release prerequisite: apply `supabase/migrations/20261104032042_team_join_codes.sql` before deploying the updated API and frontend. The join API requires the configured Supabase database; it fails closed in mock-only mode. Database verification uses a disposable local PostgreSQL database (`node --test backend/test/team-join-db.test.mjs`) and never linked production credentials.

### Captain team management

Team Details includes a collapsible **Manage team** panel. Captains can update the team name, registered challenge and track; remove a teammate; propose captaincy handover; or request a member move using the destination team's join code.

A handover completes only when the proposed adult captain accepts with confirmed personal consent and an adult declaration in My Privacy. The previous captain remains a regular team member; the old join code is disabled. A member transfer keeps the person on the source roster until they accept and the destination captain approves. The existing participant ID, consent and guardian history are retained; entry/confirmation links are rotated or invalidated. Source minimum size and destination capacity are checked again when approving.

Changes close with registration and require staff assistance after attendance or competition records exist. Track changes with assigned staff, removal of minors with guardian records, and paid per-participant roster changes also require staff. Removing a member preserves their login and consent ledger and issues no refund. Team payments remain attached to their original teams. Management actions are recorded in a server-only audit table.

Release prerequisite: apply `supabase/migrations/20261104033405_captain_team_management.sql` after the team-join migration, before deploying the updated API/frontend. Tests replay the full migration history locally; no production migration is applied by these tests.

### Notify search engines of public page updates

IndexNow is available through `pnpm indexnow`. Preview changed paths with `pnpm indexnow /leaderboard/ /colleges/`; after deploying those changes, add `--submit` to notify search engines. See [IndexNow setup and usage](docs/indexnow.md).

Apply `supabase/migrations/20261123000001_atomic_payment_confirmation.sql` before deploying the Worker that uses atomic gateway and on-site payment confirmation.
