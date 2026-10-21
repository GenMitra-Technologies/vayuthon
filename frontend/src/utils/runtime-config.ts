/**
 * VAYUTHON V2 Runtime Database-Driven Configuration
 * 
 * Fetches operational event configuration from the V2 API at runtime
 * and safely updates the public homepage DOM using textContent.
 * 
 * Invariants:
 * - Application timezone is strictly Asia/Kolkata (IST).
 * - Registration fee is always ₹999 per team (never multiplied by squad count).
 * - Registration never appears open on API failures, missing data, or errors.
 * - Meaningful static HTML fallbacks are preserved.
 * - Caching uses 'no-cache' so database updates reflect immediately without rebuild.
 * - No unsafe innerHTML injection.
 */

import {
  formatCalendarDate,
  formatCalendarDateShort,
  formatStartEndTimeDisplay,
} from './timezone.ts';

export interface EventConfigVenue {
  name?: string;
  address?: string;
  status?: 'proposed' | 'confirmed' | string;
}

export interface EventConfigContact {
  email?: string;
  phone?: string;
  websiteUrl?: string;
}

export interface EventConfigData {
  title?: string;
  tagline?: string;
  status?: string;
  currentPhase?: string;
  timezone?: string;
  eventDate?: string;
  eventDateDisplay?: string;
  dateStatus?: 'planned' | 'confirmed' | string;
  durationHours?: number;
  timeStatus?: string;
  startAt?: string | null;
  endAt?: string | null;
  startEndTimeDisplay?: string;
  registrationOpenAt?: string | null;
  registrationOpenAtDisplay?: string | null;
  registrationCloseAt?: string | null;
  registrationCloseAtDisplay?: string | null;
  submissionDeadline?: string | null;
  submissionDeadlineDisplay?: string | null;
  minTeamSize?: number;
  maxTeamSize?: number;
  allowSolo?: boolean;
  eligibilitySummary?: string;
  registrationFee?: number;
  feeUnit?: string;
  currency?: string;
  eventFormat?: string;
  venue?: EventConfigVenue;
  totalPrizePool?: string;
  prizeStatus?: string;
  contact?: EventConfigContact;
  enabledPaymentGateways?: string[];
}

export interface InspirationAreaItem {
  sparkNumber: number;
  name: string;
  description: string;
}

export interface EventConfigResponse {
  success: boolean;
  edition?: string;
  config?: EventConfigData;
  inspirationAreas?: InspirationAreaItem[];
  error?: string;
}

/**
 * Validates and parses the raw JSON response from GET /api/config
 */
export function parseEventConfig(payload: any): EventConfigResponse | null {
  if (!payload || typeof payload !== 'object') return null;
  if (payload.success !== true) return null;
  if (!payload.config || typeof payload.config !== 'object') return null;

  return {
    success: true,
    edition: typeof payload.edition === 'string' ? payload.edition : undefined,
    config: payload.config,
    inspirationAreas: Array.isArray(payload.inspirationAreas)
      ? payload.inspirationAreas.filter(
          (item: any) =>
            item &&
            typeof item === 'object' &&
            typeof item.sparkNumber === 'number' &&
            typeof item.name === 'string'
        )
      : undefined,
  };
}

/**
 * Format registration fee displays (strictly per squad / per team, never multiplied)
 */
export function formatFeeDisplay(fee = 999, unit = 'per_team', currency = 'INR') {
  const symbol = currency === 'INR' ? '₹' : currency;
  const normalizedFee = Number.isFinite(fee) ? fee : 999;
  return {
    pill: `${symbol}${normalizedFee} / Team`,
    workbench: `${symbol}${normalizedFee} (TEAM OR SOLO)`,
    rulesText: `${symbol}${normalizedFee} per squad (team or solo, not per participant).`,
  };
}

/**
 * Format registration status displays and button texts
 * Safety rule: only 'REGISTRATION_OPEN' produces an open state. Everything else defaults to closed.
 */
