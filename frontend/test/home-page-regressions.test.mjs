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
