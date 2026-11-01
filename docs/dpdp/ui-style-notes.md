# DPDP consent UI style notes

## Shared rules

- Use the existing VAYUTHON palette: ink `#0B0F19`, orange `#FF5500`, slate borders, white cards, and the existing squared shadow treatment.
- Use `Space Grotesk` for headings, `Inter` for body/actions, and `JetBrains Mono` only for compact labels, statuses, and operational metadata.
- Keep consent decisions visually distinct: required information uses an orange left accent; optional sharing remains visibly optional and unchecked by default.
- Use one primary orange action per decision surface. Secondary/cancel actions use white/slate treatment. Buttons need a 40 px minimum height and a visible keyboard focus ring.
- On screens at or below 560 px, make modal actions equal-width and use a full-height sheet with safe-area padding and an independently scrolling notice.
- Keep status feedback neutral for pending confirmation. Use red only for errors or ineligibility, never to imply a consent choice is a failure.

## U2 inventory — existing consent UI

| Surface | Current location | Current state | Visual follow-up when touched |
| --- | --- | --- | --- |
| Entry scanner age choices | `VolunteerScanner.tsx` | Built: adult, 13–17, and under-13 buttons appear after a scan. | Use three stacked choice cards on mobile; reserve amber for the in-person age check and red for under-13 ineligibility. |
| Paper-form approval | `DeskConsent.tsx` | Built: staff select an ID type, record parent-form receipt, and may record a no-photo sticker. | Group each minor in a bordered operational card; keep ID type and action buttons together. Do not display or request ID numbers. |
| Parent call workflow | — | Not built yet: no UI records or guides a parent phone call. | If added, use a separate staff-only status panel. Do not add a phone field or any new verification behaviour without a separate product/security scope. |
| Admin minor counts | `AdminConsentPanel.tsx` | Built: minor, parent-form verified, and under-13 totals plus filters are rendered. | Use a compact metric row above filters; preserve the current labels and role-gated data access. |

This document is intentionally visual-only. It does not define consent wording, validation, ledger writes, eligibility, or retention rules.

## Verified V2 implementation rules

- Resolve palette and fonts through global CSS variables; avoid duplicating hex values in consent styles. Use the existing `btn-builder-orange` / `btn-builder-white` classes. Use ink text on orange in consent actions to meet AA for normal-size text.
- Reset global `section`, `header` and `footer` styling inside dialogs. Keep the header/footer outside the scrolling notice and reserve room for the scroll cue.
- Use a native modal dialog in a body portal for top-layer placement and browser focus containment. Preserve each caller's cancel callback; the member caller dismisses locally to a neutral participation message without submitting consent.
- Use English only throughout the consent UI and parent form. Do not add language toggles, translated copy or language-specific font downloads.
- Print parent forms on A4 with 16mm margins, black on white, without site chrome; keep each paragraph/field group together.
