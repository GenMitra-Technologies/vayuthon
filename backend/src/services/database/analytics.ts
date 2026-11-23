import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class AnalyticsService {
  private readonly connection: Pick<DatabaseConnection, 'client' | 'isLive'>;

  constructor(connection: AnalyticsService['connection']) {
    this.connection = connection;
  }

  async recordPageView(pageview: {
    path: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
    device?: string;
    visitorId?: string;
    isLiveStream?: boolean;
    metadata?: Record<string, unknown>;
    editionSlug?: string;
  }) {
    const slug = pageview.editionSlug || '2026';
    const payload = {
      edition_slug: slug,
      path: (pageview.path || '/').slice(0, 250),
      referrer: pageview.referrer ? pageview.referrer.slice(0, 500) : null,
      utm_source: pageview.utmSource ? pageview.utmSource.slice(0, 100) : null,
      utm_medium: pageview.utmMedium ? pageview.utmMedium.slice(0, 100) : null,
      utm_campaign: pageview.utmCampaign ? pageview.utmCampaign.slice(0, 100) : null,
      utm_content: pageview.utmContent ? pageview.utmContent.slice(0, 100) : null,
      utm_term: pageview.utmTerm ? pageview.utmTerm.slice(0, 100) : null,
      device_type: pageview.device || 'unknown',
      visitor_id: pageview.visitorId ? pageview.visitorId.slice(0, 100) : null,
      is_live_stream: Boolean(pageview.isLiveStream || (pageview.path && pageview.path.includes('/live'))),
      metadata: pageview.metadata || {},
      created_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { error } = await this.connection.client.from('analytics_pageviews').insert(payload);
        if (error) console.warn('[DatabaseService] Failed to record pageview:', error.message);
        return { success: !error };
      } catch (err: any) {
        console.warn('[DatabaseService] Failed to record pageview exception:', err.message);
        return { success: false };
      }
    }

    mockStorage.pageviews.push(payload);
    return { success: true };
  }

  async getAttributionSummary(editionSlug: string = '2026') {
    let teams: any[] = [];
    let pageviews: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      const { data: teamData } = await this.connection.client
        .from('teams')
        .select('id, team_name, status, utm_source, utm_medium, utm_campaign, initial_referrer, referred_by_code, referrer_type, created_at')
        .eq('edition_slug', editionSlug);
      teams = teamData || [];

      const { data: pvData } = await this.connection.client
        .from('analytics_pageviews')
        .select('path, referrer, utm_source, utm_medium, utm_campaign, is_live_stream, created_at')
        .eq('edition_slug', editionSlug);
      pageviews = pvData || [];
    } else {
      teams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug);
      pageviews = mockStorage.pageviews.filter((p: any) => p.edition_slug === editionSlug);
    }

    const countBy = (arr: any[], key: string, fallback: string = 'direct / untagged') => {
      const counts: Record<string, { total: number; confirmed: number }> = {};
      for (const item of arr) {
        const val = (item[key] ? String(item[key]).trim().toLowerCase() : fallback) || fallback;
        if (!counts[val]) counts[val] = { total: 0, confirmed: 0 };
        counts[val].total += 1;
        if (['confirmed', 'checked_in'].includes(item.status)) {
          counts[val].confirmed += 1;
        }
      }
      return counts;
    };

    const referrerDomains: Record<string, { total: number; confirmed: number }> = {};
    for (const t of teams) {
      let domain = 'direct / none';
      if (t.initial_referrer) {
        try {
          domain = new URL(t.initial_referrer).hostname.replace(/^www\./, '');
        } catch {
          domain = t.initial_referrer.slice(0, 50);
        }
      }
      if (!referrerDomains[domain]) referrerDomains[domain] = { total: 0, confirmed: 0 };
      referrerDomains[domain].total += 1;
      if (['confirmed', 'checked_in'].includes(t.status)) {
        referrerDomains[domain].confirmed += 1;
      }
    }

    const pageviewPaths: Record<string, number> = {};
    const pageviewSources: Record<string, number> = {};
    let liveStreamViews = 0;

    for (const pv of pageviews) {
      const p = pv.path || '/';
      pageviewPaths[p] = (pageviewPaths[p] || 0) + 1;
      const s = pv.utm_source ? String(pv.utm_source).trim().toLowerCase() : (pv.referrer ? 'referrer' : 'direct');
      pageviewSources[s] = (pageviewSources[s] || 0) + 1;
      if (pv.is_live_stream || p.includes('/live')) {
        liveStreamViews += 1;
      }
    }

    return {
      registrations: {
        total: teams.length,
        confirmed: teams.filter((t) => ['confirmed', 'checked_in'].includes(t.status)).length,
        bySource: countBy(teams, 'utm_source'),
        byMedium: countBy(teams, 'utm_medium'),
        byCampaign: countBy(teams, 'utm_campaign'),
        byReferralCode: countBy(teams, 'referred_by_code', 'none'),
        byReferrerDomain: referrerDomains,
      },
      viewers: {
        totalViews: pageviews.length,
        liveStreamViews,
        topPages: Object.entries(pageviewPaths)
          .map(([path, views]) => ({ path, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
        topSources: Object.entries(pageviewSources)
          .map(([source, views]) => ({ source, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
      },
    };
  }
}
