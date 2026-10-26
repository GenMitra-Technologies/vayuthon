# VAYUTHON Email Templates & Supabase Integration Guide

This directory contains the production email templates for **VAYUTHON 2026**, built according to the **Concept B ("Open Innovation / Builder Movement")** design system and strictly verified against the project's actual live authentication architecture.

---

## 1. Architectural Verification & Flow Analysis

### Why the Flow is 100% Link-Based (`{{ .ConfirmationURL }}`)
1. **Frontend Verification Mechanism**:
   - The application does **not** have an OTP input form on `/login` or `/register`.
   - Instead, the project implements a global auth hash listener in `frontend/src/layouts/Layout.astro` (lines 524–661).
   - When a user clicks `{{ .ConfirmationURL }}`, Supabase Auth verifies the token on the server and redirects the browser back to `https://vayuthon.genmitra.com/#access_token=...&refresh_token=...&type=...`.
   - `Layout.astro` intercepts the hash fragment, extracts `access_token`, saves it into `localStorage.setItem('vayuthon_token', accessToken)`, and displays a contextual confirmation toast/modal:
     - `type=signup`: "🎉 Email Verified Successfully! Your builder account is active."
     - `type=invite`: "🎉 Invitation Confirmed! Your builder account is active."
     - `type=magiclink`: "⚡ Signed In via Magic Link! Connecting to your dashboard..."
     - `type=recovery`: "🔑 Password Reset Link Verified. Please update your password in settings."
     - `type=email_change`: "📧 Email Change Confirmed! Your new email address is verified."
   - The user is then automatically routed to their role-specific dashboard (`/dashboard#squad`, `/dashboard#admin`, etc.).

2. **Why Standalone `{{ .Token }}` Was Removed from Confirmation, Invite, and Recovery**:
   - If an email displays a prominent 6-digit code like `849201` alongside instructions saying *"Enter 6-digit verification code"*, users open the website, search for a place to enter the code, cannot find one, and get stuck.
   - For `Confirm sign up`, `Invite user`, `Magic link`, `Change email`, and `Reset password`, the **only valid live action is clicking the button or URL (`{{ .ConfirmationURL }}`)**.
   - The only template that uses `{{ .Token }}` is **Reauthentication** (`reauthentication.html`), because Supabase GoTrue specifically emits a reauth security challenge code.

3. **Backend Registration vs. Email Confirmation**:
   - In `backend/src/services/supabase.ts` (line 1251), spot registrations via `/api/auth/register` utilize `auth.admin.createUser({ ..., email_confirm: true })` so captains are not blocked before completing squad payments.
   - Email templates are sent when:
     - Email confirmations are enabled in the Supabase Cloud dashboard (`jqngpyvqzpkwrretqheg`).
     - An admin or squad captain invites a member (`invite-user`).
     - A user requests a passwordless magic link (`magic-link-or-otp`).
     - A user requests a password reset (`reset-password`).
     - A user requests to change their primary email (`change-email-address`).

---

## 2. Supabase Dashboard Auth Templates

Your Supabase project ID is: **`jqngpyvqzpkwrretqheg`**

Visit each link below, set the **Subject**, and paste the **HTML Body** from `supabase/templates/`:

| # | Template Name | Supabase Dashboard URL | Template File | Recommended Subject | Primary Live Variable |
|---|---------------|------------------------|---------------|---------------------|-----------------------|
| 1 | **Confirm sign up** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/confirm-sign-up) | [`supabase/templates/confirmation.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/confirmation.html) | `Confirm your VAYUTHON Account — Verify Email` | `{{ .ConfirmationURL }}` |
| 2 | **Invite user** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/invite-user) | [`supabase/templates/invite.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/invite.html) | `You've been invited to join VAYUTHON 2026` | `{{ .ConfirmationURL }}` |
| 3 | **Magic link or OTP** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/magic-link-or-otp) | [`supabase/templates/magic_link.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/magic_link.html) | `Your VAYUTHON Sign-In Link` | `{{ .ConfirmationURL }}` |
| 4 | **Change email address** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/change-email-address) | [`supabase/templates/email_change.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/email_change.html) | `Confirm Your New Email Address — VAYUTHON` | `{{ .ConfirmationURL }}`, `{{ .NewEmail }}` |
| 5 | **Reset password** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/reset-password) | [`supabase/templates/recovery.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/recovery.html) | `Reset Your VAYUTHON Password` | `{{ .ConfirmationURL }}` |
| 6 | **Reauthentication** | [Supabase Link](https://supabase.com/dashboard/project/jqngpyvqzpkwrretqheg/auth/templates/reauthentication) | [`supabase/templates/reauthentication.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/reauthentication.html) | `Confirm Reauthentication — VAYUTHON Security Code` | `{{ .Token }}` |

---

## 3. Security Notification & Transactional Templates

| Template Name | Template File | Subject | Purpose |
|---------------|---------------|---------|---------|
| **Password Changed** | [`supabase/templates/password_changed.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/password_changed.html) | `Your VAYUTHON password has been changed` | Alerts user when their password was modified. |
| **Email Changed** | [`supabase/templates/email_changed.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/email_changed.html) | `Your VAYUTHON email address has been changed` | Alerts original email address when primary address changes. |
| **Team Registration Confirmed** | [`supabase/templates/team_registered.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/team_registered.html) | `You're in! Team Registration Confirmed — VAYUTHON 2026` | Sent to captain and squad members upon ticket payment. |
| **Submission Received** | [`supabase/templates/submission_received.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/submission_received.html) | `Project Submission Received & Stamped — VAYUTHON 2026` | Sent when project deliverables or checkpoints are submitted. |
| **Master Base Template** | [`supabase/templates/base_template.html`](file:///Users/praneeth/Downloads/Projects/vayuthon/supabase/templates/base_template.html) | `VAYUTHON Email Master Template` | Reusable starter boilerplate for any new emails. |

---

## 4. Redirect URL Configuration

In Supabase Auth settings, the redirect URLs allow-list must include:
- `https://vayuthon.genmitra.com` (Production website)
- `https://vayuthon.pages.dev` (Cloudflare Pages deployment)
- `http://localhost:4321` (Astro local development)
- `http://127.0.0.1:4321` (Local IP development)
