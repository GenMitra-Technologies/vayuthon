/**
 * Content Sync Client Utility
 * Hydrates public Astro pages with live updates from the VAYUTHON Content APIs.
 * Preserves static offline fallbacks if the API is unreachable.
 */

function getApiBase(customBase?: string): string {
  if (customBase) return customBase;
  if (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) {
    return (window as any).PUBLIC_API_URL;
  }
  return (import.meta as any).env?.PUBLIC_API_URL || 'http://localhost:8787';
}

/**
 * Escapes text to safely set inner HTML when needed
 */
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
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

    // Find the latest active announcement or ticker
    const activeItem = data.announcements.find((a: any) => a.is_active && (a.category === 'ticker' || a.category === 'broadcast' || a.category === 'banner')) || data.announcements[0];
    if (!activeItem || !activeItem.message) return;

    // Update announcement texts in both marquee tracks
    const stripParts = document.querySelectorAll('.builder-strip-part');
    stripParts.forEach((part) => {
      const textSpan = part.querySelector('span:not(.strip-badge):not([data-cfg="strip-event-info"])');
      if (textSpan) {
        textSpan.textContent = activeItem.message;
      }
      const badge = part.querySelector('.strip-badge');
      if (badge && activeItem.severity === 'urgent') {
        badge.textContent = 'URGENT ALERT';
        (badge as HTMLElement).style.background = '#DC2626';
      }
    });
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
    if (!data.success || !Array.isArray(data.schedule) || data.schedule.length === 0) return;

    const items = data.schedule.filter((item: any) => item.is_active);
    if (items.length === 0) return;

    // Group items by day
    const day1Items = items.filter((item: any) => item.day_number === 1).sort((a: any, b: any) => a.sort_order - b.sort_order);
    const day2Items = items.filter((item: any) => item.day_number === 2).sort((a: any, b: any) => a.sort_order - b.sort_order);

    let html = '';

    if (day1Items.length > 0) {
      html += `
        <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 4px;">
          <span style="background: var(--brand-orange); color: #FFFFFF; font-family: var(--font-mono); font-size: 13px; font-weight: 800; padding: 6px 14px; border-radius: 8px; border: 1.5px solid var(--text-main); box-shadow: 2px 2px 0 var(--text-main);">
            DAY 01 // SATURDAY MORNING TO NIGHT
          </span>
          <div style="flex: 1; height: 2px; background: var(--border-dark);"></div>
        </div>
      `;

      day1Items.forEach((item: any) => {
        html += `
          <div class="neo-card">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span class="badge-tag badge-tag-indigo">${escapeHtml(item.time_slot || 'SATURDAY')}</span>
              <span style="font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); font-weight: 700;">MILESTONE</span>
            </div>
            <h3 style="font-family: var(--font-display); font-size: 18px; font-weight: 800; margin: 0 0 6px;">
              ${escapeHtml(item.title)}
            </h3>
            <p style="font-size: 14px; line-height: 1.6; color: var(--text-body); margin: 0;">
              ${escapeHtml(item.description || '')}
            </p>
          </div>
        `;
      });
    }

    if (day2Items.length > 0) {
      html += `
        <div style="display: flex; align-items: center; gap: 14px; margin: 16px 0 4px;">
          <span style="background: var(--brand-indigo); color: #FFFFFF; font-family: var(--font-mono); font-size: 13px; font-weight: 800; padding: 6px 14px; border-radius: 8px; border: 1.5px solid var(--text-main); box-shadow: 2px 2px 0 var(--text-main);">
            DAY 02 // SUNDAY MORNING (EVENT FINALE)
          </span>
          <div style="flex: 1; height: 2px; background: var(--border-dark);"></div>
        </div>
      `;

      day2Items.forEach((item: any) => {
        const isCodeFreeze = item.title.toLowerCase().includes('freeze');
        const cardStyle = isCodeFreeze ? 'border-left: 6px solid #DC2626;' : '';
        html += `
          <div class="neo-card" style="${cardStyle}">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span class="badge-tag ${isCodeFreeze ? '' : 'badge-tag-orange'}" style="${isCodeFreeze ? 'background: #FEE2E2; color: #DC2626; border: 1px solid #FCA5A5;' : ''}">${escapeHtml(item.time_slot || 'SUNDAY MORNING')}</span>
              <span style="font-family: var(--font-mono); font-size: 11px; color: ${isCodeFreeze ? '#DC2626' : 'var(--text-muted)'}; font-weight: 700;">${isCodeFreeze ? 'CODE FREEZE' : 'FINALE'}</span>
            </div>
            <h3 style="font-family: var(--font-display); font-size: 18px; font-weight: 800; margin: 0 0 6px;">
              ${escapeHtml(item.title)}
            </h3>
            <p style="font-size: 14px; line-height: 1.6; color: var(--text-body); margin: 0;">
              ${escapeHtml(item.description || '')}
            </p>
          </div>
        `;
      });
    }

    container.innerHTML = html;
  } catch {
    // Keep fallback HTML
  }
}

/**
 * Syncs the prizes podium cards with live awards from the database
 */
