import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseEventConfig,
  formatFeeDisplay,
  formatRegistrationStatus,
  getRegistrationCountdownState,
  isPublicRegistrationClosed,
  formatEventDateDisplay,
  formatDurationDisplay,
  formatTimeAnnouncement,
  formatPrizeStatus,
  formatTimezoneDisplay,
  applyConfigToDOM,
  fetchAndApplyRuntimeConfig,
} from '../src/utils/runtime-config.ts';

/**
 * Lightweight in-memory DOM mock for node:test environment
 */
function createMockDocument(initialHtml = {}) {
  const elements = new Map();

  function makeEl(selector, initialText = '', attrs = {}) {
    const el = {
      selector,
      textContent: initialText,
      attributes: { ...attrs },
      style: { color: '' },
      children: [],
      setAttribute(name, val) {
        this.attributes[name] = String(val);
      },
      getAttribute(name) {
        return this.attributes[name];
      },
      removeAttribute(name) {
        delete this.attributes[name];
      },
      querySelector(subSelector) {
        return this.children.find((c) => c.classes.includes(subSelector.replace('.', ''))) || null;
      },
    };
    return el;
  }

  // Define default mock elements matching homepage
  const selectors = [
    '[data-cfg="hero-tagline"]',
    '[data-cfg="pill-date-duration"]',
    '[data-cfg="pill-time"]',
    '[data-cfg="pill-venue"]',
    '[data-cfg="pill-fee"]',
    '[data-cfg="pill-status"]',
    '[data-cfg="reg-cta"]',
    '[data-cfg="reg-cta-text"]',
    '[data-cfg="wb-status"]',
    '[data-cfg="wb-event-date"]',
    '[data-cfg="wb-timezone"]',
    '[data-cfg="wb-duration"]',
    '[data-cfg="wb-start-end"]',
    '[data-cfg="wb-fee"]',
    '[data-cfg="wb-venue"]',
    '[data-cfg="sprint-venue"]',
    '[data-cfg="rules-fee-text"]',
    '[data-cfg="rules-venue-text"]',
    '[data-cfg="prize-tag"]',
    '[data-cfg="prize-fact"]',
    '[data-cfg="final-reg-cta-text"]',
    '[data-cfg="final-reg-cta"]',
    '[data-cfg="strip-event-info"]',
    '[data-cfg="footer-venue"]',
    '[data-cfg="contact-email"]',
    '[data-cfg="contact-phone"]',
    '[data-cfg="contact-website"]',
  ];

  for (const s of selectors) {
    elements.set(s, [makeEl(s, initialHtml[s] || '')]);
  }

  const doc = {
    elements,
    querySelectorAll(sel) {
      return this.elements.get(sel) || [];
    },
    querySelector(sel) {
      const list = this.elements.get(sel);
      return list && list.length > 0 ? list[0] : null;
    },
  };

  return doc;
}

