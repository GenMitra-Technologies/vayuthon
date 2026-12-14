import { REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';
import { publicCapacityMessage, type RegistrationCapacity } from '../../../shared/registration-capacity.ts';
/**
 * VAYUTHON Runtime Database-Driven Configuration
 * 
 * Fetches operational event configuration from the event API at runtime
 * and safely updates the public homepage DOM using textContent.
 * 
 * Invariants:
 * - Application timezone is strictly Asia/Kolkata (IST).
 * - Both registration plans are fixed per-team prices, never multiplied by squad count.
 * - Registration never appears open on API failures, missing data, or errors.
 * - Meaningful static HTML fallbacks are preserved.
 * - Caching uses 'no-cache' so database updates reflect immediately without rebuild.
 * - No unsafe innerHTML injection.
 */

import { eventData } from '../data/event.ts';

import {
  formatCalendarDate,
  formatCalendarDateShort,
  formatDateTimeIST,
  formatStartEndTimeDisplay,
} from './timezone.ts';

export interface EventConfigVenue {
  name?: string;
  address?: string;
}

export interface EventConfigContact {
  email?: string;
  phone?: string;
  websiteUrl?: string;
}

export interface EventConfigData {
  registrationCapacity?: RegistrationCapacity;
  title?: string;
  tagline?: string;
  status?: string;
  currentPhase?: string;
  timezone?: string;
  liveStreamStatus?: string | null;
  liveStreamUrl?: string | null;
  live_stream_status?: string | null;
  live_stream_url?: string | null;
  eventDate?: string;
  eventDateDisplay?: string;
  durationHours?: number;
  timeStatus?: string;
  startAt?: string | null;
  endAt?: string | null;
  startEndTimeDisplay?: string;
  registrationOpenAt?: string | null;
  registrationOpenAtDisplay?: string | null;
  registrationCloseAt?: string | null;
  registrationCloseAtDisplay?: string | null;
  submissionStartAt?: string | null;
  submissionStartAtDisplay?: string | null;
  submissionDeadline?: string | null;
  submissionDeadlineDisplay?: string | null;
  minTeamSize?: number;
  maxTeamSize?: number;
  allowSolo?: boolean;
  eligibilitySummary?: string;
  registrationFee?: number;
  registrationPlans?: Array<{ id: string; name: string; price: number; mealsIncluded: boolean; active?: boolean }>;
  feeUnit?: string;
  currency?: string;
  eventFormat?: string;
  venue?: EventConfigVenue;
  totalPrizePool?: string;
  prizeStatus?: string;
  contact?: EventConfigContact;
  enabledPaymentGateways?: string[];
  completingPaymentSignalEnabled?: boolean;
  completingPaymentCount?: number | null;
  waitlistCount?: number;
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
export function formatFeeDisplay(_fee?: number, _unit = 'per_team', _currency = 'INR') {
  const regular = REGISTRATION_PLANS.team_pass;
  const meals = REGISTRATION_PLANS.team_pass_meals;
  const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const regularPrice = format.format(regular.price);
  const mealsPrice = format.format(meals.price);
  return {
    hero: `${regularPrice} / ${mealsPrice} per team`,
    pill: `${regularPrice} or ${mealsPrice} / Team`,
    workbench: `${regularPrice} OR ${mealsPrice} PER TEAM`,
    rulesText: `${regular.name} ${regularPrice} per team; ${meals.name} ${mealsPrice} per team.`,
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
    ctaText: 'Registration Closed',
    statusColor: '#EF4444',
  };
}

export type RegistrationCountdownState = {
  mode: 'closing' | 'opens-on' | 'closed' | 'open-no-deadline';
  label: string;
  targetAt: string | null;
  display: string | null;
};

/**
 * Determines the registration clock from the authoritative operational state.
 * A live ticking clock is only permitted while registration is open and a
 * future closing timestamp has been configured. This prevents an event-date
 * fallback from being mistaken for a registration deadline.
 */
export function getRegistrationCountdownState(
  status?: string,
  registrationOpenAt?: string | null,
  registrationCloseAt?: string | null,
  now: number = Date.now()
): RegistrationCountdownState {
  const parseTimestamp = (value?: string | null) => {
    if (typeof value !== 'string') return null;
    // A countdown requires a real date, explicit clock time and timezone.
    const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.exec(value);
    if (!match) return null;
    const calendarDate = new Date(`${match[1]}T00:00:00Z`);
    if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== match[1]) return null;
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? { value, timestamp } : null;
  };

  const registrationOpen = parseTimestamp(registrationOpenAt);
  const registrationClose = parseTimestamp(registrationCloseAt);

  if (registrationOpen && registrationOpen.timestamp > now) {
    return {
      mode: 'opens-on',
      label: 'REGISTRATION OPENS',
      targetAt: null,
      display: formatDateTimeIST(registrationOpen.value),
    };
  }

  if (status === 'REGISTRATION_OPEN' && registrationClose && registrationClose.timestamp > now) {
    return {
      mode: 'closing',
      label: 'CLOSES IN',
      targetAt: registrationClose.value,
      display: null,
    };
  }

  if (status === 'REGISTRATION_OPEN' && registrationClose && registrationClose.timestamp <= now) {
    return {
      mode: 'closed',
      label: 'REGISTRATION CLOSED',
      targetAt: null,
      display: 'Registration deadline has passed',
    };
  }

  if (status === 'REGISTRATION_OPEN') {
    return {
      mode: 'open-no-deadline',
      label: 'REGISTRATION OPEN',
      targetAt: null,
      display: 'Closing time to be announced',
    };
  }

  return {
    mode: 'closed',
    label: 'REGISTRATION CLOSED',
    targetAt: null,
    display: 'Opening date to be announced',
  };
}

const postRegistrationStatuses = new Set([
  'REGISTRATION_CLOSED', 'DEVELOPMENT', 'EVALUATION', 'FINAL_JURY', 'RESULTS_PUBLISHED', 'ARCHIVED',
]);
export const NEXT_EDITION_INTEREST_LABEL = 'Register interest for the next edition';
export const NEXT_EDITION_INTEREST_HREF = '/next-edition/';

export function isPublicRegistrationClosed(config?: Pick<EventConfigData, 'status' | 'registrationOpenAt' | 'registrationCloseAt'>, now = Date.now()) {
  if (!config?.status) return false;
  const clock = getRegistrationCountdownState(config.status, config.registrationOpenAt, config.registrationCloseAt, now);
  if (clock.mode === 'opens-on') return false;
  return postRegistrationStatuses.has(config.status) || (
    config.status === 'REGISTRATION_OPEN' && clock.mode === 'closed'
  );
}

/**
 * Format date display safely using IST calendar formatter without timezone shift
 */
export function formatEventDateDisplay(eventDate = '2026-12-19', eventDateDisplay?: string) {
  const full = eventDateDisplay || formatCalendarDate(eventDate);
  // Preserve an explicitly configured range instead of collapsing it to the start day.
  const short = eventDateDisplay || formatCalendarDateShort(eventDate);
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
 * Format prize status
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
      fact: `OFFICIAL FACT: PRIZES ${totalPrizePool?.trim().toUpperCase()}`,
    };
  }

  return {
    isAnnounced: false,
    tag: 'Status: Confirmation Pending',
    fact: 'OFFICIAL FACT: SPOT CHEQUES & PAID INTERNSHIP',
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

  const mealsPlanSoldOut = cfg.registrationPlans?.find(plan => plan.id === 'team_pass_meals')?.active === false;
  targetDoc.querySelectorAll<HTMLElement>('[data-plan-meals-card]').forEach((card) => {
    card.classList?.toggle?.('plan-meals-sold-out', mealsPlanSoldOut);
  });
  targetDoc.querySelectorAll<HTMLElement>('[data-plan-meals-status]').forEach((el) => {
    if (mealsPlanSoldOut) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  });
  targetDoc.querySelectorAll<HTMLElement>('[data-plan-meals-label]').forEach((el) => {
    if (mealsPlanSoldOut) el.setAttribute('hidden', '');
    else el.removeAttribute('hidden');
  });
  targetDoc.querySelectorAll<HTMLElement>('[data-plan-meals-limited]').forEach((el) => {
    if (mealsPlanSoldOut) el.setAttribute('hidden', '');
    else el.removeAttribute('hidden');
  });
  targetDoc.querySelectorAll<HTMLElement>('[data-plan-meals-benefit]').forEach((el) => {
    el.textContent = mealsPlanSoldOut ? 'Meals included' : 'Meals included · Limited slots';
  });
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
  // The API can send a single-day label even for the published two-day event.
  const publishedStartDay = eventData.dates.start.slice(0, 10);
  const singleDayLabel = cfg.eventDate ? formatCalendarDate(cfg.eventDate) : '';
  const dateLabel = (!cfg.eventDate || cfg.eventDate === publishedStartDay) &&
    (!cfg.eventDateDisplay || cfg.eventDateDisplay === singleDayLabel)
    ? eventData.dates.display : cfg.eventDateDisplay;
  const dateInfo = formatEventDateDisplay(cfg.eventDate, dateLabel);
  const durInfo = formatDurationDisplay(cfg.durationHours);

  setText('[data-cfg="pill-date-duration"]', `${dateInfo.short} ${durInfo.pill}`);
  setText('[data-cfg="wb-event-date"]', dateInfo.workbench);
  setText('[data-cfg="wb-duration"]', durInfo.workbench);

  // 3. Timezone & Start/End time
  const timeInfo = formatTimeAnnouncement(cfg.timeStatus, cfg.startEndTimeDisplay, cfg.startAt, cfg.endAt);
  setText('[data-cfg="pill-time"]', timeInfo.pill);
  setText('[data-cfg="wb-timezone"]', formatTimezoneDisplay(cfg.timezone));
  setText('[data-cfg="wb-start-end"]', timeInfo.workbench);

  // 4. Registration fee (strictly per team, invariant)
  const feeInfo = formatFeeDisplay();
  setText('[data-cfg="pill-fee"]', feeInfo.pill);
  setText('[data-cfg="hero-registration-fee"]', feeInfo.hero);
  setText('[data-cfg="wb-fee"]', feeInfo.workbench);
  setText('[data-cfg="rules-fee-text"]', feeInfo.rulesText);

  // 5. Registration status & CTAs
  const registrationClock = getRegistrationCountdownState(
    cfg.status,
    cfg.registrationOpenAt,
    cfg.registrationCloseAt,
  );
  const registrationWindowOpen =
    registrationClock.mode === 'closing' || registrationClock.mode === 'open-no-deadline';
  const capacityFull = registrationWindowOpen && cfg.registrationCapacity?.full === true;
  const registrationAvailable = registrationWindowOpen && !capacityFull;
  const nextEditionInterest = isPublicRegistrationClosed(cfg);
  const regStatus = formatRegistrationStatus(
    registrationAvailable ? 'REGISTRATION_OPEN' : undefined,
    cfg.minTeamSize,
    cfg.maxTeamSize,
  );
  setText('[data-cfg="pill-status"]', capacityFull ? 'Registration: Full' : regStatus.pill);
  setText('[data-cfg="wb-status"]', capacityFull ? 'REGISTRATION_FULL' : regStatus.workbench);

  const wbStatusEl = targetDoc.querySelector('[data-cfg="wb-status"]');
  if (wbStatusEl && (wbStatusEl as HTMLElement).style) {
    (wbStatusEl as HTMLElement).style.color = regStatus.statusColor;
  }

  // Update CTA button labels
  const ctaText = capacityFull ? 'Join the waitlist' : regStatus.ctaText;
  setText('[data-cfg="reg-cta-text"]', ctaText);
  setText('[data-cfg="final-reg-cta-text"]', ctaText);

  setText('[data-cfg="carousel-reg-cta-text"]', ctaText);
  setText('[data-cfg="enroll-payment-note"]', capacityFull
    ? 'Joining the waitlist does not reserve a spot.'
    : registrationAvailable ? 'Complete payment to confirm your team’s spot.' : '');

  const nextEditionText = (link: HTMLAnchorElement) => link.querySelector?.<HTMLElement>('[data-next-edition-label]');
  targetDoc.querySelectorAll<HTMLElement>('[data-next-edition-closed-only]').forEach(element => {
    if (nextEditionInterest) element.removeAttribute('hidden');
    else element.setAttribute('hidden', '');
  });
  targetDoc.querySelectorAll<HTMLElement>('[data-next-edition-not-yet]').forEach(element => {
    if (nextEditionInterest) element.setAttribute('hidden', '');
    else element.removeAttribute('hidden');
  });

  for (const selector of ['[data-cfg="reg-cta"]', '[data-cfg="final-reg-cta"]', '[data-cfg="carousel-reg-cta"]']) {
    targetDoc.querySelectorAll<HTMLAnchorElement>(selector).forEach((link) => {
      if (nextEditionInterest && link.getAttribute('data-next-edition-replacement') != null) {
        const original = link.getAttribute('href');
        if (original && original !== NEXT_EDITION_INTEREST_HREF) link.setAttribute('data-registration-href', original);
        link.setAttribute('href', NEXT_EDITION_INTEREST_HREF);
        link.setAttribute('aria-disabled', 'false');
        const label = nextEditionText(link);
        if (label) label.textContent = NEXT_EDITION_INTEREST_LABEL;
        return;
      }
      link.setAttribute('aria-disabled', registrationWindowOpen ? 'false' : 'true');
      if (selector === '[data-cfg="carousel-reg-cta"]') link.setAttribute('aria-label', ctaText);
      if (registrationWindowOpen) {
        const href = link.getAttribute('data-registration-href');
        if (href) link.setAttribute('href', href);
      } else {
        const href = link.getAttribute('href');
        if (href && href !== NEXT_EDITION_INTEREST_HREF) link.setAttribute('data-registration-href', href);
        link.removeAttribute('href');
      }
    });
  }

  // Keep public signup and plan buttons in sync with live availability.
  const signupClosed = Boolean(cfg.status) && !registrationWindowOpen;
  const signupLinks = [
    ...targetDoc.querySelectorAll<HTMLAnchorElement>('[data-registration-plan-link]'),
    ...targetDoc.querySelectorAll<HTMLAnchorElement>('[data-registration-signup-link]'),
  ];
  signupLinks.forEach((link) => {
    if (!link.dataset || typeof link.hasAttribute !== 'function') return;
    if (nextEditionInterest && link.getAttribute('data-next-edition-replacement') != null) {
      const original = link.getAttribute('href');
      if (original && original !== NEXT_EDITION_INTEREST_HREF) link.dataset.originalHref = original;
      link.setAttribute('href', NEXT_EDITION_INTEREST_HREF);
      link.removeAttribute('aria-disabled');
      link.removeAttribute('tabindex');
      link.textContent = NEXT_EDITION_INTEREST_LABEL;
      return;
    }
    const isPlan = Boolean(link.dataset.registrationPlanLink);
    const disabledLabel = signupClosed ? 'Registration Closed'
      : isPlan && capacityFull ? 'Registration Full'
      : link.dataset.registrationPlanLink === 'team_pass_meals' && mealsPlanSoldOut ? 'Sold out'
      : null;
    if (disabledLabel) {
      const original = link.getAttribute('href');
      if (original && original !== NEXT_EDITION_INTEREST_HREF) link.dataset.originalHref = original;
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      link.setAttribute('tabindex', '-1');
      link.textContent = disabledLabel;
      return;
    }

    if (link.dataset.originalHref) {
      link.setAttribute('href', link.dataset.originalHref);
      link.removeAttribute('data-original-href');
      link.removeAttribute('aria-disabled');
      link.removeAttribute('tabindex');
    }
    const label = !isPlan && capacityFull ? 'Check the waitlist' : link.dataset.defaultLabel;
    if (label && link.textContent !== label) link.textContent = label;
  });
  if (cfg.status) {
    const planStatus = capacityFull && registrationWindowOpen ? 'Paid squad slots are full. Check the registration portal for waitlist options.'
      : registrationClock.mode === 'closing' ? 'Registration closes ' + formatDateTimeIST(registrationClock.targetAt) + '.'
      : registrationClock.mode === 'open-no-deadline' ? 'Registration is open. The closing time has not been announced.'
      : registrationClock.mode === 'opens-on' ? 'Registration opens ' + registrationClock.display + '.'
      : 'Registration is closed.';
    setText('[data-plan-registration-status]', planStatus);
    setText('[data-guide-registration-status]', planStatus);
  }

  const capacity = registrationWindowOpen ? cfg.registrationCapacity : undefined;
  const capacityText = capacity ? publicCapacityMessage(capacity) : '';
  const heroCapacityText = capacity?.full ? capacityText
    : capacity && capacity.limit !== null && capacity.limit > 0
      && capacity.remaining !== null && Number.isSafeInteger(capacity.remaining) && capacity.remaining > 0
      && capacity.confirmed * 5 >= capacity.limit * 4
      ? `Limited slots · ${capacity.remaining} left`
      : '';
  targetDoc.querySelectorAll('[data-registration-capacity]').forEach(el => {
    const text = el.getAttribute('data-home-remaining-slots') !== null ? heroCapacityText : capacityText;
    el.textContent = text;
    if (text) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  });

  const completingText = registrationAvailable && cfg.completingPaymentCount && cfg.completingPaymentCount > 0
    ? `⚡ ${cfg.completingPaymentCount} squad${cfg.completingPaymentCount === 1 ? '' : 's'} completing payment right now`
    : '';
  targetDoc.querySelectorAll('[data-completing-payment]').forEach(el => {
    el.textContent = completingText;
    if (completingText) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  });

  // 6. Venue & Campus Info
  const venueName = cfg.venue?.name || 'Chalapathi University';
  setText('[data-cfg="pill-venue"]', `${venueName}, AP`);
  setText('[data-cfg="wb-venue"]', `${venueName.toUpperCase()}, AP`);
  setText(
    '[data-cfg="sprint-venue"]',
    `Arrive at ${venueName}, Mothadaka (AP). Grab your workbench and connect to campus Wi-Fi. A personal power strip is recommended if you need extra sockets.`
  );
  setText(
    '[data-cfg="rules-venue-text"]',
    `Power outlets at squad tables, campus Wi-Fi, and workspace seating at ${venueName}. A personal power strip is recommended if you need extra sockets.`
  );
  setText(
    '[data-cfg="footer-venue"]',
    'Organized by GenMitra Innovations LLP'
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
      console.warn('[VAYUTHON] No PUBLIC_API_URL provided. Preserving safe static fallback.');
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
        `[VAYUTHON] Failed to fetch runtime config: HTTP ${res.status}. Preserving safe static fallback.`
      );
      return { success: false, error: `HTTP ${res.status}` };
    }

    const json = await res.json();
    const applied = applyConfigToDOM(json, targetDoc);

    if (!applied) {
      console.warn(
        '[VAYUTHON] Invalid runtime config payload structure. Preserving safe static fallback.'
      );
      return { success: false, data: json, error: 'Invalid config structure' };
    }

    return { success: true, data: json };
  } catch (err: any) {
    console.warn(
      '[VAYUTHON] Error loading runtime config. Preserving safe static fallback:',
      err?.message || err
    );
    return { success: false, error: err?.message || 'Network error' };
  }
}
