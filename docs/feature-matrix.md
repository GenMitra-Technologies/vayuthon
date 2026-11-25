# VAYUTHON V2 — Capability Inventory & Feature Matrix

## 1. Executive Summary

This feature matrix documents the capability inventory of the VAYUTHON hackathon platform, auditing existing V1 subsystems against the core requirements for the V2 Open Innovation release.

In accordance with architectural principles:
- **Core Priority**: Deliver an authentic Open Innovation experience (unrestricted problem selection, freedom of software/hardware/hybrid mediums, and the 10 optional inspiration areas).
- **Architecture Philosophy**: Lean, reliable, free-tier compatible (Astro static frontend on Cloudflare Pages, single Hono API worker, Supabase PostgreSQL with RLS).
- **Simplification**: Eliminate overengineered enterprise RBAC/CMS abstractions from V1 and adopt a direct, atomic captain-only registration flow.

---

## 2. Classification Definitions

- **Required for V2 Launch**: Mandatory for the immediate registration, discovery, payment, and administrative operational cycle.
- **Suitable for Later V2 Phase**: Real capabilities needed during subsequent tournament phases (e.g., project submission deadline day, on-site live check-in, jury scoring). Designed cleanly into the V2 data model and deferred from the immediate initial launch window.
- **Not Required for Current Event**: Complex, non-essential, or obsolete subsystems from V1 that added high cognitive overhead without meeting real open-innovation needs.

---

## 3. Capability Evaluation Matrix

| Domain / Capability | V1 Implementation State | V2 Classification | Technical Scope & Rationale in V2 |
| :--- | :--- | :--- | :--- |
| **1. Public Event Information & Rules** | Next.js server components with complex CMS store | **Required for V2 Launch** | **Astro Static Site**: High performance, zero hydration cost for public content, semantic HTML, mobile-responsive Concept B design (*"These are inspiration areas, not restrictions"*). |
| **2. Dynamic Event & Edition Configuration** | Database table with hardcoded fallback fixtures | **Required for V2 Launch** | **V2 DB Table `event_config`**: Feeds API for dates, fees, fee unit, team size (1–5), phase status, and prize disclosure without code edits. |
| **3. Captain-Only Team Registration** | 5-step wizard with email invitations & member acceptance tokens | **Required for V2 Launch** | **Simplified Single-Action Form**: Captain enters team details and all 1–5 participant profiles atomically in one transaction. No invite tokens or mandatory individual signups. |
| **4. Participant Records & Eligibility** | Split tables across user profiles and membership rows | **Required for V2 Launch** | **Normalized `participants` Table**: Captures college, degree, phone, roll number, and captain consent flag atomically tied to the team. |
| **5. Payment Processing & Gateways** | Dual providers (Razorpay & Cashfree) with HMAC signatures | **Required for V2 Launch** | **Unified Payment Service**: Small provider adapters for Razorpay & Cashfree. Server-side order creation, HMAC signature verification, idempotent webhooks, sandbox-first. |
| **6. Minimal Administration Area** | Large enterprise panel with 18+ subpages | **Required for V2 Launch** | **Focused Hono Admin API & Dashboard**: View/filter registrations, verify payment statuses, toggle event phases, update event settings, secure CSV exports. |
| **7. 10 Inspiration Sparks Presentation** | Stored as rigid "tracks" with mandatory assignment | **Required for V2 Launch** | **Optional Sparks**: Displayed purely as idea prompts. No mandatory theme dropdown or restriction during registration. |
| **8. QR Pass & On-Site Check-in** | Dynamic checkpoints, camera scanner, and access passes | **Suitable for Later V2 Phase** | **Post-Registration Phase**: Generates verifiable JWT/QR access badges for on-site physical check-in at Chalapathi University closer to event date (October 2026). Schema accommodates `checked_in_at` timestamps. |
| **9. Project / Prototype Submission** | Git repo URL, demo video, hardware spec sheets | **Suitable for Later V2 Phase** | **Hackathon Day (Sprint Phase)**: Submission endpoint for repo URL, demo link, and hardware safety clearance notes. Activation gated by event phase. |
| **10. Evaluator / Jury Scoring & Results** | Rubric matrix, multi-judge evaluation tables | **Suitable for Later V2 Phase** | **Demo Day Phase**: Jury scoring API against technical execution, utility, and demo quality. |
| **11. Certificates Generation & Delivery** | Canvas-based PDF generator | **Suitable for Later V2 Phase** | **Post-Event Phase**: Automated certificate rendering after Grand Jury results are locked. |
| **12. Visitor / Audience Voting** | Real-time Supabase voting counters | **Not Required for Current Event** | Excluded to prevent bot abuse and maintain focus on technical jury evaluation. |
| **13. Enterprise CMS & Multi-Tier RBAC** | Complex page block builder, audit log schemas | **Not Required for Current Event** | Replaced with clean database configuration and straightforward admin authorization. |
| **14. Teammate Invite & Acceptance Workflow** | Complex token generation, invitation emails, expiry timers | **Not Required for Current Event** | Fully replaced by the streamlined Captain-Only registration model. |

---

## 4. Phase-Gated Rollout Strategy

```mermaid
graph TD
  A["Phase 1: V2 Launch (Current)"] --> A1["Concept B Public Site (Astro)"]
  A --> A2["Event Configuration API"]
  A --> A3["Captain-Only Team Registration"]
  A --> A4["Dual Payment Adapters (Razorpay + Cashfree)"]
  A --> A5["Minimal Admin Dashboard"]

  B["Phase 2: Sprint & On-Site Setup"] --> B1["QR Check-in & Badge Verification"]
  B --> B2["Project Submission Portal"]

  C["Phase 3: Finale & Post-Event"] --> C1["Jury Scoring System"]
  C --> C2["Results Announcement & Certificates"]

  style A fill:#EEF2FF,stroke:#4F46E5,stroke-width:2px;
  style B fill:#FFF1EB,stroke:#FF5500,stroke-width:2px;
  style C fill:#F1F5F9,stroke:#64748B,stroke-width:2px;
```

---

## 5. Verification Checklist for V2 Launch

- [x] Concept B exact visual styling (Paper White `#FAFAFC`, Deep Graphite `#0B0F19`, Builder Orange `#FF5500`, Electric Indigo `#4F46E5`).
- [x] Exact phrasing: *"These are inspiration areas, not restrictions. Bring any problem worth solving."*
- [x] Captain-only atomic registration endpoint (`POST /api/registrations`).
- [x] Both Razorpay and Cashfree provider adapters with HMAC signature validation.
- [x] RLS policies and server-side authorization for admin endpoints.
- [x] Zero dependency or modification to V1 application files.

## Admin consent workflows

| Task | Dashboard destination |
| --- | --- |
| Record in-person adult consent or parent approval, review minor approval counts, or look up a participant | **Registration → Desk Consent** |
| Follow up on a specific squad | **Registration → Squads → squad details → Open squad in Desk Consent**. The desk search opens prefilled with the squad ID. |
| Continue from a blocked scanner entry | Use **Send to Onboarder desk** on the scanner to open the participant in Desk Consent. |

Desk Consent verifies access for onboarders, coordinators, admins, and super admins. The legacy admin consent component has no dashboard entry. Its replacement confirmation link action remains separate from the active desk workflow.
