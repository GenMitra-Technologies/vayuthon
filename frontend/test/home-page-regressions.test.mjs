import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('home enrollment fallback derives the registration deadline from event data', async () => {
  const component = await readFile(new URL('../src/components/home/HomeEnrollment.astro', import.meta.url), 'utf8');

  assert.match(component, /new Intl\.DateTimeFormat\('en-GB',[\s\S]*timeZone: 'Asia\/Kolkata'/);
  assert.match(component, /format\(closesAt\)/);
  assert.match(component, /Register by \{registrationDeadlineDisplay\}/);
  assert.doesNotMatch(component, /Register by 15 December 2026/);
});

test('home carousel resumes autoplay after a selector click when focus leaves', async () => {
  const carousel = await readFile(new URL('../src/utils/home-carousel.ts', import.meta.url), 'utf8');

  assert.match(carousel, /button\.addEventListener\('click',[\s\S]*?queueMicrotask\(startAutoPlay\)/);
  assert.match(carousel, /bannerEl\.addEventListener\('focusout',[\s\S]*?queueMicrotask\(startAutoPlay\)/);
  assert.match(carousel, /!bannerEl\.contains\(document\.activeElement\)/);
});

test('ambassador and hardware landing copy describes the open innovation format', async () => {
  const ambassador = await readFile(new URL('../src/pages/ambassadors/apply.astro', import.meta.url), 'utf8');
  const hardware = await readFile(new URL('../src/pages/hardware-hackathon-india.astro', import.meta.url), 'utf8');

  assert.match(ambassador, /open innovation hackathon/i);
  assert.doesNotMatch(ambassador, /premier 24-hour student hardware and robotics hackathon/i);
  assert.match(hardware, /Hardware, software, and hybrid projects are welcome/i);
  assert.doesNotMatch(hardware, /India's Dedicated Hardware & Robotics Hackathon/);
});

test('public awards page separates load failure from the pending announcement state', async () => {
  const awards = await readFile(new URL('../src/components/awards/PublicAwardsView.tsx', import.meta.url), 'utf8');

  assert.match(awards, /if \(!res\.ok\) throw/);
  assert.match(awards, /setLoadError\(true\)/);
  assert.match(awards, /Awards could not be loaded/);
  assert.match(awards, /onClick=\{fetchAwards\}>Try again/);
});

test('contact form opens an addressed email draft instead of claiming an unsent message was sent', async () => {
  const contact = await readFile(new URL('../src/pages/contact.astro', import.meta.url), 'utf8');

  assert.match(contact, /const recipient = 'vayuthon@genmitra\.com';/);
  assert.match(contact, /mailto:\$\{recipient\}\?subject=/);
  assert.match(contact, /Nothing has been sent yet\./);
  assert.match(contact, /Copy email draft/);
  assert.doesNotMatch(contact, /Your message has been sent to the VAYUTHON helpdesk/);
});

test('venue and packing pages avoid unsupported facility and entry requirements', async () => {
  const venue = await readFile(new URL('../src/pages/venue.astro', import.meta.url), 'utf8');
  const packing = await readFile(new URL('../src/pages/what-to-bring.astro', import.meta.url), 'utf8');

  assert.doesNotMatch(venue, /Dual-band wireless internet/);
  assert.match(packing, /Power Strip Recommended/);
  assert.doesNotMatch(packing, /Power Strip is Mandatory|College & Govt ID Required|students? participant must present their valid college/i);
});

test('partner search results are keyboard selectable and credential lookup submits on Enter', async () => {
  const partner = await readFile(new URL('../src/components/college/PartnerOnboardingForm.tsx', import.meta.url), 'utf8');
  const verify = await readFile(new URL('../src/pages/verify.astro', import.meta.url), 'utf8');

  assert.match(partner, /<button\s+type="button"[\s\S]*?setSelectedCollege\(c\)/);
  assert.match(partner, /role="alert"/);
  assert.match(verify, /input\.addEventListener\('keydown',[\s\S]*?event\.key === 'Enter'[\s\S]*?submitLookup\(\)/);
});

test('packing checklist starts unchecked and registration copy matches captain approval and configurable edit windows', async () => {
  const guidelines = await readFile(new URL('../src/pages/guidelines.astro', import.meta.url), 'utf8');
  const register = await readFile(new URL('../src/pages/how-to-register.astro', import.meta.url), 'utf8');
  const faq = await readFile(new URL('../src/pages/faq.astro', import.meta.url), 'utf8');
  const plans = await readFile(new URL('../src/pages/plans.astro', import.meta.url), 'utf8');

  assert.doesNotMatch(guidelines, /type="checkbox" checked/);
  assert.match(guidelines, /Bring a valid photo ID/);
  assert.doesNotMatch(guidelines, /College Student Photo ID:<\/strong> Required|Workspaces are air-conditioned/);
  assert.match(register, /captain must approve each request/i);
  assert.match(register, /while team edits are open/);
  assert.doesNotMatch(`${register}\n${faq}\n${plans}`, /48 hours prior|48 hours before kickoff|instantly bound to your squad roster|join in 1 click via link/i);
});

test('FAQ search and category filters expose accessible state and result count', async () => {
  const faq = await readFile(new URL('../src/pages/faq.astro', import.meta.url), 'utf8');

  assert.match(faq, /id="faqSearchInput"[\s\S]*?aria-label="Search frequently asked questions"/);
  assert.match(faq, /id="faq-results-status" role="status" aria-live="polite"/);
  assert.match(faq, /aria-pressed="true"/);
  assert.match(faq, /b\.setAttribute\('aria-pressed', String\(b === btn\)\)/);
  assert.match(faq, /resultsStatus\.textContent = `\$\{visibleCount\}/);
  assert.match(faq, /visibleCount === 1 \? 'question' : 'questions'/);
});
