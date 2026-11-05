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