export function formatRegistrationStatus(status?: string, minTeam = 1, maxTeam = 5) {
  const isOpen = status === 'REGISTRATION_OPEN';
  const squadRange = `${minTeam || 1}–${maxTeam || 5}`;

  if (isOpen) {
    return {
      isOpen: true,
      pill: 'Registration: Open',
      workbench: 'REGISTRATION_OPEN',
      ctaText: `Register Squad (${squadRange} Members)`,
      statusColor: '#10B981',
    };
  }

  return {
    isOpen: false,
    pill: 'Registration: Closed',
    workbench: 'REGISTRATION_CLOSED',
    ctaText: 'Opening Date To Be Announced',
    statusColor: '#F59E0B',
  };
}

/**
 * Format date display safely using IST calendar formatter without timezone shift
 */
export function formatEventDateDisplay(eventDate = '2026-12-19', eventDateDisplay?: string) {
  const full = eventDateDisplay || formatCalendarDate(eventDate);
  const short = formatCalendarDateShort(eventDate);
  return {
    full,
    short,
    workbench: full.toUpperCase(),
  };
}

/**
 * Format duration display
 */
export function formatDurationDisplay(hours = 24) {
  const h = Number(hours) || 24;
  return {
    hours: h,
    pill: `(${h} Hours)`,
    workbench: `${h} HOURS NON-STOP`,
    strip: `${h}-HOUR HACKATHON`,
  };
}

/**
 * Format start/end time announcement safely
 */
export function formatTimeAnnouncement(
  timeStatus?: string,
  startEndTimeDisplay?: string,
  startAt?: string | null,
  endAt?: string | null
) {
  if (timeStatus === 'confirmed' && (startEndTimeDisplay || (startAt && endAt))) {
    const text = startEndTimeDisplay || formatStartEndTimeDisplay(startAt, endAt, timeStatus);
    return {
      pill: `Time: ${text}`,
      workbench: text.toUpperCase(),
    };
  }

  return {
    pill: 'Time: To be announced',
    workbench: 'TO BE ANNOUNCED',
  };
}

/**
 * Format timezone display
 */
export function formatTimezoneDisplay(tz = 'Asia/Kolkata') {
  if (!tz || tz.toLowerCase() === 'asia/kolkata') {
    return 'ASIA/KOLKATA (IST, UTC+05:30)';
  }
  return tz.toUpperCase();
}

/**
 * Format prize pool status
 */
export function formatPrizeStatus(prizeStatus?: string, totalPrizePool?: string) {
  const isAnnounced =
    prizeStatus === 'announced' &&
    Boolean(totalPrizePool) &&
    totalPrizePool?.trim().toLowerCase() !== 'to be announced';

  if (isAnnounced) {
    return {
      isAnnounced: true,
      tag: 'Status: Announced',
      fact: `OFFICIAL FACT: TOTAL PRIZE POOL ${totalPrizePool?.trim().toUpperCase()}`,
    };
  }

  return {
    isAnnounced: false,
    tag: 'Status: Confirmation Pending',
    fact: 'OFFICIAL FACT: TOTAL PRIZE POOL TO BE ANNOUNCED',
  };
}

/**
 * Safely updates DOM elements with runtime configuration.
 * Never uses innerHTML with external strings.
 */