export async function syncPrizesPodium(containerId: string = 'podium-cards-container', customBase?: string): Promise<void> {
  const container = document.getElementById(containerId);
  if (!container) return;

  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/prizes`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.prizes) || data.prizes.length === 0) return;

    const items = data.prizes.filter((p: any) => p.is_active).sort((a: any, b: any) => a.sort_order - b.sort_order);
    if (items.length === 0) return;

    let html = '';
    items.forEach((prize: any) => {
      const isFirst = prize.rank_or_title.toLowerCase().includes('1st') || prize.rank_or_title.toLowerCase().includes('champion');
      const isSecond = prize.rank_or_title.toLowerCase().includes('2nd');
      const isThird = prize.rank_or_title.toLowerCase().includes('3rd');

      const emoji = isFirst ? '🥇' : isSecond ? '🥈' : isThird ? '🥉' : '🏆';
      const order = isFirst ? 2 : isSecond ? 1 : isThird ? 3 : 4;
      const cardBg = isFirst ? '#0B0F19' : '#FFFFFF';
      const textColor = isFirst ? '#FFFFFF' : 'var(--text-main)';
      const bodyColor = isFirst ? '#94A3B8' : 'var(--text-body)';

      const perksList = Array.isArray(prize.perks)
        ? prize.perks.map((perk: string) => `<li>✓ ${escapeHtml(perk)}</li>`).join('')
        : '';

      html += `
        <div class="neo-card ${isFirst ? 'neo-card-accent-orange' : ''}" style="display: flex; flex-direction: column; justify-content: space-between; order: ${order}; background: ${cardBg}; color: ${textColor}; ${isFirst ? 'transform: translateY(-8px); border-width: 2.5px;' : ''}">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
              <span class="badge-tag" style="${isFirst ? 'background: var(--brand-orange); color: #FFFFFF; font-weight: 800;' : isSecond ? 'background: #EEF2FF; color: var(--brand-indigo);' : 'background: #ECFDF5; color: #047857;'}">${escapeHtml(prize.rank_or_title.toUpperCase())}</span>
              <span style="font-size: ${isFirst ? '32px' : '28px'};">${emoji}</span>
            </div>
            <h2 style="font-family: var(--font-display); font-size: ${isFirst ? '28px' : '24px'}; font-weight: ${isFirst ? '900' : '800'}; color: ${textColor}; margin-bottom: 6px;">
              ${escapeHtml(prize.rank_or_title)}
            </h2>
            <div style="font-family: var(--font-mono); font-size: 18px; font-weight: 800; color: ${isFirst ? 'var(--brand-orange)' : isSecond ? 'var(--brand-indigo)' : '#059669'}; margin-bottom: 10px;">
              ${escapeHtml(prize.cash_amount || prize.amount_display || 'Funding pending — amount TBA')}
            </div>
            <div style="display: inline-flex; gap: 8px; align-items: center; margin-bottom: 14px;">
              ${prize.is_spot_cheque ? '<span style="background: var(--brand-orange); color: #FFFFFF; font-family: var(--font-mono); font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 6px;">💵 SPOT CHEQUE</span>' : ''}
              ${(prize.has_internship || prize.is_internship) ? '<span style="background: rgba(16, 185, 129, 0.2); color: #34D399; font-family: var(--font-mono); font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(16, 185, 129, 0.4);">💼 PAID INTERNSHIP</span>' : ''}
            </div>
            <p style="font-size: 13px; line-height: 1.6; color: ${bodyColor}; margin-bottom: 16px;">
              ${escapeHtml(prize.description || '')}
            </p>
          </div>
          ${perksList ? `
            <ul style="list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 12px; border-top: 1px dashed ${isFirst ? 'rgba(255,255,255,0.2)' : 'var(--border-light)'}; padding-top: 14px; color: ${isFirst ? '#E2E8F0' : 'inherit'};">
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

/**
 * Syncs the sponsors showcase marquee with active partners
 */
export async function syncSponsorsMarquee(customBase?: string): Promise<void> {
  try {
    const apiBase = getApiBase(customBase);
    const res = await fetch(`${apiBase}/api/content/sponsors`, { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success || !Array.isArray(data.sponsors) || data.sponsors.length === 0) return;

    const sponsors = data.sponsors.filter((s: any) => s.is_active);
    if (sponsors.length === 0) return;

    const track = document.querySelector('.sponsors-marquee-track.track-left');
    if (!track) return;

    let cardsHtml = '';
    sponsors.forEach((s: any) => {
      cardsHtml += `
        <div class="sponsor-card">
          <div class="sponsor-logo-box">
            ${s.logo_url ? `<img src="${escapeHtml(s.logo_url)}" alt="${escapeHtml(s.name)}" style="max-height: 22px; max-width: 22px; object-fit: contain;" />` : `<span>🤝</span>`}
          </div>
          <div class="sponsor-info">
            <span class="sponsor-name">${escapeHtml(s.name)}</span>
            <span class="sponsor-tier">${escapeHtml(s.tier || 'Partner')}</span>
          </div>
        </div>
      `;
    });

    // Duplicate set to preserve seamless infinite marquee loop
    track.innerHTML = cardsHtml + cardsHtml;
  } catch {
    // Keep fallback HTML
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

    const rules = data.rules.filter((r: any) => r.is_active).sort((a: any, b: any) => a.sort_order - b.sort_order);
    if (rules.length === 0) return;

    let html = '';
    rules.forEach((rule: any, idx: number) => {
      const sectionNum = `SECTION ${String(rule.section_number || idx + 1).padStart(2, '0')}`;
      const badgeStyle = rule.category === 'conduct' || rule.category === 'code' ? 'badge-tag-orange' : 'badge-tag-indigo';
      const cardAccent = rule.category === 'conduct' ? 'neo-card-accent-orange' : '';

      const bulletsHtml = Array.isArray(rule.rules_list)
        ? rule.rules_list.map((b: string) => `<li>${escapeHtml(b)}</li>`).join('')
        : '';

      html += `
        <div class="neo-card ${cardAccent}">
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px;">
            <span class="badge-tag ${badgeStyle}">${sectionNum}</span>
            <h2 style="font-family: var(--font-display); font-size: 20px; font-weight: 800; margin: 0;">${escapeHtml(rule.title)}</h2>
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
