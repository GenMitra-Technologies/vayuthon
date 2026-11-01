# Consent UI visual comparison

## Capture method

Playwright + installed Google Chrome, viewport height 900 px. Before: 390 and 1280 px; after: 390, 768 and 1280 px. Screenshots in `ui-screens/`. Browser routes intercept **all API requests**, including same-origin requests, using synthetic `example.test` participants. No live backend, account, database or email is used. Google Fonts is permitted; other external hosts are blocked. Scanner camera module is replaced in the browser with a synthetic decoded pass; this checks rendered staff feedback, not camera hardware. `/register` redirects into authenticated `/dashboard?action=register`; member screenshots use the deployed shell `/confirm/member/` with a synthetic confirmation response.

## Reference versus consent surfaces

| Consent screen | Reference beside it | Concrete before mismatch | Intended correction |
| --- | --- | --- | --- |
| Registration modal | `before-register-step1-*`, dashboard registration card | Global section padding produces a large blank top region; header inherits sticky-page styling; 13px copy and 12px buttons are smaller than 14px project actions; 1px border/6px orange shadow differ from card/button treatment; no fade or scroll cue; mobile sheet leaves screen space unused and lacks safe-area padding; hard-coded palette duplicates global tokens. | Reset section/header styles locally; use token fonts, 14px body, 8px project buttons and ink card border/shadow; add scroll cue/fade and full-height phone sheet. |
| Signup modal | `before-login-*`, signup form | Same shared modal mismatches; foreground actions are visibly flatter and smaller than the signup primary action behind them; checkbox has no matching control focus treatment. | Apply shared modal correction and existing primary/secondary classes; style native optional checkbox consistently. |
| Member confirmation | Home/login typography and cards | Same modal mismatches; shell uses a thinner border and different 3px shadow; loading text is unstyled; error/success spacing differs from form alerts. Member cancellation now dismisses locally without recording consent. | Align shell and status presentation. The owner subsequently authorized a member-only “Not now”/Escape dismissal to a neutral page. |
| My Privacy | Dashboard Profile card and 13–14px description/control text | Unstyled 24px h2, 16px paragraphs then 12px notice and 11px timestamps; bare Save/Confirm buttons; global section padding adds unnecessary vertical space; no section separator from the profile below; statuses are bare text. | Compact local section reset, display heading, consistent body/metadata scale, shared buttons and status treatment, bottom divider. |
| Scanner consent note | Dashboard staff panels and neutral status metadata | Successful check-in and pending consent appear together in a green success box; pending consent inherits success emphasis rather than neutral operational wording. | Preserve exact message and handlers; use a neutral token-based feedback panel for scan result. |
| Parent form | Login card / page display headings | Arial body, default print button, no ink border/shadow, dense uninterrupted paragraphs, long blank lines wrap awkwardly on phones; Telugu relies on system font; print retains site navigation/footer and background grid, no A4 margins or break protection. | Token card/type/button, responsive field grouping, scoped A4 black-on-white print rules hiding page chrome and avoiding section breaks. |

Reference header/footer differences are intentional: authenticated dashboard screens retain their workspace chrome; public confirmation and parent form retain public navigation on screen. No header/footer should appear in a printed parent form.

## Scope boundaries

The owner subsequently directed English only. The final UI removes language switching, translated modal/parent-form text and language-specific font loading. Focus containment, focus restoration and scroll cues affect dialog presentation only; consent payloads, default-off optional sharing, existing read gate, validation and server code remain unchanged. No new operational UI is added. The owner subsequently requested removal of remaining visible placeholder prefixes; the parent form now displays its retention sentence directly.

## Verification

- V1 committed as `e452a66`; V2 styling committed as `afac7da`. V3 corrects the keyboard-cycle gap found by browser tests, adds an accessible scroll-region role, removes print hover shadows, and applies the final English-only direction.
- At 390, 768 and 1280 px: Playwright confirms optional default-off, disabled Agree before reading, enabled Agree and hidden cue after scrolling, Tab and Shift+Tab containment, visible focus, Escape dismissal for signup, focus restoration, English-only content and reduced-motion overrides. The shared modal uses the same implementation for registration and member callers.
- The owner subsequently authorized member “Not now”/Escape to dismiss locally to a neutral page, without a consent write or token consumption. Member success, expired-link error and loading states have screenshots; My Privacy loading/error/save-success and disabled self-confirmation are also captured.
- Axe WCAG A/AA checks report zero violations in the tested English modal, My Privacy and parent-form regions. Axe leaves modal color contrast incomplete due to native top-layer/overlap detection; this is not a blanket AA certification. Separate computed foreground/background checks cover every modal text style, including enabled orange actions: minimum ratio **4.57:1**. Visible focus rings and phone wrapping were inspected in screenshots.
- Parent-form print checks confirm hidden header/footer/button and white background at every width. The generated A4 PDF contains one page. The parent-form placeholder prefix was subsequently removed at the owner's request; its substantive permission and retention text is unchanged.
- Full `pnpm test`: frontend **57/57**, backend **172/172**, zero skips; backend typecheck, frontend TypeScript and 35-page production build passed. The existing large-chunk build warning remains.
- No component-test framework exists: the existing frontend pattern is `node:test` source assertions. `scripts/dpdp-ui-verify.mjs` adds actual DOM/browser render verification without a new UI framework.
- Screenshots demonstrate presentation with synthetic responses, not live authentication, persistence, eligibility, camera hardware or physical safe-area hardware. Browser console error logs are empty. Chrome is the browser tested; Safari/Firefox and a physical printer were not tested.

## Result by surface

| Screen | Result |
| --- | --- |
| Registration and signup | Global spacing reset, full-height mobile sheet, token styling, English-only header, footer, cue/fade and keyboard checks completed. |
| Member confirmation | Shared modal corrected; shell/loading/error/success presentation aligned. Member “Not now”/Escape dismisses locally; confirmation remains pending. |
| My Privacy | Moved into a separate authenticated workspace reached only by the text link after the profile form. Aligned type/control scale, project buttons, readable metadata and clear status panels completed. |
| Scanner consent note | Pending consent now appears in a neutral operational panel; check-in and age handlers remain unchanged. |
| Parent form | Project card/type/button presentation, responsive wrapping, font fallback and one-page A4 output completed. Paper placeholder prefix removed at the owner's request. |

## Review by eye

1. Compare registration/signup against login and dashboard references at phone and desktop widths.
2. Scroll the notice: watch the cue disappear and Agree enable; inspect phone button wrapping.
3. Tab forward/backward, press Escape in signup, and confirm focus returns to its opener.
4. Review My Privacy full-page captures and member loading/error/success captures.
5. Open the A4 PDF and check signature space and that no navigation or shadows print.

See [the screenshot index](ui-screens/README.md) for every artifact and side-by-side before/after links.

## Profile navigation follow-up

The owner requested that consent choices no longer appear in Profile. The final Profile screen ends with one line linking to “Manage privacy choices”. It has no mounted consent component and makes no consent API request. The link opens `#privacy`, using the same authenticated roles as Profile, with a back link and unchanged consent controls. The sidebar continues to show My Profile; no additional privacy navigation item is introduced. Browser checks cover lazy loading, separate-view navigation and existing save/error states.
