import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

const isUUID = (val: unknown): val is string =>
  typeof val === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

export class EventContentService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'logLeaderboardAudit'>;

  constructor(
    connection: EventContentService['connection'],
    db: EventContentService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ==========================================================================
  // SCHEDULE ITEMS MANAGEMENT
  // ==========================================================================
  async getSchedule(editionSlug: string, all = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        let query = this.connection.client
          .from('schedule_items')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('day_number', { ascending: true })
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase schedule_items query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Schedule fallback error:', err.message);
      }
    }
    return (mockStorage.scheduleItems as any[])
      .filter((item) => item.edition_slug === editionSlug && (all || item.is_active))
      .sort((a, b) => a.day_number - b.day_number || a.display_order - b.display_order);
  }

  async createScheduleItem(editionSlug: string, itemData: Record<string, any>) {
    this.connection.assertCanExecute();
    const itemRecord: Record<string, any> = {
      ...(itemData.id && isUUID(itemData.id) ? { id: itemData.id } : {}),
      edition_slug: editionSlug,
      day_number: Number(itemData.day_number || 1),
      day_label: itemData.day_label || 'DAY 01 // 19 DEC',
      time_slot: itemData.time_slot || '09:00 AM',
      title: itemData.title || 'Schedule Item',
      description: itemData.description || '',
      badge_text: itemData.badge_text || 'MILESTONE',
      badge_color: itemData.badge_color || 'indigo',
      display_order: Number(itemData.display_order || 0),
      is_active: itemData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('schedule_items')
          .insert(itemRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createScheduleItem live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createScheduleItem live insert error:', err.message);
      }
    }

    const fallbackItem = {
      id: itemData.id || crypto.randomUUID(),
      ...itemRecord,
    };
    mockStorage.scheduleItems.push(fallbackItem);
    return fallbackItem;
  }

  async updateScheduleItem(id: string, updates: Record<string, any>) {
    this.connection.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('schedule_items')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateScheduleItem live error:', err.message);
      }
    }

    const item = (mockStorage.scheduleItems as any[]).find((i) => i.id === id);
    if (!item) throw new Error(`Schedule item '${id}' not found`);
    Object.assign(item, updatePayload);
    return item;
  }

  async deleteScheduleItem(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        const { error } = await this.connection.client.from('schedule_items').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteScheduleItem live error:', err.message);
      }
    }

    const index = (mockStorage.scheduleItems as any[]).findIndex((i) => i.id === id);
    if (index !== -1) {
      mockStorage.scheduleItems.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // PRIZES & AWARDS MANAGEMENT
  // ==========================================================================
  async getPrizes(editionSlug: string, all = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        let query = this.connection.client
          .from('prizes')
          .select('*, linked_sponsor:sponsors(name, edition_slug, is_active)')
          .eq('edition_slug', editionSlug)
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) {
          return data.map(({ linked_sponsor: sponsor, ...prize }) => ({
            ...prize,
            sponsor_partner: !all && sponsor?.is_active && sponsor.edition_slug === editionSlug
              ? sponsor.name
              : prize.sponsor_partner,
          }));
        }
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase prizes query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Prizes fallback error:', err.message);
      }
    }
    return (mockStorage.prizes as any[])
      .filter((p) => p.edition_slug === editionSlug && (all || p.is_active))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createPrize(editionSlug: string, prizeData: Record<string, any>) {
    this.connection.assertCanExecute();
    const isSpecial = prizeData.category === 'special_award';
    const prizeRecord: Record<string, any> = {
      ...(prizeData.id && isUUID(prizeData.id) ? { id: prizeData.id } : {}),
      edition_slug: editionSlug,
      category: prizeData.category || 'podium',
      rank_or_title: prizeData.rank_or_title || 'Award Category',
      cash_amount: prizeData.cash_amount || (isSpecial ? '' : 'Spot Cheque Cash Prize'),
      perks: Array.isArray(prizeData.perks) ? prizeData.perks : [],
      icon_or_emoji: prizeData.icon_or_emoji || '🏆',
      sponsor_partner: prizeData.sponsor_partner || null,
      is_spot_cheque: isSpecial ? prizeData.is_spot_cheque === true : prizeData.is_spot_cheque !== false,
      has_internship: prizeData.has_internship === true,
      display_order: Number(prizeData.display_order || 0),
      is_active: isSpecial ? prizeData.is_active === true : prizeData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    for (const field of ['description', 'winner_type', 'reward_description', 'eligibility_criteria', 'sponsor_id']) {
      if (prizeData[field] !== undefined) prizeRecord[field] = prizeData[field];
    }
    if (isSpecial && prizeRecord.winner_type === undefined) prizeRecord.winner_type = 'team';

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('prizes')
        .insert(prizeRecord)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data;
    }

    const fallbackPrize = {
      id: prizeData.id || crypto.randomUUID(),
      ...prizeRecord,
    };
    mockStorage.prizes.push(fallbackPrize);
    return fallbackPrize;
  }

  async updatePrize(id: string, updates: Record<string, any>) {
    this.connection.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('prizes')
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data;
    }

    const prize = (mockStorage.prizes as any[]).find((p) => p.id === id);
    if (!prize) throw new Error(`Prize '${id}' not found`);
    Object.assign(prize, updatePayload);
    return prize;
  }

  async deletePrize(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        const { error } = await this.connection.client.from('prizes').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deletePrize live error:', err.message);
      }
    }

    const index = (mockStorage.prizes as any[]).findIndex((p) => p.id === id);
    if (index !== -1) {
      mockStorage.prizes.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // SPONSORS & PARTNERS MANAGEMENT
  // ==========================================================================
  async getSponsors(editionSlug: string, all = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client
        .from('sponsors')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('display_order', { ascending: true });
      if (!all) {
        const now = new Date().toISOString();
        query = query
          .eq('is_active', true)
          .eq('is_confirmed', true)
          .eq('is_approved', true)
          .or(`published_from.is.null,published_from.lte.${now}`)
          .or(`published_until.is.null,published_until.gte.${now}`);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Database error fetching sponsors: ${error.message}`);
      return data || [];
    }
    const now = Date.now();
    return (mockStorage.sponsors as any[])
      .filter((s) => s.edition_slug === editionSlug && (all || (
        s.is_active && s.is_confirmed && s.is_approved
        && (!s.published_from || new Date(s.published_from).getTime() <= now)
        && (!s.published_until || new Date(s.published_until).getTime() >= now)
      )))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createSponsor(editionSlug: string, sponsorData: Record<string, any>) {
    this.connection.assertCanExecute();
    const sponsorRecord: Record<string, any> = {
      ...(sponsorData.id && isUUID(sponsorData.id) ? { id: sponsorData.id } : {}),
      edition_slug: editionSlug,
      name: sponsorData.name || 'Sponsor Name',
      tier: sponsorData.tier || 'partner',
      subtitle: sponsorData.subtitle || '',
      logo_url: sponsorData.logo_url || null,
      website_url: sponsorData.website_url || null,
      display_order: Number(sponsorData.display_order || 0),
      category: sponsorData.category || 'partner',
      is_active: sponsorData.is_active === true,
      is_confirmed: sponsorData.is_confirmed === true,
      is_approved: sponsorData.is_approved === true,
      is_featured: sponsorData.is_featured === true,
      featured_message: sponsorData.featured_message || '',
      banner_url: sponsorData.banner_url || null,
      offer_url: sponsorData.offer_url || null,
      offer_label: sponsorData.offer_label || null,
      offer_description: sponsorData.offer_description || null,
      offer_instructions: sponsorData.offer_instructions || null,
      offer_is_approved: sponsorData.offer_is_approved === true,
      published_from: sponsorData.published_from || null,
      published_until: sponsorData.published_until || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('sponsors')
        .insert(sponsorRecord)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error creating sponsor: ${error?.message || 'No record returned'}`);
      return data;
    }

    const fallbackSponsor = {
      id: sponsorData.id || crypto.randomUUID(),
      ...sponsorRecord,
    };
    mockStorage.sponsors.push(fallbackSponsor);
    return fallbackSponsor;
  }

  async updateSponsor(id: string, updates: Record<string, any>) {
    this.connection.assertCanExecute();
    const sanitizedUpdates = { ...updates };
    if ('subtitle' in sanitizedUpdates && (sanitizedUpdates.subtitle === null || sanitizedUpdates.subtitle === undefined)) {
      sanitizedUpdates.subtitle = '';
    }
    if ('category' in sanitizedUpdates && (sanitizedUpdates.category === null || sanitizedUpdates.category === undefined)) {
      sanitizedUpdates.category = 'partner';
    }
    if ('featured_message' in sanitizedUpdates && (sanitizedUpdates.featured_message === null || sanitizedUpdates.featured_message === undefined)) {
      sanitizedUpdates.featured_message = '';
    }
    const updatePayload = {
      ...sanitizedUpdates,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('sponsors')
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error updating sponsor: ${error?.message || 'No record returned'}`);
      return data;
    }

    const sponsor = (mockStorage.sponsors as any[]).find((s) => s.id === id);
    if (!sponsor) throw new Error(`Sponsor '${id}' not found`);
    Object.assign(sponsor, updatePayload);
    return sponsor;
  }

  async deleteSponsor(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('sponsors').delete().eq('id', id);
      if (error) throw new Error(`Database error deleting sponsor: ${error.message}`);
      return true;
    }

    const index = (mockStorage.sponsors as any[]).findIndex((s) => s.id === id);
    if (index !== -1) {
      mockStorage.sponsors.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // PUBLIC INQUIRIES
  // ==========================================================================
  async createPublicInquiry(params: {
    editionSlug: string;
    inquiryType: 'contact' | 'sponsorship';
    name: string;
    organization?: string | null;
    email: string;
    phone?: string | null;
    subject?: string | null;
    message: string;
    sponsorshipTier?: string | null;
  }) {
    this.connection.assertCanExecute();
    const inquiry = {
      edition_slug: params.editionSlug,
      inquiry_type: params.inquiryType,
      name: params.name,
      organization: params.organization || null,
      email: params.email,
      phone: params.phone || null,
      subject: params.subject || null,
      message: params.message,
      sponsorship_tier: params.sponsorshipTier || null,
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('public_inquiries')
        .insert(inquiry)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error creating inquiry: ${error?.message || 'No record returned'}`);
      return data;
    }

    const record = {
      id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...inquiry,
      status: 'new',
      created_at: new Date().toISOString(),
    };
    const inquiries = ((mockStorage as any).publicInquiries ||= []);
    inquiries.push(record);
    return record;
  }

  async getPublicInquiries(editionSlug: string, inquiryType?: 'contact' | 'sponsorship') {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client
        .from('public_inquiries')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (inquiryType) query = query.eq('inquiry_type', inquiryType);
      const { data, error } = await query;
      if (error) throw new Error(`Database error fetching inquiries: ${error.message}`);
      return data || [];
    }

    return (((mockStorage as any).publicInquiries || []) as any[])
      .filter((inquiry) => inquiry.edition_slug === editionSlug && (!inquiryType || inquiry.inquiry_type === inquiryType))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  // ==========================================================================
  // RULES & POLICIES MANAGEMENT
  // ==========================================================================
  async getRules(editionSlug: string, all = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        let query = this.connection.client
          .from('rules')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase rules query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Rules fallback error:', err.message);
      }
    }
    return (mockStorage.rules as any[])
      .filter((r) => r.edition_slug === editionSlug && (all || r.is_active))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createRule(editionSlug: string, ruleData: Record<string, any>) {
    this.connection.assertCanExecute();
    const ruleRecord: Record<string, any> = {
      ...(ruleData.id && isUUID(ruleData.id) ? { id: ruleData.id } : {}),
      edition_slug: editionSlug,
      section_number: String(ruleData.section_number || '01').padStart(2, '0'),
      section_title: ruleData.section_title || 'Rulebook Section',
      category: ruleData.category || 'general',
      accent_color: ruleData.accent_color || 'indigo',
      bullet_points: Array.isArray(ruleData.bullet_points) ? ruleData.bullet_points : [],
      display_order: Number(ruleData.display_order || 0),
      is_active: ruleData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('rules')
          .insert(ruleRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createRule live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createRule live error:', err.message);
      }
    }

    const fallbackRule = {
      id: ruleData.id || crypto.randomUUID(),
      ...ruleRecord,
    };
    mockStorage.rules.push(fallbackRule);
    return fallbackRule;
  }

  async updateRule(id: string, updates: Record<string, any>) {
    this.connection.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('rules')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateRule live error:', err.message);
      }
    }

    const rule = (mockStorage.rules as any[]).find((r) => r.id === id);
    if (!rule) throw new Error(`Rule '${id}' not found`);
    Object.assign(rule, updatePayload);
    return rule;
  }

  async deleteRule(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        const { error } = await this.connection.client.from('rules').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteRule live error:', err.message);
      }
    }

    const index = (mockStorage.rules as any[]).findIndex((r) => r.id === id);
    if (index !== -1) {
      mockStorage.rules.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // ANNOUNCEMENTS & TICKER MANAGEMENT
  // ==========================================================================
  async getAnnouncements(editionSlug: string, all = false, audiences = ['all', 'public']) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        let query = this.connection.client
          .from('announcements')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false });
        if (!all) {
          query = query.eq('is_active', true).in('target_audience', audiences);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase announcements query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Announcements fallback error:', err.message);
      }
    }
    return (mockStorage.announcements as any[])
      .filter((a) => a.edition_slug === editionSlug && (all || (a.is_active && audiences.includes(a.target_audience))))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async createAnnouncement(editionSlug: string, annData: Record<string, any>) {
    this.connection.assertCanExecute();
    const annRecord: Record<string, any> = {
      ...(annData.id && isUUID(annData.id) ? { id: annData.id } : {}),
      edition_slug: editionSlug,
      message: annData.message || 'Announcement Message',
      type: annData.type || 'ticker',
      severity: annData.severity || 'info',
      target_audience: annData.target_audience || 'all',
      action_url: annData.action_url || null,
      action_text: annData.action_text || null,
      is_active: annData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('announcements')
          .insert(annRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createAnnouncement live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createAnnouncement live error:', err.message);
      }
    }

    const fallbackAnn = {
      id: annData.id || crypto.randomUUID(),
      ...annRecord,
    };
    mockStorage.announcements.push(fallbackAnn);
    return fallbackAnn;
  }

  async updateAnnouncement(id: string, updates: Record<string, any>) {
    this.connection.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        const { data, error } = await this.connection.client
          .from('announcements')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateAnnouncement live error:', err.message);
      }
    }

    const ann = (mockStorage.announcements as any[]).find((a) => a.id === id);
    if (!ann) throw new Error(`Announcement '${id}' not found`);
    Object.assign(ann, updatePayload);
    return ann;
  }

  async deleteAnnouncement(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      try {
        const { error } = await this.connection.client.from('announcements').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteAnnouncement live error:', err.message);
      }
    }

    const index = (mockStorage.announcements as any[]).findIndex((a) => a.id === id);
    if (index !== -1) {
      mockStorage.announcements.splice(index, 1);
      return true;
    }
    return false;
  }

  // ============================================================================
  // Credibility Page Content
  // ============================================================================
  async getCredibilityContent() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client.from('event_credibility_content').select('*');
      if (data && data.length > 0) {
        const obj: Record<string, any> = {};
        data.forEach((row: any) => {
          obj[row.key] = row.content;
        });
        return obj;
      }
    }
    return mockStorage.eventCredibilityContent || {};
  }

  async updateCredibilityContent(key: string, content: any, actorId?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('event_credibility_content')
        .upsert({ key, title: key, content, updated_at: new Date().toISOString() });
      if (error) throw new Error(`Failed to update credibility content: ${error.message}`);
    } else {
      mockStorage.eventCredibilityContent[key] = content;
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'UPDATE_CREDIBILITY_CONTENT',
      targetType: 'content',
      targetId: key,
      reason: `Updated credibility content block '${key}'`,
      details: content,
    });

    return { success: true, key, content };
  }
}
