# SEO Action Items & Unconfirmed Items for Site Owner (TODO_OWNER)

This document tracks open operational confirmations and owner decisions for **VAYUTHON 2026** (organized by GenMitra Innovations LLP at Chalapathi University, AR Nagar, Mothadaka, Guntur 522016, Andhra Pradesh). This file distinguishes implemented local changes, pending owner decisions, and production follow-up. Local changes are not live until deployed.

---

## Open Items

### Confirmed schedule and deadline (4 November 2026)
- Owner confirmed build start: **19 December 2026, 9 AM IST**.
- Owner confirmed code freeze: **20 December 2026, 9 AM IST** (24 hours).
- Owner confirmed registration closes: **15 December 2026, 11:59 PM IST**.
- Still required: check-in, ceremony, final review, awards, and event departure times. Code freeze is not a confirmed end time for the awards ceremony.
- Production admin configuration must match these values; browser runtime configuration can override static copy. Check `event_date`, `start_at`, `end_at`, `duration_hours`, `time_status`, and `registration_close_at` before release.

### 3. Outstation Accommodation Request Process
- **`TODO_OWNER: ACCOMMODATION_REQUEST_WORKFLOW`**:
  - *Current status*: Available only for outstation participants; live copy directs: "Contact the helpdesk to request it."
  - *Action Required*: Confirm the exact desk or helpdesk contact channel (phone/email/portal ticket) and verification criteria for outstation participants.

### 4. Prize Amounts & Internship Details
- **`TODO_OWNER: PRIZE_AMOUNTS_AND_INTERNSHIP`**:
  - *Current status*: Spot cheques for 1st, 2nd, and 3rd place; paid internship for 1st place; one special prize revealed live at the venue. No numeric amounts published.
  - *Action Required*: Confirm cash amounts for spot cheques and terms/company for the 1st place paid internship if they are to be published before kickoff.

### 5. Lab Facilities Confirmation
- **`TODO_OWNER: EXTRA_LAB_FACILITIES`**:
  - *Current status*: Kept out of public copy. Only confirmed facilities are shown: 24/7 power sockets, workbenches, campus Wi-Fi (no LAN cables), lunch and dinner on 19 Dec. Bring your own extension strip.
  - *Action Required*: If additional university lab facilities (e.g. specialized fabrication equipment) are officially provisioned, provide written sign-off before publishing.

### 6. Social Media & Live Stream URLs
- **`TODO_OWNER: SOCIAL_AND_LIVESTREAM_URLS`**:
  - *Current status*: Social handle is `@vayuthon`. Mailto is `vayuthon@genmitra.com`.
  - *Action Required*: Provide full canonical profile URLs for YouTube (for the `/live/` embed and sameAs), Instagram, and LinkedIn.

### 7. Event Listing Platforms
- **`TODO_OWNER: PLATFORM_LISTING_URLS`**:
  - *Current status*: Not listed in `sameAs`.
  - *Action Required*: Provide URLs for external listings (e.g. Devfolio, Unstop) once published, to be added to the Organization and Event `sameAs` array.

---

## Post-Event Lifecycle Plan (After 20 Dec 2026)
- Keep all URLs live and preserve them for VAYUTHON 2027.
- Preserve historical Event dates. Do not use `EventCompleted`: it is not a supported EventStatusType. Publish a visible concluded notice and remove active registration offers. Keep a separate, dated archive for 2026 if launching the 2027 edition.
- Display on-page banner: *"VAYUTHON 2026 has concluded! Check out the winner showcase and verified credentials."*
- Keep all credential verification routes (`/verify/`) permanently active.


## SEO implementation and release checklist

### Implemented locally (verified, pending deployment)
- Generate `sitemap.xml` after each Astro build from the generated pages' canonical URLs and robots directives; validate indexable page metadata and JSON-LD as part of the build. New public routes enter the sitemap automatically, while `noindex` routes are excluded.
- Correct the build window to 9 AM–9 AM across public copy and event data; use the shared registration deadline in the homepage countdown and Event offer.
- Share the configured site origin between canonical URLs and sitemap; normalize canonical trailing slashes and add missing public-page redirect rules.
- Respect custom `noindex` directives when emitting JSON-LD; exclude the feedback utility form from indexing and the sitemap.
- Reference the homepage Event from About instead of emitting an incomplete second Event; remove duplicate WebPage objects on guide pages.
- Replace unsupported “premier” claims with factual descriptions and preserve date ranges during runtime formatting.

### Required before production release
- Review the diff, run frontend tests and build, and inspect generated HTML, JSON-LD, canonical URLs, and sitemap coverage.
- Confirm production runtime configuration matches approved facts. Public changes to fees, dates, venue, or deadlines also need a frontend rebuild to refresh initial HTML and schema; runtime hydration alone does not update build-time metadata.
- Check deployed redirects, HTTP statuses, robots directives, sitemap, social previews, and mobile layouts. No production deployment is implied by local completion.
- Validate the deployed homepage with Rich Results Test; submit the sitemap and inspect priority pages in Search Console. Check Page Indexing and structured-data reports after recrawling.

### Reach and measurement (external follow-up)
- Obtain approved university and partner-college announcements linking to the official event URL.
- Publish consistent listings on relevant event platforms and supply confirmed social profile URLs. Do not invent endorsements or prize figures.
- Record weekly Search Console branded/non-branded impressions, clicks, CTR, query/page performance, and indexed pages. Measure aggregate organic registration and payment completion with the existing privacy controls.
- Measure mobile performance before changing font loading, carousel assets, or scripts. Browser performance, Search Console access, and ranking improvements are not yet verified.

References: [Google Event structured data](https://developers.google.com/search/docs/appearance/structured-data/event), [Schema.org EventStatusType](https://schema.org/EventStatusType), [Google robots metadata](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag).

### Local validation (4 November 2026)
- Frontend tests: **71 passed**.
- Astro production build: **40 pages built**. Build reports a JavaScript chunk-size warning; no performance improvement is claimed.
- `node frontend/scripts/check-seo.mjs` (or `pnpm --filter vayuthon-frontend check:seo` after build): **25 sitemap pages**, canonical/title/description/JSON-LD checks passed; exactly one main Event with the confirmed 24-hour window; six noindex routes checked.
- Frontend TypeScript: `tsc --noEmit` passed.
- `astro check` did not run: the command requested installation of `@astrojs/check`. A successful build does not substitute for Astro template checking.
- Production HTTP/redirect behavior, browser visuals, Search Console, external listing publication, and ranking outcomes remain unverified.