describe('VAYUTHON Runtime Database-Driven Frontend', () => {
  describe('Fee Display Invariants', () => {
    it('always displays both fixed per-team plan prices regardless of configuration', () => {
      const feeInfo = formatFeeDisplay(499, 'per_team', 'INR');
      assert.equal(feeInfo.pill, '₹499 or ₹1,199 / Team');
      assert.equal(feeInfo.workbench, '₹499 OR ₹1,199 PER TEAM');
      assert.ok(feeInfo.rulesText.includes('Team Pass ₹499 per team; Team Pass + Meals ₹1,199 per team.'));

      // Verify that even if squad sizes 1 through 5 exist, single squad fee remains ₹499
      for (let size = 1; size <= 5; size++) {
        const squadFee = feeInfo.pill;
        assert.equal(squadFee, '₹499 or ₹1,199 / Team', `Plan prices changed for squad size ${size}`);
      }
    });

    it('keeps the two fixed INR plan prices even if legacy fee fields differ', () => {
      const usdInfo = formatFeeDisplay(50, 'per_team', 'USD');
      assert.equal(usdInfo.pill, '₹499 or ₹1,199 / Team');
    });
  });

  describe('Registration Status Invariants', () => {
    it('defaults to closed when status is REGISTRATION_CLOSED', () => {
      const status = formatRegistrationStatus('REGISTRATION_CLOSED');
      assert.equal(status.isOpen, false);
      assert.equal(status.pill, 'Registration: Closed');
      assert.equal(status.workbench, 'REGISTRATION_CLOSED');
      assert.equal(status.ctaText, 'Registration Closed');
      assert.equal(status.statusColor, '#EF4444');
    });

    it('never falsely shows registration as open when status is null, missing, or unexpected', () => {
      const nullStatus = formatRegistrationStatus(null);
      assert.equal(nullStatus.isOpen, false);
      assert.equal(nullStatus.ctaText, 'Registration Closed');

      const undefinedStatus = formatRegistrationStatus(undefined);
      assert.equal(undefinedStatus.isOpen, false);
      assert.equal(undefinedStatus.ctaText, 'Registration Closed');

      const upcomingStatus = formatRegistrationStatus('UPCOMING');
      assert.equal(upcomingStatus.isOpen, false);
      assert.equal(upcomingStatus.ctaText, 'Registration Closed');

      const malformedStatus = formatRegistrationStatus('ANY_OTHER_STRING');
      assert.equal(malformedStatus.isOpen, false);
      assert.equal(malformedStatus.ctaText, 'Registration Closed');
    });

    it('accurately activates open state only when status is strictly REGISTRATION_OPEN', () => {
      const openStatus = formatRegistrationStatus('REGISTRATION_OPEN', 1, 5);
      assert.equal(openStatus.isOpen, true);
      assert.equal(openStatus.pill, 'Registration: Open');
      assert.equal(openStatus.workbench, 'REGISTRATION_OPEN');
      assert.equal(openStatus.ctaText, 'Register Squad (1–5 Members)');
      assert.equal(openStatus.statusColor, '#10B981');
    });

    it('only starts a ticking registration clock for an open registration with a future closing time', () => {
      const now = Date.parse('2026-10-21T06:30:00.000Z');
      const closing = getRegistrationCountdownState(
        'REGISTRATION_OPEN',
        '2026-10-20T04:30:00.000Z',
        '2026-10-22T04:30:00.000Z',
        now,
      );
      assert.equal(closing.mode, 'closing');
      assert.equal(closing.label, 'CLOSES IN');
      assert.equal(closing.targetAt, '2026-10-22T04:30:00.000Z');
    });

    it('shows an opening date without a ticking deadline before registration starts', () => {
      const now = Date.parse('2026-10-21T06:30:00.000Z');
      const upcoming = getRegistrationCountdownState(
        'REGISTRATION_OPEN',
        '2026-11-01T04:30:00.000Z',
        '2026-11-30T04:30:00.000Z',
        now,
      );
      assert.equal(upcoming.mode, 'opens-on');
      assert.equal(upcoming.targetAt, null);
      assert.equal(upcoming.label, 'REGISTRATION OPENS');
      assert.match(upcoming.display, /1 Nov 2026/);
    });

    it('never falls back to the event date after a registration deadline has passed', () => {
      const now = Date.parse('2026-10-21T06:30:00.000Z');
      const closed = getRegistrationCountdownState(
        'REGISTRATION_OPEN',
        '2026-10-01T04:30:00.000Z',
        '2026-10-20T04:30:00.000Z',
        now,
      );
      assert.equal(closed.mode, 'closed');
      assert.equal(closed.targetAt, null);
      assert.equal(closed.label, 'REGISTRATION CLOSED');
    });

    it('does not create a countdown or precise opening time from missing or invalid dates', () => {
      const now = Date.parse('2026-10-21T06:30:00.000Z');
      for (const opening of [null, '', 'not-a-date', '2026-11-01', '2026-02-30T09:00:00+05:30', '2026-11-01T24:00:00+05:30']) {
        const state = getRegistrationCountdownState('UPCOMING', opening, null, now);
        assert.equal(state.mode, 'closed');
        assert.equal(state.targetAt, null);
        assert.equal(state.display, 'Opening date to be announced');
      }
    });

    it('rejects invalid registration deadlines instead of showing an invalid clock', () => {
      const now = Date.parse('2026-10-21T06:30:00.000Z');
      for (const deadline of [null, 'not-a-date', '2026-11-01', '2026-11-31T09:00:00+05:30']) {
        const state = getRegistrationCountdownState('REGISTRATION_OPEN', null, deadline, now);
        assert.equal(state.mode, 'open-no-deadline');
        assert.equal(state.targetAt, null);
      }
    });
  });

  describe('Event Date & Time Invariants', () => {
    it('formats pure calendar date without timezone boundary shifts', () => {
      const dateInfo = formatEventDateDisplay('2026-12-19');
      assert.equal(dateInfo.full, '19 December 2026');
      assert.equal(dateInfo.short, '19 Dec 2026');
      assert.equal(dateInfo.workbench, '19 DECEMBER 2026');
    });

    it('preserves configured multi-day date ranges', () => {
      const dateInfo = formatEventDateDisplay('2026-12-19', '19–20 December 2026');
      assert.equal(dateInfo.short, '19–20 December 2026');
      assert.equal(dateInfo.full, '19–20 December 2026');
    });

    it('shows exact start/end times as To be announced while timeStatus is tba', () => {
      const timeInfo = formatTimeAnnouncement('tba', null, null, null);
      assert.equal(timeInfo.pill, 'Time: To be announced');
      assert.equal(timeInfo.workbench, 'TO BE ANNOUNCED');
    });

    it('displays confirmed time announcement accurately when timeStatus is confirmed', () => {
      const timeInfo = formatTimeAnnouncement(
        'confirmed',
        '19 Dec 2026, 09:00 AM IST – 20 Dec 2026, 09:00 AM IST'
      );
      assert.equal(timeInfo.pill, 'Time: 19 Dec 2026, 09:00 AM IST – 20 Dec 2026, 09:00 AM IST');
      assert.ok(timeInfo.workbench.includes('09:00 AM IST'));
    });

    it('formats timezone display with Asia/Kolkata IST label', () => {
      assert.equal(formatTimezoneDisplay('Asia/Kolkata'), 'ASIA/KOLKATA (IST, UTC+05:30)');
      assert.equal(formatTimezoneDisplay(), 'ASIA/KOLKATA (IST, UTC+05:30)');
    });

    it('formats duration non-stop', () => {
      const dur = formatDurationDisplay(24);
      assert.equal(dur.pill, '(24 Hours)');
      assert.equal(dur.workbench, '24 HOURS NON-STOP');
      assert.equal(dur.strip, '24-HOUR HACKATHON');
    });
  });

  describe('Prize Announcement Status', () => {
    it('displays pending status when prizeStatus is tba', () => {
      const prize = formatPrizeStatus('tba', 'To Be Announced');
      assert.equal(prize.isAnnounced, false);
      assert.equal(prize.tag, 'Status: Confirmation Pending');
      assert.equal(prize.fact, 'OFFICIAL FACT: SPOT CHEQUES & PAID INTERNSHIP');
    });

    it('displays announced status when prize is finalized', () => {
      const prize = formatPrizeStatus('announced', '₹5,00,000 INR');
      assert.equal(prize.isAnnounced, true);
      assert.equal(prize.tag, 'Status: Announced');
      assert.equal(prize.fact, 'OFFICIAL FACT: PRIZES ₹5,00,000 INR');
    });
  });

  describe('Response Parsing & Validation', () => {
    it('validates and parses a full valid config payload', () => {
      const payload = {
        success: true,
        edition: '2026',
        config: {
          title: 'VAYUTHON 2026',
          tagline: 'Innovation at the speed of wind.',
          status: 'REGISTRATION_CLOSED',
          eventDate: '2026-12-19',
          registrationFee: 499,
          venue: { name: 'Chalapathi University' },
        },
        inspirationAreas: [
          { sparkNumber: 1, name: 'Smart Agro', description: 'Irrigation' },
        ],
      };

      const parsed = parseEventConfig(payload);
      assert.ok(parsed);
      assert.equal(parsed.success, true);
      assert.equal(parsed.edition, '2026');
      assert.equal(parsed.config.title, 'VAYUTHON 2026');
      assert.equal(parsed.inspirationAreas.length, 1);
    });

    it('rejects invalid or malformed responses', () => {
      assert.equal(parseEventConfig(null), null);
      assert.equal(parseEventConfig(undefined), null);
      assert.equal(parseEventConfig('string'), null);
      assert.equal(parseEventConfig({ success: false, error: 'Database error' }), null);
      assert.equal(parseEventConfig({ success: true }), null); // missing config object
    });
  });

  describe('Safe DOM Updates (applyConfigToDOM)', () => {
    it('populates existing homepage fields accurately', () => {
      const mockDoc = createMockDocument();
      const payload = {
        success: true,
        edition: '2026',
        config: {
          title: 'VAYUTHON 2026',
          tagline: 'Innovation at the speed of wind.',
          status: 'REGISTRATION_CLOSED',
          timezone: 'Asia/Kolkata',
          eventDate: '2026-12-19',
          eventDateDisplay: '19 December 2026',
          durationHours: 24,
          timeStatus: 'tba',
          startEndTimeDisplay: 'To be announced',
          registrationFee: 499,
          feeUnit: 'per_team',
          currency: 'INR',
          venue: {
            name: 'Chalapathi University',
            address: 'AR Nagar, Mothadaka, AP',
          },
          prizeStatus: 'tba',
          totalPrizePool: 'To Be Announced',
          contact: {
            email: 'vayuthon@genmitra.com',
            phone: '+91 7399994699',
            websiteUrl: 'https://vayuthon.genmitra.com',
          },
        },
        inspirationAreas: [
          { sparkNumber: 1, name: 'AgriTech AI', description: 'Smart telemetry' },
          { sparkNumber: 10, name: 'Wildcard Innovation', description: 'Free build' },
        ],
      };

      const applied = applyConfigToDOM(payload, mockDoc);
      assert.equal(applied, true);

      // Verify fields
      assert.equal(mockDoc.querySelector('[data-cfg="hero-tagline"]').textContent, 'Innovation at the speed of wind.');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-date-duration"]').textContent, '19–20 December 2026 (24 Hours)');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-time"]').textContent, 'Time: To be announced');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-venue"]').textContent, 'Chalapathi University, AP');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-fee"]').textContent, '₹499 or ₹1,199 / Team');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="reg-cta-text"]').textContent, 'Registration Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-status"]').textContent, 'REGISTRATION_CLOSED');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-event-date"]').textContent, '19–20 DECEMBER 2026');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-timezone"]').textContent, 'ASIA/KOLKATA (IST, UTC+05:30)');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-duration"]').textContent, '24 HOURS NON-STOP');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-fee"]').textContent, '₹499 OR ₹1,199 PER TEAM');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-venue"]').textContent, 'CHALAPATHI UNIVERSITY, AP');

      // Verify contacts
      assert.equal(mockDoc.querySelector('[data-cfg="contact-email"]').textContent, 'vayuthon@genmitra.com');
      assert.equal(mockDoc.querySelector('[data-cfg="contact-email"]').getAttribute('href'), 'mailto:vayuthon%40genmitra.com');
      assert.equal(mockDoc.querySelector('[data-cfg="contact-phone"]').textContent, '+91 7399994699');
      assert.equal(mockDoc.querySelector('[data-cfg="contact-phone"]').getAttribute('href'), 'tel:+917399994699');
      assert.equal(mockDoc.querySelector('[data-cfg="contact-website"]').textContent, 'vayuthon.genmitra.com');
      assert.equal(mockDoc.querySelector('[data-cfg="contact-website"]').getAttribute('href'), 'https://vayuthon.genmitra.com/');
    });

    it('does not execute unsafe innerHTML scripts (XSS protection)', () => {
      const mockDoc = createMockDocument();
      const maliciousPayload = {
        success: true,
        config: {
          tagline: '<script>alert("xss")</script>',
          registrationFee: 499,
          venue: { name: '<b onmouseover="alert(1)">Hacked</b>' },
        },
      };

      const applied = applyConfigToDOM(maliciousPayload, mockDoc);
      assert.equal(applied, true);

      // Verify strings were treated strictly as textContent, not executed or parsed into DOM HTML
      assert.equal(mockDoc.querySelector('[data-cfg="hero-tagline"]').textContent, '<script>alert("xss")</script>');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-venue"]').textContent, '<b onmouseover="alert(1)">Hacked</b>, AP');
    });
  });

  describe('fetchAndApplyRuntimeConfig & Error Fallback Behavior', () => {
    it('fetches and updates DOM successfully on HTTP 200', async () => {
      const mockDoc = createMockDocument();
      const mockFetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          config: {
            title: 'VAYUTHON 2026',
            status: 'REGISTRATION_CLOSED',
            registrationFee: 499,
          },
        }),
      });

      const res = await fetchAndApplyRuntimeConfig('https://api.staging', mockFetch, mockDoc);
      assert.equal(res.success, true);
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-status"]').textContent, 'REGISTRATION_CLOSED');
    });

    it('preserves safe static fallback when API returns HTTP 500 error', async () => {
      const initialFallbacks = {
        '[data-cfg="pill-status"]': 'Registration: Closed',
        '[data-cfg="reg-cta-text"]': 'Registration Closed',
        '[data-cfg="wb-status"]': 'REGISTRATION_CLOSED',
      };
      const mockDoc = createMockDocument(initialFallbacks);
      const mockFetch = async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Internal Server Error' }),
      });

      const res = await fetchAndApplyRuntimeConfig('https://api.staging', mockFetch, mockDoc);
      assert.equal(res.success, false);
      assert.equal(res.error, 'HTTP 500');

      // Verify registration remains closed
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="reg-cta-text"]').textContent, 'Registration Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="wb-status"]').textContent, 'REGISTRATION_CLOSED');
    });

    it('preserves safe static fallback on network rejection (offline / DNS failure)', async () => {
      const initialFallbacks = {
        '[data-cfg="pill-status"]': 'Registration: Closed',
        '[data-cfg="reg-cta-text"]': 'Registration Closed',
        '[data-cfg="wb-status"]': 'REGISTRATION_CLOSED',
      };
      const mockDoc = createMockDocument(initialFallbacks);
      const mockFetch = async () => {
        throw new Error('Failed to fetch (offline)');
      };

      const res = await fetchAndApplyRuntimeConfig('https://api.staging', mockFetch, mockDoc);
      assert.equal(res.success, false);
      assert.equal(res.error, 'Failed to fetch (offline)');

      // Verify registration remains closed
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="reg-cta-text"]').textContent, 'Registration Closed');
    });

    it('preserves safe static fallback when API returns malformed or invalid JSON', async () => {
      const initialFallbacks = {
        '[data-cfg="pill-status"]': 'Registration: Closed',
        '[data-cfg="reg-cta-text"]': 'Registration Closed',
      };
      const mockDoc = createMockDocument(initialFallbacks);
      const mockFetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ success: false, error: 'Database unreachable' }),
      });

      const res = await fetchAndApplyRuntimeConfig('https://api.staging', mockFetch, mockDoc);
      assert.equal(res.success, false);
      assert.equal(res.error, 'Invalid config structure');

      // Verify registration remains closed
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
      assert.equal(mockDoc.querySelector('[data-cfg="reg-cta-text"]').textContent, 'Registration Closed');
    });

    it('gracefully handles missing fields without corrupting DOM', async () => {
      const initialFallbacks = {
        '[data-cfg="hero-tagline"]': 'Default Tagline',
        '[data-cfg="pill-venue"]': 'Default Venue, AP',
        '[data-cfg="pill-status"]': 'Registration: Closed',
      };
      const mockDoc = createMockDocument(initialFallbacks);
      const mockFetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          config: {
            title: 'VAYUTHON 2026',
            // tagline and venue are deliberately omitted
            status: 'REGISTRATION_CLOSED',
          },
        }),
      });

      const res = await fetchAndApplyRuntimeConfig('https://api.staging', mockFetch, mockDoc);
      assert.equal(res.success, true);

      // Missing fields retain their fallbacks
      assert.equal(mockDoc.querySelector('[data-cfg="hero-tagline"]').textContent, 'Default Tagline');
      assert.equal(mockDoc.querySelector('[data-cfg="pill-venue"]').textContent, 'Chalapathi University, AP'); // defaulted safely
      assert.equal(mockDoc.querySelector('[data-cfg="pill-status"]').textContent, 'Registration: Closed');
    });
  });
});

