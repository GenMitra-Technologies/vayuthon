import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class RedemptionsService {
  private readonly connection: Pick<DatabaseConnection, 'client'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig' | 'getRedemptionItems'>;

  constructor(
    connection: RedemptionsService['connection'],
    db: RedemptionsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ==========================================
  // 2. MULTI-MEAL & SWAG REDEMPTION (CONFIGURABLE PLAN PERKS)
  // ==========================================
  async getRedemptionItems(editionSlug: string, options?: { strict?: boolean }) {
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('event_config')
        .select('redemption_items')
        .eq('edition_slug', editionSlug)
        .maybeSingle();
      const liveItems = data?.redemption_items;
      if (options?.strict) {
        if (error || !Array.isArray(liveItems)) throw new Error('Unable to load perk settings. Please retry.');
        return liveItems;
      }
      if (!error && Array.isArray(liveItems) && liveItems.length > 0) return liveItems;
    }

    const items = (mockStorage.config as any)?.redemption_items;
    if (Array.isArray(items) && items.length > 0) return items;

    return [
      { key: 'swag_kit', label: 'Welcome Swag & ID Kit', category: 'swag', maxCount: 1, maxAllowed: 1, stationName: 'Registration Desk', eligiblePlans: ['team_pass', 'team_pass_meals'], isActive: true },
      { key: 'meal_midnight_snack', label: 'Midnight Snack & Coffee', category: 'snack', maxCount: 1, maxAllowed: 1, stationName: 'Cafeteria Counter', eligiblePlans: ['team_pass', 'team_pass_meals'], isActive: true },
      { key: 'meal_day1_lunch', label: 'Lunch on 19 Dec', category: 'meal', maxCount: 1, maxAllowed: 1, stationName: 'Dining Hall Gate A', eligiblePlans: ['team_pass_meals'], isActive: true },
      { key: 'meal_day1_dinner', label: 'Dinner on 19 Dec', category: 'meal', maxCount: 1, maxAllowed: 1, stationName: 'Dining Hall Gate A', eligiblePlans: ['team_pass_meals'], isActive: true },
    ];
  }

  async updateRedemptionItems(editionSlug: string, items: Array<any>) {
    const normalized = items.map((it: any) => ({
      key: String(it.key).trim().toLowerCase().replace(/\s+/g, '_'),
      label: String(it.label || '').trim(),
      category: it.category || 'meal',
      maxCount: Number(it.maxCount ?? it.maxAllowed ?? 1),
      maxAllowed: Number(it.maxCount ?? it.maxAllowed ?? 1),
      stationName: it.stationName || 'Main Counter',
      eligiblePlans: Array.isArray(it.eligiblePlans) && it.eligiblePlans.length > 0 ? it.eligiblePlans : ['team_pass', 'team_pass_meals'],
      isActive: it.isActive !== false,
      description: it.description || '',
    }));

    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('event_config')
        .update({ redemption_items: normalized })
        .eq('edition_slug', editionSlug)
        .select('redemption_items')
        .single();
      if (error) throw new Error(`Failed to update redemption items: ${error.message}`);
      return data.redemption_items;
    }

    (mockStorage.config as any).redemption_items = normalized;
    return normalized;
  }

  async redeemItem(
    editionSlug: string,
    participantToken: string,
    itemType: string,
    volunteerId?: string,
    notes?: string
  ) {
    const config = await this.db.getEventConfig(editionSlug);
    if (['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAFT'].includes(config.status)) {
      throw new Error('Meal and item redemptions are unavailable until on-site event operations begin.');
    }
    const configuredItems = await this.db.getRedemptionItems(editionSlug);
    const itemConfig = configuredItems.find((it: any) => it.key === itemType);
    if (!itemConfig || itemConfig.isActive === false) {
      throw new Error(`Redemption item '${itemType}' is not currently active or configured for this event.`);
    }
    const maxCount = Number(itemConfig.maxCount || itemConfig.maxAllowed || 1);

    if (this.connection.client) {
      // Find participant
      const { data: pData, error: pError } = await this.connection.client
        .from('participants')
        .select('id, name, email, check_in_token, team_id, teams:team_id(id, team_name, status, registration_plan, registration_plan_id)')
        .or(`check_in_token.eq.${participantToken},id.eq.${participantToken}`)
        .single();
      if (pError || !pData) throw new Error('Invalid participant pass token.');

      const teamStatus = (pData.teams as any)?.status;
      if (teamStatus !== 'confirmed' && teamStatus !== 'checked_in') {
        throw new Error('Squad admission must be confirmed or checked in to redeem items.');
      }

      // Check plan perks eligibility
      const squadPlan = (pData.teams as any)?.registration_plan || (pData.teams as any)?.registration_plan_id || 'team_pass';
      if (Array.isArray(itemConfig.eligiblePlans) && itemConfig.eligiblePlans.length > 0) {
        const isEligible = itemConfig.eligiblePlans.includes('*') || itemConfig.eligiblePlans.includes('all') || itemConfig.eligiblePlans.includes(squadPlan);
        if (!isEligible) {
          throw new Error(`This perk ('${itemConfig.label}') is not included in the '${squadPlan}' registration plan.`);
        }
      } else if (itemConfig.category === 'meal' && squadPlan !== 'team_pass_meals') {
        throw new Error('This registration plan does not include meals.');
      }

      // Check existing redemption count
      const { count: existingCount } = await this.connection.client
        .from('participant_redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('participant_id', pData.id)
        .eq('item_type', itemType);

      if ((existingCount || 0) >= maxCount) {
        throw new Error(`Item '${itemConfig.label}' has already reached its maximum redemption limit (${maxCount}) for this builder.`);
      }

      const { data: redData, error: redError } = await this.connection.client
        .from('participant_redemptions')
        .insert({
          participant_id: pData.id,
          squad_id: pData.team_id,
          edition_slug: editionSlug,
          item_type: itemType,
          volunteer_id: volunteerId || null,
          notes: notes || null,
        })
        .select()
        .single();

      if (redError) throw new Error(`Redemption failed: ${redError.message}`);

      return {
        success: true,
        itemType,
        itemLabel: itemConfig.label,
        participantName: pData.name,
        squadName: (pData.teams as any)?.name || 'Squad',
        redeemedAt: redData.redeemed_at,
        remainingCount: Math.max(0, maxCount - (existingCount || 0) - 1),
      };
    }

    const participant = (mockStorage.participants as any[]).find(
      (p) => p.check_in_token === participantToken || p.id === participantToken || p.token === participantToken
    );
    if (!participant) throw new Error('Invalid participant pass token.');

    const team = (mockStorage.teams as any[]).find((t) => t.id === participant.team_id);
    if (!team || (team.status !== 'confirmed' && team.status !== 'checked_in')) {
      throw new Error('Squad admission must be confirmed or checked in to redeem items.');
    }

    // Check plan perks eligibility
    const squadPlan = team.registration_plan || team.registration_plan_id || 'team_pass';
    if (Array.isArray(itemConfig.eligiblePlans) && itemConfig.eligiblePlans.length > 0) {
      const isEligible = itemConfig.eligiblePlans.includes('*') || itemConfig.eligiblePlans.includes('all') || itemConfig.eligiblePlans.includes(squadPlan);
      if (!isEligible) {
        throw new Error(`This perk ('${itemConfig.label}') is not included in the '${squadPlan}' registration plan.`);
      }
    } else if (itemConfig.category === 'meal' && squadPlan !== 'team_pass_meals') {
      throw new Error('This registration plan does not include meals.');
    }

    const previousRedemptions = (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.participant_id === participant.id && r.item_type === itemType
    );
    if (previousRedemptions.length >= maxCount) {
      throw new Error(`Item '${itemConfig.label}' has already reached its maximum redemption limit (${maxCount}) for this builder.`);
    }

    const redemption = {
      id: `red-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      participant_id: participant.id,
      squad_id: team.id,
      edition_slug: editionSlug,
      item_type: itemType,
      volunteer_id: volunteerId || null,
      notes: notes || null,
      redeemed_at: new Date().toISOString(),
    };
    (mockStorage.participantRedemptions as any[]).push(redemption);

    return {
      success: true,
      itemType,
      itemLabel: itemConfig.label,
      participantName: participant.name,
      squadName: team.name,
      redeemedAt: redemption.redeemed_at,
      remainingCount: Math.max(0, maxCount - previousRedemptions.length - 1),
    };
  }

  async getParticipantRedemptions(participantId: string) {
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('participant_redemptions')
        .select('*')
        .eq('participant_id', participantId);
      if (error || !Array.isArray(data)) throw new Error('Unable to load participant perk history. Please retry.');
      return data;
    }

    return (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.participant_id === participantId
    );
  }

  async getRedemptionStats(editionSlug: string) {
    if (this.connection.client) {
      const pageSize = 250;
      const claimCounts = new Map<string, number>();
      let lastId: string | undefined;
      let totalRedemptions = 0;
      while (true) {
        let query = this.connection.client
          .from('participant_redemptions')
          .select('id, item_type')
          .eq('edition_slug', editionSlug)
          .order('id', { ascending: true });
        if (lastId) query = query.gt('id', lastId);
        const { data: claims, error: claimsError } = await query.limit(pageSize);
        if (claimsError || !Array.isArray(claims)) throw new Error('Unable to load redemption stats.');
        if (claims.length === 0) break;
        for (const claim of claims) {
          if (typeof claim.id !== 'string' || !claim.id ||
            (lastId && claim.id <= lastId) || typeof claim.item_type !== 'string') {
            throw new Error('Unable to load redemption stats.');
          }
          lastId = claim.id;
          totalRedemptions++;
          claimCounts.set(claim.item_type, (claimCounts.get(claim.item_type) || 0) + 1);
        }
      }
      const { count: checkedInCount, error: checkInError } = await this.connection.client
        .from('participants')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .not('checked_in_at', 'is', null);
      if (checkInError || typeof checkedInCount !== 'number') throw new Error('Unable to load redemption stats.');

      const { data: recent, error: recentError } = await this.connection.client
        .from('participant_redemptions')
        .select('id, participant_id, squad_id, item_type, notes, redeemed_at')
        .eq('edition_slug', editionSlug)
        .order('redeemed_at', { ascending: false })
        .limit(100);
      if (recentError || !Array.isArray(recent)) throw new Error('Unable to load redemption stats.');

      return {
        totalCheckedIn: checkedInCount,
        totalRedemptions,
        redemptions: Object.fromEntries(claimCounts),
        recentRedemptions: recent,
      };
    }

    const reds = (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.edition_slug === editionSlug
    );
    const checkedInCount = (mockStorage.participants as any[]).filter(
      (p) => p.edition_slug === editionSlug && Boolean(p.checked_in_at)
    ).length;
    const counts: Record<string, number> = {};
    reds.forEach((r) => {
      counts[r.item_type] = (counts[r.item_type] || 0) + 1;
    });

    const recent = reds.slice(-100).reverse().map((r: any) => {
      const p = (mockStorage.participants as any[])?.find((x) => x.id === r.participant_id);
      const sq = (mockStorage.teams as any[])?.find((x) => x.id === r.squad_id);
      return {
        ...r,
        participantName: p?.name || 'Builder',
        squadName: sq?.team_name || sq?.name || 'Squad',
      };
    });

    return {
      totalCheckedIn: checkedInCount,
      totalRedemptions: reds.length,
      redemptions: counts,
      recentRedemptions: recent,
    };
  }
}
