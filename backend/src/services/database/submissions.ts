import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class SubmissionsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig'>;

  constructor(
    connection: SubmissionsService['connection'],
    db: SubmissionsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async submitProject(teamId: string, editionSlug: string, input: any) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Deliverable submissions are closed for edition ${editionSlug} because results have already been published.`);
    }
    const startsAt = Date.parse(config.submission_open_at || '');
    const endsAt = Date.parse(config.submission_deadline || '');
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt >= endsAt) {
      throw new Error('Deliverable submission has not opened yet. An admin must schedule a start and end time.');
    }
    const now = Date.now();
    if (now < startsAt) throw new Error('The project submission window has not opened yet.');
    if (now >= endsAt) {
      throw new Error('The project submission deadline has passed. Contact an event administrator if you need help.');
    }
    const submissionData = {
      team_id: teamId,
      edition_slug: editionSlug,
      title: input.title,
      summary: input.summary,
      github_url: input.githubUrl || '',
      demo_video_url: input.demoVideoUrl || null,
      live_demo_url: input.liveDemoUrl || null,
      source_archive_url: input.sourceArchiveUrl || null,
      evidence_url: input.evidenceUrl || null,
      results_summary: input.resultsSummary || null,
      pitch_deck_url: input.pitchDeckUrl || null,
      tech_stack: input.techStack || [],
      hardware_bom: input.hardwareBom || [],
      status: 'submitted',
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('submissions')
        .upsert(submissionData, { onConflict: 'team_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error submitting project: ${error.message}`);
      return data;
    }

    const existingIdx = mockStorage.submissions.findIndex((s: any) => s.team_id === teamId);
    if (existingIdx >= 0) {
      mockStorage.submissions[existingIdx] = {
        ...mockStorage.submissions[existingIdx],
        ...submissionData,
      };
      return mockStorage.submissions[existingIdx];
    } else {
      const newSub = {
        id: 'sub_' + Math.random().toString(36).substring(2, 10),
        ...submissionData,
        submitted_at: new Date().toISOString(),
      };
      mockStorage.submissions.push(newSub);
      return newSub;
    }
  }

  async submitProjectDocumentation(teamId: string, editionSlug: string, documentationUrl: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error('The documentation submission window is closed because event results have been published.');
    }
    const startAt = config.documentation_submission_open_at;
    const deadline = config.documentation_submission_deadline;
    if (!startAt || !deadline) throw new Error('The documentation submission window has not been scheduled by an admin yet.');
    const now = Date.now();
    if (now < new Date(startAt).getTime()) throw new Error('The documentation submission window has not opened yet.');
    if (now >= new Date(deadline).getTime()) throw new Error('The documentation submission deadline has passed.');
    const record = {
      team_id: teamId,
      edition_slug: editionSlug,
      documentation_url: documentationUrl,
      status: 'submitted',
      updated_at: new Date().toISOString(),
    };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('project_documentation_submissions')
        .upsert(record, { onConflict: 'team_id' })
        .select('id, team_id, edition_slug, documentation_url, status, submitted_at, updated_at')
        .single();
      if (error) throw new Error(`Unable to save project documentation link: ${error.message}`);
      return data;
    }
    const rows = ((mockStorage as any).projectDocumentationSubmissions ||= []) as any[];
    const existing = rows.find((row) => row.team_id === teamId);
    if (existing) {
      Object.assign(existing, record);
      return existing;
    }
    const inserted = { id: `doc_${crypto.randomUUID()}`, ...record, submitted_at: new Date().toISOString() };
    rows.push(inserted);
    return inserted;
  }

  async getSubmission(teamId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('submissions')
        .select('*')
        .eq('team_id', teamId)
        .maybeSingle();
      if (error) throw new Error(`Database error getting submission: ${error.message}`);
      return data;
    }
    return mockStorage.submissions.find((s: any) => s.team_id === teamId) || null;
  }

  async listAdminSubmissions(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('teams').select(`
        id, team_name, problem_statement_title, solution_medium, status, table_number,
        captain_name, captain_email,
        participants(name, email, is_captain),
        submissions(id, title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary, pitch_deck_url, tech_stack, status, submitted_at, updated_at),
        documentationSubmission:project_documentation_submissions(id, documentation_url, status, submitted_at, updated_at)
      `).eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']).order('team_name', { ascending: true });
      if (error) throw new Error(`Failed to load squad submissions: ${error.message}`);
      return (data || []).map((team: any) => ({ ...team, submission: Array.isArray(team.submissions) ? team.submissions[0] || null : team.submissions || null, documentationSubmission: Array.isArray(team.documentationSubmission) ? team.documentationSubmission[0] || null : team.documentationSubmission || null, submissions: undefined }));
    }

    const submissions = mockStorage.submissions as any[];
    const documentationSubmissions = ((mockStorage as any).projectDocumentationSubmissions || []) as any[];
    return (mockStorage.teams as any[])
      .filter(team => (!team.edition_slug || team.edition_slug === editionSlug) && ['confirmed', 'checked_in'].includes(team.status))
      .map(team => ({
        id: team.id,
        team_name: team.team_name,
        problem_statement_title: team.problem_statement_title,
        solution_medium: team.solution_medium,
        status: team.status,
        table_number: team.table_number || null,
        captain_name: team.captain_name,
        captain_email: team.captain_email,
        participants: (mockStorage.participants as any[]).filter(person => person.team_id === team.id).map(person => ({ name: person.name, email: person.email, is_captain: person.is_captain })),
        submission: submissions.find(submission => submission.team_id === team.id) || null,
        documentationSubmission: documentationSubmissions.find(submission => submission.team_id === team.id) || null,
      }))
      .sort((left, right) => String(left.team_name).localeCompare(String(right.team_name)));
  }
}
