/**
 * Content Sync Client Utility
 * Hydrates public Astro pages with live updates from the VAYUTHON Content APIs.
 * Preserves static offline fallbacks if the API is unreachable.
 */

import { announcementLink, announcementSeverity } from './announcement-display';
import { resolveApiBase as getApiBase } from './api-base';

export { getApiBase };

/**
 * Escapes text to safely set inner HTML when needed
 */
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function updateScheduleSummary(items: any[]): void {
  const weekendSpan = document.querySelector<HTMLElement>('[data-schedule-summary="weekend-span"]');
  const nightFirecamp = document.querySelector<HTMLElement>('[data-schedule-summary="night-firecamp"]');

  const itemText = (item: any) => [
    item.day_label,
    item.time_slot,
    item.title,
    item.description,
    item.badge_text,
  ].filter(Boolean).join(' ').toLowerCase();

  const isMorningItem = (item: any) => {
    const text = itemText(item);
    return text.includes('morning') || /\b(?:0?[5-9]|1[01]):[0-5]\d\s*am\b/i.test(item.time_slot || '');
  };

  const hasDayOneMorning = items.some((item: any) => item.day_number === 1 && isMorningItem(item));
  const hasDayTwoMorning = items.some((item: any) => item.day_number === 2 && isMorningItem(item));
  const hasNightActivity = items.some((item: any) => {
    if (item.day_number !== 1) return false;
    const text = itemText(item);
    return /\b(night|midnight|late-night|fun event|community challenge)\b/.test(text);
  });
  const hasFirecamp = items.some((item: any) => /\bcampfire\b|\bfire\s*-?\s*camp\b|\bfirecamp\b/i.test(itemText(item)));

  if (weekendSpan) weekendSpan.hidden = !(hasDayOneMorning && hasDayTwoMorning);
  if (nightFirecamp) nightFirecamp.hidden = !(hasNightActivity && hasFirecamp);
}

function showPublicAnnouncementAlert(announcements: any[]) {
  if (document.querySelector('.public-announcement-dialog')) return;
  const alert = announcements.find(item =>
    item.is_active && item.type === 'modal_alert' && item.id && item.message
    && !sessionStorage.getItem(`vayuthon_public_alert:${item.id}`),
  );
  if (!alert) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'neo-card public-announcement-dialog';
  dialog.dataset.severity = announcementSeverity(alert.severity);
  dialog.setAttribute('aria-labelledby', 'public-announcement-title');
  dialog.setAttribute('aria-describedby', 'public-announcement-message');

  const title = document.createElement('h2');
  title.id = 'public-announcement-title';
  title.textContent = alert.title || 'Event alert';
  const severity = document.createElement('span');
  severity.className = 'announcement-severity';
  severity.dataset.severity = dialog.dataset.severity;
  severity.textContent = dialog.dataset.severity === 'info' ? 'Announcement' : dialog.dataset.severity;
  const message = document.createElement('p');
  message.id = 'public-announcement-message';
  message.textContent = alert.message;
  const actions = document.createElement('div');
  actions.className = 'public-announcement-actions';
  const href = announcementLink(alert.action_url);
  if (href) {
    const link = document.createElement('a');
    link.href = href;
    link.className = 'btn-builder-orange';
    link.textContent = alert.action_text || 'Open link';
    actions.append(link);
  }
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'btn-builder-white';
  dismiss.textContent = 'Dismiss alert';
  dismiss.autofocus = true;
  function dismissAlert() {
    sessionStorage.setItem(`vayuthon_public_alert:${alert.id}`, 'true');
    dialog.close();
  }
  dismiss.addEventListener('click', dismissAlert);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismissAlert();
  });
  actions.prepend(dismiss);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.append(title, severity, message, actions);
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * Syncs the global top announcement ticker with active announcements
 */
