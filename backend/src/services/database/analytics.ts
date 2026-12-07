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

  private async *readAttributionRows(
    table: 'teams' | 'analytics_pageviews',
    columns: string,
    editionSlug: string,
  ) {
    const client = this.connection.client;
    if (!client) throw new Error('Unable to load attribution summary.');
    let cursor: string | undefined;
    while (true) {
      let query = client.from(table).select(columns).eq('edition_slug', editionSlug).order('id', { ascending: true });
      if (cursor) query = query.gt('id', cursor);
      const { data, error } = await query.limit(500);
      if (error || !Array.isArray(data)) throw new Error('Unable to load attribution summary.');
      if (data.length === 0) break;
      for (const result of data) {
        const row = result as unknown as Record<string, any>;
        if (typeof row.id !== 'string' || !row.id || (cursor && row.id <= cursor)) {
          throw new Error('Unable to load attribution summary.');
        }
        cursor = row.id;
        yield row;
      }
    }
  }

  async getAttributionSummary(editionSlug: string = '2026') {
    const teams: any[] = [];
    let pageviews: AsyncIterable<Record<string, any>> | any[];

    if (this.connection.isLive && this.connection.client) {
      for await (const row of this.readAttributionRows(
        'teams', 'id, status, utm_source, utm_medium, utm_campaign, initial_referrer, referred_by_code', editionSlug,
      )) {
        teams.push(row);
      }
      pageviews = this.readAttributionRows('analytics_pageviews', 'id, path, referrer, utm_source, is_live_stream', editionSlug);
    } else {
      teams.push(...mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug));
      pageviews = mockStorage.pageviews.filter((p: any) => p.edition_slug === editionSlug);
    }

    const countBy = (arr: any[], key: string, fallback: string = 'direct / untagged') => {
      const counts = new Map<string, { total: number; confirmed: number }>();
      for (const item of arr) {
        const val = (item[key] ? String(item[key]).trim().toLowerCase() : fallback) || fallback;
        const entry = counts.get(val) ?? { total: 0, confirmed: 0 };
        entry.total++;
        if (['confirmed', 'checked_in'].includes(item.status)) entry.confirmed++;
        counts.set(val, entry);
      }
      return Object.fromEntries(counts);
    };

    const referrerDomains = new Map<string, { total: number; confirmed: number }>();
    for (const t of teams) {
      let domain = 'direct / none';
      if (t.initial_referrer) {
        try {
          domain = new URL(t.initial_referrer).hostname.replace(/^www\./, '');
        } catch {
          domain = t.initial_referrer.slice(0, 50);
        }
      }
      const entry = referrerDomains.get(domain) ?? { total: 0, confirmed: 0 };
      entry.total++;
      if (['confirmed', 'checked_in'].includes(t.status)) entry.confirmed++;
      referrerDomains.set(domain, entry);
    }

    const pageviewPaths = new Map<string, number>();
    const pageviewSources = new Map<string, number>();
    let liveStreamViews = 0;
    let totalViews = 0;

    for await (const pv of pageviews) {
      totalViews++;
      const p = pv.path || '/';
      pageviewPaths.set(p, (pageviewPaths.get(p) || 0) + 1);
      const s = pv.utm_source ? String(pv.utm_source).trim().toLowerCase() : (pv.referrer ? 'referrer' : 'direct');
      pageviewSources.set(s, (pageviewSources.get(s) || 0) + 1);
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
        byReferrerDomain: Object.fromEntries(referrerDomains),
      },
      viewers: {
        totalViews,
        liveStreamViews,
        topPages: Array.from(pageviewPaths)
          .map(([path, views]) => ({ path, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
        topSources: Array.from(pageviewSources)
          .map(([source, views]) => ({ source, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
      },
    };
  }
}
