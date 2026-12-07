import { isInstitutionParticipant } from '../../../../shared/participant-affiliation.ts';
import { ConfirmationService } from '../confirmation.ts';
import {
  ConsentService,
  type ConsentEvent,
  hasConsent,
  currentConsent,
  consentEvents,
} from '../consent.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class ParticipantConsentService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig' | 'recordConsentEvents'>;

  constructor(
    connection: ParticipantConsentService['connection'],
    db: ParticipantConsentService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  confirmations() {
    this.connection.assertCanExecute();
    return new ConfirmationService(this.connection.client, mockStorage, events => this.db.recordConsentEvents(events), edition => this.db.getEventConfig(edition));
  }

  async collegeEligibleParticipants(participants: any[], edition = '2026') {
    const byEmail = new Map<string, ConsentEvent[]>();
    const addEvent = (event: ConsentEvent) => {
      const key = event.subject_email.toLowerCase();
      const rows = byEmail.get(key);
      if (rows) rows.push(event);
      else byEmail.set(key, [event]);
    };

    if (this.connection.client) {
      let cursor: string | undefined;
      while (true) {
        let query = this.connection.client.from('current_consent')
          .select('id,subject_email,edition_slug,purpose,granted,notice_version,method,created_at')
          .eq('edition_slug', edition)
          .in('purpose', ['event_processing', 'college_sharing'])
          .order('id', { ascending: true });
        if (cursor !== undefined) query = query.gt('id', cursor);
        const { data, error } = await query.limit(250);
        if (error || !Array.isArray(data)) throw new Error('Unable to verify college sharing consent');
        if (!data.length) break;
        for (const row of data) {
          if (!row || typeof row.id !== 'string' || !row.id || typeof row.subject_email !== 'string'
              || (cursor !== undefined && row.id <= cursor)) {
            throw new Error('Unable to verify college sharing consent');
          }
          cursor = row.id;
          addEvent(row as ConsentEvent);
        }
      }
    } else {
      for (const event of mockStorage.consentEvents as ConsentEvent[]) addEvent(event);
    }
    return participants.filter(p => {
      const email = (p.email || '').trim().toLowerCase();
      const current = currentConsent(byEmail.get(email) ?? [], email, edition);
      const editionMatches = !p.edition_slug || p.edition_slug === edition;
      return isInstitutionParticipant(p.participant_status) && p.age_category !== 'minor' && editionMatches && p.confirmation_status === 'confirmed' && hasConsent(current, 'event_processing') && hasConsent(current, 'college_sharing');
    });
  }

  async recordConsentEvents(events: ConsentEvent[]) {
    this.connection.assertCanExecute();
    return new ConsentService(this.connection.client, mockStorage).recordConsentEvents(events);
  }

  async getCurrentConsent(email: string, edition: string) {
    this.connection.assertCanExecute();
    return new ConsentService(this.connection.client, mockStorage).getCurrentConsent(email, edition);
  }
}
