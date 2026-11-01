# Consent UI visual comparison

## Capture method

Playwright + installed Google Chrome, viewport height 900 px. Before: 390 and 1280 px; after: 390, 768 and 1280 px. Screenshots in `ui-screens/`. Browser routes intercept **all API requests**, including same-origin requests, using synthetic `example.test` participants. No live backend, account, database or email is used. Google Fonts is permitted; other external hosts are blocked. Scanner camera module is replaced in the browser with a synthetic decoded pass; this checks rendered staff feedback, not camera hardware. `/register` redirects into authenticated `/dashboard?action=register`; member screenshots use the deployed shell `/confirm/member/` with a synthetic confirmation response.

## Reference versus consent surfaces

| Consent screen | Reference beside it | Concrete before mismatch | Intended correction |
| --- | --- | --- | --- |
| Registration modal | `before-register-step1-*`, dashboard registration card | Global section padding produces a large blank top region; header inherits sticky-page styling; 13px copy and 12px buttons are smaller than 14px project actions; 1px border/6px orange shadow differ from card/button treatment; no language switch, fade or scroll cue; mobile sheet leaves screen space unused and lacks safe-area padding; hard-coded palette duplicates global tokens. | Reset section/header styles locally; use token fonts, 14px body, 8px project buttons and ink card border/shadow; restore language control; add scroll cue/fade and full-height phone sheet. |
| Signup modal | `before-login-*`, signup form | Same shared modal mismatches; foreground actions are visibly flatter and smaller than the signup primary action behind them; checkbox has no matching control focus treatment. | Apply shared modal correction and existing primary/secondary classes; style native optional checkbox consistently. |
| Member confirmation | Home/login typography and cards | Same modal mismatches; shell uses a thinner border and different 3px shadow; loading text is unstyled; error/success spacing differs from form alerts. Existing cancel callback sets an error but keeps the member modal mounted. | Align shell and status presentation. Preserve callback behavior; document that Escape cannot dismiss this caller without a behavior change. |
| My Privacy | Dashboard Profile card and 13–14px description/control text | Unstyled 24px h2, 16px paragraphs then 12px notice and 11px timestamps; bare Save/Confirm buttons; global section padding adds unnecessary vertical space; no section separator from the profile below; statuses are bare text. | Compact local section reset, display heading, consistent body/metadata scale, shared buttons and status treatment, bottom divider. |
| Scanner consent note | Dashboard staff panels and neutral status metadata | Successful check-in and pending consent appear together in a green success box; pending consent inherits success emphasis rather than neutral operational wording. | Preserve exact message and handlers; use a neutral token-based feedback panel for scan result. |
| Parent form | Login card / page display headings | Arial body, default print button, no ink border/shadow, dense uninterrupted paragraphs, long blank lines wrap awkwardly on phones; Telugu relies on system font; print retains site navigation/footer and background grid, no A4 margins or break protection. | Token card/type/button, responsive field grouping, Telugu fallback, scoped A4 black-on-white print rules hiding page chrome and avoiding section breaks. |

Reference header/footer differences are intentional: authenticated dashboard screens retain their workspace chrome; public confirmation and parent form retain public navigation on screen. No header/footer should appear in a printed parent form.

## Scope boundaries

V2 explicitly requests Telugu and keyboard containment, superseding the earlier removal of Telugu. Focus containment, focus restoration and scroll cues affect dialog presentation only; consent payloads, default-off optional sharing, existing read gate, validation and server code remain unchanged. No new operational UI is added. Parent-form legal-review wording is retained because this pass does not approve legal text.

## Verification

Pending V2/V3. Screenshots demonstrate presentation with synthetic responses, not live authentication, persistence or eligibility.
