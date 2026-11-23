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
    let events: ConsentEvent[];
    if (this.connection.client) {
      const { data, error } = await this.connection.client.from('current_consent').select('subject_email,edition_slug,purpose,granted,notice_version,method,created_at').eq('edition_slug', edition);
      if (error) throw new Error('Unable to verify college sharing consent');
      events = (data || []) as ConsentEvent[];
    } else events = mockStorage.consentEvents;
    return participants.filter(p => {
      const current = currentConsent(events, p.email || '', edition);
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
