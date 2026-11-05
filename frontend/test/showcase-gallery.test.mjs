import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Showcase gallery displays accessible error alert and retry button on fetch failure", async () => {
  const code = await readFile(
    new URL("../src/components/ShowcaseGallery.tsx", import.meta.url),
    "utf8"
  );

  // Error state handling
  assert.match(code, /const \[loadError, setLoadError\] = useState\(''\);/);
  assert.match(code, /const \[loadAttempt, setLoadAttempt\] = useState\(0\);/);
  assert.match(code, /if \(!response\.ok\) throw new Error\(/);
  assert.match(code, /if \(!data\.success \|\| !Array\.isArray\(data\.squads\)\) throw new Error\(/);
  assert.match(code, /role="alert"/);
  assert.match(code, /setLoadAttempt\(\(value\) => value \+ 1\)/);
  assert.match(code, /Try again/);

  // Retries trigger on loadAttempt
  assert.match(code, /\}, \[apiBase, loadAttempt\]\);/);

  // Abort controller and timeout cleanup
  assert.match(code, /const controller = new AbortController\(\);/);
  assert.match(code, /const timeout = setTimeout\(\(\) => controller\.abort\(\), 15000\);/);
  assert.match(code, /return \(\) => \{ disposed = true; controller\.abort\(\); clearTimeout\(timeout\); \};/);
});

test("Showcase gallery renders project fields, external links and upvote mechanics", async () => {
  const code = await readFile(
    new URL("../src/components/ShowcaseGallery.tsx", import.meta.url),
    "utf8"
  );

  // Field display
  assert.match(code, /squad\.project_title/);
  assert.match(code, /by \{squad\.name\}/);
  assert.match(code, /squad\.project_description/);
  assert.match(code, /squad\.table_number \|\| 'Desk TBA'/);
  assert.match(code, /squad\.votes \|\| 0/);

  // External links guarded
  assert.match(code, /squad\.demo_url &&/);
  assert.match(code, /squad\.repo_url &&/);
  assert.match(code, /squad\.video_url &&/);
  assert.match(code, /rel="noopener noreferrer"/);

  // Safe track handling
  assert.match(code, /\(squad\.track \|\| 'Open Innovation'\)\.toUpperCase\(\)/);

  // Voting anti-sybil token validation & feedback
  assert.match(code, /handleVote/);
  assert.match(code, /\/api\/content\/showcase\/vote/);
  assert.match(code, /setVotingSquadId\(squadId\)/);
  assert.match(code, /voterToken/);
});

test("Showcase page mounts ShowcaseGallery with client:load", async () => {
  const page = await readFile(
    new URL("../src/pages/showcase.astro", import.meta.url),
    "utf8"
  );

  assert.match(page, /import ShowcaseGallery from '\.\.\/components\/ShowcaseGallery';/);
  assert.match(page, /<ShowcaseGallery client:load \/>/);
});

