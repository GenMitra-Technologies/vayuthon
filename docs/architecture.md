# VAYUTHON V2 — System Architecture & Design Specification

## 1. Architectural Philosophy

VAYUTHON V2 is engineered as a lean, resilient, free-tier-compatible platform for a high-intensity, 24-hour Open Innovation Hackathon.

Unlike V1, which accumulated architectural complexity (Next.js server-side CMS, multi-step invite wizards, and multi-tier RBAC tables), V2 adheres to:
1. **Separation of Concerns**: Astro for static content delivery, Cloudflare Workers + Hono for low-latency API logic, and Supabase for transactional data integrity.
2. **Static-First Performance**: Public event content is fully pre-rendered to HTML to provide instant page loads, zero database strain, and flawless SEO.
3. **Atomic Operations**: Critical multi-record operations (such as captain-only registration with 1–5 participant profiles) execute in a single atomic database transaction.
4. **Cloudflare Free-Tier Compliance**: API routing and validation designed to execute comfortably within the 10ms CPU limit of the Workers Free Tier.

---

## 2. System Topology

```text
[ Client Browser (Desktop 1440px / Mobile 390px) ]
         │
         ├─── Static Assets & HTML ───► [ Cloudflare Pages: Astro Static Frontend ]
         │
         └─── JSON API Requests ─────► [ Cloudflare Workers: Hono TypeScript API ]
                                                   │
                                                   ├── (Supabase Data API / REST)
                                                   ▼
                                        [ Supabase PostgreSQL (RLS) ]
                                                   ▲
                                                   │ Webhook Verification
                                        [ Razorpay / Cashfree APIs ]
```

---

## 3. Subsystem Breakdown

### 3.1. Frontend (`v2/frontend/`)
- **Framework**: [Astro](https://astro.build/) in static output mode (`output: 'static'`).
- **Styling**: Vanilla modern CSS with CSS variables enforcing the exact Concept B visual system:
  - Canvas: `#FAFAFC` (Paper White)
  - Typography: `#0B0F19` (Deep Graphite)
  - Primary Accent: `#FF5500` (Builder Safety Orange)
  - Secondary Accent: `#4F46E5` (Electric Indigo)
  - Fonts: Google Fonts (*Syne*, *Plus Jakarta Sans*, *Fira Code*)
  - Visual Texture: 24px tactile dot grid with 3px–4px offset box shadows.
- **Client Scripts**: Pure semantic HTML forms with minimal vanilla JavaScript or focused React islands for dynamic form state.

### 3.2. Backend (`v2/backend/`)
- **Runtime**: Cloudflare Workers.
- **Framework**: [Hono](https://hono.dev/) with TypeScript.
- **Router Layout**:
  - `/api/health` — Liveness & readiness probes.
  - `/api/config` — Public event & edition configuration.
  - `/api/registrations` — Captain-only atomic registration endpoint.
  - `/api/payments/create-order` — Order initialization for Razorpay/Cashfree.
  - `/api/payments/verify` — Client checkout signature verification.
  - `/api/payments/webhook/:provider` — Idempotent webhook handler with HMAC SHA-256 verification.
  - `/api/admin/*` — Protected management endpoints. `backend/src/routes/admin.ts` applies shared bearer authorization and mounts the domain routers. Route-specific restrictions remain in the domain modules.
- **Validation**: Strict schema enforcement using [Zod](https://zod.dev/).

| Admin workflow | Route module |
| --- | --- |
| Squad roster, table and staff assignments, and participant exports | `admin-roster.ts` |
| Accounts, roles, and delegated grants | `admin-accounts.ts` |
| Unpaid registrations, waitlist, and reminders | `admin-registration-follow-up.ts` |
| Visitor lists and collections, food and swag redemptions | `admin-event-operations.ts` |
| Coordinator tasks, workstreams, and incident updates | `admin-coordinator-operations.ts` |
| Complaint triage and coordinator action history | `admin-complaints.ts` |
| Coupons and plan upgrades | `admin-finance.ts` |
| Submission review, judge assignments, results, and certificates | `admin-judging.ts`, `jury-workflow.ts` |
| Stages, audience voting, and presentation scoresheets | `admin-presentation.ts` |
| Schedule, prizes, sponsors, rules, and announcements | `admin-content.ts` |
| College directory, partner requests, and published contacts | `admin-colleges.ts` |
| College rankings, audit, and institutional awards | `admin-college-rankings.ts` |
| Referral and ambassador management | `admin-referrals.ts` |
| Traffic and registration attribution | `admin-attribution.ts` |
| Event configuration | `admin-event-settings.ts` |

### 3.3. Database & Auth (`v2/database/`)
- **Engine**: PostgreSQL 15+ hosted on Supabase.
- **Security**: Row Level Security (RLS) enabled on all tables.
- **Core Entities**:
  - `event_config`: Dynamic operational parameters (dates, fees, fee unit, team size, prize state).
  - `teams`: Registered team identities, project titles, selected medium (Software, Hardware, Hybrid), payment status.
  - `participants`: Individual student profiles (name, email, phone, college, degree, graduation year, captain flag).
  - `payments`: Transaction ledger tracking order IDs, payment IDs, amounts, currencies, providers, and webhook audit trails.
  - `inspiration_areas`: 10 optional prompt domains.

---

## 4. Key Workflows

### 4.1. Captain-Only Team Registration
1. Captain fills a unified single-page registration form containing team details and all 1–5 member profiles.
2. Client submits payload to `POST /api/registrations`.
3. Worker validates Zod schema (checks team size, email formats, and duplicate emails within the squad).
4. PostgreSQL function `create_team_with_participants()` executes atomically:
   - Inserts team record.
   - Inserts all participant records.
   - Links captain to the team.
   - Creates a pending payment record if registration fee > 0.
5. Returns team ID and payment checkout details.

### 4.2. Dual Payment Gateway Integration
1. Server-side order creation (`POST /api/payments/create-order`) validates configured fee and calls either Razorpay (`/v1/orders`) or Cashfree (`/pg/orders`).
2. Client completes payment via gateway checkout modal.
3. Gateway triggers webhook to `/api/payments/webhook/:provider`.
4. Hono Worker validates HMAC-SHA256 signature using `crypto.subtle`.
5. On successful signature, database atomically marks payment as `SUCCESS` and team status as `CONFIRMED`. Idempotency key prevents duplicate processing.

---

## 5. Security & Isolation Invariants

- **V1 Separation**: V2 uses completely independent package manifests, schemas, and endpoints. No V1 code or database tables are referenced.
- **Secret Isolation**: Supabase service-role keys and payment gateway secrets exist exclusively in Worker environment variables, never sent to clients.
- **Tamper Resistance**: Pricing and fee calculations are executed strictly server-side based on database configuration.