export async function syncLayoutTicker(customBase?: string): Promise<void> {
  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/announcements`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.announcements) || data.announcements.length === 0) return;

    showPublicAnnouncementAlert(data.announcements);

    const activeItem = data.announcements.find((item: any) =>
      item.is_active && (item.type ?? item.category) === 'ticker',
    );
    if (!activeItem || !activeItem.message) return;

    // Update announcement texts in both marquee tracks
    const stripParts = document.querySelectorAll('.builder-strip-part');
    stripParts.forEach((part) => {
      const textSpan = part.querySelector('span:not(.strip-badge):not([data-cfg="strip-event-info"])');
      if (textSpan) {
        textSpan.textContent = activeItem.message;
      }
      const badge = part.querySelector('.strip-badge');
      if (badge && announcementSeverity(activeItem.severity) !== 'info') {
        const severity = announcementSeverity(activeItem.severity);
        badge.textContent = { urgent: 'URGENT ALERT', warning: 'WARNING', success: 'UPDATE', info: '' }[severity];
        badge.setAttribute('data-announcement-severity', severity);
      }
    });

    const track = document.querySelector<HTMLElement>('.builder-strip-track');
    if (!track) return;

    const updateDuration = () => {
      // One loop travels half the track because the second half is a duplicate.
      const distance = track.offsetWidth / 2;
      const duration = Math.max(32, distance / 40);
      track.style.setProperty('--announcement-scroll-duration', `${duration}s`);
    };
    updateDuration();
    if (typeof ResizeObserver !== 'undefined') {
      // Recalculate when the web font or responsive spacing changes the track width.
      new ResizeObserver(updateDuration).observe(track);
    }
  } catch {
    // Graceful offline fallback
  }
}

/**
 * Syncs the schedule timeline with active milestones
 */
export async function syncScheduleTimeline(containerId: string = 'schedule-timeline-container', customBase?: string): Promise<void> {
  const container = document.getElementById(containerId);
  if (!container) return;

  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/schedule`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.schedule)) return;

    const items = data.schedule.filter((item: any) => item.is_active);
    updateScheduleSummary(items);
    if (items.length === 0) return;

    // Group items by day
    const getOrder = (item: any) => Number(item.display_order ?? item.sort_order ?? 0);
    const day1Items = items.filter((item: any) => item.day_number === 1).sort((a: any, b: any) => getOrder(a) - getOrder(b));
    const day2Items = items.filter((item: any) => item.day_number === 2).sort((a: any, b: any) => getOrder(a) - getOrder(b));

    const badgeClass = (color: unknown): string => {
      const safeColor = typeof color === 'string' && ['indigo', 'orange', 'emerald', 'purple'].includes(color)
        ? color
        : 'indigo';
      return `badge-tag-${safeColor}`;
    };

    const renderDay = (dayItems: any[], dayNumber: number): string => {
      if (dayItems.length === 0) return '';

      const fallbackLabel = dayNumber === 1
        ? 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF'
        : 'DAY 02 // 20 DEC // FINAL REVIEW & AWARDS';
      const dayLabel = dayItems.find((item: any) => item.day_label)?.day_label || fallbackLabel;
      const dayClass = dayNumber === 1 ? 'schedule-day--one' : 'schedule-day--two';

      const cards = dayItems.map((item: any) => {
        const title = String(item.title || 'Schedule milestone');
        const badgeText = String(item.badge_text || 'MILESTONE');
        const isCodeFreeze = /freeze/i.test(`${title} ${badgeText}`);
        const isFinale = /finale|award|valedictory|prize distribution/i.test(`${title} ${badgeText}`);
        const modifier = isCodeFreeze
          ? ' schedule-event--critical'
          : isFinale
            ? ' schedule-event--finale neo-card-accent-orange'
            : '';
        const badgeModifier = isCodeFreeze ? 'schedule-badge--critical' : badgeClass(item.badge_color);

        return `
          <div class="neo-card schedule-event${modifier}">
            <div class="schedule-event-meta">
              <span class="badge-tag ${badgeModifier}">${escapeHtml(String(item.time_slot || (dayNumber === 1 ? '19 DEC' : '20 DEC MORNING')))}</span>
              <span class="schedule-event-label${isCodeFreeze ? ' schedule-event-label--critical' : ''}">${escapeHtml(badgeText)}</span>
            </div>
            <h2>${escapeHtml(title)}</h2>
            <p>${escapeHtml(String(item.description || ''))}</p>
          </div>
        `;
      }).join('');

      return `
        <div class="schedule-day ${dayClass}">
          <span>${escapeHtml(String(dayLabel))}</span>
          <div aria-hidden="true"></div>
        </div>
        ${cards}
      `;
    };

    container.innerHTML = renderDay(day1Items, 1) + renderDay(day2Items, 2);
  } catch {
    // Keep fallback HTML
  }
}

/**
 * Syncs podium cards and published special prizes with the public prize API
 */