export function applyConfigToDOM(
  response: EventConfigResponse,
  targetDoc: Document | Element = typeof document !== 'undefined' ? document : (null as any)
): boolean {
  if (!targetDoc) return false;
  const parsed = parseEventConfig(response);
  if (!parsed || !parsed.config) return false;

  const cfg = parsed.config;

  // Safe helper to update textContent
  const setText = (selector: string, text: string | undefined | null) => {
    if (text === undefined || text === null) return;
    const elements = targetDoc.querySelectorAll(selector);
    elements.forEach((el) => {
      el.textContent = text;
    });
  };

  // Safe helper to update attributes
  const setAttr = (selector: string, attr: string, value: string | undefined | null) => {
    if (!value) return;
    const elements = targetDoc.querySelectorAll(selector);
    elements.forEach((el) => {
      el.setAttribute(attr, value);
    });
  };

  // 1. Tagline & Titles
  if (cfg.tagline) {
    setText('[data-cfg="hero-tagline"]', cfg.tagline);
  }

  // 2. Dates & Duration
  const dateInfo = formatEventDateDisplay(cfg.eventDate, cfg.eventDateDisplay);
  const durInfo = formatDurationDisplay(cfg.durationHours);

  const dateLabel = cfg.dateStatus === 'confirmed' ? dateInfo.short : 'Planned 19–20 Dec 2026';
  setText('[data-cfg="pill-date-duration"]', `${dateLabel} ${durInfo.pill}`);
  setText('[data-cfg="wb-event-date"]', cfg.dateStatus === 'confirmed' ? dateInfo.workbench : 'PLANNED 19–20 DECEMBER 2026 · CONFIRMATION PENDING');
  setText('[data-cfg="wb-duration"]', durInfo.workbench);

  // 3. Timezone & Start/End time
  const timeInfo = formatTimeAnnouncement(cfg.timeStatus, cfg.startEndTimeDisplay, cfg.startAt, cfg.endAt);
  setText('[data-cfg="pill-time"]', timeInfo.pill);
  setText('[data-cfg="wb-timezone"]', formatTimezoneDisplay(cfg.timezone));
  setText('[data-cfg="wb-start-end"]', timeInfo.workbench);

  // 4. Registration fee (strictly per team, invariant)
  const feeInfo = formatFeeDisplay(cfg.registrationFee, cfg.feeUnit, cfg.currency);
  setText('[data-cfg="pill-fee"]', feeInfo.pill);
  setText('[data-cfg="wb-fee"]', feeInfo.workbench);
  setText('[data-cfg="rules-fee-text"]', feeInfo.rulesText);

  // 5. Registration status & CTAs
  const regStatus = formatRegistrationStatus(cfg.status, cfg.minTeamSize, cfg.maxTeamSize);
  setText('[data-cfg="pill-status"]', regStatus.pill);
  setText('[data-cfg="wb-status"]', regStatus.workbench);

  const wbStatusEl = targetDoc.querySelector('[data-cfg="wb-status"]');
  if (wbStatusEl && (wbStatusEl as HTMLElement).style) {
    (wbStatusEl as HTMLElement).style.color = regStatus.statusColor;
  }

  // Update CTA button labels
  setText('[data-cfg="reg-cta-text"]', regStatus.ctaText);
  setText('[data-cfg="final-reg-cta-text"]', regStatus.ctaText);

  if (regStatus.isOpen) {
    targetDoc.querySelectorAll('[data-cfg="reg-cta"]').forEach((el) => {
      el.setAttribute('aria-disabled', 'false');
      const target = el.getAttribute('data-registration-href');
      if (target) el.setAttribute('href', target);
      el.removeAttribute('tabindex');
    });
  } else {
    targetDoc.querySelectorAll('[data-cfg="reg-cta"]').forEach((el) => {
      el.setAttribute('aria-disabled', 'true');
      el.removeAttribute('href');
      el.setAttribute('tabindex', '-1');
    });
  }

  // 6. Venue & Campus Info
  const venueName = cfg.venue?.name || 'Chalapathi University';
  const venueConfirmed = cfg.venue?.status === 'confirmed';
  setText('[data-cfg="pill-venue"]', `${venueConfirmed ? '' : 'Proposed: '}${venueName}, AP`);
  setText('[data-cfg="wb-venue"]', `${venueName.toUpperCase()}, AP (${venueConfirmed ? 'CONFIRMED' : 'PROPOSED'})`);
  setText(
    '[data-cfg="sprint-venue"]',
    `Proposed venue: ${venueName}, Mothadaka (AP). Facilities remain pending written confirmation.`
  );
  setText(
    '[data-cfg="rules-venue-text"]',
    `Workspace, power, equipment, and internet arrangements at ${venueName} are pending confirmation.`
  );
  setText(
    '[data-cfg="footer-venue"]',
    'Organized by GenMitra Innovations LLP'
  );

  // Announcement strip in Layout
  setText(
    '[data-cfg="strip-event-info"]',
    `${cfg.dateStatus === 'confirmed' ? dateInfo.short.toUpperCase() : 'PLANNED 19–20 DEC 2026'} • ${venueConfirmed ? '' : 'PROPOSED: '}${venueName.toUpperCase()} • ${durInfo.strip}`
  );

  // 7. Contact Information
  if (cfg.contact?.email) {
    const email = cfg.contact.email.trim();
    setText('[data-cfg="contact-email"]', email);
    setAttr('[data-cfg="contact-email"]', 'href', `mailto:${encodeURIComponent(email)}`);
  }
  if (cfg.contact?.phone) {
    const phone = cfg.contact.phone.trim();
    setText('[data-cfg="contact-phone"]', phone);
    setAttr('[data-cfg="contact-phone"]', 'href', `tel:${phone.replace(/[^0-9+]/g, '')}`);
  }
  if (cfg.contact?.websiteUrl) {
    const siteUrl = cfg.contact.websiteUrl.trim();
    try {
      const parsedUrl = new URL(siteUrl);
      if (['http:', 'https:'].includes(parsedUrl.protocol)) {
        setText('[data-cfg="contact-website"]', parsedUrl.hostname);
        setAttr('[data-cfg="contact-website"]', 'href', parsedUrl.toString());
      }
    } catch {
      // Ignore invalid URL
    }
  }

  // 8. Prize Announcement
  const prizeInfo = formatPrizeStatus(cfg.prizeStatus, cfg.totalPrizePool);
  setText('[data-cfg="prize-tag"]', prizeInfo.tag);
  setText('[data-cfg="prize-fact"]', prizeInfo.fact);

  // 9. Inspiration Areas
  if (Array.isArray(parsed.inspirationAreas) && parsed.inspirationAreas.length > 0) {
    parsed.inspirationAreas.forEach((spark) => {
      const tiles = targetDoc.querySelectorAll(`[data-spark-num="${spark.sparkNumber}"]`);
      tiles.forEach((tile) => {
        const noEl = tile.querySelector('.spark-no');
        const titleEl = tile.querySelector('.spark-title');
        const descEl = tile.querySelector('.spark-desc');
        const chipEl = tile.querySelector('.spark-chip');

        if (noEl) noEl.textContent = `SPARK // ${String(spark.sparkNumber).padStart(2, '0')}`;
        if (titleEl) titleEl.textContent = spark.name;
        if (descEl) descEl.textContent = spark.description;
        if (chipEl) chipEl.textContent = spark.sparkNumber === 10 ? 'Wildcard Area' : 'Optional Area';
      });
    });
  }

  return true;
}

