import { hasConsent } from '../consent.ts';
import { readAllPages } from '../paged-query.ts';
import { publicCredential } from '../public-data.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export type CertificateKind = 'participant' | 'winner' | 'special_award';
type CertificateScope = { kind: CertificateKind; prizeId?: string; teamId?: string };

export class CertificateBatchError extends Error {}

async function certificateDigest(value: unknown) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

const revoked = (credential: any) => Boolean(credential?.metadata?.revoked_at);
const certificateKind = (credential: any) => credential?.metadata?.certificate_type ?? credential?.role;
const completedSubmissionStatuses = ['submitted', 'evaluated'];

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

  private async readPublishedAwards(edition: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(edition);
    if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new CertificateBatchError('Publish the official event results before issuing certificates.');
    }
    const client = this.connection.client;
    let podium: any;
    let teams: any[];
    let prizes: any[];
    if (client) {
      const [lock, teamRows, prizeRows] = await Promise.all([
        client.from('podium_locks').select('ranking_data,prize_mappings,is_published,created_at')
          .eq('edition_slug', edition).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        readAllPages((from, to) => client.from('teams').select('id,team_name,theme', { count: 'exact' })
          .eq('edition_slug', edition).in('status', ['confirmed', 'checked_in']).order('id').range(from, to), 'certificate squads'),
        readAllPages((from, to) => client.from('prizes').select('id,rank_or_title,category,is_active', { count: 'exact' })
          .eq('edition_slug', edition).order('id').range(from, to), 'certificate awards'),
      ]);
      if (lock.error) throw new Error('The published podium could not be read.');
      podium = lock.data;
      teams = teamRows;
      prizes = prizeRows;
    } else {
      podium = (mockStorage.podiumLocks as any[]).filter(row => row.edition_slug === edition)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
      teams = mockStorage.teams.filter((row: any) => row.edition_slug === edition && ['confirmed', 'checked_in'].includes(row.status));
      prizes = mockStorage.prizes.filter((row: any) => row.edition_slug === edition);
    }
    if (!podium?.is_published) throw new CertificateBatchError('Publish the official podium before issuing certificates.');
    return { teams, prizes, podium };
  }

  async getCertificateOptions(edition: string) {
    const { teams, prizes } = await this.readPublishedAwards(edition);
    return {
      teams: teams.map(team => ({ id: team.id, name: team.team_name })),
      awards: prizes.filter(prize => prize.category === 'special_award' && prize.is_active === true)
        .map(prize => ({ id: prize.id, name: prize.rank_or_title })),
    };
  }

  private async buildCertificateBatch(edition: string, scope: CertificateScope) {
    const { teams, prizes, podium } = await this.readPublishedAwards(edition);
    const prizeById = new Map(prizes.map(prize => [prize.id, prize]));
    const teamsById = new Map(teams.map(team => [team.id, team]));
    const winners = new Map<string, { rank: number; title: string }>();
    for (const mapping of Array.isArray(podium.prize_mappings) ? podium.prize_mappings : []) {
      if (![1, 2, 3].includes(mapping.rank) || !teamsById.has(mapping.teamId)) continue;
      if (!Array.isArray(podium.ranking_data) || !podium.ranking_data.some((row: any) => row.teamId === mapping.teamId)) continue;
      const prize = prizeById.get(mapping.prizeId);
      const rank = mapping.rank === 1 ? '1st' : mapping.rank === 2 ? '2nd' : '3rd';
      winners.set(mapping.teamId, { rank: mapping.rank, title: `${rank} Place Winner${prize?.rank_or_title ? ` — ${prize.rank_or_title}` : ''}` });
    }
    const special = scope.prizeId ? prizeById.get(scope.prizeId) : null;
    if (scope.kind === 'special_award' && (!special?.is_active || special.category !== 'special_award' || !teamsById.has(scope.teamId))) {
      throw new CertificateBatchError('Select a published special award and its approved, confirmed squad.');
    }
    const client = this.connection.client;
    const [participants, existing] = client ? await Promise.all([
      readAllPages<any>((from, to) => client.from('participants').select('id,name,email,team_id,confirmation_status,age_category,checked_in_at', { count: 'exact' })
        .eq('edition_slug', edition).order('id').range(from, to), 'certificate recipients'),
      readAllPages<any>((from, to) => client.from('verifiable_credentials').select('id,recipient_name,recipient_email,role,metadata', { count: 'exact' })
        .eq('edition_slug', edition).order('id').range(from, to), 'issued certificates'),
    ]) : [
      mockStorage.participants.filter((row: any) => row.edition_slug === edition),
      mockStorage.verifiableCredentials.filter((row: any) => row.edition_slug === edition),
    ];
    // Only the final project counts, not a draft or the separate documentation phase.
    const submittedTeams = scope.kind === 'participant' ? new Set((client
      ? await readAllPages((from, to) => client.from('submissions').select('team_id', { count: 'exact' })
        .eq('edition_slug', edition).in('status', completedSubmissionStatuses).order('id').range(from, to), 'certificate project submissions')
      : mockStorage.submissions.filter(row => row.edition_slug === edition && completedSubmissionStatuses.includes(String(row.status))))
      .map(row => row.team_id)) : null;
    const oldById = new Map(existing.map(row => [row.id, row]));
    const seen = new Set<string>();
    const records = [];
    // Read every eligible recipient and consent before any write, with bounded parallelism.
    const candidates = participants.flatMap(person => {
      const team = teamsById.get(person.team_id);
      const email = String(person.email || '').trim().toLowerCase();
      const winner = winners.get(person.team_id);
      if (!team || !email || person.age_category === 'minor' || person.confirmation_status !== 'confirmed'
        || (scope.kind === 'winner' && !winner) || (scope.kind === 'special_award' && person.team_id !== scope.teamId)) return [];
      return [{ person, team, email, winner }];
    });
    const permitted = new Set<string>();
    const emails = [...new Set(candidates.map(candidate => candidate.email))];
    for (let index = 0; index < emails.length; index += 12) {
      await Promise.all(emails.slice(index, index + 12).map(async email => {
        if (hasConsent(await this.db.getCurrentConsent(email, edition), 'event_processing')) permitted.add(email);
      }));
    }
    for (const { person, team, email, winner } of candidates) {
      const awardKey = scope.kind === 'winner' ? `rank-${winner!.rank}` : scope.kind === 'special_award' ? special.id : 'participation';
      const uniqueness = JSON.stringify([email, awardKey]);
      if (seen.has(uniqueness) || !permitted.has(email)) continue;
      const title = scope.kind === 'winner' ? winner!.title : scope.kind === 'special_award' ? special.rank_or_title : 'Official Participant & Solution Builder';
      const fingerprint = await certificateDigest([edition, scope.kind, awardKey, person.id]);
      const prefix = scope.kind === 'winner' ? 'W' : scope.kind === 'special_award' ? 'SA' : 'P';
      const id = `VAYU-${edition}-${prefix}-${fingerprint.slice(0, 28).toUpperCase()}`;
      const legacyCode = String(person.id).slice(0, 8).toUpperCase();
      const legacyId = scope.kind === 'participant' ? `VAYU-${edition}-${legacyCode}`
        : scope.kind === 'winner' ? `VAYU-${edition}-W${winner!.rank}-${legacyCode}` : '';
      const legacy = oldById.get(legacyId);
      const old = oldById.get(id) ?? (legacy?.recipient_email?.trim().toLowerCase() === email && certificateKind(legacy) === scope.kind ? legacy : null);
      // Apply the new rule to new issuance only; keep prior certificates manageable.
      if (!old && submittedTeams && (!person.checked_in_at || !submittedTeams.has(person.team_id))) continue;
      seen.add(uniqueness);
      const status = old ? revoked(old) ? 'revoked' as const : 'issued' as const : 'eligible' as const;
      records.push({
        credential: {
          id, recipient_name: person.name, recipient_email: email, role: scope.kind === 'participant' ? 'participant' : 'winner',
          squad_name: team.team_name, track: team.theme || 'Open Innovation', award_title: title,
          edition_slug: edition, verification_hash: fingerprint,
          metadata: { certificate_type: scope.kind, award_key: awardKey, recipient_id: person.id, squad_id: team.id },
        },
        recipient: { id, certificateId: old?.id ?? null, name: old?.recipient_name ?? person.name, squad: team.team_name, award: title, status },
      });
    }
    records.sort((a, b) => a.credential.id.localeCompare(b.credential.id));
    const digest = await certificateDigest([edition, scope, records.map(record => [record.credential, record.recipient])]);
    return { digest, records };
  }

  async previewCertificates(edition: string, scope: CertificateScope) {
    const batch = await this.buildCertificateBatch(edition, scope);
    return { digest: batch.digest, recipients: batch.records.map(row => row.recipient) };
  }

  async generateVerifiableCredentials(edition: string, scope: CertificateScope, digest: string, selected: string[] | undefined, actorId: string) {
    const batch = await this.buildCertificateBatch(edition, scope);
    if (batch.digest !== digest) throw new CertificateBatchError('The certificate preview changed. Preview this batch again before issuing.');
    const eligible = batch.records.filter(row => row.recipient.status === 'eligible');
    const selectedIds = selected ? new Set(selected) : null;
    const recipients = selectedIds ? eligible.filter(row => selectedIds.has(row.credential.id)) : eligible;
    if (selectedIds && (!selectedIds.size || recipients.length !== selectedIds.size)) {
      throw new CertificateBatchError('Select only eligible recipients from the current preview.');
    }
    const issuedAt = new Date().toISOString();
    const writes = recipients.map(row => ({
      ...row.credential, issued_at: issuedAt,
      metadata: { ...row.credential.metadata, issued_by: actorId },
    }));
    let issuedCount = 0;
    const client = this.connection.client;
    if (client) {
      for (let index = 0; index < writes.length; index += 100) {
        const { data, error } = await client.from('verifiable_credentials').upsert(writes.slice(index, index + 100),
          { onConflict: 'id', ignoreDuplicates: true }).select('id');
        if (error || !Array.isArray(data)) throw new Error('Could not confirm the entire batch. Preview again before retrying.');
        issuedCount += data.length;
      }
    } else {
      for (const row of writes) {
        if (mockStorage.verifiableCredentials.some((old: any) => old.id === row.id)) continue;
        mockStorage.verifiableCredentials.push(row as never);
        issuedCount++;
      }
    }
    return { issuedCount };
  }

  async updateCertificate(edition: string, id: string, action: 'correct' | 'revoke', value: string, actorId: string) {
    this.connection.assertCanExecute();
    const client = this.connection.client;
    let row: any;
    if (client) {
      const { data, error } = await client.from('verifiable_credentials').select('id,role,metadata')
        .eq('edition_slug', edition).eq('id', id).maybeSingle();
      if (error) throw new Error('Could not read this certificate.');
      row = data;
    } else row = mockStorage.verifiableCredentials.find((item: any) => item.edition_slug === edition && item.id === id);
    if (!row || !['participant', 'winner', 'special_award', 'custom'].includes(certificateKind(row)) || revoked(row)) {
      throw new CertificateBatchError('An active certificate was not found.');
    }
    const timestamp = new Date().toISOString();
    const updates = action === 'revoke'
      ? { metadata: { ...row.metadata, revoked_at: timestamp, revoked_by: actorId, revocation_reason: value } }
      : { recipient_name: value, metadata: { ...row.metadata, corrected_at: timestamp, corrected_by: actorId } };
    if (client) {
      const update = client.from('verifiable_credentials').update(updates).eq('edition_slug', edition).eq('id', id);
      const { data, error } = await (row.metadata == null ? update.is('metadata', null) : update.eq('metadata', JSON.stringify(row.metadata)))
        .select('id').maybeSingle();
      if (error || !data) throw new Error('Could not confirm the certificate change. Reload before retrying.');
    } else Object.assign(row, updates);
  }

  async getVerifiableCredentialById(certId: string, includeDesign = false) {
    this.connection.assertCanExecute();
    let credential: any;
    if (/^VAY-P-[0-9A-F]{20}$/i.test(certId)) {
      const client = this.connection.client;
      if (!client) return null;
      const { data, error } = await client.from('certificate_print_cards')
        .select('credential:verifiable_credentials(recipient_name,award_title,role,track,edition_slug,issued_at,metadata)')
        .eq('code', certId.toUpperCase()).maybeSingle();
      if (error) throw new Error('Credential lookup failed.');
      const match = data?.credential;
      return match && !revoked(match) ? publicCredential(match) : null;
    }
    if (this.connection.client) {
      const column = /^(?:0x[a-f0-9]{16}|[a-f0-9]{64})$/i.test(certId) ? 'verification_hash' : 'id';
      const { data, error } = await this.connection.client.from('verifiable_credentials')
        .select('recipient_name,award_title,role,track,edition_slug,issued_at,metadata,certificate_program_id')
        .eq(column, certId).maybeSingle();
      if (error) throw new Error('Credential lookup failed');
      credential = data;
    } else {
      credential = mockStorage.verifiableCredentials.find((c: any) => c.id === certId || c.verification_hash === certId);
    }
    if (!credential || revoked(credential)) return null;
    const result = publicCredential(credential);
    const designId = credential.metadata?.program_design_id;
    if (!includeDesign || credential.role !== 'custom' || !designId || !result.program_design) return result;
    if (!this.connection.client) throw new Error('Certificate design unavailable.');
    const { data, error } = await this.connection.client.from('certificate_program_designs').select('design')
      .eq('program_id', credential.certificate_program_id).eq('id', designId).single();
    if (error || !data) throw new Error('Certificate design unavailable.');
    return { ...result, program_design: { ...result.program_design, layout: data.design } };
  }

  async getParticipantCredentials(email: string, editionSlug: string) {
    this.connection.assertCanExecute();
    let credentials: any[];
    if (this.connection.client) {
      const client = this.connection.client;
      credentials = await readAllPages<any>((from, to) => client.from('verifiable_credentials')
        .select('id,recipient_name,award_title,role,track,squad_name,edition_slug,issued_at,metadata', { count: 'exact' })
        .eq('recipient_email', email.toLowerCase()).eq('edition_slug', editionSlug)
        .order('id').range(from, to), 'participant certificates');
    } else {
      credentials = mockStorage.verifiableCredentials.filter((row: any) =>
        row.recipient_email?.toLowerCase() === email.toLowerCase() && row.edition_slug === editionSlug);
    }
    return credentials.filter(row => !revoked(row)).map(row => ({
      ...publicCredential(row), id: row.id, squad_name: row.squad_name,
    }));
  }
}
