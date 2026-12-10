# Showcase Registration Management

Showcase Management is available only to a signed-in Super Admin under
**Advanced Settings → Showcase Management**. It does not create real squad
registrations or accounts. It does not use the payment gateway, issue official
invoices, send messages, or change event counts and operations.

## Run a presentation

1. Create individual showcase squads or import a JSON array of synthetic records.
2. Review the live and showcase counts separately. Use the squad preview to
   verify the simulated registration timeline, payment, and accommodation.
3. Under presentation settings, choose **Combined Presentation** or
   **Showcase Only**. **Live Only** is the default. Keep the audience to Super
   Admin, or choose signed-in administrators who already have Admin access.
4. Open **Showcase Presentation**, or use **Open demo** from the equivalent
   live admin area. The demo uses the dashboard's familiar Overview, Squads,
   Accounts, and Payments layouts. In Combined mode each section has one
   combined list or total and a visible session notice. Payment totals in
   that view are presentation totals, not revenue or reconciliation.
   Switching back to the normal admin workspace shows genuine data only.
5. Use **Disable showcase visibility** when finished. The server stops serving
   synthetic records once the setting is saved. Details already displayed in a
   viewer are cleared on the next session recheck. Settings changes and record
   writes are recorded in Showcase Management's audit history.

The presentation's live projection excludes member and captain contacts,
credentials, unmasked account identifiers, gateway references, official
invoices and operational actions. Only synthetic records have simulated
receipts and timelines. Do not enter
actual participant information in Showcase Management.

## JSON import

Use a unique `SHOWCASE-` ID and exactly one captain. Omit emails and mobile
numbers to generate non-routable samples. Registration and payment dates
use ISO 8601. If a squad did not apply for accommodation, omit
`accommodation` or use `{"status":"not_applied"}`.
The server computes fees and eligibility from the configured package and spot
registration setting; do not include amounts or invoice numbers in the input.

```json
[
  {
    "squadId": "SHOWCASE-EXAMPLE",
    "teamName": "Sample Transit Lab",
    "registeredAt": "2026-12-08T10:30:00+05:30",
    "status": "confirmed",
    "institution": "Example Institute",
    "track": "software",
    "problemStatement": "Make campus shuttle arrivals easier to predict.",
    "projectTitle": "Sample Shuttle Tracker",
    "members": [
      {
        "name": "Sample Captain",
        "role": "captain",
        "completed": true
      }
    ],
    "planId": "team_pass",
    "registrationKind": "regular",
    "paymentStatus": "paid",
    "paymentDate": "2026-12-08T10:35:00+05:30"
  }
]
```
