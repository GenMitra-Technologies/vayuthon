# SEO & Content Action Items for Site Owner (TODO_OWNER)

This document tracks all missing facts, pending operational confirmations, and owner decisions identified during the content consistency and SEO audit for **VAYUTHON 2026** (hosted at Chalapathi University, Mothadaka, Guntur, AP by GenMitra Innovations LLP).

---

## 1. Registration Timeline & Status
- **`TODO_OWNER: REGISTRATION_OPEN_DATE`**:
  - *Current Status*: Registration is currently marked as opening soon (status: `To be announced`).
  - *Action Required*: Confirm the official date and time when squad registrations open (e.g., `2026-11-15T09:00:00+05:30`). Once confirmed, update `eventData.registration.opensAt` in `frontend/src/data/event.ts` and runtime backend config.
  - *Public Copy Rule*: The public site displays "Registration opens soon" / "Registration Starts Soon" and disables the register button until this timestamp is active. Never display an unconfirmed date or broken countdown.

## 2. Event Times & Schedule
- **`TODO_OWNER: EVENT_EXACT_TIMINGS`**:
  - *Current Status*: The event date is confirmed as **Saturday 19 Dec 2026 to Sunday 20 Dec 2026**. The format is confirmed as a "24-hour sprint (Sat morning to Sun morning), followed by finale and awards".
  - *Action Required*: Provide exact check-in start time, kickoff keynote time, and Sunday awards ceremony conclusion time.
  - *Public Copy Rule*: Kept as "Saturday morning to Sunday morning (24-hour non-stop sprint + valedictory ceremony)".

## 3. Accommodation Policy
- **`TODO_OWNER: ACCOMMODATION_CONFIRMATION`**:
  - *Current Status*: Accommodation is NOT guaranteed.
  - *Action Required*: Confirm whether Chalapathi University or GenMitra Innovations LLP will provide dormitory or hostel accommodation for outstation teams, or if teams must arrange their own lodging in Guntur/Vijayawada.
  - *Public Copy Rule*: Live site copy states: *"Accommodation details, if any, will be announced separately."* All misleading phrases like "free accommodation" or "Venue & Stay" have been strictly removed.

## 4. Prize Amounts & Bounties
- **`TODO_OWNER: PRIZE_AMOUNTS`**:
  - *Current Status*: Spot Cheques on stage for 1st, 2nd, and 3rd Place squads + exclusive Paid Internship for 1st Place + one Special Prize revealed on stage. Exact numerical cash amounts are kept unannounced.
  - *Action Required*: Provide exact INR cash prize pool breakdown (e.g., 1st Prize ₹X, 2nd Prize ₹Y, 3rd Prize ₹Z) if they should be made public prior to kickoff.
  - *Public Copy Rule*: The navigation item is simplified to "Prizes", and copy refers to "Spot Cheque Awards" without fabricating unverified prize amounts.

## 5. Lab Facilities & Hardware Restrictions
- **`TODO_OWNER: LAB_FACILITIES_CONFIRMATION`**:
  - *Current Status*: Confirmed facilities: table power outlets (squads must bring extension strips), campus Wi-Fi, desk seating, workspace hall.
  - *Action Required*: Confirm whether specialized facilities (dedicated soldering benches, fume extractors, 3D printing stations, outdoor drone flight cages) will be provisioned by the university lab.
  - *Public Copy Rule*: Unverified claims regarding "soldering zones" and "drone flight cages" have been removed from the public homepage until official facility clearance is provided.

## 6. Fresh Graduate Eligibility
- **`TODO_OWNER: ELIGIBILITY_BATCH_CUTOFF`**:
  - *Current Status*: Aligned to allow enrolled college students (UG/PG/Diploma/PhD) as well as fresh graduates from **Batch of 2024 onwards**.
  - *Action Required*: Confirm if older batches (e.g., 2023) or working professionals may participate as squad members.

---

## Post-Event Lifecycle Plan (December 2026 onwards)
- **Do NOT delete or redirect `https://vayuthon.genmitra.com/` after 20 Dec 2026.**
- Update `eventStatus` in the Event Schema to `https://schema.org/EventCompleted`.
- Add an on-page banner: *"VAYUTHON 2026 has concluded! Check out the winner showcase and verified credentials."*
- Keep all certificate verification links (`/verify?id=...`) permanently active.
- Prepare the domain for VAYUTHON 2027 announcements while preserving SEO equity and backlinks.
