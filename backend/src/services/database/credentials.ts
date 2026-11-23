import { hasConsent } from '../consent.ts';
import { publicCredential } from '../public-data.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class CredentialsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client'>;
  private readonly db: Pick<DatabaseService, 'getCurrentConsent' | 'getEventConfig'>;

  constructor(
    connection: CredentialsService['connection'],
    db: CredentialsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ==========================================
  // 4. VERIFIABLE DIGITAL CREDENTIALS
  // ==========================================
  async generateVerifiableCredentials(editionSlug: string, overwrite = false) {
    const config = await this.db.getEventConfig(editionSlug);
    if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Digital credentials cannot be generated during '${config.status}'. Publish the official podium and event results before issuing certificates.`);
    }
    const issuedList: Array<Record<string, unknown>> = [];

    // Get all participants of confirmed teams
    let confirmedTeams: any[];
    let participants: any[];
    let podiumLock: any = null;
    let podiumPrizes: any[] = [];
    if (this.connection.client) {
      const teamsResult = await this.connection.client.from('teams').select('id,team_name,theme')
        .eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']);
      if (teamsResult.error) throw new Error(`Failed to load confirmed squads for certificates: ${teamsResult.error.message}`);
      confirmedTeams = teamsResult.data || [];

      const participantsResult = await this.connection.client.from('participants')
        .select('id,name,email,team_id,confirmation_status,age_category')
        .eq('edition_slug', editionSlug);
      if (participantsResult.error) throw new Error(`Failed to load participants for certificates: ${participantsResult.error.message}`);
      participants = participantsResult.data || [];

      const podiumResult = await this.connection.client.from('podium_locks').select('ranking_data,prize_mappings,is_published,created_at')
        .eq('edition_slug', editionSlug).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (podiumResult.error) throw new Error(`Failed to load official podium for certificates: ${podiumResult.error.message}`);
      podiumLock = podiumResult.data || null;
      if (podiumLock) {
        const prizeResult = await this.connection.client.from('prizes').select('id,rank_or_title').eq('edition_slug', editionSlug);
        if (prizeResult.error) throw new Error(`Failed to load winner awards for certificates: ${prizeResult.error.message}`);
        podiumPrizes = prizeResult.data || [];
      }
    } else {
      confirmedTeams = (mockStorage.teams as any[]).filter((t) => t.status === 'confirmed' || t.status === 'checked_in');
      participants = mockStorage.participants as any[];
      podiumLock = (mockStorage.podiumLocks as any[]).filter(lock => lock.edition_slug === editionSlug)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
      podiumPrizes = (mockStorage.prizes as any[]).filter(prize => prize.edition_slug === editionSlug);
    }

    if (!podiumLock?.is_published) {
      throw new Error('Publish the official podium in Jury Rounds & Winners before issuing certificates.');
    }

    const prizeById = new Map(podiumPrizes.map(prize => [prize.id, prize]));
    const podiumRows = Array.isArray(podiumLock?.ranking_data) ? podiumLock.ranking_data : [];
    const podiumMappings = Array.isArray(podiumLock?.prize_mappings) ? podiumLock.prize_mappings : [];
    const winnerByTeamId = new Map<string, { rank: number; awardTitle: string }>();
    for (const [index, mapping] of podiumMappings.entries()) {
      const ranking = podiumRows.find((row: any) => row.teamId === mapping.teamId || row.rank === mapping.rank);
      if (!mapping.teamId || !ranking) continue;
      const rank = Number(mapping.rank || ranking.rank || index + 1);
      if (![1, 2, 3].includes(rank)) continue;
      const prize = prizeById.get(mapping.prizeId) as any;
      const rankLabel = rank === 1 ? '1st' : rank === 2 ? '2nd' : '3rd';
      winnerByTeamId.set(String(mapping.teamId), {
        rank,
        awardTitle: prize?.rank_or_title ? `${rankLabel} Place Winner — ${prize.rank_or_title}` : `${rankLabel} Place Winner`,
      });
    }

    let winnerCount = 0;
    let participantCount = 0;

    for (const p of participants) {
      if (p.age_category === 'minor' || p.confirmation_status !== 'confirmed') continue;
      if (!hasConsent(await this.db.getCurrentConsent(p.email, editionSlug), 'event_processing')) continue;
      const team = confirmedTeams.find((t: any) => t.id === p.team_id);
      if (!team) continue;

      const winner = winnerByTeamId.get(String(team.id));
      const role = winner ? 'winner' : 'participant';
      const participantCode = p.id.substring(0, 8).toUpperCase();
      const certId = winner
        ? `VAYU-${editionSlug}-W${winner.rank}-${participantCode}`
        : `VAYU-${editionSlug}-${participantCode}`;
      const hash = `0x${Math.abs(certId.split('').reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)).toString(16).padStart(16, '0')}`;

      const credential = {
        id: certId,
        recipient_name: p.name,
        recipient_email: p.email,
        role,
        squad_name: (team as any).team_name || (team as any).name,
        track: (team as any).theme || (team as any).track || 'Open Innovation',
        award_title: winner?.awardTitle || 'Official Participant & Solution Builder',
        edition_slug: editionSlug,
        issued_at: new Date().toISOString(),
        verification_hash: hash,
        metadata: {
          event_name: 'VAYUTHON 2026',
          venue: 'Chalapathi University, Guntur',
          ...(winner ? { winner_rank: winner.rank } : {}),
        },
      };

      if (this.connection.client) {
        let staleCertificates = this.connection.client.from('verifiable_credentials').delete()
          .eq('edition_slug', editionSlug).eq('recipient_email', p.email).in('role', ['participant', 'winner']);
        if (!overwrite) staleCertificates = staleCertificates.neq('id', certId);
        const { error: staleCertificateError } = await staleCertificates;
        if (staleCertificateError) throw new Error(`Failed to replace stale certificate for ${p.email}: ${staleCertificateError.message}`);
        const { error } = await this.connection.client
          .from('verifiable_credentials')
          .upsert(credential);
        if (error) throw new Error(`Failed to save certificate for ${p.email}: ${error.message}`);
      } else {
        const savedCredentials = mockStorage.verifiableCredentials as any[];
        for (let index = savedCredentials.length - 1; index >= 0; index--) {
          const old = savedCredentials[index];
          const isBuilderCredential = old.edition_slug === editionSlug && old.recipient_email === p.email && ['participant', 'winner'].includes(old.role);
          if (isBuilderCredential && (overwrite || old.id !== certId)) savedCredentials.splice(index, 1);
        }
        const existingIdx = savedCredentials.findIndex((c) => c.id === certId);
        if (existingIdx >= 0) {
          if (overwrite) savedCredentials[existingIdx] = credential;
        } else {
          savedCredentials.push(credential);
        }
      }
      issuedList.push(credential);
      if (winner) winnerCount++; else participantCount++;
    }

    return { success: true, issuedCount: issuedList.length, winnerCount, participantCount, credentials: issuedList };
  }

  async getVerifiableCredentialById(certId: string) {
    this.connection.assertCanExecute();
    let credential: any;
    if (this.connection.client) {
      const column = /^(?:0x[a-f0-9]{16}|[a-f0-9]{64})$/i.test(certId) ? 'verification_hash' : 'id';
      const { data, error } = await this.connection.client.from('verifiable_credentials')
        .select('recipient_name,award_title,role,track,edition_slug,issued_at')
        .eq(column, certId).maybeSingle();
      if (error) throw new Error('Credential lookup failed');
      credential = data;
    } else {
      credential = mockStorage.verifiableCredentials.find((c: any) => c.id === certId || c.verification_hash === certId);
    }
    return credential ? publicCredential(credential) : null;
  }

  async getParticipantCredentials(email: string, editionSlug: string) {
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('verifiable_credentials')
        .select('*')
        .eq('recipient_email', email.toLowerCase())
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Failed to load your certificates: ${error.message}`);
      return data || [];
    }

    return (mockStorage.verifiableCredentials as any[]).filter(
      (c) => c.recipient_email?.toLowerCase() === email.toLowerCase() && c.edition_slug === editionSlug
    );
  }
}