export async function syncPrizesPodium(
  containerId = 'podium-cards-container',
  customBase?: string,
  specialContainerId?: string,
): Promise<void> {
  const container = document.getElementById(containerId);
  const specialContainer = specialContainerId ? document.getElementById(specialContainerId) : null;
  if (!container && !specialContainer) return;

  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/prizes`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.prizes) || data.prizes.length === 0) return;

    const published = data.prizes
      .filter((prize: any) => prize.is_active)
      .sort((a: any, b: any) => Number(a.display_order ?? a.sort_order ?? 0) - Number(b.display_order ?? b.sort_order ?? 0));
    const specialPrizes = published.filter((prize: any) => prize.category === 'special_award');
    if (specialContainer && specialPrizes.length > 0) {
      specialContainer.innerHTML = `
        <h2 id="special-prizes-heading" class="section-title">Special Prizes</h2>
        <div class="prize-special-grid">
          ${specialPrizes.map((prize: any) => {
            const sponsor = String(prize.sponsor_partner || '');
            const title = String(prize.rank_or_title || 'Special Prize');
            const sponsorPrefix = `${sponsor} Perk: `;
            const heading = sponsor && title.startsWith(sponsorPrefix) ? title.slice(sponsorPrefix.length) : title;
            const rewardDescription = String(prize.reward_description ?? '').trim();
            const amount = String(prize.cash_amount ?? '').trim() || rewardDescription;
            const details = [...new Set([String(prize.description ?? '').trim(), rewardDescription])]
              .filter((detail) => detail && detail !== amount);
            return `
              <article class="neo-card prize-card">
                <div>
                  <div class="prize-card-header">
                    <span class="badge-tag badge-tag-indigo">${escapeHtml(sponsor || 'Special Prize')}</span>
                    <span class="prize-card-icon" aria-hidden="true">${escapeHtml(prize.icon_or_emoji || '🎁')}</span>
                  </div>
                  <h3>${escapeHtml(heading)}</h3>
                  ${amount ? `<div class="prize-amount">${escapeHtml(amount)}</div>` : ''}
                  ${details.map((detail) => `<p class="prize-card-copy">${escapeHtml(detail)}</p>`).join('')}
                </div>
                ${prize.eligibility_criteria
                  ? `<p class="prize-perks">${escapeHtml(prize.eligibility_criteria)}</p>` : ''}
                ${Array.isArray(prize.perks) && prize.perks.length
                  ? `<ul class="prize-perks">${prize.perks.map((perk: string) => `<li>${escapeHtml(perk)}</li>`).join('')}</ul>` : ''}
              </article>`;
          }).join('')}
        </div>
      `;
      const label = document.getElementById('special-prizes-stat');
      if (label) label.textContent = '🎁 Special Prizes';
    }

    const items = published.filter((prize: any) => prize.category === 'podium');
    if (!container || items.length === 0) return;

    let html = '';
    items.forEach((prize: any) => {
      const title = String(prize.rank_or_title || prize.title || 'Prize');
      const titleLower = title.toLowerCase();
      const isFirst = titleLower.includes('1st') || titleLower.includes('champion');
      const isSecond = titleLower.includes('2nd');
      const isThird = titleLower.includes('3rd');

      const emoji = String(prize.icon_or_emoji || (isFirst ? '🥇' : isSecond ? '🥈' : isThird ? '🥉' : '🏆'));
      const rankClass = isFirst ? 'first' : isSecond ? 'second' : isThird ? 'third' : 'other';
      const cardAccent = isFirst ? ' neo-card-accent-orange' : '';
      const hasInternship = Boolean(prize.has_internship ?? prize.is_internship);
      const cashAmount = String(prize.cash_amount || prize.amount_display || 'Spot Cheque Award');

      const perksList = Array.isArray(prize.perks)
        ? prize.perks.map((perk: string) => `<li>✓ ${escapeHtml(perk)}</li>`).join('')
        : '';

      html += `
        <div class="neo-card prize-card prize-card--${rankClass}${cardAccent}">
          <div>
            <div class="prize-card-header">
              <span class="badge-tag prize-rank">${escapeHtml(title.toUpperCase())}</span>
              <span class="prize-card-icon" aria-hidden="true">${escapeHtml(emoji)}</span>
            </div>
            <h2>${escapeHtml(title)}</h2>
            <div class="prize-amount">${escapeHtml(cashAmount)}</div>
            <div class="prize-flags">
              ${prize.is_spot_cheque ? '<span class="prize-flag prize-flag--cheque">💵 SPOT CHEQUE</span>' : ''}
              ${hasInternship ? '<span class="prize-flag prize-flag--internship">💼 PAID INTERNSHIP</span>' : ''}
            </div>
            ${prize.description ? `<p class="prize-card-copy">${escapeHtml(String(prize.description))}</p>` : ''}
            ${prize.reward_description ? `<p class="prize-card-copy">${escapeHtml(prize.reward_description)}</p>` : ''}
          </div>
          ${perksList ? `
            <ul class="prize-perks">
              ${perksList}
            </ul>
          ` : ''}
        </div>
      `;
    });

    container.innerHTML = html;
  } catch {
    // Keep fallback HTML
  }
}

interface PublicSponsor {
  name: string;
  tier?: string;
  category?: string;
  subtitle?: string;
  featured_message?: string;
  logo_url?: string;
  website_url?: string;
  is_active?: boolean;
}

function sponsorType(sponsor: PublicSponsor): string {
  const category = sponsor.category?.trim();
  return (category && category.toLowerCase() !== 'partner' ? category : sponsor.tier?.trim() || 'Partner')
    .replace(/[-_]+/g, ' ');
}

function openSponsorDialog(sponsor: PublicSponsor): void {
  let dialog = document.querySelector<HTMLDialogElement>('#sponsor-details-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'sponsor-details-dialog';
    dialog.className = 'sponsor-details-dialog';
    dialog.setAttribute('aria-labelledby', 'sponsor-details-name');
    dialog.innerHTML = `
      <form method="dialog">
        <button type="submit" aria-label="Close" autofocus><span aria-hidden="true">×</span></button>
      </form>
      <h2 id="sponsor-details-name"></h2>
      <p class="sponsor-tier"></p>
      <div class="sponsor-details-copy"></div>
      <a rel="noopener noreferrer" target="_blank">Visit sponsor website</a>
    `;
    document.body.append(dialog);
  }
  dialog.querySelector('h2')!.textContent = sponsor.name;
  const type = sponsorType(sponsor);
  dialog.querySelector('.sponsor-tier')!.textContent = type;
  const details = [...new Set([sponsor.subtitle?.trim(), sponsor.featured_message?.trim()])]
    .filter((value): value is string => !!value && value.toLowerCase() !== type.toLowerCase());
  dialog.querySelector('.sponsor-details-copy')!.replaceChildren(...details.map((detail) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = detail;
    return paragraph;
  }));
  const website = dialog.querySelector('a')!;
  const url = sponsor.website_url && URL.canParse(sponsor.website_url) ? new URL(sponsor.website_url) : null;
  website.hidden = url?.protocol !== 'https:';
  if (url?.protocol === 'https:') website.href = url.href;
  else website.removeAttribute('href');
  dialog.showModal();
}

/**
 * Syncs the sponsors showcase marquee with active partners
 * Only shows the marquee list when sponsors or partners are added
 */
export async function syncSponsorsMarquee(customBase?: string): Promise<void> {
  const marqueeWrappers = document.querySelectorAll<HTMLElement>('.sponsors-showcase-wrapper');

  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/sponsors`, { cache: 'no-cache' });
    if (!res.ok) {
      marqueeWrappers.forEach((w) => { w.style.display = 'none'; });
      return;
    }
    const data = await res.json();
    if (!data.success || !Array.isArray(data.sponsors)) {
      marqueeWrappers.forEach((w) => { w.style.display = 'none'; });
      return;
    }

    const sponsors = (data.sponsors as PublicSponsor[]).filter((s) => s.is_active !== false);

    // Only show marquee list when sponsors or partners are added
    if (sponsors.length === 0) {
      marqueeWrappers.forEach((w) => { w.style.display = 'none'; });
      return;
    }

    // Unhide the marquee wrappers since active sponsors exist
    marqueeWrappers.forEach((w) => { w.style.display = ''; });

    const singleSponsorSet = sponsors.map((s, index) => {
      const isVenueOrAcademic = (s.tier && s.tier.toLowerCase() === 'partner') || (s.category && s.category.toLowerCase().includes('venue'));
      const fallbackIcon = isVenueOrAcademic ? '🏛️' : '🤝';
      const initials = String(s.name || '').trim().split(/\s+/).slice(0, 2)
        .map((word) => word.charAt(0)).join('').toUpperCase() || fallbackIcon;

      return `
        <button type="button" class="sponsor-card" data-sponsor-index="${index}" aria-haspopup="dialog">
          <span class="sponsor-logo-box" aria-hidden="true">
            ${s.logo_url ? `<img src="${escapeHtml(s.logo_url)}" alt="" decoding="async" style="max-height: var(--sponsor-logo-height, 22px); max-width: var(--sponsor-logo-width, 22px);" />` : ''}
            <span class="sponsor-logo-fallback"${s.logo_url ? ' hidden' : ''}>${escapeHtml(initials)}</span>
          </span>
          <span class="sponsor-info">
            <span class="sponsor-name">${escapeHtml(s.name)}</span>
            <span class="sponsor-tier">${escapeHtml(sponsorType(s))}</span>
          </span>
        </button>
      `;
    }).join('');

    // Ensure at least 6-8 items per repetition so CSS marquee animation runs smoothly without gaps
    const repeatTimes = Math.max(1, Math.ceil(8 / sponsors.length));
    const sponsorCards = singleSponsorSet.repeat(repeatTimes);

    const includePartnershipCategories = data.showPartnershipCategoriesWithSponsors === true;
    document.querySelectorAll<HTMLElement>('.sponsors-marquee-track').forEach((track, row) => {
      if (!track.dataset.partnershipCards) {
        // Save initial fallback template cards
        track.dataset.partnershipCards = track.innerHTML;
      }
      const partnershipCards = includePartnershipCategories ? track.dataset.partnershipCards : '';
      const visibleCards = sponsorCards + partnershipCards;
      track.innerHTML = visibleCards + visibleCards;
      track.querySelectorAll<HTMLButtonElement>('[data-sponsor-index]').forEach((card, index) => {
        if (row !== 0 || index >= sponsors.length) card.tabIndex = -1;
      });
      track.onclick = (event) => {
        const card = (event.target as Element).closest<HTMLButtonElement>('[data-sponsor-index]');
        if (card) openSponsorDialog(sponsors[Number(card.dataset.sponsorIndex)]);
      };
      track.querySelectorAll('img').forEach((logo) => {
        const showFallback = () => {
          logo.hidden = true;
          logo.nextElementSibling?.removeAttribute('hidden');
        };
        logo.addEventListener('error', showFallback, { once: true });
        if (logo.complete && !logo.naturalWidth) showFallback();
      });
    });
  } catch {
    marqueeWrappers.forEach((w) => { w.style.display = 'none'; });
  }
}