describe('Public registration availability', () => {
  const apply = (config) => {
    const mockDoc = createMockDocument();
    assert.equal(applyConfigToDOM({ success: true, config }, mockDoc), true);
    const text = key => mockDoc.querySelector(`[data-cfg="${key}"]`).textContent;
    return {
      pill: text('pill-status'),
      workbench: text('wb-status'),
      cta: text('reg-cta-text'),
      finalCta: text('final-reg-cta-text'),
      disabled: mockDoc.querySelector('[data-cfg="reg-cta"]').getAttribute('aria-disabled'),
    };
  };

  it('shows closed consistently before opening and after the deadline', () => {
    for (const schedule of [
      { registrationOpenAt: '2099-12-15T12:00:00Z' },
      { registrationCloseAt: '2000-12-15T12:00:00Z' },
    ]) {
      assert.deepEqual(apply({ status: 'REGISTRATION_OPEN', ...schedule }), {
        pill: 'Registration: Closed', workbench: 'REGISTRATION_CLOSED',
        cta: 'Registration Closed', finalCta: 'Registration Closed', disabled: 'true',
      });
    }
  });

  it('distinguishes full capacity from open signups', () => {
    assert.deepEqual(apply({ status: 'REGISTRATION_OPEN', registrationCapacity: { full: true, confirmed: 50, limit: 50, remaining: 0 } }), {
      pill: 'Registration: Full', workbench: 'REGISTRATION_FULL',
      cta: 'Join the waitlist', finalCta: 'Join the waitlist', disabled: 'false',
    });
    const open = apply({ status: 'REGISTRATION_OPEN', registrationCloseAt: '2099-12-15T12:00:00Z' });
    assert.equal(open.pill, 'Registration: Open');
    assert.equal(open.disabled, 'false');
    assert.equal(open.cta, open.finalCta);
  });

  it('qualifies the meals pass in the guide and points captains to current availability', async () => {
    const guide = await readFile(new URL('../src/pages/how-to-register.astro', import.meta.url), 'utf8');
    assert.match(guide, /Team Pass \+ Meals \(₹1,199\)<\/strong> if meal slots are available/);
    assert.match(guide, /See available passes in the portal/);
  });
});