/**
 * Fetches operational configuration and applies to the DOM.
 * Returns true if configuration was fetched and applied successfully.
 */
export async function fetchAndApplyRuntimeConfig(
  apiUrl: string,
  customFetch: typeof fetch = typeof fetch !== 'undefined' ? fetch : (null as any),
  targetDoc: Document | Element = typeof document !== 'undefined' ? document : (null as any)
): Promise<{ success: boolean; data?: EventConfigResponse; error?: string }> {
  try {
    if (!apiUrl) {
      console.warn('[VAYUTHON V2] No PUBLIC_API_URL provided. Preserving safe static fallback.');
      return { success: false, error: 'No API URL provided' };
    }

    const cleanUrl = apiUrl.replace(/\/+$/, '');
    const fetchFn = customFetch || fetch;

    const res = await fetchFn(`${cleanUrl}/api/config`, {
      method: 'GET',
      cache: 'no-cache',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      console.warn(
        `[VAYUTHON V2] Failed to fetch runtime config: HTTP ${res.status}. Preserving safe static fallback.`
      );
      return { success: false, error: `HTTP ${res.status}` };
    }

    const json = await res.json();
    const applied = applyConfigToDOM(json, targetDoc);

    if (!applied) {
      console.warn(
        '[VAYUTHON V2] Invalid runtime config payload structure. Preserving safe static fallback.'
      );
      return { success: false, data: json, error: 'Invalid config structure' };
    }

    return { success: true, data: json };
  } catch (err: any) {
    console.warn(
      '[VAYUTHON V2] Error loading runtime config. Preserving safe static fallback:',
      err?.message || err
    );
    return { success: false, error: err?.message || 'Network error' };
  }
}
