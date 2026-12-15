import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class EventConfigService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig'>;

  constructor(
    connection: EventConfigService['connection'],
    db: EventConfigService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getEventConfig(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('event_config')
        .select('*')
        .eq('edition_slug', editionSlug)
        .maybeSingle();
      if (error) throw new Error(`Database error fetching event config: ${error.message}`);
      if (!data) throw new Error(`Event config for edition '${editionSlug}' not found.`);
      return data;
    }
    return mockStorage.config;
  }

  async getPublicBroadcast(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('event_config')
        .select('live_stream_url,live_stream_title,live_stream_status,live_stream_description,venue_name')
        .eq('edition_slug', editionSlug).maybeSingle();
      if (error || !data) throw new Error('Broadcast status unavailable');
      return data;
    }
    return mockStorage.config;
  }

  async getInspirationAreas(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('inspiration_areas')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('is_active', true)
        .order('spark_number', { ascending: true });
      if (error) throw new Error(`Database error fetching inspiration areas: ${error.message}`);
      return data || [];
    }
    return mockStorage.inspirationAreas;
  }

  async updateConfig(editionSlug: string, updates: Record<string, unknown>) {
    this.connection.assertCanExecute();

    const CANONICAL_STATUSES = [
      'DRAFT',
      'REGISTRATION_OPEN',
      'REGISTRATION_CLOSED',
      'DEVELOPMENT',
      'EVALUATION',
      'FLOOR_EVALUATION',
      'FINAL_JURY',
      'RESULTS_PUBLISHED',
      'ARCHIVED',
    ];
    if (updates.status && !CANONICAL_STATUSES.includes(updates.status as string)) {
      throw new Error(`Invalid event status '${updates.status}'. Must be one of canonical phases: ${CANONICAL_STATUSES.join(', ')}`);
    }

    if (updates.feedback_released === true) {
      const currentConfig = await this.db.getEventConfig(editionSlug);
      const targetStatus = (updates.status as string) || currentConfig.status;
      if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(targetStatus)) {
        throw new Error(`Judge feedback cannot be released before official results are published. Current status: ${targetStatus}`);
      }
    }

    if (this.connection.isLive && this.connection.client) {
      const payload = { ...updates, updated_at: new Date().toISOString() };
      let { data, error } = await this.connection.client
        .from('event_config')
        .update(payload)
        .eq('edition_slug', editionSlug)
        .select()
        .single();

      // Graceful fallback if PostgREST schema cache is missing newly added optional columns
      if (error && (error.code === 'PGRST204' || error.message.includes('schema cache'))) {
        console.warn('[DatabaseService] Missing column in event_config schema cache, attempting sanitized update:', error.message);
        const { data: sampleRow } = await this.connection.client.from('event_config').select('*').limit(1).single();
        if (sampleRow) {
          const knownCols = new Set(Object.keys(sampleRow));
          const sanitizedPayload: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(payload)) {
            if (knownCols.has(k)) {
              sanitizedPayload[k] = v;
            } else {
              console.warn(`[DatabaseService] Skipping unmapped event_config column: '${k}'`);
            }
          }
          const retry = await this.connection.client
            .from('event_config')
            .update(sanitizedPayload)
            .eq('edition_slug', editionSlug)
            .select()
            .single();

          if (!retry.error && retry.data) {
            return retry.data;
          }
          error = retry.error || error;
        }
      }

      if (error) throw new Error(`Database error updating event config: ${error.message}`);
      return data;
    }
    Object.assign(mockStorage.config, updates);
    return mockStorage.config;
  }
}
