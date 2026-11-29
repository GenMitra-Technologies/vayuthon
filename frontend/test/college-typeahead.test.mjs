import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("CollegeTypeahead supports dropdown browsing, debounced search and accessibility", async () => {
  const code = await readFile(
    new URL("../src/components/registration/CollegeTypeahead.tsx", import.meta.url),
    "utf8"
  );

  // 1. Initial list loading on dropdown open when query is empty
  assert.match(code, /defaultCollegesRef/);
  assert.match(code, /if \(!query\) \{/);
  assert.match(code, /fetch\(`\$\{baseUrl\}\/api\/colleges`/);

  // 2. Debounced search when query is typed
  assert.match(code, /fetch\(`\$\{baseUrl\}\/api\/colleges\?q=\$\{encodeURIComponent\(query\)\}`/);
  assert.match(code, /setTimeout\(async \(\) => \{/);

  // 3. ARIA attributes for combobox pattern
  assert.match(code, /role="combobox"/);
  assert.match(code, /aria-expanded=\{isOpen\}/);
  assert.match(code, /aria-autocomplete="list"/);
  assert.match(code, /role="listbox"/);
  assert.match(code, /role="option"/);

  // 4. Keyboard navigation support
  assert.match(code, /handleKeyDown/);
  assert.match(code, /e\.key === 'ArrowDown'/);
  assert.match(code, /e\.key === 'ArrowUp'/);
  assert.match(code, /e\.key === 'Enter'/);
  assert.match(code, /e\.key === 'Escape'/);

  // 5. Dropdown toggle chevron button
  assert.match(code, /aria-label=\{isOpen \? 'Close institutions dropdown' : 'Open institutions dropdown'\}/);

  // 6. Partner isolation: NO partner badges rendered on general institutions
  assert.doesNotMatch(code, /Partner College/);
  assert.doesNotMatch(code, /partner-badge/);
  assert.doesNotMatch(code, /col\.isPartner &&/);

  // 7. Unlisted institution modal fallback
  assert.match(code, /handleOpenUnlisted/);
  assert.match(code, /handleSubmitUnlisted/);
  assert.match(code, /showUnlistedModal/);
});

test("Admin College Requests UI, Directory Pagination and Non-Public OD Circular Invariants", async () => {
  // 1. AdminCollegeRequests: no raw JSON dump, styled action buttons & structured fields
  const requestsCode = await readFile(
    new URL("../src/components/dashboard/sidebar/admin/AdminCollegeRequests.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(requestsCode, /<pre/i, "Must not dump raw JSON in <pre> tags");
  assert.doesNotMatch(requestsCode, /<pre[^>]*>\{JSON\.stringify/i, "Must not dump raw JSON string in UI");
  assert.match(requestsCode, /SPOC \/ Faculty Coordinator/);
  assert.match(requestsCode, /Institutional Leadership/);
  assert.match(requestsCode, /Approve Contact Update/);
  assert.match(requestsCode, /Reject/);
  assert.match(requestsCode, /btn-builder-orange/);
  assert.match(requestsCode, /btn-builder-white/);

  // 2. PartnerOnboardingForm: OD Circular draft MUST NOT be public
  const onboardingCode = await readFile(
    new URL("../src/components/college/PartnerOnboardingForm.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(
    onboardingCode,
    /circularKit\.circular_draft/,
    "OD Circular draft must NOT be exposed on public onboarding form"
  );
  assert.match(onboardingCode, /SPOC Dashboard/i);

  // 3. CollegePrivatePortal: OD Circular draft MUST be in SPOC Dashboard
  const spocPortalCode = await readFile(
    new URL("../src/components/college/CollegePrivatePortal.tsx", import.meta.url),
    "utf8"
  );
  assert.match(
    spocPortalCode,
    /id="spoc-od-draft"[^>]*value=\{circularDraft\}/,
    "OD Circular draft must be in private SPOC dashboard"
  );
  assert.match(spocPortalCode, /download="vayuthon-od-circular-draft\.txt"/);

  // 4. AdminLeaderboardPanel: 10 per page pagination for Colleges Directory and tabs
  const adminPanelCode = await readFile(
    new URL("../src/components/dashboard/sidebar/admin/AdminLeaderboardPanel.tsx", import.meta.url),
    "utf8"
  );
  assert.match(adminPanelCode, /PAGE_SIZE = 10/);
  assert.match(adminPanelCode, /paginatedColleges/);
  assert.match(adminPanelCode, /renderPagination/);
  assert.match(adminPanelCode, /setCollegePage/);
  assert.match(adminPanelCode, /College Contact & SPOC Change Requests/);
  assert.match(adminPanelCode, /<AdminCollegeRequests/);

  // 5. AdminPanel: AdminCollegeRequests is not awkwardly dumped at the bottom of the page
  const mainAdminPanelCode = await readFile(
    new URL("../src/components/dashboard/sidebar/AdminPanel.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(
    mainAdminPanelCode,
    /<AdminCollegeRequests/i,
    "AdminPanel must not render AdminCollegeRequests outside the tab system"
  );

  // 6. AdminCollegeRequests: supports search, filter and pagination
  assert.match(requestsCode, /PAGE_SIZE = 10/);
  assert.match(requestsCode, /paginatedRows/);
  assert.match(requestsCode, /setFilter/);
  assert.match(requestsCode, /setSearch/);

  // 7. AdminLeaderboardPanel: Partner Pipeline SPOC & Principal, Partner Status & Edit College Modal
  assert.match(adminPanelCode, /SPOC \/ Coordinator/);
  assert.match(adminPanelCode, /Principal \/ Leadership/);
  assert.match(adminPanelCode, /handleToggleCircularIssued/);
  assert.match(adminPanelCode, /handleToggleKitSent/);
  assert.match(adminPanelCode, /handleDeleteCollege/);
  assert.match(adminPanelCode, /handleMergeColleges/);
  assert.match(adminPanelCode, /handleImportColleges/);
  assert.match(adminPanelCode, /Edit College:/);
  assert.match(adminPanelCode, /Merge Duplicate Colleges/);
  assert.match(adminPanelCode, /Bulk Import Colleges via CSV/);
});

test("Account signup omits free-text organization input so affiliation comes from squad or verified profile", async () => {
  const registerForm = await readFile(
    new URL("../src/components/auth/RegisterForm.tsx", import.meta.url),
    "utf8"
  );
  const authPortal = await readFile(
    new URL("../src/components/AuthPortal.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(registerForm, /COLLEGE \/ ORGANIZATION/i);
  assert.doesNotMatch(authPortal, /setOrganization/);
  assert.match(authPortal, /useState<'participant' \| 'captain'>\('captain'\)/);
  assert.match(registerForm, /<option value="captain">Squad Captain<\/option>\s*<option value="participant">Participant<\/option>/);
});