/**
 * Syncs the guidelines and rulebook sections with live database rules
 */
export async function syncGuidelinesRules(containerId: string = 'rules-sections-container', customBase?: string): Promise<void> {
  const container = document.getElementById(containerId);
  if (!container) return;

  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/rules`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.rules) || data.rules.length === 0) return;

    const rules = data.rules
      .filter((r: any) => r.is_active)
      .sort((a: any, b: any) => (a.display_order ?? a.sort_order ?? 0) - (b.display_order ?? b.sort_order ?? 0));
    if (rules.length === 0) return;

    let html = '';
    rules.forEach((rule: any, idx: number) => {
      const sectionNum = `SECTION ${String(rule.section_number || idx + 1).padStart(2, '0')}`;
      const accent = ['orange', 'emerald', 'purple', 'indigo'].includes(rule.accent_color)
        ? rule.accent_color
        : 'indigo';
      const badgeStyle = `badge-tag-${accent}`;
      const cardAccent = accent === 'orange'
        ? 'neo-card-accent-orange'
        : accent === 'indigo'
          ? 'neo-card-accent-indigo'
          : '';

      const bulletPoints = rule.bullet_points ?? rule.rules_list;
      const bulletsHtml = Array.isArray(bulletPoints)
        ? bulletPoints.map((b: string) => `<li>${escapeHtml(b)}</li>`).join('')
        : '';

      html += `
        <div class="neo-card ${cardAccent}">
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px;">
            <span class="badge-tag ${badgeStyle}">${escapeHtml(sectionNum)}</span>
            <h2 style="font-family: var(--font-display); font-size: 20px; font-weight: 800; margin: 0;">${escapeHtml(rule.section_title ?? rule.title ?? '')}</h2>
          </div>
          <ul style="list-style: disc; padding-left: 20px; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.6; color: var(--text-body);">
            ${bulletsHtml}
          </ul>
        </div>
      `;
    });

    container.innerHTML = html;
  } catch {
    // Keep fallback HTML
  }
}