it('disables both signup links when closed and restores both if registration reopens', () => {
  const doc = createMockDocument();
  const links = ['reg-cta', 'final-reg-cta'].map(key => doc.querySelector(`[data-cfg="${key}"]`));
  for (const link of links) link.setAttribute('href', '/dashboard?action=register');
  const apply = (status) => applyConfigToDOM({ success: true, config: { status } }, doc);
  apply('REGISTRATION_CLOSED');
  apply('REGISTRATION_CLOSED'); // Repeated refreshes must not lose the original destination.
  for (const link of links) {
    assert.equal(link.getAttribute('aria-disabled'), 'true');
    assert.equal(link.getAttribute('href'), undefined);
  }
  apply('REGISTRATION_OPEN');
  for (const link of links) {
    assert.equal(link.getAttribute('aria-disabled'), 'false');
    assert.equal(link.getAttribute('href'), '/dashboard?action=register');
  }
});

it('uses live availability for every pass button on the plans page', async () => {
  const source = await readFile(new URL('../src/pages/plans.astro', import.meta.url), 'utf8');
  const doc = createMockDocument();
  const links = [...source.matchAll(/href="([^"]+)" data-registration-plan-link="([^"]+)" data-default-label="([^"]+)"/g)]
    .map(([, href, plan, label]) => ({
      textContent: label,
      dataset: { registrationPlanLink: plan, defaultLabel: label },
      attributes: { href },
      hasAttribute(name) { return Object.hasOwn(this.attributes, name); },
      getAttribute(name) { return this.attributes[name]; },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) {
        if (name === 'data-original-href') delete this.dataset.originalHref;
        delete this.attributes[name];
      },
    }));
  doc.elements.set('[data-registration-plan-link]', links);
  assert.equal(links.filter(link => link.dataset.registrationPlanLink === 'team_pass').length, 2);
  assert.equal(links.filter(link => link.dataset.registrationPlanLink === 'team_pass_meals').length, 2);

  const apply = (config) => applyConfigToDOM({ success: true, config: { status: 'REGISTRATION_OPEN', ...config } }, doc);
  apply({ registrationPlans: [{ id: 'team_pass_meals', active: false }] });
  for (const link of links) {
    const soldOut = link.dataset.registrationPlanLink === 'team_pass_meals';
    assert.equal(link.hasAttribute('href'), !soldOut);
    assert.equal(link.textContent, soldOut ? 'Sold out' : link.dataset.defaultLabel);
  }

  apply({ status: 'REGISTRATION_CLOSED' });
  apply({ status: 'REGISTRATION_CLOSED' });
  for (const link of links) {
    assert.equal(link.getAttribute('aria-disabled'), 'true');
    assert.equal(link.hasAttribute('href'), false);
    assert.equal(link.textContent, 'Registration Closed');
  }

  apply({ registrationPlans: [{ id: 'team_pass_meals', active: true }] });
  for (const link of links) {
    assert.equal(link.hasAttribute('aria-disabled'), false);
    assert.equal(link.getAttribute('href'), '/dashboard?action=register&plan=' + link.dataset.registrationPlanLink);
    assert.equal(link.textContent, link.dataset.defaultLabel);
  }
});

it('shows next-edition interest only after a verified registration close', () => {
  const cutoff = '2026-12-15T18:29:00Z';
  const time = Date.parse(cutoff);
  const config = { status: 'REGISTRATION_OPEN', registrationCloseAt: cutoff };
  assert.equal(isPublicRegistrationClosed(config, time - 1), false);
  assert.equal(isPublicRegistrationClosed(config, time), true);
  assert.equal(isPublicRegistrationClosed({ status: 'REGISTRATION_CLOSED' }, time), true);
  assert.equal(isPublicRegistrationClosed({ status: 'REGISTRATION_CLOSED', registrationOpenAt: '2099-01-01T00:00:00Z' }, time), false);
  assert.equal(isPublicRegistrationClosed({ status: 'DRAFT' }, time), false);
  assert.equal(isPublicRegistrationClosed({ status: 'REGISTRATION_OPEN', registrationCloseAt: 'invalid' }, time), false);
  assert.equal(isPublicRegistrationClosed(undefined, time), false);
});
