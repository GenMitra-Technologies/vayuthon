import { ConductService } from '../conduct.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class ConductDataService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'conductScoringEnabled'>;

  constructor(connection: ConductDataService['connection']) {
    this.connection = connection;
  }

  conduct() { this.connection.assertCanExecute(); return new ConductService(this.connection.client, mockStorage, this.connection.conductScoringEnabled); }

  async getConductSubjects(edition: string) {
    this.connection.assertCanExecute();
    if (this.connection.client) {
      const teams = await this.connection.client.from('teams').select('id,team_name,public_id,edition_slug').eq('edition_slug', edition);
      if (teams.error) throw new Error('Could not load conduct teams');
      const participants = await this.connection.client.from('participants').select('id,team_id,name,checked_in_at').eq('edition_slug', edition);
      if (participants.error) throw new Error('Could not load conduct participants');
      const submissions = await this.connection.client.from('submissions').select('team_id,submitted_at').in('team_id', (teams.data || []).map(t => t.id));
      if (submissions.error) throw new Error('Could not load submission timestamps');
      return { teams: teams.data || [], participants: participants.data || [], submissions: submissions.data || [] };
    }
    const teams = mockStorage.teams.filter((t: any) => t.edition_slug === edition).map((t: any) => ({ id: t.id, team_name: t.team_name, public_id: t.public_id, edition_slug: t.edition_slug }));
    return { teams, participants: mockStorage.participants.filter((p: any) => teams.some(t => t.id === p.team_id)).map((p: any) => ({ id: p.id, team_id: p.team_id, name: p.name, checked_in_at: p.checked_in_at })), submissions: (mockStorage.submissions as any[]).filter(s => teams.some(t => t.id === s.team_id)).map(s => ({ team_id: s.team_id, submitted_at: s.submitted_at })) };
  }
}
